"""Research agent that reads web pages and PDFs. pip install "microlab-tools[langchain]" langgraph langchain-openai"""
from langchain_openai import ChatOpenAI
from langgraph.prebuilt import create_react_agent
from microlab_tools.langchain import get_tools

agent = create_react_agent(ChatOpenAI(model="gpt-4o-mini"), get_tools())
out = agent.invoke({"messages": [("user", "Summarize https://en.wikipedia.org/wiki/Retrieval-augmented_generation in 5 bullets")]})
print(out["messages"][-1].content)
