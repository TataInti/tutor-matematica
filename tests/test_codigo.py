"""Código Python del temario: resaltado, ejecución paso a paso y ejercicios de programación."""

from __future__ import annotations

import random
import re
from fractions import Fraction
from typing import Any

import pytest

from app.codigo import CodigoError, ejecutar, resaltar, trazar
from app.curriculum import CurriculumError, load_unit
from app.mapa import cargar_mapa, cargar_unidad
from app.ejercicios import instanciar
from app.web import md

_BLOQUE_PYTHON = re.compile(r"```python[ \t]*\n(.*?)\n```", re.DOTALL)


# ------------------------------------------------------------------ resaltado


def test_resaltar_colorea_cada_tipo_de_token() -> None:
    lineas = resaltar('def f(x):\n    return x ** 2  # cuadrado\nprint(f(3), "listo")\n')
    assert len(lineas) == 3
    assert '<span class="py-kw">def</span>' in lineas[0]
    assert '<span class="py-num">2</span>' in lineas[1]
    assert '<span class="py-com"># cuadrado</span>' in lineas[1]
    assert '<span class="py-fn">print</span>' in lineas[2]
    assert '<span class="py-str">"listo"</span>' in lineas[2]


def test_resaltar_escapa_html_y_conserva_la_sangria() -> None:
    lineas = resaltar("if a < b:\n    c = 1\n")
    assert "&lt;" in lineas[0] and "<b" not in lineas[0].replace("<span", "")
    assert lineas[1].startswith("    ")


def test_resaltar_tolera_codigo_incompleto() -> None:
    assert resaltar('x = "sin cerrar\n') == ['x = "sin cerrar']


# --------------------------------------------------------------- paso a paso


def test_trazar_sigue_variables_funciones_y_salida() -> None:
    traza = trazar("def f(x):\n    return 2 * x + 1\n\na = f(3)\nprint(a)\n")
    pasos = traza["pasos"]
    assert traza["error"] is None and traza["salida"] == "7\n"
    assert [p["evento"] for p in pasos].count("llamada") == 1
    retorno = next(p for p in pasos if p["evento"] == "retorno")
    assert retorno["funcion"] == "f" and retorno["devuelve"] == "7"
    dentro = next(p for p in pasos if p["evento"] == "linea" and p["linea"] == 2)
    assert [m["nombre"] for m in dentro["marcos"]] == ["Programa", "f()"]
    assert dentro["marcos"][1]["variables"] == {"x": "3"}
    assert pasos[-1]["evento"] == "fin"
    assert pasos[-1]["marcos"][0]["variables"]["a"] == "7"
    assert pasos[-1]["marcos"][0]["variables"]["f"] == "función f()"


def test_trazar_muestra_el_error_y_su_linea() -> None:
    traza = trazar("x = 1\nprint(y)\n")
    assert traza["error"].startswith("NameError")
    assert traza["pasos"][-1] == {**traza["pasos"][-1], "evento": "error", "linea": 2}


def test_trazar_corta_los_programas_largos() -> None:
    traza = trazar("n = 0\nwhile True:\n    n = n + 1\n", max_pasos=50)
    assert traza["truncado"] and traza["pasos"][-1]["evento"] == "corte"


def test_trazar_rechaza_la_sintaxis_invalida() -> None:
    with pytest.raises(CodigoError, match="sintaxis"):
        trazar("def f(:\n")


def test_bloque_codigo_valida_el_error_esperado(tmp_path) -> None:
    base = load_unit("curriculum/python_basico.yml")
    bloque = next(b for b in base["bloques"] if b.get("muestra_error"))
    assert bloque["traza"]["pasos"][-1]["evento"] == "error"

    texto = open("curriculum/python_basico.yml", encoding="utf-8").read()
    roto = texto.replace("print(totl)", "print(total)")
    ruta = tmp_path / "python_basico.yml"
    ruta.write_text(roto, encoding="utf-8")
    with pytest.raises(CurriculumError, match="error"):
        load_unit(ruta)


# ------------------------------------------------------------------ markdown


def test_md_muestra_bloques_y_codigo_en_linea() -> None:
    html = md("Mirá `x = 1`:\n\n```python\nfor k in range(3):\n    print(k < 2)\n```\n\nY listo.")
    assert '<code class="codigo-linea">x = 1</code>' in html
    assert '<pre class="codigo"><code>' in html
    assert '<span class="py-kw">for</span>' in html
    assert "    " in html and "&lt;" in html
    assert "<p>Y listo.</p>" in html


# ---------------------------------------------- ejercicios de programación


def _ejercicios_ejecutables() -> list[tuple[str, dict[str, Any]]]:
    mapa = cargar_mapa()
    casos = []
    for datos in mapa.unidades.values():
        unidad = cargar_unidad(datos) if datos.archivo else None
        if not unidad:
            continue
        for ejercicio in (unidad.get("ejercicios") or []) + (unidad.get("ejercicios_papel") or []):
            if ejercicio.get("ejecutar"):
                casos.append((unidad["id"], ejercicio))
    return casos


def _coincide(impreso: str, esperado: Any) -> bool:
    if isinstance(esperado, str):
        return impreso.strip().strip("'\"") == esperado
    try:
        valor = Fraction(impreso.strip())
    except ValueError:
        return False
    return abs(float(valor) - float(esperado)) <= 1e-6 * max(1.0, abs(float(esperado)))


@pytest.mark.parametrize("caso", _ejercicios_ejecutables(), ids=lambda c: c[1]["id"])
def test_el_programa_del_enunciado_imprime_la_respuesta(caso: tuple[str, dict[str, Any]]) -> None:
    """Corre el programa del enunciado con muchas semillas: lo que imprime tiene que ser la respuesta."""
    unidad_id, ejercicio = caso
    rng = random.Random(ejercicio["id"])
    for _ in range(40):
        semilla = rng.randrange(1, 2**31)
        instancia = instanciar(unidad_id, ejercicio, semilla)
        bloques = _BLOQUE_PYTHON.findall(instancia.enunciado)
        assert bloques, f"{ejercicio['id']}: ejecutar=true pero el enunciado no tiene un bloque ```python"
        salida = ejecutar("\n".join(bloques)).strip().splitlines()
        esperados = [c.esperado for c in instancia.campos]
        assert len(salida) >= len(esperados), f"{ejercicio['id']} semilla {semilla}: imprimió {salida}"
        for impreso, esperado in zip(salida[-len(esperados):], esperados):
            assert _coincide(impreso, esperado), (
                f"{ejercicio['id']} semilla {semilla}: el programa imprime {impreso!r} y la respuesta es {esperado}"
            )


def test_hay_ejercicios_ejecutables() -> None:
    assert len(_ejercicios_ejecutables()) >= 6
