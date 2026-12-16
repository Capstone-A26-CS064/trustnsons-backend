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

const registerCustomerSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).required().messages({
    'string.empty': 'Nama lengkap wajib diisi.',
    'any.required': 'Nama lengkap wajib diisi.',
  }),
  email: Joi.string().trim().email().max(160).required().messages({
    'string.empty': 'Email wajib diisi.',
    'string.email': 'Format email tidak valid.',
    'any.required': 'Email wajib diisi.',
  }),
  phone: Joi.string()
    .trim()
    .pattern(/^\+?[0-9]{8,20}$/)
    .required()
    .messages({
      'string.empty': 'No. WhatsApp wajib diisi.',
      'string.pattern.base': 'Format No. WhatsApp tidak valid.',
      'any.required': 'No. WhatsApp wajib diisi.',
    }),
  password: Joi.string().min(8).max(128).required().messages({
    'string.empty': 'Kata sandi wajib diisi.',
    'string.min': 'Kata sandi minimal 8 karakter.',
    'any.required': 'Kata sandi wajib diisi.',
  }),
});

const loginCustomerSchema = Joi.object({
  identifier: Joi.string().trim().min(3).max(160),
  email: Joi.string().trim().email().max(160).allow(''),
  phone: Joi.string().trim().max(30).allow(''),
  password: Joi.string().min(1).required().messages({
    'string.empty': 'Kata sandi wajib diisi.',
    'any.required': 'Kata sandi wajib diisi.',
  }),
}).or('identifier', 'email', 'phone');

module.exports = {
  loginSchema,
  registerCustomerSchema,
  loginCustomerSchema,
};