const Joi = require('joi');

const variantItemSchema = Joi.object({
  size: Joi.string().trim().uppercase().min(1).max(10).required(),
  stock: Joi.number().integer().min(0).required(),
});

const createProductSchema = Joi.object({
  name: Joi.string().trim().min(2).max(150).required(),
  batch_name: Joi.string().trim().min(1).max(100).required(),
  description: Joi.string().allow('', null).optional(),
  price: Joi.number().integer().min(1000).required(),
  original_image_url: Joi.string().uri().allow('', null).optional(),
  mockup_image_url: Joi.string().uri().allow('', null).optional(),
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
  original_image_url: Joi.string().uri().allow('', null).optional(),
  mockup_image_url: Joi.string().uri().allow('', null).optional(),
  is_active: Joi.boolean().optional(),
  variants: Joi.array().items(variantItemSchema).min(1).optional(),
});

module.exports = { createProductSchema, updateProductSchema };
