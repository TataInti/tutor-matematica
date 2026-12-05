"""Páginas del tutor.

Cada unidad se recorre en fases: **aprender** (teoría con fórmulas explicadas,
gráficos animados y ejemplos paso a paso), **comprobar** (test corto),
**practicar** (ejercicios con números que cambian, pistas y solución
guiada), **en papel** (foto de la hoja) y **preguntar** (tutor con IA).
"""

from __future__ import annotations

import hashlib
import random
from pathlib import Path
from typing import Any, Mapping

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import HTMLResponse, RedirectResponse, Response

from app import progreso
from app.db import get_database_path
from app.ejercicios import Instancia, corregir, instanciar, nueva_semilla
from app.mapa import CurriculumMap, MapUnit, cargar_mapa, cargar_unidad
from app.openrouter import OpenRouterError
from app.session_flow import TutorResponseError, feedback_after_failure
from app.tutor_ia import (
    VisionReadError,
    contexto_unidad,
    get_tutor,
    ia_configurada,
    leer_foto,
    responder_pregunta,
    vision_configurada,
)
from app.uploads import ImageUploadError, read_image_upload
from app.web import templates

router = APIRouter()

ESTADO_TEXTO = {
    "bloqueada": "Falta un tema previo",
    "disponible": "Lista para empezar",
    "en_curso": "En curso",
    "dominada": "Dominada",
    "repasar": "Toca repasar",
}
FASES = (
    ("aprender", "Aprender", ""),
    ("comprobar", "Comprobar", "/test"),
    ("practicar", "Practicar", "/practica"),
    ("papel", "En papel", "/papel"),
    ("preguntar", "Preguntar", "/tutor"),
)


# ------------------------------------------------------------------ ayudas


def _render(
    request: Request, name: str, db_path: Path, status_code: int = 200, **context: Any
) -> HTMLResponse:
    try:
        repasos = len(progreso.pendientes_de_repaso(cargar_mapa(), db_path))
    except Exception:  # la barra de navegación no debe tirar abajo la página
        repasos = 0
    return templates.TemplateResponse(
        request=request,
        name=name,
        status_code=status_code,
        context={
            "request": request,
            "repasos_pendientes": repasos,
            "ia": ia_configurada(),
            "vision": vision_configurada(),
            **context,
        },
    )


def _no_encontrada(request: Request, db_path: Path) -> HTMLResponse:
    return _render(
        request,
        "error.html",
        db_path,
        status_code=404,
        titulo="No encontré esa unidad",
        mensaje="Puede que el enlace sea viejo. Volvé al inicio para ver el mapa del temario.",
    )


def _unidad(unidad_id: str) -> tuple[CurriculumMap, MapUnit, dict[str, Any] | None] | None:
    mapa = cargar_mapa()
    map_unit = mapa.unidades.get(unidad_id)
    if map_unit is None:
        return None
    return mapa, map_unit, cargar_unidad(map_unit)


def _contexto_unidad(
    mapa: CurriculumMap, map_unit: MapUnit, db_path: Path, fase: str
) -> dict[str, Any]:
    estados = progreso.estados(db_path)
    estado = estados.get(map_unit.id, progreso.EstadoUnidad(map_unit.id))
    requisitos = [
        {
            "unidad": mapa.unidades[req],
            "dominada": estados.get(req, progreso.EstadoUnidad(req)).dominada,
        }
        for req in map_unit.requiere
    ]
    siguientes = [
        unit for unit in mapa.unidades.values() if map_unit.id in unit.requiere
    ]
    return {
        "mapa": mapa,
        "unidad_mapa": map_unit,
        "estado": estado,
        "estado_mapa": progreso.estado_en_mapa(map_unit, estados),
        "requisitos": requisitos,
        "requisitos_pendientes": [r["unidad"] for r in requisitos if not r["dominada"]],
        "siguientes": siguientes,
        "fase": fase,
        "fases": FASES,
        "practica_meta": progreso.PRACTICA_PARA_DOMINAR,
        "aprobacion": progreso.APROBACION_TEST,
        "nivel_nombre": mapa.niveles.get(map_unit.nivel, ""),
        "rama_nombre": mapa.ramas.get(map_unit.rama, ""),
    }


def _respuestas_del_form(form: Mapping[str, Any], instancia: Instancia) -> dict[str, str]:
    return {
        campo.nombre: str(form.get(f"r_{campo.nombre}", "") or "")
        for campo in instancia.campos
    }


def _int(value: Any, default: int = 0) -> int:
    try:
        return int(str(value))
    except (TypeError, ValueError):
        return default


def _elegir_ejercicio(unidad: dict[str, Any], anterior: str | None = None) -> dict[str, Any]:
    ejercicios = unidad["ejercicios"]
    opciones = [e for e in ejercicios if e["id"] != anterior] or ejercicios
    return random.choice(opciones)


def _ejercicio_por_id(unidad: dict[str, Any], ejercicio_id: str, papel: bool = False) -> dict[str, Any] | None:
    campo = "ejercicios_papel" if papel else "ejercicios"
    return next((e for e in unidad.get(campo) or [] if e["id"] == ejercicio_id), None)


def _semilla_papel(unidad_id: str, ejercicio_id: str) -> int:
    """Semilla estable: el ejercicio en papel no cambia mientras lo resolvés."""
    digest = hashlib.sha256(f"{unidad_id}:{ejercicio_id}:papel".encode()).hexdigest()
    return int(digest[:8], 16) or 1


def _texto_error_ia(exc: Exception) -> str:
    if isinstance(exc, VisionReadError):
        return f"No pude interpretar la lectura de la foto: {exc}"
    if isinstance(exc, ImageUploadError):
        return str(exc)
    return f"No pude hablar con el tutor IA: {exc}"


# ------------------------------------------------------------------- inicio


@router.get("/", response_class=HTMLResponse)
def inicio(request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    mapa = cargar_mapa()
    estados = progreso.estados(db_path)
    niveles = []
    for nivel, nombre in mapa.niveles.items():
        ramas: dict[str, list[dict[str, Any]]] = {}
        unidades_nivel = [mapa.unidades[uid] for uid in mapa.orden_topologico() if mapa.unidades[uid].nivel == nivel]
        for unit in unidades_nivel:
            ramas.setdefault(unit.rama, []).append(
                {
                    "unidad": unit,
                    "estado": progreso.estado_en_mapa(unit, estados),
                    "detalle": estados.get(unit.id),
                }
            )
        total = len(unidades_nivel)
        hechas = sum(1 for unit in unidades_nivel if estados.get(unit.id, progreso.EstadoUnidad(unit.id)).dominada)
        niveles.append(
            {
                "numero": nivel,
                "nombre": nombre,
                "ramas": [(mapa.ramas[r], items) for r, items in ramas.items()],
                "total": total,
                "hechas": hechas,
                "con_contenido": sum(1 for unit in unidades_nivel if unit.archivo),
            }
        )
    primera_vez = not estados and not progreso.resultados_ubicacion(db_path)
    return _render(
        request,
        "inicio.html",
        db_path,
        niveles=niveles,
        recomendada=progreso.siguiente_recomendada(mapa, db_path),
        repaso=progreso.pendientes_de_repaso(mapa, db_path),
        primera_vez=primera_vez,
        actividad=progreso.resumen_actividad(db_path),
        estado_texto=ESTADO_TEXTO,
        total_unidades=len(mapa.unidades),
        total_dominadas=sum(1 for s in estados.values() if s.dominada and s.unidad_id in mapa.unidades),
    )


# ----------------------------------------------------------------- aprender


@router.get("/unidad/{unidad_id}", response_class=HTMLResponse)
def aprender(unidad_id: str, request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    found = _unidad(unidad_id)
    if found is None:
        return _no_encontrada(request, db_path)
    mapa, map_unit, unidad = found
    if unidad is None:
        return _render(
            request, "sin_contenido.html", db_path, **_contexto_unidad(mapa, map_unit, db_path, "aprender")
        )
    progreso.marcar_teoria_vista(db_path, unidad_id)
    return _render(
        request,
        "aprender.html",
        db_path,
        unidad=unidad,
        **_contexto_unidad(mapa, map_unit, db_path, "aprender"),
    )


@router.post("/unidad/{unidad_id}/marcar", response_class=HTMLResponse)
async def marcar(unidad_id: str, request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    found = _unidad(unidad_id)
    if found is None:
        return _no_encontrada(request, db_path)
    form = await request.form()
    if form.get("accion") == "desmarcar":
        progreso.desmarcar_dominada(db_path, unidad_id)
    else:
        progreso.marcar_dominada(db_path, unidad_id, "manual")
    return RedirectResponse(f"/unidad/{unidad_id}", status_code=303)


# ---------------------------------------------------------------- comprobar


def _preguntas_mezcladas(unidad: dict[str, Any]) -> list[dict[str, Any]]:
    preguntas = []
    for pregunta in unidad["items_opcion_multiple"]:
        opciones = list(pregunta["opciones"])
        random.shuffle(opciones)
        preguntas.append({**pregunta, "opciones": opciones})
    return preguntas


@router.get("/unidad/{unidad_id}/test", response_class=HTMLResponse)
def test_get(unidad_id: str, request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    found = _unidad(unidad_id)
    if found is None or found[2] is None:
        return _no_encontrada(request, db_path)
    mapa, map_unit, unidad = found
    return _render(
        request,
        "test.html",
        db_path,
        unidad=unidad,
        preguntas=_preguntas_mezcladas(unidad),
        respuestas={},
        resultados=None,
        **_contexto_unidad(mapa, map_unit, db_path, "comprobar"),
    )


@router.post("/unidad/{unidad_id}/test", response_class=HTMLResponse)
async def test_post(unidad_id: str, request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    found = _unidad(unidad_id)
    if found is None or found[2] is None:
        return _no_encontrada(request, db_path)
    mapa, map_unit, unidad = found
    form = await request.form()
    orden = {key[len("orden_"):]: str(value).split(",") for key, value in form.items() if key.startswith("orden_")}

    preguntas = []
    resultados = {}
    correctas = 0
    for pregunta in unidad["items_opcion_multiple"]:
        por_id = {opcion["id"]: opcion for opcion in pregunta["opciones"]}
        ids = [i for i in orden.get(pregunta["id"], []) if i in por_id]
        if sorted(ids) != sorted(por_id):
            ids = list(por_id)
        preguntas.append({**pregunta, "opciones": [por_id[i] for i in ids]})

        elegida = form.get(pregunta["id"])
        elegida = str(elegida) if elegida is not None else None
        correcta = elegida == pregunta["respuesta_correcta"]
        correctas += int(correcta)
        resultados[pregunta["id"]] = {
            "respondida": elegida is not None,
            "correcta": correcta,
            "elegida": elegida,
            "por_que": por_id.get(elegida, {}).get("por_que") if elegida and not correcta else None,
        }

    total = len(unidad["items_opcion_multiple"])
    respondidas = sum(1 for r in resultados.values() if r["respondida"])
    recien_dominada = False
    estado_antes = progreso.estado(db_path, unidad_id)
    if respondidas == total:
        estado_despues = progreso.registrar_test(
            db_path, unidad_id, correctas, total,
            {pid: r["elegida"] for pid, r in resultados.items()},
        )
        recien_dominada = estado_despues.dominada and not estado_antes.dominada

    return _render(
        request,
        "test.html",
        db_path,
        unidad=unidad,
        preguntas=preguntas,
        respuestas={pid: r["elegida"] for pid, r in resultados.items()},
        resultados=resultados,
        correctas=correctas,
        total=total,
        completo=respondidas == total,
        aprobado=respondidas == total and correctas / total >= progreso.APROBACION_TEST,
        recien_dominada=recien_dominada,
        **_contexto_unidad(mapa, map_unit, db_path, "comprobar"),
    )


# ---------------------------------------------------------------- practicar


@router.get("/unidad/{unidad_id}/practica", response_class=HTMLResponse)
def practica_get(
    unidad_id: str,
    request: Request,
    anterior: str | None = None,
    db_path: Path = Depends(get_database_path),
) -> Response:
    found = _unidad(unidad_id)
    if found is None or found[2] is None:
        return _no_encontrada(request, db_path)
    mapa, map_unit, unidad = found
    ejercicio = _elegir_ejercicio(unidad, anterior)
    instancia = instanciar(unidad_id, ejercicio, nueva_semilla())
    return _render(
        request,
        "practica.html",
        db_path,
        unidad=unidad,
        instancia=instancia,
        respuestas={},
        pistas_vistas=0,
        vio_solucion=False,
        intentos=0,
        correccion=None,
        **_contexto_unidad(mapa, map_unit, db_path, "practicar"),
    )


@router.post("/unidad/{unidad_id}/practica", response_class=HTMLResponse)
async def practica_post(
    unidad_id: str,
    request: Request,
    db_path: Path = Depends(get_database_path),
    tutor: Any = Depends(get_tutor),
) -> Response:
    found = _unidad(unidad_id)
    if found is None or found[2] is None:
        return _no_encontrada(request, db_path)
    mapa, map_unit, unidad = found
    form = await request.form()
    accion = str(form.get("accion", "responder"))
    ejercicio = _ejercicio_por_id(unidad, str(form.get("ejercicio_id", "")))
    if accion == "otro" or ejercicio is None:
        anterior = ejercicio["id"] if ejercicio else ""
        return RedirectResponse(f"/unidad/{unidad_id}/practica?anterior={anterior}", status_code=303)

    instancia = instanciar(unidad_id, ejercicio, _int(form.get("semilla"), 1))
    respuestas = _respuestas_del_form(form, instancia)
    pistas_vistas = min(_int(form.get("pistas_vistas")), len(instancia.pistas))
    vio_solucion = form.get("vio_solucion") == "1"
    intentos = _int(form.get("intentos"))
    ultima_respuesta = str(form.get("ultima_respuesta", "") or "")
    correccion = None
    conto = recien_dominada = False
    ayuda_ia = None
    error_ia = None

    if accion == "responder":
        correccion = corregir(instancia, respuestas)
        intentos += 1
        ultima_respuesta = "; ".join(f"{c.etiqueta}: {respuestas[c.nombre]}" for c in instancia.campos)
        _, conto, recien_dominada = progreso.registrar_practica(
            db_path, unidad_id, instancia.clave, correccion.correcto, vio_solucion, ultima_respuesta,
        )
        if not correccion.correcto and pistas_vistas < len(instancia.pistas):
            pistas_vistas += 1  # tras un error mostramos la siguiente pista sin que haga falta pedirla
    elif accion == "pista":
        pistas_vistas = min(pistas_vistas + 1, len(instancia.pistas))
    elif accion == "solucion":
        vio_solucion = True
        pistas_vistas = len(instancia.pistas)
    elif accion == "ayuda_ia":
        if tutor is None:
            error_ia = "El tutor IA no está configurado."
        else:
            usadas = progreso.perspectivas_usadas(db_path, unidad_id, instancia.clave)
            try:
                ayuda_ia = feedback_after_failure(
                    tutor,
                    {"enunciado": instancia.enunciado, "paso_clave": instancia.paso_clave},
                    usadas,
                    respuesta_alumno=ultima_respuesta or None,
                    contexto=contexto_unidad(unidad),
                )
                progreso.guardar_perspectivas(db_path, unidad_id, instancia.clave, ayuda_ia.perspectivas_usadas)
            except (OpenRouterError, TutorResponseError) as exc:
                error_ia = _texto_error_ia(exc)

    ctx = _contexto_unidad(mapa, map_unit, db_path, "practicar")
    return _render(
        request,
        "practica.html",
        db_path,
        unidad=unidad,
        instancia=instancia,
        respuestas=respuestas,
        pistas_vistas=pistas_vistas,
        vio_solucion=vio_solucion,
        intentos=intentos,
        correccion=correccion,
        conto=conto,
        recien_dominada=recien_dominada,
        ultima_respuesta=ultima_respuesta,
        ayuda_ia=ayuda_ia,
        error_ia=error_ia,
        errores_recientes=progreso.errores_recientes_practica(db_path, unidad_id),
        **ctx,
    )


# ------------------------------------------------------------------- papel


def _instancias_papel(unidad_id: str, unidad: dict[str, Any], semillas: Mapping[str, int]) -> list[Instancia]:
    return [
        instanciar(unidad_id, ejercicio, semillas.get(ejercicio["id"]) or _semilla_papel(unidad_id, ejercicio["id"]))
        for ejercicio in unidad.get("ejercicios_papel") or []
    ]


@router.get("/unidad/{unidad_id}/papel", response_class=HTMLResponse)
def papel_get(
    unidad_id: str,
    request: Request,
    otro: str | None = None,
    db_path: Path = Depends(get_database_path),
) -> Response:
    found = _unidad(unidad_id)
    if found is None or found[2] is None:
        return _no_encontrada(request, db_path)
    mapa, map_unit, unidad = found
    semillas = {}
    for key, value in request.query_params.items():
        if key.startswith("s_"):
            semillas[key[2:]] = _int(value)
    if otro:
        semillas[otro] = nueva_semilla()
    return _render(
        request,
        "papel.html",
        db_path,
        unidad=unidad,
        instancias=_instancias_papel(unidad_id, unidad, semillas),
        resultado=None,
        **_contexto_unidad(mapa, map_unit, db_path, "papel"),
    )


@router.post("/unidad/{unidad_id}/papel/{ejercicio_id}", response_class=HTMLResponse)
async def papel_post(
    unidad_id: str,
    ejercicio_id: str,
    request: Request,
    semilla: int = Form(...),
    accion: str = Form("corregir"),
    respuesta: str = Form(""),
    foto: UploadFile | None = File(None),
    db_path: Path = Depends(get_database_path),
    tutor: Any = Depends(get_tutor),
) -> Response:
    found = _unidad(unidad_id)
    if found is None or found[2] is None:
        return _no_encontrada(request, db_path)
    mapa, map_unit, unidad = found
    ejercicio = _ejercicio_por_id(unidad, ejercicio_id, papel=True)
    if ejercicio is None:
        return _no_encontrada(request, db_path)
    instancia = instanciar(unidad_id, ejercicio, semilla)
    resultado: dict[str, Any] = {"ejercicio_id": ejercicio_id}

    if accion == "solucion":
        resultado["mostrar_solucion"] = True
    else:
        texto = respuesta.strip()
        lectura = None
        if foto is not None and foto.filename:
            if tutor is None or not vision_configurada():
                resultado["error"] = "La lectura de fotos necesita configurar OPENROUTER_VISION_MODEL. Mientras tanto, escribí tu resultado."
            else:
                try:
                    image = await read_image_upload(foto)
                    lectura = leer_foto(tutor, instancia, image.content, image.media_type, image.filename)
                except (ImageUploadError, VisionReadError, OpenRouterError) as exc:
                    resultado["error"] = _texto_error_ia(exc)
        if lectura is not None:
            resultado["lectura"] = lectura
            if lectura.calificado:
                resultado["correcto"] = bool(lectura.correcto)
                resultado["observacion"] = lectura.observacion
                texto = lectura.leido or ""
        elif texto and "error" not in resultado:
            correccion = corregir(instancia, {instancia.campos[0].nombre: texto})
            resultado["correcto"] = correccion.correcto
            resultado["observacion"] = (correccion.observaciones or [None])[0]
        elif "error" not in resultado:
            resultado["error"] = "Subí una foto de tu hoja o escribí el resultado final."

        if "correcto" in resultado:
            progreso.registrar_papel(db_path, unidad_id, instancia.clave, resultado["correcto"], texto)
            if not resultado["correcto"]:
                usadas = progreso.perspectivas_usadas(db_path, unidad_id, instancia.clave)
                if tutor is not None:
                    try:
                        ayuda = feedback_after_failure(
                            tutor,
                            {"enunciado": instancia.enunciado, "paso_clave": instancia.paso_clave},
                            usadas,
                            respuesta_alumno=texto or None,
                            contexto=contexto_unidad(unidad),
                        )
                        progreso.guardar_perspectivas(db_path, unidad_id, instancia.clave, ayuda.perspectivas_usadas)
                        resultado["ayuda"] = ayuda
                    except (OpenRouterError, TutorResponseError) as exc:
                        resultado["error_ia"] = _texto_error_ia(exc)
                else:
                    resultado["paso_clave"] = instancia.paso_clave

    semillas = {ejercicio_id: semilla}
    return _render(
        request,
        "papel.html",
        db_path,
        unidad=unidad,
        instancias=_instancias_papel(unidad_id, unidad, semillas),
        resultado=resultado,
        **_contexto_unidad(mapa, map_unit, db_path, "papel"),
    )


# ---------------------------------------------------------------- preguntar


@router.get("/unidad/{unidad_id}/tutor", response_class=HTMLResponse)
def tutor_get(
    unidad_id: str, request: Request, pregunta: str = "", db_path: Path = Depends(get_database_path)
) -> Response:
    found = _unidad(unidad_id)
    if found is None or found[2] is None:
        return _no_encontrada(request, db_path)
    mapa, map_unit, unidad = found
    return _render(
        request,
        "tutor.html",
        db_path,
        unidad=unidad,
        pregunta=pregunta,
        consultas=progreso.consultas(db_path, unidad_id),
        error=None,
        **_contexto_unidad(mapa, map_unit, db_path, "preguntar"),
    )


@router.post("/unidad/{unidad_id}/tutor", response_class=HTMLResponse)
async def tutor_post(
    unidad_id: str,
    request: Request,
    pregunta: str = Form(""),
    db_path: Path = Depends(get_database_path),
    tutor: Any = Depends(get_tutor),
) -> Response:
    found = _unidad(unidad_id)
    if found is None or found[2] is None:
        return _no_encontrada(request, db_path)
    mapa, map_unit, unidad = found
    error = None
    if not pregunta.strip():
        error = "Escribí tu pregunta."
    elif tutor is None:
        error = "El tutor IA no está configurado: completá OPENROUTER_API_KEY y OPENROUTER_TUTOR_MODEL en .env."
    else:
        try:
            respuesta = responder_pregunta(tutor, unidad, pregunta)
            progreso.guardar_consulta(db_path, unidad_id, pregunta.strip(), respuesta)
            pregunta = ""
        except (OpenRouterError, TutorResponseError) as exc:
            error = _texto_error_ia(exc)
    return _render(
        request,
        "tutor.html",
        db_path,
        unidad=unidad,
        pregunta=pregunta,
        consultas=progreso.consultas(db_path, unidad_id),
        error=error,
        **_contexto_unidad(mapa, map_unit, db_path, "preguntar"),
    )


# ------------------------------------------------------------------- repaso


@router.get("/repaso", response_class=HTMLResponse)
def repaso_get(request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    mapa = cargar_mapa()
    pendientes = progreso.pendientes_de_repaso(mapa, db_path)
    instancia = unidad = None
    if pendientes:
        unidad = cargar_unidad(pendientes[0])
        assert unidad is not None
        instancia = instanciar(pendientes[0].id, _elegir_ejercicio(unidad), nueva_semilla())
    return _render(
        request,
        "repaso.html",
        db_path,
        pendientes=pendientes,
        unidad_mapa=pendientes[0] if pendientes else None,
        unidad=unidad,
        instancia=instancia,
        correccion=None,
        respuestas={},
    )


@router.post("/repaso", response_class=HTMLResponse)
async def repaso_post(request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    form = await request.form()
    found = _unidad(str(form.get("unidad_id", "")))
    if found is None or found[2] is None:
        return RedirectResponse("/repaso", status_code=303)
    mapa, map_unit, unidad = found
    ejercicio = _ejercicio_por_id(unidad, str(form.get("ejercicio_id", "")))
    if ejercicio is None:
        return RedirectResponse("/repaso", status_code=303)
    instancia = instanciar(map_unit.id, ejercicio, _int(form.get("semilla"), 1))
    respuestas = _respuestas_del_form(form, instancia)
    no_se = form.get("accion") == "no_se"
    correccion = None if no_se else corregir(instancia, respuestas)
    correcto = bool(correccion and correccion.correcto)
    estado = progreso.registrar_repaso(db_path, map_unit.id, instancia.clave, correcto, "; ".join(respuestas.values()))
    return _render(
        request,
        "repaso.html",
        db_path,
        pendientes=progreso.pendientes_de_repaso(mapa, db_path),
        unidad_mapa=map_unit,
        unidad=unidad,
        instancia=instancia,
        correccion=correccion,
        no_se=no_se,
        correcto=correcto,
        respuestas=respuestas,
        proxima=estado.proxima_revision,
        intervalo=estado.intervalo_dias,
    )


# ---------------------------------------------------------------- ubicación


def _candidata_ubicacion(mapa: CurriculumMap, db_path: Path) -> MapUnit | None:
    hechas = progreso.dominadas(db_path)
    probadas = progreso.resultados_ubicacion(db_path)
    for unit in mapa.disponibles(hechas):
        if unit.archivo and unit.id not in probadas:
            return unit
    return None


@router.get("/ubicacion", response_class=HTMLResponse)
def ubicacion_get(request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    mapa = cargar_mapa()
    candidata = _candidata_ubicacion(mapa, db_path)
    instancia = None
    if candidata is not None:
        unidad = cargar_unidad(candidata)
        assert unidad is not None
        instancia = instanciar(candidata.id, unidad["ejercicios"][0], nueva_semilla())
    return _render(
        request,
        "ubicacion.html",
        db_path,
        candidata=candidata,
        instancia=instancia,
        paso=0,
        resultados=progreso.resultados_ubicacion(db_path),
        mapa=mapa,
        mensaje=None,
        recomendada=progreso.siguiente_recomendada(mapa, db_path) if candidata is None else None,
    )


@router.post("/ubicacion", response_class=HTMLResponse)
async def ubicacion_post(request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    form = await request.form()
    accion = str(form.get("accion", "responder"))
    if accion == "reiniciar":
        progreso.reiniciar_ubicacion(db_path)
        return RedirectResponse("/ubicacion", status_code=303)
    if accion == "terminar":
        return RedirectResponse("/", status_code=303)

    mapa = cargar_mapa()
    found = _unidad(str(form.get("unidad_id", "")))
    if found is None or found[2] is None:
        return RedirectResponse("/ubicacion", status_code=303)
    _, map_unit, unidad = found
    paso = _int(form.get("paso"))
    ejercicios = unidad["ejercicios"]
    mensaje = None

    if accion == "no_se":
        progreso.registrar_ubicacion(db_path, map_unit.id, "no_sabe")
        mensaje = f"Perfecto, «{map_unit.nombre}» queda para estudiar. Seguimos con otro tema."
    else:
        ejercicio = ejercicios[min(paso, len(ejercicios) - 1)]
        instancia = instanciar(map_unit.id, ejercicio, _int(form.get("semilla"), 1))
        correccion = corregir(instancia, _respuestas_del_form(form, instancia))
        if not correccion.correcto:
            progreso.registrar_ubicacion(db_path, map_unit.id, "no_sabe")
            mensaje = f"No salió, así que «{map_unit.nombre}» queda para estudiar. Seguimos con otro tema."
        elif paso + 1 < min(2, len(ejercicios)):
            siguiente = instanciar(map_unit.id, ejercicios[paso + 1], nueva_semilla())
            return _render(
                request, "ubicacion.html", db_path,
                candidata=map_unit, instancia=siguiente, paso=paso + 1,
                resultados=progreso.resultados_ubicacion(db_path), mapa=mapa,
                mensaje="¡Bien! Una más del mismo tema para confirmar.", recomendada=None,
            )
        else:
            progreso.marcar_dominada(db_path, map_unit.id, "ubicacion")
            progreso.registrar_ubicacion(db_path, map_unit.id, "sabe")
            mensaje = f"¡Muy bien! «{map_unit.nombre}» queda como sabida. En unos días te la repregunto para confirmar."

    candidata = _candidata_ubicacion(mapa, db_path)
    instancia = None
    if candidata is not None:
        siguiente_unidad = cargar_unidad(candidata)
        assert siguiente_unidad is not None
        instancia = instanciar(candidata.id, siguiente_unidad["ejercicios"][0], nueva_semilla())
    return _render(
        request,
        "ubicacion.html",
        db_path,
        candidata=candidata,
        instancia=instancia,
        paso=0,
        resultados=progreso.resultados_ubicacion(db_path),
        mapa=mapa,
        mensaje=mensaje,
        recomendada=progreso.siguiente_recomendada(mapa, db_path) if candidata is None else None,
    )


# ------------------------------------------------------------------ ajustes


@router.get("/ajustes", response_class=HTMLResponse)
def ajustes_get(request: Request, hecho: str | None = None, db_path: Path = Depends(get_database_path)) -> Response:
    return _render(request, "ajustes.html", db_path, hecho=hecho, db_path_texto=str(db_path))


@router.post("/ajustes", response_class=HTMLResponse)
async def ajustes_post(request: Request, db_path: Path = Depends(get_database_path)) -> Response:
    form = await request.form()
    accion = form.get("accion")
    if accion == "reiniciar_todo" and form.get("confirmar") == "si":
        progreso.reiniciar_todo(db_path)
        return RedirectResponse("/ajustes?hecho=todo", status_code=303)
    if accion == "reiniciar_ubicacion":
        progreso.reiniciar_ubicacion(db_path)
        return RedirectResponse("/ajustes?hecho=ubicacion", status_code=303)
    return RedirectResponse("/ajustes?hecho=nada", status_code=303)


# ------------------------------------------------------ direcciones viejas


@router.get("/sesion/probabilidad-condicional")
def vieja_sesion() -> RedirectResponse:
    return RedirectResponse("/unidad/probabilidad_condicional", status_code=301)


@router.get("/sesion/algebra-diagnostico")
def viejo_diagnostico() -> RedirectResponse:
    return RedirectResponse("/ubicacion", status_code=301)
