from __future__ import annotations

from typing import Any

from app.curriculum import find_unit_path, load_unit
from app.session_flow import FailureFeedback, feedback_after_failure


class MockTutor:
    def __init__(self) -> None:
        self.calls: list[dict[str, str | None]] = []

    def complete_text(
        self, prompt: str, system_prompt: str | None = None
    ) -> dict[str, Any]:
        self.calls.append({"prompt": prompt, "system_prompt": system_prompt})
        return {
            "choices": [
                {"message": {"content": f"Pista simulada número {len(self.calls)}."}}
            ]
        }


def _paper_exercise() -> dict[str, Any]:
    unit = load_unit(find_unit_path("probabilidad_condicional.yml"))
    return unit["ejercicios_papel"][0]


def test_second_failure_uses_perspective_not_used_in_first_feedback() -> None:
    tutor = MockTutor()
    exercise = _paper_exercise()

    first = feedback_after_failure(tutor, exercise)
    second = feedback_after_failure(tutor, exercise, first.perspectivas_usadas)

    assert first.perspectiva == "vida"
    assert second.perspectiva == "empresa"
    assert second.otra_perspectiva is True
    assert "proyecto de empresa genérico" in (tutor.calls[1]["prompt"] or "")
    assert len(tutor.calls) == 2


def test_third_failure_shows_yaml_step_without_calling_tutor() -> None:
    tutor = MockTutor()
    exercise = _paper_exercise()
    used = ("vida", "empresa")

    feedback = feedback_after_failure(tutor, exercise, used)

    assert feedback.modelo_llamado is False
    assert feedback.mostrar_paso_clave is True
    assert feedback.paso_clave == exercise["paso_clave"]
    assert tutor.calls == []



def test_hint_prompt_includes_student_answer_and_unit_context() -> None:
    tutor = MockTutor()
    exercise = _paper_exercise()

    feedback_after_failure(
        tutor, exercise, respuesta_alumno="0,15", contexto="Unidad: Probabilidad condicional."
    )

    prompt = tutor.calls[0]["prompt"] or ""
    assert "Su respuesta fue: 0,15" in prompt
    assert "Unidad: Probabilidad condicional." in prompt
    assert "se equivocó" in prompt and "volvió a" not in prompt
