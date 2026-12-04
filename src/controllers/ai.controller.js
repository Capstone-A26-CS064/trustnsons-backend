const aiService = require('../services/ai.service');
const { successResponse } = require('../utils/response');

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

module.exports = { generate, logs };
