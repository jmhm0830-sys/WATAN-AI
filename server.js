import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import pg from "pg";
import rateLimit from "express-rate-limit";

const { Pool } = pg;
const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.set("trust proxy", 1);
app.use(express.json({ limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));

const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false }
}) : null;
const AI_BASE_URL = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
const AI_API_KEY = process.env.AI_API_KEY;
const AI_CHAT_MODEL = process.env.AI_CHAT_MODEL || "gpt-4.1-mini";
const AI_IMAGE_MODEL = process.env.AI_IMAGE_MODEL || "gpt-image-1";
const SESSION_DAYS = 30;
const SESSION_COOKIE = "watan_session";
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const makeOtp = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");

function cookieValue(req, name) {
  const part = (req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : null;
}
function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86400000 });
}
async function sendEmail(to, subject, html) {
  if (!process.env.BREVO_API_KEY || !process.env.BREVO_SENDER_EMAIL) {
    const e = new Error("خدمة البريد غير مفعّلة. يلزم إعداد BREVO_API_KEY وBREVO_SENDER_EMAIL في Render.");
    e.status = 503; throw e;
  }
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "WATAN AI", email: process.env.BREVO_SENDER_EMAIL },
      to: [{ email: to }],
      subject,
      htmlContent: html
    })
  });
  if (!response.ok) {
    const body = await response.text();
    console.error("Brevo email error", response.status, body.slice(0, 500));
    const e = new Error("تعذّر إرسال البريد. تأكد من تفعيل المرسل في خدمة البريد.");
    e.status = 502; throw e;
  }
}
async function initDb() {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(80) NOT NULL,
      email VARCHAR(320) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      email_verified BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS email_otps (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose VARCHAR(20) NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS email_otps_user_purpose_idx ON email_otps(user_id, purpose, created_at DESC);
    CREATE TABLE IF NOT EXISTS user_sessions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS user_sessions_token_idx ON user_sessions(token_hash);
  `);
}
let dbReady = false;
const dbInit = initDb().then(() => { dbReady = !!pool; }).catch(e => { console.error("Database initialization failed:", e.message); });
async function requireDb(res) {
  await dbInit;
  if (!pool || !dbReady) {
    res.status(503).json({ error: "قاعدة بيانات الحسابات لم تُربط بعد. يلزم إعداد DATABASE_URL في Render." });
    return false;
  }
  return true;
}
async function currentUser(req) {
  if (!pool) return null;
  const token = cookieValue(req, SESSION_COOKIE);
  if (!token) return null;
  const result = await pool.query(
    "SELECT u.id, u.name, u.email FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW() AND u.email_verified=TRUE",
    [hash(token)]
  );
  return result.rows[0] || null;
}
async function requireAuth(req, res, next) {
  try {
    if (!await requireDb(res)) return;
    req.user = await currentUser(req);
    if (!req.user) return res.status(401).json({ error: "سجّل الدخول أولاً للمتابعة." });
    next();
  } catch { res.status(500).json({ error: "تعذّر التحقق من الجلسة." }); }
}
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "محاولات كثيرة. انتظر قليلاً ثم حاول مجدداً." } });
const emailOk = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 320;
const safeName = value => String(value || "").trim().replace(/\s+/g, " ").slice(0, 80);

app.get("/api/health", async (_req, res) => {
  await dbInit;
  res.json({ ok: true, app: "WATAN AI", database: dbReady ? "connected" : "not_configured", email: !!(process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL), ai: !!AI_API_KEY, video: !!(process.env.VIDEO_API_URL && process.env.VIDEO_API_KEY) });
});

app.post("/api/auth/register", authLimiter, async (req, res) => {
  if (!await requireDb(res)) return;
  try {
    const name = safeName(req.body.name);
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (name.length < 2) return res.status(400).json({ error: "اكتب اسمك بشكل صحيح." });
    if (!emailOk(email)) return res.status(400).json({ error: "أدخل بريداً إلكترونياً صحيحاً." });
    if (password.length < 8) return res.status(400).json({ error: "كلمة المرور يجب أن تكون 8 أحرف على الأقل." });
    const passwordHash = await bcrypt.hash(password, 12);
    const existing = await pool.query("SELECT id,email_verified FROM users WHERE email=$1", [email]);
    if (existing.rows[0]?.email_verified) return res.status(409).json({ error: "هذا البريد مسجّل مسبقاً. سجّل الدخول بدلاً من إنشاء حساب جديد." });
    let user;
    if (existing.rows[0]) {
      const updated = await pool.query("UPDATE users SET name=$1,password_hash=$2 WHERE id=$3 RETURNING id", [name, passwordHash, existing.rows[0].id]);
      user = updated.rows[0];
    } else {
      const inserted = await pool.query("INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id", [name,email,passwordHash]);
      user = inserted.rows[0];
    }
    const code = makeOtp();
    await pool.query("DELETE FROM email_otps WHERE user_id=$1 AND purpose='verify'", [user.id]);
    await pool.query("INSERT INTO email_otps(user_id,purpose,code_hash,expires_at) VALUES($1,'verify',$2,NOW()+INTERVAL '10 minutes')", [user.id, hash(code)]);
    await sendEmail(email, "رمز تأكيد حسابك في WATAN AI", `<div dir="rtl" style="font-family:Arial,sans-serif"><h2>أهلاً بك في WATAN AI</h2><p>رمز تأكيد بريدك الإلكتروني:</p><div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:18px;background:#f3effa;border-radius:12px;text-align:center">${code}</div><p>الرمز صالح لمدة 10 دقائق. لا تشاركه مع أي شخص.</p></div>`);
    res.json({ ok: true, needsVerification: true, email, message: "أرسلنا رمز التحقق إلى بريدك الإلكتروني." });
  } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : "تعذّر إنشاء الحساب. حاول مرة أخرى." }); }
});

app.post("/api/auth/verify", authLimiter, async (req, res) => {
  if (!await requireDb(res)) return;
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const code = String(req.body.code || "").trim();
    const found = await pool.query("SELECT u.id,o.id AS otp_id,o.code_hash,o.expires_at,o.attempts FROM users u JOIN email_otps o ON o.user_id=u.id WHERE u.email=$1 AND o.purpose='verify' ORDER BY o.created_at DESC LIMIT 1", [email]);
    const otp = found.rows[0];
    if (!otp || new Date(otp.expires_at) < new Date() || otp.attempts >= 5) return res.status(400).json({ error: "انتهت صلاحية الرمز أو لم يعد صالحاً. اطلب رمزاً جديداً." });
    if (hash(code) !== otp.code_hash) {
      await pool.query("UPDATE email_otps SET attempts=attempts+1 WHERE id=$1", [otp.otp_id]);
      return res.status(400).json({ error: "رمز التحقق غير صحيح." });
    }
    await pool.query("UPDATE users SET email_verified=TRUE WHERE id=$1", [otp.id]);
    await pool.query("DELETE FROM email_otps WHERE user_id=$1", [otp.id]);
    const token = crypto.randomBytes(32).toString("hex");
    await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '30 days')", [otp.id, hash(token)]);
    setSessionCookie(res, token);
    const user = await pool.query("SELECT id,name,email FROM users WHERE id=$1", [otp.id]);
    res.json({ ok: true, user: user.rows[0] });
  } catch { res.status(500).json({ error: "تعذّر تأكيد البريد الإلكتروني." }); }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  if (!await requireDb(res)) return;
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const result = await pool.query("SELECT id,name,email,password_hash,email_verified FROM users WHERE email=$1", [email]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة." });
    if (!user.email_verified) return res.status(403).json({ error: "أكد بريدك الإلكتروني أولاً. يمكنك إعادة التسجيل لإرسال رمز جديد." });
    const token = crypto.randomBytes(32).toString("hex");
    await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '30 days')", [user.id, hash(token)]);
    setSessionCookie(res, token);
    res.json({ ok: true, user: { id:user.id,name:user.name,email:user.email } });
  } catch { res.status(500).json({ error: "تعذّر تسجيل الدخول." }); }
});

app.post("/api/auth/forgot", authLimiter, async (req, res) => {
  if (!await requireDb(res)) return;
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const found = await pool.query("SELECT id FROM users WHERE email=$1 AND email_verified=TRUE", [email]);
    if (found.rows[0]) {
      const code = makeOtp();
      await pool.query("DELETE FROM email_otps WHERE user_id=$1 AND purpose='reset'", [found.rows[0].id]);
      await pool.query("INSERT INTO email_otps(user_id,purpose,code_hash,expires_at) VALUES($1,'reset',$2,NOW()+INTERVAL '10 minutes')", [found.rows[0].id,hash(code)]);
      await sendEmail(email, "إعادة تعيين كلمة مرور WATAN AI", `<div dir="rtl" style="font-family:Arial,sans-serif"><h2>إعادة تعيين كلمة المرور</h2><p>رمزك:</p><h1 style="letter-spacing:8px">${code}</h1><p>صالح لمدة 10 دقائق.</p></div>`);
    }
    res.json({ ok:true, message:"إذا كان البريد مسجلاً، أرسلنا إليه رمز الاستعادة." });
  } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : "تعذّر إرسال رمز الاستعادة." }); }
});

app.post("/api/auth/reset", authLimiter, async (req, res) => {
  if (!await requireDb(res)) return;
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const code = String(req.body.code || "").trim();
    const password = String(req.body.password || "");
    if (password.length < 8) return res.status(400).json({ error: "كلمة المرور يجب أن تكون 8 أحرف على الأقل." });
    const found = await pool.query("SELECT u.id,o.id AS otp_id,o.code_hash,o.expires_at,o.attempts FROM users u JOIN email_otps o ON o.user_id=u.id WHERE u.email=$1 AND o.purpose='reset' ORDER BY o.created_at DESC LIMIT 1", [email]);
    const otp = found.rows[0];
    if (!otp || new Date(otp.expires_at) < new Date() || otp.attempts >= 5) return res.status(400).json({ error: "رمز الاستعادة منتهي أو غير صالح." });
    if (hash(code) !== otp.code_hash) {
      await pool.query("UPDATE email_otps SET attempts=attempts+1 WHERE id=$1", [otp.otp_id]);
      return res.status(400).json({ error: "رمز التحقق غير صحيح." });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    await pool.query("UPDATE users SET password_hash=$1 WHERE id=$2", [passwordHash,otp.id]);
    await pool.query("DELETE FROM user_sessions WHERE user_id=$1", [otp.id]);
    await pool.query("DELETE FROM email_otps WHERE user_id=$1", [otp.id]);
    res.json({ ok:true, message:"تم تغيير كلمة المرور. يمكنك تسجيل الدخول الآن." });
  } catch { res.status(500).json({ error:"تعذّر تغيير كلمة المرور." }); }
});

app.get("/api/auth/me", async (req,res) => {
  if (!await requireDb(res)) return;
  try { const user=await currentUser(req); res.json({ user:user || null }); }
  catch { res.status(500).json({ error:"تعذّر قراءة الحساب." }); }
});
app.post("/api/auth/logout", async (req,res) => {
  try {
    const token=cookieValue(req,SESSION_COOKIE);
    if(pool && token) await pool.query("DELETE FROM user_sessions WHERE token_hash=$1",[hash(token)]);
    res.clearCookie(SESSION_COOKIE,{httpOnly:true,secure:true,sameSite:"lax",path:"/"});
    res.json({ok:true});
  } catch { res.status(500).json({error:"تعذّر تسجيل الخروج."}); }
});

app.post("/api/chat", requireAuth, async (req, res) => {
  try {
    if (!AI_API_KEY) return res.status(503).json({ error: "مفتاح الذكاء الاصطناعي غير مضاف إلى Render." });
    const messages = Array.isArray(req.body.messages) ? req.body.messages.slice(-30) : [];
    const response = await fetch(AI_BASE_URL + "/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + AI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ model: AI_CHAT_MODEL, messages, temperature: 0.7 })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "تعذّر إكمال الرد." });
    res.json({ text: data.choices?.[0]?.message?.content || "" });
  } catch { res.status(500).json({ error: "تعذّر الاتصال بخدمة الذكاء الاصطناعي." }); }
});

app.post("/api/images", requireAuth, async (req, res) => {
  try {
    if (!AI_API_KEY) return res.status(503).json({ error: "مفتاح إنشاء الصور غير مضاف إلى Render." });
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

app.post("/api/video", requireAuth, async (req, res) => {
  try {
    if (!process.env.VIDEO_API_URL || !process.env.VIDEO_API_KEY) return res.status(503).json({ error: "خدمة الفيديو لم تُربط بمزوّد فعلي بعد." });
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