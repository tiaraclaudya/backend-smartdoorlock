import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

// GET /api/logs  — riwayat semua percobaan akses (tap kartu / buka jarak jauh)
router.get("/", requireAuth, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 100, 500);
    const result = await pool.query(
      "SELECT id, uid, owner_name, granted, source, created_at FROM access_logs ORDER BY created_at DESC LIMIT $1",
      [limit]
    );
    res.json({ logs: result.rows });
  } catch (err) {
    console.error("[logs.list]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

export default router;
