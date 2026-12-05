"""Expresiones matemáticas seguras para ejercicios con números variables.

Los YAML del temario escriben soluciones como ``"n / d"`` o ``"gcd(a, b)"``.
Este módulo las evalúa sin ``eval``: recorre el árbol sintáctico y acepta solo
números, nombres de parámetros, operaciones aritméticas, comparaciones y una
lista cerrada de funciones. Los enteros y decimales se manejan como
``Fraction`` para que ``1/3 + 1/6`` dé exactamente ``1/2``.

También resuelve las plantillas de texto: ``[[a]]`` inserta un parámetro y
``[[= a*b | frac]]`` evalúa una expresión y la formatea.
"""

from __future__ import annotations

import ast
import math
import random
import re
from fractions import Fraction
from typing import Any, Callable, Mapping

Value = Fraction | float | bool | str
Number = Fraction | float

MAX_EXPONENT = 400
MAX_FACTORIAL = 400
MAX_TEXT = 400


class ExpressionError(ValueError):
    """La expresión no es válida o no se puede evaluar."""


# ------------------------------------------------------------------ números


def _as_fraction_if_exact(value: float) -> Number:
    """Convierte floats casi enteros en enteros exactos (log(1000) → 3)."""
    if math.isfinite(value) and abs(value - round(value)) < 1e-12:
        return Fraction(round(value))
    return value


def _require_number(value: Value, context: str) -> Number:
    if isinstance(value, bool) or not isinstance(value, (Fraction, float)):
        raise ExpressionError(f"{context} necesita un número.")
    if isinstance(value, float) and not math.isfinite(value):
        raise ExpressionError(f"{context} no dio un número finito.")
    return value


def _require_int(value: Value, context: str) -> int:
    number = _require_number(value, context)
    if isinstance(number, float):
        if not number.is_integer():
            raise ExpressionError(f"{context} necesita un entero.")
        return int(number)
    if number.denominator != 1:
        raise ExpressionError(f"{context} necesita un entero.")
    return number.numerator


def _sqrt(value: Value) -> Number:
    number = _require_number(value, "sqrt")
    if number < 0:
        raise ExpressionError("No existe la raíz cuadrada real de un negativo.")
    if isinstance(number, Fraction):
        num_root = math.isqrt(number.numerator)
        den_root = math.isqrt(number.denominator)
        if num_root * num_root == number.numerator and den_root * den_root == number.denominator:
            return Fraction(num_root, den_root)
    return _as_fraction_if_exact(math.sqrt(number))


def _root(value: Value, index: Value) -> Number:
    number = _require_number(value, "raiz")
    n = _require_int(index, "raiz")
    if n <= 0:
        raise ExpressionError("El índice de la raíz tiene que ser positivo.")
    if number < 0 and n % 2 == 0:
        raise ExpressionError("No existe la raíz par real de un negativo.")
    result = math.copysign(abs(float(number)) ** (1 / n), float(number))
    rounded = round(result)
    if isinstance(number, Fraction) and Fraction(rounded) ** n == number:
        return Fraction(rounded)
    return _as_fraction_if_exact(result)


def _log(value: Value, base: Value = Fraction(10)) -> Number:
    number = _require_number(value, "log")
    b = _require_number(base, "log")
    if number <= 0 or b <= 0 or b == 1:
        raise ExpressionError("El logaritmo necesita argumento positivo y base positiva distinta de 1.")
    return _as_fraction_if_exact(math.log(number) / math.log(b))


def _ln(value: Value) -> Number:
    number = _require_number(value, "ln")
    if number <= 0:
        raise ExpressionError("ln necesita un argumento positivo.")
    return _as_fraction_if_exact(math.log(number))


def _float_fn(fn: Callable[[float], float], name: str) -> Callable[[Value], Number]:
    def wrapper(value: Value) -> Number:
        return _as_fraction_if_exact(fn(float(_require_number(value, name))))

    return wrapper


def _round(value: Value, digits: Value = Fraction(0)) -> Number:
    number = _require_number(value, "round")
    places = _require_int(digits, "round")
    if isinstance(number, Fraction):
        return Fraction(round(number, places))
    return _as_fraction_if_exact(round(number, places))


def _factorial(value: Value) -> Fraction:
    n = _require_int(value, "factorial")
    if n < 0 or n > MAX_FACTORIAL:
        raise ExpressionError(f"factorial necesita un entero entre 0 y {MAX_FACTORIAL}.")
    return Fraction(math.factorial(n))


def _int_fn(fn: Callable[..., int], name: str) -> Callable[..., Fraction]:
    def wrapper(*values: Value) -> Fraction:
        ints = [_require_int(v, name) for v in values]
        if name in {"comb", "perm"} and any(i < 0 or i > MAX_FACTORIAL for i in ints):
            raise ExpressionError(f"{name} necesita enteros entre 0 y {MAX_FACTORIAL}.")
        return Fraction(fn(*ints))

    return wrapper


def _minmax(fn: Callable[..., Any]) -> Callable[..., Number]:
    def wrapper(*values: Value) -> Number:
        if not values:
            raise ExpressionError("min y max necesitan al menos un valor.")
        return fn(_require_number(v, "min/max") for v in values)

    return wrapper


FUNCTIONS: dict[str, Callable[..., Value]] = {
    "sqrt": _sqrt,
    "raiz": _root,
    "abs": lambda v: abs(_require_number(v, "abs")),
    "log": _log,
    "ln": _ln,
    "exp": _float_fn(math.exp, "exp"),
    "sin": _float_fn(math.sin, "sin"),
    "cos": _float_fn(math.cos, "cos"),
    "tan": _float_fn(math.tan, "tan"),
    "asin": _float_fn(math.asin, "asin"),
    "acos": _float_fn(math.acos, "acos"),
    "atan": _float_fn(math.atan, "atan"),
    "round": _round,
    "floor": lambda v: Fraction(math.floor(_require_number(v, "floor"))),
    "ceil": lambda v: Fraction(math.ceil(_require_number(v, "ceil"))),
    "gcd": _int_fn(math.gcd, "gcd"),
    "lcm": _int_fn(math.lcm, "lcm"),
    "comb": _int_fn(math.comb, "comb"),
    "perm": _int_fn(math.perm, "perm"),
    "factorial": _factorial,
    "min": _minmax(min),
    "max": _minmax(max),
    "num": lambda v: Fraction(Fraction(_require_number(v, "num")).numerator),
    "den": lambda v: Fraction(Fraction(_require_number(v, "den")).denominator),
    # Acumulada de la normal estándar: phi(z) = P(Z <= z).
    "phi": _float_fn(lambda z: 0.5 * (1 + math.erf(z / math.sqrt(2))), "phi"),
}
CONSTANTS: dict[str, Number] = {"pi": math.pi, "e": math.e}


# ---------------------------------------------------------------- evaluador


def _binary(op: ast.operator, left: Value, right: Value) -> Value:
    if isinstance(op, ast.Add) and isinstance(left, str) and isinstance(right, str):
        if len(left) + len(right) > MAX_TEXT:
            raise ExpressionError("El texto es demasiado largo.")
        return left + right
    a = _require_number(left, "La operación")
    b = _require_number(right, "La operación")
    if isinstance(op, ast.Add):
        return a + b
    if isinstance(op, ast.Sub):
        return a - b
    if isinstance(op, ast.Mult):
        return a * b
    if isinstance(op, (ast.Div, ast.FloorDiv, ast.Mod)):
        if b == 0:
            raise ExpressionError("División por cero.")
        if isinstance(op, ast.Div):
            return a / b
        if isinstance(op, ast.FloorDiv):
            return Fraction(math.floor(a / b))
        return a % b
    if isinstance(op, ast.Pow):
        if abs(b) > MAX_EXPONENT:
            raise ExpressionError("El exponente es demasiado grande.")
        if isinstance(a, Fraction) and isinstance(b, Fraction) and b.denominator == 1:
            if a == 0 and b < 0:
                raise ExpressionError("División por cero.")
            return a ** b.numerator
        if a < 0:
            raise ExpressionError("Potencia no real.")
        return _as_fraction_if_exact(float(a) ** float(b))
    raise ExpressionError("Operación no permitida.")


_COMPARATORS: dict[type, Callable[[Any, Any], bool]] = {
    ast.Eq: lambda a, b: a == b,
    ast.NotEq: lambda a, b: a != b,
    ast.Lt: lambda a, b: a < b,
    ast.LtE: lambda a, b: a <= b,
    ast.Gt: lambda a, b: a > b,
    ast.GtE: lambda a, b: a >= b,
}


def _eval(node: ast.AST, names: Mapping[str, Value]) -> Value:
    if isinstance(node, ast.Expression):
        return _eval(node.body, names)
    if isinstance(node, ast.Constant):
        value = node.value
        if isinstance(value, bool):
            return value
        if isinstance(value, int):
            return Fraction(value)
        if isinstance(value, float):
            return Fraction(repr(value))
        if isinstance(value, str) and len(value) <= MAX_TEXT:
            return value
        raise ExpressionError("Constante no permitida.")
    if isinstance(node, ast.Name):
        if node.id in names:
            return names[node.id]
        if node.id in CONSTANTS:
            return CONSTANTS[node.id]
        raise ExpressionError(f"No conozco el nombre {node.id!r}.")
    if isinstance(node, ast.BinOp):
        return _binary(node.op, _eval(node.left, names), _eval(node.right, names))
    if isinstance(node, ast.UnaryOp):
        operand = _eval(node.operand, names)
        if isinstance(node.op, ast.Not):
            return not operand
        number = _require_number(operand, "El signo")
        return -number if isinstance(node.op, ast.USub) else +number
    if isinstance(node, ast.BoolOp):
        if isinstance(node.op, ast.And):
            return all(bool(_eval(v, names)) for v in node.values)
        return any(bool(_eval(v, names)) for v in node.values)
    if isinstance(node, ast.Compare):
        left = _eval(node.left, names)
        for op, comparator in zip(node.ops, node.comparators):
            right = _eval(comparator, names)
            compare = _COMPARATORS.get(type(op))
            if compare is None:
                raise ExpressionError("Comparación no permitida.")
            try:
                if not compare(left, right):
                    return False
            except TypeError as exc:
                raise ExpressionError("No se pueden comparar esos valores.") from exc
            left = right
        return True
    if isinstance(node, ast.IfExp):
        branch = node.body if _eval(node.test, names) else node.orelse
        return _eval(branch, names)
    if isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name) or node.func.id not in FUNCTIONS:
            raise ExpressionError("Función no permitida.")
        if node.keywords:
            raise ExpressionError("Las funciones no aceptan argumentos con nombre.")
        args = [_eval(arg, names) for arg in node.args]
        try:
            return FUNCTIONS[node.func.id](*args)
        except TypeError as exc:
            raise ExpressionError(f"Argumentos inválidos para {node.func.id}.") from exc
        except (OverflowError, ValueError) as exc:
            if isinstance(exc, ExpressionError):
                raise
            raise ExpressionError(f"No se pudo calcular {node.func.id}.") from exc
    raise ExpressionError("La expresión usa algo que no está permitido.")


def parse_expression(expression: str) -> ast.Expression:
    if not isinstance(expression, str) or not expression.strip():
        raise ExpressionError("La expresión está vacía.")
    if len(expression) > 500:
        raise ExpressionError("La expresión es demasiado larga.")
    try:
        return ast.parse(expression.strip(), mode="eval")
    except SyntaxError as exc:
        raise ExpressionError(f"Expresión mal escrita: {expression!r}.") from exc


def evaluate(expression: str, names: Mapping[str, Value] | None = None) -> Value:
    """Evalúa una expresión con los parámetros dados."""
    try:
        result = _eval(parse_expression(expression), names or {})
    except (ZeroDivisionError, OverflowError) as exc:
        raise ExpressionError(f"No se pudo calcular {expression!r}.") from exc
    if isinstance(result, float) and not math.isfinite(result):
        raise ExpressionError(f"{expression!r} no dio un número finito.")
    return result


def names_in(expression: str) -> set[str]:
    """Nombres libres de una expresión (sin funciones ni constantes)."""
    tree = parse_expression(expression)
    called = {
        node.func.id
        for node in ast.walk(tree)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
    }
    return {
        node.id
        for node in ast.walk(tree)
        if isinstance(node, ast.Name) and node.id not in called and node.id not in CONSTANTS
    }


# ---------------------------------------------------------------- parámetros


def _candidate_values(name: str, spec: Any) -> list[Fraction] | None:
    """Valores posibles de un parámetro; None si es un valor fijo o una expresión."""
    if isinstance(spec, dict):
        if "valores" in spec:
            values = spec["valores"]
            if not isinstance(values, list) or not values:
                raise ExpressionError(f"El parámetro {name} tiene valores vacíos.")
            return [Fraction(str(v)) if not isinstance(v, str) else v for v in values]  # type: ignore[misc]
        if "min" in spec and "max" in spec:
            low = Fraction(str(spec["min"]))
            high = Fraction(str(spec["max"]))
            step = Fraction(str(spec.get("paso", 1)))
            if step <= 0 or high < low:
                raise ExpressionError(f"El rango de {name} no es válido.")
            count = int((high - low) / step) + 1
            if count > 10_000:
                raise ExpressionError(f"El rango de {name} es demasiado grande.")
            excluded = {Fraction(str(v)) for v in spec.get("excluir", [])}
            values = [low + i * step for i in range(count)]
            values = [v for v in values if v not in excluded]
            if not values:
                raise ExpressionError(f"El parámetro {name} no tiene valores posibles.")
            return values
        raise ExpressionError(f"El parámetro {name} necesita min y max o valores.")
    return None


def generate_values(
    parametros: Mapping[str, Any] | None,
    derivados: Mapping[str, str] | None = None,
    condicion: str | None = None,
    rng: random.Random | None = None,
    max_tries: int = 2000,
) -> dict[str, Value]:
    """Sortea parámetros hasta cumplir la condición y calcula los derivados."""
    rng = rng or random.Random()
    parametros = parametros or {}
    derivados = derivados or {}
    for _ in range(max_tries):
        values: dict[str, Value] = {}
        for name, spec in parametros.items():
            options = _candidate_values(name, spec)
            if options is None:
                values[name] = Fraction(str(spec)) if not isinstance(spec, str) else spec
            else:
                values[name] = rng.choice(options)
        try:
            for name, expression in derivados.items():
                values[name] = evaluate(str(expression), values)
            if condicion is None or evaluate(condicion, values):
                return values
        except ExpressionError:
            # Un sorteo que divide por cero o similar se descarta y se vuelve a sortear.
            continue
    raise ExpressionError("No encontré parámetros que cumplan la condición del ejercicio.")


# ---------------------------------------------------------------- formatos


def to_fraction(value: Number) -> Fraction:
    if isinstance(value, Fraction):
        return value
    return Fraction(value).limit_denominator(10_000)


def format_number(value: Value, decimals: int | None = None) -> str:
    """Formato argentino: coma decimal, sin ceros de más."""
    if isinstance(value, bool):
        return "sí" if value else "no"
    if isinstance(value, str):
        return value
    if isinstance(value, Fraction) and value.denominator == 1 and decimals is None:
        return str(value.numerator)
    number = float(value)
    places = 4 if decimals is None else decimals
    text = f"{number:.{places}f}"
    if decimals is None and "." in text:
        text = text.rstrip("0").rstrip(".")
    if text in {"-0", "-0.0"} or re.fullmatch(r"-0\.0*", text):
        text = text[1:]
    return text.replace(".", ",")


def _format_fraction(value: Number, latex: bool) -> str:
    fraction = to_fraction(value)
    if fraction.denominator == 1:
        return str(fraction.numerator)
    sign = "-" if fraction < 0 else ""
    num, den = abs(fraction.numerator), fraction.denominator
    return f"{sign}\\frac{{{num}}}{{{den}}}" if latex else f"{sign}{num}/{den}"


def format_value(value: Value, fmt: str | None = None) -> str:
    """Aplica un formato de plantilla.

    Formatos: ``frac`` (3/4), ``tfrac`` (\\frac{3}{4}), ``pct`` (75 %),
    ``signo`` (+ 3 / - 3, para escribir "x [[b|signo]]"), ``coef`` (oculta un
    1 delante de una variable), ``scoef`` (signo y coeficiente: "+ y", "- 3y"),
    ``abs`` (valor absoluto), ``exacto`` (hasta 12 decimales, sin ceros de más) y un
    número de decimales fijo (``2``).
    """
    fmt = (fmt or "").strip()
    if not fmt:
        return format_number(value)
    if isinstance(value, (bool, str)):
        return format_number(value)
    if fmt == "frac":
        return _format_fraction(value, latex=False)
    if fmt == "tfrac":
        return _format_fraction(value, latex=True)
    if fmt == "pct":
        return f"{format_number(value * 100)} %"
    if fmt == "signo":
        return f"- {format_number(-value)}" if value < 0 else f"+ {format_number(value)}"
    if fmt == "coef":
        if value == 1:
            return ""
        if value == -1:
            return "-"
        return format_number(value)
    if fmt == "scoef":
        # Signo y coeficiente para un término que sigue: "+ y", "- y", "+ 3y".
        sign = "-" if value < 0 else "+"
        magnitude = abs(value)
        return f"{sign} " if magnitude == 1 else f"{sign} {format_number(magnitude)}"
    if fmt == "abs":
        return format_number(abs(value))
    if fmt == "exacto":
        # Hasta 12 decimales sin ceros de más: 0,00045 en vez de 0,0004.
        text = format_number(value, 12)
        return text.rstrip("0").rstrip(",") if "," in text else text
    if fmt.isdigit():
        return format_number(value, int(fmt))
    raise ExpressionError(f"Formato desconocido: {fmt!r}.")


TEMPLATE_PATTERN = re.compile(r"\[\[(?!\[)(.+?)\]\]")  # «[[[a]], …]»: el primer corchete es del texto


def render_template(text: str, values: Mapping[str, Value]) -> str:
    """Reemplaza ``[[nombre]]`` y ``[[= expresión | formato]]`` en un texto."""
    if not isinstance(text, str):
        return text

    def replace(match: re.Match[str]) -> str:
        inner = match.group(1).strip()
        fmt = None
        if "|" in inner:
            inner, fmt = (part.strip() for part in inner.rsplit("|", 1))
        if inner.startswith("="):
            value = evaluate(inner[1:].strip(), values)
        else:
            if inner not in values:
                raise ExpressionError(f"La plantilla usa {inner!r}, que no es un parámetro.")
            value = values[inner]
        return format_value(value, fmt)

    return TEMPLATE_PATTERN.sub(replace, text)


def template_names(text: str) -> set[str]:
    """Nombres que usa una plantilla, para validar el YAML sin sortear."""
    found: set[str] = set()
    if not isinstance(text, str):
        return found
    for match in TEMPLATE_PATTERN.finditer(text):
        inner = match.group(1).strip()
        if "|" in inner:
            inner = inner.rsplit("|", 1)[0].strip()
        if inner.startswith("="):
            found |= names_in(inner[1:].strip())
        else:
            found.add(inner)
    return found
