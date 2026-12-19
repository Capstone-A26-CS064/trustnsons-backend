const orderService = require('../services/order.service');
const { successResponse, errorResponse } = require('../utils/response');

const index = async (req, res, next) => {
  try {
    const orders = await orderService.getAllOrders();
    return successResponse(res, 200, 'Daftar pesanan berhasil diambil.', orders);
  } catch (error) {
    return next(error);
  }
};

const lookup = async (req, res, next) => {
  try {
    const codes = String(req.query.codes || '')
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    const orders = await orderService.getOrdersByCodes(codes);
    return successResponse(res, 200, 'Pesanan pelanggan berhasil diambil.', orders);
  } catch (error) {
    return next(error);
  }
};

const dashboard = async (req, res, next) => {
  try {
    const periodMode = req.query.period_mode === 'month' ? 'month' : 'batch';
    const batch = req.query.batch ? String(req.query.batch) : 'Semua Batch';
    const month = req.query.month ? String(req.query.month) : 'Semua Bulan';
    const sizes =
      req.query.sizes !== undefined
        ? String(req.query.sizes)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : null;
    const colors =
      req.query.colors !== undefined
        ? String(req.query.colors)
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean)
        : null;

    const data = await orderService.getBatchDashboardData({
      periodMode,
      batch,
      month,
      sizes,
      colors,
    });
    return successResponse(res, 200, 'Data dasbor penjualan berhasil diambil.', data);
  } catch (error) {
    return next(error);
  }
};

const store = async (req, res, next) => {
  try {
    const result = await orderService.createPendingOrder(req.body);
    return successResponse(res, 201, 'Pesanan berhasil dibuat dengan status PENDING.', result);
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return errorResponse(res, 400, 'ID pesanan tidak valid.');
    }

    const updated = await orderService.updateOrder(orderId, req.body);
    return successResponse(res, 200, 'Pesanan berhasil diperbarui.', updated);
  } catch (error) {
    return next(error);
  }
};

const confirm = async (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return errorResponse(res, 400, 'ID pesanan tidak valid.');
    }

    const result = await orderService.confirmOrderAndDeductStock(orderId);
    return successResponse(
      res,
      200,
      'Pembayaran dikonfirmasi dan stok produk berhasil diperbarui.',
      result
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = { index, lookup, dashboard, store, update, confirm };
