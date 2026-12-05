"""Progreso de estudio: dominio de unidades y repaso espaciado.

Reglas
------
* Una unidad queda **dominada** cuando el test sale con 80 % o más y hay
  tres ejercicios de práctica resueltos sin mirar la solución completa.
* Una unidad dominada vuelve a aparecer para **repaso** después de 1, 3, 7,
  16, 35 y 75 días. Un repaso bien hecho estira el intervalo; uno mal hecho lo
  vuelve a un día, sin quitar el dominio (no se bloquean unidades siguientes).
* El **diagnóstico de ubicación** marca como dominadas las unidades que ya
  sabés, con un primer repaso a los 3 días para confirmarlo.
"""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Iterable, Literal

from app.db import TABLES, abrir
from app.mapa import CurriculumMap, MapUnit

APROBACION_TEST = 0.8
PRACTICA_PARA_DOMINAR = 3
INTERVALOS = (1, 3, 7, 16, 35, 75)
INTERVALO_UBICACION = 3

Estado = Literal["bloqueada", "disponible", "en_curso", "dominada", "repasar"]


@dataclass(frozen=True)
class EstadoUnidad:
    unidad_id: str
    teoria_vista: bool = False
    test_mejor: float | None = None
    test_aprobado: bool = False
    practica_correctas: int = 0
    dominada: bool = False
    origen: str | None = None
    intervalo_dias: int | None = None
    proxima_revision: date | None = None
    repasos_ok: int = 0
    ultimo_repaso_ok: bool | None = None

    def toca_repaso(self, hoy: date) -> bool:
        return self.dominada and self.proxima_revision is not None and self.proxima_revision <= hoy

    @property
    def iniciada(self) -> bool:
        return self.teoria_vista or self.test_mejor is not None or self.practica_correctas > 0


def _hoy(hoy: date | None) -> date:
    return hoy or date.today()


def _ahora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _row_to_state(row: sqlite3.Row) -> EstadoUnidad:
    proxima = row["proxima_revision"]
    ultimo = row["ultimo_repaso_ok"]
    return EstadoUnidad(
        unidad_id=row["unidad_id"],
        teoria_vista=bool(row["teoria_vista"]),
        test_mejor=row["test_mejor"],
        test_aprobado=bool(row["test_aprobado"]),
        practica_correctas=row["practica_correctas"],
        dominada=bool(row["dominada"]),
        origen=row["origen"],
        intervalo_dias=row["intervalo_dias"],
        proxima_revision=date.fromisoformat(proxima) if proxima else None,
        repasos_ok=row["repasos_ok"],
        ultimo_repaso_ok=None if ultimo is None else bool(ultimo),
    )


def _ensure_row(connection: sqlite3.Connection, unidad_id: str) -> None:
    connection.execute(
        "INSERT OR IGNORE INTO estado_unidad (unidad_id, actualizado_en) VALUES (?, ?)",
        (unidad_id, _ahora()),
    )


def _update(connection: sqlite3.Connection, unidad_id: str, **fields: Any) -> None:
    _ensure_row(connection, unidad_id)
    fields["actualizado_en"] = _ahora()
    assignments = ", ".join(f"{name} = ?" for name in fields)
    connection.execute(
        f"UPDATE estado_unidad SET {assignments} WHERE unidad_id = ?",
        (*fields.values(), unidad_id),
    )


def _registrar_intento(
    connection: sqlite3.Connection,
    unidad_id: str,
    tipo: str,
    item_id: str,
    correcto: bool,
    respuesta: str | None = None,
    detalle: dict[str, Any] | None = None,
) -> None:
    connection.execute(
        "INSERT INTO intentos (unidad_id, tipo, item_id, correcto, respuesta, detalle, creado_en)"
        " VALUES (?, ?, ?, ?, ?, ?, ?)",
        (
            unidad_id,
            tipo,
            item_id,
            int(correcto),
            respuesta,
            json.dumps(detalle, ensure_ascii=False) if detalle else None,
            _ahora(),
        ),
    )


def _get(connection: sqlite3.Connection, unidad_id: str) -> EstadoUnidad:
    row = connection.execute(
        "SELECT * FROM estado_unidad WHERE unidad_id = ?", (unidad_id,)
    ).fetchone()
    return _row_to_state(row) if row else EstadoUnidad(unidad_id)


def _dominar_si_corresponde(connection: sqlite3.Connection, unidad_id: str, hoy: date) -> bool:
    state = _get(connection, unidad_id)
    if state.dominada:
        return False
    if state.test_aprobado and state.practica_correctas >= PRACTICA_PARA_DOMINAR:
        _update(
            connection,
            unidad_id,
            dominada=1,
            origen="estudio",
            dominada_en=hoy.isoformat(),
            intervalo_dias=INTERVALOS[0],
            proxima_revision=(hoy + timedelta(days=INTERVALOS[0])).isoformat(),
        )
        return True
    return False


# ------------------------------------------------------------------ lectura


def estados(db_path: Path) -> dict[str, EstadoUnidad]:
    with abrir(db_path) as connection:
        rows = connection.execute("SELECT * FROM estado_unidad").fetchall()
    return {row["unidad_id"]: _row_to_state(row) for row in rows}


def estado(db_path: Path, unidad_id: str) -> EstadoUnidad:
    with abrir(db_path) as connection:
        return _get(connection, unidad_id)


def dominadas(db_path: Path) -> set[str]:
    return {uid for uid, state in estados(db_path).items() if state.dominada}


def estado_en_mapa(
    unidad: MapUnit, estados_por_id: dict[str, EstadoUnidad], hoy: date | None = None
) -> Estado:
    hoy = _hoy(hoy)
    state = estados_por_id.get(unidad.id, EstadoUnidad(unidad.id))
    if state.dominada:
        return "repasar" if state.toca_repaso(hoy) else "dominada"
    prerequisites_ok = all(
        estados_por_id.get(req, EstadoUnidad(req)).dominada for req in unidad.requiere
    )
    if not prerequisites_ok:
        return "bloqueada"
    return "en_curso" if state.iniciada else "disponible"


def pendientes_de_repaso(
    curriculum_map: CurriculumMap, db_path: Path, hoy: date | None = None
) -> list[MapUnit]:
    """Unidades con contenido cuyo repaso ya venció, las más atrasadas primero."""
    hoy = _hoy(hoy)
    todos = estados(db_path)
    due = [
        (todos[uid].proxima_revision, curriculum_map.unidades[uid])
        for uid in curriculum_map.orden_topologico()
        if uid in todos
        and todos[uid].toca_repaso(hoy)
        and curriculum_map.unidades[uid].archivo
    ]
    due.sort(key=lambda item: item[0] or hoy)
    return [unit for _, unit in due]


def siguiente_recomendada(
    curriculum_map: CurriculumMap, db_path: Path, hoy: date | None = None
) -> MapUnit | None:
    """Primero lo que está en curso, después lo disponible, siempre con contenido."""
    todos = estados(db_path)
    hechas = {uid for uid, state in todos.items() if state.dominada}
    disponibles = [u for u in curriculum_map.disponibles(hechas) if u.archivo]
    en_curso = [u for u in disponibles if todos.get(u.id, EstadoUnidad(u.id)).iniciada]
    if en_curso:
        return en_curso[0]
    if disponibles:
        return disponibles[0]
    sin_contenido = curriculum_map.disponibles(hechas)
    return sin_contenido[0] if sin_contenido else None


def historial_reciente(db_path: Path, unidad_id: str, limite: int = 10) -> list[dict[str, Any]]:
    with abrir(db_path) as connection:
        rows = connection.execute(
            "SELECT tipo, item_id, correcto, respuesta, creado_en FROM intentos"
            " WHERE unidad_id = ? ORDER BY id DESC LIMIT ?",
            (unidad_id, limite),
        ).fetchall()
    return [dict(row) for row in rows]


def errores_recientes_practica(db_path: Path, unidad_id: str, ultimos: int = 4) -> int:
    with abrir(db_path) as connection:
        rows = connection.execute(
            "SELECT correcto FROM intentos WHERE unidad_id = ? AND tipo = 'practica'"
            " ORDER BY id DESC LIMIT ?",
            (unidad_id, ultimos),
        ).fetchall()
    return sum(1 for row in rows if not row["correcto"])


def resumen_actividad(db_path: Path) -> dict[str, int]:
    with abrir(db_path) as connection:
        total = connection.execute("SELECT COUNT(*) FROM intentos").fetchone()[0]
        correctos = connection.execute("SELECT COUNT(*) FROM intentos WHERE correcto = 1").fetchone()[0]
        dias = connection.execute(
            "SELECT COUNT(DISTINCT substr(creado_en, 1, 10)) FROM intentos"
        ).fetchone()[0]
    return {"intentos": total, "correctos": correctos, "dias": dias}


# ---------------------------------------------------------------- escritura


def marcar_teoria_vista(db_path: Path, unidad_id: str) -> None:
    with abrir(db_path) as connection:
        _update(connection, unidad_id, teoria_vista=1)


def registrar_test(
    db_path: Path,
    unidad_id: str,
    correctas: int,
    total: int,
    detalle: dict[str, Any] | None = None,
    hoy: date | None = None,
) -> EstadoUnidad:
    puntaje = correctas / total if total else 0.0
    with abrir(db_path) as connection:
        state = _get(connection, unidad_id)
        mejor = max(puntaje, state.test_mejor or 0.0)
        _update(
            connection,
            unidad_id,
            test_mejor=mejor,
            test_aprobado=int(state.test_aprobado or puntaje >= APROBACION_TEST),
        )
        _registrar_intento(
            connection, unidad_id, "test", "test", puntaje >= APROBACION_TEST, f"{correctas}/{total}", detalle
        )
        _dominar_si_corresponde(connection, unidad_id, _hoy(hoy))
        return _get(connection, unidad_id)


def registrar_practica(
    db_path: Path,
    unidad_id: str,
    clave: str,
    correcto: bool,
    vio_solucion: bool,
    respuesta: str | None = None,
    detalle: dict[str, Any] | None = None,
    hoy: date | None = None,
) -> tuple[EstadoUnidad, bool, bool]:
    """Registra un intento. Devuelve (estado, contó_para_dominio, recién_dominada)."""
    with abrir(db_path) as connection:
        _ensure_row(connection, unidad_id)
        _registrar_intento(connection, unidad_id, "practica", clave, correcto, respuesta, detalle)
        conto = False
        if correcto and not vio_solucion:
            cursor = connection.execute(
                "INSERT OR IGNORE INTO practica_contada (unidad_id, clave) VALUES (?, ?)",
                (unidad_id, clave),
            )
            if cursor.rowcount:
                conto = True
                connection.execute(
                    "UPDATE estado_unidad SET practica_correctas = practica_correctas + 1"
                    " WHERE unidad_id = ?",
                    (unidad_id,),
                )
        recien = _dominar_si_corresponde(connection, unidad_id, _hoy(hoy))
        return _get(connection, unidad_id), conto, recien


def registrar_papel(
    db_path: Path, unidad_id: str, clave: str, correcto: bool, respuesta: str | None, detalle: dict[str, Any] | None = None
) -> None:
    with abrir(db_path) as connection:
        _registrar_intento(connection, unidad_id, "papel", clave, correcto, respuesta, detalle)


def registrar_repaso(
    db_path: Path, unidad_id: str, clave: str, correcto: bool, respuesta: str | None = None, hoy: date | None = None
) -> EstadoUnidad:
    hoy = _hoy(hoy)
    with abrir(db_path) as connection:
        state = _get(connection, unidad_id)
        _registrar_intento(connection, unidad_id, "repaso", clave, correcto, respuesta)
        if correcto:
            current = state.intervalo_dias or INTERVALOS[0]
            following = next((i for i in INTERVALOS if i > current), INTERVALOS[-1])
            _update(
                connection,
                unidad_id,
                intervalo_dias=following,
                proxima_revision=(hoy + timedelta(days=following)).isoformat(),
                repasos_ok=state.repasos_ok + 1,
                ultimo_repaso_ok=1,
            )
        else:
            _update(
                connection,
                unidad_id,
                intervalo_dias=INTERVALOS[0],
                proxima_revision=(hoy + timedelta(days=INTERVALOS[0])).isoformat(),
                ultimo_repaso_ok=0,
            )
        return _get(connection, unidad_id)


def marcar_dominada(
    db_path: Path, unidad_id: str, origen: Literal["ubicacion", "manual"], hoy: date | None = None
) -> None:
    """Dominio sin pasar por el test y la práctica (diagnóstico o autoevaluación)."""
    hoy = _hoy(hoy)
    proxima = (hoy + timedelta(days=INTERVALO_UBICACION)).isoformat() if origen == "ubicacion" else None
    with abrir(db_path) as connection:
        _update(
            connection,
            unidad_id,
            dominada=1,
            origen=origen,
            dominada_en=hoy.isoformat(),
            intervalo_dias=INTERVALO_UBICACION if origen == "ubicacion" else None,
            proxima_revision=proxima,
        )


def desmarcar_dominada(db_path: Path, unidad_id: str) -> None:
    with abrir(db_path) as connection:
        _update(connection, unidad_id, dominada=0, origen=None, dominada_en=None,
                intervalo_dias=None, proxima_revision=None)


# ---------------------------------------------------------- perspectivas IA


def perspectivas_usadas(db_path: Path, unidad_id: str, clave: str) -> tuple[str, ...]:
    with abrir(db_path) as connection:
        row = connection.execute(
            "SELECT usadas FROM perspectivas WHERE unidad_id = ? AND clave = ?", (unidad_id, clave)
        ).fetchone()
    return tuple(json.loads(row["usadas"])) if row else ()


def guardar_perspectivas(db_path: Path, unidad_id: str, clave: str, usadas: Iterable[str]) -> None:
    with abrir(db_path) as connection:
        connection.execute(
            "INSERT INTO perspectivas (unidad_id, clave, usadas) VALUES (?, ?, ?)"
            " ON CONFLICT (unidad_id, clave) DO UPDATE SET usadas = excluded.usadas",
            (unidad_id, clave, json.dumps(list(usadas))),
        )


# ------------------------------------------------------------- consultas IA


def guardar_consulta(db_path: Path, unidad_id: str, pregunta: str, respuesta: str) -> None:
    with abrir(db_path) as connection:
        connection.execute(
            "INSERT INTO consultas (unidad_id, pregunta, respuesta, creado_en) VALUES (?, ?, ?, ?)",
            (unidad_id, pregunta, respuesta, _ahora()),
        )


def consultas(db_path: Path, unidad_id: str, limite: int = 20) -> list[dict[str, Any]]:
    with abrir(db_path) as connection:
        rows = connection.execute(
            "SELECT pregunta, respuesta, creado_en FROM consultas WHERE unidad_id = ?"
            " ORDER BY id DESC LIMIT ?",
            (unidad_id, limite),
        ).fetchall()
    return [dict(row) for row in rows]


# ---------------------------------------------------------------- ubicación


def resultados_ubicacion(db_path: Path) -> dict[str, str]:
    with abrir(db_path) as connection:
        rows = connection.execute("SELECT unidad_id, resultado FROM ubicacion").fetchall()
    return {row["unidad_id"]: row["resultado"] for row in rows}


def registrar_ubicacion(db_path: Path, unidad_id: str, resultado: Literal["sabe", "no_sabe", "salteada"]) -> None:
    with abrir(db_path) as connection:
        connection.execute(
            "INSERT INTO ubicacion (unidad_id, resultado, creado_en) VALUES (?, ?, ?)"
            " ON CONFLICT (unidad_id) DO UPDATE SET resultado = excluded.resultado",
            (unidad_id, resultado, _ahora()),
        )


def reiniciar_ubicacion(db_path: Path) -> None:
    with abrir(db_path) as connection:
        connection.execute("DELETE FROM ubicacion")


def reiniciar_todo(db_path: Path) -> None:
    with abrir(db_path) as connection:
        for table in TABLES:
            connection.execute(f"DELETE FROM {table}")
