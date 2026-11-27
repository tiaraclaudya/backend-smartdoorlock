import { pool } from "./pool.js";

const SQL = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(150) NOT NULL,
  email         VARCHAR(150) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Kartu RFID yang diizinkan membuka pintu
CREATE TABLE IF NOT EXISTS cards (
  id          SERIAL PRIMARY KEY,
  uid         VARCHAR(64) UNIQUE NOT NULL,
  owner_name  VARCHAR(150) NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Riwayat setiap kali kartu di-tap ke RFID reader
CREATE TABLE IF NOT EXISTS access_logs (
  id          SERIAL PRIMARY KEY,
  uid         VARCHAR(64) NOT NULL,
  owner_name  VARCHAR(150),
  granted     BOOLEAN NOT NULL,
  source      VARCHAR(20) NOT NULL DEFAULT 'rfid', -- 'rfid' atau 'remote'
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Antrian perintah dari website ke ESP32 (mis. buka pintu dari jarak jauh)
CREATE TABLE IF NOT EXISTS commands (
  id           SERIAL PRIMARY KEY,
  type         VARCHAR(20) NOT NULL DEFAULT 'unlock',
  status       VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending' atau 'done'
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  executed_at  TIMESTAMPTZ
);

-- Status pintu terakhir yang dilaporkan ESP32 (satu baris saja, selalu di-update)
CREATE TABLE IF NOT EXISTS device_status (
  id          INTEGER PRIMARY KEY DEFAULT 1,
  is_locked   BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen   TIMESTAMPTZ,
  CONSTRAINT single_row CHECK (id = 1)
);

INSERT INTO device_status (id, is_locked)
VALUES (1, TRUE)
ON CONFLICT (id) DO NOTHING;
`;

async function migrate() {
  try {
    console.log("[migrate] Menjalankan migrasi ke Neon...");
    await pool.query(SQL);
    console.log("[migrate] Selesai. Tabel 'users', 'cards', 'access_logs', 'commands', 'device_status' siap dipakai.");
  } catch (err) {
    console.error("[migrate] Gagal migrasi:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();
