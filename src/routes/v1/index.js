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
const pool = require('../../config/database');
const { successResponse } = require('../../utils/response');
const authRoutes = require('./auth.routes');
const productRoutes = require('./product.routes');
const orderRoutes = require('./order.routes');
const aiRoutes = require('./ai.routes');

const router = express.Router();

router.get('/health', async (req, res, next) => {
  try {
    const dbCheck = await pool.query('SELECT NOW() AS current_time');
    successResponse(res, 200, 'Trust & Sons Backend API v1 & Database aktif', {
      server_time: new Date().toISOString(),
      db_time: dbCheck.rows[0].current_time,
    });
  } catch (error) {
    next(error);
  }
});

router.use('/auth', authRoutes);
router.use('/products', productRoutes);
router.use('/orders', orderRoutes);
router.use('/ai', aiRoutes);

module.exports = router;
