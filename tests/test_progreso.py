from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

from app import progreso
from app.db import abrir, connect_db
from app.mapa import load_map


HOY = date(2026, 12, 4)


def _dominar(db: Path, unidad: str, hoy: date = HOY) -> None:
    progreso.registrar_test(db, unidad, 5, 5, hoy=hoy)
    for i in range(progreso.PRACTICA_PARA_DOMINAR):
        progreso.registrar_practica(db, unidad, f"e:{i}", True, False, hoy=hoy)


def test_unit_needs_test_and_three_unaided_exercises(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    progreso.registrar_test(db, "fracciones", 3, 5, hoy=HOY)
    assert not progreso.estado(db, "fracciones").test_aprobado

    progreso.registrar_test(db, "fracciones", 4, 5, hoy=HOY)
    for i in range(2):
        _, conto, recien = progreso.registrar_practica(db, "fracciones", f"e:{i}", True, False, hoy=HOY)
        assert conto and not recien
    assert not progreso.estado(db, "fracciones").dominada

    _, _, recien = progreso.registrar_practica(db, "fracciones", "e:2", True, False, hoy=HOY)
    estado = progreso.estado(db, "fracciones")
    assert recien and estado.dominada
    assert estado.proxima_revision == HOY + timedelta(days=1)


def test_practice_after_seeing_solution_or_repeated_does_not_count(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    _, conto, _ = progreso.registrar_practica(db, "u", "e:1", True, True, hoy=HOY)
    assert not conto
    _, conto, _ = progreso.registrar_practica(db, "u", "e:2", True, False, hoy=HOY)
    assert conto
    _, conto, _ = progreso.registrar_practica(db, "u", "e:2", True, False, hoy=HOY)
    assert not conto
    _, conto, _ = progreso.registrar_practica(db, "u", "e:3", False, False, hoy=HOY)
    assert not conto
    assert progreso.estado(db, "u").practica_correctas == 1


def test_best_test_score_is_kept(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    progreso.registrar_test(db, "u", 5, 5, hoy=HOY)
    progreso.registrar_test(db, "u", 1, 5, hoy=HOY)
    estado = progreso.estado(db, "u")
    assert estado.test_mejor == 1.0 and estado.test_aprobado


def test_spaced_review_grows_and_resets(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    _dominar(db, "u")
    dia = HOY + timedelta(days=1)
    assert progreso.estado(db, "u").toca_repaso(dia)

    estado = progreso.registrar_repaso(db, "u", "e:x", True, hoy=dia)
    assert estado.intervalo_dias == 3
    assert estado.proxima_revision == dia + timedelta(days=3)

    estado = progreso.registrar_repaso(db, "u", "e:y", True, hoy=dia)
    assert estado.intervalo_dias == 7

    estado = progreso.registrar_repaso(db, "u", "e:z", False, hoy=dia)
    assert estado.intervalo_dias == 1
    assert estado.dominada, "un repaso fallido no bloquea las unidades siguientes"
    assert estado.ultimo_repaso_ok is False


def test_review_interval_stops_growing_at_the_last_step(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    _dominar(db, "u")
    estado = None
    for _ in range(12):
        estado = progreso.registrar_repaso(db, "u", "e", True, hoy=HOY)
    assert estado is not None and estado.intervalo_dias == progreso.INTERVALOS[-1]


def test_map_states_follow_prerequisites(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    mapa = load_map()
    estados = progreso.estados(db)
    assert progreso.estado_en_mapa(mapa.unidades["numeros_naturales"], estados, HOY) == "disponible"
    assert progreso.estado_en_mapa(mapa.unidades["divisibilidad"], estados, HOY) == "bloqueada"

    _dominar(db, "numeros_naturales")
    estados = progreso.estados(db)
    assert progreso.estado_en_mapa(mapa.unidades["numeros_naturales"], estados, HOY) == "dominada"
    assert progreso.estado_en_mapa(mapa.unidades["numeros_naturales"], estados, HOY + timedelta(days=1)) == "repasar"
    assert progreso.estado_en_mapa(mapa.unidades["divisibilidad"], estados, HOY) == "disponible"

    progreso.marcar_teoria_vista(db, "divisibilidad")
    estados = progreso.estados(db)
    assert progreso.estado_en_mapa(mapa.unidades["divisibilidad"], estados, HOY) == "en_curso"


def test_recommendation_prefers_units_in_progress(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    mapa = load_map()
    assert progreso.siguiente_recomendada(mapa, db).id == "numeros_naturales"
    _dominar(db, "numeros_naturales")
    assert progreso.siguiente_recomendada(mapa, db).id == "divisibilidad"
    progreso.marcar_teoria_vista(db, "angulos")
    assert progreso.siguiente_recomendada(mapa, db).id == "angulos"


def test_pending_reviews_only_lists_due_units_with_content(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    mapa = load_map()
    _dominar(db, "fracciones", hoy=HOY - timedelta(days=5))
    progreso.marcar_dominada(db, "vectores", "manual")
    pendientes = progreso.pendientes_de_repaso(mapa, db, hoy=HOY)
    assert [u.id for u in pendientes] == ["fracciones"]


def test_placement_marks_known_units_with_a_confirmation_review(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    progreso.marcar_dominada(db, "fracciones", "ubicacion", hoy=HOY)
    estado = progreso.estado(db, "fracciones")
    assert estado.dominada and estado.origen == "ubicacion"
    assert estado.proxima_revision == HOY + timedelta(days=progreso.INTERVALO_UBICACION)
    progreso.desmarcar_dominada(db, "fracciones")
    assert not progreso.estado(db, "fracciones").dominada


def test_reset_clears_everything(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    _dominar(db, "u")
    progreso.registrar_ubicacion(db, "u", "sabe")
    progreso.guardar_consulta(db, "u", "¿Qué es?", "Es…")
    progreso.reiniciar_todo(db)
    assert progreso.estados(db) == {}
    assert progreso.resultados_ubicacion(db) == {}
    assert progreso.consultas(db, "u") == []


def test_perspectives_are_remembered_per_exercise(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    assert progreso.perspectivas_usadas(db, "u", "e:1") == ()
    progreso.guardar_perspectivas(db, "u", "e:1", ["vida"])
    progreso.guardar_perspectivas(db, "u", "e:1", ["vida", "empresa"])
    assert progreso.perspectivas_usadas(db, "u", "e:1") == ("vida", "empresa")
    assert progreso.perspectivas_usadas(db, "u", "e:2") == ()


def test_old_schema_is_upgraded(tmp_path: Path) -> None:
    db = tmp_path / "t.db"
    viejo = connect_db(db)
    viejo.execute("CREATE TABLE items_sabidos (item_id TEXT PRIMARY KEY, unidad_id TEXT NOT NULL)")
    viejo.commit()
    viejo.close()

    with abrir(db) as connection:
        tablas = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert "items_sabidos" not in tablas
    assert "estado_unidad" in tablas
