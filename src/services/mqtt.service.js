import mqtt from "mqtt";
import { pool } from "../db/pool.js";

// ============================================================
// KONFIGURASI (baca dari .env)
// ============================================================
const {
  MQTT_HOST = "mqtt://195.35.23.135:1883",
  MQTT_USERNAME = "/smk2pkl:smk2iot",
  MQTT_PASSWORD = "smk2iot",
  MQTT_CLIENT_ID = "doorlock-backend",
  MQTT_TOPIC_SCAN = "smartdoorlock",       // ESP32 -> Backend: kartu di-tap
  MQTT_TOPIC_ACCESS = "smartdoorlock",   // Backend -> ESP32: hasil validasi
  MQTT_TOPIC_CMD = "doorlock/cmd",         // Backend -> ESP32: perintah manual
} = process.env;

let client = null;

/**
 * Inisialisasi koneksi MQTT + subscribe topic scan.
 * Panggil sekali saja saat server start (dari server.js).
 */
export function initMqtt() {
  client = mqtt.connect(MQTT_HOST, {
    clientId: MQTT_CLIENT_ID,
    username: MQTT_USERNAME || undefined,
    password: MQTT_PASSWORD || undefined,
    reconnectPeriod: 2000,
  });

  client.on("connect", () => {
    console.log(`[MQTT] Terhubung ke broker: ${MQTT_HOST}`);
    client.subscribe(MQTT_TOPIC_SCAN, (err) => {
      if (err) console.error("[MQTT] Gagal subscribe:", err.message);
      else console.log(`[MQTT] Subscribe topic: ${MQTT_TOPIC_SCAN}`);
    });
  });

  client.on("reconnect", () => console.log("[MQTT] Mencoba reconnect..."));
  client.on("error", (err) => console.error("[MQTT] Error:", err.message));

  client.on("message", handleIncomingMessage);

  return client;
}

/**
 * Handler utama: terima UID dari ESP32, validasi ke Postgres, catat log, balas hasil.
 */
async function handleIncomingMessage(topic, payloadBuffer) {
  if (topic !== MQTT_TOPIC_SCAN) return;

  const raw = payloadBuffer.toString();
  console.log(`[MQTT] Pesan masuk [${topic}]: ${raw}`);

  let data;
  try {
    data = JSON.parse(raw); // ESP32 kirim: {"uid":"AB CD EF 12"}
  } catch (e) {
    console.warn("[MQTT] Payload bukan JSON valid, diabaikan");
    return;
  }

  const uid = (data.uid || "").toUpperCase().trim();
  if (!uid) return;

  try {
    // Cek ke tabel cards: apakah UID terdaftar & aktif?
    const { rows } = await pool.query(
      `SELECT uid, owner_name, is_active FROM cards WHERE uid = $1`,
      [uid]
    );
    const card = rows[0];
    const isValid = !!card && card.is_active;
    const result = isValid ? "GRANTED" : "DENIED";
    const ownerName = card?.owner_name ?? null;

    // Catat riwayat akses
    // granted: boolean (true/false)
    // access_result: char 1 huruf, 'G' = Granted, 'D' = Denied
    // source: dari mana request ini datang (mqtt / manual dsb.)
    await pool.query(
      `INSERT INTO access_logs (uid, owner_name, granted, source, access_result)
       VALUES ($1, $2, $3, $4, $5)`,
      [uid, ownerName, isValid, "mqtt", isValid ? "G" : "D"]
    );

    // Balas ke ESP32 lewat topic access
    publish(
      MQTT_TOPIC_ACCESS,
      JSON.stringify({ uid, access: result, owner_name: ownerName })
    );

    console.log(
      isValid
        ? `[VALIDASI] UID ${uid} DIIZINKAN (${ownerName ?? "-"})`
        : `[VALIDASI] UID ${uid} DITOLAK (tidak terdaftar/nonaktif)`
    );
  } catch (err) {
    console.error("[MQTT] Gagal proses validasi UID:", err);
  }
}

/**
 * Publish generik, dipakai dari mana saja (misalnya door.routes.js untuk buka manual).
 */
export function publish(topic, message) {
  if (!client || !client.connected) {
    console.warn("[MQTT] Client belum terhubung, publish dibatalkan:", topic);
    return false;
  }
  client.publish(topic, message);
  return true;
}

/**
 * Kirim perintah buka pintu manual dari dashboard/backend.
 * Panggil ini dari door.routes.js pada endpoint POST /api/door/open
 */
export function publishOpenCommand() {
  return publish(MQTT_TOPIC_CMD, "OPEN");
}

export function isMqttConnected() {
  return !!client?.connected;
}

export { MQTT_TOPIC_SCAN, MQTT_TOPIC_ACCESS, MQTT_TOPIC_CMD };