"""Cuentas: ingreso con Google y progreso separado por persona.

Sin ``GOOGLE_CLIENT_ID`` la aplicación funciona como siempre, para una sola
persona y sin pedir ingreso (uso local). Con él configurado:

* Cada persona entra con su cuenta de Google (OpenID Connect, flujo de código
  con PKCE). Las cuentas se guardan en ``cuentas.db`` y el progreso de cada una
  en ``usuarios/<id>.db``, al lado de la base de siempre.
* ``CORREOS_PERMITIDOS`` (separados por comas) limita quién puede entrar; una
  entrada ``@dominio.com`` permite todo ese dominio. Vacío: cualquier cuenta.
* La sesión es una cookie firmada con ``SESION_SECRETO`` (HMAC-SHA256).
* ``URL_PUBLICA`` (por ejemplo ``https://educa360.com.ar``) arma la dirección
  de vuelta que se registra en Google; con ``https`` las cookies son seguras.

El ``id_token`` se recibe directamente del servidor de tokens de Google por
TLS, así que, como permite OpenID Connect (Core 3.1.3.7), se valida su emisor,
destinatario, vencimiento y ``nonce`` sin verificar la firma.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx

GOOGLE_AUTORIZAR = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
EMISORES_GOOGLE = {"https://accounts.google.com", "accounts.google.com"}

COOKIE_SESION = "sesion"
COOKIE_INGRESO = "ingreso"
DURACION_SESION = 60 * 24 * 3600  # 60 días
DURACION_INGRESO = 10 * 60  # el ida y vuelta con Google

RUTAS_LIBRES = ("/entrar", "/auth/google", "/static/", "/health", "/favicon.ico", "/robots.txt")

ESQUEMA = """
CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sub TEXT NOT NULL UNIQUE,
    correo TEXT NOT NULL,
    nombre TEXT,
    foto TEXT,
    creado_en TEXT NOT NULL,
    ultimo_ingreso TEXT NOT NULL
);
"""


class ErrorIngreso(Exception):
    """El ingreso no se pudo completar; el mensaje se muestra tal cual."""


@dataclass(frozen=True)
class Usuario:
    id: int
    correo: str
    nombre: str
    foto: str | None

    @property
    def primer_nombre(self) -> str:
        return (self.nombre or self.correo).split()[0]


# ------------------------------------------------------------ configuración


def _env(nombre: str) -> str:
    return os.environ.get(nombre, "").strip()


def activas() -> bool:
    """¿Hay que pedir ingreso? Solo si Google está configurado."""
    return bool(_env("GOOGLE_CLIENT_ID"))


def verificar_configuracion() -> None:
    """Falla al arrancar si el ingreso está a medio configurar."""
    if not activas():
        return
    faltan = [n for n in ("GOOGLE_CLIENT_SECRET", "SESION_SECRETO", "URL_PUBLICA") if not _env(n)]
    if faltan:
        raise RuntimeError(f"Con GOOGLE_CLIENT_ID hacen falta también: {', '.join(faltan)}.")
    if len(_env("SESION_SECRETO")) < 32:
        raise RuntimeError("SESION_SECRETO tiene que tener al menos 32 caracteres (generalo con `openssl rand -hex 32`).")


def url_publica() -> str:
    return _env("URL_PUBLICA").rstrip("/")


def url_retorno() -> str:
    return url_publica() + "/auth/google"


def cookies_seguras() -> bool:
    return url_publica().startswith("https://")


def correo_permitido(correo: str) -> bool:
    lista = [c.strip().lower() for c in _env("CORREOS_PERMITIDOS").split(",") if c.strip()]
    if not lista:
        return True
    correo = correo.strip().lower()
    dominio = "@" + correo.rsplit("@", 1)[-1]
    return correo in lista or dominio in lista


# ------------------------------------------------------------ cookies firmadas


def _b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).rstrip(b"=").decode()


def _de_b64(texto: str) -> bytes:
    return base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))


def _firma(cuerpo: str, proposito: str) -> str:
    clave = _env("SESION_SECRETO").encode()
    return _b64(hmac.new(clave, f"{proposito}:{cuerpo}".encode(), hashlib.sha256).digest())


def firmar(datos: dict[str, Any], proposito: str, duracion: int) -> str:
    cuerpo = _b64(json.dumps({**datos, "vence": int(time.time()) + duracion}, separators=(",", ":")).encode())
    return f"{cuerpo}.{_firma(cuerpo, proposito)}"


def leer_firmado(valor: str | None, proposito: str) -> dict[str, Any] | None:
    """Los datos de una cookie firmada, o None si falta, está alterada o venció."""
    if not valor or "." not in valor:
        return None
    cuerpo, firma = valor.rsplit(".", 1)
    if not hmac.compare_digest(firma, _firma(cuerpo, proposito)):
        return None
    try:
        datos = json.loads(_de_b64(cuerpo))
    except ValueError:
        return None
    if not isinstance(datos, dict) or datos.get("vence", 0) < time.time():
        return None
    return datos


# ------------------------------------------------------------ bases de datos


def carpeta_datos(base_comun: Path) -> Path:
    return base_comun.parent


def ruta_usuario(base_comun: Path, usuario_id: int) -> Path:
    return carpeta_datos(base_comun) / "usuarios" / f"{int(usuario_id)}.db"


def _cuentas(base_comun: Path) -> sqlite3.Connection:
    ruta = carpeta_datos(base_comun) / "cuentas.db"
    ruta.parent.mkdir(parents=True, exist_ok=True)
    conexion = sqlite3.connect(ruta)
    conexion.row_factory = sqlite3.Row
    conexion.executescript(ESQUEMA)
    return conexion


def _ahora() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def guardar_usuario(base_comun: Path, sub: str, correo: str, nombre: str, foto: str | None) -> Usuario:
    conexion = _cuentas(base_comun)
    try:
        ahora = _ahora()
        conexion.execute(
            """INSERT INTO usuarios (sub, correo, nombre, foto, creado_en, ultimo_ingreso)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(sub) DO UPDATE SET correo = excluded.correo, nombre = excluded.nombre,
                   foto = excluded.foto, ultimo_ingreso = excluded.ultimo_ingreso""",
            (sub, correo, nombre, foto, ahora, ahora),
        )
        conexion.commit()
        fila = conexion.execute("SELECT * FROM usuarios WHERE sub = ?", (sub,)).fetchone()
    finally:
        conexion.close()
    return Usuario(fila["id"], fila["correo"], fila["nombre"] or "", fila["foto"])


def buscar_usuario(base_comun: Path, usuario_id: int) -> Usuario | None:
    conexion = _cuentas(base_comun)
    try:
        fila = conexion.execute("SELECT * FROM usuarios WHERE id = ?", (usuario_id,)).fetchone()
    finally:
        conexion.close()
    if fila is None:
        return None
    return Usuario(fila["id"], fila["correo"], fila["nombre"] or "", fila["foto"])


# ------------------------------------------------------------ Google


def _pkce() -> tuple[str, str]:
    verificador = secrets.token_urlsafe(48)
    desafio = _b64(hashlib.sha256(verificador.encode()).digest())
    return verificador, desafio


def iniciar_ingreso(siguiente: str) -> tuple[str, str]:
    """La dirección de Google adonde ir y la cookie que recuerda este intento."""
    estado, nonce = secrets.token_urlsafe(24), secrets.token_urlsafe(24)
    verificador, desafio = _pkce()
    parametros = {
        "client_id": _env("GOOGLE_CLIENT_ID"),
        "redirect_uri": url_retorno(),
        "response_type": "code",
        "scope": "openid email profile",
        "state": estado,
        "nonce": nonce,
        "code_challenge": desafio,
        "code_challenge_method": "S256",
        # Para que en una compu compartida cada sobrino elija su propia cuenta.
        "prompt": "select_account",
    }
    cookie = firmar(
        {"estado": estado, "nonce": nonce, "verificador": verificador, "siguiente": destino_seguro(siguiente)},
        COOKIE_INGRESO,
        DURACION_INGRESO,
    )
    return f"{GOOGLE_AUTORIZAR}?{urlencode(parametros)}", cookie


def destino_seguro(siguiente: str | None) -> str:
    """Solo rutas de este mismo sitio, para que el ingreso no redirija afuera."""
    if not siguiente or not siguiente.startswith("/") or siguiente.startswith("//") or "\\" in siguiente:
        return "/"
    return siguiente


def _payload_jwt(token: str) -> dict[str, Any]:
    partes = token.split(".")
    if len(partes) != 3:
        raise ErrorIngreso("Google respondió algo que no entiendo.")
    try:
        return json.loads(_de_b64(partes[1]))
    except ValueError as error:
        raise ErrorIngreso("Google respondió algo que no entiendo.") from error


def validar_id_token(token: str, nonce: str) -> dict[str, Any]:
    datos = _payload_jwt(token)
    if datos.get("iss") not in EMISORES_GOOGLE:
        raise ErrorIngreso("La respuesta no viene de Google.")
    audiencia = datos.get("aud")
    audiencias = audiencia if isinstance(audiencia, list) else [audiencia]
    if _env("GOOGLE_CLIENT_ID") not in audiencias:
        raise ErrorIngreso("La respuesta de Google no es para esta aplicación.")
    if float(datos.get("exp", 0)) < time.time():
        raise ErrorIngreso("El ingreso venció. Probá de nuevo.")
    if not nonce or not hmac.compare_digest(str(datos.get("nonce", "")), nonce):
        raise ErrorIngreso("El ingreso no coincide con el que empezaste. Probá de nuevo.")
    if not datos.get("sub") or not datos.get("email"):
        raise ErrorIngreso("Google no compartió el correo de la cuenta.")
    if datos.get("email_verified") not in (True, "true"):
        raise ErrorIngreso("El correo de esa cuenta de Google no está verificado.")
    return datos


def _cliente_http() -> httpx.Client:
    return httpx.Client(timeout=15)


def completar_ingreso(base_comun: Path, codigo: str | None, estado: str | None, cookie: str | None) -> tuple[Usuario, str]:
    """Canjea el código de Google por la identidad; devuelve el usuario y adónde ir."""
    guardado = leer_firmado(cookie, COOKIE_INGRESO)
    if guardado is None:
        raise ErrorIngreso("El ingreso tardó demasiado o se abrió en otra pestaña. Probá de nuevo.")
    if not estado or not hmac.compare_digest(estado, guardado["estado"]):
        raise ErrorIngreso("El ingreso no coincide con el que empezaste. Probá de nuevo.")
    if not codigo:
        raise ErrorIngreso("Google no devolvió el permiso para entrar.")
    try:
        with _cliente_http() as cliente:
            respuesta = cliente.post(
                GOOGLE_TOKEN,
                data={
                    "code": codigo,
                    "client_id": _env("GOOGLE_CLIENT_ID"),
                    "client_secret": _env("GOOGLE_CLIENT_SECRET"),
                    "redirect_uri": url_retorno(),
                    "grant_type": "authorization_code",
                    "code_verifier": guardado["verificador"],
                },
            )
        if respuesta.status_code != 200:
            raise ErrorIngreso("Google no aceptó el ingreso. Probá de nuevo.")
        cuerpo = respuesta.json()
    except (httpx.HTTPError, ValueError) as error:
        raise ErrorIngreso("No pude comunicarme con Google. Probá de nuevo en un rato.") from error
    id_token = cuerpo.get("id_token") if isinstance(cuerpo, dict) else None
    if not id_token:
        raise ErrorIngreso("Google no devolvió la identidad de la cuenta.")
    datos = validar_id_token(id_token, guardado["nonce"])
    correo = str(datos["email"]).lower()
    if not correo_permitido(correo):
        raise ErrorIngreso(f"La cuenta {correo} no está habilitada. Pedile a quien administra el tutor que la agregue.")
    usuario = guardar_usuario(base_comun, str(datos["sub"]), correo, str(datos.get("name") or ""), datos.get("picture"))
    return usuario, guardado.get("siguiente") or "/"


def cookie_sesion(usuario: Usuario) -> str:
    return firmar({"u": usuario.id}, COOKIE_SESION, DURACION_SESION)


def usuario_de_sesion(base_comun: Path, cookie: str | None) -> Usuario | None:
    datos = leer_firmado(cookie, COOKIE_SESION)
    if datos is None or not isinstance(datos.get("u"), int):
        return None
    usuario = buscar_usuario(base_comun, datos["u"])
    # Si sacaron el correo de la lista, la sesión deja de valer.
    if usuario is None or not correo_permitido(usuario.correo):
        return None
    return usuario
