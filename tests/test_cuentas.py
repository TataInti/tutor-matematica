"""Ingreso con Google: el ida y vuelta completo, con Google simulado."""

from __future__ import annotations

import base64
import json
import time
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from app import cuentas, progreso
from app.main import app
from app.tutor_ia import get_tutor

CLIENTE = "cliente-de-prueba.apps.googleusercontent.com"
UNIDAD = "probabilidad_condicional"


def _b64(datos: dict[str, Any]) -> str:
    return base64.urlsafe_b64encode(json.dumps(datos).encode()).rstrip(b"=").decode()


def _id_token(**cambios: Any) -> str:
    datos = {
        "iss": "https://accounts.google.com",
        "aud": CLIENTE,
        "exp": time.time() + 300,
        "sub": "111",
        "email": "ana@example.com",
        "email_verified": True,
        "name": "Ana Pérez",
        **cambios,
    }
    return f"{_b64({'alg': 'RS256'})}.{_b64(datos)}.firma"


class Google:
    """Simula el servidor de tokens: devuelve el id_token que se le indique."""

    def __init__(self) -> None:
        self.token: dict[str, Any] = {}
        self.pedidos: list[dict[str, list[str]]] = []
        self.estado = 200

    def cliente(self) -> httpx.Client:
        def responder(pedido: httpx.Request) -> httpx.Response:
            assert str(pedido.url) == cuentas.GOOGLE_TOKEN
            self.pedidos.append(parse_qs(pedido.content.decode()))
            return httpx.Response(self.estado, json={"id_token": _id_token(**self.token)})

        return httpx.Client(transport=httpx.MockTransport(responder))


@pytest.fixture
def google(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Google:
    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENTE)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "secreto-de-google")
    monkeypatch.setenv("SESION_SECRETO", "x" * 40)
    monkeypatch.setenv("URL_PUBLICA", "http://testserver")
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "tutor.db"))
    monkeypatch.delenv("CORREOS_PERMITIDOS", raising=False)
    falso = Google()
    monkeypatch.setattr(cuentas, "_cliente_http", falso.cliente)
    app.dependency_overrides[get_tutor] = lambda: None
    yield falso
    app.dependency_overrides.clear()


@pytest.fixture
def client(google: Google):
    with TestClient(app) as test_client:
        yield test_client


def _entrar(client: TestClient, google: Google, siguiente: str = "/", **token: Any) -> httpx.Response:
    ida = client.get(f"/entrar/google?siguiente={siguiente}", follow_redirects=False)
    assert ida.status_code == 303
    pedido = parse_qs(urlparse(ida.headers["location"]).query)
    google.token = {"nonce": pedido["nonce"][0], **token}
    return client.get(f"/auth/google?code=abc&state={pedido['state'][0]}", follow_redirects=False)


def test_every_page_asks_to_sign_in(client: TestClient) -> None:
    respuesta = client.get(f"/unidad/{UNIDAD}?x=1", follow_redirects=False)
    assert respuesta.status_code == 303
    assert respuesta.headers["location"] == f"/entrar?siguiente=%2Funidad%2F{UNIDAD}%3Fx%3D1"
    assert client.post("/ajustes", data={"accion": "reiniciar_todo"}, follow_redirects=False).headers["location"] == "/entrar?siguiente=%2F"
    pagina = client.get("/entrar")
    assert "Entrar con Google" in pagina.text
    assert 'href="/ajustes"' not in pagina.text
    assert client.get("/health").text == "ok"
    assert client.get("/static/tutor.css").status_code == 200


def test_google_request_uses_pkce_nonce_and_account_choice(client: TestClient) -> None:
    ida = client.get("/entrar/google?siguiente=/repaso", follow_redirects=False)
    destino = urlparse(ida.headers["location"])
    pedido = parse_qs(destino.query)
    assert destino.netloc == "accounts.google.com"
    assert pedido["client_id"] == [CLIENTE]
    assert pedido["redirect_uri"] == ["http://testserver/auth/google"]
    assert pedido["scope"] == ["openid email profile"]
    assert pedido["code_challenge_method"] == ["S256"]
    assert pedido["prompt"] == ["select_account"]
    assert pedido["state"] and pedido["nonce"]
    assert "HttpOnly" in ida.headers["set-cookie"] and "SameSite=lax" in ida.headers["set-cookie"]


def test_full_sign_in_returns_to_the_page_and_shows_the_name(client: TestClient, google: Google) -> None:
    vuelta = _entrar(client, google, siguiente="/repaso")
    assert vuelta.status_code == 303
    assert vuelta.headers["location"] == "/repaso"
    canje = google.pedidos[0]
    assert canje["grant_type"] == ["authorization_code"]
    assert canje["client_secret"] == ["secreto-de-google"]
    assert canje["code_verifier"][0]
    inicio = client.get("/")
    assert inicio.status_code == 200
    assert "Mapa del temario" in inicio.text
    assert "Ana" in inicio.text and "Salir" in inicio.text
    assert "ana@example.com" in client.get("/ajustes").text


def test_each_person_has_separate_progress(client: TestClient, google: Google, tmp_path: Path) -> None:
    _entrar(client, google, sub="111", email="ana@example.com")
    client.get(f"/unidad/{UNIDAD}")
    client.post("/salir")
    _entrar(client, google, sub="222", email="beto@example.com", name="Beto")
    base = tmp_path / "tutor.db"
    ana, beto = cuentas.ruta_usuario(base, 1), cuentas.ruta_usuario(base, 2)
    assert progreso.estado(ana, UNIDAD).teoria_vista
    assert not progreso.estado(beto, UNIDAD).teoria_vista
    assert not base.exists()
    assert "Beto" in client.get("/").text
    # Volver a entrar con la misma cuenta de Google recupera el mismo progreso.
    client.post("/salir")
    _entrar(client, google, sub="111", email="ana@example.com")
    assert cuentas.usuario_de_sesion(base, client.cookies.get(cuentas.COOKIE_SESION)).id == 1


@pytest.mark.parametrize(
    ("token", "mensaje"),
    [
        ({"aud": "otra-app"}, "no es para esta aplicación"),
        ({"iss": "https://evil.example"}, "no viene de Google"),
        ({"exp": time.time() - 10}, "venció"),
        ({"email_verified": False}, "no está verificado"),
        ({"nonce": "otro"}, "no coincide"),
    ],
)
def test_invalid_identity_is_rejected(client: TestClient, google: Google, token: dict[str, Any], mensaje: str) -> None:
    ida = client.get("/entrar/google", follow_redirects=False)
    pedido = parse_qs(urlparse(ida.headers["location"]).query)
    google.token = {"nonce": pedido["nonce"][0], **token}
    vuelta = client.get(f"/auth/google?code=abc&state={pedido['state'][0]}", follow_redirects=False)
    assert vuelta.status_code == 403
    assert mensaje in vuelta.text
    assert cuentas.COOKIE_SESION not in client.cookies


def test_state_must_match_and_cancel_is_friendly(client: TestClient, google: Google) -> None:
    client.get("/entrar/google", follow_redirects=False)
    otro = client.get("/auth/google?code=abc&state=inventado", follow_redirects=False)
    assert otro.status_code == 403 and "no coincide" in otro.text
    assert google.pedidos == []
    sin_cookie = TestClient(app).get("/auth/google?code=abc&state=x", follow_redirects=False)
    assert sin_cookie.status_code == 403 and "tardó demasiado" in sin_cookie.text
    cancelado = client.get("/auth/google?error=access_denied")
    assert "No se completó el ingreso" in cancelado.text


def test_google_error_is_explained(client: TestClient, google: Google) -> None:
    google.estado = 400
    vuelta = _entrar(client, google)
    assert vuelta.status_code == 403
    assert "Google no aceptó" in vuelta.text


def test_allowlist_blocks_others_and_ends_old_sessions(
    client: TestClient, google: Google, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CORREOS_PERMITIDOS", "ana@example.com, @familia.com.ar")
    assert _entrar(client, google, sub="3", email="primo@familia.com.ar").status_code == 303
    client.post("/salir")
    rechazo = _entrar(client, google, sub="4", email="extrano@example.com")
    assert rechazo.status_code == 403 and "no está habilitada" in rechazo.text
    assert _entrar(client, google, sub="111", email="Ana@Example.com").status_code == 303
    assert client.get("/", follow_redirects=False).status_code == 200
    monkeypatch.setenv("CORREOS_PERMITIDOS", "otra@example.com")
    assert client.get("/", follow_redirects=False).status_code == 303


def test_tampered_or_expired_session_is_ignored(client: TestClient, google: Google, monkeypatch: pytest.MonkeyPatch) -> None:
    _entrar(client, google)
    valor = client.cookies.get(cuentas.COOKIE_SESION)
    cuerpo, firma = valor.rsplit(".", 1)
    falso = _b64({"u": 2, "vence": time.time() + 999})
    client.cookies.set(cuentas.COOKIE_SESION, f"{falso}.{firma}")
    assert client.get("/", follow_redirects=False).status_code == 303
    monkeypatch.setattr(cuentas.time, "time", lambda: 10**12)
    assert cuentas.leer_firmado(valor, cuentas.COOKIE_SESION) is None


def test_sign_out_clears_the_session(client: TestClient, google: Google) -> None:
    _entrar(client, google)
    salida = client.post("/salir", follow_redirects=False)
    assert salida.headers["location"] == "/entrar"
    assert client.get("/", follow_redirects=False).status_code == 303


@pytest.mark.parametrize("destino", ["//evil.example", "https://evil.example", "/\\evil.example", "repaso", ""])
def test_return_address_stays_on_this_site(destino: str) -> None:
    assert cuentas.destino_seguro(destino) == "/"
    assert cuentas.destino_seguro("/unidad/x?y=1") == "/unidad/x?y=1"


def test_https_cookies_are_secure(google: Google, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("URL_PUBLICA", "https://educa360.com.ar")
    with TestClient(app) as client:
        ida = client.get("/entrar/google", follow_redirects=False)
    assert "Secure" in ida.headers["set-cookie"]
    assert "redirect_uri=https%3A%2F%2Feduca360.com.ar%2Fauth%2Fgoogle" in ida.headers["location"]


def test_half_configured_sign_in_fails_at_startup(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENTE)
    for nombre in ("GOOGLE_CLIENT_SECRET", "SESION_SECRETO", "URL_PUBLICA"):
        monkeypatch.delenv(nombre, raising=False)
    with pytest.raises(RuntimeError, match="SESION_SECRETO"):
        cuentas.verificar_configuracion()
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "s")
    monkeypatch.setenv("URL_PUBLICA", "https://educa360.com.ar")
    monkeypatch.setenv("SESION_SECRETO", "corto")
    with pytest.raises(RuntimeError, match="32 caracteres"):
        cuentas.verificar_configuracion()


def test_without_google_nothing_changes(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "tutor.db"))
    with TestClient(app) as client:
        inicio = client.get("/", follow_redirects=False)
        assert inicio.status_code == 200
        assert "Salir" not in inicio.text
        assert client.get("/entrar", follow_redirects=False).headers["location"] == "/"
