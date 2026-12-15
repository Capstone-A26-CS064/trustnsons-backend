const multer = require('multer');

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024, // 8 MB
    files: 5,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      const err = new Error('Hanya file gambar (JPG, PNG, WEBP) yang diizinkan.');
      err.statusCode = 415;
      return cb(err);
    }
    return cb(null, true);
  },
});

const uploadMockupImages = (req, res, next) => {
  upload.array('files', 5)(req, res, (err) => {
    if (!err) return next();

    if (err.code === 'LIMIT_FILE_SIZE') {
      const sizeErr = new Error('Ukuran file melebihi batas maksimal 8 MB.');
      sizeErr.statusCode = 413;
      return next(sizeErr);
    }

    return next(err);
  });
};

module.exports = { uploadMockupImages };