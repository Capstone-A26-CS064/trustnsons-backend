import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { pool } from '../db/pool.js'

export async function login(req, res) {
  const { username, password } = req.body ?? {}

  if (!username || !password) {
    return res.status(400).json({ pesan: 'Username dan password wajib diisi' })
  }

  const { rows } = await pool.query(
    'SELECT id, username, password_hash FROM admins WHERE username = $1',
    [username]
  )
  const admin = rows[0]
  const cocok = admin && (await bcrypt.compare(password, admin.password_hash))

  if (!cocok) {
    return res.status(401).json({ pesan: 'Username atau password salah' })
  }

  const token = jwt.sign(
    { id: admin.id, username: admin.username },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  )

  res.json({ token, admin: { id: admin.id, username: admin.username } })
}