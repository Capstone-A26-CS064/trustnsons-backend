# Trust & Sons — Backend API

Backend RESTful API untuk aplikasi e-commerce **Trust & Sons** (`Capstone-A26-CS064`). Layanan ini menangani autentikasi, manajemen katalog produk, pemrosesan pesanan, serta komunikasi dengan database dan layanan AI.

---

## Teknologi Utama

- **Runtime & Framework:** Node.js, Express.js
- **Database:** PostgreSQL (NeonDB)
- **Keamanan & Middleware:** `helmet`, `cors`, autentikasi berbasis token (JWT)
- **Deployment:** Vercel
- **Layanan Terintegrasi:**
  - **Frontend:** React + Vite (`https://trustnsons-frontend.vercel.app`)
  - **AI Service:** FastAPI

---

## Struktur Direktori

```text
trustnsons-backend/
├── src/
│   └── routes/
│       └── v1/
│           └── index.js      # Registrasi endpoint utama API v1
├── uploads/                  # Direktori penyimpanan sementara lokal (diabaikan Git)
├── .env.example              # Template variabel environment
├── .gitignore
├── package.json
└── server.js                 # Entry point server Express & konfigurasi middleware
```

---

## Variabel Environment

Salin file `.env.example` menjadi `.env` di direktori root proyek, lalu sesuaikan nilainya. Pada environment produksi di Vercel, tambahkan variabel yang sama melalui **Settings → Environment Variables**:

```env
PORT=5000
NODE_ENV=production
DATABASE_URL=postgresql://<user>:<password>@<host>/<database>?sslmode=require
FRONTEND_URL=https://trustnsons-frontend.vercel.app
JWT_SECRET=<your_jwt_secret>
```

> **Catatan:** Jangan pernah menyertakan file `.env` atau kredensial asli ke dalam repositori Git. Pastikan `FRONTEND_URL` diisi tanpa garis miring (`/`) di bagian akhir.

---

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
   Isi seluruh variabel environment yang dibutuhkan di dalam file `.env`.

4. **Jalankan server pengembangan**
   ```bash
   npm run dev
   ```
   Atau jalankan dalam mode produksi:
   ```bash
   npm start
   ```

Secara default, server lokal berjalan di `http://localhost:5000` dengan base path API `/api/v1`.

---

## Ringkasan Endpoint API (`/api/v1`)

Seluruh endpoint REST API diakses melalui prefix `/api/v1`:

| Modul | Base Path | Deskripsi |
| :--- | :--- | :--- |
| **Auth** | `/api/v1/auth` | Autentikasi login admin/pengguna dan validasi sesi |
| **Products** | `/api/v1/products` | Pengambilan daftar produk, detail varian, dan pengelolaan katalog |
| **Orders** | `/api/v1/orders` | Pembuatan pesanan, pengelolaan status pembayaran, dan integrasi alur WhatsApp |

---

## Keamanan & Deployment

- **HTTP Security Headers:** Menggunakan middleware `helmet` untuk mengamankan header respons HTTP.
- **Kebijakan CORS:** Membatasi akses origin hanya ke domain frontend yang diizinkan (`FRONTEND_URL` pada produksi dan `http://localhost:5173` saat pengembangan).
- **Auto-Deploy Vercel:** Setiap perubahan yang di-push ke branch `main` akan memicu proses build dan deployment otomatis di Vercel (`https://trustnsons-backend.vercel.app`). Jika terjadi perubahan pada **Environment Variables**, lakukan **Redeploy** manual agar konfigurasi terbaru diterapkan.

---

## Tim Pengembang

Proyek ini dikembangkan oleh **Tim Capstone A26-CS064**.
