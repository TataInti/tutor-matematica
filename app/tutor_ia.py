"""Todo lo que pasa por el modelo de lenguaje.

La aplicación funciona sin IA: si faltan las variables de OpenRouter, estas
funciones no se llaman y las páginas lo explican. Con IA se suman tres cosas:
responder preguntas libres sobre la unidad, dar pistas desde otra perspectiva
cuando un ejercicio sale mal y leer la foto de un ejercicio hecho en papel.
"""

from __future__ import annotations

import os
from typing import Any, Iterator, Mapping, Protocol

from app.ejercicios import Instancia
from app.grader import GradeOutcome, VisionReadError, grade_vision_response
from app.openrouter import OpenRouterClient, OpenRouterError
from app.session_flow import TutorResponseError, _assistant_text

MAX_PREGUNTA = 1500

PERSONALIDAD = (
    "Sos un profesor de matemática muy paciente que acompaña a una persona adulta a "
    "la que la matemática le cuesta. Respondé en español rioplatense, con voseo. "
    "Explicá de a un paso por vez, con palabras simples, y justificá cada paso. "
    "Usá ejemplos concretos con números chicos antes de generalizar. Nunca hagas "
    "sentir mal a la persona por no saber algo. Escribí las fórmulas en LaTeX entre "
    "signos $ (por ejemplo $\\frac{a}{b}$). Si usás un ejemplo de empresa, que sea "
    "genérico y sin nombres reales. Si no sabés algo, decilo."
)

LECTURA_FOTO = (
    "Vas a ver la foto de una hoja donde una persona resolvió a mano este ejercicio:\n"
    "{enunciado}\n\n"
    "Leé el resultado final que escribió. Respondé SOLO con un objeto JSON con estas claves:\n"
    '- "legible": true o false.\n'
    '- "transcripcion": lo que está escrito, en texto plano, paso por paso.\n'
    '- "resultado": el resultado final tal como lo escribió (texto), o null.\n'
    '- "confianza": "alta" si leíste el resultado sin dudas, "baja" si dudás, "ilegible" si no se lee.\n'
    '- "motivo_si_ilegible": por qué no se pudo leer, o null.\n'
    '- "comentario": una o dos frases sobre el procedimiento. Si ves un error, decí en qué paso '
    "está, sin dar el resultado correcto. Si está bien, reconocelo.\n"
    "No corrijas el resultado: transcribí lo que está escrito, aunque esté mal."
)


class TextTutor(Protocol):
    def complete_text(self, prompt: str, system_prompt: str | None = None) -> dict[str, Any]: ...


class VisionTutor(TextTutor, Protocol):
    def complete_vision(
        self,
        prompt: str,
        image_bytes: bytes,
        media_type: str,
        system_prompt: str | None = None,
        filename: str | None = None,
    ) -> dict[str, Any]: ...


def ia_configurada() -> bool:
    return bool(os.getenv("OPENROUTER_API_KEY", "").strip()) and bool(
        os.getenv("OPENROUTER_TUTOR_MODEL", "").strip()
    )


def vision_configurada() -> bool:
    return ia_configurada() and bool(os.getenv("OPENROUTER_VISION_MODEL", "").strip())


def get_tutor() -> Iterator[VisionTutor | None]:
    """Dependencia de FastAPI: un cliente por pedido, o None sin configuración."""
    if not ia_configurada():
        yield None
        return
    client = OpenRouterClient()
    try:
        yield client
    finally:
        client.close()


def contexto_unidad(unidad: Mapping[str, Any]) -> str:
    """Resumen de la unidad para que el modelo sepa de qué se está hablando."""
    lines = [f"Unidad: {unidad['titulo']}.", f"Idea central: {unidad['intuicion'].strip()}"]
    for block in unidad.get("bloques") or []:
        if block.get("tipo") == "formula":
            lines.append(f"Fórmula de la unidad: {block['latex']}")
    lines.append("Objetivos: " + "; ".join(unidad.get("objetivos") or []))
    return "\n".join(lines)


def responder_pregunta(tutor: TextTutor, unidad: Mapping[str, Any], pregunta: str) -> str:
    pregunta = pregunta.strip()[:MAX_PREGUNTA]
    prompt = (
        f"{contexto_unidad(unidad)}\n\n"
        f"La persona pregunta:\n{pregunta}\n\n"
        "Respondé de forma breve (como máximo unos 200 palabras), en pasos numerados si "
        "hay un procedimiento. Terminá con una pregunta corta para que la persona "
        "compruebe si entendió."
    )
    return _assistant_text(tutor.complete_text(prompt, system_prompt=PERSONALIDAD))


def leer_foto(
    tutor: VisionTutor,
    instancia: Instancia,
    image_bytes: bytes,
    media_type: str,
    filename: str | None = None,
) -> GradeOutcome:
    campo = instancia.campos[0]
    response = tutor.complete_vision(
        LECTURA_FOTO.format(enunciado=instancia.enunciado),
        image_bytes,
        media_type,
        system_prompt="Leés hojas de ejercicios de matemática escritas a mano.",
        filename=filename,
    )
    try:
        content = response["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise VisionReadError("El modelo no devolvió una lectura.") from exc
    return grade_vision_response(campo.esperado, content, campo.formato)


__all__ = [
    "OpenRouterError",
    "TutorResponseError",
    "VisionReadError",
    "contexto_unidad",
    "get_tutor",
    "ia_configurada",
    "leer_foto",
    "responder_pregunta",
    "vision_configurada",
]
