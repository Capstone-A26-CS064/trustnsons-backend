const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/database');
const { successResponse, errorResponse } = require('../utils/response');

const login = async (req, res, next) => {
  const { username, password } = req.body;

  try {
    const result = await pool.query(
      'SELECT id, username, password_hash FROM admins WHERE username = $1',
      [username]
    );

    if (result.rows.length === 0) {
      return errorResponse(res, 401, 'Username atau password salah.');
    }

    const admin = result.rows[0];
    const isMatch = await bcrypt.compare(password, admin.password_hash);

    if (!isMatch) {
      return errorResponse(res, 401, 'Username atau password salah.');
    }

    const token = jwt.sign(
      { id: admin.id, username: admin.username, role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    return successResponse(res, 200, 'Login admin berhasil.', {
      token,
      admin: {
        id: admin.id,
        username: admin.username,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const registerCustomer = async (req, res, next) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const phone = String(req.body.phone || '').trim();
  const password = String(req.body.password || '');

  try {
    const existing = await pool.query(
      `SELECT id FROM users
       WHERE LOWER(email) = $1
          OR ($2 <> '' AND phone = $2)
       LIMIT 1`,
      [email, phone]
    );

    if (existing.rows.length > 0) {
      return errorResponse(res, 409, 'Email atau nomor WhatsApp sudah terdaftar.');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const id = crypto.randomUUID();

    const created = await pool.query(
      `INSERT INTO users (id, name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, $5, 'customer')
       RETURNING id, name, email, phone, role`,
      [id, name, email, phone || null, passwordHash]
    );

    const customer = created.rows[0];
    const token = jwt.sign(
      { id: customer.id, email: customer.email, role: customer.role || 'customer' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    return successResponse(res, 201, 'Registrasi akun berhasil.', {
      token,
      user: customer,
    });
  } catch (error) {
    return next(error);
  }
};

const loginCustomer = async (req, res, next) => {
  const identifier = String(req.body.identifier || req.body.email || req.body.phone || '').trim();
  const password = String(req.body.password || '');

  try {
    const normalizedEmail = identifier.toLowerCase();

    const result = await pool.query(
      `SELECT id, name, email, phone, password_hash, role
       FROM users
       WHERE LOWER(email) = $1 OR phone = $2
       LIMIT 1`,
      [normalizedEmail, identifier]
    );

    if (result.rows.length === 0) {
      return errorResponse(res, 401, 'Akun tidak ditemukan atau kata sandi salah.');
    }

    const customer = result.rows[0];
    const isMatch = await bcrypt.compare(password, customer.password_hash);

    if (!isMatch) {
      return errorResponse(res, 401, 'Akun tidak ditemukan atau kata sandi salah.');
    }

    const token = jwt.sign(
      { id: customer.id, email: customer.email, role: customer.role || 'customer' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    return successResponse(res, 200, 'Login berhasil.', {
      token,
      user: {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        role: customer.role || 'customer',
      },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  login,
  registerCustomer,
  loginCustomer,
};