import { createRequire } from 'node:module';
import mammoth from 'mammoth';

export { analyzeResumeText, scoreJobAgainstResume } from './resumeMatcher.ts';

const require = createRequire(import.meta.url);
// Import core implementation directly to avoid pdf-parse's index.js debug self-test behavior
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (buf: Buffer) => Promise<{ text: string }>;

export async function extractResumeText(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<string> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    const parsed = await pdfParse(buffer);
    return parsed.text || '';
  }
  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const parsed = await mammoth.extractRawText({ buffer });
    return parsed.value || '';
  }
  return buffer.toString('utf8');
}
