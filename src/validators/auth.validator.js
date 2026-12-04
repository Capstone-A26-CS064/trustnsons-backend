const Joi = require('joi');

const loginSchema = Joi.object({
  username: Joi.string().trim().min(3).max(50).required().messages({
    'string.empty': 'Username wajib diisi.',
    'any.required': 'Username wajib diisi.',
  }),
  password: Joi.string().min(4).required().messages({
    'string.empty': 'Password wajib diisi.',
    'any.required': 'Password wajib diisi.',
  }),
});

module.exports = { loginSchema };
