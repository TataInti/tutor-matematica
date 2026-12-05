from __future__ import annotations

import copy
import random
import re
from pathlib import Path
from typing import Any

import pytest
import yaml

from app.curriculum import CurriculumError, load_unit, validate_unit
from app.ejercicios import corregir, instanciar
from app.expresiones import ExpressionError
from app.mapa import cargar_mapa, cargar_unidad
from app.respuestas import verificar

PLANTILLA_SUELTA = re.compile(r"\[\[(=|[A-Za-z_]\w*(\|[^\]]*)?\]\])")
UNIT_PATH = Path(__file__).resolve().parents[1] / "curriculum" / "probabilidad_condicional.yml"


def _unit() -> dict[str, Any]:
    return copy.deepcopy(load_unit(UNIT_PATH))


def test_loads_probability_conditional_unit() -> None:
    unit = load_unit(UNIT_PATH)
    assert unit["id"] == "probabilidad_condicional"
    assert len(unit["items_opcion_multiple"]) >= 3
    assert unit["ejercicios"]


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda u: u.pop("intuicion"), "intuicion"),
        (lambda u: u["bloques"].append({"tipo": "desconocido"}), "tipo de bloque"),
        (lambda u: u["bloques"].append({"tipo": "formula", "latex": "x", "partes": [{"simbolo": "x", "significado": "y", "color": "z"}]}), "color"),
        (lambda u: u["bloques"].append({"tipo": "grafico", "funciones": [{"expr": "m*x"}]}), "sin definir"),
        (lambda u: u["bloques"].append({"tipo": "venn", "total": 10, "a": 5, "b": 5, "ab": 7}), "consistentes"),
        (lambda u: u["items_opcion_multiple"][0].update(respuesta_correcta="z"), "respuesta_correcta"),
        (lambda u: u["ejercicios"][0].update(enunciado="Calculá [[fantasma]]"), "sin definir"),
        (lambda u: u["ejercicios"][0]["respuestas"][0].update(expr="1/0"), "no se pudo calcular"),
        (lambda u: u["ejercicios"][0].update(condicion="False"), "no se pudo generar"),
        (lambda u: u["ejercicios"][0]["respuestas"][0].update(formato="raro"), "formato"),
        (lambda u: u["ejercicios"].append(copy.deepcopy(u["ejercicios"][0])), "repetido"),
        (lambda u: u["objetivos"].append(None), "vacío"),
    ],
)
def test_invalid_units_are_rejected(change, message: str) -> None:
    unit = _unit()
    change(unit)
    with pytest.raises(CurriculumError, match=message):
        validate_unit(unit)


def test_unquoted_comma_inside_flow_mapping_is_detected(tmp_path: Path) -> None:
    unit = _unit()
    text = yaml.safe_dump(unit, allow_unicode=True, sort_keys=False)
    text += "extra: {texto: hola, chau}\n"
    path = tmp_path / "u.yml"
    path.write_text(text, encoding="utf-8")
    with pytest.raises(CurriculumError, match="comillas"):
        load_unit(path)


# ------------------------------------------------- todo el temario escrito


def _units_with_content() -> list[dict[str, Any]]:
    mapa = cargar_mapa()
    units = [cargar_unidad(u) for u in mapa.unidades.values() if u.archivo]
    return [u for u in units if u is not None]


@pytest.mark.parametrize("unit", _units_with_content(), ids=lambda u: u["id"])
def test_every_exercise_is_self_consistent(unit: dict[str, Any]) -> None:
    """Para muchas semillas: el ejercicio se arma, y la respuesta mostrada como correcta se corrige como correcta."""
    rng = random.Random(unit["id"])
    for exercise in (unit.get("ejercicios") or []) + (unit.get("ejercicios_papel") or []):
        for _ in range(40):
            seed = rng.randrange(1, 2**31)
            try:
                instancia = instanciar(unit["id"], exercise, seed)
            except ExpressionError as exc:  # pragma: no cover - mensaje claro si falla
                pytest.fail(f"{exercise['id']} con semilla {seed}: {exc}")
            # Una plantilla sin reemplazar ([[x]], [[= …]]); «[[4, 2], [1, 3]]» es una lista de Python y vale.
            assert not PLANTILLA_SUELTA.search(instancia.enunciado), instancia.enunciado
            respuestas = {c.nombre: c.esperado_texto for c in instancia.campos}
            correccion = corregir(instancia, respuestas)
            assert correccion.correcto, f"{exercise['id']} semilla {seed}: {respuestas} -> {correccion}"


@pytest.mark.parametrize("unit", _units_with_content(), ids=lambda u: u["id"])
def test_every_text_has_balanced_math(unit: dict[str, Any]) -> None:
    def walk(node: Any, path: str) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                walk(value, f"{path}.{key}")
        elif isinstance(node, list):
            for index, value in enumerate(node):
                walk(value, f"{path}[{index}]")
        elif isinstance(node, str):
            sin_dobles = node.replace("$$", "")
            assert sin_dobles.count("$") % 2 == 0, f"{path}: signos $ desparejos en {node!r}"
            assert node.count("{") == node.count("}"), f"{path}: llaves desparejas en {node!r}"

    walk(unit, unit["id"])


@pytest.mark.parametrize("unit", _units_with_content(), ids=lambda u: u["id"])
def test_every_unit_is_rich_enough(unit: dict[str, Any]) -> None:
    tipos = {b["tipo"] for b in unit["bloques"]}
    assert "ejemplo_resuelto" in tipos, "cada unidad necesita al menos un ejemplo resuelto paso a paso"
    assert tipos & {"formula", "grafico", "fraccion", "venn", "recta", "sumatoria", "arbol", "tabla", "vectores", "distribucion", "campo", "datos", "codigo"}, "falta un elemento visual"
    assert len(unit["items_opcion_multiple"]) >= 4
    assert len(unit["ejercicios"]) >= 2
    assert len(unit["errores_comunes"]) >= 2
    for pregunta in unit["items_opcion_multiple"]:
        assert any(o.get("por_que") for o in pregunta["opciones"]), f"{pregunta['id']}: explicá al menos un distractor"


def test_correct_answer_check_rejects_obviously_wrong_values() -> None:
    unit = load_unit(UNIT_PATH)
    instancia = instanciar(unit["id"], unit["ejercicios"][0], 7)
    campo = instancia.campos[0]
    assert not verificar(str(float(campo.esperado) + 1), campo.esperado).correcto
