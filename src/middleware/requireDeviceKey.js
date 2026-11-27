// Middleware ini melindungi endpoint yang dipanggil oleh ESP32 (bukan oleh admin di browser).
// ESP32 harus mengirim header: x-device-key: <DEVICE_API_KEY>
export function requireDeviceKey(req, res, next) {
  const key = req.headers["x-device-key"];

  if (!process.env.DEVICE_API_KEY) {
    console.error("[device-key] DEVICE_API_KEY belum diset di .env server.");
    return res.status(500).json({ message: "Konfigurasi server belum lengkap." });
  }

  if (!key || key !== process.env.DEVICE_API_KEY) {
    return res.status(401).json({ message: "Device key tidak valid." });
  }

  next();
}
