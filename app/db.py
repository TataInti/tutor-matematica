"""Persistencia en SQLite.

La base vive en ``DATABASE_PATH``. Si no está definida, se usa ``/data`` cuando
existe (el volumen de Docker) y si no ``./data`` en el repo: ambas apuntan a la
misma carpeta, así el progreso es el mismo con o sin Docker.
"""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from fastapi import Request

from app import cuentas

DOCKER_DATA_DIR = Path("/data")
LOCAL_DATA_DIR = Path(__file__).resolve().parent.parent / "data"
SCHEMA_VERSION = 2

SCHEMA = """
CREATE TABLE IF NOT EXISTS estado_unidad (
    unidad_id TEXT PRIMARY KEY,
    teoria_vista INTEGER NOT NULL DEFAULT 0,
    test_mejor REAL,
    test_aprobado INTEGER NOT NULL DEFAULT 0,
    practica_correctas INTEGER NOT NULL DEFAULT 0,
    dominada INTEGER NOT NULL DEFAULT 0,
    origen TEXT,
    dominada_en TEXT,
    intervalo_dias INTEGER,
    proxima_revision TEXT,
    repasos_ok INTEGER NOT NULL DEFAULT 0,
    ultimo_repaso_ok INTEGER,
    actualizado_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS intentos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unidad_id TEXT NOT NULL,
    tipo TEXT NOT NULL,
    item_id TEXT NOT NULL,
    correcto INTEGER NOT NULL,
    respuesta TEXT,
    detalle TEXT,
    creado_en TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS intentos_unidad ON intentos (unidad_id, tipo);

CREATE TABLE IF NOT EXISTS practica_contada (
    unidad_id TEXT NOT NULL,
    clave TEXT NOT NULL,
    PRIMARY KEY (unidad_id, clave)
);

CREATE TABLE IF NOT EXISTS perspectivas (
    unidad_id TEXT NOT NULL,
    clave TEXT NOT NULL,
    usadas TEXT NOT NULL,
    PRIMARY KEY (unidad_id, clave)
);

CREATE TABLE IF NOT EXISTS consultas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unidad_id TEXT NOT NULL,
    pregunta TEXT NOT NULL,
    respuesta TEXT NOT NULL,
    creado_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ubicacion (
    unidad_id TEXT PRIMARY KEY,
    resultado TEXT NOT NULL,
    creado_en TEXT NOT NULL
);
"""

TABLES = ("estado_unidad", "intentos", "practica_contada", "perspectivas", "consultas", "ubicacion")


def connect_db(db_path: str | Path) -> sqlite3.Connection:
    """Abre una conexión a SQLite y prepara su directorio."""
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    return sqlite3.connect(path)


def ruta_base() -> Path:
    """La base de uso local (una sola persona); las cuentas viven en la misma carpeta."""
    configured = os.environ.get("DATABASE_PATH")
    if configured:
        return Path(configured)
    if DOCKER_DATA_DIR.is_dir() and os.access(DOCKER_DATA_DIR, os.W_OK):
        return DOCKER_DATA_DIR / "tutor.db"
    return LOCAL_DATA_DIR / "tutor.db"


def get_database_path(request: Request) -> Path:
    """Dependencia de FastAPI: la base de quien entró, o la local si no hay cuentas."""
    usuario = getattr(request.state, "usuario", None)
    if usuario is not None:
        return cuentas.ruta_usuario(ruta_base(), usuario.id)
    return ruta_base()


def _ensure_schema(connection: sqlite3.Connection) -> None:
    version = connection.execute("PRAGMA user_version").fetchone()[0]
    if version >= SCHEMA_VERSION:
        return
    connection.executescript(SCHEMA)
    # La versión 1 guardaba ítems del viejo diagnóstico de álgebra; ya no se usa.
    connection.execute("DROP TABLE IF EXISTS items_sabidos")
    connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    connection.commit()


@contextmanager
def abrir(db_path: str | Path) -> Iterator[sqlite3.Connection]:
    """Conexión lista para usar, con el esquema creado; confirma al salir."""
    connection = connect_db(db_path)
    connection.row_factory = sqlite3.Row
    try:
        _ensure_schema(connection)
        yield connection
        connection.commit()
    except BaseException:
        connection.rollback()
        raise
    finally:
        connection.close()
