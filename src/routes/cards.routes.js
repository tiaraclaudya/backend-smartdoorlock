import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

// GET /api/cards  — daftar semua kartu RFID yang terdaftar
router.get("/", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, uid, owner_name, is_active, created_at FROM cards ORDER BY created_at DESC"
    );
    res.json({ cards: result.rows });
  } catch (err) {
    console.error("[cards.list]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

// POST /api/cards  — daftarkan kartu RFID baru
router.post("/", requireAuth, async (req, res) => {
  try {
    const { uid, owner_name } = req.body;

    if (!uid || !owner_name) {
      return res.status(400).json({ message: "UID kartu dan nama pemilik wajib diisi." });
    }

    const existing = await pool.query("SELECT id FROM cards WHERE uid = $1", [uid.trim()]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: "UID kartu ini sudah terdaftar." });
    }

    const result = await pool.query(
      "INSERT INTO cards (uid, owner_name) VALUES ($1, $2) RETURNING id, uid, owner_name, is_active, created_at",
      [uid.trim(), owner_name.trim()]
    );

    res.status(201).json({ message: "Kartu berhasil ditambahkan.", card: result.rows[0] });
  } catch (err) {
    console.error("[cards.create]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

// PATCH /api/cards/:id  — aktifkan/nonaktifkan kartu tanpa menghapusnya
router.patch("/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;

    if (typeof is_active !== "boolean") {
      return res.status(400).json({ message: "Field is_active (true/false) wajib diisi." });
    }

    const result = await pool.query(
      "UPDATE cards SET is_active = $1 WHERE id = $2 RETURNING id, uid, owner_name, is_active, created_at",
      [is_active, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Kartu tidak ditemukan." });
    }

    res.json({ message: "Status kartu diperbarui.", card: result.rows[0] });
  } catch (err) {
    console.error("[cards.update]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

// DELETE /api/cards/:id  — hapus kartu dari daftar
router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query("DELETE FROM cards WHERE id = $1 RETURNING id", [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Kartu tidak ditemukan." });
    }

    res.json({ message: "Kartu berhasil dihapus." });
  } catch (err) {
    console.error("[cards.delete]", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server." });
  }
});

export default router;
