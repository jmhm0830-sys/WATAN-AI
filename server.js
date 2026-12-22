import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({ limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));

const AI_BASE_URL = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
const AI_API_KEY = process.env.AI_API_KEY;
const AI_CHAT_MODEL = process.env.AI_CHAT_MODEL || "gpt-4.1-mini";
const AI_IMAGE_MODEL = process.env.AI_IMAGE_MODEL || "gpt-image-1";

app.get("/api/health", (_req, res) => res.json({ ok: true, app: "WATAN AI" }));

app.post("/api/chat", async (req, res) => {
  try {
    if (!AI_API_KEY) return res.status(503).json({ error: "خدمة المحادثة غير مفعّلة بعد. يلزم إعداد مفتاح مزوّد الذكاء الاصطناعي." });
    const messages = Array.isArray(req.body.messages) ? req.body.messages : [];
    const response = await fetch(AI_BASE_URL + "/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + AI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ model: AI_CHAT_MODEL, messages, temperature: 0.7 })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "تعذّر إكمال الرد." });
    res.json({ text: data.choices?.[0]?.message?.content || "" });
  } catch (error) { res.status(500).json({ error: "تعذّر الاتصال بخدمة الذكاء الاصطناعي." }); }
});

app.post("/api/images", async (req, res) => {
  try {
    if (!AI_API_KEY) return res.status(503).json({ error: "إنشاء الصور غير مفعّل بعد. يلزم إعداد مفتاح مزوّد الصور." });
    const prompt = String(req.body.prompt || "").trim();
    if (!prompt) return res.status(400).json({ error: "اكتب وصف الصورة أولاً." });
    const response = await fetch(AI_BASE_URL + "/images/generations", {
      method: "POST",
      headers: { Authorization: "Bearer " + AI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ model: AI_IMAGE_MODEL, prompt, size: "1024x1024" })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "تعذّر إنشاء الصورة." });
    res.json({ image: data.data?.[0]?.url || (data.data?.[0]?.b64_json ? "data:image/png;base64," + data.data[0].b64_json : null) });
  } catch { res.status(500).json({ error: "حدث خطأ أثناء إنشاء الصورة." }); }
});

app.post("/api/video", async (req, res) => {
  try {
    if (!process.env.VIDEO_API_URL || !process.env.VIDEO_API_KEY) {
      return res.status(503).json({ error: "إنشاء الفيديو يحتاج ربط مزوّد فيديو فعلي ومفتاح API. لم يتم تفعيل الخدمة بعد." });
    }
    const response = await fetch(process.env.VIDEO_API_URL, {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.VIDEO_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: String(req.body.prompt || "").trim() })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "تعذّر طلب إنشاء الفيديو." });
    res.json(data);
  } catch { res.status(500).json({ error: "تعذّر الاتصال بمزوّد الفيديو." }); }
});

const port = process.env.PORT || 3000;
app.listen(port, "0.0.0.0", () => console.log("WATAN AI listening on " + port));