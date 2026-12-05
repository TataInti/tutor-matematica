"""Mapa del temario: unidades conectadas por prerrequisitos.

El mapa vive en ``curriculum/mapa.yml``. Este módulo lo carga, lo valida y
responde las preguntas que necesita el tutor: en qué orden estudiar, qué
unidades están disponibles y qué hay debajo de una unidad para remediar.
"""

from __future__ import annotations

import heapq
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Iterable, Mapping

import yaml

from app.curriculum import CurriculumError, curriculum_dir, find_unit_path, load_unit


MAP_FILENAME = "mapa.yml"
ID_PATTERN = re.compile(r"^[a-z0-9]+(?:_[a-z0-9]+)*$")


@dataclass(frozen=True)
class MapUnit:
    id: str
    nombre: str
    nivel: int
    rama: str
    requiere: tuple[str, ...]
    archivo: str | None = None


@dataclass(frozen=True)
class CurriculumMap:
    niveles: Mapping[int, str]
    ramas: Mapping[str, str]
    # Ordenadas como aparecen en el YAML.
    unidades: Mapping[str, MapUnit]

    def orden_topologico(self) -> list[str]:
        """Orden de estudio válido: cada unidad aparece después de sus prerrequisitos.

        Entre las unidades listas a la vez se prefiere el nivel más bajo y,
        dentro del nivel, el orden del YAML; así el resultado es estable.
        """
        order = _topological_order(self.unidades)
        if len(order) != len(self.unidades):  # validate_map ya lo descarta.
            raise CurriculumError("El mapa tiene un ciclo de prerrequisitos.")
        return order

    def disponibles(self, dominadas: Iterable[str]) -> list[MapUnit]:
        """Unidades no dominadas cuyos prerrequisitos ya están todos dominados.

        Los ids que no son unidades del mapa (por ejemplo ítems sueltos de un
        diagnóstico) se ignoran.
        """
        known = set(dominadas)
        return [
            self.unidades[unit_id]
            for unit_id in self.orden_topologico()
            if unit_id not in known
            and all(req in known for req in self.unidades[unit_id].requiere)
        ]

    def ancestros(self, unidad_id: str) -> set[str]:
        """Todos los prerrequisitos directos e indirectos de una unidad."""
        if unidad_id not in self.unidades:
            raise KeyError(unidad_id)
        return _ancestors(self.unidades, unidad_id)


def _topological_order(units: Mapping[str, MapUnit]) -> list[str]:
    """Orden de Kahn; si hay un ciclo, las unidades trabadas quedan afuera."""
    position = {unit_id: index for index, unit_id in enumerate(units)}
    pending = {unit_id: len(unit.requiere) for unit_id, unit in units.items()}
    dependents: dict[str, list[str]] = {unit_id: [] for unit_id in units}
    for unit in units.values():
        for req in unit.requiere:
            dependents[req].append(unit.id)

    ready = [
        (units[unit_id].nivel, position[unit_id], unit_id)
        for unit_id, count in pending.items()
        if count == 0
    ]
    heapq.heapify(ready)
    order: list[str] = []
    while ready:
        _, _, unit_id = heapq.heappop(ready)
        order.append(unit_id)
        for dependent in dependents[unit_id]:
            pending[dependent] -= 1
            if pending[dependent] == 0:
                heapq.heappush(
                    ready, (units[dependent].nivel, position[dependent], dependent)
                )
    return order


def _ancestors(units: Mapping[str, MapUnit], unidad_id: str) -> set[str]:
    seen: set[str] = set()
    stack = list(units[unidad_id].requiere)
    while stack:
        current = stack.pop()
        if current not in seen:
            seen.add(current)
            stack.extend(units[current].requiere)
    return seen


def _require_text(value: Any, context: str, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise CurriculumError(f"Falta {field} en {context}.")
    return value.strip()


def validate_map(data: Any, base_dir: str | Path) -> CurriculumMap:
    """Valida el contenido del mapa y lo devuelve como objetos inmutables."""
    if not isinstance(data, dict):
        raise CurriculumError("El mapa tiene que ser un objeto YAML.")

    niveles = data.get("niveles")
    if not isinstance(niveles, dict) or not niveles:
        raise CurriculumError("El mapa tiene que declarar niveles.")
    if not all(isinstance(level, int) and not isinstance(level, bool) for level in niveles):
        raise CurriculumError("Los niveles tienen que ser números enteros.")

    ramas = data.get("ramas")
    if not isinstance(ramas, dict) or not ramas:
        raise CurriculumError("El mapa tiene que declarar ramas.")

    raw_units = data.get("unidades")
    if not isinstance(raw_units, list) or not raw_units:
        raise CurriculumError("El mapa tiene que incluir unidades.")

    units: dict[str, MapUnit] = {}
    for index, raw in enumerate(raw_units):
        context = f"unidades[{index}]"
        if not isinstance(raw, dict):
            raise CurriculumError(f"{context} tiene que ser un objeto.")

        unit_id = _require_text(raw.get("id"), context, "id")
        context = f"la unidad {unit_id}"
        if not ID_PATTERN.match(unit_id):
            raise CurriculumError(
                f"El id {unit_id!r} tiene que usar minúsculas, números y guion bajo."
            )
        if unit_id in units:
            raise CurriculumError(f"El id {unit_id} está repetido.")

        nombre = _require_text(raw.get("nombre"), context, "nombre")

        nivel = raw.get("nivel")
        if isinstance(nivel, bool) or nivel not in niveles:
            raise CurriculumError(f"{context} tiene un nivel que no está declarado.")

        rama = raw.get("rama")
        if rama not in ramas:
            raise CurriculumError(f"{context} tiene una rama que no está declarada.")

        requiere = raw.get("requiere", [])
        if not isinstance(requiere, list) or not all(
            isinstance(req, str) for req in requiere
        ):
            raise CurriculumError(f"En {context}, requiere tiene que ser una lista de ids.")
        if len(set(requiere)) != len(requiere):
            raise CurriculumError(f"{context} repite un prerrequisito.")
        if unit_id in requiere:
            raise CurriculumError(f"{context} no puede requerirse a sí misma.")

        archivo = raw.get("archivo")
        if archivo is not None:
            archivo = _require_text(archivo, context, "archivo")
            if Path(archivo).name != archivo:
                raise CurriculumError(
                    f"En {context}, archivo tiene que ser un nombre dentro de curriculum/."
                )

        units[unit_id] = MapUnit(
            id=unit_id,
            nombre=nombre,
            nivel=nivel,
            rama=rama,
            requiere=tuple(requiere),
            archivo=archivo,
        )

    for unit in units.values():
        for req in unit.requiere:
            if req not in units:
                raise CurriculumError(
                    f"La unidad {unit.id} requiere {req}, que no existe en el mapa."
                )
            if units[req].nivel > unit.nivel:
                raise CurriculumError(
                    f"La unidad {unit.id} (nivel {unit.nivel}) no puede requerir "
                    f"{req}, que es de nivel {units[req].nivel}."
                )

    order = _topological_order(units)
    if len(order) != len(units):
        stuck = sorted(set(units).difference(order))
        raise CurriculumError(
            "El mapa tiene un ciclo de prerrequisitos entre: " + ", ".join(stuck) + "."
        )

    # Un prerrequisito directo que ya llega por otro camino ensucia el grafo:
    # se pide declarar solo lo inmediato.
    for unit in units.values():
        for req in unit.requiere:
            for other in unit.requiere:
                if other != req and req in _ancestors(units, other):
                    raise CurriculumError(
                        f"En {unit.id}, {req} sobra: ya lo requiere {other}."
                    )

    base = Path(base_dir)
    for unit in units.values():
        if unit.archivo is None:
            continue
        path = base / unit.archivo
        if not path.is_file():
            raise CurriculumError(f"La unidad {unit.id} apunta a {unit.archivo}, que no existe.")
        try:
            content = load_unit(path)
        except CurriculumError as exc:
            raise CurriculumError(f"La unidad {unit.id} tiene contenido inválido: {exc}") from exc
        if content["id"] != unit.id:
            raise CurriculumError(
                f"{unit.archivo} tiene id {content['id']!r}, pero el mapa espera {unit.id!r}."
            )

    return CurriculumMap(niveles=dict(niveles), ramas=dict(ramas), unidades=units)


def load_map(path: str | Path | None = None) -> CurriculumMap:
    """Carga y valida el mapa; por defecto, ``curriculum/mapa.yml``."""
    source = Path(path) if path is not None else find_unit_path(MAP_FILENAME)
    try:
        with source.open(encoding="utf-8") as file:
            data = yaml.safe_load(file)
    except OSError as exc:
        raise CurriculumError(f"No se pudo leer el mapa: {source}") from exc
    except yaml.YAMLError as exc:
        raise CurriculumError(f"El YAML del mapa no es válido: {source}") from exc
    return validate_map(data, source.parent)


@lru_cache(maxsize=4)
def _load_map_cached(directory: str, _stamp: tuple[tuple[str, int], ...]) -> CurriculumMap:
    return load_map(Path(directory) / MAP_FILENAME)


def cargar_mapa() -> CurriculumMap:
    """Mapa validado, recargado solo cuando cambia algún YAML del temario."""
    directory = curriculum_dir()
    stamp = tuple(
        sorted((path.name, path.stat().st_mtime_ns) for path in directory.glob("*.yml"))
    )
    return _load_map_cached(str(directory), stamp)


def cargar_unidad(map_unit: MapUnit) -> dict[str, Any] | None:
    """Contenido de una unidad del mapa, o None si todavía no tiene."""
    if not map_unit.archivo:
        return None
    return load_unit(curriculum_dir() / map_unit.archivo)


def _print_summary(curriculum_map: CurriculumMap) -> None:
    by_level: dict[int, list[MapUnit]] = {}
    for unit_id in curriculum_map.orden_topologico():
        unit = curriculum_map.unidades[unit_id]
        by_level.setdefault(unit.nivel, []).append(unit)
    for level, name in curriculum_map.niveles.items():
        units = by_level.get(level, [])
        print(f"\nNivel {level} · {name} ({len(units)} unidades)")
        for unit in units:
            mark = "●" if unit.archivo else "○"
            reqs = ", ".join(unit.requiere) or "—"
            print(f"  {mark} {unit.id:<28} ← {reqs}")
    total = len(curriculum_map.unidades)
    with_content = sum(1 for unit in curriculum_map.unidades.values() if unit.archivo)
    print(f"\n{total} unidades, {with_content} con contenido (●).")


if __name__ == "__main__":
    _print_summary(load_map())
