"""Unidades del temario: carga y validación de cada YAML.

Una unidad trae todo lo que necesita una clase: la idea en palabras simples,
bloques de teoría (texto, fórmulas explicadas por partes, gráficos animados,
ejemplos resueltos paso a paso), ejemplos de la vida y de una empresa, errores
comunes, un test de opción múltiple y ejercicios con números variables.

El formato completo está documentado en curriculum/README.md.
"""

from __future__ import annotations

import random
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from app.codigo import CodigoError, resaltar, trazar
from app.expresiones import (
    ExpressionError,
    evaluate,
    generate_values,
    names_in,
    render_template,
    template_names,
)
from app.respuestas import FORMATOS


class CurriculumError(ValueError):
    """Error de lectura o validación de una unidad del temario."""


MIN_QUESTIONS = 3
VALIDATION_SEEDS = range(8)
COLORES_FORMULA = {"a", "b", "c", "d"}

# Campos obligatorios de cada tipo de bloque de teoría.
BLOQUES: dict[str, tuple[str, ...]] = {
    "texto": ("texto",),
    "formula": ("latex", "partes"),
    "ejemplo_resuelto": ("enunciado", "pasos"),
    "grafico": ("funciones",),
    "fraccion": (),
    "venn": ("total", "a", "b", "ab"),
    "recta": (),
    "sumatoria": ("termino", "desde", "hasta"),
    "tabla": ("columnas", "filas"),
    "arbol": ("ramas",),
    "vectores": (),
    "distribucion": ("termino", "hasta"),
    "campo": (),
    "datos": ("datos",),
    "codigo": ("codigo",),
    "convolucion": (),
    "calor": ("filas",),
    "grafo": ("nodos",),
    "geometria": ("puntos",),
    "estadistica": (),
}

MODOS_VECTORES = {"suma", "escalar", "punto", "norma", "transformacion", "combinacion", "proyeccion"}
METODOS_DESCENSO = {"gd", "momentum", "adam", "sgd"}
# Bloque datos: qué expresiones usa cada modelo.
MODELOS_DATOS: dict[str, tuple[str, ...]] = {
    "ninguno": (),
    "lineal": ("b", "umbral", "lambda"),
    "knn": ("k",),
    "kmeans": ("k",),
    "corte": ("valor",),
    "polinomio": ("grado", "lambda", "max_grado", "pliegues", "pliegue"),
    "pca": ("angulo",),
    "red": ("ocultas", "capas", "tasa", "lambda", "lote", "pasos", "pasos_por_cuadro", "escala_inicial"),
}


def _fail(context: str, message: str) -> CurriculumError:
    return CurriculumError(f"{context}: {message}")


def _text(container: dict[str, Any], field: str, context: str) -> str:
    value = container.get(field)
    if not isinstance(value, str) or not value.strip():
        raise _fail(context, f"falta {field}.")
    return value


def _list(container: dict[str, Any], field: str, context: str, minimum: int = 1) -> list[Any]:
    value = container.get(field)
    if not isinstance(value, list) or len(value) < minimum:
        raise _fail(context, f"{field} tiene que ser una lista con al menos {minimum} elemento(s).")
    return value


def _text_list(container: dict[str, Any], field: str, context: str) -> list[str]:
    """Una lista de textos. Un «Título: explicación» sin comillas YAML lo lee como objeto."""
    items = _list(container, field, context)
    for item in items:
        if not isinstance(item, str):
            raise _fail(context, f"{field} tiene un elemento que no es texto: {item!r}. Si tiene «: », ponelo entre comillas.")
    return items


# ------------------------------------------------------------------ bloques


def _validate_params(block: dict[str, Any], context: str) -> set[str]:
    params = block.get("parametros") or []
    if not isinstance(params, list):
        raise _fail(context, "parametros tiene que ser una lista.")
    param_names = set()
    for param in params:
        if not isinstance(param, dict):
            raise _fail(context, "cada parámetro tiene que ser un objeto.")
        name = _text(param, "nombre", context)
        if name in ("e", "pi"):
            raise _fail(context, f"el parámetro {name!r} choca con la constante {name}; usá otro nombre.")
        for field in ("min", "max", "valor"):
            if not isinstance(param.get(field), (int, float)):
                raise _fail(context, f"el parámetro {name} necesita {field} numérico.")
        if not param["min"] <= param["valor"] <= param["max"]:
            raise _fail(context, f"el valor inicial de {name} está fuera del rango.")
        param_names.add(name)
    animated = block.get("animar")
    if animated is not None and animated not in param_names:
        raise _fail(context, f"animar usa {animated!r}, que no es un parámetro.")
    return param_names


def _check_widget_expression(expression: Any, allowed: set[str], context: str, what: str) -> None:
    try:
        unknown = names_in(str(expression).replace("^", "**")) - allowed
    except ExpressionError as exc:
        raise _fail(context, f"{what} {expression!r} está mal escrito.") from exc
    if unknown:
        raise _fail(context, f"{what} {expression!r} usa {sorted(unknown)} sin definir.")


def _validate_graph(block: dict[str, Any], context: str) -> None:
    param_names = _validate_params(block, context)
    n_functions = len(block.get("funciones") or [])
    computed: set[str] = set()
    for key, fields, results in (
        ("area", ("desde", "hasta"), {"area"}),
        ("rectangulos", ("desde", "hasta", "n"), {"suma"}),
        ("muestras", ("desde", "hasta", "n"), {"separacion"}),
        ("tangente", ("en",), {"pendiente", "fa"}),
    ):
        extra = block.get(key)
        if extra is None:
            continue
        if not isinstance(extra, dict):
            raise _fail(context, f"{key} tiene que ser un objeto.")
        if not 0 <= int(extra.get("funcion", 0)) < max(n_functions, 1):
            raise _fail(context, f"{key} usa una función que no existe.")
        for field in fields + (("h",) if key == "tangente" and "h" in extra else ()):
            if field not in extra:
                raise _fail(context, f"{key} necesita {field}.")
            _check_widget_expression(extra[field], param_names, context, f"{key}.{field}")
        computed |= results
    param_names = param_names | computed

    allowed = param_names | {"x"}
    for function in _list(block, "funciones", context):
        if not isinstance(function, dict):
            raise _fail(context, "cada función tiene que ser un objeto con expr.")
        expression = _text(function, "expr", context)
        try:
            # El gráfico usa ^ para potencias, como en la calculadora.
            unknown = names_in(expression.replace("^", "**")) - allowed
        except ExpressionError as exc:
            raise _fail(context, f"la función {expression!r} está mal escrita.") from exc
        if unknown:
            raise _fail(context, f"la función {expression!r} usa {sorted(unknown)} sin definir.")
        for field in ("desde", "hasta"):
            if field in function:
                _check_widget_expression(function[field], param_names, context, f"funciones.{field}")
    for point in block.get("puntos") or []:
        for coordinate in ("x", "y"):
            expression = str(point.get(coordinate, ""))
            try:
                unknown = names_in(expression.replace("^", "**")) - param_names
            except ExpressionError as exc:
                raise _fail(context, f"el punto {expression!r} está mal escrito.") from exc
            if unknown:
                raise _fail(context, f"el punto usa {sorted(unknown)} sin definir.")


def _validate_field(block: dict[str, Any], context: str) -> None:
    """Bloque campo: una función f(x, y) con mapa de calor, curvas de nivel y extras."""
    params = _validate_params(block, context)
    if not block.get("expr") and not block.get("nube"):
        raise _fail(context, "el bloque campo necesita expr (la función de x e y) o nube.")
    for key in ("expr", "restriccion"):
        if key in block:
            _check_widget_expression(block[key], params | {"x", "y"}, context, key)
    for key in ("x", "y", "z"):
        rango = block.get(key)
        if rango is not None and not (isinstance(rango, list) and len(rango) == 2 and all(isinstance(v, (int, float)) for v in rango) and rango[0] < rango[1]):
            raise _fail(context, f"{key} tiene que ser [mínimo, máximo].")
    punto = block.get("punto")
    if punto is not None:
        if not isinstance(punto, dict) or "x" not in punto or "y" not in punto:
            raise _fail(context, "punto necesita x e y.")
        for key in ("x", "y"):
            _check_widget_expression(punto[key], params, context, f"punto.{key}")
    for key in ("gradiente", "direccion", "corte"):
        if key in block and punto is None:
            raise _fail(context, f"{key} necesita un punto.")
    if "direccion" in block:
        _check_widget_expression(block["direccion"], params, context, "direccion")
    if block.get("corte") not in (None, "x", "y"):
        raise _fail(context, "corte tiene que ser x o y.")
    descensos = block.get("descenso")
    if descensos is not None:
        if not block.get("expr"):
            raise _fail(context, "descenso necesita expr.")
        for descenso in descensos if isinstance(descensos, list) else [descensos]:
            if not isinstance(descenso, dict) or not isinstance(descenso.get("inicio"), list) or len(descenso["inicio"]) != 2 or "eta" not in descenso:
                raise _fail(context, "cada descenso necesita inicio [x, y] y eta.")
            if descenso.get("metodo", "gd") not in METODOS_DESCENSO:
                raise _fail(context, f"metodo de descenso desconocido; usá {sorted(METODOS_DESCENSO)}.")
            for valor in [*descenso["inicio"], *(descenso[k] for k in ("eta", "pasos", "beta", "ruido") if k in descenso)]:
                _check_widget_expression(valor, params, context, "descenso")
    region = block.get("region")
    if region is not None:
        if not isinstance(region, dict) or not all(isinstance(region.get(k), list) and len(region[k]) == 2 for k in ("x", "y")):
            raise _fail(context, "region necesita x: [desde, hasta] e y: [desde, hasta].")
        for valor in [*region["x"], *region["y"], region.get("n", 4)]:
            _check_widget_expression(valor, params, context, "region")
    nube = block.get("nube")
    if nube is not None:
        if not isinstance(nube, dict):
            raise _fail(context, "nube tiene que ser un objeto.")
        for key in ("n", "rho", "sx", "sy", "mx", "my"):
            if key in nube:
                _check_widget_expression(nube[key], params, context, f"nube.{key}")


def _validate_data(block: dict[str, Any], context: str) -> None:
    """Bloque datos: puntos (grupos normales o una función con ruido) y un modelo de ML encima."""
    params = _validate_params(block, context)
    data = block["datos"]
    if not isinstance(data, dict):
        raise _fail(context, "datos tiene que ser un objeto.")
    model = block.get("modelo") or {}
    if not isinstance(model, dict):
        raise _fail(context, "modelo tiene que ser un objeto con tipo.")
    kind = model.get("tipo", "ninguno")
    if kind not in MODELOS_DATOS:
        raise _fail(context, f"modelo desconocido {kind!r}; usá {sorted(MODELOS_DATOS)}.")
    for key in ("x", "y"):
        rango = block.get(key)
        if rango is not None and not (isinstance(rango, list) and len(rango) == 2 and all(isinstance(v, (int, float)) for v in rango) and rango[0] < rango[1]):
            raise _fail(context, f"{key} tiene que ser [mínimo, máximo].")
    if kind == "polinomio":
        if "funcion" not in data:
            raise _fail(context, "el modelo polinomio necesita datos.funcion (la función verdadera, en x).")
        _check_widget_expression(data["funcion"], params | {"x"}, context, "datos.funcion")
        for key in ("n", "n_prueba", "ruido", "desde", "hasta"):
            if key in data:
                _check_widget_expression(data[key], params, context, f"datos.{key}")
    else:
        groups = data.get("grupos") or []
        points = data.get("puntos") or []
        shape = data.get("forma")
        if shape is not None and shape not in ("xor", "circulos", "espiral", "lunas"):
            raise _fail(context, "datos.forma tiene que ser xor, circulos, espiral o lunas.")
        if not groups and not points and not shape:
            raise _fail(context, "datos necesita grupos (nubes normales), puntos ([x, y, clase]) o una forma.")
        for key in ("n", "ruido"):
            if shape and key in data:
                _check_widget_expression(data[key], params, context, f"datos.{key}")
        for group in groups:
            if not isinstance(group, dict):
                raise _fail(context, "cada grupo tiene que ser un objeto {n, mx, my, sx, sy, rho, clase}.")
            for key in ("n", "mx", "my", "sx", "sy", "rho"):
                if key in group:
                    _check_widget_expression(group[key], params, context, f"grupos.{key}")
        for point in points:
            if not (isinstance(point, list) and len(point) in (2, 3) and all(isinstance(v, (int, float)) for v in point)):
                raise _fail(context, "cada punto tiene que ser [x, y] o [x, y, clase].")
        if "prueba" in data:
            _check_widget_expression(data["prueba"], params, context, "datos.prueba")
    for key in MODELOS_DATOS[kind]:
        if key in model:
            _check_widget_expression(model[key], params, context, f"modelo.{key}")
    for key in ("w", "consulta"):
        if key in model:
            pair = model[key]
            if not (isinstance(pair, list) and len(pair) == 2):
                raise _fail(context, f"modelo.{key} tiene que ser una lista de dos expresiones.")
            for value in pair:
                _check_widget_expression(value, params, context, f"modelo.{key}")
    if kind == "lineal" and "w" not in model:
        raise _fail(context, "el modelo lineal necesita w: [w1, w2] y b.")
    if model.get("ajustar") not in (None, "logistica", "svm", "perceptron"):
        raise _fail(context, "ajustar tiene que ser logistica, svm o perceptron.")
    if kind == "red":
        activation = model.get("activacion", "relu")
        if activation not in ("lineal", "relu", "tanh", "sigmoide"):
            _check_widget_expression(activation, params, context, "modelo.activacion")
        if model.get("optimizador", "adam") not in ("adam", "gd"):
            raise _fail(context, "el optimizador de la red tiene que ser adam o gd.")
    if kind == "corte" and model.get("eje", "x") not in ("x", "y"):
        raise _fail(context, "el eje del corte tiene que ser x o y.")
    if kind == "corte" and model.get("criterio", "gini") not in ("gini", "entropia"):
        raise _fail(context, "el criterio del corte tiene que ser gini o entropia.")


def _prepare_code(block: dict[str, Any], context: str) -> None:
    """Colorea el código y lo ejecuta una vez para el modo paso a paso."""
    code = block["codigo"]
    if not isinstance(code, str):
        raise _fail(context, "codigo tiene que ser un texto (usá codigo: | y el programa debajo).")
    block["lineas"] = resaltar(code)
    if block.get("paso_a_paso", True) is False:
        return
    if "traza" in block:
        return  # ya preparado (la unidad se valida una vez y queda en caché)
    try:
        trace = trazar(code)
    except CodigoError as exc:
        raise _fail(context, str(exc)) from exc
    if trace["truncado"]:
        raise _fail(context, "el programa tiene demasiados pasos para mostrarlo de a uno; acortalo.")
    if trace["error"] and not block.get("muestra_error"):
        raise _fail(context, f"el programa terminó con un error: {trace['error']}. Si es a propósito, poné muestra_error: true.")
    if block.get("muestra_error") and not trace["error"]:
        raise _fail(context, "muestra_error: true, pero el programa no da ningún error.")
    block["traza"] = trace


IMAGENES_CONV = {"cruz", "cuadrado", "diagonal", "siete", "borde"}
NUCLEOS_CONV = {"identidad", "desenfoque", "bordes_verticales", "bordes_horizontales", "realce", "laplaciano", "diagonal"}


def _check_matrix(matrix: Any, params: set[str], context: str, what: str, square: bool = False) -> None:
    if not (isinstance(matrix, list) and matrix and all(isinstance(row, list) and len(row) == len(matrix[0]) and row for row in matrix)):
        raise _fail(context, f"{what} tiene que ser una lista de filas del mismo largo.")
    if square and len(matrix) != len(matrix[0]):
        raise _fail(context, f"{what} tiene que ser cuadrado.")
    for row in matrix:
        for value in row:
            if not isinstance(value, (int, float)):
                _check_widget_expression(value, params, context, what)


def _validate_convolution(block: dict[str, Any], context: str) -> None:
    params = _validate_params(block, context)
    mode = block.get("modo", "convolucion")
    if mode not in ("convolucion", "maxpool", "promedio"):
        raise _fail(context, "modo tiene que ser convolucion, maxpool o promedio.")
    image = block.get("imagen", "cruz")
    if isinstance(image, str):
        if image not in IMAGENES_CONV:
            raise _fail(context, f"imagen desconocida; usá {sorted(IMAGENES_CONV)} o una lista de filas.")
    else:
        rows = [[int(c) for c in row] if isinstance(row, str) and row.isdigit() else row for row in image] if isinstance(image, list) else image
        _check_matrix(rows, set(), context, "imagen")
        if len(rows) > 12 or len(rows[0]) > 12:
            raise _fail(context, "la imagen puede tener como mucho 12 × 12.")
    kernels = block.get("nucleos") or ([block["nucleo"]] if "nucleo" in block else [])
    for kernel in kernels:
        if isinstance(kernel, str):
            if kernel not in NUCLEOS_CONV:
                raise _fail(context, f"núcleo desconocido; usá {sorted(NUCLEOS_CONV)} o una matriz.")
        else:
            _check_matrix(kernel, params, context, "el núcleo", square=True)
    for key in ("paso", "relleno", "tam", "cual"):
        if key in block and not isinstance(block[key], (int, float)):
            _check_widget_expression(block[key], params, context, key)


def _validate_heatmap(block: dict[str, Any], context: str) -> None:
    params = _validate_params(block, context)
    rows = _list(block, "filas", context)
    cols = block.get("columnas") or rows
    if "consultas" in block:
        queries = block["consultas"]
        keys = block.get("claves") or queries
        _check_matrix(queries, params, context, "consultas")
        _check_matrix(keys, params, context, "claves")
        if len(queries) != len(rows) or len(keys) != len(cols) or len(queries[0]) != len(keys[0]):
            raise _fail(context, "hace falta una consulta por fila y una clave por columna, del mismo largo.")
        if "valores" in block:
            _check_matrix(block["valores"], params, context, "valores")
            if len(block["valores"]) != len(cols):
                raise _fail(context, "hace falta un vector de valores por columna.")
    elif "matriz" in block:
        _check_matrix(block["matriz"], params, context, "matriz")
        if len(block["matriz"]) != len(rows) or len(block["matriz"][0]) != len(cols):
            raise _fail(context, "la matriz tiene que tener una fila por cada fila y una columna por cada columna.")
    else:
        raise _fail(context, "el mapa de calor necesita consultas (y claves) o una matriz.")
    if block.get("mascara") not in (None, "causal"):
        raise _fail(context, "la única máscara disponible es causal.")
    if "temperatura" in block and not isinstance(block["temperatura"], (int, float)):
        _check_widget_expression(block["temperatura"], params, context, "temperatura")


# Bloque grafo: operaciones del grafo de cómputo y cuántas entradas lleva cada una.
OPS_GRAFO = {
    "suma": 2, "resta": 2, "mul": 2, "div": 2,
    "neg": 1, "cuadrado": 1, "pot": 1, "exp": 1, "ln": 1, "tanh": 1, "relu": 1, "sigmoide": 1,
}


def _validate_compgraph(block: dict[str, Any], context: str) -> None:
    params = _validate_params(block, context)
    seen: set[str] = set()
    for node in _list(block, "nodos", context):
        if not isinstance(node, dict):
            raise _fail(context, "cada nodo del grafo tiene que ser un objeto.")
        node_id = _text(node, "id", context)
        if not node_id.isidentifier() or node_id in seen:
            raise _fail(context, f"el id de nodo {node_id!r} tiene que ser un nombre simple y no repetirse.")
        for coord in ("x", "y"):
            if not isinstance(node.get(coord), (int, float)):
                raise _fail(context, f"el nodo {node_id} necesita {coord} (columna y fila).")
        op = node.get("op")
        if op is None:
            if "valor" not in node:
                raise _fail(context, f"el nodo {node_id} no tiene op: necesita un valor.")
            if not isinstance(node["valor"], (int, float)):
                _check_widget_expression(node["valor"], params, context, f"el valor de {node_id}")
        else:
            if op not in OPS_GRAFO:
                raise _fail(context, f"operación desconocida {op!r}; usá {sorted(OPS_GRAFO)}.")
            inputs = node.get("entradas")
            if not isinstance(inputs, list) or len(inputs) != OPS_GRAFO[op]:
                raise _fail(context, f"el nodo {node_id} ({op}) necesita {OPS_GRAFO[op]} entrada(s).")
            for name in inputs:
                if name not in seen:
                    raise _fail(context, f"el nodo {node_id} usa {name!r}, que tiene que estar definido antes.")
            if op == "pot" and not isinstance(node.get("exponente"), (int, float)):
                raise _fail(context, f"el nodo {node_id} (pot) necesita un exponente numérico.")
        seen.add(node_id)
    if block.get("salida") is not None and block["salida"] not in seen:
        raise _fail(context, "salida tiene que ser el id de un nodo.")



# ------------------------------------------- geometría, recta y estadística

FIGURAS_GEO = {
    "poligono": ("vertices",), "segmento": ("de", "a"), "vector": ("de", "a"), "recta": ("por",),
    "semirrecta": ("desde", "hacia"), "paralela": ("a", "por"), "perpendicular": ("a", "por"),
    "mediatriz": ("de",), "bisectriz": ("vertices",), "circulo": ("centro",), "angulo": ("vertices",),
    "cuadrado": ("lado",), "imagen": ("de",), "punto_medio": ("de", "id"),
}
ID_PUNTO = re.compile(r"^[A-Z][A-Za-z0-9]*$")
MODOS_ESTADISTICA = {"puntos", "caja", "histograma", "barras", "dispersion", "azar"}
EXPERIMENTOS = {"moneda": ["cara", "ceca"], "dado": [str(k) for k in range(1, 7)], "dos_dados": [str(k) for k in range(2, 13)]}


def _pair_of_numbers(value: Any, context: str, what: str) -> None:
    if not (isinstance(value, list) and len(value) == 2 and all(isinstance(v, (int, float)) for v in value) and value[0] < value[1]):
        raise _fail(context, f"{what} tiene que ser [mínimo, máximo].")


def _validate_geometry(block: dict[str, Any], context: str) -> None:
    params = _validate_params(block, context)
    for axis in ("x", "y"):
        if axis in block:
            _pair_of_numbers(block[axis], context, axis)
    allowed = set(params)
    points: set[str] = set()

    def new_point(pid: Any) -> None:
        if not isinstance(pid, str) or not ID_PUNTO.match(pid):
            raise _fail(context, f"el punto {pid!r} tiene que llamarse con mayúscula (A, B1, O).")
        if pid in points:
            raise _fail(context, f"el punto {pid} está repetido.")
        points.add(pid)
        allowed.update({f"{pid}_x", f"{pid}_y"})

    def known(pid: Any, what: str) -> None:
        if pid not in points:
            raise _fail(context, f"{what} usa el punto {pid!r}, que no está definido antes.")

    for point in _list(block, "puntos", context):
        if not isinstance(point, dict) or "x" not in point or "y" not in point:
            raise _fail(context, "cada punto necesita id, x e y.")
        for axis in ("x", "y"):
            _check_widget_expression(point[axis], allowed, context, f"la coordenada {axis} de {point.get('id')}")
        new_point(point.get("id"))
    for figure in block.get("figuras") or []:
        kind = figure.get("tipo") if isinstance(figure, dict) else None
        if kind not in FIGURAS_GEO:
            raise _fail(context, f"figura desconocida {kind!r}; usá {sorted(FIGURAS_GEO)}.")
        for field in FIGURAS_GEO[kind]:
            if field not in figure:
                raise _fail(context, f"la figura {kind} necesita {field}.")
        refs: list[Any] = []
        for field in ("vertices", "de", "por", "lado", "a"):
            value = figure.get(field)
            if field == "por" and kind in ("paralela", "perpendicular"):
                refs.append(value)
            elif field == "a" and kind in ("paralela", "perpendicular"):
                refs.extend(value if isinstance(value, list) else [value])
            elif isinstance(value, list):
                refs.extend(value)
            elif value is not None:
                refs.append(value)
        for field in ("desde", "hacia", "centro", "pasa", "afuera"):
            if field in figure:
                refs.append(figure[field])
        for ref in refs:
            known(ref, kind)
        if kind in ("angulo", "bisectriz") and len(figure["vertices"]) != 3:
            raise _fail(context, f"{kind} necesita tres vértices: [B, A, C] es el ángulo en A.")
        if kind == "poligono" and len(figure["vertices"]) < 3:
            raise _fail(context, "un polígono necesita al menos tres vértices.")
        if kind in ("recta", "mediatriz", "cuadrado") and len(figure.get("por") or figure.get("de") or figure.get("lado")) != 2:
            raise _fail(context, f"{kind} necesita dos puntos.")
        if kind == "circulo":
            if "radio" in figure:
                _check_widget_expression(figure["radio"], allowed, context, "el radio")
            elif "pasa" not in figure:
                raise _fail(context, "el círculo necesita radio o pasa.")
        if color := figure.get("color"):
            if color not in COLORES_FORMULA:
                raise _fail(context, f"color {color!r} no existe; usá a, b, c o d.")
        if kind == "imagen":
            moves = [k for k in ("traslacion", "rotacion", "simetria", "homotecia") if k in figure]
            if len(moves) != 1:
                raise _fail(context, "una imagen necesita exactamente una de traslacion, rotacion, simetria u homotecia.")
            move = figure[moves[0]]
            if moves[0] == "traslacion":
                if not (isinstance(move, list) and len(move) == 2):
                    raise _fail(context, "traslacion tiene que ser [dx, dy].")
                for value in move:
                    _check_widget_expression(value, allowed, context, "la traslación")
            elif moves[0] == "rotacion":
                known(move.get("centro"), "la rotación")
                _check_widget_expression(move.get("angulo"), allowed, context, "el ángulo de la rotación")
            elif moves[0] == "homotecia":
                known(move.get("centro"), "la homotecia")
                _check_widget_expression(move.get("razon"), allowed, context, "la razón de la homotecia")
            elif "centro" in move:
                known(move["centro"], "la simetría")
            else:
                axis = move.get("eje")
                if not (isinstance(axis, list) and len(axis) == 2):
                    raise _fail(context, "la simetría necesita eje: [P, Q] o centro: O.")
                for ref in axis:
                    known(ref, "la simetría")
            for pid in figure["de"]:
                new_point(pid + figure.get("sufijo", "p"))
        if kind == "punto_medio":
            new_point(figure["id"])


def _validate_number_line(block: dict[str, Any], context: str) -> None:
    params = _validate_params(block, context)
    for field in ("min", "max", "marcas", "division"):
        if field in block:
            _check_widget_expression(block[field], params, context, field)
    for point in block.get("puntos") or []:
        _check_widget_expression(point.get("x"), params, context, "un punto")
    for item in (block.get("saltos") or []) + (block.get("segmentos") or []) + ([block["distancia"]] if "distancia" in block else []):
        for field in ("desde", "hasta"):
            _check_widget_expression(item.get(field), params, context, field)
    if "zoom" in block:
        zoom = block["zoom"]
        for field in ("objetivo", "nivel"):
            _check_widget_expression(zoom.get(field), params, context, f"zoom.{field}")


def _validate_statistics(block: dict[str, Any], context: str) -> None:
    params = _validate_params(block, context)
    mode = block.get("modo", "puntos")
    if mode not in MODOS_ESTADISTICA:
        raise _fail(context, f"modo desconocido; usá {sorted(MODOS_ESTADISTICA)}.")
    if mode in ("puntos", "caja", "histograma"):
        data = block.get("datos")
        if not (isinstance(data, list) and data and all(isinstance(v, (int, float)) for v in data)):
            raise _fail(context, "datos tiene que ser una lista de números.")
        if "x" in block:
            _pair_of_numbers(block["x"], context, "x")
        for field in ("ancho", "desde"):
            if field in block:
                _check_widget_expression(block[field], params, context, field)
    elif mode == "barras":
        categories, freqs = block.get("categorias"), block.get("frecuencias")
        if not (isinstance(categories, list) and isinstance(freqs, list) and categories and len(categories) == len(freqs)):
            raise _fail(context, "barras necesita categorias y frecuencias del mismo largo.")
        for value in freqs:
            _check_widget_expression(value, params, context, "una frecuencia")
    elif mode == "dispersion":
        _pair_of_numbers(block.get("x"), context, "x")
        _pair_of_numbers(block.get("y"), context, "y")
        points = block.get("puntos")
        if not (isinstance(points, list) and len(points) >= 2 and all(isinstance(p, list) and len(p) == 2 for p in points)):
            raise _fail(context, "dispersion necesita puntos: [[x, y], ...] (al menos dos).")
        if "prediccion" in block:
            _check_widget_expression(block["prediccion"], params, context, "prediccion")
    else:
        experiment = block.get("experimento")
        if experiment == "bolsa":
            bag = block.get("bolsa")
            if not (isinstance(bag, list) and bag and all(isinstance(b, dict) and b.get("nombre") and isinstance(b.get("cantidad"), int) and b["cantidad"] > 0 for b in bag)):
                raise _fail(context, "bolsa tiene que ser una lista de {nombre, cantidad}.")
            outcomes = [str(b["nombre"]) for b in bag]
        elif experiment in EXPERIMENTOS:
            outcomes = EXPERIMENTOS[experiment]
        else:
            raise _fail(context, "experimento tiene que ser moneda, dado, dos_dados o bolsa.")
        for outcome in block.get("suceso") or []:
            if str(outcome) not in outcomes:
                raise _fail(context, f"el suceso usa {outcome!r}, que no es un resultado posible ({outcomes}).")


def _validate_block(block: Any, context: str) -> None:
    if not isinstance(block, dict):
        raise _fail(context, "cada bloque tiene que ser un objeto.")
    kind = block.get("tipo")
    if kind not in BLOQUES:
        raise _fail(context, f"tipo de bloque desconocido: {kind!r}.")
    for field in BLOQUES[kind]:
        if field not in block or block[field] in (None, "", []):
            raise _fail(context, f"el bloque {kind} necesita {field}.")

    if kind == "codigo":
        _prepare_code(block, context)
    elif kind == "formula":
        for part in _list(block, "partes", context):
            if not isinstance(part, dict):
                raise _fail(context, "cada parte de la fórmula tiene que ser un objeto.")
            _text(part, "simbolo", context)
            _text(part, "significado", context)
            color = part.get("color")
            if color is not None and color not in COLORES_FORMULA:
                raise _fail(context, f"color {color!r} no existe; usá a, b, c o d.")
    elif kind == "ejemplo_resuelto":
        for step in _list(block, "pasos", context):
            if not isinstance(step, dict) or not (step.get("texto") or step.get("formula")):
                raise _fail(context, "cada paso necesita texto o fórmula.")
    elif kind == "grafico":
        _validate_graph(block, context)
    elif kind == "campo":
        _validate_field(block, context)
    elif kind == "datos":
        _validate_data(block, context)
    elif kind == "venn":
        a, b, ab, total = (block[k] for k in ("a", "b", "ab", "total"))
        if not all(isinstance(v, int) and v >= 0 for v in (a, b, ab, total)):
            raise _fail(context, "los conteos del diagrama tienen que ser enteros no negativos.")
        if ab > min(a, b) or a + b - ab > total:
            raise _fail(context, "los conteos del diagrama no son consistentes.")
    elif kind == "sumatoria":
        try:
            unknown = names_in(str(block["termino"]).replace("^", "**")) - {"k"}
        except ExpressionError as exc:
            raise _fail(context, "el término de la sumatoria está mal escrito.") from exc
        if unknown:
            raise _fail(context, "el término de la sumatoria solo puede usar k.")
    elif kind == "tabla":
        columns = _list(block, "columnas", context)
        for row in _list(block, "filas", context):
            if not isinstance(row, list) or len(row) != len(columns):
                raise _fail(context, "cada fila de la tabla tiene que tener una celda por columna.")
    elif kind == "vectores":
        if block.get("modo", "suma") not in MODOS_VECTORES:
            raise _fail(context, f"modo de vectores desconocido; usá {sorted(MODOS_VECTORES)}.")
        for field in ("u", "v", "x", "objetivo"):
            value = block.get(field)
            if value is not None and not (isinstance(value, list) and len(value) == 2 and all(isinstance(c, (int, float)) for c in value)):
                raise _fail(context, f"{field} tiene que ser una lista de dos números.")
        matrix = block.get("matriz")
        if matrix is not None and not (
            isinstance(matrix, list) and len(matrix) == 2
            and all(isinstance(row, list) and len(row) == 2 and all(isinstance(c, (int, float)) for c in row) for row in matrix)
        ):
            raise _fail(context, "matriz tiene que ser [[a, b], [c, d]].")
    elif kind == "distribucion":
        param_names = _validate_params(block, context)
        _check_widget_expression(block["termino"], param_names | {"k"}, context, "el término")
        for field in ("desde", "hasta", "acumulada"):
            if field in block:
                _check_widget_expression(block[field], param_names, context, field)
    elif kind == "convolucion":
        _validate_convolution(block, context)
    elif kind == "calor":
        _validate_heatmap(block, context)
    elif kind == "grafo":
        _validate_compgraph(block, context)
    elif kind == "geometria":
        _validate_geometry(block, context)
    elif kind == "estadistica":
        _validate_statistics(block, context)
    elif kind == "recta" and any(k in block for k in ("puntos", "saltos", "segmentos", "zoom", "distancia")):
        _validate_number_line(block, context)
    elif kind == "arbol":
        for branch in _list(block, "ramas", context):
            if not isinstance(branch, dict) or "p" not in branch or "etiqueta" not in branch:
                raise _fail(context, "cada rama del árbol necesita etiqueta y p.")


# --------------------------------------------------------------- preguntas


def _validate_question(question: Any, context: str) -> None:
    if not isinstance(question, dict):
        raise _fail(context, "tiene que ser un objeto.")
    _text(question, "id", context)
    _text(question, "pregunta", context)
    options = _list(question, "opciones", context, minimum=2)
    option_ids = []
    for option in options:
        if not isinstance(option, dict) or option.get("id") is None or not option.get("texto"):
            raise _fail(context, "cada opción necesita id y texto.")
        option_ids.append(option["id"])
    if len(set(option_ids)) != len(option_ids):
        raise _fail(context, "hay opciones con el mismo id.")
    if question.get("respuesta_correcta") not in option_ids:
        raise _fail(context, "tiene que señalar una respuesta_correcta presente en las opciones.")
    _text(question, "explicacion_respuesta", context)


# --------------------------------------------------------------- ejercicios


def _exercise_texts(exercise: dict[str, Any]) -> list[str]:
    texts = [exercise.get("enunciado", ""), exercise.get("paso_clave", "")]
    texts += [hint for hint in exercise.get("pistas") or [] if isinstance(hint, str)]
    for step in exercise.get("solucion") or []:
        if isinstance(step, dict):
            texts += [step.get("texto", ""), step.get("formula", "")]
    for answer in exercise.get("respuestas") or []:
        if isinstance(answer, dict):
            texts.append(answer.get("etiqueta", ""))
    return [text for text in texts if isinstance(text, str)]


def _validate_exercise(exercise: Any, context: str, single_answer: bool = False) -> None:
    if not isinstance(exercise, dict):
        raise _fail(context, "tiene que ser un objeto.")
    _text(exercise, "id", context)
    _text(exercise, "enunciado", context)
    _text(exercise, "paso_clave", context)
    _list(exercise, "pistas", context)
    for step in _list(exercise, "solucion", context):
        if not isinstance(step, dict) or not (step.get("texto") or step.get("formula")):
            raise _fail(context, "cada paso de la solución necesita texto o fórmula.")
    answers = _list(exercise, "respuestas", context)
    if single_answer and len(answers) != 1:
        raise _fail(context, "un ejercicio en papel tiene una sola respuesta final.")

    params = exercise.get("parametros") or {}
    derived = exercise.get("derivados") or {}
    if not isinstance(params, dict) or not isinstance(derived, dict):
        raise _fail(context, "parametros y derivados tienen que ser objetos.")
    known = set(params) | set(derived)

    names: list[str] = []
    for answer in answers:
        if not isinstance(answer, dict):
            raise _fail(context, "cada respuesta tiene que ser un objeto.")
        expression = _text(answer, "expr", context)
        fmt = answer.get("formato", "numero")
        if fmt not in FORMATOS:
            raise _fail(context, f"formato de respuesta desconocido: {fmt!r}.")
        if fmt == "opcion" and not isinstance(answer.get("opciones"), list):
            raise _fail(context, "una respuesta de tipo opcion necesita la lista de opciones.")
        names.append(answer.get("nombre", f"r{len(names)}"))
        try:
            unknown = names_in(expression) - known
        except ExpressionError as exc:
            raise _fail(context, str(exc)) from exc
        if unknown:
            raise _fail(context, f"la respuesta usa {sorted(unknown)} sin definir.")
    if len(set(names)) != len(names):
        raise _fail(context, "dos respuestas tienen el mismo nombre.")

    for text in _exercise_texts(exercise):
        try:
            unknown = template_names(text) - known
        except ExpressionError as exc:
            raise _fail(context, f"plantilla mal escrita en {text!r}: {exc}") from exc
        if unknown:
            raise _fail(context, f"la plantilla usa {sorted(unknown)} sin definir: {text!r}")

    # Sorteamos varias veces para detectar divisiones por cero o condiciones imposibles.
    for seed in VALIDATION_SEEDS:
        try:
            values = generate_values(
                params, derived, exercise.get("condicion"), random.Random(seed)
            )
            for text in _exercise_texts(exercise):
                render_template(text, values)
        except ExpressionError as exc:
            raise _fail(context, f"no se pudo generar el ejercicio: {exc}") from exc
        for answer in answers:
            try:
                value = evaluate(answer["expr"], values)
            except ExpressionError as exc:
                raise _fail(context, f"la respuesta no se pudo calcular: {exc}") from exc
            fmt = answer.get("formato", "numero")
            if fmt == "opcion":
                if value not in answer["opciones"]:
                    raise _fail(context, f"la respuesta {value!r} no está entre las opciones.")
            elif isinstance(value, (bool, str)):
                raise _fail(context, "una respuesta numérica dio un texto.")


# ------------------------------------------------------------------ unidad


def _check_no_empty_values(node: Any, path: str) -> None:
    """Un valor vacío casi siempre es un texto cortado por una coma sin comillas."""
    if isinstance(node, dict):
        for key, value in node.items():
            if value is None:
                raise CurriculumError(
                    f"{path}.{key} está vacío. Si es un texto con comas dentro de {{...}}, "
                    "ponelo entre comillas simples."
                )
            _check_no_empty_values(value, f"{path}.{key}")
    elif isinstance(node, list):
        for index, item in enumerate(node):
            if item is None:
                raise CurriculumError(f"{path}[{index}] está vacío.")
            _check_no_empty_values(item, f"{path}[{index}]")


def validate_unit(unit: Any, source: str = "unidad") -> dict[str, Any]:
    if not isinstance(unit, dict):
        raise CurriculumError("La unidad tiene que ser un objeto YAML.")
    _check_no_empty_values(unit, str(unit.get("id") or source))
    context = f"{source}"
    for field in ("id", "titulo", "intuicion"):
        _text(unit, field, context)
    context = unit["id"]
    _text_list(unit, "objetivos", context)
    for index, block in enumerate(_list(unit, "bloques", context)):
        _validate_block(block, f"{context} · bloques[{index}]")
    for field in ("ejemplo_vida", "ejemplo_empresa"):
        example = unit.get(field)
        if not isinstance(example, dict):
            raise _fail(context, f"falta {field}.")
        _text(example, "titulo", f"{context} · {field}")
        _text(example, "texto", f"{context} · {field}")
    for error in _list(unit, "errores_comunes", context):
        if not isinstance(error, dict):
            raise _fail(context, "cada error común tiene que ser un objeto.")
        _text(error, "error", f"{context} · errores_comunes")
        _text(error, "correccion", f"{context} · errores_comunes")
    _text_list(unit, "resumen", context)

    ids: set[str] = set()
    questions = _list(unit, "items_opcion_multiple", context, minimum=MIN_QUESTIONS)
    for index, question in enumerate(questions):
        _validate_question(question, f"{context} · items_opcion_multiple[{index}]")
        ids.add(question["id"])
    if len(ids) != len(questions):
        raise _fail(context, "hay preguntas con ids repetidos.")

    exercise_ids: set[str] = set()
    for field, single in (("ejercicios", False), ("ejercicios_papel", True)):
        exercises = unit.get(field) or []
        if field == "ejercicios" and not exercises:
            raise _fail(context, "la unidad necesita al menos un ejercicio de práctica.")
        if not isinstance(exercises, list):
            raise _fail(context, f"{field} tiene que ser una lista.")
        for index, exercise in enumerate(exercises):
            _validate_exercise(exercise, f"{context} · {field}[{index}]", single)
            if exercise["id"] in exercise_ids:
                raise _fail(context, f"el ejercicio {exercise['id']} está repetido.")
            exercise_ids.add(exercise["id"])
    return unit


@lru_cache(maxsize=256)
def _load_unit_cached(path: str, mtime_ns: int) -> dict[str, Any]:
    source = Path(path)
    try:
        with source.open(encoding="utf-8") as file:
            unit = yaml.safe_load(file)
    except OSError as exc:
        raise CurriculumError(f"No se pudo leer la unidad: {source}") from exc
    except yaml.YAMLError as exc:
        raise CurriculumError(f"El YAML de la unidad no es válido: {source}: {exc}") from exc
    return validate_unit(unit, source.name)


def load_unit(path: str | Path) -> dict[str, Any]:
    """Carga y valida una unidad. Se cachea mientras el archivo no cambie."""
    source = Path(path)
    try:
        mtime = source.stat().st_mtime_ns
    except OSError as exc:
        raise CurriculumError(f"No se pudo leer la unidad: {source}") from exc
    # Copia superficial: quien la use no altera la versión cacheada de primer nivel.
    return dict(_load_unit_cached(str(source.resolve()), mtime))


def curriculum_dir() -> Path:
    """Carpeta curriculum/, tanto desde el repo como desde la imagen Docker."""
    candidates = (
        Path(__file__).resolve().parent.parent / "curriculum",
        Path.cwd() / "curriculum",
    )
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return candidates[0]


def find_unit_path(filename: str) -> Path:
    """Encuentra un archivo del temario."""
    return curriculum_dir() / filename
