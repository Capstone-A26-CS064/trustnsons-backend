const pool = require('../config/database');

const callFastApiAi = async (payload) => {
  const baseUrl = process.env.FASTAPI_AI_URL;
  const endpointPath = process.env.FASTAPI_AI_GENERATE_PATH || '/generate';

  if (!baseUrl) {
    const err = new Error(
      'Konfigurasi FASTAPI_AI_URL belum diatur di environment (.env).'
    );
    err.statusCode = 503;
    throw err;
  }

  const targetUrl = `${baseUrl.replace(/\/+$/, '')}/${endpointPath.replace(/^\/+/, '')}`;
  const timeoutMs = Number(process.env.FASTAPI_AI_TIMEOUT_MS || 25000);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = {
      'Content-Type': 'application/json',
    };

    if (process.env.FASTAPI_AI_API_KEY) {
      headers['x-api-key'] = process.env.FASTAPI_AI_API_KEY;
    }

    const response = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsedBody;
    try {
      parsedBody = rawText ? JSON.parse(rawText) : {};
    } catch {
      parsedBody = { raw_response: rawText };
    }

    if (!response.ok) {
      const err = new Error(
        parsedBody?.detail ||
          parsedBody?.message ||
          `Layanan FastAPI AI mengembalikan status ${response.status}.`
      );
      err.statusCode = response.status >= 400 && response.status < 600 ? response.status : 502;
      err.aiErrorPayload = parsedBody;
      throw err;
    }

    return parsedBody;
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutErr = new Error(
        `Permintaan ke layanan FastAPI AI melebihi batas waktu (${timeoutMs} ms).`
      );
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }
    if (!error.statusCode) {
      const netErr = new Error(
        `Gagal menghubungi layanan FastAPI AI (${error.message}).`
      );
      netErr.statusCode = 502;
      throw netErr;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

const saveAiLog = async ({ featureType, inputPayload, outputPayload }) => {
  const res = await pool.query(
    `INSERT INTO ai_logs (feature_type, input_payload, output_payload)
     VALUES ($1, $2::jsonb, $3::jsonb)
     RETURNING *`,
    [
      featureType,
      JSON.stringify(inputPayload),
      JSON.stringify(outputPayload),
    ]
  );
  return res.rows[0];
};

const generateAndLogAi = async (payload) => {
  const inputSnapshot = {
    feature_type: payload.feature_type,
    prompt: payload.prompt,
    product_id: payload.product_id ?? null,
    options: payload.options || {},
  };

  const aiOutput = await callFastApiAi(inputSnapshot);

  const savedLog = await saveAiLog({
    featureType: payload.feature_type,
    inputPayload: inputSnapshot,
    outputPayload: aiOutput,
  });

  return {
    log: savedLog,
    ai_result: aiOutput,
  };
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

module.exports = {
  generateAndLogAi,
  getAiLogs,
};
