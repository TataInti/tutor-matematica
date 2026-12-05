"""El intérprete de expresiones de tutor.js tiene que calcular lo mismo que Python.

Corre el tutor.js real con Node (si está instalado) y compara cada curva y cada
punto de los gráficos del temario con ``app.expresiones``.
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
from fractions import Fraction
from typing import Any

import pytest

from app.expresiones import ExpressionError, evaluate
from app.mapa import cargar_mapa, cargar_unidad
from app.web import STATIC_DIR

NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="Node no está instalado")

PRELUDIO = """
global.window = {};
global.document = { readyState: "complete", querySelectorAll: () => [], getElementById: () => null };
"""
EJECUTAR = """
const casos = JSON.parse(require("fs").readFileSync(0, "utf8"));
const T = window.TutorMat;
const salida = casos.map(c => {
  try {
    if (c.plantilla !== undefined) return T.plantilla(c.plantilla, c.valores);
    const v = T.compilar(c.expr)(c.valores);
    return Number.isFinite(v) ? v : null;
  } catch (e) { return "ERROR: " + e.message; }
});
process.stdout.write(JSON.stringify(salida));
"""


def _correr_js(casos: list[dict[str, Any]]) -> list[Any]:
    codigo = PRELUDIO + (STATIC_DIR / "tutor.js").read_text(encoding="utf-8") + EJECUTAR
    resultado = subprocess.run(
        [NODE, "-e", codigo], input=json.dumps(casos), capture_output=True, text=True, timeout=60, check=True
    )
    return json.loads(resultado.stdout)


def _python(expr: str, valores: dict[str, float]) -> float | None:
    exactos = {nombre: Fraction(str(valor)) for nombre, valor in valores.items()}
    try:
        valor = float(evaluate(expr.replace("^", "**"), exactos))
    except (ExpressionError, OverflowError, ValueError, ZeroDivisionError):
        return None
    return valor if math.isfinite(valor) else None


# Valores que calculan los propios widgets (pendiente de la tangente, área, media…).
CALCULADOS = {"pendiente": 1.5, "fa": 2.0, "area": 3.0, "suma": 2.5, "media": 1.0, "varianza": 0.5, "desvio": 0.7, "total": 1.0, "acum": 0.4,
              "separacion": 0.5}
# Los que calcula el bloque campo (valor y derivadas en el punto, descenso, integral, nube).
CALCULADOS_CAMPO = {
    "px": 1.0, "py": 0.5, "f": 2.0, "fx": 1.5, "fy": -0.5, "norma": 1.6, "dir": 0.3, "ux": 0.6, "uy": 0.8,
    "fxx": 2.0, "fxy": 0.5, "fyy": 1.0, "det": 1.75, "gx": 1.0, "gy": 1.0, "integral": 4.0,
    "cov": 0.4, "corr": 0.5, "media_x": 0.1, "media_y": -0.1, "var_x": 1.1, "var_y": 0.9, "pendiente": 0.4,
    **{f"{nombre}{sufijo}": 0.25 for nombre in ("xf", "yf", "ff", "pasos") for sufijo in ("", "2", "3", "4")},
}


def _bloques(tipo: str) -> list[tuple[str, dict[str, Any]]]:
    bloques = []
    for map_unit in cargar_mapa().unidades.values():
        unidad = cargar_unidad(map_unit) if map_unit.archivo else None
        for bloque in (unidad or {}).get("bloques", []):
            if bloque["tipo"] == tipo:
                bloques.append((unidad["id"], bloque))
    return bloques


def _graficos() -> list[tuple[str, dict[str, Any]]]:
    return _bloques("grafico")


def test_parser_respects_precedence_and_chains() -> None:
    expresiones = ["1 + 2 + 3", "10 - 4 - 3", "2 * 3 * 4", "64 / 4 / 2", "2 + 3 * 4", "-2^2", "2^3^2", "(1 + 2) * (3 - 5) / 2 + 1"]
    obtenidos = _correr_js([{"expr": e, "valores": {}} for e in expresiones])
    assert obtenidos == [6, 3, 24, 8, 14, -4, 512, -2]


def test_every_graph_matches_python() -> None:
    casos, esperados, donde = [], [], []
    for unidad_id, bloque in _graficos():
        valores = {p["nombre"]: float(p["valor"]) for p in bloque.get("parametros", [])}
        x0, x1 = bloque.get("x", [-10, 10])
        for funcion in bloque["funciones"]:
            for i in range(9):
                x = x0 + (x1 - x0) * (i + 0.5) / 9
                casos.append({"expr": funcion["expr"], "valores": {**valores, "x": x}})
                esperados.append(_python(funcion["expr"], {**valores, "x": x}))
                donde.append(f"{unidad_id}: {funcion['expr']} en x={x:.2f}")
        for punto in bloque.get("puntos", []):
            for eje in ("x", "y"):
                casos.append({"expr": str(punto[eje]), "valores": valores})
                esperados.append(_python(str(punto[eje]), valores))
                donde.append(f"{unidad_id}: punto {eje} = {punto[eje]}")
    assert casos, "no hay gráficos en el temario"
    for obtenido, esperado, lugar in zip(_correr_js(casos), esperados, donde):
        assert not isinstance(obtenido, str), f"{lugar}: {obtenido}"
        if esperado is None:
            assert obtenido is None, f"{lugar}: JS dio {obtenido} y Python no está definido"
        else:
            assert obtenido == pytest.approx(esperado, rel=1e-9, abs=1e-9), lugar


def test_every_distribution_matches_python() -> None:
    casos, esperados, donde = [], [], []
    for unidad_id, bloque in _bloques("distribucion"):
        valores = {p["nombre"]: float(p["valor"]) for p in bloque.get("parametros", [])}
        desde = int(round(_python(str(bloque.get("desde", 0)), valores)))
        hasta = int(round(_python(str(bloque["hasta"]), valores)))
        total = 0.0
        for k in range(desde, hasta + 1):
            esperado = _python(bloque["termino"], {**valores, "k": k})
            casos.append({"expr": bloque["termino"], "valores": {**valores, "k": k}})
            esperados.append(esperado)
            donde.append(f"{unidad_id}: {bloque['termino']} en k={k}")
            total += esperado or 0
        assert 0.95 <= total <= 1.0 + 1e-9, f"{unidad_id}: las probabilidades suman {total}"
    for obtenido, esperado, lugar in zip(_correr_js(casos), esperados, donde):
        assert obtenido == pytest.approx(esperado, rel=1e-9, abs=1e-12), lugar


def test_every_graph_template_renders_without_gaps() -> None:
    casos, donde = [], []
    for unidad_id, bloque in _graficos() + _bloques("distribucion"):
        valores = {**CALCULADOS, **{p["nombre"]: float(p["valor"]) for p in bloque.get("parametros", [])}}
        textos = [bloque.get("formula"), bloque.get("explicacion")] + [p.get("etiqueta") for p in bloque.get("puntos", [])]
        for texto in filter(None, textos):
            casos.append({"plantilla": texto, "valores": valores})
            donde.append(f"{unidad_id}: {texto}")
    for obtenido, lugar in zip(_correr_js(casos), donde):
        assert isinstance(obtenido, str) and not obtenido.startswith("ERROR"), f"{lugar}: {obtenido}"
        assert "[[" not in obtenido and "NaN" not in obtenido and "undefined" not in obtenido, f"{lugar}: {obtenido}"


def test_every_field_matches_python() -> None:
    casos, esperados, donde = [], [], []
    for unidad_id, bloque in _bloques("campo"):
        valores = {p["nombre"]: float(p["valor"]) for p in bloque.get("parametros", [])}
        x0, x1 = bloque.get("x", [-3, 3])
        y0, y1 = bloque.get("y", [-3, 3])
        for clave in ("expr", "restriccion"):
            if clave not in bloque:
                continue
            for i in range(5):
                for j in range(5):
                    punto = {"x": x0 + (x1 - x0) * (i + 0.5) / 5, "y": y0 + (y1 - y0) * (j + 0.5) / 5}
                    casos.append({"expr": bloque[clave], "valores": {**valores, **punto}})
                    esperados.append(_python(bloque[clave], {**valores, **punto}))
                    donde.append(f"{unidad_id}: {bloque[clave]} en {punto}")
    for obtenido, esperado, lugar in zip(_correr_js(casos), esperados, donde):
        assert not isinstance(obtenido, str), f"{lugar}: {obtenido}"
        if esperado is None:
            assert obtenido is None, f"{lugar}: JS dio {obtenido} y Python no está definido"
        else:
            assert obtenido == pytest.approx(esperado, rel=1e-9, abs=1e-9), lugar


def test_every_field_template_renders_without_gaps() -> None:
    casos, donde = [], []
    for unidad_id, bloque in _bloques("campo"):
        valores = {**CALCULADOS_CAMPO, **{p["nombre"]: float(p["valor"]) for p in bloque.get("parametros", [])}}
        for texto in filter(None, [bloque.get("formula"), bloque.get("explicacion")]):
            casos.append({"plantilla": texto, "valores": valores})
            donde.append(f"{unidad_id}: {texto}")
    for obtenido, lugar in zip(_correr_js(casos), donde):
        assert isinstance(obtenido, str) and not obtenido.startswith("ERROR"), f"{lugar}: {obtenido}"
        assert "[[" not in obtenido and "NaN" not in obtenido and "undefined" not in obtenido and "—" not in obtenido, f"{lugar}: {obtenido}"


def test_compgraph_local_derivatives_match_numeric() -> None:
    """Cada operación del widget grafo: su derivada local coincide con la numérica, y Python conoce las mismas."""
    from app.curriculum import OPS_GRAFO

    codigo = PRELUDIO + (STATIC_DIR / "tutor.js").read_text(encoding="utf-8") + """
const ops = window.TutorMat.opsGrafo, h = 1e-6, salida = {};
const puntos = [[0.7, 1.3], [-0.4, 2.1], [1.9, -0.8]];
for (const nombre of Object.keys(ops)) {
  const op = ops[nombre], k = 3;
  salida[nombre] = puntos.map(([a, b]) => {
    if (nombre === "ln") a = Math.abs(a) + 0.5;
    const d = op.d(a, b, k);
    const num = [(op.f(a + h, b, k) - op.f(a - h, b, k)) / (2 * h)];
    if (d.length === 2) num.push((op.f(a, b + h, k) - op.f(a, b - h, k)) / (2 * h));
    return [d, num];
  });
}
process.stdout.write(JSON.stringify(salida));
"""
    resultado = subprocess.run([NODE, "-e", codigo], capture_output=True, text=True, timeout=60, check=True)
    ops = json.loads(resultado.stdout)
    assert set(ops) == set(OPS_GRAFO), "las operaciones del widget y las que valida Python tienen que ser las mismas"
    for nombre, muestras in ops.items():
        for locales, numericas in muestras:
            assert len(locales) == OPS_GRAFO[nombre], nombre
            assert locales == pytest.approx(numericas, rel=1e-5, abs=1e-6), nombre


CALCULAR_SECUNDARIA = """
const bloques = JSON.parse(require("fs").readFileSync(0, "utf8"));
const T = window.TutorMat;
const salida = bloques.map(([tipo, b]) => {
  const v = {};
  (b.parametros || []).forEach(p => { v[p.nombre] = +p.valor; });
  try {
    const textos = [b.formula, b.explicacion];
    if (tipo === "geometria") {
      T.geoCalcular(b, v);
      (b.puntos || []).forEach(p => textos.push(p.etiqueta));
    } else if (tipo === "recta") {
      T.rectaCalcular(b, v);
      (b.puntos || []).concat(b.saltos || []).forEach(p => textos.push(p.etiqueta));
      if (b.zoom) textos.push(b.zoom.etiqueta);
      if (b.distancia) textos.push(b.distancia.etiqueta);
    } else if (b.modo === "dispersion") {
      Object.assign(v, T.regresion(b.puntos));
      if (b.prediccion !== undefined) v.pred = v.m * T.compilar(String(b.prediccion))(v) + v.b;
    } else if (b.modo === "azar") {
      Object.assign(v, { n: 10, exitos: 3, fr: 0.3, p: 0.5 });
    } else if (b.modo === "barras") {
      const f = b.frecuencias.map(x => T.compilar(String(x))(v));
      v.total = f.reduce((a, x) => a + x, 0);
      f.forEach((x, i) => { v["f" + i] = x; v["porc" + i] = x / v.total * 100; });
    } else {
      const r = T.estadResumen(b.datos);
      Object.keys(r).forEach(k => { if (typeof r[k] === "number") v[k] = r[k]; });
      Object.assign(v, { clases: 3, ancho: 1 });
    }
    return textos.filter(t => t !== undefined && t !== null).map(t => T.plantilla(String(t), v));
  } catch (e) { return ["ERROR: " + e.message]; }
});
process.stdout.write(JSON.stringify(salida));
"""


def _bloques_secundaria() -> list[tuple[str, str, dict[str, Any]]]:
    salida = []
    for tipo in ("geometria", "estadistica", "recta"):
        for unidad_id, bloque in _bloques(tipo):
            if tipo != "recta" or any(k in bloque for k in ("puntos", "saltos", "segmentos", "zoom", "distancia")):
                salida.append((unidad_id, tipo, bloque))
    return salida


def test_geometry_numberline_and_statistics_templates_render() -> None:
    """Las plantillas de esos widgets se llenan con lo que calcula el propio tutor.js."""
    bloques = _bloques_secundaria()
    assert bloques, "no hay bloques de geometría, recta numérica ni estadística"
    codigo = PRELUDIO + (STATIC_DIR / "tutor.js").read_text(encoding="utf-8") + CALCULAR_SECUNDARIA
    entrada = json.dumps([[tipo, bloque] for _, tipo, bloque in bloques])
    resultado = subprocess.run([NODE, "-e", codigo], input=entrada, capture_output=True, text=True, timeout=60, check=True)
    for (unidad_id, tipo, bloque), textos in zip(bloques, json.loads(resultado.stdout)):
        for texto in textos:
            lugar = f"{unidad_id} ({tipo} {bloque.get('titulo', '')}): {texto}"
            assert not texto.startswith("ERROR"), lugar
            assert "[[" not in texto and "NaN" not in texto and "undefined" not in texto, lugar
            if tipo != "estadistica":
                assert "—" not in texto, lugar


def _cuartiles(datos: list[float]) -> tuple[float, float]:
    import statistics

    v = sorted(datos)
    n = len(v)
    inferior, superior = v[: n // 2], v[(n + 1) // 2 :]
    return statistics.median(inferior or v), statistics.median(superior or v)


def test_statistics_summary_matches_python() -> None:
    import statistics

    conjuntos = [[2, 4, 4, 5, 7, 9, 10], [3, 1, 2], [5, 5, 5, 5], [1.5, 2.5, 10, 3, 3, 8, 7, 7, 2, 6], [42], [0, 100]]
    codigo = PRELUDIO + (STATIC_DIR / "tutor.js").read_text(encoding="utf-8") + """
const datos = JSON.parse(require("fs").readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(datos.map(d => window.TutorMat.estadResumen(d))));
"""
    resultado = subprocess.run([NODE, "-e", codigo], input=json.dumps(conjuntos), capture_output=True, text=True, timeout=60, check=True)
    for datos, r in zip(conjuntos, json.loads(resultado.stdout)):
        q1, q3 = _cuartiles(datos)
        assert r["media"] == pytest.approx(statistics.fmean(datos))
        assert r["mediana"] == pytest.approx(statistics.median(datos))
        assert r["varianza"] == pytest.approx(statistics.pvariance(datos))
        assert (r["q1"], r["q3"]) == pytest.approx((q1, q3))
        modas = statistics.multimode(datos)
        if len(modas) == 1 and datos.count(modas[0]) > 1:
            assert r["moda"] == modas[0]
        else:
            assert r["moda"] is None
