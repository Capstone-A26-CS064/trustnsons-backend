import jwt from 'jsonwebtoken'

export function verifyToken(req, res, next) {
  const header = req.headers.authorization || ''
  const [tipe, token] = header.split(' ')

  if (tipe !== 'Bearer' || !token) {
    return res.status(401).json({ pesan: 'Token tidak ditemukan' })
  }

  try {
    req.admin = jwt.verify(token, process.env.JWT_SECRET)
    next()
  } catch {
    res.status(401).json({ pesan: 'Token tidak valid atau kedaluwarsa' })
  }
}