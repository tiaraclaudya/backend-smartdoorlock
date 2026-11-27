import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireDeviceKey } from "../middleware/requireDeviceKey.js";

const router = Router();

async function touchLastSeen(isLocked) {
  if (typeof isLocked === "boolean") {
    await pool.query(
      "UPDATE device_status SET is_locked = $1, last_seen = NOW() WHERE id = 1",
      [isLocked]
    );
  } else {
    await pool.query("UPDATE device_status SET last_seen = NOW() WHERE id = 1");
  }
}

// POST /api/device/scan
// Dipanggil ESP32 setiap ada kartu RFID yang di-tap.
// Body: { "uid": "A1B2C3D4" }
// Balasan { granted: true/false, owner_name } dipakai ESP32 untuk:
//   - granted true  -> buka relay doorlock, LCD tampilkan nama, buzzer bunyi pendek 1x
//   - granted false -> LCD tampilkan "Akses ditolak", buzzer bunyi panjang / 2x
router.post("/scan", requireDeviceKey, async (req, res) => {
  try {
    const { uid } = req.body;
    if (!uid) {
      return res.status(400).json({ message: "UID kartu wajib dikirim." });
    }

    const cardResult = await pool.query(
      "SELECT owner_name, is_active FROM cards WHERE uid = $1",
      [uid.trim()]
    );
    const card = cardResult.rows[0];
    const granted = Boolean(card && card.is_active);
    const ownerName = card ? card.owner_name : null;

    await pool.query(
      "INSERT INTO access_logs (uid, owner_name, granted, source) VALUES ($1, $2, $3, 'rfid')",
      [uid.trim(), ownerName, granted]
    );

    await touchLastSeen(granted ? false : undefined);
    if (granted) {
      // Setelah dibuka, anggap pintu otomatis terkunci lagi setelah beberapa detik oleh ESP32 sendiri.
      // Backend hanya mencatat "terbuka" pada saat itu; ESP32 bisa memanggil /api/device/status
      // untuk melaporkan saat pintu benar-benar terkunci kembali.
    }

    res.json({ granted, owner_name: ownerName });
  } catch (err) {
    console.error("[device.scan]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

// GET /api/device/command
// Dipanggil ESP32 secara berkala (polling, misal tiap 2-3 detik) untuk mengecek
// apakah ada perintah "buka pintu dari jarak jauh" dari dashboard admin.
router.get("/command", requireDeviceKey, async (req, res) => {
  try {
    const pending = await pool.query(
      "SELECT id FROM commands WHERE status = 'pending' ORDER BY created_at ASC LIMIT 1"
    );

    if (pending.rows.length === 0) {
      await touchLastSeen();
      return res.json({ command: null });
    }

    const commandId = pending.rows[0].id;
    await pool.query(
      "UPDATE commands SET status = 'done', executed_at = NOW() WHERE id = $1",
      [commandId]
    );
    await pool.query(
      "INSERT INTO access_logs (uid, owner_name, granted, source) VALUES ('-', 'Admin (jarak jauh)', TRUE, 'remote')"
    );
    await touchLastSeen(false);

    res.json({ command: "unlock" });
  } catch (err) {
    console.error("[device.command]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

// POST /api/device/status
// Opsional: ESP32 melaporkan status kunci terkini, misalnya setelah selesai
// menutup ulang pintu otomatis. Body: { "is_locked": true }
router.post("/status", requireDeviceKey, async (req, res) => {
  try {
    const { is_locked } = req.body;
    if (typeof is_locked !== "boolean") {
      return res.status(400).json({ message: "Field is_locked (true/false) wajib dikirim." });
    }
    await touchLastSeen(is_locked);
    res.json({ message: "Status diperbarui." });
  } catch (err) {
    console.error("[device.status]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

export default router;
