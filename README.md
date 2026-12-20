# Trust & Sons — Backend API

Backend RESTful API untuk aplikasi e-commerce **Trust & Sons** (`Capstone-A26-CS064`). Layanan ini menangani autentikasi, manajemen katalog produk, pemrosesan pesanan (checkout web & manual admin), manajemen stok per varian ukuran, serta *gateway* ke layanan AI dan Data Science dengan pencatatan log ke database.

## Teknologi Utama

- **Runtime & Framework:** Node.js, Express.js
- **Database:** PostgreSQL (NeonDB)
- **Validasi & Keamanan:** Joi (schema validation), `helmet`, `cors`, autentikasi berbasis token (JWT)
- **Deployment:** Vercel (prefix API `/api/v1`)
- **Layanan Terintegrasi:**
  - **Frontend:** React + Vite (`https://trustnsons.vercel.app`)
  - **AI Service:** FastAPI (di-deploy di Modal, diautentikasi via `X-API-Key`)
  - **Data Science Dashboard API:** FastAPI + Pandas v1.1.0 (`pandas 3.1.2`) di Modal (`https://mrasyid18--trustnsons-ds.us-east.modal.run`, diautentikasi via `X-API-Key`)

## Struktur Direktori

```text
trustnsons-backend/
├── src/
│   ├── config/
│   │   └── database.js       # Pool koneksi PostgreSQL (NeonDB)
│   ├── middleware/           # JWT auth, validasi Joi, error handler
│   ├── routes/
│   │   └── v1/
│   │       ├── index.js      # Registrasi endpoint utama API v1 (/health, /auth, /products, /orders, /ai)
│   │       ├── auth.routes.js
│   │       ├── product.routes.js
│   │       ├── order.routes.js
│   │       └── ai.routes.js
│   ├── services/             # Logika transaksi DB & gateway AI (ai.service.js)
│   └── utils/                # Helper respons API (successResponse, dll.)
├── uploads/                  # Direktori penyimpanan sementara lokal (diabaikan Git)
├── .env.example              # Template variabel environment
├── .gitignore
├── package.json
└── server.js                 # Entry point server Express & konfigurasi middleware
```

## Variabel Environment

Salin file `.env.example` menjadi `.env` di direktori root proyek, lalu sesuaikan nilainya. Pada environment produksi di Vercel, tambahkan variabel yang sama melalui **Settings → Environment Variables** lalu klik **Redeploy**:

```env
PORT=5000
NODE_ENV=production
DATABASE_URL=postgresql://<user>:<password>@<host>/<database>?sslmode=require
FRONTEND_URL=https://trustnsons.vercel.app
JWT_SECRET=<your_jwt_secret>

# Integrasi AI Service (FastAPI di Modal)
FASTAPI_AI_URL=https://yakhansa--trustnsons-ai.us-east.modal.run
FASTAPI_AI_API_KEY=<your_fastapi_ai_api_key>
FASTAPI_AI_TIMEOUT_MS=50000000
FASTAPI_AI_MOCKUP_TIMEOUT_MS=50000000
BUSINESS_TIMEZONE=Asia/Makassar

# Integrasi Data Science Dashboard API (FastAPI + Pandas di Modal)
DS_API_URL=https://mrasyid18--trustnsons-ds.us-east.modal.run
DS_API_KEY=<token_yang_kamu_isi_di_Secret_trustnsons-ds>
DS_API_TIMEOUT_MS=30000
```

> **Catatan:** Jangan pernah menyertakan file `.env` atau kredensial asli ke dalam repositori Git. Pastikan `FRONTEND_URL` diisi tanpa garis miring (`/`) di bagian akhir.

## Instalasi & Menjalankan Secara Lokal

1. **Clone repositori**
   ```bash
   git clone https://github.com/Capstone-A26-CS064/trustnsons-backend.git
   cd trustnsons-backend
   ```

2. **Install dependensi**
   ```bash
   npm install
   ```

3. **Siapkan file `.env`**
   ```bash
   cp .env.example .env
   ```
   Isi seluruh variabel environment yang dibutuhkan di dalam file `.env` (untuk uji lokal DS API bisa memakai `http://localhost:8001` jika menjalankan layanan lokal, atau langsung URL Modal di atas).

4. **Jalankan server pengembangan**
   ```bash
   npm run dev
   ```
   Atau jalankan dalam mode produksi:
   ```bash
   npm start
   ```

Secara default, server lokal berjalan di `http://localhost:5000` dengan base path API `/api/v1`.

## Manajemen Stok per Varian Ukuran & Pemotongan Stok

- **Stok per Varian:** Ketersediaan stok dikelola terpisah pada tiap varian ukuran (misalnya `S`, `M`, `L`, `XL`) agar sinkron antara katalog, *checkout*, dan panel admin.
- **Pemotongan Stok Atomik:** Saat pesanan dikonfirmasi **Lunas** (baik dari *checkout* pelanggan maupun pesanan manual admin), pengurangan stok dijalankan di dalam transaksi database atomik untuk mencegah *race condition* atau stok minus.
- **Validasi Ketersediaan:** Permintaan/konfirmasi ditolak apabila jumlah pesanan melebihi stok varian ukuran yang tersedia.
- **Contoh Skenario Uji:** Stok awal varian ukuran `M` = `3`, pelanggan memesan `2`, lalu admin mengonfirmasi pembayaran (`Lunas`) -> sisa stok otomatis menjadi `1`.

## Alur Admin (Tambahan)

Selain memproses pesanan dari *checkout* web/WhatsApp, endpoint admin (terproteksi JWT) mendukung alur operasional:

1. **Pesanan Manual (`Catat Pesanan Baru`):** Merekap pesanan yang masuk dari WhatsApp atau DM secara langsung dengan pemilihan produk, varian ukuran, dan jumlah.
2. **Input Ongkos Kirim:** Menetapkan kurir dan nominal ongkos kirim untuk menghitung total akhir tagihan.
3. **Konfirmasi Pembayaran & Resi:** Memicu pemotongan stok atomik saat status menjadi `Lunas`, kemudian menyimpan nomor resi pengiriman dan memperbarui status hingga `Selesai`.

## Ringkasan Endpoint API (`/api/v1`)

Seluruh endpoint REST API diakses melalui prefix `/api/v1`:

| Modul | Base Path / Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /api/v1/health` | Publik | Cek status API v1, `server_time`, dan koneksi database (`db_time`) |
| **Auth** | `/api/v1/auth` | Publik / Admin | Login admin/pengguna, registrasi pelanggan, dan validasi sesi JWT |
| **Products** | `/api/v1/products` | Publik / Admin (JWT) | Daftar produk, detail varian ukuran, pengelolaan katalog/media, serta `GET/PUT /api/v1/products/best-sellers` (pengaturan "Terlaris Bulan Ini" mode otomatis DS atau manual admin) |
| **Orders** | `/api/v1/orders` | Pelanggan / Admin (JWT) | Checkout WhatsApp, pelacakan pesanan, pesanan manual, input ongkir, konfirmasi bayar, input resi, serta `GET /api/v1/orders/dashboard` (analitik per batch & per bulan dari Data Science API) |
| **AI Gateway** | `/api/v1/ai` | Admin (JWT) | Penerusan permintaan ke layanan FastAPI dan pencatatan riwayat ke `ai_logs` |

### Rincian Endpoint AI Gateway

| Method | Endpoint Backend | Forward ke FastAPI | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/ai/providers` | `GET /v1/providers` | Mengambil daftar provider AI yang aktif |
| `POST` | `/api/v1/ai/size-recommendation` | `POST /v1/size-recommendation` | Rekomendasi ukuran berdasarkan ukuran tubuh atau ukuran baju (`lebar_dada_cm`, `panjang_baju_cm`, `fit_preference`) |
| `POST` | `/api/v1/ai/mockups` | `POST /v1/mockups` | Membuat mockup katalog (`multipart/form-data`, termasuk `view: "front" \| "back"`) |
| `GET` | `/api/v1/ai/files/:filename` | `GET /files/:filename` | Mengambil aset gambar hasil mockup dari layanan AI |
| `POST` | `/api/v1/ai/sales-summary` | `POST /v1/sales-summary` | Menghasilkan ringkasan penjualan harian (perhitungan di Python, narasi Gemini API + fallback templat) |
| `GET` | `/api/v1/ai/logs` | — | Membaca riwayat pemanggilan AI dari tabel `ai_logs` |
| `POST` | `/api/v1/ai/apply-mockup` | — | Menerapkan URL hasil mockup AI ke produk (`mockup` atau `back`) |

### Rincian Endpoint Data Science Gateway

| Method | Endpoint Backend | Forward ke FastAPI DS | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/orders/dashboard` | `POST /v1/dashboard/batch-analytics` | Analitik dashboard admin berbasis Pandas (mendukung `period_mode=batch\|month`, filter `batch`, `month`, `sizes`, `colors`, heatmap, dan tren) |
| `GET` | `/api/v1/products/best-sellers` | `POST /v1/dashboard/best-sellers` | Mengambil 3 produk "Terlaris Bulan Ini" (otomatis dari analisis penjualan DS atau pilihan manual admin) |
| `PUT` | `/api/v1/products/best-sellers` | `POST /v1/dashboard/best-sellers` | Admin (JWT) mengganti mode `auto` / `manual` dan memilih hingga 3 produk (tersimpan di tabel `store_settings`) |

## Keamanan, Validasi & Deployment

- **Autentikasi JWT & Proteksi Layanan AI/DS:** Endpoint privat/admin memvalidasi token JWT; pemanggilan ke FastAPI AI menyertakan `X-API-Key` (`FASTAPI_AI_API_KEY`) dan ke FastAPI DS menyertakan `X-API-Key` (`DS_API_KEY`) sehingga endpoint terproteksi menolak akses tanpa token (`401`).
- **Validasi Skema (Joi):** Payload dan parameter divalidasi menggunakan Joi; input tidak valid atau foto tidak sesuai ditolak dengan pesan error yang jelas.
- **HTTP Security Headers:** Menggunakan middleware `helmet`.
- **Kebijakan CORS:** Membatasi origin ke `FRONTEND_URL` pada produksi dan `http://localhost:5173` pada pengembangan.
- **Pencatatan Log AI (`ai_logs`):** Menyimpan jejak eksekusi layanan AI (status, provider, payload/referensi) untuk audit dan *debugging*.
- **Auto-Deploy Vercel:** Push ke branch `main` memicu build/deploy otomatis di Vercel. Perubahan **Environment Variables** memerlukan **Redeploy** manual.

## Verifikasi Setelah Pasang (Untuk Teman Pemegang Vercel)

1. Pastikan perubahan kode di repo backend, frontend, dan layanan terkait sudah di-push ke GitHub.
2. Tambahkan `DS_API_URL`, `DS_API_KEY`, dan `DS_API_TIMEOUT_MS` di Vercel → `trustnsons-backend` → **Settings → Environment Variables**, lalu klik **Redeploy**.
3. Cek `GET /api/v1/health`, lalu buka `https://trustnsons.vercel.app` dan verifikasi **Dashboard Admin** (mode Batch/Bulan, grafik, *heatmap*) serta pengaturan **Terlaris Bulan Ini**.

## Tim Pengembang

Proyek ini dikembangkan oleh **Tim Capstone A26-CS064**.