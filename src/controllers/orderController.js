import { pool } from '../db/pool.js'
import { withTransaction } from '../db/transaction.js'
import { HttpError } from '../utils/httpError.js'

const STATUS_VALID = ['Tertunda', 'Lunas', 'Batal']

function parseId(nilai) {
  const id = Number(nilai)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'ID pesanan tidak valid')
  return id
}

function validasiOrder(body) {
  const { nama, kontak, alamat, catatan, items } = body ?? {}

  const namaBersih = typeof nama === 'string' ? nama.trim() : ''
  if (namaBersih.length < 2 || namaBersih.length > 100) {
    throw new HttpError(400, 'Nama wajib diisi (2 sampai 100 karakter)')
  }

  const nomor = String(kontak ?? '').replace(/\D/g, '')
  if (nomor.length < 9 || nomor.length > 15) {
    throw new HttpError(400, 'Nomor kontak harus 9 sampai 15 digit')
  }

  const alamatBersih = typeof alamat === 'string' ? alamat.trim() : ''
  if (!alamatBersih) throw new HttpError(400, 'Alamat wajib diisi')

  if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
    throw new HttpError(400, 'Pesanan harus berisi 1 sampai 20 item')
  }

  // Gabungkan item dengan variant_id yang sama
  const gabung = new Map()
  for (const it of items) {
    const valid =
      Number.isInteger(it?.variant_id) &&
      Number.isInteger(it?.jumlah) &&
      it.jumlah >= 1 &&
      it.jumlah <= 100
    if (!valid) {
      throw new HttpError(400, 'Setiap item butuh variant_id dan jumlah (bilangan bulat 1 sampai 100)')
    }
    gabung.set(it.variant_id, (gabung.get(it.variant_id) ?? 0) + it.jumlah)
  }

  return {
    nama: namaBersih,
    kontak: nomor,
    alamat: alamatBersih,
    catatan: typeof catatan === 'string' && catatan.trim() ? catatan.trim() : null,
    items: [...gabung].map(([variant_id, jumlah]) => ({ variant_id, jumlah })),
  }
}

async function ambilOrderLengkap(db, id) {
  const { rows } = await db.query(
    `SELECT id, nama, kontak, alamat, catatan, status, total, created_at, confirmed_at
     FROM orders WHERE id = $1`,
    [id]
  )
  if (rows.length === 0) return null

  const { rows: items } = await db.query(
    `SELECT oi.variant_id, p.nama AS produk, v.ukuran, oi.jumlah, oi.harga_satuan
     FROM order_items oi
     JOIN product_variants v ON v.id = oi.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE oi.order_id = $1
     ORDER BY oi.id`,
    [id]
  )
  return { ...rows[0], items }
}

// PUBLIK: pelanggan mengirim form. Status Tertunda, stok BELUM dipotong.
export async function createOrder(req, res) {
  const data = validasiOrder(req.body)

  const order = await withTransaction(async (db) => {
    const ids = data.items.map((i) => i.variant_id)
    const { rows: varian } = await db.query(
      `SELECT v.id, v.ukuran, v.stok, p.nama AS produk, p.harga
       FROM product_variants v
       JOIN products p ON p.id = v.product_id
       WHERE v.id = ANY($1::int[]) AND p.aktif = TRUE`,
      [ids]
    )
    const peta = new Map(varian.map((v) => [v.id, v]))

    let total = 0
    const items = data.items.map((it) => {
      const v = peta.get(it.variant_id)
      if (!v) throw new HttpError(404, `Varian ${it.variant_id} tidak ditemukan`)
      if (v.stok < it.jumlah) {
        throw new HttpError(409, `Stok ${v.produk} ukuran ${v.ukuran} tidak cukup (tersisa ${v.stok})`)
      }
      total += v.harga * it.jumlah // harga dari database, bukan dari frontend
      return {
        variant_id: v.id,
        produk: v.produk,
        ukuran: v.ukuran,
        jumlah: it.jumlah,
        harga_satuan: v.harga,
      }
    })

    const { rows } = await db.query(
      `INSERT INTO orders (nama, kontak, alamat, catatan, total)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, nama, kontak, alamat, catatan, status, total, created_at`,
      [data.nama, data.kontak, data.alamat, data.catatan, total]
    )
    const baru = rows[0]

    for (const it of items) {
      await db.query(
        `INSERT INTO order_items (order_id, variant_id, jumlah, harga_satuan)
         VALUES ($1, $2, $3, $4)`,
        [baru.id, it.variant_id, it.jumlah, it.harga_satuan]
      )
    }
    return { ...baru, items }
  })

  res.status(201).json(order)
}

// ADMIN: daftar pesanan
export async function listOrders(req, res) {
  const { status } = req.query
  if (status && !STATUS_VALID.includes(status)) {
    throw new HttpError(400, 'Status harus Tertunda, Lunas, atau Batal')
  }
  const page = Math.max(parseInt(req.query.page) || 1, 1)
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100)

  const params = []
  let where = ''
  if (status) {
    params.push(status)
    where = 'WHERE status = $1'
  }

  const { rows: hitung } = await pool.query(
    `SELECT COUNT(*)::int AS jumlah FROM orders ${where}`,
    params
  )
  const { rows } = await pool.query(
    `SELECT id, nama, kontak, status, total, created_at
     FROM orders ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit]
  )

  res.json({ data: rows, page, limit, total_data: hitung[0].jumlah })
}

// ADMIN: detail pesanan
export async function getOrder(req, res) {
  const order = await ambilOrderLengkap(pool, parseId(req.params.id))
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan')
  res.json(order)
}

// ADMIN: konfirmasi pembayaran, ubah ke Lunas, potong stok (satu transaksi)
export async function confirmOrder(req, res) {
  const id = parseId(req.params.id)

  const hasil = await withTransaction(async (db) => {
    // Kunci baris pesanan: klik ganda tidak bisa memotong stok dua kali
    const { rows } = await db.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [id])
    if (rows.length === 0) throw new HttpError(404, 'Pesanan tidak ditemukan')
    if (rows[0].status !== 'Tertunda') {
      throw new HttpError(409, `Pesanan sudah berstatus ${rows[0].status}`)
    }

    const { rows: items } = await db.query(
      'SELECT variant_id, jumlah FROM order_items WHERE order_id = $1 ORDER BY variant_id',
      [id]
    )

    const stokTerbaru = []
    for (const it of items) {
      const { rows: varian } = await db.query(
        `UPDATE product_variants
         SET stok = stok - $1
         WHERE id = $2 AND stok >= $1
         RETURNING id AS variant_id, ukuran, stok`,
        [it.jumlah, it.variant_id]
      )
      if (varian.length === 0) {
        throw new HttpError(409, 'Stok saat ini tidak cukup, konfirmasi dibatalkan')
      }
      stokTerbaru.push(varian[0])
    }

    const { rows: upd } = await db.query(
      `UPDATE orders SET status = 'Lunas', confirmed_at = NOW()
       WHERE id = $1 RETURNING id, status, confirmed_at`,
      [id]
    )
    return { ...upd[0], stok_terbaru: stokTerbaru }
  })

  res.json(hasil)
}

// ADMIN: batalkan pesanan yang masih Tertunda
export async function cancelOrder(req, res) {
  const id = parseId(req.params.id)

  const { rows } = await pool.query(
    `UPDATE orders SET status = 'Batal'
     WHERE id = $1 AND status = 'Tertunda'
     RETURNING id, status`,
    [id]
  )
  if (rows.length > 0) return res.json(rows[0])

  const { rows: ada } = await pool.query('SELECT status FROM orders WHERE id = $1', [id])
  if (ada.length === 0) throw new HttpError(404, 'Pesanan tidak ditemukan')
  throw new HttpError(409, `Pesanan sudah berstatus ${ada[0].status}`)
}