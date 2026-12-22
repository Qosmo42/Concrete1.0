import fs from 'fs';
import mammoth from 'mammoth';
import path from 'path';
import { extractText } from 'unpdf';
import type { FileSearchResult } from '../src/types';
import { APP_MODE, getAllowedFolders } from './config';

const DEMO_FILES: Array<FileSearchResult & { content: string }> = [
  {
    name: 'Q4_Project_Roadmap.pdf',
    path: 'C:\\Users\\Demo\\Documents\\Projects\\Q4_Project_Roadmap.pdf',
    folder: 'Documents\\Projects',
    ext: '.pdf',
    sizeBytes: 412_880,
    modifiedAt: Date.now() - 86_400_000 * 2,
    summary: 'Q4 milestones: HUD polish, voice latency under 900ms, Gmail approval cards, Windows 11 launcher.',
    content:
      'Q4 Project Roadmap\n1. Complete JARVIS HUD dashboard with Orbitron/Rajdhani aesthetics.\n2. Finalize multilingual Urdu, Roman Urdu, Hindi, and English voice recognition.\n3. Verify Gmail SMTP approval cards before production usage.\n4. Package Windows 11 setup documentation.',
  },
  {
    name: 'Client_Proposal_Draft.docx',
    path: 'C:\\Users\\Demo\\Documents\\Client_Proposal_Draft.docx',
    folder: 'Documents',
    ext: '.docx',
    sizeBytes: 94_210,
    modifiedAt: Date.now() - 86_400_000,
    summary: 'Proposal covering timeline (4 weeks), deliverables, design milestones, and support retainer.',
    content:
      'Client Proposal Draft\nScope: Interactive web dashboard and automation backend.\nTimeline: 4 weeks including design review and QA.\nDeliverables: Source code, deployment guide, and 30 days of support.',
  },
  {
    name: 'Meeting_Notes_Dec18.txt',
    path: 'C:\\Users\\Demo\\Desktop\\Meeting_Notes_Dec18.txt',
    folder: 'Desktop',
    ext: '.txt',
    sizeBytes: 4_820,
    modifiedAt: Date.now() - 3_600_000 * 14,
    summary: 'Action items: Tariq to share brand assets, Ayesha to confirm mobile breakpoints, deploy staging build.',
    content:
      'Meeting Notes - Dec 18\n- Tariq will send updated brand vector icons by Friday.\n- Ayesha requested compact mobile navigation for phone browsers.\n- Ensure STOP ALL button stays visible on every viewport.',
  },
  {
    name: 'Expenses_December.csv',
    path: 'C:\\Users\\Demo\\Documents\\Expenses_December.csv',
    folder: 'Documents',
    ext: '.csv',
    sizeBytes: 2_310,
    modifiedAt: Date.now() - 3_600_000 * 40,
    summary: 'Monthly software and hardware expenses totaling PKR 42,500 across 6 entries.',
    content: 'Item,Category,AmountPKR\nDomain Renewal,Infra,4500\nCloud Hosting,Infra,12000\nUSB Mic Stand,Hardware,8500\nKeyboard Switches,Hardware,17500',
  },
  {
    name: 'Invoice_Template_2026.docx',
    path: 'C:\\Users\\Demo\\Downloads\\Invoice_Template_2026.docx',
    folder: 'Downloads',
    ext: '.docx',
    sizeBytes: 38_400,
    modifiedAt: Date.now() - 86_400_000 * 5,
    summary: 'Standard freelance invoice template with bank transfer footer and payment terms (Net 14).',
    content: 'Invoice Template 2026\nTerms: Net 14 days from issue.\nIncludes line items for hours, rate, tax, and total due.',
  },
];

function isPathInsideBase(target: string, base: string): boolean {
  const normTarget = process.platform === 'win32' ? target.toLowerCase() : target;
  const normBase = process.platform === 'win32' ? base.toLowerCase() : base;
  const sep = path.sep;
  return normTarget === normBase || normTarget.startsWith(normBase.endsWith(sep) ? normBase : normBase + sep);
}

export function resolveAllowedPath(inputPath: string, allowNonExistent = false): { ok: true; resolved: string } | { ok: false; error: string } {
  const allowed = getAllowedFolders();
  if (allowed.length === 0) {
    return { ok: false, error: 'ALLOWED_FOLDERS is empty in .env. Configure allowed folders before accessing files.' };
  }

  const candidate = path.resolve(inputPath);
  let realCandidate = candidate;

  if (fs.existsSync(candidate)) {
    try {
      realCandidate = fs.realpathSync(candidate);
    } catch {
      return { ok: false, error: 'Could not resolve target path.' };
    }
  } else if (allowNonExistent) {
    const parent = path.dirname(candidate);
    if (fs.existsSync(parent)) {
      try {
        realCandidate = path.join(fs.realpathSync(parent), path.basename(candidate));
      } catch {
        return { ok: false, error: 'Could not resolve parent directory.' };
      }
    }
  }

  for (const base of allowed) {
    let realBase = base;
    try {
      realBase = fs.realpathSync(base);
    } catch {
      // keep resolved base
    }
    if (isPathInsideBase(realCandidate, realBase)) {
      return { ok: true, resolved: realCandidate };
    }
  }

  return { ok: false, error: 'Access denied: path is outside ALLOWED_FOLDERS.' };
}

function walkSearch(dir: string, rootLabel: string, query: string, out: FileSearchResult[], depth = 0): void {
  if (depth > 4 || out.length >= 30) return;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (out.length >= 30) break;
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSearch(full, rootLabel, query, out, depth + 1);
    } else if (entry.isFile()) {
      if (!query || entry.name.toLowerCase().includes(query) || full.toLowerCase().includes(query)) {
        try {
          const stat = fs.statSync(full);
          out.push({
            name: entry.name,
            path: full,
            folder: rootLabel,
            ext: path.extname(entry.name).toLowerCase(),
            sizeBytes: stat.size,
            modifiedAt: stat.mtimeMs,
          });
        } catch {
          // ignore unreadable file
        }
      }
    }
  }
}

export function searchFiles(query: string, folderFilter?: string): { ok: boolean; results: FileSearchResult[]; error?: string } {
  const q = (query || '').trim().toLowerCase();

  if (APP_MODE === 'DEMO') {
    const matches = DEMO_FILES.filter((f) => {
      const folderOk = !folderFilter || f.folder.toLowerCase().includes(folderFilter.toLowerCase());
      const queryOk =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.folder.toLowerCase().includes(q) ||
        (f.summary || '').toLowerCase().includes(q);
      return folderOk && queryOk;
    }).map(({ content: _c, ...rest }) => rest);
    return { ok: true, results: matches };
  }

  const allowed = getAllowedFolders();
  if (allowed.length === 0) {
    return {
      ok: false,
      results: [],
      error: 'ALLOWED_FOLDERS is not configured in .env.',
    };
  }

  const targets = folderFilter
    ? allowed.filter((f) => f.toLowerCase().includes(folderFilter.toLowerCase()))
    : allowed;

  const out: FileSearchResult[] = [];
  for (const dir of targets) {
    walkSearch(dir, path.basename(dir), q, out);
  }
  return { ok: true, results: out };
}

export async function readFileTextForSummary(filePath: string): Promise<{ ok: boolean; text: string; name: string }> {
  if (APP_MODE === 'DEMO') {
    const hit = DEMO_FILES.find(
      (f) => f.path.toLowerCase() === filePath.toLowerCase() || f.name.toLowerCase() === path.basename(filePath).toLowerCase()
    );
    if (!hit) {
      return { ok: false, text: 'File not found in DEMO workspace.', name: path.basename(filePath) };
    }
    return { ok: true, text: hit.content, name: hit.name };
  }

  const checked = resolveAllowedPath(filePath);
  if (!checked.ok) {
    return { ok: false, text: checked.error, name: path.basename(filePath) };
  }

  const resolved = checked.resolved;
  const ext = path.extname(resolved).toLowerCase();
  const name = path.basename(resolved);

  try {
    if (ext === '.pdf') {
      const data = new Uint8Array(fs.readFileSync(resolved));
      const { text } = await extractText(data, { mergePages: true });
      return { ok: true, text: String(text || '').slice(0, 8000), name };
    }
    if (ext === '.docx') {
      const result = await mammoth.extractRawText({ path: resolved });
      return { ok: true, text: (result.value || '').slice(0, 8000), name };
    }
    if (['.txt', '.md', '.csv', '.json', '.log', '.ts', '.tsx', '.js'].includes(ext)) {
      const raw = fs.readFileSync(resolved, 'utf8');
      return { ok: true, text: raw.slice(0, 8000), name };
    }
    return { ok: false, text: `Unsupported file type for summary: ${ext}`, name };
  } catch (err) {
    return { ok: false, text: `Failed to read ${name}: ${(err as Error).message}`, name };
  }
}

// Approval-gated file mutations
export function writeFileSafe(targetPath: string, content: string): { ok: boolean; message: string } {
  if (APP_MODE === 'DEMO') {
    return { ok: true, message: `[DEMO] Wrote ${content.length} characters to ${path.basename(targetPath)}.` };
  }
  const checked = resolveAllowedPath(targetPath, true);
  if (!checked.ok) return { ok: false, message: checked.error };
  try {
    fs.mkdirSync(path.dirname(checked.resolved), { recursive: true });
    fs.writeFileSync(checked.resolved, content, 'utf8');
    return { ok: true, message: `Saved ${path.basename(checked.resolved)}.` };
  } catch (err) {
    return { ok: false, message: `Write failed: ${(err as Error).message}` };
  }
}

export function moveFileSafe(srcPath: string, destPath: string): { ok: boolean; message: string } {
  if (APP_MODE === 'DEMO') {
    return { ok: true, message: `[DEMO] Moved ${path.basename(srcPath)} -> ${destPath}.` };
  }
  const srcCheck = resolveAllowedPath(srcPath);
  if (!srcCheck.ok) return { ok: false, message: srcCheck.error };
  const destCheck = resolveAllowedPath(destPath, true);
  if (!destCheck.ok) return { ok: false, message: destCheck.error };
  try {
    fs.mkdirSync(path.dirname(destCheck.resolved), { recursive: true });
    fs.renameSync(srcCheck.resolved, destCheck.resolved);
    return { ok: true, message: `Moved to ${destCheck.resolved}.` };
  } catch (err) {
    return { ok: false, message: `Move failed: ${(err as Error).message}` };
  }
}

export function deleteFileSafe(targetPath: string): { ok: boolean; message: string } {
  if (APP_MODE === 'DEMO') {
    return { ok: true, message: `[DEMO] Deleted ${path.basename(targetPath)}.` };
  }
  const checked = resolveAllowedPath(targetPath);
  if (!checked.ok) return { ok: false, message: checked.error };
  try {
    fs.unlinkSync(checked.resolved);
    return { ok: true, message: `Deleted ${path.basename(checked.resolved)}.` };
  } catch (err) {
    return { ok: false, message: `Delete failed: ${(err as Error).message}` };
  }
}
