const Joi = require('joi');

const sizeRecommendationSchema = Joi.object({
  lebar_dada_cm: Joi.number().min(35).max(75).required().messages({
    'number.base': 'lebar_dada_cm harus berupa angka.',
    'number.min': 'lebar_dada_cm di luar rentang (35-75 cm).',
    'number.max': 'lebar_dada_cm di luar rentang (35-75 cm).',
    'any.required': 'lebar_dada_cm wajib diisi.',
  }),
  panjang_baju_cm: Joi.number().min(50).max(90).required().messages({
    'number.base': 'panjang_baju_cm harus berupa angka.',
    'number.min': 'panjang_baju_cm di luar rentang (50-90 cm).',
    'number.max': 'panjang_baju_cm di luar rentang (50-90 cm).',
    'any.required': 'panjang_baju_cm wajib diisi.',
  }),
  fit_preference: Joi.string()
    .trim()
    .valid('slim', 'regular', 'loose')
    .optional()
    .default('regular')
    .messages({
      'any.only': 'fit_preference harus bernilai slim, regular, atau loose.',
    }),
  tinggi_cm: Joi.number().min(140).max(210).optional().allow(null).messages({
    'number.base': 'tinggi_cm harus berupa angka.',
    'number.min': 'tinggi_cm di luar rentang (140-210 cm).',
    'number.max': 'tinggi_cm di luar rentang (140-210 cm).',
  }),
  berat_kg: Joi.number().min(35).max(150).optional().allow(null).messages({
    'number.base': 'berat_kg harus berupa angka.',
    'number.min': 'berat_kg di luar rentang (35-150 kg).',
    'number.max': 'berat_kg di luar rentang (35-150 kg).',
  }),
});

const transactionItemSchema = Joi.object({
  order_id: Joi.alternatives().try(Joi.string(), Joi.number()).required(),
  time: Joi.string().allow('', null).optional(),
  waktu: Joi.string().allow('', null).optional(),
  product: Joi.string().allow('', null).optional(),
  produk: Joi.string().allow('', null).optional(),
  variant: Joi.string().allow('', null).optional(),
  varian: Joi.string().allow('', null).optional(),
  qty: Joi.number().integer().min(1).required(),
  unit_price: Joi.number().min(0).optional(),
  harga: Joi.number().min(0).optional(),
  channel: Joi.string().allow('', null).optional(),
  kanal: Joi.string().allow('', null).optional(),
});

const salesSummarySchema = Joi.object({
  date: Joi.string().trim().optional(),
  transactions: Joi.array().items(transactionItemSchema).optional(),
  orders: Joi.array().items(transactionItemSchema).optional(),
  previous_day: Joi.object({
    revenue: Joi.number().min(0).optional(),
    orders: Joi.number().integer().min(0).optional(),
  })
    .optional()
    .allow(null),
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
  sizeRecommendationSchema,
  salesSummarySchema,
  applyMockupSchema,
};