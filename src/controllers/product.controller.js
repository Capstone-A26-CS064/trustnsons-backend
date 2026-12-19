const productService = require('../services/product.service');
const { successResponse, errorResponse } = require('../utils/response');

const index = async (req, res, next) => {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const products = await productService.getAllProducts(includeInactive);
    return successResponse(res, 200, 'Daftar produk berhasil diambil.', products);
  } catch (error) {
    return next(error);
  }
};

const show = async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return errorResponse(res, 400, 'ID produk tidak valid.');
    }

    const product = await productService.getProductById(productId);
    if (!product) {
      return errorResponse(res, 404, 'Produk tidak ditemukan.');
    }

    return successResponse(res, 200, 'Detail produk berhasil diambil.', product);
  } catch (error) {
    return next(error);
  }
};

const store = async (req, res, next) => {
  try {
    const created = await productService.createProduct(req.body);
    return successResponse(res, 201, 'Produk baru berhasil ditambahkan.', created);
  } catch (error) {
    return next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return errorResponse(res, 400, 'ID produk tidak valid.');
    }

    const updated = await productService.updateProduct(productId, req.body);
    if (!updated) {
      return errorResponse(res, 404, 'Produk tidak ditemukan.');
    }

    return successResponse(res, 200, 'Produk berhasil diperbarui.', updated);
  } catch (error) {
    return next(error);
  }
};

const destroy = async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return errorResponse(res, 400, 'ID produk tidak valid.');
    }

    const deleted = await productService.deleteProduct(productId);
    if (!deleted) {
      return errorResponse(res, 404, 'Produk tidak ditemukan.');
    }

    return successResponse(res, 200, 'Produk berhasil dihapus.');
  } catch (error) {
    return next(error);
  }
};

const bestSellers = async (req, res, next) => {
  try {
    const data = await productService.getBestSellers();
    return successResponse(res, 200, 'Produk terlaris berhasil diambil.', data);
  } catch (error) {
    return next(error);
  }
};

const updateBestSellers = async (req, res, next) => {
  try {
    const data = await productService.updateBestSellersConfig(req.body);
    return successResponse(
      res,
      200,
      'Pengaturan produk terlaris berhasil disimpan.',
      data
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = { index, show, store, update, destroy, bestSellers, updateBestSellers };
