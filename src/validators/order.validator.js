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
  color: Joi.string().trim().min(1).max(50).invalid('Unknown', 'unknown').required().messages({
    'string.empty': 'Warna produk wajib diisi.',
    'any.required': 'Warna produk wajib diisi.',
    'any.invalid': 'Warna produk tidak boleh Unknown.',
  }),
});

const createOrderSchema = Joi.object({
  customer_name: Joi.string().trim().min(2).max(120).required().messages({
    'string.empty': 'Nama pelanggan wajib diisi.',
    'any.required': 'Nama pelanggan wajib diisi.',
  }),
  customer_phone: Joi.string().trim().min(1).max(25).required().messages({
    'string.empty': 'Nomor WhatsApp/telepon pelanggan wajib diisi.',
    'any.required': 'Nomor WhatsApp/telepon pelanggan wajib diisi.',
  }),
  shipping_address: Joi.string().trim().min(3).required().messages({
    'string.empty': 'Alamat pengiriman wajib diisi.',
    'any.required': 'Alamat pengiriman wajib diisi.',
  }),
  source: Joi.string().trim().max(30).allow('', null).optional(),
  payment_method: Joi.string().trim().max(50).allow('', null).optional(),
  courier: Joi.string().trim().max(80).allow('', null).optional(),
  shipping_cost: Joi.number().integer().min(0).allow(null).optional(),
  notes: Joi.string().trim().max(500).allow('', null).optional(),
  maps_url: Joi.string().trim().max(500).allow('', null).optional(),
  customer_user_id: Joi.string().trim().max(120).allow('', null).optional(),
  status: Joi.string().valid('PENDING', 'WAITING_PAYMENT').optional(),
  items: Joi.array().items(orderItemInputSchema).min(1).required().messages({
    'array.min': 'Pesanan minimal harus memiliki 1 item.',
    'any.required': 'Daftar item pesanan wajib diisi.',
  }),
});

const updateOrderSchema = Joi.object({
  courier: Joi.string().trim().max(80).allow('', null).optional(),
  shipping_cost: Joi.number().integer().min(0).allow(null).optional(),
  tracking_number: Joi.string().trim().max(100).allow('', null).optional(),
  status: Joi.string()
    .valid('PENDING', 'WAITING_PAYMENT', 'CONFIRMED', 'SHIPPED', 'COMPLETED', 'CANCELLED')
    .optional(),
  payment_status: Joi.string().valid('Menunggu', 'Lunas', 'Dibatalkan').optional(),
}).min(1);

module.exports = { createOrderSchema, updateOrderSchema };
