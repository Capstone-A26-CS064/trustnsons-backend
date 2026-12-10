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
  payment_method: Joi.string().trim().max(50).allow(''),
  notes: Joi.string().trim().max(500).allow(''),
  maps_url: Joi.string().uri().allow(''),
});

const manualOrderSchema = Joi.object({
  customer_name: Joi.string().trim().min(1).max(120).required(),
  customer_phone: Joi.string().trim().max(25).allow(''),
  source: Joi.string().trim().max(30).required(),
  is_paid: Joi.boolean().required(),
  items: Joi.array().items(orderItemInputSchema).min(1).required(),
});

const trackOrderSchema = Joi.object({
  order_code: Joi.string().trim().max(50).required(),
  phone: Joi.string().trim().min(8).max(25).required(),
});

const updateOrderSchema = Joi.object({
  shipping_cost: Joi.number().integer().min(0),
  courier: Joi.string().trim().min(2).max(50),
  tracking_number: Joi.string().trim().min(3).max(100),
  status: Joi.string().valid('COMPLETED', 'CANCELLED'),
})
  .and('shipping_cost', 'courier')
  .xor('shipping_cost', 'tracking_number', 'status')
  .messages({ 'object.xor': 'Kirim satu jenis perubahan saja: ongkir, resi, atau status.' });

module.exports = {
  createOrderSchema,
  manualOrderSchema,
  trackOrderSchema,
  updateOrderSchema,
};
