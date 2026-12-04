const jwt = require('jsonwebtoken');
const { errorResponse } = require('../utils/response');

const verifyAdminToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return errorResponse(res, 401, 'Akses ditolak. Token admin tidak ditemukan.');
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.admin = decoded;
    return next();
  } catch (err) {
    return errorResponse(res, 401, 'Token tidak valid atau sudah kedaluwarsa.');
  }
};

module.exports = { verifyAdminToken };
