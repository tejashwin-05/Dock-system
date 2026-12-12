from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings

url = get_settings().database_url
connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
POOL_ARGS = {} if url.startswith("sqlite") else {"pool_pre_ping": True, "pool_recycle": 1800}

engine = create_engine(url, connect_args=connect_args, future=True, **POOL_ARGS)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
