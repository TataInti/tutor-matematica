"""Ejercicios con números variables: sorteo, pistas, solución y corrección.

Cada ejercicio del YAML es una plantilla. Con una semilla se sortean los
parámetros y se arma una instancia concreta; la misma semilla siempre da el
mismo ejercicio, así la página puede reconstruirlo al recibir la respuesta.
"""

from __future__ import annotations

import itertools
import random
from dataclasses import dataclass, field
from typing import Any, Mapping

from app.expresiones import Value, evaluate, generate_values, render_template
from app.respuestas import Veredicto, mostrar_esperado, verificar

_SYSTEM_RANDOM = random.SystemRandom()


@dataclass(frozen=True)
class CampoRespuesta:
    nombre: str
    etiqueta: str
    esperado: Value
    formato: str = "numero"
    opciones: tuple[str, ...] = ()

    @property
    def esperado_texto(self) -> str:
        return mostrar_esperado(self.esperado, self.formato)


@dataclass(frozen=True)
class PasoSolucion:
    texto: str | None
    formula: str | None


@dataclass(frozen=True)
class Instancia:
    unidad_id: str
    ejercicio_id: str
    semilla: int
    enunciado: str
    campos: tuple[CampoRespuesta, ...]
    pistas: tuple[str, ...]
    solucion: tuple[PasoSolucion, ...]
    paso_clave: str
    sin_orden: bool = False

    @property
    def clave(self) -> str:
        return f"{self.ejercicio_id}:{self.semilla}"


@dataclass(frozen=True)
class Correccion:
    correcto: bool
    veredictos: dict[str, Veredicto] = field(default_factory=dict)

    @property
    def observaciones(self) -> list[str]:
        return [v.observacion for v in self.veredictos.values() if v.observacion]


def nueva_semilla() -> int:
    return _SYSTEM_RANDOM.randrange(1, 2**31)


def instanciar(unidad_id: str, ejercicio: Mapping[str, Any], semilla: int) -> Instancia:
    values = generate_values(
        ejercicio.get("parametros"),
        ejercicio.get("derivados"),
        ejercicio.get("condicion"),
        random.Random(semilla),
    )
    render = lambda text: render_template(text, values) if text else None

    campos = []
    for index, answer in enumerate(ejercicio["respuestas"]):
        campos.append(
            CampoRespuesta(
                nombre=answer.get("nombre", f"r{index}"),
                etiqueta=render(answer.get("etiqueta")) or "Respuesta",
                esperado=evaluate(answer["expr"], values),
                formato=answer.get("formato", "numero"),
                opciones=tuple(answer.get("opciones") or ()),
            )
        )
    return Instancia(
        unidad_id=unidad_id,
        ejercicio_id=ejercicio["id"],
        semilla=semilla,
        enunciado=render(ejercicio["enunciado"]) or "",
        campos=tuple(campos),
        pistas=tuple(render(hint) or "" for hint in ejercicio.get("pistas") or ()),
        solucion=tuple(
            PasoSolucion(texto=render(step.get("texto")), formula=render(step.get("formula")))
            for step in ejercicio.get("solucion") or ()
        ),
        paso_clave=render(ejercicio["paso_clave"]) or "",
        sin_orden=bool(ejercicio.get("sin_orden")),
    )


def corregir(instancia: Instancia, respuestas: Mapping[str, str]) -> Correccion:
    """Corrige todos los campos; con sin_orden acepta las respuestas en cualquier orden."""
    nombres = [campo.nombre for campo in instancia.campos]
    textos = [str(respuestas.get(nombre, "") or "") for nombre in nombres]

    def evaluar(orden: tuple[int, ...]) -> dict[str, Veredicto]:
        return {
            instancia.campos[i].nombre: verificar(
                textos[i], instancia.campos[j].esperado, instancia.campos[j].formato
            )
            for i, j in enumerate(orden)
        }

    identidad = tuple(range(len(nombres)))
    veredictos = evaluar(identidad)
    if instancia.sin_orden and not all(v.correcto for v in veredictos.values()):
        for orden in itertools.permutations(identidad):
            candidato = evaluar(orden)
            if all(v.correcto for v in candidato.values()):
                veredictos = candidato
                break
    return Correccion(all(v.correcto for v in veredictos.values()), veredictos)


def buscar_ejercicio(unidad: Mapping[str, Any], ejercicio_id: str) -> tuple[Mapping[str, Any], bool] | None:
    """Devuelve el ejercicio y si es de papel."""
    for exercise in unidad.get("ejercicios") or []:
        if exercise["id"] == ejercicio_id:
            return exercise, False
    for exercise in unidad.get("ejercicios_papel") or []:
        if exercise["id"] == ejercicio_id:
            return exercise, True
    return None
