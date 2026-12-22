import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomInt } from "node:crypto";
const dir = mkdtempSync(join(tmpdir(), "novia-")),
  port = randomInt(26000, 48000);
let child;
async function launch() {
  child = spawn(process.execPath, ["local.mjs"], {
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dir,
      MONGODB_URI: "",
      ADMIN_EMAIL: "admin@novia.local",
      ADMIN_PASSWORD: "",
      HOST: "127.0.0.1",
      BASE_URL: "",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (x) => {
      if (x.toString().includes("NOVIA running")) resolve();
    });
    child.once("exit", () => reject(Error("Failed to start server")));
  });
}
async function stop() {
  if (child?.exitCode === null) {
    const end = once(child, "exit");
    child.kill();
    await end;
  }
}
function agent() {
  let cookie = "";
  return async function call(op, body, success = true) {
    const r = await fetch(
      "http://127.0.0.1:" + port + "/api/" + op,
      body
        ? {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "X-Novia": "store",
              cookie,
            },
            body: JSON.stringify(body),
          }
        : { headers: { cookie } },
    );
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    const d = await r.json();
    assert.equal(r.ok, success, op + " " + (d.error || ""));
    return d;
  };
}
try {
  await launch();
  const shopper = agent(),
    staff = agent(),
    guest = agent(),
    creds = {
      name: "Tester",
      email: "test@example.net",
      password: "sample-pass-321",
    };
  const [email, password] = readFileSync(join(dir, "first-login.txt"), "utf8")
    .trim()
    .split(/\r?\n/);
  const { products } = await shopper("register", creds),
    p = products[0];
  assert.equal(products.length, 22);
  await shopper("delete", { id: p.id }, false);
  await shopper("bag", {
    wish: [p.id],
    cart: [{ id: p.id, size: p.sizes[0], qty: 1 }],
  });
  const address = {
    name: "Tester",
    phone: "123456",
    address: "Sample",
    city: "Test",
    postal: "12345",
    country: "Demo",
  };
  await shopper("order", { ...address, total: 1 }, false);
  const order = (await shopper("order", { ...address, total: p.price }))
    .orders[0];
  assert.equal(order.method, "Cash on delivery");
  assert.equal((await guest("state")).orders.length, 0);
  await shopper("review", { id: p.id, stars: 5, text: "Good fit" });
  await shopper("review", { id: p.id, stars: 4, text: "Duplicate" }, false);
  await guest("message", { ...creds, message: "Contact request" });
  await guest("subscribe", creds);
  const dashboard = await staff("login", { email, password });
  assert.equal(dashboard.messages.length, 1);
  assert.equal(dashboard.subscribers.length, 1);
  await staff("status", { id: order.id, status: "Shipped" });
  await stop();
  await launch();
  const restored = await shopper("login", creds);
  assert.equal(restored.orders[0].status, "Shipped");
  assert.deepEqual(restored.wish, [p.id]);
  assert.equal(restored.products[0].stock, p.stock - 1);
  console.log(
    "PASS: registration, access controls, pricing, order, review, contact, newsletter, fulfillment and restart persistence.",
  );
} finally {
  await stop();
  rmSync(dir, { recursive: true, force: true });
}
