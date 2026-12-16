"""Opens PostgreSQL connections."""
import psycopg2

import config


def connect():
    if not config.DATABASE_URL:
        raise RuntimeError("DATABASE_URL is missing. Copy .env.example to .env and fill it in.")
    return psycopg2.connect(config.DATABASE_URL)
