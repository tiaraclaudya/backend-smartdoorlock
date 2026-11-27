import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

// GET /api/door/status — status pintu terakhir yang dilaporkan ESP32
router.get("/status", requireAuth, async (req, res) => {
  try {
    const result = await pool.query("SELECT is_locked, last_seen FROM device_status WHERE id = 1");
    res.json({ status: result.rows[0] || { is_locked: true, last_seen: null } });
  } catch (err) {
    console.error("[door.status]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

// POST /api/door/unlock — admin minta buka pintu dari jarak jauh.
// Perintah ini disimpan sebagai antrian, lalu diambil oleh ESP32 lewat GET /api/device/command
router.post("/unlock", requireAuth, async (req, res) => {
  try {
    await pool.query("INSERT INTO commands (type, status) VALUES ('unlock', 'pending')");
    res.status(201).json({ message: "Perintah buka pintu terkirim. Menunggu ESP32 mengambil perintah ini." });
  } catch (err) {
    console.error("[door.unlock]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

export default router;
