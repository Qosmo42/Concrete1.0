
from dotenv import load_dotenv
from pinecone import Pinecone
import os
from google import genai
from google.genai import types
import pymupdf

load_dotenv()


pinecone_client = Pinecone(
    api_key=os.getenv("PINECONE_API")
)

vector_index = pinecone_client.Index("broadway-students-v2")


gemini_client = genai.Client(
    api_key=os.getenv("GEMINI_API")
)


def extract_text_from_pdf(pdf_path):
    doc = pymupdf.open(pdf_path)

    text = ""

    for page in doc:
        text += page.get_text() + "\n"

    doc.close()
    return text


def embed_text(text):

    response = gemini_client.models.embed_content(
        model="gemini-embedding-001",
        contents=text,
        config=types.EmbedContentConfig(
            task_type="RETRIEVAL_DOCUMENT",
            output_dimensionality=768
        )
    )

    vector = response.embeddings[0].values

    return vector


def upsert_vector_to_pinecone(document_texts):
    upsert_data = []
    for doc_idx, doc_text in enumerate(document_texts):
        vector = embed_text(doc_text)
        upsert_data.append({
            "id": f"doc_{doc_idx}",
            "values": vector,
            "metadata": {
                "text": doc_text
            }
        })
    vector_index.upsert(vectors=upsert_data)


if __name__ == "__main__":
    pdf_path = "documents"
    document_files = os.listdir(pdf_path)
    document_texts = []

    for file_name in document_files:
        if file_name.lower().endswith(".pdf"):
            full_pdf_path = os.path.join(pdf_path, file_name)
            text = extract_text_from_pdf(full_pdf_path)
            document_texts.append(text)

    upsert_vector_to_pinecone(document_texts)

    print("yayyyy successful!")
