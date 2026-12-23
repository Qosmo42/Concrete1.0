from langchain_core.language_models.chat_models import BaseChatModel
from src.config.config import settings

def get_llm() -> BaseChatModel:
    provider = settings.model_provider.lower()

    if provider == "groq":
        from langchain_groq import ChatGroq
        return ChatGroq(
            model=settings.model_name,
            api_key=settings.groq_api_key,
            temperature=0,
            max_tokens=700
        )

    # if provider == "ollama":
    #     from langchain_ollama import ChatOllama
    #     return ChatOllama(
    #         base_url=settings.model_base_url,
    #         model=settings.model_name,
    #         temperature=0,
    #     )

    # if provider == "openai":
    #     from langchain_openai import ChatOpenAI
    #     return ChatOpenAI(
    #         model=settings.model_name,
    #         api_key=settings.openai_api_key,
    #         temperature=0,
    #     )

    # if provider == "anthropic":
    #     from langchain_anthropic import ChatAnthropic
    #     return ChatAnthropic(
    #         model=settings.model_name,
    #         api_key=settings.anthropic_api_key,
    #         temperature=0,
    #     )

    raise ValueError(f"Unsupported model provider: {provider}")