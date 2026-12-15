const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const v1Routes = require('./routes/v1');
const errorHandler = require('./middlewares/error.middleware');
const { errorResponse } = require('./utils/response');

const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

const allowedOrigins = [
  'http://localhost:5173',
  process.env.FRONTEND_URL,
]
  .filter(Boolean)
  .map((url) => url.trim().replace(/\/+$/, ''));

app.use(
  cors({
    origin(origin, callback) {
      // Izinkan request non-browser (seperti curl/server-to-server) atau origin yang terdaftar
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Batas dinaikkan karena foto produk dikirim sebagai data URL
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/api/v1', v1Routes);

app.use((req, res) => {
  errorResponse(res, 404, `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan`);
});

app.use(errorHandler);

module.exports = app;