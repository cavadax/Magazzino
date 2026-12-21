const express = require("express");
const cors = require("cors");
const fs = require("fs/promises");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.API_KEY || "cambia-questa-chiave";
const DATA_FILE = path.join(__dirname, "warehouse-data.json");

app.use(cors({ origin: true }));
app.use(express.json({ limit: "10mb" }));

app.get("/", (req, res) => {
  res.json({
    ok: true,
    service: "Mega Storage API",
    endpoints: ["/health", "/api/warehouse"]
  });
});

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

app.use("/api", (req, res, next) => {
  const key = req.header("x-api-key");
  if (!API_KEY || key !== API_KEY) {
    return res.status(401).json({ error: "Non autorizzato" });
  }
  next();
});

app.get("/api/warehouse", async (req, res) => {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    res.json({
      chests: parsed.chests || {},
      updatedAt: parsed.updatedAt || 0
    });
  } catch (err) {
    if (err.code === "ENOENT") {
      return res.json({ chests: {}, updatedAt: 0 });
    }
    res.status(500).json({ error: "Errore lettura dati" });
  }
});

app.put("/api/warehouse", async (req, res) => {
  try {
    const chests =
      req.body && typeof req.body.chests === "object" && req.body.chests !== null
        ? req.body.chests
        : {};
    const payload = {
      chests,
      updatedAt: Date.now()
    };
    const tmpFile = `${DATA_FILE}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(payload, null, 2), "utf8");
    await fs.rename(tmpFile, DATA_FILE);
    res.json({ ok: true, updatedAt: payload.updatedAt });
  } catch (err) {
    res.status(500).json({ error: "Errore salvataggio dati" });
  }
});

app.listen(PORT, () => {
  console.log(`Server Node attivo sulla porta ${PORT}`);
});
