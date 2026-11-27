# Backend — Smart Door Lock API

Backend **Express + PostgreSQL (Neon)** untuk sistem Smart Door Lock berbasis **ESP32 + RFID**.

Sistem ini melayani dua "pengguna":
1. **Admin** (lewat website/dashboard) — login, kelola kartu RFID, lihat riwayat akses, buka pintu dari jarak jauh.
2. **ESP32** (alat) — lapor setiap kartu yang di-tap, dan cek perintah buka pintu dari jarak jauh.

## Struktur Folder

```
backend/
├── src/
│   ├── db/
│   │   ├── pool.js          # koneksi ke Neon
│   │   └── migrate.js       # script membuat tabel
│   ├── middleware/
│   │   ├── requireAuth.js       # verifikasi JWT admin
│   │   └── requireDeviceKey.js  # verifikasi device key ESP32
│   ├── routes/
│   │   ├── auth.routes.js    # login/register admin
│   │   ├── cards.routes.js   # kelola kartu RFID (admin)
│   │   ├── logs.routes.js    # riwayat akses (admin)
│   │   ├── door.routes.js    # status & buka pintu jarak jauh (admin)
│   │   └── device.routes.js  # endpoint khusus ESP32
│   └── server.js
├── .env.example
├── package.json
└── README.md
```

## 1. Persiapan Database Neon

1. Buat akun/project di https://neon.tech
2. Buat database baru (misalnya `neondb`)
3. Salin **Connection String** dari dashboard Neon (klik tombol **Connect**).

## 2. Konfigurasi Environment

```bash
cp .env.example .env
```

Isi `.env`:

```
DATABASE_URL=postgresql://user:password@ep-xxxx.aws.neon.tech/neondb?sslmode=require
JWT_SECRET=string-acak-untuk-login-admin
DEVICE_API_KEY=string-acak-lain-khusus-untuk-esp32
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
```

> `JWT_SECRET` dan `DEVICE_API_KEY` adalah dua kunci yang **berbeda** — jangan disamakan.
> `JWT_SECRET` untuk login admin di website, `DEVICE_API_KEY` untuk ESP32.

## 3. Instalasi & Migrasi

```bash
npm install
npm run migrate
```

## 4. Menjalankan Server

```bash
npm run dev      # mode development (auto-restart)
# atau
npm start
```

Server berjalan di `http://localhost:4000`.

## Endpoint untuk Admin (Dashboard/Website)

Semua butuh header `Authorization: Bearer <token>`, kecuali register & login.

| Method | Endpoint             | Deskripsi                                  |
|--------|-----------------------|---------------------------------------------|
| POST   | `/api/auth/register`  | Daftar akun admin baru                      |
| POST   | `/api/auth/login`     | Login, dapat token JWT                      |
| GET    | `/api/auth/me`        | Data admin yang sedang login                |
| GET    | `/api/cards`          | Daftar kartu RFID yang terdaftar            |
| POST   | `/api/cards`          | Tambah kartu baru `{ uid, owner_name }`     |
| PATCH  | `/api/cards/:id`      | Aktif/nonaktifkan kartu `{ is_active }`     |
| DELETE | `/api/cards/:id`      | Hapus kartu                                  |
| GET    | `/api/logs`           | Riwayat akses (tap kartu & buka jarak jauh) |
| GET    | `/api/door/status`    | Status pintu terakhir                        |
| POST   | `/api/door/unlock`    | Kirim perintah buka pintu dari jarak jauh   |

## Endpoint untuk ESP32 (Alat)

Semua butuh header `x-device-key: <DEVICE_API_KEY>` (bukan JWT).

| Method | Endpoint              | Kapan dipanggil                                                        |
|--------|------------------------|--------------------------------------------------------------------------|
| POST   | `/api/device/scan`     | Setiap ada kartu RFID di-tap ke reader                                   |
| GET    | `/api/device/command`  | Dipanggil berkala (polling, misal tiap 2–3 detik) untuk cek perintah buka |
| POST   | `/api/device/status`   | (Opsional) lapor status kunci terkini                                    |

### Contoh alur kerja di firmware ESP32 (garis besar, logika kamu sendiri di Arduino IDE)

**Saat kartu RFID di-tap:**
```
POST http://<alamat-backend>/api/device/scan
Header: x-device-key: <DEVICE_API_KEY>
Body (JSON): { "uid": "A1B2C3D4" }

Balasan: { "granted": true, "owner_name": "Budi" }
```
- Jika `granted == true` → gerakkan relay/doorlock untuk buka, tampilkan nama di LCD, buzzer bunyi pendek 1x.
- Jika `granted == false` → LCD tampilkan "Akses ditolak", buzzer bunyi 2x/panjang.

**Polling perintah buka jarak jauh (dijalankan di `loop()`, misal tiap 2–3 detik):**
```
GET http://<alamat-backend>/api/device/command
Header: x-device-key: <DEVICE_API_KEY>

Balasan: { "command": "unlock" }   atau   { "command": null }
```
- Jika `command == "unlock"` → buka pintu seperti biasa (relay, LCD, buzzer).
- Jika `null` → tidak ada perintah baru, lanjut polling seperti biasa.

## Deploy

Backend ini bisa dideploy ke Railway, Render, atau Fly.io. Pastikan environment variable
(`DATABASE_URL`, `JWT_SECRET`, `DEVICE_API_KEY`, `CLIENT_ORIGIN`) diisi sesuai konfigurasi produksi,
dan ESP32 diarahkan ke URL backend yang sudah online (bukan `localhost`).
