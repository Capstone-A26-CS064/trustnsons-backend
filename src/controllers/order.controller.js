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

const store = async (req, res, next) => {
  try {
    const result = await orderService.createPendingOrder(req.body);
    return successResponse(res, 201, 'Pesanan berhasil dibuat dengan status PENDING.', result);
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

const storeManual = async (req, res, next) => {
  try {
    const order = await orderService.createManualOrder(req.body);
    return successResponse(res, 201, 'Pesanan berhasil dicatat.', { order });
  } catch (error) {
    return next(error);
  }
};

const track = async (req, res, next) => {
  try {
    const order = await orderService.trackOrder(req.body.order_code, req.body.phone);
    if (!order) return errorResponse(res, 404, 'Pesanan tidak ditemukan.');
    return successResponse(res, 200, 'Pesanan ditemukan.', order);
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

    const order = await orderService.updateOrder(orderId, req.body);
    if (!order) return errorResponse(res, 404, 'Pesanan tidak ditemukan.');
    return successResponse(res, 200, 'Pesanan berhasil diperbarui.', order);
  } catch (error) {
    return next(error);
  }
};

module.exports = { index, store, confirm, storeManual, track, update };
