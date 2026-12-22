import { Book, BookFormat } from '../types';

const loadLibrary = (src: string): Promise<void> => {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load script ${src}`));
    document.head.appendChild(script);
  });
};

const BLANK_PAGE_REGEX = /^\[\s*p[áa]gina\s+\d+\s+em\s+branco\s+ou\s+contendo\s+apenas\s+imagem\s*\]$/i;

export function isBlankPlaceholderPage(text: string): boolean {
  const trimmed = (text || '').trim();
  return trimmed.length === 0 || BLANK_PAGE_REGEX.test(trimmed);
}

export function stripBlankPagesFromBook<T extends Book>(book: T): T {
  if (!Array.isArray(book.content) || book.content.length === 0) return book;
  const keptIndices: number[] = [];
  const filteredPages: string[] = [];
  for (let i = 0; i < book.content.length; i++) {
    const page = book.content[i] ?? '';
    if (!isBlankPlaceholderPage(page)) {
      keptIndices.push(i + 1); // 1-based original page number
      filteredPages.push(page);
    }
  }
  if (filteredPages.length === book.content.length || filteredPages.length === 0) {
    return book;
  }

  const oldToNewPage = new Map<number, number>();
  keptIndices.forEach((oldPage, idx) => oldToNewPage.set(oldPage, idx + 1));

  // Map current page to nearest kept page
  let nextCurrentPage = oldToNewPage.get(book.currentPage);
  if (!nextCurrentPage) {
    const nextIdx = keptIndices.findIndex((p) => p >= book.currentPage);
    nextCurrentPage = nextIdx >= 0 ? nextIdx + 1 : filteredPages.length;
  }
  const newTotalPages = filteredPages.length;
  const newProgress = Math.min(100, Math.round((nextCurrentPage / Math.max(1, newTotalPages)) * 100));
  const newBookmarks = Array.isArray(book.bookmarks)
    ? book.bookmarks
        .map((p) => oldToNewPage.get(p))
        .filter((p): p is number => typeof p === 'number')
    : [];

  return {
    ...book,
    content: filteredPages,
    totalPages: newTotalPages,
    currentPage: nextCurrentPage,
    progress: book.progress === 0 ? 0 : newProgress,
    bookmarks: newBookmarks,
  };
}

export function splitTextIntoPages(text: string, charsPerPage: number = 1000): string[] {
  const pages: string[] = [];
  let currentPos = 0;

  while (currentPos < text.length) {
    let endPos = currentPos + charsPerPage;
    if (endPos >= text.length) {
      pages.push(text.substring(currentPos).trim());
      break;
    }

    let bestSplit = -1;
    const searchRange = 150;

    for (let i = 0; i < searchRange; i++) {
      const idx = endPos - i;
      const char = text[idx];
      if (char === '\n' || char === '.' || char === '!' || char === '?') {
        bestSplit = idx + 1;
        break;
      }
    }

    if (bestSplit === -1) {
      for (let i = 0; i < searchRange; i++) {
        const idx = endPos + i;
        const char = text[idx];
        if (char === '\n' || char === '.' || char === '!' || char === '?') {
          bestSplit = idx + 1;
          break;
        }
      }
    }

    const actualSplit = bestSplit !== -1 ? bestSplit : endPos;
    const pageText = text.substring(currentPos, actualSplit).trim();
    if (pageText) {
      pages.push(pageText);
    }
    currentPos = actualSplit;
  }

  return pages.length > 0 ? pages : ['Documento sem conteúdo legível.'];
}

export const getAestheticCover = (title: string) => {
  const gradients = [
    'from-blue-600 to-cyan-950',
    'from-purple-600 to-indigo-950',
    'from-emerald-600 to-teal-950',
    'from-amber-600 to-orange-950',
    'from-rose-600 to-red-950',
    'from-fuchsia-600 to-purple-950',
  ];

  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = title.charCodeAt(i) + ((hash << 5) - hash);
  }
  const color = gradients[Math.abs(hash) % gradients.length];

  const lower = title.toLowerCase();
  let emoji = '📖';
  if (lower.includes('mar') || lower.includes('submarina') || lower.includes('oceano')) emoji = '🐙';
  else if (lower.includes('ia') || lower.includes('inteligência') || lower.includes('robô') || lower.includes('generativa')) emoji = '🤖';
  else if (lower.includes('fantasia') || lower.includes('magia') || lower.includes('senhor') || lower.includes('bruxo')) emoji = '🧙';
  else if (lower.includes('espaço') || lower.includes('estrelas') || lower.includes('galáxia') || lower.includes('física')) emoji = '🚀';
  else if (lower.includes('história') || lower.includes('império') || lower.includes('rei') || lower.includes('roma')) emoji = '🏛️';
  else if (lower.includes('poesia') || lower.includes('amor') || lower.includes('romance') || lower.includes('coração')) emoji = '💖';
  else if (lower.includes('manual') || lower.includes('guia') || lower.includes('código') || lower.includes('programação')) emoji = '💻';
  else if (lower.includes('negócio') || lower.includes('dinheiro') || lower.includes('finança') || lower.includes('investir')) emoji = '📈';

  return { color, emoji };
};

export async function parseBookFile(
  file: File,
  onStatus?: (message: string) => void
): Promise<Book> {
  onStatus?.(`Analisando metadados de "${file.name}"...`);

  const dotIdx = file.name.lastIndexOf('.');
  const extension = dotIdx >= 0 ? file.name.substring(dotIdx).toLowerCase() : '';
  const cleanTitle = dotIdx >= 0 ? file.name.substring(0, dotIdx) : file.name;
  const sizeInMB = (file.size / (1024 * 1024)).toFixed(1);
  const sizeStr = `${sizeInMB} MB`;

  let pages: string[] = [];
  let format: BookFormat = 'TXT';
  let coverImage: string | undefined = undefined;
  let extractedTitle = cleanTitle;
  let extractedAuthor = 'Autor Importado';

  if (extension === '.txt' || extension === '.md') {
    format = 'TXT';
    onStatus?.('Analisando texto plano e diagramando páginas...');
    const text = await file.text();
    pages = splitTextIntoPages(text, 1000);
  } else if (extension === '.docx') {
    format = 'DOCX';
    onStatus?.('Decodificando arquivo Word (.docx)...');
    await loadLibrary('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js');
    const mammoth = (window as any).mammoth;
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    pages = splitTextIntoPages(result.value, 1000);
  } else if (extension === '.pdf') {
    format = 'PDF';
    onStatus?.('Carregando motor de PDF.js...');
    await loadLibrary('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js');
    const pdfjsLib = (window as any)['pdfjs-dist/build/pdf'];
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

    onStatus?.('Extraindo texto estruturado do PDF...');
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;

    for (let i = 1; i <= pdf.numPages; i++) {
      onStatus?.(`Lendo página ${i} de ${pdf.numPages}...`);
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map((item: any) => item.str).join(' ');
      const cleanedPage = pageText.trim();
      if (cleanedPage) {
        pages.push(cleanedPage);
      }
    }

    try {
      onStatus?.('Buscando metadados nativos do PDF...');
      const metadata = await pdf.getMetadata();
      if (metadata && metadata.info) {
        if (metadata.info.Title && metadata.info.Title.trim()) {
          extractedTitle = metadata.info.Title.trim();
        }
        if (metadata.info.Author && metadata.info.Author.trim()) {
          extractedAuthor = metadata.info.Author.trim();
        }
      }
    } catch (metaErr) {
      console.error('Erro ao ler metadados do PDF:', metaErr);
    }

    try {
      onStatus?.('Gerando imagem de capa a partir do PDF...');
      const firstPage = await pdf.getPage(1);
      const viewport = firstPage.getViewport({ scale: 0.6 });
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      canvas.height = viewport.height;
      canvas.width = viewport.width;
      if (context) {
        await firstPage.render({ canvasContext: context, viewport }).promise;
        coverImage = canvas.toDataURL('image/jpeg', 0.85);
      }
    } catch (coverErr) {
      console.error('Erro ao gerar imagem de capa do PDF:', coverErr);
    }
  } else if (extension === '.epub') {
    format = 'EPUB';
    onStatus?.('Carregando descompactador JSZip...');
    await loadLibrary('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
    const JSZip = (window as any).JSZip;

    onStatus?.('Descompactando espinha XHTML do EPUB...');
    const zip = await JSZip.loadAsync(file);
    let fullText = '';
    const fileNames = Object.keys(zip.files).sort();

    for (const name of fileNames) {
      if (name.endsWith('.html') || name.endsWith('.xhtml') || name.endsWith('.xml')) {
        const fileContent = await zip.files[name].async('text');
        const parser = new DOMParser();
        const doc = parser.parseFromString(fileContent, 'text/html');
        const pageText = doc.body?.innerText || doc.body?.textContent || '';
        if (pageText.trim()) {
          fullText += pageText + '\n\n';
        }
      }
    }
    pages = splitTextIntoPages(fullText, 1000);

    try {
      onStatus?.('Buscando metadados nativos do EPUB...');
      const opfFileName = fileNames.find((name) => name.endsWith('.opf'));
      if (opfFileName) {
        const opfContent = await zip.files[opfFileName].async('text');
        const parser = new DOMParser();
        const opfDoc = parser.parseFromString(opfContent, 'text/xml');

        const titleEl = opfDoc.querySelector('title, dc\\:title');
        const creatorEl = opfDoc.querySelector('creator, dc\\:creator');

        if (titleEl && titleEl.textContent && titleEl.textContent.trim()) {
          extractedTitle = titleEl.textContent.trim();
        }
        if (creatorEl && creatorEl.textContent && creatorEl.textContent.trim()) {
          extractedAuthor = creatorEl.textContent.trim();
        }
      }
    } catch (epubMetaErr) {
      console.error('Erro ao extrair metadados do EPUB:', epubMetaErr);
    }

    try {
      const imgFiles = fileNames.filter((name) =>
        name.toLowerCase().endsWith('.jpg') ||
        name.toLowerCase().endsWith('.jpeg') ||
        name.toLowerCase().endsWith('.png') ||
        name.toLowerCase().endsWith('.webp')
      );

      let coverFile = imgFiles.find((name) => name.toLowerCase().includes('cover'));
      if (!coverFile && imgFiles.length > 0) {
        coverFile = imgFiles[0];
      }

      if (coverFile) {
        onStatus?.('Extraindo imagem de capa do EPUB...');
        const base64Data = await zip.files[coverFile].async('base64');
        const mimeType = coverFile.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
        coverImage = `data:${mimeType};base64,${base64Data}`;
      }
    } catch (coverErr) {
      console.error('Erro ao extrair imagem de capa do EPUB:', coverErr);
    }
  } else if (extension === '.mobi' || extension === '.azw3') {
    format = extension === '.mobi' ? 'MOBI' : 'AZW3';
    onStatus?.('Decodificando eBook nativo Kindle...');
    const arrayBuffer = await file.arrayBuffer();
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const rawText = decoder.decode(arrayBuffer);
    const cleanedText = rawText
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    pages = splitTextIntoPages(cleanedText.substring(0, 100000), 1000);
  } else {
    throw new Error('Formato de arquivo não suportado.');
  }

  if (pages.length === 0 || (pages.length === 1 && !pages[0].trim())) {
    pages = ['Este livro não contém texto extraível em formato legível.'];
  }

  const cover = getAestheticCover(extractedTitle);
  const now = new Date().toISOString();

  return {
    id: Math.random().toString(36).slice(2, 11),
    title: extractedTitle,
    author: extractedAuthor,
    format,
    totalPages: pages.length,
    currentPage: 1,
    progress: 0,
    coverColor: cover.color,
    coverEmoji: cover.emoji,
    coverImage,
    importDate: now.split('T')[0],
    lastReadDate: now,
    fileSize: sizeStr,
    isFavorite: false,
    collection: 'Geral',
    status: 'Não Iniciado',
    content: pages,
    notes: [],
    bookmarks: [],
  };
}
