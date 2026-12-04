const Joi = require('joi');

const generateContentSchema = Joi.object({
  feature_type: Joi.string()
    .trim()
    .min(2)
    .max(30)
    .default('copywriting')
    .messages({
      'string.empty': 'feature_type tidak boleh kosong.',
    }),
  prompt: Joi.string().trim().min(3).max(2000).required().messages({
    'string.empty': 'Prompt wajib diisi.',
    'any.required': 'Prompt wajib diisi.',
  }),
  product_id: Joi.number().integer().positive().optional().allow(null),
  options: Joi.object().unknown(true).optional().default({}),
});

module.exports = { generateContentSchema };
