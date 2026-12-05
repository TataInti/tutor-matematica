from fastapi import FastAPI
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles

from app import cuentas
from app.ingreso import PedirIngreso
from app.ingreso import router as ingreso_router
from app.pages import router as pages_router
from app.web import STATIC_DIR

cuentas.verificar_configuracion()

app = FastAPI(title="Tutor de matemática")
app.add_middleware(PedirIngreso)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.include_router(ingreso_router)
app.include_router(pages_router)


@app.get("/health", response_class=PlainTextResponse)
def health() -> str:
    return "ok"
