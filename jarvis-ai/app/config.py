from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    port: int = 8100
    ollama_base_url: str = "http://localhost:11434"
    ollama_default_model: str = "qwen2.5:1.5b"
    ollama_embed_model: str = "nomic-embed-text"
    request_timeout_seconds: float = 120.0

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
