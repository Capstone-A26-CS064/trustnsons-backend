import 'dotenv/config'
import bcrypt from 'bcrypt'
import { pool } from '../src/db/pool.js'

const [username, password] = process.argv.slice(2)

if (!username || !password || password.length < 8) {
  console.error('Pakai: node scripts/createAdmin.js <username> <password minimal 8 karakter>')
  process.exit(1)
}

const hash = await bcrypt.hash(password, 10)
await pool.query(
  `INSERT INTO admins (username, password_hash) VALUES ($1, $2)
   ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
  [username, hash]
)
console.log(`Admin "${username}" siap dipakai`)
await pool.end()