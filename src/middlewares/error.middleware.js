const { errorResponse } = require('../utils/response');

const errorHandler = (err, req, res, next) => {
  console.error('[ERROR]:', err);

  if (err.isJoi) {
    const details = err.details.map((d) => d.message);
    return errorResponse(res, 400, 'Validasi input gagal', details);
  }

  if (err.code === 'LIMIT_FILE_SIZE') {
    return errorResponse(res, 413, 'Ukuran file melebihi batas maksimal 8 MB.');
  }

  if (err.name === 'MulterError') {
    return errorResponse(res, 400, `Upload tidak valid: ${err.message}`);
  }

  if (err.type === 'entity.parse.failed') {
    return errorResponse(res, 400, 'Format JSON tidak valid.');
  }

  // Kode error PostgreSQL
  if (err.code === '23505') {
    return errorResponse(res, 409, 'Data yang sama sudah ada.');
  }

  if (err.code === '23503') {
    return errorResponse(
      res,
      409,
      'Data masih dipakai data lain. Produk yang pernah dipesan sebaiknya dinonaktifkan (is_active: false).'
    );
  }

  // Error tanpa statusCode tidak diduga: jangan bocorkan detailnya ke pengguna
  if (!err.statusCode) {
    return errorResponse(res, 500, 'Terjadi kesalahan internal pada server.');
  }

  return errorResponse(res, err.statusCode, err.message);
};

module.exports = errorHandler;