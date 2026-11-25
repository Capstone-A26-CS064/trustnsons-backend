import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import productRoutes from './routes/products.js'
import authRoutes from './routes/auth.js'
import orderRoutes from './routes/orders.js'
import variantRoutes from './routes/variants.js'

const app = express()

app.use(cors({ origin: process.env.CORS_ORIGIN }))
app.use(express.json())

app.get('/api/health', (req, res) => res.json({ status: 'ok' }))
app.use('/api/products', productRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/orders', orderRoutes)
app.use('/api/variants', variantRoutes)

app.use((req, res) => res.status(404).json({ pesan: 'Endpoint tidak ditemukan' }))

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ pesan: 'Format JSON tidak valid' })
  }
  if (err.status) {
    return res.status(err.status).json({ pesan: err.message })
  }
  console.error(err)
  res.status(500).json({ pesan: 'Terjadi kesalahan pada server' })
})

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log(`Server jalan di http://localhost:${PORT}`))