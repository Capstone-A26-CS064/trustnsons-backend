const axios = require('axios');

const DEFAULT_TIMEOUT_MS = Number(process.env.DS_API_TIMEOUT_MS) || 30000;

const getBaseUrl = () => {
  const baseUrl = process.env.DS_API_URL;
  if (!baseUrl) {
    const err = new Error('Konfigurasi DS_API_URL belum diatur di .env.');
    err.statusCode = 503;
    throw err;
  }
  return baseUrl.trim().replace(/\/+$/, '');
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

const mapDsError = (error, timeoutMs) => {
  if (error.code === 'ECONNABORTED' || error.name === 'AbortError') {
    const timeoutErr = new Error(
      `Permintaan ke layanan Data Science melebihi batas waktu (${timeoutMs} ms).`
    );
    timeoutErr.statusCode = 504;
    return timeoutErr;
  }

  if (error.response) {
    const upstreamStatus = error.response.status;
    const data = error.response.data;

    if (upstreamStatus === 401) {
      const authErr = new Error('Autentikasi ke layanan Data Science gagal.');
      authErr.statusCode = 502;
      return authErr;
    }

    const detail = extractDetailMessage(
      data,
      `Layanan Data Science mengembalikan status ${upstreamStatus}.`
    );
    const err = new Error(detail);
    err.statusCode =
      upstreamStatus >= 400 && upstreamStatus < 600 ? upstreamStatus : 502;
    return err;
  }

  if (!error.statusCode) {
    const netErr = new Error(
      `Gagal menghubungi layanan Data Science (${error.message}).`
    );
    netErr.statusCode = 502;
    return netErr;
  }

  return error;
};

const computeBatchAnalytics = async ({
  rows = [],
  stocked_variants = [],
  period_mode = 'batch',
  batch = 'Semua Batch',
  month = 'Semua Bulan',
  sizes = null,
  colors = null,
}) => {
  const url = `${getBaseUrl()}/v1/dashboard/batch-analytics`;
  const headers = { 'Content-Type': 'application/json' };
  const apiKey = (process.env.DS_API_KEY || '').trim();
  if (apiKey) {
    headers['X-API-Key'] = apiKey;
  }

  try {
    const response = await axios.post(
      url,
      {
        rows,
        stocked_variants,
        period_mode: period_mode === 'month' ? 'month' : 'batch',
        batch: batch || 'Semua Batch',
        month: month || 'Semua Bulan',
        sizes,
        colors,
      },
      {
        headers,
        timeout: DEFAULT_TIMEOUT_MS,
        maxRedirects: 5,
      }
    );
    return response.data;
  } catch (error) {
    throw mapDsError(error, DEFAULT_TIMEOUT_MS);
  }
};

const computeBestSellers = async ({
  rows = [],
  products = [],
  limit = 3,
  target_month = null,
}) => {
  const url = `${getBaseUrl()}/v1/dashboard/best-sellers`;
  const headers = { 'Content-Type': 'application/json' };
  const apiKey = (process.env.DS_API_KEY || '').trim();
  if (apiKey) {
    headers['X-API-Key'] = apiKey;
  }

  try {
    const response = await axios.post(
      url,
      {
        rows,
        products,
        limit,
        ...(target_month ? { target_month } : {}),
      },
      {
        headers,
        timeout: DEFAULT_TIMEOUT_MS,
        maxRedirects: 5,
      }
    );
    return response.data;
  } catch (error) {
    throw mapDsError(error, DEFAULT_TIMEOUT_MS);
  }
};

module.exports = {
  computeBatchAnalytics,
  computeBestSellers,
};
