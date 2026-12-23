"""Bounded extraction with source provenance. Original bytes are not retained."""
from dataclasses import dataclass
from pathlib import Path
import csv, io, re, zipfile
from .structure import heading, section_spans

MAX_FILE_BYTES = 20 * 1024 * 1024
MAX_TEXT = 2_000_000
MAX_PAGES = 500
MAX_CHUNKS = 1800
EXTENSIONS = {".pdf", ".docx", ".txt", ".md", ".csv", ".xlsx"}

class IngestError(ValueError):
    pass

@dataclass(frozen=True)
class Section:
    location: str
    text: str

def clean(text):
    return re.sub(r"[ \t]+", " ", text.replace("\x00", "").replace("\r", "")).strip()

def safe_zip(data):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        entries=z.infolist()
        if len(entries)>3000 or sum(x.file_size for x in entries)>80*1024*1024:
            raise IngestError("Office document expands beyond the safe extraction limit.")
        if any(x.flag_bits & 1 for x in entries):
            raise IngestError("Encrypted Office documents are not supported.")

def tabular_sections(rows, label):
    iterator=iter(rows)
    headers=next(iterator, None)
    if not headers: return
    if len(headers)>150: raise IngestError("A table may contain at most 150 columns.")
    headers=[clean(str(h or f"Column {i+1}")) for i,h in enumerate(headers)]
    for i,row in enumerate(iterator,2):
        if i>20_001: raise IngestError("A table may contain at most 20,000 rows.")
        if len(row)>150: raise IngestError("A table may contain at most 150 columns.")
        fields=[f"{headers[j] if j<len(headers) else 'Column '+str(j+1)}: {clean(str(v))}" for j,v in enumerate(row) if v is not None and str(v).strip()]
        if fields: yield Section(f"{label}Row {i}", " | ".join(fields))

def parse_document(name: str, data: bytes) -> list[Section]:
    ext=Path(name).suffix.lower()
    if ext not in EXTENSIONS: raise IngestError("Supported formats: PDF, DOCX, TXT, MD, CSV and XLSX.")
    if not data or len(data)>MAX_FILE_BYTES: raise IngestError("File is empty or exceeds 20 MB.")
    sections=[]; length=0
    def add(s):
        nonlocal length
        t=clean(s.text)
        if t:
            length+=len(t)
            if length>MAX_TEXT or len(sections)>=20_000:
                raise IngestError("Document exceeds the extracted text limit; split it into smaller files.")
            sections.append(Section(s.location,t))
    try:
        if ext==".pdf":
            import fitz
            with fitz.open(stream=data,filetype="pdf") as doc:
                if doc.needs_pass: raise IngestError("Password-protected PDF is not supported.")
                if len(doc)>MAX_PAGES: raise IngestError("PDF exceeds 500 pages.")
                current=None
                for i,page in enumerate(doc):
                    spans,current=section_spans(page.get_text(sort=True),current)
                    for label,text in spans:
                        location=f"Page {i+1}"+(f" · {label}" if label else "")
                        add(Section(location,text))
        elif ext==".docx":
            from docx import Document
            safe_zip(data); doc=Document(io.BytesIO(data))
            current=None
            for i,p in enumerate(doc.paragraphs,1):
                style=p.style.name if p.style else ""
                detected=p.text.strip() if style.startswith("Heading") and p.text.strip() else heading(p.text)
                if detected: current=detected
                location=f"Paragraph {i}"+(f" · {current}" if current else "")
                add(Section(location,p.text))
            for i,t in enumerate(doc.tables,1):
                for j,row in enumerate(t.rows,1): add(Section(f"Table {i}, Row {j}"," | ".join(c.text for c in row.cells)))
        elif ext==".xlsx":
            from openpyxl import load_workbook
            safe_zip(data); book=load_workbook(io.BytesIO(data),read_only=True,data_only=True,keep_links=False)
            try:
                if len(book.worksheets)>30: raise IngestError("Workbook exceeds 30 sheets.")
                for sheet in book.worksheets:
                    if (sheet.max_column or 0)>150 or (sheet.max_row or 0)>20_001: raise IngestError("Worksheet exceeds 150 columns or 20,000 data rows.")
                    for s in tabular_sections(sheet.iter_rows(values_only=True),f"Sheet {sheet.title}, "): add(s)
            finally: book.close()
        else:
            text=data.decode("utf-8-sig")
            if "\x00" in text: raise IngestError("Text files must be UTF-8 text.")
            if ext==".csv":
                for s in tabular_sections(csv.reader(io.StringIO(text)),""): add(s)
            else:
                spans,_=section_spans(text)
                if any(label for label,_ in spans):
                    for i,(label,body) in enumerate(spans,1):
                        add(Section(f"Section {i}"+(f" · {label}" if label else ""),body))
                else:
                    for i,p in enumerate(re.split(r"\n\s*\n",text),1): add(Section(f"Paragraph {i}",p))
    except IngestError: raise
    except Exception as exc: raise IngestError("Could not read this document. Check its format and encoding.") from exc
    if not sections: raise IngestError("No searchable text found. Scanned PDFs require OCR before upload.")
    return sections

def chunk_sections(sections: list[Section], size=1200, overlap=160) -> list[Section]:
    chunks=[]
    for section in sections:
        text=section.text; start=0
        while start<len(text):
            end=min(start+size,len(text))
            if end<len(text):
                boundary=max(text.rfind("\n",start+size//2,end),text.rfind(" ",start+size//2,end))
                if boundary>start: end=boundary
            chunks.append(Section(section.location,text[start:end].strip()))
            if len(chunks)>MAX_CHUNKS: raise IngestError("Document exceeds the chunk limit. Split it into smaller documents.")
            if end==len(text): break
            start=max(start+1,end-overlap)
    return chunks
