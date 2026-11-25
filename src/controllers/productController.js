import { pool } from '../db/pool.js'
import { withTransaction } from '../db/transaction.js'
import { HttpError } from '../utils/httpError.js'

const UKURAN_VALID = ['XS', 'S', 'M', 'L', 'XL', 'XXL']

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

async function ambilProduk(db, id) {
  const { rows } = await db.query(`${SELECT_PRODUK} AND p.id = $1 GROUP BY p.id`, [id])
  return rows[0] ?? null
}

function parseId(nilai, label = 'ID produk') {
  const id = Number(nilai)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, `${label} tidak valid`)
  return id
}

// Hanya kolom yang ada di sini yang bisa masuk ke query UPDATE
function validasiProduk(body, { semuaWajib }) {
  const b = body ?? {}
  const hasil = {}

  if (semuaWajib || b.nama !== undefined) {
    const nama = typeof b.nama === 'string' ? b.nama.trim() : ''
    if (nama.length < 2 || nama.length > 150) {
      throw new HttpError(400, 'Nama produk wajib diisi (2 sampai 150 karakter)')
    }
    hasil.nama = nama
  }

  if (semuaWajib || b.harga !== undefined) {
    if (!Number.isInteger(b.harga) || b.harga < 0) {
      throw new HttpError(400, 'Harga harus bilangan bulat 0 atau lebih (dalam Rupiah)')
    }
    hasil.harga = b.harga
  }

  if (b.deskripsi !== undefined) {
    if (b.deskripsi !== null && typeof b.deskripsi !== 'string') {
      throw new HttpError(400, 'Deskripsi harus berupa teks')
    }
    hasil.deskripsi = b.deskripsi?.trim() || null
  }

  if (b.batch !== undefined) {
    if (b.batch !== null && (!Number.isInteger(b.batch) || b.batch < 1)) {
      throw new HttpError(400, 'Batch harus bilangan bulat 1 atau lebih')
    }
    hasil.batch = b.batch
  }

  if (b.gambar_url !== undefined) {
    if (b.gambar_url !== null && (typeof b.gambar_url !== 'string' || !/^https?:\/\//.test(b.gambar_url))) {
      throw new HttpError(400, 'gambar_url harus berupa tautan http(s) atau null')
    }
    hasil.gambar_url = b.gambar_url
  }

  return hasil
}

function validasiVarian(varian) {
  if (varian === undefined) return []
  if (!Array.isArray(varian) || varian.length > 10) {
    throw new HttpError(400, 'Varian harus berupa daftar, maksimal 10 ukuran')
  }
  const dilihat = new Set()
  return varian.map((v) => {
    const ukuran = typeof v?.ukuran === 'string' ? v.ukuran.trim().toUpperCase() : ''
    if (!UKURAN_VALID.includes(ukuran)) {
      throw new HttpError(400, `Ukuran harus salah satu dari: ${UKURAN_VALID.join(', ')}`)
    }
    if (!Number.isInteger(v.stok) || v.stok < 0) {
      throw new HttpError(400, 'Stok harus bilangan bulat 0 atau lebih')
    }
    if (dilihat.has(ukuran)) throw new HttpError(400, `Ukuran ${ukuran} ditulis lebih dari sekali`)
    dilihat.add(ukuran)
    return { ukuran, stok: v.stok }
  })
}

// ---------- PUBLIK ----------

export async function listProducts(req, res) {
  const { rows } = await pool.query(`${SELECT_PRODUK} GROUP BY p.id ORDER BY p.id`)
  res.json(rows)
}

export async function getProduct(req, res) {
  const produk = await ambilProduk(pool, parseId(req.params.id))
  if (!produk) throw new HttpError(404, 'Produk tidak ditemukan')
  res.json(produk)
}

// ---------- ADMIN ----------

export async function createProduct(req, res) {
  const data = validasiProduk(req.body, { semuaWajib: true })
  const varian = validasiVarian(req.body?.varian)

  const produk = await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO products (nama, deskripsi, harga, gambar_url, batch)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [data.nama, data.deskripsi ?? null, data.harga, data.gambar_url ?? null, data.batch ?? null]
    )
    const id = rows[0].id

    for (const v of varian) {
      await db.query(
        'INSERT INTO product_variants (product_id, ukuran, stok) VALUES ($1, $2, $3)',
        [id, v.ukuran, v.stok]
      )
    }
    return ambilProduk(db, id)
  })

  res.status(201).json(produk)
}

export async function updateProduct(req, res) {
  const id = parseId(req.params.id)
  const data = validasiProduk(req.body, { semuaWajib: false })
  const kolom = Object.keys(data)
  if (kolom.length === 0) throw new HttpError(400, 'Tidak ada data yang diubah')

  const set = kolom.map((k, i) => `${k} = $${i + 1}`).join(', ')
  const { rowCount } = await pool.query(
    `UPDATE products SET ${set} WHERE id = $${kolom.length + 1} AND aktif = TRUE`,
    [...kolom.map((k) => data[k]), id]
  )
  if (rowCount === 0) throw new HttpError(404, 'Produk tidak ditemukan')

  res.json(await ambilProduk(pool, id))
}

export async function deleteProduct(req, res) {
  const id = parseId(req.params.id)
  const { rowCount } = await pool.query(
    'UPDATE products SET aktif = FALSE WHERE id = $1 AND aktif = TRUE',
    [id]
  )
  if (rowCount === 0) throw new HttpError(404, 'Produk tidak ditemukan')
  res.json({ pesan: 'Produk dinonaktifkan' })
}

export async function tambahVarian(req, res) {
  const id = parseId(req.params.id)
  const [v] = validasiVarian([req.body ?? {}])

  const produk = await ambilProduk(pool, id)
  if (!produk) throw new HttpError(404, 'Produk tidak ditemukan')

  try {
    await pool.query(
      'INSERT INTO product_variants (product_id, ukuran, stok) VALUES ($1, $2, $3)',
      [id, v.ukuran, v.stok]
    )
  } catch (err) {
    if (err.code === '23505') {
      throw new HttpError(409, `Ukuran ${v.ukuran} sudah ada pada produk ini`)
    }
    throw err
  }

  res.status(201).json(await ambilProduk(pool, id))
}

export async function updateStok(req, res) {
  const id = parseId(req.params.id, 'ID varian')
  const stok = req.body?.stok
  if (!Number.isInteger(stok) || stok < 0) {
    throw new HttpError(400, 'Stok harus bilangan bulat 0 atau lebih')
  }

  const { rows } = await pool.query(
    'UPDATE product_variants SET stok = $1 WHERE id = $2 RETURNING id, ukuran, stok',
    [stok, id]
  )
  if (rows.length === 0) throw new HttpError(404, 'Varian tidak ditemukan')
  res.json(rows[0])
}