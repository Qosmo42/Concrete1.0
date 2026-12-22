const express = require("express"), mongoose = require("mongoose"), bcrypt = require("bcryptjs"), jwt = require("jsonwebtoken"), path = require("path");
const { MONGODB_URI, JWT_SECRET, PORT = 3000 } = process.env;
const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "50kb" }));

const User = mongoose.model("User", new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  hash: { type: String, required: true },
  role: { type: String, enum: ["employee", "manager", "admin"], default: "employee" }
}, { timestamps: true }));

let ready = false;
const pub = u => ({ id: u.id, name: u.name, email: u.email, role: u.role });
const sign = u => jwt.sign({ id: u.id, role: u.role }, JWT_SECRET, { expiresIn: "8h" });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Allow 5 failed sign-ins per IP and email every 15 minutes.
const fails = new Map();
const limited = k => { const f = fails.get(k); return f && f.n >= 5 && Date.now() - f.t < 9e5; };
const bad = k => { const f = fails.get(k); const n = f && Date.now() - f.t < 9e5 ? f.n + 1 : 1; fails.set(k, { n, t: Date.now() }); };

const auth = (...roles) => (req, res, next) => {
  try {
    const p = jwt.verify((req.headers.authorization || "").replace("Bearer ", ""), JWT_SECRET);
    if (roles.length && !roles.includes(p.role)) return res.status(403).json({ error: "Your role cannot open this." });
    req.user = p; next();
  } catch (e) { res.status(401).json({ error: "Please sign in." }); }
};

app.get("/api/health", (req, res) => res.json({ ok: true, database: ready, jwt: !!JWT_SECRET }));
app.use("/api", (req, res, next) => {
  if (!ready || !JWT_SECRET) return res.status(503).json({ error: "The server is not fully set up yet. Add the database and secret settings." });
  next();
});

// Employees register themselves. The role is always employee, so nobody can sign up as manager or admin.
app.post("/api/register", async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: "Enter your name." });
  if (!EMAIL.test(email || "")) return res.status(400).json({ error: "Enter a valid email address." });
  if (typeof password !== "string" || password.length < 8) return res.status(400).json({ error: "Use a password with at least 8 characters." });
  try {
    const u = await User.create({ name: String(name).trim(), email, hash: await bcrypt.hash(password, 12), role: "employee" });
    res.status(201).json({ token: sign(u), user: pub(u) });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: "An account with this email already exists." });
    res.status(500).json({ error: "Could not create the account." });
  }
});

// Each role signs in as itself: the account must exist with that exact role.
app.post("/api/login", async (req, res) => {
  const { role, email, password } = req.body || {};
  const key = req.ip + "|" + String(email || "").toLowerCase();
  if (limited(key)) return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });
  const u = ["employee", "manager", "admin"].includes(role) && typeof email === "string" ? await User.findOne({ email: email.toLowerCase().trim(), role }) : null;
  const good = u && typeof password === "string" && await bcrypt.compare(password, u.hash);
  if (!good) { bad(key); return res.status(401).json({ error: "Incorrect email, password or role." }); }
  fails.delete(key);
  res.json({ token: sign(u), user: pub(u) });
});

app.get("/api/me", auth(), async (req, res) => {
  const u = await User.findById(req.user.id);
  u ? res.json(pub(u)) : res.status(401).json({ error: "Please sign in." });
});
app.get("/api/employees", auth("manager", "admin"), async (req, res) => res.json((await User.find({ role: "employee" }).sort({ name: 1 })).map(pub)));
app.get("/api/users", auth("admin"), async (req, res) => res.json((await User.find().sort({ role: 1, name: 1 })).map(pub)));

app.use(express.static(path.join(__dirname, "public")));

// Manager and admin accounts come from environment settings, never from sign-up or code.
async function seed() {
  for (const [role, e, p, n] of [["admin", "ADMIN_EMAIL", "ADMIN_PASSWORD", "Administrator"], ["manager", "MANAGER_EMAIL", "MANAGER_PASSWORD", "Manager"]]) {
    const email = (process.env[e] || "").toLowerCase().trim(), pw = process.env[p];
    if (!email || !pw) { console.log("Skipping " + role + ": set " + e + " and " + p); continue; }
    const hash = await bcrypt.hash(pw, 12);
    await User.findOneAndUpdate({ email }, { $set: { hash, role }, $setOnInsert: { name: n } }, { upsert: true });
    console.log("Ready: " + role + " account");
  }
}

if (!MONGODB_URI) console.log("MONGODB_URI is not set.");
else mongoose.connect(MONGODB_URI).then(seed).then(() => { ready = true; console.log("Database connected"); }).catch(e => console.log("Database error:", e.message));
app.listen(PORT, () => console.log("Listening on " + PORT));
