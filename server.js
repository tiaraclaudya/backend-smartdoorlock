require('dotenv').config();
const mqtt = require('mqtt');
const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');
const path = require('path');

// ============================================================
// 1. KONFIGURASI (diambil dari .env)
// ============================================================
const {
  MQTT_HOST = "mqtt://195.35.23.135:1883",
  MQTT_USERNAME = "/smk2pkl:smk2iot",
  MQTT_PASSWORD = "smk2iot",
  MQTT_CLIENT_ID = "doorlock-backend",
  MQTT_TOPIC_SCAN = "smartdoorlock",       // ESP32 -> Backend: kartu di-tap
  MQTT_TOPIC_ACCESS = "smartdoorlock",   // Backend -> ESP32: hasil validasi
  MQTT_TOPIC_CMD = "smartdoorlock",         // Backend -> ESP32: perintah manual,         // Backend -> ESP32: perintah manual (mis. buka dari dashboard)
  PORT = 3000,
} = process.env;

// ============================================================
// 2. SETUP DATABASE (SQLite, file lokal, tidak perlu install DB server)
// ============================================================
const db = new Database(path.join(__dirname, 'doorlock.db'));

// Tabel kartu yang terdaftar / diizinkan
db.exec(`
  CREATE TABLE IF NOT EXISTS registered_cards (
    uid TEXT PRIMARY KEY,
    owner_name TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    added_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

// Tabel riwayat setiap kali kartu di-tap (granted maupun denied)
db.exec(`
  CREATE TABLE IF NOT EXISTS access_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid TEXT NOT NULL,
    owner_name TEXT,
    access_result TEXT NOT NULL,   -- 'GRANTED' atau 'DENIED'
    received_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

const findCard = db.prepare(
  `SELECT * FROM registered_cards WHERE uid = ? AND is_active = 1`
);
const insertCard = db.prepare(
  `INSERT INTO registered_cards (uid, owner_name) VALUES (?, ?)
   ON CONFLICT(uid) DO UPDATE SET owner_name = excluded.owner_name, is_active = 1`
);
const deactivateCard = db.prepare(
  `UPDATE registered_cards SET is_active = 0 WHERE uid = ?`
);
const listCards = db.prepare(
  `SELECT * FROM registered_cards ORDER BY added_at DESC`
);
const insertLog = db.prepare(
  `INSERT INTO access_log (uid, owner_name, access_result) VALUES (?, ?, ?)`
);

// ============================================================
// 3. SETUP MQTT CLIENT
// ============================================================
const mqttClient = mqtt.connect(MQTT_HOST, {
  clientId: MQTT_CLIENT_ID,
  username: MQTT_USERNAME || undefined,
  password: MQTT_PASSWORD || undefined,
  reconnectPeriod: 2000,
});

mqttClient.on('connect', () => {
  console.log(`[MQTT] Terhubung ke broker: ${MQTT_HOST}`);
  mqttClient.subscribe(MQTT_TOPIC_SCAN, (err) => {
    if (err) console.error('[MQTT] Gagal subscribe:', err.message);
    else console.log(`[MQTT] Subscribe topic: ${MQTT_TOPIC_SCAN}`);
  });
});

mqttClient.on('reconnect', () => console.log('[MQTT] Mencoba reconnect...'));
mqttClient.on('error', (err) => console.error('[MQTT] Error:', err.message));

// Inti validasi: setiap kali ESP32 publish UID hasil scan
mqttClient.on('message', (topic, payloadBuffer) => {
  const raw = payloadBuffer.toString();
  console.log(`[MQTT] Pesan masuk [${topic}]: ${raw}`);

  if (topic !== MQTT_TOPIC_SCAN) return;

  let data;
  try {
    data = JSON.parse(raw); // ESP32 kirim: {"uid":"AB CD EF 12"}
  } catch (e) {
    console.warn('[MQTT] Payload bukan JSON valid, diabaikan');
    return;
  }

  const uid = (data.uid || '').toUpperCase().trim();
  if (!uid) return;

  const card = findCard.get(uid);
  const result = card ? 'GRANTED' : 'DENIED';
  const ownerName = card ? card.owner_name : null;

  // Catat ke riwayat
  insertLog.run(uid, ownerName, result);

  // Kirim balik hasil validasi ke ESP32
  const responsePayload = JSON.stringify({
    uid,
    access: result,
    owner_name: ownerName,
  });
  mqttClient.publish(MQTT_TOPIC_ACCESS, responsePayload);

  console.log(
    result === 'GRANTED'
      ? `[VALIDASI] UID ${uid} DIIZINKAN (${ownerName})`
      : `[VALIDASI] UID ${uid} DITOLAK (tidak terdaftar)`
  );
});

// ============================================================
// 4. REST API (Express)
// ============================================================
const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ ok: true, mqtt_connected: mqttClient.connected });
});

// --- Riwayat akses ---
app.get('/logs', (req, res) => {
  const limit = parseInt(req.query.limit) || 50;
  const rows = db
    .prepare(`SELECT * FROM access_log ORDER BY id DESC LIMIT ?`)
    .all(limit);
  res.json(rows);
});

app.get('/logs/:uid', (req, res) => {
  const uid = req.params.uid.toUpperCase();
  const rows = db
    .prepare(`SELECT * FROM access_log WHERE uid = ? ORDER BY id DESC`)
    .all(uid);
  res.json(rows);
});

// --- Kelola kartu terdaftar (whitelist) ---

// Lihat semua kartu terdaftar
app.get('/cards', (req, res) => {
  res.json(listCards.all());
});

// Daftarkan kartu baru: { "uid": "AB CD EF 12", "owner_name": "Budi" }
app.post('/cards', (req, res) => {
  const uid = (req.body.uid || '').toUpperCase().trim();
  const ownerName = req.body.owner_name || null;

  if (!uid) {
    return res.status(400).json({ ok: false, error: 'uid wajib diisi' });
  }

  insertCard.run(uid, ownerName);
  console.log(`[CARDS] Kartu didaftarkan: ${uid} (${ownerName || '-'})`);
  res.json({ ok: true, message: 'Kartu berhasil didaftarkan', uid, owner_name: ownerName });
});

// Nonaktifkan/hapus akses kartu (tanpa menghapus riwayatnya)
app.delete('/cards/:uid', (req, res) => {
  const uid = req.params.uid.toUpperCase();
  deactivateCard.run(uid);
  console.log(`[CARDS] Kartu dinonaktifkan: ${uid}`);
  res.json({ ok: true, message: 'Kartu dinonaktifkan' });
});

// Kirim perintah buka pintu manual dari dashboard/backend
app.post('/open', (req, res) => {
  mqttClient.publish(MQTT_TOPIC_CMD, 'OPEN', {}, (err) => {
    if (err) {
      console.error('[MQTT] Gagal publish perintah OPEN:', err.message);
      return res.status(500).json({ ok: false, error: err.message });
    }
    console.log('[MQTT] Perintah OPEN manual terkirim ke ESP32');
    res.json({ ok: true, message: 'Perintah buka pintu terkirim' });
  });
});

app.listen(PORT, () => {
  console.log(`[HTTP] Backend berjalan di http://localhost:${PORT}`);
});
