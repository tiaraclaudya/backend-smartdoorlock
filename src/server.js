import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.routes.js";
import cardsRoutes from "./routes/cards.routes.js";
import logsRoutes from "./routes/logs.routes.js";
import doorRoutes from "./routes/door.routes.js";
import deviceRoutes from "./routes/device.routes.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";

app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    message: "Server Smart Door Lock berjalan dengan baik.",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/cards", cardsRoutes);
app.use("/api/logs", logsRoutes);
app.use("/api/door", doorRoutes);
app.use("/api/device", deviceRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: "Endpoint tidak ditemukan." });
});

// Error handler
app.use((err, req, res, next) => {
  console.error("[unhandled error]", err);
  res.status(500).json({ message: "Terjadi kesalahan pada server." });
});

// Di laptop: jalan seperti biasa. Di Vercel: tidak perlu listen.
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server Smart Door Lock berjalan di http://localhost:${PORT}`);
  });
}

export default app;