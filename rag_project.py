
from dotenv import load_dotenv
import os
from groq import Groq
from create_vectors import embed_text, vector_index

load_dotenv()

groq_client = Groq(api_key=os.getenv("GROQ_API"))

system_prompt = {
    "role": "system",
    "content": """You are a helpful AI assistant."""
}

user_query = input("YOU : ")

query_vector = embed_text(user_query)

similar_student_docs = vector_index.query(
    vector=query_vector,
    top_k=1,
    include_metadata=True
)

similar_student_text = ""

for match in similar_student_docs.matches:
    similar_student_text += match.metadata["text"] + "\n"

user_prompt = {
    "role": "user",
    "content": f"""User Query: {user_query}

Relevant Student Document from where you can answer if the context is related to the user query:
{similar_student_text}"""
}

groq_response = groq_client.chat.completions.create(
    model="openai/gpt-oss-20b",
    messages=[system_prompt, user_prompt]
)

result = groq_response.choices[0].message.content

print(f"Agent: {result}")
