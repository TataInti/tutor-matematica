from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import pytest

from app.curriculum import CurriculumError, find_unit_path
from app.mapa import load_map, validate_map


CURRICULUM_DIR = find_unit_path("mapa.yml").parent


def _unit(unit_id: str, nivel: int = 0, requiere: list[str] | None = None, **extra: Any) -> dict[str, Any]:
    return {
        "id": unit_id,
        "nombre": unit_id.replace("_", " ").capitalize(),
        "nivel": nivel,
        "rama": "base",
        "requiere": requiere or [],
        **extra,
    }


def _map(*units: dict[str, Any]) -> dict[str, Any]:
    return {
        "version": 1,
        "niveles": {0: "Base", 1: "Siguiente"},
        "ramas": {"base": "Base"},
        "unidades": list(units),
    }


SMALL_MAP = _map(
    _unit("a"),
    _unit("b", requiere=["a"]),
    _unit("c", requiere=["a"]),
    _unit("d", nivel=1, requiere=["b", "c"]),
)


def _validate(data: dict[str, Any], base_dir: Path = CURRICULUM_DIR):
    return validate_map(copy.deepcopy(data), base_dir)


# ------------------------------------------------------------ mapa real


def test_real_map_loads_and_orders_every_unit() -> None:
    curriculum_map = load_map()
    order = curriculum_map.orden_topologico()

    assert sorted(order) == sorted(curriculum_map.unidades)
    seen: set[str] = set()
    for unit_id in order:
        assert set(curriculum_map.unidades[unit_id].requiere) <= seen
        seen.add(unit_id)


def test_real_map_links_existing_probability_unit() -> None:
    unit = load_map().unidades["probabilidad_condicional"]

    assert unit.archivo == "probabilidad_condicional.yml"
    assert unit.nivel == 2


def test_real_map_starts_from_roots_only() -> None:
    curriculum_map = load_map()
    first = {unit.id for unit in curriculum_map.disponibles(set())}

    assert first == {"numeros_naturales"}


def test_conditional_probability_rests_on_fractions_and_sets() -> None:
    ancestors = load_map().ancestros("probabilidad_condicional")

    assert {"fracciones", "porcentajes", "conjuntos", "eventos"} <= ancestors
    assert "derivada" not in ancestors


def test_gradient_descent_backbone_goes_through_chain_rule() -> None:
    ancestors = load_map().ancestros("descenso_gradiente")

    assert {"derivada", "regla_cadena", "gradiente", "funciones"} <= ancestors


# ------------------------------------------------------- consultas del grafo


def test_available_units_follow_mastered_prerequisites() -> None:
    curriculum_map = _validate(SMALL_MAP)

    assert [u.id for u in curriculum_map.disponibles(set())] == ["a"]
    assert [u.id for u in curriculum_map.disponibles({"a"})] == ["b", "c"]
    assert [u.id for u in curriculum_map.disponibles({"a", "b"})] == ["c"]
    assert [u.id for u in curriculum_map.disponibles({"a", "b", "c"})] == ["d"]
    assert curriculum_map.disponibles({"a", "b", "c", "d"}) == []


def test_available_units_ignore_ids_outside_the_map() -> None:
    curriculum_map = _validate(SMALL_MAP)

    assert [u.id for u in curriculum_map.disponibles({"alg-01", "a"})] == ["b", "c"]


def test_ancestors_are_transitive() -> None:
    curriculum_map = _validate(SMALL_MAP)

    assert curriculum_map.ancestros("d") == {"a", "b", "c"}
    assert curriculum_map.ancestros("a") == set()
    with pytest.raises(KeyError):
        curriculum_map.ancestros("no_existe")


def test_order_prefers_lower_level_then_file_order() -> None:
    data = _map(
        _unit("x", nivel=1),
        _unit("y"),
        _unit("z"),
    )

    assert _validate(data).orden_topologico() == ["y", "z", "x"]


# ------------------------------------------------------------- validación


@pytest.mark.parametrize(
    ("units", "message"),
    [
        ((_unit("a"), _unit("a")), "repetido"),
        ((_unit("Con-Mayus"),), "minúsculas"),
        ((_unit("a", requiere=["fantasma"]),), "no existe en el mapa"),
        ((_unit("a", requiere=["a"]),), "a sí misma"),
        ((_unit("a"), _unit("b", requiere=["a", "a"])), "repite"),
        ((_unit("a", nivel=9),), "nivel"),
        ((_unit("a", rama="otra"),), "rama"),
        ((_unit("a", nivel=1), _unit("b", nivel=0, requiere=["a"])), "nivel 1"),
        ((_unit("a", requiere=["b"]), _unit("b", requiere=["a"])), "ciclo"),
        (
            (_unit("a"), _unit("b", requiere=["a"]), _unit("c", requiere=["a", "b"])),
            "a sobra: ya lo requiere b",
        ),
        ((_unit("a", archivo="no_existe.yml"),), "no existe"),
        ((_unit("a", archivo="../secreto.yml"),), "dentro de curriculum"),
    ],
)
def test_invalid_maps_are_rejected(units: tuple[dict[str, Any], ...], message: str) -> None:
    with pytest.raises(CurriculumError, match=message):
        _validate(_map(*units))


def test_cycle_error_names_the_units_involved() -> None:
    data = _map(
        _unit("raiz"),
        _unit("a", requiere=["raiz", "c"]),
        _unit("b", requiere=["a"]),
        _unit("c", requiere=["b"]),
    )

    with pytest.raises(CurriculumError, match="entre: a, b, c"):
        _validate(data)


def test_linked_file_must_have_the_same_id() -> None:
    data = _map(_unit("otra_unidad", archivo="probabilidad_condicional.yml"))

    with pytest.raises(CurriculumError, match="espera 'otra_unidad'"):
        _validate(data)


def test_linked_file_must_be_a_valid_unit(tmp_path: Path) -> None:
    (tmp_path / "rota.yml").write_text("id: rota\n", encoding="utf-8")
    data = _map(_unit("rota", archivo="rota.yml"))

    with pytest.raises(CurriculumError, match="contenido inválido"):
        _validate(data, tmp_path)


def test_map_needs_declared_levels_and_branches() -> None:
    with pytest.raises(CurriculumError, match="niveles"):
        _validate({"ramas": {"base": "Base"}, "unidades": [_unit("a")]})
    with pytest.raises(CurriculumError, match="ramas"):
        _validate({"niveles": {0: "Base"}, "unidades": [_unit("a")]})
