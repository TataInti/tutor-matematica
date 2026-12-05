"""Código Python del temario: resaltado y ejecución paso a paso.

* ``resaltar``: colorea el código (palabras clave, textos, números, comentarios)
  y devuelve una línea de HTML por cada línea de código.
* ``trazar``: ejecuta el programa y anota, antes de cada línea, qué línea viene,
  qué valen las variables (de cada función abierta) y qué se imprimió hasta ahí.
  Con eso el navegador muestra el programa avanzando de a un paso.

El código que se ejecuta es el del temario (los YAML de este repositorio), nunca
texto de quien usa la aplicación: lo que se escribe en el editor corre en el
navegador.
"""

from __future__ import annotations

import builtins
import contextlib
import io
import keyword
import sys
import tokenize
import types
from html import escape
from typing import Any

MAX_PASOS = 400
MAX_REPR = 400
ARCHIVO = "<codigo>"

_FUNCIONES = {nombre for nombre in dir(builtins) if not nombre.startswith("_")}
_CLASES_TOKEN = {
    tokenize.NUMBER: "py-num",
    tokenize.STRING: "py-str",
    tokenize.COMMENT: "py-com",
    tokenize.OP: "py-op",
}
for _nombre in ("FSTRING_START", "FSTRING_MIDDLE", "FSTRING_END"):
    if hasattr(tokenize, _nombre):
        _CLASES_TOKEN[getattr(tokenize, _nombre)] = "py-str"


class CodigoError(ValueError):
    """El código de un bloque no se pudo ejecutar como se esperaba."""


# ----------------------------------------------------------------- resaltado


def _clase(token: tokenize.TokenInfo) -> str | None:
    if token.type == tokenize.NAME:
        if keyword.iskeyword(token.string):
            return "py-kw"
        if token.string in _FUNCIONES:
            return "py-fn"
        return None
    return _CLASES_TOKEN.get(token.type)


def resaltar(codigo: str) -> list[str]:
    """Una línea de HTML por línea de código, con <span class="py-…"> para colorear."""
    fuente = codigo.rstrip("\n")
    lineas = fuente.split("\n")
    salida: list[list[str]] = [[] for _ in lineas]
    fila, columna = 1, 0

    def emitir(hasta_fila: int, hasta_columna: int, clase: str | None) -> None:
        nonlocal fila, columna
        while fila <= hasta_fila and fila <= len(lineas):
            fin = hasta_columna if fila == hasta_fila else len(lineas[fila - 1])
            pedazo = lineas[fila - 1][columna:fin]
            if pedazo:
                texto = escape(pedazo, quote=False)
                salida[fila - 1].append(f'<span class="{clase}">{texto}</span>' if clase else texto)
            if fila == hasta_fila:
                columna = fin
                break
            fila, columna = fila + 1, 0

    try:
        for token in tokenize.generate_tokens(io.StringIO(fuente + "\n").readline):
            if token.type in (tokenize.ENDMARKER, tokenize.NEWLINE, tokenize.NL, tokenize.INDENT, tokenize.DEDENT):
                continue
            emitir(*token.start, None)
            emitir(*token.end, _clase(token))
        emitir(len(lineas), len(lineas[-1]), None)
    except (tokenize.TokenError, SyntaxError, IndentationError):
        return [escape(linea, quote=False) for linea in lineas]
    return ["".join(partes) for partes in salida]


def resaltar_bloque(codigo: str) -> str:
    return "\n".join(resaltar(codigo))


# ------------------------------------------------------------- paso a paso


def _repr(valor: Any) -> str:
    if isinstance(valor, types.FunctionType):
        return f"función {valor.__name__}()"
    if type(valor).__module__ == "numpy" and getattr(valor, "ndim", None) == 0 and hasattr(valor, "item"):
        valor = valor.item()  # np.int64(3) se muestra como 3, igual que lo imprime print
    try:
        texto = repr(valor)
    except Exception:  # pragma: no cover - un repr roto no debe cortar la traza
        texto = f"<{type(valor).__name__}>"
    return texto if len(texto) <= MAX_REPR else texto[: MAX_REPR - 1] + "…"


def _variables(espacio: dict[str, Any], es_global: bool) -> dict[str, str]:
    variables = {}
    for nombre, valor in espacio.items():
        if nombre.startswith("__") or isinstance(valor, (types.ModuleType, type)):
            continue
        if es_global and nombre in ("_", "_tutor_tiempo"):
            continue
        variables[nombre] = _repr(valor)
    return variables


def _marcos(frame: types.FrameType) -> list[dict[str, Any]]:
    marcos = []
    actual: types.FrameType | None = frame
    while actual is not None:
        if actual.f_code.co_filename == ARCHIVO:
            es_global = actual.f_code.co_name == "<module>"
            marcos.append({
                "nombre": "Programa" if es_global else f"{actual.f_code.co_name}()",
                "variables": _variables(actual.f_globals if es_global else actual.f_locals, es_global),
            })
        actual = actual.f_back
    marcos.reverse()
    return marcos


class _Demasiado(Exception):
    pass


def trazar(codigo: str, max_pasos: int = MAX_PASOS) -> dict[str, Any]:
    """Ejecuta ``codigo`` anotando cada paso. Devuelve pasos, salida y error (si hubo)."""
    try:
        compilado = compile(codigo, ARCHIVO, "exec")
    except SyntaxError as exc:
        raise CodigoError(f"el código tiene un error de sintaxis en la línea {exc.lineno}: {exc.msg}") from exc

    pasos: list[dict[str, Any]] = []
    salida = io.StringIO()
    globales: dict[str, Any] = {"__name__": "__main__"}

    def anotar(frame: types.FrameType, evento: str, **extra: Any) -> None:
        if len(pasos) >= max_pasos:
            raise _Demasiado
        pasos.append({"evento": evento, "linea": frame.f_lineno, "marcos": _marcos(frame), "salida": salida.getvalue(), **extra})

    def rastreador(frame: types.FrameType, evento: str, arg: Any):
        codigo_frame = frame.f_code
        if codigo_frame.co_filename != ARCHIVO:
            return None
        nombre = codigo_frame.co_name
        if nombre.startswith("<") and nombre != "<module>":
            return None  # generadores y lambdas: demasiado detalle para empezar
        if evento == "line":
            anotar(frame, "linea")
        elif evento == "call" and nombre != "<module>":
            anotar(frame, "llamada", funcion=nombre)
        elif evento == "return" and nombre != "<module>":
            anotar(frame, "retorno", funcion=nombre, devuelve=_repr(arg))
        return rastreador

    error = None
    linea_error = None
    truncado = False
    anterior = sys.gettrace()
    try:
        with contextlib.redirect_stdout(salida):
            sys.settrace(rastreador)
            try:
                exec(compilado, globales)  # noqa: S102 - código del temario, no de usuarios
            finally:
                sys.settrace(anterior)
    except _Demasiado:
        truncado = True
    except Exception as exc:  # el error también se muestra: a veces es lo que se quiere enseñar
        error = f"{type(exc).__name__}: {exc}"
        tb = exc.__traceback__
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == ARCHIVO:
                linea_error = tb.tb_lineno
            tb = tb.tb_next

    final: dict[str, Any] = {
        "evento": "error" if error else ("corte" if truncado else "fin"),
        "linea": linea_error,
        "marcos": [{"nombre": "Programa", "variables": _variables(globales, True)}],
        "salida": salida.getvalue(),
    }
    if error:
        final["error"] = error
    pasos.append(final)
    return {"pasos": pasos, "salida": salida.getvalue(), "error": error, "truncado": truncado}


def ejecutar(codigo: str) -> str:
    """Ejecuta ``codigo`` sin anotar pasos y devuelve lo que imprimió."""
    salida = io.StringIO()
    with contextlib.redirect_stdout(salida):
        exec(compile(codigo, ARCHIVO, "exec"), {"__name__": "__main__"})  # noqa: S102
    return salida.getvalue()
