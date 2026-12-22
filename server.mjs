import express from "express";
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const app = express(),
  env = process.env,
  port = Number(env.PORT || 4000),
  base = env.BASE_URL || "http://localhost:" + port;
const random = () => crypto.randomBytes(24).toString("hex");
const hash = (s, salt = random()) =>
  salt + ":" + crypto.scryptSync(s, salt, 64).toString("hex");
function check(ok, msg = "Please check the form.") {
  if (!ok) throw Error(msg);
}
function str(x, n = 100) {
  check(typeof x === "string" && x.trim() && x.length <= n);
  return x.trim();
}
function email(x) {
  const a = str(x, 180).toLowerCase();
  check(/^\S+@\S+\.\S+$/.test(a), "Enter a valid email.");
  return a;
}
function pwd(x) {
  check(
    typeof x === "string" && x.length >= 8 && x.length <= 128,
    "Use 8 to 128 characters.",
  );
  return x;
}
const seed = () => ({
  products: JSON.parse(fs.readFileSync("catalog.json")).map(
    ([id, name, category, type, price], i) => ({
      id: String(id),
      name,
      category,
      type,
      price,
      stock: 18,
      featured: i < 4,
      images: ["/photos/" + id + ".jpg"],
      sizes:
        category === "Kids"
          ? ["3–4", "5–6", "7–8", "9–10"]
          : ["XS", "S", "M", "L", "XL"],
      description: descriptions[id],
      reviews: [],
    }),
  ),
  users: [],
  orders: [],
  messages: [],
  subscribers: [],
});
const descriptions = JSON.parse(fs.readFileSync("copy.json"));
const dir = env.DATA_DIR || "data",
  file = dir + "/store.json";
fs.mkdirSync(dir + "/uploads", { recursive: true });
let col;
if (env.MONGODB_URI) {
  const { MongoClient } = await import("mongodb");
  col = (await new MongoClient(env.MONGODB_URI).connect())
    .db()
    .collection("novia");
}
let db = col
  ? (await col.findOne({ _id: "store" }))?.value
  : fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file))
    : null;
db ??= seed();
let writes = Promise.resolve();
function save() {
  if (col) {
    const value = structuredClone(db);
    return (writes = writes
      .catch(() => {})
      .then(() =>
        col.replaceOne({ _id: "store" }, { value }, { upsert: true }),
      ));
  }
  fs.writeFileSync(file + ".tmp", JSON.stringify(db), { mode: 0o600 });
  fs.renameSync(file + ".tmp", file);
}
if (!db.users.some((u) => u.admin)) {
  const pass = env.ADMIN_PASSWORD || random().slice(0, 14),
    login = email(env.ADMIN_EMAIL || "admin@novia.local");
  db.users.push({
    id: random(),
    name: "Store manager",
    email: login,
    hash: hash(pwd(pass)),
    admin: true,
    cart: [],
    wish: [],
  });
  if (!env.ADMIN_PASSWORD) {
    fs.writeFileSync(dir + "/first-login.txt", login + "\n" + pass, {
      mode: 0o600,
    });
    console.log(
      "Admin access saved to " +
        dir +
        "/first-login.txt. Keep this file private.",
    );
  }
}
await save();
const sessions = new Map(),
  limits = new Map();
setInterval(() => {
  limits.clear();
  for (const [k, s] of sessions) if (s.end < Date.now()) sessions.delete(k);
}, 600000).unref();
const safe = ({ hash, cart, wish, ...u }) => u;
const statuses = [
  "Placed",
  "Packing",
  "Shipped",
  "Out for delivery",
  "Delivered",
];
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'",
  );
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "same-origin");
  res.set("X-Frame-Options", "DENY");
  next();
});
app.use(express.static("public"));
app.use("/uploads", express.static(dir + "/uploads"));
app.use("/api", express.json({ limit: "7mb" }));
app.all("/api/:action", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const act = req.params.action,
      b = req.body || {},
      token =
        req.cookies?.sid ||
        req.headers.cookie?.match(/(?:^|; *)sid=([a-f0-9]+)/)?.[1];
    if (act !== "state") {
      check(
        req.method === "POST" &&
          req.is("application/json") &&
          req.get("X-Novia") === "store",
        "Invalid request",
      );
    }
    let s = sessions.get(token),
      u = s && s.end > Date.now() && db.users.find((x) => x.id === s.id);
    const admin = () => check(u?.admin, "Administrator access required.");
    const find = (id) => db.products.find((p) => p.id === id);
    const auth = () => check(u, "Please sign in.");
    const limited = () => {
      let n = limits.get(req.ip) || 0;
      check(n < 50, "Too many requests. Try again later.");
      limits.set(req.ip, n + 1);
    };
    switch (act) {
      case "state":
        break;
      case "register":
      case "login": {
        limited();
        const a = email(b.email),
          pass = pwd(b.password);
        u = db.users.find((x) => x.email === a);
        if (act === "register") {
          check(!u, "This email is already registered.");
          u = {
            id: random(),
            name: str(b.name),
            email: a,
            hash: hash(pass),
            admin: false,
            cart: [],
            wish: [],
          };
          db.users.push(u);
        } else
          check(
            u && u.hash === hash(pass, u.hash.split(":")[0]),
            "Incorrect email or password.",
          );
        const key = random();
        sessions.delete(token);
        sessions.set(key, { id: u.id, end: Date.now() + 604800000 });
        res.cookie("sid", key, {
          httpOnly: true,
          sameSite: "lax",
          secure: base.startsWith("https:"),
          maxAge: 604800000,
        });
        break;
      }
      case "logout":
        sessions.delete(token);
        res.clearCookie("sid");
        u = null;
        break;
      case "profile": {
        auth();
        const a = email(b.email);
        check(!db.users.some((x) => x !== u && x.email === a), "Email in use.");
        const name = str(b.name);
        if (b.password || a !== u.email) {
          check(
            u.hash === hash(pwd(b.current), u.hash.split(":")[0]),
            "Check current password.",
          );
          if (b.password) u.hash = hash(pwd(b.password));
          for (const [k, v] of sessions)
            if (v.id === u.id && k !== token) sessions.delete(k);
        }
        Object.assign(u, { name, email: a });
        break;
      }
      case "bag":
        auth();
        check(
          Array.isArray(b.cart) &&
            Array.isArray(b.wish) &&
            b.cart.length <= 150 &&
            b.wish.length <= 500,
        );
        u.cart = b.cart
          .filter(
            (x) =>
              find(x.id)?.sizes.includes(x.size) &&
              Number.isInteger(x.qty) &&
              x.qty > 0 &&
              x.qty <= 1000,
          )
          .map(({ id, size, qty }) => ({ id, size, qty }));
        u.wish = b.wish.filter(find);
        break;
      case "subscribe": {
        limited();
        let a = email(b.email);
        if (!db.subscribers.includes(a)) db.subscribers.push(a);
        break;
      }
      case "message":
        limited();
        db.messages.unshift({
          name: str(b.name),
          email: email(b.email),
          message: str(b.message, 2000),
        });
        break;
      case "review": {
        auth();
        const p = find(b.id);
        check(
          p && !p.reviews.some((r) => r.uid === u.id),
          "One review per customer.",
        );
        check([1, 2, 3, 4, 5].includes(+b.stars));
        p.reviews.unshift({
          uid: u.id,
          name: u.name,
          stars: +b.stars,
          text: str(b.text, 800),
        });
        break;
      }
      case "order": {
        auth();
        check(u.cart.length, "Check your bag.");
        const ship = Object.fromEntries(
          ["name", "phone", "address", "city", "postal", "country"].map((k) => [
            k,
            str(b[k], 180),
          ]),
        );
        const tally = new Map();
        const items = u.cart.map(({ id, size, qty }) => {
          const p = find(id);
          tally.set(id, (tally.get(id) || 0) + qty);
          check(
            p &&
              !p.hidden &&
              p.sizes.includes(size) &&
              p.stock >= tally.get(id),
            "Stock changed. Check your bag.",
          );
          return {
            id,
            size,
            qty,
            name: p.name,
            price: p.price,
            image: p.images[0],
          };
        });
        const sub = items.reduce((a, x) => a + x.qty * x.price, 0),
          total = sub + (sub >= 120 ? 0 : 8);
        check(
          total === b.total,
          "Price changed. Refresh and check the new total.",
        );
        const o = {
          id: random().slice(0, 14),
          uid: u.id,
          email: u.email,
          ship,
          items,
          total,
          sub,
          method: "Cash on delivery",
          status: "Placed",
          date: new Date().toISOString(),
        };
        for (const [id, n] of tally) find(id).stock -= n;
        db.orders.unshift(o);
        u.cart = [];
        break;
      }
      case "status": {
        admin();
        const o = db.orders.find((x) => x.id === b.id);
        check(o && statuses.includes(b.status));
        o.status = b.status;
        break;
      }
      case "removeUser":
        admin();
        check(b.id !== u.id);
        db.users = db.users.filter((x) => x.id !== b.id);
        break;
      case "user": {
        admin();
        const x = db.users.find((y) => y.id === b.id),
          a = email(b.email);
        check(x && x !== u && !db.users.some((y) => y !== x && y.email === a));
        Object.assign(x, { name: str(b.name), email: a, admin: !!b.admin });
        break;
      }
      case "delete":
        admin();
        db.products = db.products.filter((x) => x.id !== b.id);
        break;
      case "product": {
        admin();
        const p = find(b.id);
        const sizes = str(b.sizes)
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        const v = {
          name: str(b.name),
          description: str(b.description, 1200),
          sizes,
          category: str(b.category),
          type: str(b.type),
          price: +b.price,
          stock: +b.stock,
          featured: !!b.featured,
        };
        check(
          sizes.length &&
            Number.isInteger(v.price) &&
            v.price > 0 &&
            v.price <= 100000 &&
            Number.isInteger(v.stock) &&
            v.stock >= 0 &&
            v.stock <= 100000,
        );
        const images = (b.images || []).slice(0, 4).map((x) => {
          const m = x.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);
          check(m, "Use JPG, PNG or WebP.");
          const path = "/uploads/" + random() + "." + m[1];
          fs.writeFileSync(dir + path, Buffer.from(m[2], "base64"));
          return path;
        });
        if (images.length) v.images = images;
        if (p) Object.assign(p, v);
        else {
          check(images.length, "Upload an image.");
          db.products.unshift({ id: random().slice(0, 12), reviews: [], ...v });
        }
        break;
      }
      default:
        throw Error("Unknown request");
    }
    if (act !== "state") await save();
    res.json({
      user: u ? safe(u) : null,
      products: db.products.map((p) => ({
        ...p,
        reviews: p.reviews.map(({ uid, ...r }) => ({
          ...r,
          mine: uid === u?.id,
        })),
      })),
      cart: u?.cart,
      wish: u?.wish,
      orders: db.orders.filter((o) => u?.admin || o.uid === u?.id),
      statuses,
      ...(u?.admin
        ? {
            users: db.users.map(safe),
            subscribers: db.subscribers,
            messages: db.messages,
          }
        : {}),
    });
  } catch (err) {
    res.status(400).json({ error: err.message.slice(0, 150) });
  }
});
app.use((err, req, res, next) =>
  res.status(400).json({ error: "Invalid request or upload too large." }),
);
app.listen(port, env.HOST || "127.0.0.1", () =>
  console.log(
    "NOVIA running at " + base + "  |  Staff sign-in: " + base + "/#admin",
  ),
);
