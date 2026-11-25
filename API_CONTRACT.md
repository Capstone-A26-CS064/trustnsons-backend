# API Contract: Trust & Sons Backend

Dokumen ini adalah kesepakatan format request dan response antara backend (Widya), frontend (Dilla), tim AI (Rafli, Triya), dan tim Data Science (Rasyid, Putu).

**Status dokumen:** DRAF v0.1. Perubahan dibahas di grup, lalu dokumen ini diperbarui lewat Pull Request.

Keterangan status endpoint:

- ✅ Sudah jalan di backend
- 🚧 Draf, belum dibuat, format masih bisa berubah
- ❓ Menunggu keputusan tim (lihat bagian "Pertanyaan terbuka")

---

## 1. Konvensi umum

| Hal | Aturan |
|---|---|
| Base URL (lokal) | `http://localhost:3000/api` |
| Base URL (produksi) | Diisi setelah deploy |
| Format data | JSON (`Content-Type: application/json`), kecuali unggah file (`multipart/form-data`) |
| Nama field | Bahasa Indonesia, huruf kecil, snake_case (contoh: `gambar_url`) |
| Harga | Bilangan bulat dalam Rupiah (contoh: `95000`), bukan string |
| Waktu | ISO 8601 UTC (contoh: `2026-11-25T09:30:00.000Z`) |
| Autentikasi admin | Header `Authorization: Bearer <token>` |
| Format error | `{ "pesan": "Penjelasan singkat dalam bahasa Indonesia" }` |

### Kode status

| Kode | Arti |
|---|---|
| 200 | Berhasil |
| 201 | Data berhasil dibuat |
| 400 | Input tidak valid atau tidak lengkap |
| 401 | Belum login, atau token salah/kedaluwarsa |
| 404 | Data tidak ditemukan |
| 409 | Konflik (contoh: stok tidak cukup, pesanan sudah dikonfirmasi) |
| 502 | Layanan AI mengembalikan error |
| 503 | Layanan AI tidak dapat dijangkau |
| 500 | Kesalahan server |

### Status pesanan

`Tertunda` → `Lunas` atau `Batal`. Pesanan yang sudah `Lunas` atau `Batal` tidak bisa diubah lagi.

---

## 2. Endpoint publik (tanpa login)

### ✅ `GET /api/health`

Cek server hidup.

```json
{ "status": "ok" }
```

### ✅ `GET /api/products`

Daftar produk aktif beserta varian ukuran dan stok.

Response `200`:

```json
[
  {
    "id": 1,
    "nama": "Kaos Polos Batch 4",
    "deskripsi": "Kaos katun, produk terbatas",
    "harga": 95000,
    "gambar_url": null,
    "mockup_url": null,
    "batch": 4,
    "varian": [
      { "id": 1, "ukuran": "S", "stok": 5 },
      { "id": 2, "ukuran": "M", "stok": 8 },
      { "id": 3, "ukuran": "L", "stok": 5 },
      { "id": 4, "ukuran": "XL", "stok": 2 }
    ]
  }
]
```

Catatan untuk frontend:

- `gambar_url` dan `mockup_url` bisa `null`. Tampilkan gambar cadangan (placeholder) kalau kosong.
- Varian dengan `stok: 0` ditampilkan sebagai "Habis" dan tidak bisa dipilih.

### ✅ `GET /api/products/:id`

Satu produk, bentuk sama seperti satu elemen di atas.

| Kode | Kondisi | Response |
|---|---|---|
| 200 | Ditemukan | Objek produk |
| 400 | `:id` bukan angka | `{ "pesan": "ID produk tidak valid" }` |
| 404 | Tidak ada | `{ "pesan": "Produk tidak ditemukan" }` |

### 🚧 `POST /api/orders`

Pelanggan mengirim form pemesanan. Pesanan disimpan dengan status `Tertunda`. **Stok belum dipotong** pada tahap ini.

Request:

```json
{
  "nama": "Budi Santoso",
  "kontak": "081234567890",
  "alamat": "Jl. Contoh No. 1, Balikpapan",
  "catatan": "Tolong dibungkus rapi",
  "items": [
    { "variant_id": 2, "jumlah": 2 }
  ]
}
```

Aturan validasi:

| Field | Aturan |
|---|---|
| `nama` | Wajib, 2 sampai 100 karakter |
| `kontak` | Wajib, nomor WhatsApp, 9 sampai 15 digit |
| `alamat` | Wajib |
| `catatan` | Opsional |
| `items` | Wajib, minimal 1 item |
| `items[].variant_id` | Wajib, harus ada di database |
| `items[].jumlah` | Wajib, bilangan bulat 1 atau lebih |

Harga dan total **dihitung server** dari database. Harga dari frontend diabaikan, supaya tidak bisa dimanipulasi.

Response `201`:

```json
{
  "id": 12,
  "nama": "Budi Santoso",
  "kontak": "081234567890",
  "alamat": "Jl. Contoh No. 1, Balikpapan",
  "catatan": "Tolong dibungkus rapi",
  "status": "Tertunda",
  "total": 190000,
  "created_at": "2026-11-25T09:30:00.000Z",
  "items": [
    {
      "variant_id": 2,
      "produk": "Kaos Polos Batch 4",
      "ukuran": "M",
      "jumlah": 2,
      "harga_satuan": 95000
    }
  ]
}
```

Error:

| Kode | Kondisi |
|---|---|
| 400 | Field wajib kosong atau format salah |
| 404 | `variant_id` tidak ditemukan |
| 409 | Stok kurang dari jumlah yang dipesan |

Frontend memakai respons ini untuk membuat link WhatsApp (`wa.me`), dengan `id` sebagai nomor pesanan di teks pesan.

### 🚧❓ `POST /api/size-recommendation`

Rekomendasi ukuran dari tinggi dan berat badan. Backend meneruskan ke layanan AI (FastAPI). Tinggi dan berat **tidak disimpan** bersama identitas pelanggan.

Request:

```json
{
  "tinggi_cm": 170,
  "berat_kg": 65,
  "preferensi_fit": "regular"
}
```

| Field | Aturan (usulan, disepakati dengan tim AI) |
|---|---|
| `tinggi_cm` | Angka, 100 sampai 220 |
| `berat_kg` | Angka, 30 sampai 200 |
| `preferensi_fit` | `"slim"`, `"regular"`, atau `"loose"` |

Response `200`:

```json
{
  "ukuran": "M",
  "confidence": 0.87
}
```

`confidence` berupa angka 0 sampai 1. Target waktu respons maksimal 5 detik.

Error:

| Kode | Kondisi |
|---|---|
| 400 | Input kosong, bukan angka, atau di luar rentang |
| 503 | Layanan AI tidak dapat dijangkau |

Saat 503, frontend menampilkan pesan ramah ("Sistem sedang sibuk") dan pelanggan tetap bisa memesan tanpa rekomendasi.

---

## 3. Autentikasi admin

### ✅ (setelah branch `feat/auth` di-merge) `POST /api/auth/login`

Request:

```json
{ "username": "admin", "password": "********" }
```

Response `200`:

```json
{
  "token": "eyJhbGciOi...",
  "admin": { "id": 1, "username": "admin" }
}
```

| Kode | Kondisi |
|---|---|
| 400 | Username atau password kosong |
| 401 | `{ "pesan": "Username atau password salah" }` |

Token berlaku 8 jam. Frontend menyimpannya (di `utils/auth.js`) dan mengirimnya di header `Authorization: Bearer <token>` untuk semua endpoint admin di bawah. Token kedaluwarsa menghasilkan 401, dan frontend mengarahkan admin kembali ke halaman login.

---

## 4. Endpoint admin (wajib login)

Semua endpoint di bagian ini mengembalikan **401** kalau token tidak ada atau tidak valid.

### 🚧 `POST /api/products`

Request:

```json
{
  "nama": "Kaos Polos Batch 5",
  "deskripsi": "Kaos katun, produk terbatas",
  "harga": 99000,
  "batch": 5,
  "gambar_url": null,
  "varian": [
    { "ukuran": "S", "stok": 5 },
    { "ukuran": "M", "stok": 8 }
  ]
}
```

Response `201`: objek produk lengkap (bentuk sama seperti `GET /api/products/:id`).

### 🚧 `PUT /api/products/:id`

Mengubah data produk (`nama`, `deskripsi`, `harga`, `batch`, `gambar_url`). Response `200`: produk yang sudah diperbarui.

### 🚧 `DELETE /api/products/:id`

Menonaktifkan produk (data tetap tersimpan agar riwayat pesanan tidak rusak). Produk tidak muncul lagi di katalog publik. Response `200`:

```json
{ "pesan": "Produk dinonaktifkan" }
```

### 🚧 `PATCH /api/variants/:id`

Mengubah stok satu varian secara manual (mis. stok masuk).

Request:

```json
{ "stok": 12 }
```

`stok` bilangan bulat 0 atau lebih. Response `200`: `{ "id": 2, "ukuran": "M", "stok": 12 }`.

### 🚧 `GET /api/orders`

Daftar pesanan, terbaru di atas.

Query opsional: `status` (`Tertunda`, `Lunas`, `Batal`), `page` (default 1), `limit` (default 20, maksimal 100).

Response `200`:

```json
{
  "data": [
    {
      "id": 12,
      "nama": "Budi Santoso",
      "kontak": "081234567890",
      "status": "Tertunda",
      "total": 190000,
      "created_at": "2026-11-25T09:30:00.000Z"
    }
  ],
  "page": 1,
  "limit": 20,
  "total_data": 1
}
```

### 🚧 `GET /api/orders/:id`

Detail satu pesanan, bentuk sama seperti response `POST /api/orders` ditambah `confirmed_at` (`null` kalau belum dikonfirmasi).

### 🚧 `PATCH /api/orders/:id/confirm`

Admin menekan tombol "Konfirmasi/Selesai" setelah pembayaran valid. Dalam **satu transaksi database**:

1. Status berubah dari `Tertunda` ke `Lunas`.
2. `confirmed_at` diisi.
3. Stok tiap varian berkurang sesuai `jumlah`.

Tidak ada request body.

Response `200`:

```json
{
  "id": 12,
  "status": "Lunas",
  "confirmed_at": "2026-11-25T10:05:00.000Z",
  "stok_terbaru": [
    { "variant_id": 2, "ukuran": "M", "stok": 6 }
  ]
}
```

Contoh dari rencana pengujian: stok awal 10, pesan 2, setelah konfirmasi stok menjadi 8.

| Kode | Kondisi |
|---|---|
| 404 | Pesanan tidak ada |
| 409 | Pesanan sudah `Lunas` atau `Batal` (mencegah stok terpotong dua kali kalau tombol diklik dua kali) |
| 409 | Stok sekarang tidak cukup. Seluruh transaksi dibatalkan, stok tidak berubah |

### 🚧 `PATCH /api/orders/:id/cancel`

Mengubah status `Tertunda` menjadi `Batal`. Stok tidak berubah karena belum pernah dipotong. Response `200`: `{ "id": 12, "status": "Batal" }`. Error 409 kalau status bukan `Tertunda`.

### 🚧 `POST /api/mockups`

Admin mengunggah foto produk, backend meneruskannya ke layanan AI, lalu menyimpan hasil mockup dan menautkannya ke produk.

Request: `multipart/form-data`

| Field | Isi |
|---|---|
| `product_id` | ID produk tujuan |
| `foto` | File gambar |

Batas file (usulan): format `jpg`, `png`, atau `webp`, ukuran maksimal 5 MB.

Response `201`:

```json
{
  "product_id": 1,
  "mockup_url": "https://.../mockup-1.png"
}
```

| Kode | Kondisi |
|---|---|
| 400 | File bukan gambar, terlalu besar, atau `product_id` kosong |
| 404 | Produk tidak ada |
| 502 | Layanan AI mengembalikan error |
| 503 | Layanan AI tidak dapat dijangkau |

Hasil disimpan agar tidak memanggil API AI berulang. API key layanan AI hanya ada di server, tidak pernah di frontend.

### 🚧❓ Data dasbor analitik

Format di bawah adalah **usulan awal** untuk dibahas dengan Rasyid dan Putu. Pembagian tugas antara backend dan Data Science (siapa yang mengolah data, dan dari mana) perlu disepakati dulu.

| Endpoint | Fungsi |
|---|---|
| `GET /api/analytics/summary` | Angka ringkas: total pesanan, total pendapatan, jumlah pesanan tertunda |
| `GET /api/analytics/sales-trend?from=&to=&interval=day` | Tren penjualan per hari atau minggu |
| `GET /api/analytics/top-products?limit=5` | Produk terlaris |

Bentuk umum untuk data grafik:

```json
{
  "labels": ["2026-11-20", "2026-11-21", "2026-11-22"],
  "values": [3, 5, 2]
}
```

Parameter filter (rentang tanggal, produk, ukuran) dan jenis grafik lain ditentukan bersama tim Data Science.

---

## 5. Layanan AI (FastAPI), kontrak internal

Layanan ini dipanggil **hanya oleh backend**, bukan langsung oleh browser. Detail akhir ditentukan Triya dan Rafli.

### ❓ `POST /predict-size`

Request dan response sama dengan `POST /api/size-recommendation` di atas.

### ❓ `POST /generate-mockup`

Request: `multipart/form-data` dengan field `foto`. Response: gambar hasil (bytes), atau JSON berisi `mockup_url` atau `base64`. Format dipilih Triya dan Rafli.

Hal yang perlu dipastikan dari tim AI:

- Autentikasi antar-layanan (mis. header `X-API-Key` yang dibaca dari environment variable).
- Batas waktu respons (timeout) untuk tiap endpoint.
- Format error saat model atau API pihak ketiga gagal.

---

## 6. Pertanyaan terbuka

Hal-hal berikut perlu diputuskan bersama sebelum minggu 2 (28 November).

| No | Pertanyaan | Untuk | Usulan awal |
|---|---|---|---|
| 1 | Rekomendasi ukuran dipanggil frontend langsung ke FastAPI, atau lewat backend? Project Plan menulis dua hal berbeda. | Tim AI, Dilla | Lewat backend, supaya layanan AI tidak terbuka publik dan bisa dibatasi laju pemanggilannya |
| 2 | Rentang valid tinggi dan berat badan | Rafli, Triya | 100 sampai 220 cm, 30 sampai 200 kg |
| 3 | Nilai `preferensi_fit` | Rafli | `slim`, `regular`, `loose` |
| 4 | Mockup dikirim sebagai file (multipart) atau base64? Hasilnya berupa URL atau base64? | Triya | Multipart masuk, URL keluar |
| 5 | Di mana file gambar (foto dan mockup) disimpan? | Seluruh tim | Cloud storage gratis, bukan disk server |
| 6 | Siapa yang menyiapkan data analitik, dan lewat endpoint backend yang mana? | Rasyid, Putu | Backend menyediakan data pesanan, Data Science mengolahnya |
| 7 | Apakah alamat dan kontak pelanggan disimpan? | Seluruh tim, UMKM | Disimpan untuk pengiriman, tidak dipakai di dasbor analitik |
| 8 | Siapa pemilik project Neon, dan cara berbagi akses | Seluruh tim | Undang anggota sebagai member, bukan membagikan connection string |

---

## 7. Riwayat perubahan

| Tanggal | Versi | Perubahan | Oleh |
|---|---|---|---|
| 25 Nov 2026 | 0.1 | Draf awal | Widya Ayu Anggraini |
