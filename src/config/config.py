from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings."""

    app_name: str = "Travel Planner"
    debug: bool = False
    database_url: str
   
    # Application
    default_origin: str
    
    # APIs
    groq_api_key: str
    openai_api_key: str | None = None
    anthropic_api_key: str | None = None

    # model
    
    model_provider: str='groq'
    model_name: str
    model_temperature:str
    
    
    ollama_base_url:str
    ollama_model:str
    # --
    aviationstack_api_key: str
    tavily_api_key: str
    aviationstack_base_url: str
    open_weather_api_key:str

    # LangSmith
    langsmith_api_key: str
    langsmith_endpoint: str
    langsmith_project: str
    langsmith_tracking: bool = True
    
    # mcp
    flight_mcp_url: str
    hotel_mcp_url: str
    flight_mcp_host:str
    flight_mcp_port:int
    hotel_mcp_host:str
    hotel_mcp_port:int
    weather_mcp_url:str
    weather_mcp_host:str
    weather_mcp_port:int
    budget_mcp_url:str
    budget_mcp_host:str
    budget_mcp_port:int
    itinerary_mcp_url:str
    itinerary_mcp_host:str
    itinerary_mcp_port:int
    
    model_config=SettingsConfigDict(
        env_file='.env',
        env_file_encoding='utf-8',
        extra='ignore'
    )
    
    
settings=Settings()