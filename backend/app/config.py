from pydantic_settings import BaseSettings,SettingsConfigDict
class Settings(BaseSettings):
    app_name:str="StatLearn AI"; environment:str="development"; secret_key:str="change-me"
    database_url:str="sqlite:///./statlearn.db"; cors_origins:str="http://localhost:5173,http://127.0.0.1:5173"
    ai_provider:str="local"; ai_api_key:str=""; ai_model:str=""; ai_base_url:str=""
    igot_base_url:str=""; igot_api_key:str=""; upload_dir:str="./uploads"; max_upload_mb:int=25
    model_config=SettingsConfigDict(env_file=".env",extra="ignore")
settings=Settings()
