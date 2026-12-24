// Turns the content editor's plain text into an A4 PDF (jsPDF, already a dependency).
// Supports "# heading", "- bullet" and paragraphs. Built-in PDF fonts only cover Latin
// characters; for other scripts upload a ready-made PDF instead.
import { jsPDF } from 'jspdf';

export interface GeneratedPdf {
  blob: Blob;
  pageCount: number;
}

export type Block = { kind: 'h' | 'p' | 'li'; text: string };

export const parseContent = (text: string): Block[] => {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', text: para.join(' ') });
    para = [];
  };
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); continue; }
    if (/^#\s+/.test(line)) { flush(); blocks.push({ kind: 'h', text: line.replace(/^#\s+/, '') }); continue; }
    if (/^[-*]\s+/.test(line)) { flush(); blocks.push({ kind: 'li', text: line.replace(/^[-*]\s+/, '') }); continue; }
    para.push(line.trim());
  }
  flush();
  return blocks;
};

export const generatePdfFromContent = (title: string, content: string): GeneratedPdf => {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 56;
  const maxW = pageW - margin * 2;
  let y = margin;

  const ensure = (needed: number) => {
    if (y + needed > pageH - margin) { pdf.addPage(); y = margin; }
  };

  pdf.setProperties({ title });
  for (const block of parseContent(content)) {
    if (block.kind === 'h') {
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13);
      const lines = pdf.splitTextToSize(block.text, maxW) as string[];
      ensure(lines.length * 17 + 10);
      y += 8;
      for (const l of lines) { pdf.text(l, margin, y); y += 17; }
    } else {
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(11);
      const indent = block.kind === 'li' ? 16 : 0;
      const lines = pdf.splitTextToSize(block.text, maxW - indent) as string[];
      for (let i = 0; i < lines.length; i++) {
        ensure(15);
        if (block.kind === 'li' && i === 0) pdf.text('\u2022', margin + 4, y);
        pdf.text(lines[i], margin + indent, y);
        y += 15;
      }
      y += 5;
    }
  }
  // signature block space is left to the field placement step; add page numbers
  const total = pdf.getNumberOfPages();
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(120);
  for (let i = 1; i <= total; i++) {
    pdf.setPage(i);
    pdf.text(`Page ${i} of ${total}`, pageW / 2, pageH - 28, { align: 'center' });
  }
  return { blob: pdf.output('blob'), pageCount: total };
};
