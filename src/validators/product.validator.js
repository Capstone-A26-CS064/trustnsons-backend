const Joi = require('joi');

const variantItemSchema = Joi.object({
  size: Joi.string().trim().uppercase().min(1).max(10).required(),
  stock: Joi.number().integer().min(0).required(),
});

// URL biasa, path foto bawaan frontend, atau foto unggahan (data URL)
const imageValue = Joi.string()
  .pattern(/^(https?:\/\/|\/images\/|data:image\/(png|jpeg|webp);base64,)/)
  .allow('', null)
  .messages({ 'string.pattern.base': 'Format foto produk tidak didukung.' });

const text = (max) => Joi.string().trim().max(max).allow('', null);

const createProductSchema = Joi.object({
  name: Joi.string().trim().min(2).max(150).required(),
  batch_name: Joi.string().trim().min(1).max(100).required(),
  description: Joi.string().allow('', null).optional(),
  price: Joi.number().integer().min(1000).required(),
  category: text(50),
  color: Joi.string().trim().min(1).max(50).invalid('Unknown', 'unknown').required().messages({
    'string.empty': 'Warna produk wajib diisi.',
    'any.required': 'Warna produk wajib diisi.',
    'any.invalid': 'Warna produk tidak boleh bernilai Unknown.',
  }),
  material: text(150),
  fit: text(100),
  original_image_url: imageValue,
  back_image_url: imageValue,
  mockup_image_url: imageValue,
  is_active: Joi.boolean().optional(),
  variants: Joi.array().items(variantItemSchema).min(1).required().messages({
    'array.min': 'Minimal harus ada 1 varian ukuran produk.',
  }),
});

const updateProductSchema = Joi.object({
  name: Joi.string().trim().min(2).max(150).optional(),
  batch_name: Joi.string().trim().min(1).max(100).optional(),
  description: Joi.string().allow('', null).optional(),
  price: Joi.number().integer().min(1000).optional(),
  category: text(50),
  color: Joi.string().trim().min(1).max(50).invalid('Unknown', 'unknown').optional().messages({
    'string.empty': 'Warna produk tidak boleh kosong.',
    'any.invalid': 'Warna produk tidak boleh bernilai Unknown.',
  }),
  material: text(150),
  fit: text(100),
  original_image_url: imageValue,
  back_image_url: imageValue,
  mockup_image_url: imageValue,
  is_active: Joi.boolean().optional(),
  variants: Joi.array().items(variantItemSchema).min(1).optional(),
});

const bestSellersConfigSchema = Joi.object({
  mode: Joi.string().valid('auto', 'manual').required().messages({
    'any.only': 'mode harus bernilai auto atau manual.',
    'any.required': 'mode wajib diisi.',
  }),
  product_ids: Joi.array()
    .items(Joi.number().integer().positive())
    .max(3)
    .default([])
    .messages({
      'array.max': 'Maksimal 3 produk dapat dipilih untuk Terlaris Bulan Ini.',
    }),
});

module.exports = { createProductSchema, updateProductSchema, bestSellersConfigSchema };
