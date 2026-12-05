from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, Mapping

from app.expresiones import Value
from app.respuestas import mostrar_esperado, verificar

ALLOWED_CONFIDENCE = {"alta", "baja", "ilegible"}
REQUIRED_READING_FIELDS = {
    "legible",
    "transcripcion",
    "resultado",
    "confianza",
    "motivo_si_ilegible",
}


class VisionReadError(ValueError):
    """La salida de visión es inválida o no se puede interpretar como lectura."""


@dataclass(frozen=True)
class VisionReading:
    legible: bool
    transcripcion: str
    resultado: str | None
    confianza: str
    motivo_si_ilegible: str | None
    comentario: str | None = None


@dataclass(frozen=True)
class GradeOutcome:
    calificado: bool
    correcto: bool | None
    esperado: str
    leido: str | None
    motivo: str | None = None
    observacion: str | None = None
    comentario: str | None = None


def _strip_code_fence(text: str) -> str:
    """Muchos modelos envuelven el JSON en ```json ... ```; lo sacamos."""
    match = re.search(r"```(?:json)?\s*(.*?)```", text, flags=re.DOTALL)
    if match:
        return match.group(1).strip()
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start and not text.strip().startswith("{"):
        return text[start : end + 1]
    return text


def parse_vision_response(payload: str | bytes | Mapping[str, Any]) -> VisionReading:
    if isinstance(payload, bytes):
        try:
            payload = payload.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise VisionReadError("La lectura de visión no está codificada en UTF-8.") from exc

    if isinstance(payload, str):
        payload = _strip_code_fence(payload)
        try:
            payload = json.loads(payload)
        except json.JSONDecodeError as exc:
            raise VisionReadError("La respuesta de visión no contiene JSON válido.") from exc

    if not isinstance(payload, Mapping):
        raise VisionReadError("La respuesta de visión tiene que ser un objeto JSON.")
    missing = REQUIRED_READING_FIELDS.difference(payload)
    if missing:
        missing_fields = ", ".join(sorted(missing))
        raise VisionReadError(f"Faltan campos en la lectura de visión: {missing_fields}.")

    legible = payload["legible"]
    transcription = payload["transcripcion"]
    confidence = payload["confianza"]
    result = payload["resultado"]
    reason = payload["motivo_si_ilegible"]
    if not isinstance(legible, bool):
        raise VisionReadError("El campo legible tiene que ser booleano.")
    if not isinstance(transcription, str):
        raise VisionReadError("El campo transcripcion tiene que ser texto.")
    if not isinstance(confidence, str) or confidence not in ALLOWED_CONFIDENCE:
        raise VisionReadError("La confianza tiene que ser alta, baja o ilegible.")
    if result is not None and not isinstance(result, (str, int, float)):
        raise VisionReadError("El campo resultado tiene que ser texto o un número.")
    if reason is not None and not isinstance(reason, str):
        raise VisionReadError("El campo motivo_si_ilegible tiene que ser texto o null.")

    result_text = None if result is None else str(result).strip()
    if legible and confidence == "alta" and not result_text:
        raise VisionReadError("La lectura de confianza alta no incluye un resultado.")

    comment = payload.get("comentario")
    return VisionReading(
        legible=legible,
        transcripcion=transcription,
        resultado=result_text,
        confianza=confidence,
        motivo_si_ilegible=reason,
        comentario=comment.strip() if isinstance(comment, str) and comment.strip() else None,
    )


def results_match(actual: str | int | float, expected: Value | str) -> bool:
    """Compara un resultado leído con el esperado usando las reglas de respuestas.py."""
    return verificar(str(actual), expected).correcto


def grade_reading(
    expected: Value | str, reading: VisionReading, formato: str = "numero"
) -> GradeOutcome:
    expected_text = expected if isinstance(expected, str) else mostrar_esperado(expected, formato)
    if not reading.legible or reading.confianza != "alta":
        return GradeOutcome(
            calificado=False,
            correcto=None,
            esperado=expected_text,
            leido=reading.resultado,
            motivo=reading.motivo_si_ilegible or "La lectura no tiene confianza alta.",
            comentario=reading.comentario,
        )

    if reading.resultado is None:
        raise VisionReadError("La lectura de confianza alta no incluye un resultado.")
    verdict = verificar(reading.resultado, expected, formato)
    return GradeOutcome(
        calificado=True,
        correcto=verdict.correcto,
        esperado=expected_text,
        leido=reading.resultado,
        observacion=verdict.observacion,
        comentario=reading.comentario,
    )


def grade_vision_response(
    expected: Value | str,
    payload: str | bytes | Mapping[str, Any],
    formato: str = "numero",
) -> GradeOutcome:
    return grade_reading(expected, parse_vision_response(payload), formato)
