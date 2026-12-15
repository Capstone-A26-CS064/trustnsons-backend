const axios = require('axios');
const FormData = require('form-data');
const pool = require('../config/database');

const TIMEOUTS = {
  sizeRecommendation: 70000,
  providers: 15000,
  mockups: 330000,
  salesSummary: 70000,
  files: 30000,
  generate: 70000,
};

const getBaseUrl = () => {
  const baseUrl = process.env.FASTAPI_AI_URL;
  if (!baseUrl) {
    const err = new Error('Konfigurasi FASTAPI_AI_URL belum diatur di .env.');
    err.statusCode = 503;
    throw err;
  }
  return baseUrl.replace(/\/+$/, '');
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
      .map((item) => item?.msg || (typeof item === 'string' ? item : JSON.stringify(item)))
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

    // 401 dari layanan AI wajib diubah menjadi 502 ke frontend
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
    err.statusCode = upstreamStatus >= 400 && upstreamStatus < 600 ? upstreamStatus : 502;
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

  // Pastikan X-API-Key tetap terbawa saat redirect 303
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
  const aiOutput = await requestFastApi({
    method: 'POST',
    path: '/v1/size-recommendation',
    data: payload,
    timeoutMs: TIMEOUTS.sizeRecommendation,
    requiresAuth: true,
    extraHeaders: { 'Content-Type': 'application/json' },
  });

  const savedLog = await saveAiLog({
    featureType: 'size_recommendation',
    inputPayload: payload,
    outputPayload: aiOutput,
  });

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
  const form = new FormData();
  for (const file of files) {
    form.append('files', file.buffer, {
      filename: file.originalname,
      contentType: file.mimetype,
    });
  }
  for (const [key, val] of Object.entries(fields)) {
    if (val !== undefined && val !== null) {
      form.append(key, String(val));
    }
  }

  const aiOutput = await requestFastApi({
    method: 'POST',
    path: '/v1/mockups',
    data: form,
    timeoutMs: TIMEOUTS.mockups,
    requiresAuth: true,
    extraHeaders: form.getHeaders(),
  });

  const savedLog = await saveAiLog({
    featureType: 'mockups',
    inputPayload: {
      ...fields,
      file_count: files.length,
      filenames: files.map((f) => f.originalname),
    },
    outputPayload: aiOutput,
  });

  return { log: savedLog, ai_result: aiOutput };
};

const generateSalesSummaryAndLog = async (payload) => {
  const safePayload = {
    ...(payload.date ? { date: payload.date } : {}),
    orders: (payload.orders || []).map((item) => ({
      order_id: item.order_id,
      waktu: item.waktu,
      produk: item.produk,
      varian: item.varian ?? null,
      qty: item.qty,
      harga: item.harga,
      kanal: item.kanal ?? null,
    })),
  };

  const aiOutput = await requestFastApi({
    method: 'POST',
    path: '/v1/sales-summary',
    data: safePayload,
    timeoutMs: TIMEOUTS.salesSummary,
    requiresAuth: true,
    extraHeaders: { 'Content-Type': 'application/json' },
  });

  const savedLog = await saveAiLog({
    featureType: 'sales_summary',
    inputPayload: {
      date: safePayload.date || null,
      order_count: safePayload.orders.length,
    },
    outputPayload: aiOutput,
  });

  return { log: savedLog, ai_result: aiOutput };
};

const getMockupFile = async (filename) => {
  const safeName = String(filename).replace(/[^a-zA-Z0-9._-]/g, '');
  const finalName = safeName.endsWith('.png') ? safeName : `${safeName}.png`;

  return requestFastApi({
    method: 'GET',
    path: `/files/${finalName}`,
    timeoutMs: TIMEOUTS.files,
    requiresAuth: false, // /files/{nama} tidak butuh token
    responseType: 'arraybuffer',
  });
};

const generateAndLogAi = async (payload) => {
  const inputSnapshot = {
    feature_type: payload.feature_type,
    prompt: payload.prompt,
    product_id: payload.product_id ?? null,
    options: payload.options || {},
  };

  const aiOutput = await requestFastApi({
    method: 'POST',
    path: process.env.FASTAPI_AI_GENERATE_PATH || '/generate',
    data: inputSnapshot,
    timeoutMs: TIMEOUTS.generate,
    requiresAuth: true,
    extraHeaders: { 'Content-Type': 'application/json' },
  });

  const savedLog = await saveAiLog({
    featureType: payload.feature_type,
    inputPayload: inputSnapshot,
    outputPayload: aiOutput,
  });

  return { log: savedLog, ai_result: aiOutput };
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

const productService = require('./product.service');

const normalizeMockupImageUrl = (rawUrl) => {
  const value = String(rawUrl || '').trim();
  if (!value) return value;

  // Jika sudah URL penuh http/https, pakai langsung
  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  // Ambil nama file jika berupa path /files/xxx.png atau /api/v1/ai/files/xxx.png atau nama file saja
  const cleanPart = value.split('?')[0].split('/').pop() || '';
  const safeName = cleanPart.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName) {
    return value.startsWith('/') ? value : `/${value}`;
  }

  const finalName = safeName.endsWith('.png') ? safeName : `${safeName}.png`;
  return `/api/v1/ai/files/${finalName}`;
};

const applyMockupToProduct = async ({ product_id, mockup_image_url, target = 'mockup' }) => {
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

  const updatedProduct = await productService.updateProduct(product_id, updatePayload);

  const savedLog = await saveAiLog({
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
  generateAndLogAi,
  getAiLogs,
  applyMockupToProduct,
};