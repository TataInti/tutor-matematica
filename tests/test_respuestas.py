from __future__ import annotations

from fractions import Fraction

import pytest

from app.respuestas import leer_numero, mostrar_esperado, verificar


@pytest.mark.parametrize(
    ("texto", "valor"),
    [
        ("0,75", Fraction(3, 4)),
        ("0.75", Fraction(3, 4)),
        ("3/4", Fraction(3, 4)),
        ("75%", Fraction(3, 4)),
        ("75 %", Fraction(3, 4)),
        (" x = 3 ", Fraction(3)),
        ("P(A|B) = 0,4", Fraction(2, 5)),
        ("−2", Fraction(-2)),
        ("1.234,5", Fraction(24690, 20)),
        (",5", Fraction(1, 2)),
    ],
)
def test_reads_common_ways_of_writing_numbers(texto: str, valor: Fraction) -> None:
    leido = leer_numero(texto)
    assert leido is not None
    assert leido.valor == valor


@pytest.mark.parametrize("texto", ["", "abc", "1/0", "1,2,3", "2x"])
def test_unreadable_numbers(texto: str) -> None:
    assert leer_numero(texto) is None


def test_equivalent_forms_are_correct() -> None:
    for texto in ("0,75", "3/4", "75%", "6/8"):
        assert verificar(texto, Fraction(3, 4)).correcto, texto


def test_rounding_with_two_decimals_is_accepted() -> None:
    veredicto = verificar("0,33", Fraction(1, 3))
    assert veredicto.correcto
    assert veredicto.observacion == "Correcto, con redondeo."
    assert verificar("0,3333", Fraction(1, 3)).correcto
    assert verificar("33%", Fraction(1, 3)).correcto


def test_too_much_rounding_gets_a_specific_hint() -> None:
    veredicto = verificar("0,3", Fraction(1, 3))
    assert not veredicto.correcto
    assert "dos decimales" in (veredicto.observacion or "")


def test_far_answer_has_no_misleading_hint() -> None:
    veredicto = verificar("0", Fraction(1, 3))
    assert not veredicto.correcto
    assert veredicto.observacion is None


def test_wrong_rounding_is_wrong() -> None:
    assert not verificar("0,34", Fraction(1, 3)).correcto


def test_percentage_format() -> None:
    assert verificar("75%", Fraction(3, 4), "porcentaje").correcto
    assert verificar("75", Fraction(3, 4), "porcentaje").correcto
    assert verificar("33,3", Fraction(1, 3), "porcentaje").correcto
    veredicto = verificar("0,75", Fraction(3, 4), "porcentaje")
    assert not veredicto.correcto
    assert "multiplicalo por 100" in (veredicto.observacion or "")


def test_percent_written_where_a_proportion_was_expected() -> None:
    veredicto = verificar("75", Fraction(3, 4))
    assert not veredicto.correcto
    assert "porcentaje" in (veredicto.observacion or "")


def test_irreducible_fraction_format() -> None:
    assert verificar("2/3", Fraction(2, 3), "fraccion_irreducible").correcto
    sin_simplificar = verificar("4/6", Fraction(2, 3), "fraccion_irreducible")
    assert not sin_simplificar.correcto
    assert "simplificar" in (sin_simplificar.observacion or "")
    decimal = verificar("0,6667", Fraction(2, 3), "fraccion_irreducible")
    assert not decimal.correcto
    assert verificar("3", Fraction(3), "fraccion_irreducible").correcto


def test_integer_and_option_formats() -> None:
    assert verificar("4", Fraction(4), "entero").correcto
    assert not verificar("4,5", Fraction(9, 2), "entero").correcto
    assert verificar(" ≥ ", "≥", "opcion").correcto
    assert not verificar("<", ">", "opcion").correcto


def test_empty_and_unreadable_answers_are_flagged() -> None:
    assert verificar("", Fraction(1)).legible is False
    assert verificar("hola", Fraction(1)).legible is False


def test_expected_answer_display() -> None:
    assert mostrar_esperado(Fraction(3, 4), "porcentaje") == "75 %"
    assert mostrar_esperado(Fraction(2, 3), "fraccion_irreducible") == "2/3"
    assert mostrar_esperado(Fraction(3, 4)) == "0,75"
