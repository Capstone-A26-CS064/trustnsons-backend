import { pool } from '../db/pool.js'

const SELECT_PRODUK = `
  SELECT p.id, p.nama, p.deskripsi, p.harga, p.gambar_url, p.mockup_url, p.batch,
         COALESCE(
           json_agg(json_build_object('id', v.id, 'ukuran', v.ukuran, 'stok', v.stok)
                    ORDER BY v.id) FILTER (WHERE v.id IS NOT NULL),
           '[]'
         ) AS varian
  FROM products p
  LEFT JOIN product_variants v ON v.product_id = p.id
  WHERE p.aktif = TRUE
`

export async function listProducts(req, res) {
  const { rows } = await pool.query(`${SELECT_PRODUK} GROUP BY p.id ORDER BY p.id`)
  res.json(rows)
}

export async function getProduct(req, res) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) {
    return res.status(400).json({ pesan: 'ID produk tidak valid' })
  }
  const { rows } = await pool.query(`${SELECT_PRODUK} AND p.id = $1 GROUP BY p.id`, [id])
  if (rows.length === 0) {
    return res.status(404).json({ pesan: 'Produk tidak ditemukan' })
  }
  res.json(rows[0])
}