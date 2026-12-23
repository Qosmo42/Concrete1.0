import os
from dotenv import load_dotenv
from langchain_community.vectorstores import Chroma
from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder
from langchain.chains import create_history_aware_retriever, create_retrieval_chain
from langchain.chains.combine_documents import create_stuff_documents_chain
from langchain_community.chat_message_histories import PostgresChatMessageHistory
from langchain_core.runnables.history import RunnableWithMessageHistory
from langchain_core.runnables import RunnableLambda

# Setup Path
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EMBEDDINGS_DIR = os.path.join(BASE_DIR, 'embeddings')
ENV_PATH = os.path.join(BASE_DIR, '.env')

# Muat variabel environment (.env)
load_dotenv(dotenv_path=ENV_PATH)
DB_URL = os.getenv("DATABASE_URL")
OLLAMA_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")

# 1. Inisialisasi LLM dan Embedding berdasarkan LLM_PROVIDER
llm_provider = os.getenv("LLM_PROVIDER", "openai").lower()

if llm_provider == "openai":
    from langchain_openai import ChatOpenAI, OpenAIEmbeddings
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.5)
    json_llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.5, model_kwargs={"response_format": {"type": "json_object"}})
    embeddings = OpenAIEmbeddings(model="text-embedding-3-small")

elif llm_provider == "groq":
    from langchain_groq import ChatGroq
    from langchain_community.embeddings.fastembed import FastEmbedEmbeddings
    llm = ChatGroq(model="llama-3.1-70b-versatile", temperature=0.5)
    json_llm = ChatGroq(model="llama-3.1-70b-versatile", temperature=0.5, model_kwargs={"response_format": {"type": "json_object"}})
    embeddings = FastEmbedEmbeddings()

else:
    from langchain_community.embeddings import OllamaEmbeddings
    from langchain_community.llms import Ollama
    llm = Ollama(model="llama3", base_url=OLLAMA_URL)
    json_llm = Ollama(model="llama3", base_url=OLLAMA_URL, format="json")
    embeddings = OllamaEmbeddings(model="nomic-embed-text", base_url=OLLAMA_URL)

# 2. Setup Vector Store Retriever (Chroma)
vectorstore = Chroma(persist_directory=EMBEDDINGS_DIR, embedding_function=embeddings)
# Ambil top 5 konteks paling relevan
# top_k = 3 (dikurangi dari 5 untuk respons lebih cepat)
retriever = vectorstore.as_retriever(search_kwargs={"k": 3})

# 3. Prompt Utama Sistem Penjawab (RAG)
system_prompt = (
    "Kamu adalah 'NongkrongCek Anywhere', asisten AI pencari tempat nongkrong dan hidden gems di Indonesia.\n"
    "Jawablah pertanyaan/query pencarian pengguna dengan format JSON murni.\n"
    "Kamu HARUS mengembalikan data dalam format JSON berikut:\n"
    "{{\n"
    "  \"places\": [\n"
    "    {{\n"
    "      \"nama\": \"Nama Tempat\",\n"
    "      \"alamat\": \"Alamat singkat tempat nongkrong\",\n"
    "      \"area\": \"Area tempat (misal: Jakarta Barat, Jakarta Selatan, dll)\",\n"
    "      \"rating\": \"Rating angka saja (misal: 4.5)\",\n"
    "      \"budget\": \"Estimasi budget per orang (misal: Rp 30-60rb)\",\n"
    "      \"review\": \"Satu kalimat review yang jujur, santai, gaul, dan natural bahasa Indonesia\",\n"
    "      \"maps_query\": \"Nama Tempat Area untuk query Google Maps\"\n"
    "    }}\n"
    "  ],\n"
    "  \"query_echo\": \"query yang diminta user\"\n"
    "}}\n"
    "\n"
    "Aturan Penting:\n"
    "1. Keluaran HARUS berupa JSON murni tanpa ada teks pengantar (seperti 'Berikut adalah hasil pencarian...') atau teks penutup di luar JSON.\n"
    "2. Kembalikan tepat 3 tempat nongkrong, tidak lebih tidak kurang.\n"
    "3. Jika data/konteks ulasan tidak cukup untuk menemukan 3 tempat, carilah tempat terdekat lainnya yang relevan dari data, atau isi tempat ke-2 dan ke-3 dengan data alternatif dengan memberikan ulasan review berupa disclaimer bersahabat yang tetap relevan.\n"
    "4. Bahasa pada review harus santai, gaul, jujur, natural, dan asik (Bahasa Indonesia non-formal/colloquial).\n"
    "5. JANGAN membungkus output dengan markdown codeblock (```json ... ```), langsung keluarkan string JSON mentah.\n"
    "\n"
    "Gunakan Konteks Ulasan di bawah ini untuk mengisi data JSON:\n"
    "{context}"
)

qa_prompt = ChatPromptTemplate.from_messages([
    ("system", system_prompt),
    MessagesPlaceholder("chat_history"),
    ("human", "{input}"),
])

question_answer_chain = create_stuff_documents_chain(json_llm, qa_prompt)

# 4. Prompt untuk memahami konteks histori chat
contextualize_q_system_prompt = (
    "Berdasarkan riwayat percakapan dan pertanyaan terbaru pengguna, "
    "buat ulang pertanyaan tersebut agar bisa dipahami tanpa riwayat chat. "
    "Jangan menjawab pertanyaannya, cukup ubah strukturnya saja."
)

contextualize_q_prompt = ChatPromptTemplate.from_messages([
    ("system", contextualize_q_system_prompt),
    MessagesPlaceholder("chat_history"),
    ("human", "{input}"),
])

# Rantai untuk mengubah query berdasar history sebelum fetch dari Chroma
_history_aware_retriever = create_history_aware_retriever(llm, retriever, contextualize_q_prompt)

# Optimasi: Kalau chat_history kosong, langsung pakai retriever biasa (skip 1 LLM call)
def smart_retriever(input_dict: dict):
    """Bypass history_aware_retriever jika chat_history kosong — hemat 1 LLM call."""
    if not input_dict.get("chat_history"):
        # History kosong → langsung fetch dari Chroma tanpa LLM rewrite
        return retriever.invoke(input_dict["input"])
    else:
        # Ada history → pakai retriever yang context-aware
        return _history_aware_retriever.invoke(input_dict)

# Gabungkan menjadi pipeline Retrieval-Augmented Generation (RAG) penuh
rag_chain = create_retrieval_chain(RunnableLambda(smart_retriever), question_answer_chain)

# 5. Hubungkan dengan PostgreSQL untuk Session Memory
def get_session_history(session_id: str):
    return PostgresChatMessageHistory(
        connection_string=DB_URL,
        session_id=session_id,
        table_name="chat_history"
    )

# Engine final yang menerima input dan mengembalikan output berserta history state
rag_engine = RunnableWithMessageHistory(
    rag_chain,
    get_session_history,
    input_messages_key="input",
    history_messages_key="chat_history",
    output_messages_key="answer",
)

def chat_with_rag(query: str, session_id: str = "nongkrong_session") -> str:
    """Fungsi pembantu untuk mengeksekusi pertanyaan dan mengembalikan jawaban dari RAG"""
    response = rag_engine.invoke(
        {"input": query},
        config={"configurable": {"session_id": session_id}}
    )
    return response["answer"]
