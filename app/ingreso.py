"""Rutas de ingreso con Google y el filtro que pide ingreso en todas las páginas."""

from __future__ import annotations

from urllib.parse import quote

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, RedirectResponse, Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from app import cuentas
from app.db import ruta_base
from app.web import templates

router = APIRouter()


def _pagina_entrar(request: Request, error: str | None = None, status_code: int = 200) -> HTMLResponse:
    return templates.TemplateResponse(
        request=request,
        name="entrar.html",
        status_code=status_code,
        context={"request": request, "error": error, "siguiente": cuentas.destino_seguro(request.query_params.get("siguiente"))},
    )


def _borrar(respuesta: Response, nombre: str) -> None:
    respuesta.delete_cookie(nombre, path="/", secure=cuentas.cookies_seguras(), httponly=True, samesite="lax")


def _poner(respuesta: Response, nombre: str, valor: str, duracion: int) -> None:
    respuesta.set_cookie(
        nombre, valor, max_age=duracion, path="/", secure=cuentas.cookies_seguras(), httponly=True, samesite="lax"
    )


@router.get("/entrar", response_class=HTMLResponse)
def entrar(request: Request) -> Response:
    if not cuentas.activas() or getattr(request.state, "usuario", None):
        return RedirectResponse("/", status_code=303)
    return _pagina_entrar(request)


@router.get("/entrar/google")
def entrar_google(request: Request, siguiente: str = "/") -> Response:
    if not cuentas.activas():
        return RedirectResponse("/", status_code=303)
    destino, cookie = cuentas.iniciar_ingreso(siguiente)
    respuesta = RedirectResponse(destino, status_code=303)
    _poner(respuesta, cuentas.COOKIE_INGRESO, cookie, cuentas.DURACION_INGRESO)
    return respuesta


@router.get("/auth/google", response_class=HTMLResponse)
def vuelta_de_google(request: Request, code: str | None = None, state: str | None = None, error: str | None = None) -> Response:
    if not cuentas.activas():
        return RedirectResponse("/", status_code=303)
    if error:
        # Por ejemplo, la persona tocó «Cancelar» en Google.
        respuesta: Response = _pagina_entrar(request, "No se completó el ingreso con Google. Podés intentarlo de nuevo.")
    else:
        try:
            usuario, siguiente = cuentas.completar_ingreso(
                ruta_base(), code, state, request.cookies.get(cuentas.COOKIE_INGRESO)
            )
        except cuentas.ErrorIngreso as problema:
            respuesta = _pagina_entrar(request, str(problema), status_code=403)
        else:
            respuesta = RedirectResponse(siguiente, status_code=303)
            _poner(respuesta, cuentas.COOKIE_SESION, cuentas.cookie_sesion(usuario), cuentas.DURACION_SESION)
    _borrar(respuesta, cuentas.COOKIE_INGRESO)
    return respuesta


@router.post("/salir")
def salir() -> Response:
    respuesta = RedirectResponse("/entrar" if cuentas.activas() else "/", status_code=303)
    _borrar(respuesta, cuentas.COOKIE_SESION)
    return respuesta


class PedirIngreso(BaseHTTPMiddleware):
    """Con cuentas activas, reconoce a quien entró y manda a /entrar al resto."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        request.state.cuentas = cuentas.activas()
        request.state.usuario = None
        if not request.state.cuentas:
            return await call_next(request)
        request.state.usuario = cuentas.usuario_de_sesion(ruta_base(), request.cookies.get(cuentas.COOKIE_SESION))
        ruta = request.url.path
        libre = any(ruta == r or (r.endswith("/") and ruta.startswith(r)) or ruta.startswith(r + "/") for r in cuentas.RUTAS_LIBRES)
        if request.state.usuario is None and not libre:
            siguiente = ruta + (f"?{request.url.query}" if request.url.query else "")
            if request.method != "GET":
                siguiente = "/"
            return RedirectResponse(f"/entrar?siguiente={quote(siguiente, safe='')}", status_code=303)
        return await call_next(request)
