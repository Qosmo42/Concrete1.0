import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { TranslatedBook } from '../types';

export type ExportFormat = 'EPUB' | 'PDF' | 'TXT';

function sanitizeFileName(name: string): string {
  return (
    name
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 80) || 'livro-traduzido'
  );
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function mapLangToIso(code: string): string {
  const upper = (code || 'PT').toUpperCase();
  const map: Record<string, string> = {
    PT: 'pt-BR',
    EN: 'en',
    ES: 'es',
    FR: 'fr',
    IT: 'it',
    DE: 'de',
  };
  return map[upper] || 'pt-BR';
}

function parseColorFromCoverClass(coverColor: string): { r: number; g: number; b: number } {
  const lower = (coverColor || '').toLowerCase();
  if (lower.includes('amber') || lower.includes('orange')) return { r: 180, g: 83, b: 9 };
  if (lower.includes('rose') || lower.includes('red')) return { r: 159, g: 18, b: 57 };
  if (lower.includes('emerald') || lower.includes('teal') || lower.includes('green')) return { r: 15, g: 118, b: 110 };
  if (lower.includes('purple') || lower.includes('violet') || lower.includes('pink')) return { r: 109, g: 40, b: 217 };
  if (lower.includes('slate') || lower.includes('gray') || lower.includes('zinc')) return { r: 30, g: 41, b: 59 };
  return { r: 30, g: 58, b: 138 };
}

async function resolveCoverDataUrl(coverImage?: string): Promise<{ dataUrl: string; mime: string; ext: string } | null> {
  if (!coverImage) return null;

  const detectFromDataUrl = (dataUrl: string) => {
    const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,/.exec(dataUrl);
    if (!match) return null;
    const rawMime = match[1].toLowerCase();
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    return { dataUrl, mime, ext };
  };

  if (coverImage.startsWith('data:image/')) {
    return detectFromDataUrl(coverImage);
  }

  try {
    const res = await fetch(coverImage);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject());
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    return detectFromDataUrl(dataUrl);
  } catch {
    return null;
  }
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function renderGeneratedCoverCanvas(book: TranslatedBook): string {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const base = parseColorFromCoverClass(book.coverColor);
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, `rgb(${Math.min(255, base.r + 35)}, ${Math.min(255, base.g + 35)}, ${Math.min(255, base.b + 45)})`);
  grad.addColorStop(1, `rgb(${Math.max(10, base.r - 45)}, ${Math.max(10, base.g - 45)}, ${Math.max(10, base.b - 35)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle decorative border
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

  // Emoji centerpiece
  if (book.coverEmoji) {
    ctx.font = '120px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(book.coverEmoji, canvas.width / 2, 260);
  }

  // Title wrapping
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px Georgia, serif';
  ctx.textAlign = 'center';
  const words = (book.title || 'Livro').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > 460 && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  let y = 450;
  for (const l of lines.slice(0, 5)) {
    ctx.fillText(l, canvas.width / 2, y);
    y += 54;
  }

  // Author
  if (book.author) {
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '26px Georgia, serif';
    ctx.fillText(book.author.slice(0, 48), canvas.width / 2, 760);
  }

  // Language tag
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(book.targetLanguage.toUpperCase(), canvas.width / 2, 815);

  return canvas.toDataURL('image/jpeg', 0.9);
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.replace(/\r/g, '').trim())
    .filter((p) => p.length > 0);
}

async function exportAsEpub(book: TranslatedBook): Promise<void> {
  const zip = new JSZip();
  const isoLang = mapLangToIso(book.targetLangCode);
  const uid = `urn:uuid:${book.id}-${Date.now()}`;
  const title = book.title || 'Livro Traduzido';
  const author = book.author || 'Autor Desconhecido';

  // 1. Mimetype MUST be first and stored uncompressed
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  // 2. META-INF/container.xml
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  // 3. Cover asset (original cover or generated visual cover preserving book identity)
  let coverInfo = await resolveCoverDataUrl(book.coverImage);
  if (!coverInfo) {
    const generated = renderGeneratedCoverCanvas(book);
    if (generated) {
      coverInfo = { dataUrl: generated, mime: 'image/jpeg', ext: 'jpg' };
    }
  }

  const manifestItems: string[] = [
    `<item id="css" href="styles.css" media-type="text/css"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
  ];
  const spineItems: string[] = [];
  const navEntries: string[] = [];
  const ncxPoints: string[] = [];

  if (coverInfo) {
    const coverPath = `images/cover.${coverInfo.ext}`;
    zip.file(`OEBPS/${coverPath}`, dataUrlToUint8Array(coverInfo.dataUrl));
    manifestItems.push(
      `<item id="cover-image" href="${coverPath}" media-type="${coverInfo.mime}" properties="cover-image"/>`,
      `<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>`
    );
    spineItems.push(`<itemref idref="cover" linear="yes"/>`);
    zip.file(
      'OEBPS/cover.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${isoLang}" lang="${isoLang}">
<head>
  <title>${escapeXml(title)}</title>
  <meta charset="utf-8"/>
  <style>
    html, body { margin: 0; padding: 0; height: 100%; background: #111; text-align: center; }
    .cover-wrap { display: flex; align-items: center; justify-content: center; height: 100%; }
    img { max-width: 100%; max-height: 100vh; width: auto; height: auto; object-fit: contain; }
  </style>
</head>
<body>
  <div class="cover-wrap">
    <img src="${coverPath}" alt="${escapeXml(title)}"/>
  </div>
</body>
</html>`
    );
  }

  // Title page
  manifestItems.push(`<item id="titlepage" href="titlepage.xhtml" media-type="application/xhtml+xml"/>`);
  spineItems.push(`<itemref idref="titlepage"/>`);
  zip.file(
    'OEBPS/titlepage.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${isoLang}" lang="${isoLang}">
<head>
  <title>${escapeXml(title)}</title>
  <meta charset="utf-8"/>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body class="title-page">
  <h1>${escapeXml(title)}</h1>
  <p class="author">${escapeXml(author)}</p>
  <p class="lang-note">${escapeXml(book.targetLanguage)}</p>
</body>
</html>`
  );

  // Clean book CSS
  zip.file(
    'OEBPS/styles.css',
    `body {
  font-family: Georgia, "Times New Roman", serif;
  line-height: 1.65;
  margin: 1.2em 1.4em;
  color: #1f2937;
}
h1, h2 {
  font-family: Georgia, serif;
  line-height: 1.25;
  margin-top: 1.2em;
  margin-bottom: 0.6em;
}
p {
  margin: 0 0 0.85em 0;
  text-align: justify;
  text-indent: 1.2em;
}
p.first {
  text-indent: 0;
}
.title-page {
  text-align: center;
  padding-top: 28%;
}
.title-page h1 {
  font-size: 2em;
  margin-bottom: 0.5em;
}
.title-page .author {
  text-align: center;
  text-indent: 0;
  font-size: 1.15em;
  color: #4b5563;
}
.title-page .lang-note {
  text-align: center;
  text-indent: 0;
  margin-top: 2.5em;
  font-size: 0.85em;
  color: #6b7280;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}`
  );

  // 4. Pages / Chapters
  const pages = book.content.length > 0 ? book.content : [''];
  let playOrder = 1;

  pages.forEach((rawPage, idx) => {
    const pageNum = idx + 1;
    const fileId = `page_${pageNum}`;
    const fileName = `page_${pageNum}.xhtml`;
    const paragraphs = splitParagraphs(rawPage || '');

    const htmlBody =
      paragraphs.length > 0
        ? paragraphs
            .map((p, pIdx) => {
              const lines = p.split('\n').map(escapeXml).join('<br/>');
              return `<p class="${pIdx === 0 ? 'first' : ''}">${lines}</p>`;
            })
            .join('\n  ')
        : '<p class="first">&nbsp;</p>';

    zip.file(
      `OEBPS/${fileName}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${isoLang}" lang="${isoLang}">
<head>
  <title>${escapeXml(title)} - ${pageNum}</title>
  <meta charset="utf-8"/>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  ${htmlBody}
</body>
</html>`
    );

    manifestItems.push(`<item id="${fileId}" href="${fileName}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="${fileId}"/>`);

    // Add TOC entries sensibly (first page + every 10 pages for long books)
    if (pageNum === 1 || pages.length <= 25 || pageNum % 10 === 0) {
      const label = pageNum === 1 ? 'Início' : `Seção ${pageNum}`;
      navEntries.push(`<li><a href="${fileName}">${escapeXml(label)}</a></li>`);
      ncxPoints.push(
        `<navPoint id="navPoint-${playOrder}" playOrder="${playOrder}">
      <navLabel><text>${escapeXml(label)}</text></navLabel>
      <content src="${fileName}"/>
    </navPoint>`
      );
      playOrder += 1;
    }
  });

  // 5. Navigation XHTML (EPUB 3)
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${isoLang}" lang="${isoLang}">
<head>
  <title>Sumário</title>
  <meta charset="utf-8"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Sumário</h1>
    <ol>
      ${navEntries.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`
  );

  // 6. NCX TOC (EPUB 2 compatibility)
  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(uid)}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="${pages.length}"/>
    <meta name="dtb:maxPageNumber" content="${pages.length}"/>
  </head>
  <docTitle><text>${escapeXml(title)}</text></docTitle>
  <navMap>
    ${ncxPoints.join('\n    ')}
  </navMap>
</ncx>`
  );

  // 7. Package OPF
  const coverMeta = coverInfo ? `<meta name="cover" content="cover-image"/>` : '';
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${escapeXml(uid)}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:language>${isoLang}</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
    ${coverMeta}
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`
  );

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
  });
  triggerDownload(blob, `${sanitizeFileName(title)}.epub`);
}

async function exportAsPdf(book: TranslatedBook): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 20;
  const marginTop = 22;
  const marginBottom = 20;
  const contentW = pageW - marginX * 2;
  const title = book.title || 'Livro Traduzido';
  const author = book.author || 'Autor Desconhecido';

  // Cover page
  let coverInfo = await resolveCoverDataUrl(book.coverImage);
  if (!coverInfo) {
    const generated = renderGeneratedCoverCanvas(book);
    if (generated) {
      coverInfo = { dataUrl: generated, mime: 'image/jpeg', ext: 'jpg' };
    }
  }

  if (coverInfo) {
    const imgFormat = coverInfo.mime.includes('png') ? 'PNG' : coverInfo.mime.includes('webp') ? 'WEBP' : 'JPEG';
    try {
      doc.addImage(coverInfo.dataUrl, imgFormat, 0, 0, pageW, pageH, undefined, 'FAST');
    } catch {
      const base = parseColorFromCoverClass(book.coverColor);
      doc.setFillColor(base.r, base.g, base.b);
      doc.rect(0, 0, pageW, pageH, 'F');
    }
  } else {
    const base = parseColorFromCoverClass(book.coverColor);
    doc.setFillColor(base.r, base.g, base.b);
    doc.rect(0, 0, pageW, pageH, 'F');
  }

  // Title page
  doc.addPage();
  doc.setTextColor(30, 41, 59);
  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  const titleLines = doc.splitTextToSize(title, contentW - 10);
  doc.text(titleLines, pageW / 2, pageH * 0.4, { align: 'center' });

  doc.setFont('times', 'italic');
  doc.setFontSize(13);
  doc.setTextColor(71, 85, 105);
  doc.text(author, pageW / 2, pageH * 0.4 + titleLines.length * 10 + 8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(book.targetLanguage.toUpperCase(), pageW / 2, pageH * 0.85, { align: 'center' });

  // Content pages
  doc.setFont('times', 'normal');
  doc.setFontSize(11.5);
  doc.setTextColor(30, 41, 59);
  const lineH = 6.1;
  const maxY = pageH - marginBottom;

  let pdfPageNum = 0;
  const startNewTextPage = () => {
    doc.addPage();
    pdfPageNum += 1;
    // Running header
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    const shortTitle = title.length > 65 ? `${title.slice(0, 62)}...` : title;
    doc.text(shortTitle, marginX, 12);
    doc.text(String(pdfPageNum), pageW - marginX, pageH - 10, { align: 'right' });

    doc.setFont('times', 'normal');
    doc.setFontSize(11.5);
    doc.setTextColor(30, 41, 59);
    return marginTop;
  };

  let cursorY = startNewTextPage();

  for (let i = 0; i < book.content.length; i++) {
    const rawPage = book.content[i] || '';
    const paragraphs = splitParagraphs(rawPage);
    if (paragraphs.length === 0) continue;

    for (const para of paragraphs) {
      const wrapped = doc.splitTextToSize(para.replace(/\n/g, ' '), contentW) as string[];
      for (const line of wrapped) {
        if (cursorY + lineH > maxY) {
          cursorY = startNewTextPage();
        }
        doc.text(line, marginX, cursorY);
        cursorY += lineH;
      }
      cursorY += 3.2; // Paragraph gap
    }

    // Add gentle spacing between original pages (or page break when page is nearly full)
    if (cursorY > maxY - 28 && i < book.content.length - 1) {
      cursorY = startNewTextPage();
    } else {
      cursorY += 2.5;
    }
  }

  doc.save(`${sanitizeFileName(title)}.pdf`);
}

function exportAsTxt(book: TranslatedBook): void {
  const header = `${book.title}\n${book.author || ''}\n\n`;
  const body = book.content
    .map((page) => page.trim())
    .filter(Boolean)
    .join('\n\n');
  const blob = new Blob([header + body], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${sanitizeFileName(book.title)}.txt`);
}

export function getExportOptionsForBook(book: TranslatedBook): ExportFormat[] {
  if (book.format === 'EPUB') return ['EPUB', 'PDF'];
  if (book.format === 'TXT') return ['TXT', 'PDF'];
  return ['PDF'];
}

export async function exportTranslatedBook(book: TranslatedBook, format: ExportFormat): Promise<void> {
  if (format === 'EPUB') {
    await exportAsEpub(book);
  } else if (format === 'PDF') {
    await exportAsPdf(book);
  } else {
    exportAsTxt(book);
  }
}
