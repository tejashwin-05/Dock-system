import os
from functools import lru_cache


class Settings:
    # Default keeps local `uvicorn` runs working with no infrastructure;
    # docker-compose sets mysql+pymysql://... explicitly.
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./dock.db")


@lru_cache
def get_settings() -> Settings:
    return Settings()
