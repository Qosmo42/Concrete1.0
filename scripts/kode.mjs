import fs from "node:fs";
import path from "node:path";
import { createHmac } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readEnvFile(file) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return {};
  const values = {};
  for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    values[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }
  return values;
}

function jakartaDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

const args = process.argv.slice(2);
const dateIndex = args.indexOf("--date");
const requestedDate = dateIndex >= 0 ? args[dateIndex + 1] : "";

if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
  console.error("Format --date harus YYYY-MM-DD.");
  process.exit(1);
}

const env = {
  ...readEnvFile(".env"),
  ...readEnvFile(".env.local"),
};
const secret = (process.env.ACCESS_SECRET || env.ACCESS_SECRET || "").trim();

if (!secret) {
  console.error(
    "ACCESS_SECRET belum diisi. Tambahkan ke .env (hanya di server) atau environment proses."
  );
  process.exit(1);
}

const date = requestedDate || jakartaDate();
const code = createHmac("sha256", secret).update(date).digest("hex").slice(0, 8);

console.log(`Kode akses ${date} (Asia/Jakarta): ${code}`);
if (
  ["0", "false", "off", "no", "disabled", "disable"].includes(
    (process.env.ACCESS_GATE_ENABLED || env.ACCESS_GATE_ENABLED || "")
      .trim()
      .toLowerCase()
  )
) {
  console.log("Catatan: ACCESS_GATE_ENABLED=off — kode tidak diperlukan saat ini.");
} else {
  console.log("Berlaku sampai tengah malam WIB. Jangan bagikan lewat saluran publik.");
}
