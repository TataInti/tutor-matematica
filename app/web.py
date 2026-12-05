"""Plantillas Jinja y filtros de presentación.

* ``md``: texto del temario a HTML (párrafos, listas, **negrita**) dejando
  las fórmulas ``$...$`` para KaTeX.
* ``tex``: una fórmula LaTeX lista para KaTeX, con la coma decimal argentina.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from fastapi.templating import Jinja2Templates
from markupsafe import Markup, escape

from app.codigo import resaltar_bloque

TEMPLATES_DIR = Path(__file__).resolve().parent / "templates"
STATIC_DIR = Path(__file__).resolve().parent / "static"

_DECIMAL_COMMA = re.compile(r"(\d),(\d)")
_INLINE_MATH = re.compile(r"\$(.+?)\$", flags=re.DOTALL)
_BOLD = re.compile(r"\*\*(.+?)\*\*")
_LIST_ITEM = re.compile(r"^\s*[-*]\s+")
_ORDERED_ITEM = re.compile(r"^\s*\d+[.)]\s+")
_FENCED = re.compile(r"^```[a-z]*[ \t]*\n(.*?)\n```[ \t]*$", flags=re.DOTALL | re.MULTILINE)
_INLINE_CODE = re.compile(r"`([^`\n]+)`")
_GUARDADO = re.compile(r"\x00(\d+)\x00")


def tex(latex: Any) -> str:
    """En LaTeX la coma lleva un espacio detrás; {,} la deja pegada como en 0,75."""
    return _DECIMAL_COMMA.sub(r"\1{,}\2", str(latex or ""))


def _inline(text: str) -> str:
    """Negrita, fórmulas y `código` (el código se aparta para que no lo toquen las otras reglas)."""
    guardados: list[str] = []

    def guardar(match: re.Match[str]) -> str:
        guardados.append(f'<code class="codigo-linea">{match.group(1)}</code>')
        return f"\x00{len(guardados) - 1}\x00"

    text = _INLINE_CODE.sub(guardar, text)
    text = _INLINE_MATH.sub(lambda m: "$" + tex(m.group(1)) + "$", text)
    text = _BOLD.sub(r"<strong>\1</strong>", text)
    return _GUARDADO.sub(lambda m: guardados[int(m.group(1))], text)


def md(text: Any) -> Markup:
    if text is None:
        return Markup("")
    # Los bloques de código (```python ... ```) se apartan antes de partir en párrafos.
    codigos: list[str] = []

    def apartar(match: re.Match[str]) -> str:
        codigos.append(f'<pre class="codigo"><code>{resaltar_bloque(match.group(1))}</code></pre>')
        return f"\n\n\x01{len(codigos) - 1}\x01\n\n"

    source = _FENCED.sub(apartar, str(text).strip())
    escaped = str(escape(source))
    blocks = re.split(r"\n\s*\n", escaped)
    html = []
    for block in blocks:
        lines = [line for line in block.split("\n") if line.strip()]
        if not lines:
            continue
        if len(lines) == 1 and re.fullmatch(r"\x01\d+\x01", lines[0].strip()):
            html.append(codigos[int(lines[0].strip()[1:-1])])
        elif all(_LIST_ITEM.match(line) for line in lines):
            items = "".join(f"<li>{_inline(_LIST_ITEM.sub('', line))}</li>" for line in lines)
            html.append(f"<ul>{items}</ul>")
        elif all(_ORDERED_ITEM.match(line) for line in lines):
            items = "".join(f"<li>{_inline(_ORDERED_ITEM.sub('', line))}</li>" for line in lines)
            html.append(f"<ol>{items}</ol>")
        else:
            html.append("<p>" + "<br>".join(_inline(line) for line in lines) + "</p>")
    return Markup("".join(html))


def md_inline(text: Any) -> Markup:
    if text is None:
        return Markup("")
    return Markup(_inline(str(escape(str(text).strip()))).replace("\n", "<br>"))


def porcentaje(value: float | None) -> str:
    if value is None:
        return "—"
    return f"{round(value * 100)} %"


templates = Jinja2Templates(directory=str(TEMPLATES_DIR))
templates.env.add_extension("jinja2.ext.loopcontrols")
templates.env.filters["md"] = md
templates.env.filters["md_inline"] = md_inline
templates.env.filters["tex"] = tex
templates.env.filters["porcentaje"] = porcentaje


def estatico(nombre: str) -> str:
    """URL de un archivo estático con su fecha de modificación: tras un cambio el navegador no usa la copia vieja."""
    try:
        version = int((STATIC_DIR / nombre).stat().st_mtime)
    except OSError:
        version = 0
    return f"/static/{nombre}?v={version}"


templates.env.globals["estatico"] = estatico
templates.env.globals["letras"] = "ABCDEFGHIJ"
