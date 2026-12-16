const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const pool = require('../config/database');
const productService = require('./product.service');

const TIMEOUTS = {
  sizeRecommendation: Number(process.env.FASTAPI_AI_TIMEOUT_MS) || 70000,
  providers: 15000,
  mockups: Number(process.env.FASTAPI_AI_MOCKUP_TIMEOUT_MS) || 330000,
  salesSummary: Number(process.env.FASTAPI_AI_TIMEOUT_MS) || 70000,
  files: 30000,
};

const getBaseUrl = () => {
  const baseUrl = process.env.FASTAPI_AI_URL;
  if (!baseUrl) {
    const err = new Error('Konfigurasi FASTAPI_AI_URL belum diatur di .env.');
    err.statusCode = 503;
    throw err;
  }
  return baseUrl.trim().replace(/\/+$/, '');
};

const buildHeaders = (extraHeaders = {}, requiresAuth = true) => {
  const headers = { ...extraHeaders };
  if (requiresAuth && process.env.FASTAPI_AI_API_KEY) {
    headers['X-API-Key'] = process.env.FASTAPI_AI_API_KEY;
  }
  return headers;
};

const extractDetailMessage = (data, fallback) => {
  if (!data) return fallback;
  if (typeof data === 'string') return data;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) {
    const joined = data.detail
      .map((item) =>
        item?.msg || (typeof item === 'string' ? item : JSON.stringify(item))
      )
      .filter(Boolean)
      .join('; ');
    if (joined) return joined;
  }
  return data.message || fallback;
};

const mapAiError = (error, timeoutMs) => {
  if (error.code === 'ECONNABORTED' || error.name === 'AbortError') {
    const timeoutErr = new Error(
      `Permintaan ke layanan AI melebihi batas waktu (${timeoutMs} ms).`
    );
    timeoutErr.statusCode = 504;
    return timeoutErr;
  }

  if (error.response) {
    const upstreamStatus = error.response.status;
    let data = error.response.data;

    if (Buffer.isBuffer(data)) {
      try {
        data = JSON.parse(data.toString('utf8'));
      } catch {
        data = data.toString('utf8');
      }
    }

    if (upstreamStatus === 401) {
      const authErr = new Error('Autentikasi ke layanan AI gagal.');
      authErr.statusCode = 502;
      authErr.aiErrorPayload = data;
      return authErr;
    }

    const detail = extractDetailMessage(
      data,
      `Layanan AI mengembalikan status ${upstreamStatus}.`
    );
    const err = new Error(detail);
    err.statusCode =
      upstreamStatus >= 400 && upstreamStatus < 600 ? upstreamStatus : 502;
    err.aiErrorPayload = data;
    return err;
  }

  if (!error.statusCode) {
    const netErr = new Error(`Gagal menghubungi layanan AI (${error.message}).`);
    netErr.statusCode = 502;
    return netErr;
  }

  return error;
};

const requestFastApi = async ({
  method = 'POST',
  path,
  data = null,
  timeoutMs,
  requiresAuth = true,
  extraHeaders = {},
  responseType = 'json',
}) => {
  const url = `${getBaseUrl()}/${String(path || '').replace(/^\/+/, '')}`;
  const client = axios.create({
    timeout: timeoutMs,
    maxRedirects: 5,
  });

  client.interceptors.request.use((config) => {
    if (requiresAuth && process.env.FASTAPI_AI_API_KEY) {
      config.headers['X-API-Key'] = process.env.FASTAPI_AI_API_KEY;
    }
    return config;
  });

  try {
    const response = await client.request({
      method,
      url,
      data,
      responseType,
      headers: buildHeaders(extraHeaders, requiresAuth),
    });
    return response.data;
  } catch (error) {
    throw mapAiError(error, timeoutMs);
  }
};

const saveAiLog = async ({ featureType, inputPayload, outputPayload }) => {
  const res = await pool.query(
    `INSERT INTO ai_logs (feature_type, input_payload, output_payload)
     VALUES ($1, $2::jsonb, $3::jsonb)
     RETURNING *`,
    [
      featureType,
      JSON.stringify(inputPayload ?? {}),
      JSON.stringify(outputPayload ?? {}),
    ]
  );
  return res.rows[0];
};

const recommendSizeAndLog = async (payload) => {
  const cleanPayload = {
    ...(payload.lebar_dada_cm !== undefined
      ? { lebar_dada_cm: payload.lebar_dada_cm }
      : {}),
    ...(payload.panjang_baju_cm !== undefined
      ? { panjang_baju_cm: payload.panjang_baju_cm }
      : {}),
    ...(payload.tinggi_cm !== undefined ? { tinggi_cm: payload.tinggi_cm } : {}),
    ...(payload.berat_kg !== undefined ? { berat_kg: payload.berat_kg } : {}),
    fit_preference: payload.fit_preference || 'regular',
  };

  const aiOutput = await requestFastApi({
    method: 'POST',
    path: '/v1/size-recommendation',
    data: cleanPayload,
    timeoutMs: TIMEOUTS.sizeRecommendation,
    requiresAuth: true,
    extraHeaders: { 'Content-Type': 'application/json' },
  });

  let savedLog = null;
  try {
    savedLog = await saveAiLog({
      featureType: 'size_recommendation',
      inputPayload: cleanPayload,
      outputPayload: aiOutput,
    });
  } catch (logError) {
    console.error('[AI Size Recommendation Log Error]', logError.message);
  }

  return { log: savedLog, ai_result: aiOutput };
};

const getProviders = async () =>
  requestFastApi({
    method: 'GET',
    path: '/v1/providers',
    timeoutMs: TIMEOUTS.providers,
    requiresAuth: true,
  });

const createMockupAndLog = async ({ files = [], fields = {} }) => {
  const startedAt = Date.now();
  const totalBytes = files.reduce(
    (sum, file) => sum + Number(file?.size ?? file?.buffer?.length ?? 0),
    0
  );

  const form = new FormData();
  for (const file of files) {
    const filePayload =
      file.buffer || (file.path ? fs.createReadStream(file.path) : null);
    if (!filePayload) {
      const err = new Error(
        `File ${file.originalname || 'gambar'} tidak memiliki buffer/path yang valid.`
      );
      err.statusCode = 400;
      throw err;
    }

    form.append('photos', filePayload, {
      filename: file.originalname || 'mockup.png',
      contentType: file.mimetype || 'image/png',
    });
  }

  for (const [key, val] of Object.entries(fields)) {
    if (val !== undefined && val !== null && val !== '') {
      form.append(key, String(val));
    }
  }

  try {
    const aiOutput = await requestFastApi({
      method: 'POST',
      path: '/v1/mockups',
      data: form,
      timeoutMs: TIMEOUTS.mockups,
      requiresAuth: true,
      extraHeaders: form.getHeaders(),
    });

    console.info('[AI Mockup Success]', {
      file_count: files.length,
      total_bytes: totalBytes,
      duration_ms: Date.now() - startedAt,
      provider: aiOutput?.provider ?? null,
      cached: aiOutput?.cached ?? null,
    });

    let savedLog = null;
    try {
      savedLog = await saveAiLog({
        featureType: 'mockups',
        inputPayload: {
          ...fields,
          file_count: files.length,
          total_bytes: totalBytes,
          filenames: files.map((f) => f.originalname),
        },
        outputPayload: aiOutput,
      });
    } catch (logError) {
      console.error('[AI Mockup Log Error]', logError.message);
    }

    return { log: savedLog, ai_result: aiOutput };
  } catch (error) {
    console.error('[AI Mockup Error]', {
      message: error.message,
      statusCode: error.statusCode,
      duration_ms: Date.now() - startedAt,
      file_count: files.length,
      total_bytes: totalBytes,
      aiErrorPayload: error.aiErrorPayload,
    });
    throw error;
  }
};

const businessToday = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.BUSINESS_TIMEZONE || 'Asia/Makassar',
  }).format(new Date());

const toHHMM = (value) => {
  const match = String(value ?? '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

const generateSalesSummaryAndLog = async (payload) => {
  const rawItems = payload.transactions || payload.orders || [];
  const safePayload = {
    date: payload.date || businessToday(),
    transactions: rawItems.map((item) => ({
      order_id:
        item.order_id !== undefined && item.order_id !== null
          ? String(item.order_id)
          : null,
      time: toHHMM(item.time ?? item.waktu),
      product: String(item.product ?? item.produk ?? '').trim(),
      variant:
        item.variant ?? item.varian
          ? String(item.variant ?? item.varian).trim()
          : null,
      qty: Math.max(1, Math.trunc(Number(item.qty ?? 1))),
      unit_price: Math.max(
        0,
        Math.round(Number(item.unit_price ?? item.harga ?? 0))
      ),
      channel: String(item.channel ?? item.kanal ?? 'Website').trim() || 'Website',
    })),
    ...(payload.previous_day
      ? {
          previous_day: {
            revenue: Math.max(
              0,
              Math.round(Number(payload.previous_day.revenue ?? 0))
            ),
            orders: Math.max(
              0,
              Math.trunc(Number(payload.previous_day.orders ?? 0))
            ),
          },
        }
      : {}),
  };

  const aiOutput = await requestFastApi({
    method: 'POST',
    path: '/v1/sales-summary',
    data: safePayload,
    timeoutMs: TIMEOUTS.salesSummary,
    requiresAuth: true,
    extraHeaders: { 'Content-Type': 'application/json' },
  });

  let savedLog = null;
  try {
    savedLog = await saveAiLog({
      featureType: 'sales_summary',
      inputPayload: {
        date: safePayload.date,
        transaction_count: safePayload.transactions.length,
      },
      outputPayload: aiOutput,
    });
  } catch (logError) {
    console.error('[AI Sales Summary Log Error]', logError.message);
  }

  return { log: savedLog, ai_result: aiOutput };
};

const getMockupFile = async (filename) => {
  const safeName = String(filename).replace(/[^a-zA-Z0-9._-]/g, '');
  const finalName = safeName.endsWith('.png') ? safeName : `${safeName}.png`;

  return requestFastApi({
    method: 'GET',
    path: `/files/${finalName}`,
    timeoutMs: TIMEOUTS.files,
    requiresAuth: false,
    responseType: 'arraybuffer',
  });
};

const getAiLogs = async (limit = 20) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const res = await pool.query(
    `SELECT * FROM ai_logs
     ORDER BY created_at DESC, id DESC
     LIMIT $1`,
    [safeLimit]
  );
  return res.rows;
};

const normalizeMockupImageUrl = (rawUrl) => {
  const value = String(rawUrl || '').trim();
  if (!value) return value;

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  const cleanPart = value.split('?')[0].split('/').pop() || '';
  const safeName = cleanPart.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName) {
    return value;
  }

  const finalName = safeName.endsWith('.png') ? safeName : `${safeName}.png`;
  return `${getBaseUrl()}/files/${finalName}`;
};

const applyMockupToProduct = async ({
  product_id,
  mockup_image_url,
  target = 'mockup',
}) => {
  const existing = await productService.getProductById(product_id);
  if (!existing) {
    const err = new Error('Produk tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const normalizedUrl = normalizeMockupImageUrl(mockup_image_url);
  const updatePayload =
    target === 'back'
      ? { back_image_url: normalizedUrl }
      : { mockup_image_url: normalizedUrl };

  const updatedProduct = await productService.updateProduct(
    product_id,
    updatePayload
  );

  let savedLog = null;
  try {
    savedLog = await saveAiLog({
      featureType: 'apply_mockup',
      inputPayload: {
        product_id,
        target,
        mockup_image_url: normalizedUrl,
      },
      outputPayload: {
        product_id: updatedProduct.id,
        mockup_image_url: updatedProduct.mockup_image_url,
        back_image_url: updatedProduct.back_image_url,
      },
    });
  } catch (logError) {
    console.error('[AI Apply Mockup Log Error]', logError.message);
  }

  return {
    log: savedLog,
    product: updatedProduct,
  };
};

module.exports = {
  recommendSizeAndLog,
  getProviders,
  createMockupAndLog,
  generateSalesSummaryAndLog,
  getMockupFile,
  getAiLogs,
  applyMockupToProduct,
};