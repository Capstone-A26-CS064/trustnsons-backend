const aiService = require('../services/ai.service');
const { successResponse } = require('../utils/response');

const sizeRecommendation = async (req, res, next) => {
  try {
    const result = await aiService.recommendSizeAndLog(req.body);
    return successResponse(res, 200, 'Rekomendasi ukuran berhasil dibuat.', result);
  } catch (error) {
    return next(error);
  }
};

const providers = async (req, res, next) => {
  try {
    const data = await aiService.getProviders();
    return successResponse(res, 200, 'Daftar penyedia mockup berhasil diambil.', data);
  } catch (error) {
    return next(error);
  }
};

const mockups = async (req, res, next) => {
  try {
    const files = req.files || (req.file ? [req.file] : []);
    if (!files.length) {
      const err = new Error('Minimal 1 file gambar wajib diunggah.');
      err.statusCode = 400;
      return next(err);
    }

    const result = await aiService.createMockupAndLog({
      files,
      fields: req.body || {},
    });
    return successResponse(res, 200, 'Mockup berhasil dibuat.', result);
  } catch (error) {
    return next(error);
  }
};

const salesSummary = async (req, res, next) => {
  try {
    const result = await aiService.generateSalesSummaryAndLog(req.body);
    return successResponse(res, 200, 'Ringkasan penjualan berhasil dibuat.', result);
  } catch (error) {
    return next(error);
  }
};

const getFile = async (req, res, next) => {
  try {
    const buffer = await aiService.getMockupFile(req.params.filename);
    res.setHeader('Content-Type', 'image/png');
    return res.status(200).send(Buffer.from(buffer));
  } catch (error) {
    return next(error);
  }
};

const generate = async (req, res, next) => {
  try {
    const result = await aiService.generateAndLogAi(req.body);
    return successResponse(
      res,
      200,
      'Permintaan AI berhasil diproses dan dicatat ke ai_logs.',
      result
    );
  } catch (error) {
    return next(error);
  }
};

const logs = async (req, res, next) => {
  try {
    const data = await aiService.getAiLogs(req.query.limit);
    return successResponse(res, 200, 'Riwayat ai_logs berhasil diambil.', data);
  } catch (error) {
    return next(error);
  }
};

const applyMockup = async (req, res, next) => {
  try {
    const result = await aiService.applyMockupToProduct(req.body);
    return successResponse(
      res,
      200,
      'Mockup berhasil diterapkan ke produk.',
      result
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  sizeRecommendation,
  providers,
  mockups,
  salesSummary,
  getFile,
  generate,
  logs,
  applyMockup,
};