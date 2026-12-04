const Joi = require('joi');

const orderItemInputSchema = Joi.object({
  product_variant_id: Joi.number().integer().positive().required().messages({
    'number.base': 'product_variant_id harus berupa angka.',
    'any.required': 'product_variant_id wajib diisi.',
  }),
  quantity: Joi.number().integer().min(1).required().messages({
    'number.min': 'Jumlah (quantity) minimal 1.',
    'any.required': 'Jumlah (quantity) wajib diisi.',
  }),
});

const createOrderSchema = Joi.object({
  customer_name: Joi.string().trim().min(2).max(120).required().messages({
    'string.empty': 'Nama pelanggan wajib diisi.',
    'any.required': 'Nama pelanggan wajib diisi.',
  }),
  customer_phone: Joi.string().trim().min(8).max(25).required().messages({
    'string.empty': 'Nomor WhatsApp/telepon pelanggan wajib diisi.',
    'any.required': 'Nomor WhatsApp/telepon pelanggan wajib diisi.',
  }),
  shipping_address: Joi.string().trim().min(5).required().messages({
    'string.empty': 'Alamat pengiriman wajib diisi.',
    'any.required': 'Alamat pengiriman wajib diisi.',
  }),
  items: Joi.array().items(orderItemInputSchema).min(1).required().messages({
    'array.min': 'Pesanan minimal harus memiliki 1 item.',
    'any.required': 'Daftar item pesanan wajib diisi.',
  }),
});

module.exports = { createOrderSchema };
