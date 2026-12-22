
from dotenv import load_dotenv
import os
import json
from groq import Groq
from create_vectors import embed_text, vector_index

load_dotenv()

groq_client = Groq(api_key=os.getenv("GROQ_API"))


def search_student_docs(query):

    query_vector = embed_text(query)

    similar_docs = vector_index.query(
        vector=query_vector,
        top_k=2,
        include_metadata=True
    )

    similar_document_text = ""

    for match in similar_docs.matches:
        similar_document_text += match.metadata["text"] + "\n"

    return similar_document_text


def get_search_tool_properties():

    tool_context_for_llm = {
        "type": "function",
        "function": {
            "name": "search_student_docs",
            "description": "Search student documents to find relevant information when the user asks about students, their academic details, records, grades, GPA, or performance.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The user's question to search in student documents."
                    }
                },
                "required": ["query"]
            }
        }
    }

    return tool_context_for_llm


def run_agent_with_tool(user_query):

    system_prompt = {
        "role": "system",
        "content": """
        You are a helpful AI assistant.

        If the user asks about student information or academic details,
        use the search_student_docs tool to retrieve relevant information.

        For greetings and general knowledge questions, answer directly
        without calling any tools.

        Answer student-related questions based on the retrieved documents.
        If the required information is not available in the documents,
        clearly say that you could not find it.

        Do not invent student information.
        """
    }

    user_prompt = {
        "role": "user",
        "content": user_query
    }

    tools = [get_search_tool_properties()]

    function_to_call = {
        "search_student_docs": search_student_docs
    }

    messages = [system_prompt, user_prompt]

    llm_response = groq_client.chat.completions.create(
        model="openai/gpt-oss-20b",
        messages=messages,
        tools=tools,
        tool_choice="auto"
    )

    llm_answer = llm_response.choices[0].message

    tool_call_decisions = llm_answer.tool_calls

    if tool_call_decisions:

        messages.append(
            llm_answer.model_dump(exclude_none=True)
        )

        for tool_call in tool_call_decisions:

            tool_call_id = tool_call.id

            function_name = tool_call.function.name

            function_arguments = json.loads(
                tool_call.function.arguments
            )

            print(
                f"Calling function {function_name} "
                f"with arguments {function_arguments}"
            )

            function_response = function_to_call[function_name](
                **function_arguments
            )

            tool_call_response_prompt = {
                "role": "tool",
                "tool_call_id": tool_call_id,
                "content": function_response
            }

            messages.append(tool_call_response_prompt)

        llm_response = groq_client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=messages
        )

        result = llm_response.choices[0].message.content

    else:
        result = llm_answer.content

    return result


while True:

    user_query = input("\nYOU: ")

    result = run_agent_with_tool(user_query)

    print(f"\nAgent: {result}")
