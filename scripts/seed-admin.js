require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('../src/config/database');

async function seedAdmin() {
  const username = 'admin';
  const plainPassword = process.env.ADMIN_PASSWORD;

  if (!plainPassword || plainPassword.length < 8) {
    console.error('Isi ADMIN_PASSWORD (minimal 8 karakter) di .env terlebih dahulu.');
    process.exitCode = 1;
    await pool.end();
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(plainPassword, 10);
    await pool.query(
      `INSERT INTO admins (username, password_hash)
       VALUES ($1, $2)
       ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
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
