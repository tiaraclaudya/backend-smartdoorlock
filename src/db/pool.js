import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.error("[db] DATABASE_URL belum diset. Cek file .env kamu.");
}

// Database lokal (localhost/127.0.0.1) biasanya tidak mendukung SSL, sedangkan
// Neon selalu mewajibkan SSL. Baris di bawah ini otomatis menyesuaikan.
const isLocalDb = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL || "");

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isLocalDb ? false : { rejectUnauthorized: false },
});

pool.on("error", (err) => {
  console.error("[db] Terjadi error tak terduga pada koneksi pool:", err);
});