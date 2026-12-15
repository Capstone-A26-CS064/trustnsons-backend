const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin: [
      'http://localhost:5173',
      process.env.FRONTEND_URL,
    ].filter(Boolean),
    credentials: true,
  })
);

app.use(express.json());

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const v1Routes = require('./routes/v1');
const errorHandler = require('./middlewares/error.middleware');
const { errorResponse } = require('./utils/response');

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: process.env.FRONTEND_URL || '*',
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
