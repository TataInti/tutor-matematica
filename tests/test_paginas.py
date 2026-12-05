from __future__ import annotations

import json
import re
from io import BytesIO
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import pages, progreso
from app.db import get_database_path
from app.ejercicios import instanciar
from app.main import app
from app.mapa import cargar_mapa, cargar_unidad
from app.tutor_ia import get_tutor

UNIDAD = "probabilidad_condicional"


class MockTutor:
    def __init__(self, lectura: dict[str, Any] | None = None) -> None:
        self.prompts: list[str] = []
        self.lectura = lectura

    def complete_text(self, prompt: str, system_prompt: str | None = None) -> dict[str, Any]:
        self.prompts.append(prompt)
        return {"choices": [{"message": {"content": f"Respuesta simulada {len(self.prompts)}."}}]}

    def complete_vision(self, prompt, image_bytes, media_type, system_prompt=None, filename=None):
        self.prompts.append(prompt)
        return {"choices": [{"message": {"content": "```json\n" + json.dumps(self.lectura) + "\n```"}}]}


@pytest.fixture
def db(tmp_path: Path):
    path = tmp_path / "tutor.db"
    app.dependency_overrides[get_database_path] = lambda: path
    app.dependency_overrides[get_tutor] = lambda: None
    try:
        yield path
    finally:
        app.dependency_overrides.clear()


@pytest.fixture
def client(db: Path):
    with TestClient(app) as test_client:
        yield test_client


def _unidad() -> dict[str, Any]:
    unidad = cargar_unidad(cargar_mapa().unidades[UNIDAD])
    assert unidad is not None
    return unidad


def _semilla(html: str) -> int:
    return int(re.search(r'name="semilla" value="(\d+)"', html).group(1))


def _ejercicio_id(html: str) -> str:
    return re.search(r'name="ejercicio_id" value="([^"]+)"', html).group(1)


def test_home_shows_map_and_first_time_invitation(client: TestClient) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert "Mapa del temario" in response.text
    assert "diagnóstico de ubicación" in response.text
    assert "Probabilidad condicional" in response.text


def test_unknown_unit_is_a_friendly_404(client: TestClient) -> None:
    response = client.get("/unidad/no_existe")
    assert response.status_code == 404
    assert "No encontré esa unidad" in response.text


def test_learn_page_renders_every_didactic_block(client: TestClient, db: Path) -> None:
    response = client.get(f"/unidad/{UNIDAD}")
    assert response.status_code == 200
    html = response.text
    assert "La idea, en palabras simples" in html
    assert 'data-widget="venn"' in html
    assert "La fórmula, parte por parte" in html
    assert "parte-a" in html
    assert "Ejemplo resuelto" in html
    assert "Errores comunes" in html
    assert "Ficha resumen" in html
    assert progreso.estado(db, UNIDAD).teoria_vista


def test_unit_without_content_offers_manual_mastery(client: TestClient, db: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # Hoy todas las unidades del mapa tienen contenido: simulamos una que todavía no.
    sin_contenido = "svd"
    original = pages.cargar_unidad
    monkeypatch.setattr(pages, "cargar_unidad", lambda u: None if u.id == sin_contenido else original(u))
    response = client.get(f"/unidad/{sin_contenido}")
    assert "todavía no tiene lecciones" in response.text
    client.post(f"/unidad/{sin_contenido}/marcar", data={"accion": "marcar"})
    assert progreso.estado(db, sin_contenido).dominada
    client.post(f"/unidad/{sin_contenido}/marcar", data={"accion": "desmarcar"})
    assert not progreso.estado(db, sin_contenido).dominada


def test_test_page_grades_and_explains(client: TestClient, db: Path) -> None:
    unidad = _unidad()
    preguntas = unidad["items_opcion_multiple"]
    respuestas = {}
    for i, p in enumerate(preguntas):
        if i == 0:
            respuestas[p["id"]] = next(o["id"] for o in p["opciones"] if o["id"] != p["respuesta_correcta"])
        else:
            respuestas[p["id"]] = p["respuesta_correcta"]
    response = client.post(f"/unidad/{UNIDAD}/test", data=respuestas)
    assert response.status_code == 200
    assert f"{len(preguntas) - 1} de {len(preguntas)}" in response.text
    assert "Sobre tu elección" in response.text
    assert progreso.estado(db, UNIDAD).test_aprobado


def test_options_keep_their_order_when_grading(client: TestClient) -> None:
    pregunta = _unidad()["items_opcion_multiple"][0]
    orden = ",".join(reversed([o["id"] for o in pregunta["opciones"]]))
    response = client.post(f"/unidad/{UNIDAD}/test", data={f"orden_{pregunta['id']}": orden})
    html = response.text
    ids_en_pantalla = re.findall(rf'name="{pregunta["id"]}" value="([^"]+)"', html)
    assert ",".join(ids_en_pantalla) == orden


def test_incomplete_test_is_not_recorded(client: TestClient, db: Path) -> None:
    response = client.post(f"/unidad/{UNIDAD}/test", data={})
    assert "Te faltan preguntas" in response.text
    assert progreso.estado(db, UNIDAD).test_mejor is None


def test_practice_wrong_answer_reveals_a_hint_then_right_answer_counts(client: TestClient, db: Path) -> None:
    html = client.get(f"/unidad/{UNIDAD}/practica").text
    ejercicio_id, semilla = _ejercicio_id(html), _semilla(html)
    ejercicio = next(e for e in _unidad()["ejercicios"] if e["id"] == ejercicio_id)
    instancia = instanciar(UNIDAD, ejercicio, semilla)
    campo = instancia.campos[0]
    base = {"ejercicio_id": ejercicio_id, "semilla": semilla, "pistas_vistas": 0, "vio_solucion": 0, "intentos": 0}

    mal = client.post(f"/unidad/{UNIDAD}/practica", data={**base, "accion": "responder", f"r_{campo.nombre}": "999"}).text
    assert "Todavía no" in mal
    assert "Pistas" in mal
    assert progreso.estado(db, UNIDAD).practica_correctas == 0

    bien = client.post(
        f"/unidad/{UNIDAD}/practica",
        data={**base, "intentos": 1, "accion": "responder", f"r_{campo.nombre}": campo.esperado_texto},
    ).text
    assert "¡Correcto!" in bien
    assert "Solución paso a paso" in bien
    assert progreso.estado(db, UNIDAD).practica_correctas == 1


def test_practice_after_viewing_solution_does_not_count(client: TestClient, db: Path) -> None:
    html = client.get(f"/unidad/{UNIDAD}/practica").text
    ejercicio_id, semilla = _ejercicio_id(html), _semilla(html)
    ejercicio = next(e for e in _unidad()["ejercicios"] if e["id"] == ejercicio_id)
    campo = instanciar(UNIDAD, ejercicio, semilla).campos[0]
    base = {"ejercicio_id": ejercicio_id, "semilla": semilla, "pistas_vistas": 0, "intentos": 1}
    vista = client.post(f"/unidad/{UNIDAD}/practica", data={**base, "vio_solucion": 0, "accion": "solucion"}).text
    assert 'name="vio_solucion" value="1"' in vista
    client.post(
        f"/unidad/{UNIDAD}/practica",
        data={**base, "vio_solucion": 1, "accion": "responder", f"r_{campo.nombre}": campo.esperado_texto},
    )
    assert progreso.estado(db, UNIDAD).practica_correctas == 0


def test_practice_ai_help_uses_student_answer_and_rotates_perspective(client: TestClient, db: Path) -> None:
    tutor = MockTutor()
    app.dependency_overrides[get_tutor] = lambda: tutor
    html = client.get(f"/unidad/{UNIDAD}/practica").text
    data = {
        "ejercicio_id": _ejercicio_id(html), "semilla": _semilla(html), "pistas_vistas": 1,
        "vio_solucion": 0, "intentos": 1, "ultima_respuesta": "P: 0,15", "accion": "ayuda_ia",
    }
    primera = client.post(f"/unidad/{UNIDAD}/practica", data=data).text
    assert "Pista del tutor" in primera and "Respuesta simulada 1." in primera
    assert "Su respuesta fue: P: 0,15" in tutor.prompts[0]
    segunda = client.post(f"/unidad/{UNIDAD}/practica", data=data).text
    assert "Otra perspectiva" in segunda
    tercera = client.post(f"/unidad/{UNIDAD}/practica", data=data).text
    assert "La clave del ejercicio" in tercera
    assert len(tutor.prompts) == 2


def test_other_exercise_redirects_to_a_new_one(client: TestClient) -> None:
    html = client.get(f"/unidad/{UNIDAD}/practica").text
    response = client.post(
        f"/unidad/{UNIDAD}/practica",
        data={"ejercicio_id": _ejercicio_id(html), "semilla": _semilla(html), "accion": "otro"},
        follow_redirects=False,
    )
    assert response.status_code == 303
    assert "anterior=" in response.headers["location"]


def _papel() -> tuple[str, int, Any]:
    ejercicio = _unidad()["ejercicios_papel"][0]
    from app.pages import _semilla_papel

    semilla = _semilla_papel(UNIDAD, ejercicio["id"])
    return ejercicio["id"], semilla, instanciar(UNIDAD, ejercicio, semilla)


def test_paper_exercise_is_stable_and_graded_by_typed_answer(client: TestClient, db: Path) -> None:
    ejercicio_id, semilla, instancia = _papel()
    assert client.get(f"/unidad/{UNIDAD}/papel").text.count(f'value="{semilla}"') >= 1
    response = client.post(
        f"/unidad/{UNIDAD}/papel/{ejercicio_id}",
        data={"semilla": semilla, "respuesta": instancia.campos[0].esperado_texto},
    )
    assert "¡Correcto!" in response.text
    mal = client.post(f"/unidad/{UNIDAD}/papel/{ejercicio_id}", data={"semilla": semilla, "respuesta": "0"})
    assert "Todavía no" in mal.text
    assert "La clave" in mal.text  # sin IA se muestra el paso clave


def test_paper_photo_is_read_by_vision_model(client: TestClient, monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "k")
    monkeypatch.setenv("OPENROUTER_TUTOR_MODEL", "t")
    monkeypatch.setenv("OPENROUTER_VISION_MODEL", "v")
    ejercicio_id, semilla, instancia = _papel()
    tutor = MockTutor(
        lectura={
            "legible": True, "transcripcion": "…", "resultado": instancia.campos[0].esperado_texto,
            "confianza": "alta", "motivo_si_ilegible": None, "comentario": "Buen planteo de la tabla.",
        }
    )
    app.dependency_overrides[get_tutor] = lambda: tutor
    imagen = BytesIO()
    Image.new("RGB", (40, 40), "white").save(imagen, format="JPEG")
    response = client.post(
        f"/unidad/{UNIDAD}/papel/{ejercicio_id}",
        data={"semilla": semilla},
        files={"foto": ("hoja.jpg", imagen.getvalue(), "image/jpeg")},
    )
    assert "¡Correcto!" in response.text
    assert "Buen planteo de la tabla." in response.text
    assert instancia.enunciado.split("\n")[0][:30] in tutor.prompts[0]


def test_tutor_page_without_ai_explains_configuration(client: TestClient) -> None:
    response = client.post(f"/unidad/{UNIDAD}/tutor", data={"pregunta": "¿Qué es?"})
    assert "no está configurado" in response.text


def test_tutor_answers_and_keeps_history(client: TestClient, db: Path, monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "k")
    monkeypatch.setenv("OPENROUTER_TUTOR_MODEL", "t")
    tutor = MockTutor()
    app.dependency_overrides[get_tutor] = lambda: tutor
    response = client.post(f"/unidad/{UNIDAD}/tutor", data={"pregunta": "¿Por qué se divide por P(B)?"})
    assert "Respuesta simulada 1." in response.text
    assert "Probabilidad condicional" in tutor.prompts[0]
    assert progreso.consultas(db, UNIDAD)[0]["pregunta"] == "¿Por qué se divide por P(B)?"


def test_review_flow(client: TestClient, db: Path) -> None:
    from datetime import date, timedelta

    progreso.registrar_test(db, UNIDAD, 5, 5, hoy=date.today() - timedelta(days=3))
    for i in range(3):
        progreso.registrar_practica(db, UNIDAD, f"x:{i}", True, False, hoy=date.today() - timedelta(days=3))
    assert "Repasar ahora" in client.get("/").text
    html = client.get("/repaso").text
    assert "Quedan <strong>1</strong>" in html
    response = client.post(
        "/repaso",
        data={"unidad_id": UNIDAD, "ejercicio_id": _ejercicio_id(html), "semilla": _semilla(html), "accion": "no_se"},
    )
    assert "para eso es el repaso" in response.text
    assert progreso.estado(db, UNIDAD).intervalo_dias == 1


def test_placement_walks_the_map(client: TestClient, db: Path) -> None:
    html = client.get("/ubicacion").text
    unidad_id = re.search(r'name="unidad_id" value="([^"]+)"', html).group(1)
    # La ubicación empieza por una unidad sin prerrequisitos (hoy, numeros_naturales).
    assert cargar_mapa().unidades[unidad_id].requiere == ()
    response = client.post("/ubicacion", data={"unidad_id": unidad_id, "semilla": _semilla(html), "accion": "no_se"})
    assert "queda para estudiar" in response.text
    assert progreso.resultados_ubicacion(db) == {unidad_id: "no_sabe"}

    mapa = cargar_mapa()
    unidad = cargar_unidad(mapa.unidades[unidad_id])
    otra = re.search(r'name="unidad_id" value="([^"]+)"', response.text)
    assert otra is None or otra.group(1) != unidad_id
    assert unidad is not None


def test_placement_two_right_answers_mark_unit_as_known(client: TestClient, db: Path) -> None:
    mapa = cargar_mapa()
    html = client.get("/ubicacion").text
    for paso in range(2):
        unidad_id = re.search(r'name="unidad_id" value="([^"]+)"', html).group(1)
        unidad = cargar_unidad(mapa.unidades[unidad_id])
        assert unidad is not None
        ejercicio = unidad["ejercicios"][min(paso, len(unidad["ejercicios"]) - 1)]
        instancia = instanciar(unidad_id, ejercicio, _semilla(html))
        data = {"unidad_id": unidad_id, "semilla": _semilla(html), "paso": paso, "accion": "responder"}
        data |= {f"r_{c.nombre}": c.esperado_texto for c in instancia.campos}
        html = client.post("/ubicacion", data=data).text
        if len(unidad["ejercicios"]) == 1:
            break
    assert "queda como sabida" in html
    assert progreso.estado(db, unidad_id).origen == "ubicacion"


def test_settings_reset_requires_confirmation(client: TestClient, db: Path) -> None:
    progreso.marcar_dominada(db, "fracciones", "manual")
    client.post("/ajustes", data={"accion": "reiniciar_todo"})
    assert progreso.estado(db, "fracciones").dominada
    client.post("/ajustes", data={"accion": "reiniciar_todo", "confirmar": "si"})
    assert not progreso.estado(db, "fracciones").dominada


def test_old_routes_redirect(client: TestClient) -> None:
    viejo = client.get("/sesion/probabilidad-condicional", follow_redirects=False)
    assert viejo.headers["location"] == "/unidad/probabilidad_condicional"
    assert client.get("/sesion/algebra-diagnostico", follow_redirects=False).headers["location"] == "/ubicacion"


# ------------------------------------------- todo el temario, a través del formulario


def _todos_los_ejercicios(clave: str) -> list[tuple[str, dict[str, Any]]]:
    mapa = cargar_mapa()
    pares = []
    for map_unit in mapa.unidades.values():
        unidad = cargar_unidad(map_unit) if map_unit.archivo else None
        for ejercicio in (unidad or {}).get(clave) or []:
            pares.append((unidad["id"], ejercicio))
    return pares


@pytest.mark.parametrize(
    ("unidad_id", "ejercicio"),
    _todos_los_ejercicios("ejercicios"),
    ids=lambda v: v if isinstance(v, str) else v["id"],
)
def test_every_practice_exercise_accepts_its_answer_through_the_form(client: TestClient, unidad_id: str, ejercicio: dict[str, Any]) -> None:
    """La respuesta correcta, escrita como la mostraría la solución, se acepta en la página real."""
    for semilla in (11, 2024):
        instancia = instanciar(unidad_id, ejercicio, semilla)
        campos = list(instancia.campos)
        if ejercicio.get("sin_orden"):
            # En cualquier orden: se prueba al revés.
            valores = [c.esperado_texto for c in reversed(campos)]
        else:
            valores = [c.esperado_texto for c in campos]
        data = {"ejercicio_id": ejercicio["id"], "semilla": semilla, "pistas_vistas": 0, "vio_solucion": 0, "intentos": 0, "accion": "responder"}
        data.update({f"r_{c.nombre}": v for c, v in zip(campos, valores)})
        html = client.post(f"/unidad/{unidad_id}/practica", data=data).text
        assert "¡Correcto!" in html, f"{ejercicio['id']} semilla {semilla}: {data}"
        assert "[[" not in html


@pytest.mark.parametrize(
    ("unidad_id", "ejercicio"),
    _todos_los_ejercicios("ejercicios_papel"),
    ids=lambda v: v if isinstance(v, str) else v["id"],
)
def test_every_paper_exercise_accepts_its_answer(client: TestClient, unidad_id: str, ejercicio: dict[str, Any]) -> None:
    instancia = instanciar(unidad_id, ejercicio, 7)
    html = client.post(
        f"/unidad/{unidad_id}/papel/{ejercicio['id']}",
        data={"semilla": 7, "respuesta": instancia.campos[0].esperado_texto},
    ).text
    assert "¡Correcto!" in html
