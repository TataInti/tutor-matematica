# Tutor de matemática

Una aplicación web local para aprender matemática paso a paso, desde el primer año de la secundaria hasta lo necesario para Machine Learning avanzado.

- **Mapa de prerrequisitos**: 143 unidades en 6 niveles (secundaria: ciclo básico → secundaria: ciclo orientado → fundamentos → matemática para ML → ML clásico → deep learning). Una unidad se habilita cuando dominás las que necesita.
- **Teoría accesible**: cada unidad empieza por la intuición, explica cada fórmula **parte por parte con colores**, tiene ejemplos resueltos que se revelan **de a un paso** (con «¿Por qué?» en los pasos difíciles), errores comunes y un resumen.
- **Gráficos interactivos y animados**: funciones con controles deslizantes y botón «Animar», curvas que se recorren con el mouse, barras y cuadrículas de fracciones, diagramas de Venn, recta numérica con puntos que se arrastran y zoom de a un decimal, construcciones geométricas con vértices que se arrastran (ángulos, Pitágoras, Tales, movimientos del plano, los teoremas del seno y del coseno, la circunferencia trigonométrica), semiplanos y regiones de inecuaciones con dos variables, asíntotas y funciones por partes, diagramas de caja, histogramas, gráficos de barras y de torta, nubes de puntos con su recta de regresión y sus residuos, experimentos al azar repetidos miles de veces, sumatorias que se suman de a un término, árboles de probabilidad, vectores y matrices que transforman el plano (con sus autovectores, proyecciones y la SVD como círculo que se vuelve elipse), distribuciones de probabilidad con su media y desvío, la secante que se convierte en tangente, sumas de Riemann, funciones de dos variables como mapa de curvas de nivel y superficie 3D (con gradiente, restricciones de Lagrange e integrales dobles), nubes de puntos correlacionados, la normal y el teorema central del límite, caminos de descenso por gradiente, SGD, momentum y Adam que se comparan en el mismo valle, y modelos de ML sobre datos de ejemplo: fronteras de regresión logística y SVM (con su margen y un botón que entrena), k vecinos, árboles que cortan, k-means paso a paso con la curva del codo, polinomios que sobreajustan o se regularizan, validación cruzada pliegue por pliegue, PCA que busca la mejor dirección y la curva ROC al mover el umbral. Para deep learning: redes neuronales que entrenan en vivo sobre espirales, lunas y XOR (con capas, neuronas, activación, tasa, lote, decaimiento de pesos e inicialización a elección), el grafo de cómputo que se recorre hacia atrás nodo por nodo mostrando cada gradiente, la convolución que barre la imagen celda por celda con cualquier núcleo, relleno y paso, y mapas de calor de la atención (con máscara causal y temperatura).
- **Programación que se ve funcionar**: cada programa de Python se puede seguir **línea por línea**, viendo cómo cambian las variables y qué se imprime, y se puede editar y ejecutar en el navegador (con NumPy y gráficos de Matplotlib), sin instalar nada (la primera vez descarga Python para el navegador, unos 10 MB). Los errores se explican en castellano.
- **Práctica sin fin**: los ejercicios generan números nuevos cada vez, se corrigen al instante (acepta `0,75`, `3/4` o `75 %`), dan pistas graduales y muestran la solución paso a paso.
- **Dominio y repaso espaciado**: una unidad queda dominada con el test aprobado (80 %) y 3 ejercicios bien resueltos sin mirar la solución. Después vuelve a aparecer para repasar a los 1, 3, 7, 16, 35 y 75 días.
- **Ubicación inicial**: un diagnóstico recorre el mapa y marca lo que ya sabés, para no empezar desde cero.
- **Una cuenta por persona (opcional)**: con el ingreso con Google activado, cada persona entra con su cuenta y tiene su propio progreso; se puede limitar a una lista de correos.
- **Tutor con IA (opcional)**: después de un error te puede explicar el ejercicio de otra manera (cambiando de enfoque si volvés a pedirlo), responde preguntas sobre la unidad y corrige **fotos de ejercicios hechos en papel**.

Hoy tienen contenido completo **las 143 unidades** del mapa. Las 53 de secundaria siguen los Núcleos de Aprendizajes Prioritarios (NAP) del Consejo Federal de Educación: 26 del ciclo básico (números naturales, enteros y racionales, fracciones, proporcionalidad y porcentajes, lenguaje algebraico y ecuaciones, funciones y función lineal, ángulos, triángulos, construcciones, medida, Pitágoras, Tales, movimientos, estadística y azar) y 27 del ciclo orientado (números reales y radicales, inecuaciones y valor absoluto, sucesiones, conjuntos y lógica, sistemas, cuadrática, polinomios, funciones racionales, exponencial, logaritmos, composición e inversa, funciones por partes, trigonometría, geometría analítica, cónicas, dispersión, correlación y regresión). Después vienen las 28 de fundamentos (probabilidad, álgebra lineal, cálculo y programación con Python, NumPy y Matplotlib), las 29 de matemática para ML (álgebra lineal para ML, cálculo multivariable, probabilidad y estadística, optimización y descenso por gradiente con NumPy), las 18 de ML clásico (regresión lineal y logística, generalización y regularización, métricas, softmax, Bayes ingenuo, k-NN, árboles, ensambles, SVM, k-means, PCA y mezclas gaussianas, más tres unidades que programan todo eso con NumPy) y las 15 de deep learning (perceptrón, activaciones, redes multicapa, retropropagación, inicialización y normalización, cómo entrenar redes, convolución, redes recurrentes, embeddings, atención, transformers y autoencoders, más tres unidades de programación: una red neuronal desde cero con NumPy, un motor de diferenciación automática y convolución y atención con NumPy). Para agregar unidades alcanza con escribir un YAML por unidad (ver [curriculum/README.md](curriculum/README.md)).

## Cómo usarla

### Con Docker

```bash
cp .env.example .env
docker compose up --build
```

Abrí <http://localhost:8090>. El progreso se guarda en `./data/tutor.db`.

### Sin Docker

Necesitás Python 3.12 o más nuevo.

```bash
python3 -m venv .venv
.venv/bin/pip install -e '.[test]'
.venv/bin/uvicorn app.main:app --port 8090
```

Abrí <http://localhost:8090>. El progreso se guarda en `data/tutor.db` (o donde indique la variable `DATABASE_PATH`).

### El tutor con IA (opcional)

Sin configurar nada la aplicación funciona completa, salvo las funciones de IA. Para activarlas, completá en `.env` una clave de [OpenRouter](https://openrouter.ai) y los modelos:

```
OPENROUTER_API_KEY=...
OPENROUTER_TUTOR_MODEL=...      # modelo de texto: explicaciones y preguntas
OPENROUTER_VISION_MODEL=...     # modelo con visión: corrección de fotos
```

En **Ajustes** podés ver si está configurada. Lo que escribas o fotografíes en esas funciones se envía a OpenRouter.

### Ingreso con Google y publicación

Sin configurar nada, la aplicación es de una sola persona y no pide ingreso. Para usarla entre varias personas (cada una con su progreso), completá en `.env` `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESION_SECRETO`, `URL_PUBLICA` y, si querés limitar quién entra, `CORREOS_PERMITIDOS` (ver `.env.example`). Cómo crear el cliente de Google y publicar el tutor en un VPS con Docker y Traefik está en [deploy/README.md](deploy/README.md).

## Cómo está organizada una unidad

1. **Aprender**: intuición, fórmulas explicadas, gráficos, ejemplos paso a paso, errores comunes, resumen.
2. **Test**: preguntas de opción múltiple; cada respuesta incorrecta explica por qué.
3. **Practicar**: ejercicios con números al azar, pistas y solución.
4. **En papel**: un ejercicio más largo para resolver a mano; se corrige escribiendo el resultado o mandando una foto.
5. **Preguntar**: consultas libres al tutor con IA sobre la unidad.

## Desarrollo

```bash
.venv/bin/python -m pytest -q
```

Los tests validan el mapa, cada unidad y cada ejercicio con 40 semillas distintas (que la respuesta que se muestra como correcta se corrija como correcta, que las fórmulas estén bien cerradas, etc.).

- `app/`: FastAPI y plantillas Jinja. `mapa.py` (prerrequisitos), `curriculum.py` (validación del temario), `expresiones.py` (cuentas exactas y plantillas), `respuestas.py` (corrección), `progreso.py` (dominio y repaso), `cuentas.py` e `ingreso.py` (ingreso con Google y una base por persona), `pages.py` (rutas), `tutor_ia.py` (IA).
- `app/static/`: `tutor.js` (fórmulas con KaTeX y todos los gráficos interactivos, sin otras dependencias) y `tutor.css`.
- `curriculum/`: el mapa y el contenido de cada unidad.
