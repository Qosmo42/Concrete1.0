import os
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import Chroma
from dotenv import load_dotenv

# Setup path secara dinamis
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, 'data')
EMBEDDINGS_DIR = os.path.join(BASE_DIR, 'embeddings')
ENV_PATH = os.path.join(BASE_DIR, '.env')

# Load environment variable
load_dotenv(dotenv_path=ENV_PATH)

def get_embeddings():
    llm_provider = os.getenv("LLM_PROVIDER", "openai").lower()
    if llm_provider == "openai":
        from langchain_openai import OpenAIEmbeddings
        return OpenAIEmbeddings(model="text-embedding-3-small")
    elif llm_provider == "groq":
        from langchain_community.embeddings.fastembed import FastEmbedEmbeddings
        return FastEmbedEmbeddings()
    else:
        from langchain_community.embeddings import OllamaEmbeddings
        OLLAMA_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
        return OllamaEmbeddings(model="nomic-embed-text", base_url=OLLAMA_URL)

def main():
    print(f"Membaca file ulasan dari direktori {DATA_DIR} ...")
    
    documents = []
    if not os.path.exists(DATA_DIR):
        print("Folder data tidak ditemukan! Jalankan sample_data.py terlebih dahulu.")
        return

    # Load semua file .txt
    for filename in os.listdir(DATA_DIR):
        if filename.endswith(".txt"):
            filepath = os.path.join(DATA_DIR, filename)
            with open(filepath, 'r', encoding='utf-8') as f:
                content = f.read()
                # Metadata source penting agar RAG tahu sumbernya
                documents.append(Document(page_content=content, metadata={"source": filename}))
                
    print(f"Berhasil memuat {len(documents)} dokumen ulasan.")

    # Chunking: Pecah dokumen menjadi chunk yang lebih kecil (400 chars)
    print("Melakukan chunking dokumen...")
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=400, chunk_overlap=50)
    docs = text_splitter.split_documents(documents)
    
    print(f"Berhasil memecah teks menjadi {len(docs)} chunk.")

    print("Menghasilkan vector embedding dan menyimpan ke ChromaDB...")
    embeddings = get_embeddings()
    
    os.makedirs(EMBEDDINGS_DIR, exist_ok=True)
    
    # ─── SISTEM ANTI-DUPLIKAT (DETERMINISTIC IDs) ───
    # Buat ID unik berdasarkan nama file dan urutan chunk, contoh: "kopi-kenangan.txt_0"
    # Dengan IDs yang konstan, Chroma akan me-replace data lama, BUKAN menambah duplikat baru
    doc_ids = []
    source_counters = {}
    
    for d in docs:
        src = d.metadata.get("source", "unknown")
        if src not in source_counters:
            source_counters[src] = 0
        doc_ids.append(f"{src}_{source_counters[src]}")
        source_counters[src] += 1
    
    # Inisialisasi object vector database
    vectordb = Chroma(persist_directory=EMBEDDINGS_DIR, embedding_function=embeddings)
    
    # Upsert dokumen (tambah baru atau timpa yang ID-nya sama)
    vectordb.add_documents(documents=docs, ids=doc_ids)
    
    print(f"Pipeline selesai! {len(docs)} vektor berhasil di-upsert ke {EMBEDDINGS_DIR}.")

if __name__ == "__main__":
    main()
