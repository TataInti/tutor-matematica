from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal, Mapping, Protocol, Sequence, cast


Perspective = Literal["vida", "empresa"]
PERSPECTIVE_ORDER: tuple[Perspective, ...] = ("vida", "empresa")
PERSPECTIVE_NAMES: dict[Perspective, str] = {
    "vida": "vida diaria",
    "empresa": "un proyecto de empresa genérico",
}


class TextTutor(Protocol):
    def complete_text(
        self, prompt: str, system_prompt: str | None = None
    ) -> dict[str, Any]: ...


class TutorResponseError(ValueError):
    """La respuesta del tutor no trae texto utilizable."""


@dataclass(frozen=True)
class FailureFeedback:
    texto: str | None
    perspectiva: Perspective | None
    perspectiva_nombre: str | None
    perspectivas_usadas: tuple[Perspective, ...]
    mostrar_paso_clave: bool
    paso_clave: str | None
    modelo_llamado: bool
    otra_perspectiva: bool


def _assistant_text(response: Mapping[str, Any]) -> str:
    try:
        content = response["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise TutorResponseError("El tutor no devolvió un mensaje de texto.") from exc
    if not isinstance(content, str) or not content.strip():
        raise TutorResponseError("El tutor no devolvió un mensaje de texto.")
    return content.strip()


def feedback_after_failure(
    tutor: TextTutor,
    exercise: Mapping[str, Any],
    used_perspectives: Sequence[str] = (),
    respuesta_alumno: str | None = None,
    contexto: str | None = None,
) -> FailureFeedback:
    """Pide una perspectiva todavía no usada; agotadas ambas, muestra el paso clave.

    ``respuesta_alumno`` permite que la pista apunte al error concreto y
    ``contexto`` resume la unidad para que el modelo no se vaya de tema.
    """
    statement = exercise.get("enunciado")
    key_step = exercise.get("paso_clave")
    if not isinstance(statement, str) or not statement.strip():
        raise ValueError("El ejercicio necesita un enunciado.")
    if not isinstance(key_step, str) or not key_step.strip():
        raise ValueError("El ejercicio necesita paso_clave.")

    unknown = set(used_perspectives).difference(PERSPECTIVE_ORDER)
    if unknown:
        raise ValueError("Las perspectivas usadas tienen que ser vida o empresa.")
    used: tuple[Perspective, ...] = tuple(
        cast(Perspective, perspective)
        for perspective in PERSPECTIVE_ORDER
        if perspective in used_perspectives
    )
    perspective = cast(
        Perspective | None,
        next(
            (candidate for candidate in PERSPECTIVE_ORDER if candidate not in used),
            None,
        ),
    )

    if perspective is None:
        return FailureFeedback(
            texto=None,
            perspectiva=None,
            perspectiva_nombre=None,
            perspectivas_usadas=used,
            mostrar_paso_clave=True,
            paso_clave=key_step,
            modelo_llamado=False,
            otra_perspectiva=False,
        )

    situation = "volvió a equivocarse en" if used else "se equivocó en"
    lines = []
    if contexto:
        lines.append(contexto)
    lines.append(f"La persona {situation} este ejercicio: {statement}")
    if respuesta_alumno:
        lines.append(f"Su respuesta fue: {respuesta_alumno}")
        lines.append(
            "Primero, en una frase, adiviná con cuidado qué razonamiento la llevó a esa "
            "respuesta (sin afirmarlo como seguro)."
        )
    lines.append(f"El paso clave para resolverlo es: {key_step}")
    lines.append(
        f"Explicá ese paso desde la perspectiva de {PERSPECTIVE_NAMES[perspective]}, con una "
        "situación concreta y números chicos. "
        + ("Usá una explicación distinta a la anterior. " if used else "")
        + "No des el resultado final del ejercicio. Como máximo 120 palabras. "
        "Si usás un ejemplo de empresa, que sea genérico y sin nombres de clientes reales."
    )
    prompt = "\n".join(lines)
    system_prompt = (
        "Sos un profesor de matemática paciente. Respondé en español rioplatense, con "
        "voseo, con claridad y sin inventar datos del ejercicio. Escribí las fórmulas en "
        "LaTeX entre signos $."
    )
    response = tutor.complete_text(prompt, system_prompt=system_prompt)
    if not isinstance(response, Mapping):
        raise TutorResponseError("El tutor no devolvió un objeto de respuesta válido.")

    return FailureFeedback(
        texto=_assistant_text(response),
        perspectiva=perspective,
        perspectiva_nombre=PERSPECTIVE_NAMES[perspective],
        perspectivas_usadas=(*used, perspective),
        mostrar_paso_clave=False,
        paso_clave=None,
        modelo_llamado=True,
        otra_perspectiva=bool(used),
    )
