const Joi = require('joi');

const generateContentSchema = Joi.object({
  feature_type: Joi.string().trim().min(2).max(30).default('copywriting'),
  prompt: Joi.string().trim().min(3).max(2000).required().messages({
    'string.empty': 'Prompt wajib diisi.',
    'any.required': 'Prompt wajib diisi.',
  }),
  product_id: Joi.number().integer().positive().optional().allow(null),
  options: Joi.object().unknown(true).optional().default({}),
});

const sizeRecommendationSchema = Joi.object({
  lebar_dada_cm: Joi.number().positive().required().messages({
    'number.base': 'lebar_dada_cm harus berupa angka.',
    'number.positive': 'lebar_dada_cm harus lebih dari 0.',
    'any.required': 'lebar_dada_cm wajib diisi.',
  }),
  panjang_baju_cm: Joi.number().positive().required().messages({
    'number.base': 'panjang_baju_cm harus berupa angka.',
    'number.positive': 'panjang_baju_cm harus lebih dari 0.',
    'any.required': 'panjang_baju_cm wajib diisi.',
  }),
  fit_preference: Joi.string().trim().min(2).max(30).optional().default('regular'),
});

const salesSummarySchema = Joi.object({
  date: Joi.string().trim().optional(),
  orders: Joi.array()
    .items(
      Joi.object({
        order_id: Joi.alternatives().try(Joi.string(), Joi.number()).required(),
        waktu: Joi.string().required(),
        produk: Joi.string().required(),
        varian: Joi.string().allow('', null).default(null),
        qty: Joi.number().integer().min(1).required(),
        harga: Joi.number().min(0).required(),
        kanal: Joi.string().allow('', null).default(null),
      }).unknown(false)
    )
    .optional()
    .default([]),
});

const applyMockupSchema = Joi.object({
  product_id: Joi.number().integer().positive().required().messages({
    'number.base': 'product_id harus berupa angka.',
    'number.integer': 'product_id harus berupa bilangan bulat.',
    'number.positive': 'product_id harus lebih dari 0.',
    'any.required': 'product_id wajib diisi.',
  }),
  mockup_image_url: Joi.string().trim().min(1).max(1000).required().messages({
    'string.empty': 'mockup_image_url wajib diisi.',
    'any.required': 'mockup_image_url wajib diisi.',
  }),
  target: Joi.string().valid('mockup', 'back').optional().default('mockup'),
});

module.exports = {
  generateContentSchema,
  sizeRecommendationSchema,
  salesSummarySchema,
  applyMockupSchema,
};