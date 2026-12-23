from pydantic import Field
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    postgres_password: str
    jwt_secret: str = Field(min_length=32)
    s3_user: str
    s3_password: str
    s3_bucket: str
    cors_origin: str
    s3_endpoint: str = "http://minio:9000"


settings = Settings()
