const express = require('express');
const {
  login,
  registerCustomer,
  loginCustomer,
} = require('../../controllers/auth.controller');
const validate = require('../../middlewares/validate.middleware');
const {
  loginSchema,
  registerCustomerSchema,
  loginCustomerSchema,
} = require('../../validators/auth.validator');

const router = express.Router();

// Admin
router.post('/login', validate(loginSchema), login);

// Customer (tabel users)
router.post('/customer/register', validate(registerCustomerSchema), registerCustomer);
router.post('/customer/login', validate(loginCustomerSchema), loginCustomer);

module.exports = router;