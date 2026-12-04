require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('../src/config/database');

async function seedAdmin() {
  const username = 'admin';
  const plainPassword = 'admin123';

  try {
    const passwordHash = await bcrypt.hash(plainPassword, 10);
    await pool.query(
      `INSERT INTO admins (username, password_hash)
       VALUES ($1, $2)
       ON CONFLICT (username) DO NOTHING`,
      [username, passwordHash]
    );
    console.log(`Seeding selesai! Akun admin siap digunakan (username: ${username}).`);
  } catch (error) {
    console.error('Gagal melakukan seeding admin:', error.message);
  } finally {
    await pool.end();
  }
}

seedAdmin();
