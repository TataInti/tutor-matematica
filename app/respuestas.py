"""Corrección de respuestas escritas por la persona que estudia.

Acepta las formas habituales de escribir un número en Argentina (``0,75``,
``0.75``, ``3/4``, ``75 %``, ``x = 3``) y devuelve, además de correcto o
incorrecto, una observación cuando la respuesta está cerca: redondeo
insuficiente, fracción sin simplificar, proporción en lugar de porcentaje.
"""

from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass
from fractions import Fraction

from app.expresiones import Value, format_value

FORMATOS = {"numero", "entero", "fraccion_irreducible", "porcentaje", "opcion"}
EXACT_TOLERANCE = 1e-9
MIN_DECIMALS_WHEN_ROUNDING = 2


@dataclass(frozen=True)
class NumeroLeido:
    valor: Fraction
    decimales: int
    con_porcentaje: bool
    es_fraccion: bool
    numerador: int | None = None
    denominador: int | None = None


@dataclass(frozen=True)
class Veredicto:
    correcto: bool
    observacion: str | None = None
    legible: bool = True


def _normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", str(text)).strip()
    text = text.replace("−", "-").replace("–", "-")
    text = re.sub(r"\s+", "", text)
    # "x = 3", "P = 0,5" o "r=3": nos quedamos con lo que está después del igual.
    text = re.sub(r"^[A-Za-zÀ-ÿ()|∩∪ ]{1,12}=", "", text)
    return text


def _parse_decimal(text: str) -> tuple[Fraction, int] | None:
    if not text:
        return None
    if "," in text and "." in text:
        # 1.234,5 → separador de miles con punto y coma decimal.
        if text.rfind(",") < text.rfind("."):
            return None
        text = text.replace(".", "")
    if text.count(",") > 1 or text.count(".") > 1:
        return None
    text = text.replace(",", ".")
    if not re.fullmatch(r"[+-]?(\d+\.?\d*|\.\d+)", text):
        return None
    decimals = len(text.split(".", 1)[1]) if "." in text else 0
    return Fraction(text), decimals


def leer_numero(texto: str) -> NumeroLeido | None:
    """Interpreta el texto como número; None si no se puede leer."""
    text = _normalize(texto)
    with_percent = text.endswith("%")
    if with_percent:
        text = text[:-1]

    if text.count("/") == 1:
        left, right = text.split("/")
        num = _parse_decimal(left)
        den = _parse_decimal(right)
        if num is None or den is None or den[0] == 0:
            return None
        value = num[0] / den[0]
        is_int_fraction = num[0].denominator == 1 and den[0].denominator == 1
        numerator = num[0].numerator if is_int_fraction else None
        denominator = den[0].numerator if is_int_fraction else None
        if with_percent:
            value /= 100
        return NumeroLeido(value, 0, with_percent, True, numerator, denominator)

    parsed = _parse_decimal(text)
    if parsed is None:
        return None
    value, decimals = parsed
    if with_percent:
        # 33 % es 0,33: los decimales que cuentan son los de la proporción.
        value /= 100
        decimals += 2
    return NumeroLeido(value, decimals, with_percent, False)


def _close(a: float, b: float, tolerance: float) -> bool:
    return abs(a - b) <= tolerance


def _is_exact(read: Fraction, expected: float) -> bool:
    return _close(float(read), expected, EXACT_TOLERANCE * max(1.0, abs(expected)))


def _rounding_ok(read: NumeroLeido, expected: float) -> bool:
    """¿La lectura es el valor esperado redondeado a los decimales escritos?"""
    half_unit = 0.5 * 10 ** (-read.decimales)
    return _close(float(read.valor), expected, half_unit + 1e-12)


def _numeric_verdict(read: NumeroLeido, expected: float) -> Veredicto:
    if _is_exact(read.valor, expected):
        return Veredicto(True)
    if read.es_fraccion or not _rounding_ok(read, expected):
        return Veredicto(False)
    if read.decimales >= MIN_DECIMALS_WHEN_ROUNDING:
        return Veredicto(True, "Correcto, con redondeo.")
    if expected != 0 and abs(float(read.valor) - expected) <= 0.1 * abs(expected):
        return Veredicto(
            False,
            "Vas bien encaminado, pero redondeaste demasiado: escribí al menos dos decimales.",
        )
    return Veredicto(False)


def verificar(texto: str, esperado: Value, formato: str = "numero") -> Veredicto:
    """Compara la respuesta escrita con el valor esperado según el formato."""
    if formato not in FORMATOS:
        raise ValueError(f"Formato de respuesta desconocido: {formato}")
    if texto is None or not str(texto).strip():
        return Veredicto(False, "No escribiste ninguna respuesta.", legible=False)

    if formato == "opcion":
        normalize = lambda value: re.sub(r"\s+", "", unicodedata.normalize("NFKC", str(value)).casefold())
        return Veredicto(normalize(texto) == normalize(esperado))

    if isinstance(esperado, (bool, str)):
        read_expected = leer_numero(str(esperado))
        if read_expected is None:
            raise ValueError(f"El valor esperado {esperado!r} no es un número.")
        expected_value: float = float(read_expected.valor)
    else:
        expected_value = float(esperado)

    read = leer_numero(texto)
    if read is None:
        return Veredicto(
            False,
            "No pude leer un número. Probá con algo como 0,75 o 3/4.",
            legible=False,
        )

    if formato == "porcentaje":
        if read.con_porcentaje:
            return _numeric_verdict(read, expected_value)
        as_percent = NumeroLeido(read.valor / 100, read.decimales + 2, True, read.es_fraccion)
        verdict = _numeric_verdict(as_percent, expected_value)
        if verdict.correcto:
            return verdict
        if _is_exact(read.valor, expected_value) or _rounding_ok(read, expected_value):
            return Veredicto(
                False,
                "Ese es el valor como proporción. Para pasarlo a porcentaje, multiplicalo por 100.",
            )
        return Veredicto(False)

    if formato == "fraccion_irreducible":
        if not read.es_fraccion and read.valor.denominator != 1:
            if _is_exact(read.valor, expected_value):
                return Veredicto(False, "El valor es correcto, pero te pedían escribirlo como fracción a/b.")
            return Veredicto(False, "Escribilo como fracción, por ejemplo 2/3.")
        if not _is_exact(read.valor, expected_value):
            return Veredicto(False)
        if read.es_fraccion:
            if read.numerador is None or read.denominador is None:
                return Veredicto(False, "Usá números enteros arriba y abajo de la fracción.")
            if math.gcd(read.numerador, read.denominador) != 1:
                return Veredicto(False, "Es equivalente, pero todavía se puede simplificar.")
            if read.denominador < 0:
                return Veredicto(True, "Correcto. Es más común escribir el signo menos adelante.")
            if read.denominador == 1:
                return Veredicto(True, "Correcto. Cuando el denominador es 1 alcanza con escribir el entero.")
        return Veredicto(True)

    if formato == "entero":
        if read.valor.denominator != 1:
            return Veredicto(False, "Acá la respuesta es un número entero.")
        return Veredicto(_is_exact(read.valor, expected_value))

    verdict = _numeric_verdict(read, expected_value)
    if verdict.correcto or verdict.observacion:
        return verdict
    if read.con_porcentaje and _is_exact(read.valor * 100, expected_value):
        return Veredicto(False, "Sobra el signo %: el resultado es un número sin porcentaje.")
    if not read.es_fraccion and _is_exact(read.valor / 100, expected_value):
        return Veredicto(False, "Parece que lo escribiste como porcentaje sin el signo %. Acá va como proporción.")
    return verdict


def mostrar_esperado(esperado: Value, formato: str = "numero") -> str:
    """Cómo se muestra la respuesta correcta según el formato."""
    if formato == "porcentaje" and not isinstance(esperado, (bool, str)):
        return format_value(esperado, "pct")
    if formato == "fraccion_irreducible" and not isinstance(esperado, (bool, str)):
        return format_value(esperado, "frac")
    return format_value(esperado)
