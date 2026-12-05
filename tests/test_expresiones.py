from __future__ import annotations

import random
from fractions import Fraction

import pytest

from app.expresiones import (
    ExpressionError,
    evaluate,
    format_value,
    generate_values,
    names_in,
    render_template,
    template_names,
)


def test_arithmetic_is_exact_with_fractions() -> None:
    assert evaluate("1/3 + 1/6") == Fraction(1, 2)
    assert evaluate("0.1 + 0.2") == Fraction(3, 10)
    assert evaluate("2 ** -2") == Fraction(1, 4)
    assert evaluate("a * b", {"a": Fraction(3), "b": Fraction(4)}) == 12


def test_functions_give_exact_results_when_possible() -> None:
    assert evaluate("sqrt(49)") == 7
    assert evaluate("sqrt(9/4)") == Fraction(3, 2)
    assert evaluate("log(1000)") == 3
    assert evaluate("log(8, 2)") == 3
    assert evaluate("raiz(27, 3)") == 3
    assert evaluate("gcd(12, 18)") == 6
    assert evaluate("comb(5, 2)") == 10
    assert isinstance(evaluate("sqrt(2)"), float)


def test_conditions_and_conditional_values() -> None:
    names = {"a": Fraction(-2)}
    assert evaluate("a < 0 and a != -3", names) is True
    assert evaluate("'<' if a < 0 else '>'", names) == "<"
    assert evaluate("1 < 2 < 3") is True


@pytest.mark.parametrize(
    "expression",
    [
        "__import__('os')",
        "().__class__",
        "open('x')",
        "[1, 2]",
        "lambda: 1",
        "a.b",
        "2 ** 100000",
        "1 / 0",
        "sqrt(-1)",
        "log(0)",
        "factorial(1000)",
        "desconocido + 1",
    ],
)
def test_dangerous_or_invalid_expressions_are_rejected(expression: str) -> None:
    with pytest.raises(ExpressionError):
        evaluate(expression, {"a": Fraction(1)})


def test_names_in_ignores_functions_and_constants() -> None:
    assert names_in("gcd(a, b) * pi + c") == {"a", "b", "c"}


def test_generate_values_respects_condition_and_derived_values() -> None:
    rng = random.Random(7)
    for _ in range(50):
        values = generate_values(
            {"p": {"min": 1, "max": 5}, "q": {"min": 2, "max": 9}, "k": {"valores": [2, 3]}},
            {"n": "p*k", "d": "q*k"},
            "p < q and gcd(p, q) == 1",
            rng,
        )
        assert values["p"] < values["q"]
        assert values["n"] == values["p"] * values["k"]


def test_generate_values_with_decimal_steps_and_exclusions() -> None:
    rng = random.Random(1)
    seen = {
        generate_values({"x": {"min": 0.1, "max": 0.3, "paso": 0.1, "excluir": [0.2]}}, rng=rng)["x"]
        for _ in range(40)
    }
    assert seen == {Fraction(1, 10), Fraction(3, 10)}


def test_impossible_condition_fails_clearly() -> None:
    with pytest.raises(ExpressionError, match="condición"):
        generate_values({"a": {"min": 1, "max": 3}}, condicion="a > 10", max_tries=50)


def test_same_seed_gives_same_values() -> None:
    spec = {"a": {"min": 1, "max": 100}, "b": {"min": 1, "max": 100}}
    assert generate_values(spec, rng=random.Random(42)) == generate_values(spec, rng=random.Random(42))


@pytest.mark.parametrize(
    ("value", "fmt", "expected"),
    [
        (Fraction(3, 4), None, "0,75"),
        (Fraction(1, 3), None, "0,3333"),
        (Fraction(5), None, "5"),
        (Fraction(3, 4), "frac", "3/4"),
        (Fraction(-3, 4), "tfrac", "-\\frac{3}{4}"),
        (Fraction(3, 4), "pct", "75 %"),
        (Fraction(-3), "signo", "- 3"),
        (Fraction(3), "signo", "+ 3"),
        (Fraction(1), "coef", ""),
        (Fraction(-1), "coef", "-"),
        (Fraction(1), "scoef", "+ "),
        (Fraction(-3), "scoef", "- 3"),
        (Fraction(1, 3), "2", "0,33"),
        (0.1 + 0.2, None, "0,3"),
    ],
)
def test_formats(value, fmt, expected) -> None:
    assert format_value(value, fmt) == expected


def test_render_template_with_parameters_and_expressions() -> None:
    values = {"a": Fraction(6), "b": Fraction(-4)}
    text = "Resolvé [[a]]x [[b|signo]] = 0: x = [[= -b/a | tfrac]]"
    assert render_template(text, values) == "Resolvé 6x - 4 = 0: x = \\frac{2}{3}"


def test_render_template_rejects_unknown_names() -> None:
    with pytest.raises(ExpressionError):
        render_template("[[z]]", {"a": Fraction(1)})


def test_template_names_collects_parameters() -> None:
    assert template_names("[[a]] y [[= b * c | frac]]") == {"a", "b", "c"}
