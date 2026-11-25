import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import productRoutes from './routes/products.js'
import authRoutes from './routes/auth.js'

const app = express()

app.use(cors({ origin: process.env.CORS_ORIGIN }))
app.use(express.json())

app.get('/api/health', (req, res) => res.json({ status: 'ok' }))
app.use('/api/products', productRoutes)

// Penangan error terakhir
app.use((err, req, res, next) => {
  console.error(err)
  res.status(500).json({ pesan: 'Terjadi kesalahan pada server' })
})

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log(`Server jalan di http://localhost:${PORT}`))

app.use('/api/auth', authRoutes)