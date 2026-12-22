// Copies pdf.js standard fonts into public/ so form text renders the same everywhere.
import { cpSync, existsSync } from "node:fs";
const from = "node_modules/pdfjs-dist/standard_fonts";
const to = "public/pdfjs/standard_fonts";
if (existsSync(from)) cpSync(from, to, { recursive: true });
