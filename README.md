# Tutor de matemática

Una aplicación web local para aprender matemática paso a paso, desde el primer año de la secundaria hasta lo necesario para Machine Learning avanzado.

## Qué incluye

- **Mapa de prerrequisitos**
  - 143 unidades en 6 niveles: secundaria: ciclo básico → secundaria: ciclo orientado → fundamentos → matemática para ML → ML clásico → deep learning.
  - Una unidad se habilita cuando dominás las que necesita.
- **Teoría accesible**
  - Cada unidad empieza por la intuición y explica cada fórmula **parte por parte con colores**.
  - Tiene ejemplos resueltos que se revelan **de a un paso**, con «¿Por qué?» en los pasos difíciles.
  - Incluye errores comunes y un resumen.
- **Gráficos interactivos y animados**
  - Visualizaciones que se manipulan con el mouse o se animan.
  - Están detalladas en [Gráficos interactivos y animados](#gráficos-interactivos-y-animados).
- **Programación que se ve funcionar**
  - Cada programa de Python se puede seguir **línea por línea**, viendo cómo cambian las variables y qué se imprime.
  - Se puede editar y ejecutar en el navegador (con NumPy y gráficos de Matplotlib), sin instalar nada (la primera vez descarga Python para el navegador, unos 10 MB).
  - Los errores se explican en castellano.
- **Práctica sin fin**
  - Los ejercicios generan números nuevos cada vez y se corrigen al instante (acepta `0,75`, `3/4` o `75 %`).
  - Dan pistas graduales y muestran la solución paso a paso.
- **Dominio y repaso espaciado**
  - Una unidad queda dominada con el test aprobado (80 %) y 3 ejercicios bien resueltos sin mirar la solución.
  - Después vuelve a aparecer para repasar a los 1, 3, 7, 16, 35 y 75 días.
- **Ubicación inicial**: un diagnóstico recorre el mapa y marca lo que ya sabés, para no empezar desde cero.
- **Una cuenta por persona (opcional)**
  - Con el ingreso con Google activado, cada persona entra con su cuenta y tiene su propio progreso.
  - Se puede limitar a una lista de correos.
- **Tutor con IA (opcional)**
  - Después de un error te puede explicar el ejercicio de otra manera, cambiando de enfoque si volvés a pedirlo.
  - Responde preguntas sobre la unidad y corrige **fotos de ejercicios hechos en papel**.

## Gráficos interactivos y animados

Cada unidad incluye visualizaciones que se pueden manipular con el mouse o animar.

### Secundaria

- Funciones con controles deslizantes y botón «Animar»; curvas que se recorren con el mouse.
- Barras y cuadrículas de fracciones; diagramas de Venn.
- Recta numérica con puntos que se arrastran y zoom de a un decimal.
- Construcciones geométricas con vértices que se arrastran:
  - Ángulos, Pitágoras, Tales y movimientos del plano.
  - Los teoremas del seno y del coseno, y la circunferencia trigonométrica.
- Semiplanos y regiones de inecuaciones con dos variables; asíntotas y funciones por partes.
- Diagramas de caja, histogramas, gráficos de barras y de torta.
- Nubes de puntos con su recta de regresión y sus residuos.
- Experimentos al azar repetidos miles de veces; sumatorias que se suman de a un término; árboles de probabilidad.

### Fundamentos y matemática para ML

- Vectores y matrices que transforman el plano, con sus autovectores, proyecciones y la SVD como círculo que se vuelve elipse.
- Distribuciones de probabilidad con su media y desvío.
- La secante que se convierte en tangente; sumas de Riemann.
- Funciones de dos variables como mapa de curvas de nivel y superficie 3D, con gradiente, restricciones de Lagrange e integrales dobles.
- Nubes de puntos correlacionados; la normal y el teorema central del límite.
- Caminos de descenso por gradiente: SGD, momentum y Adam comparados en el mismo valle.

### ML clásico

- Fronteras de regresión logística y SVM, con su margen y un botón que entrena.
- k vecinos; árboles que cortan; k-means paso a paso con la curva del codo.
- Polinomios que sobreajustan o se regularizan; validación cruzada pliegue por pliegue.
- PCA que busca la mejor dirección; la curva ROC al mover el umbral.

### Deep learning

- Redes neuronales que entrenan en vivo sobre espirales, lunas y XOR.
  - Se eligen capas, neuronas, activación, tasa, lote, decaimiento de pesos e inicialización.
- El grafo de cómputo que se recorre hacia atrás nodo por nodo, mostrando cada gradiente.
- La convolución que barre la imagen celda por celda con cualquier núcleo, relleno y paso.
- Mapas de calor de la atención, con máscara causal y temperatura.

## Contenido

Hoy tienen contenido completo **las 143 unidades** del mapa.

- **Secundaria: ciclo básico (26)**
  - Números naturales, enteros y racionales; fracciones.
  - Proporcionalidad y porcentajes; lenguaje algebraico y ecuaciones.
  - Funciones y función lineal; ángulos; triángulos; construcciones; medida.
  - Pitágoras; Tales; movimientos; estadística y azar.
- **Secundaria: ciclo orientado (27)**
  - Números reales y radicales; inecuaciones y valor absoluto; sucesiones.
  - Conjuntos y lógica; sistemas; cuadrática; polinomios.
  - Funciones racionales; exponencial; logaritmos; composición e inversa; funciones por partes.
  - Trigonometría; geometría analítica; cónicas.
  - Dispersión; correlación y regresión.
- **Fundamentos (28)**
  - Probabilidad; álgebra lineal; cálculo.
  - Programación con Python, NumPy y Matplotlib.
- **Matemática para ML (29)**
  - Álgebra lineal para ML; cálculo multivariable.
  - Probabilidad y estadística; optimización y descenso por gradiente con NumPy.
- **ML clásico (18)**
  - Regresión lineal y logística; generalización y regularización; métricas.
  - Softmax; Bayes ingenuo; k-NN; árboles; ensambles.
  - SVM; k-means; PCA y mezclas gaussianas.
  - Tres unidades que programan todo eso con NumPy.
- **Deep learning (15)**
  - Perceptrón; activaciones; redes multicapa; retropropagación.
  - Inicialización y normalización; cómo entrenar redes.
  - Convolución; redes recurrentes; embeddings; atención; transformers y autoencoders.
  - Tres unidades de programación:
    - Una red neuronal desde cero con NumPy.
    - Un motor de diferenciación automática.
    - Convolución y atención con NumPy.

Las 53 unidades de secundaria siguen los Núcleos de Aprendizajes Prioritarios (NAP) del Consejo Federal de Educación.

Para agregar unidades alcanza con escribir un YAML por unidad (ver [curriculum/README.md](curriculum/README.md)).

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

Sin configurar nada la aplicación funciona completa, salvo las funciones de IA.

Para activarlas, completá en `.env` una clave de [OpenRouter](https://openrouter.ai) y los modelos:

```
OPENROUTER_API_KEY=...
OPENROUTER_TUTOR_MODEL=...      # modelo de texto: explicaciones y preguntas
OPENROUTER_VISION_MODEL=...     # modelo con visión: corrección de fotos
```

En **Ajustes** podés ver si está configurada. Lo que escribas o fotografíes en esas funciones se envía a OpenRouter.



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

Los tests validan el mapa, cada unidad y cada ejercicio con 40 semillas distintas:

- Que la respuesta que se muestra como correcta se corrija como correcta.
- Que las fórmulas estén bien cerradas.
- Otras comprobaciones de consistencia.

### Estructura del proyecto

- `app/`: FastAPI y plantillas Jinja.
  - `mapa.py`: prerrequisitos.
  - `curriculum.py`: validación del temario.
  - `expresiones.py`: cuentas exactas y plantillas.
  - `respuestas.py`: corrección.
  - `progreso.py`: dominio y repaso.
  - `cuentas.py` e `ingreso.py`: ingreso con Google y una base por persona.
  - `pages.py`: rutas.
  - `tutor_ia.py`: IA.
- `app/static/`: `tutor.js` (fórmulas con KaTeX y todos los gráficos interactivos, sin otras dependencias) y `tutor.css`.
- `curriculum/`: el mapa y el contenido de cada unidad.

## Licencia

El tutor se puede usar, estudiar, modificar y compartir **sin fines comerciales**: para aprender y enseñar, en escuelas y en organizaciones sin fines de lucro.

- **El código** (todo salvo `curriculum/`): [PolyForm Noncommercial 1.0.0](LICENSE).
- **El contenido educativo** (`curriculum/`: unidades, explicaciones, ejemplos y ejercicios): [Creative Commons BY-NC-SA 4.0](curriculum/LICENSE).
  - Al reutilizarlo hay que citar la fuente y compartir las versiones modificadas con la misma licencia.

Para cualquier uso comercial hace falta pedir permiso al autor: [inti@analiticastudio.com.ar](mailto:inti@analiticastudio.com.ar)
