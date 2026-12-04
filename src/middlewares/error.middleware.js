const { errorResponse } = require('../utils/response');

const errorHandler = (err, req, res, next) => {
  console.error('[ERROR]:', err);

  if (err.isJoi) {
    const details = err.details.map((d) => d.message);
    return errorResponse(res, 400, 'Validasi input gagal', details);
  }

  if (err.code === 'LIMIT_FILE_SIZE') {
    return errorResponse(res, 400, 'Ukuran file maksimal 5MB');
  }

  const statusCode = err.statusCode || 500;
  const message = err.message || 'Terjadi kesalahan internal pada server';
  return errorResponse(res, statusCode, message);
};

module.exports = errorHandler;
