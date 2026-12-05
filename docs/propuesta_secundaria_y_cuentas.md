# Propuesta: temario de secundaria, cuentas con Google y despliegue

Estado: propuesta original (diciembre 2026). Ya están hechos el temario de secundaria y el ingreso con Google, sin roles ni panel de administración; cómo publicarlo está en [deploy/README.md](../deploy/README.md).

## 1. Qué dice el Ministerio de Educación

Los contenidos mínimos comunes a todo el país son los **Núcleos de Aprendizajes
Prioritarios (NAP)**, acordados en el Consejo Federal de Educación. Para Matemática
de secundaria hay dos documentos:

| Documento | Cubre | Fuente |
|---|---|---|
| NAP Matemática, Ciclo Básico (Res. CFE 182/12) | 7.° primaria + 1.° y 2.° secundaria, o 1.° a 3.° secundaria, según la provincia | [educ.ar](https://www.educ.ar/recursos/110570/nap-matematica-educacion-secundaria-ciclo-basico) · [PDF](https://des-sgo.infd.edu.ar/sitio/resoluciones-cfe/upload/182-12_02.pdf) |
| NAP Matemática, Ciclo Orientado, Formación General | 3.°/4.° a 5.°/6.° año | [educ.ar](https://www.educ.ar/recursos/132578/nap-matematica-educacion-secundaria-ciclo-orientado) · [PDF](https://backend.educ.ar/refactor_resource/get-attachment/22425) |

Los dos se organizan en cuatro ejes: **número y operaciones**, **álgebra y
funciones**, **geometría y medida**, y **probabilidad y estadística**. Las
provincias arman su diseño curricular a partir de estos núcleos, así que los
nombres y el orden pueden variar un poco según la escuela.

### Ciclo Básico, resumido por año

**7.° / 1.° año**
- Números: naturales, fracciones y decimales, y sus equivalencias (fracción ↔
  decimal ↔ porcentaje, recta numérica). Comparar el sistema decimal con el
  sexagesimal. Cuadrados, cubos y raíces exactas. Jerarquía de las operaciones,
  cálculo mental y estimado. Divisibilidad: múltiplos y divisores comunes.
- Álgebra y funciones: proporcionalidad directa e inversa (tablas, constante,
  escalas, velocidades). Cómo cambian perímetros y áreas. Leer gráficos cartesianos.
- Geometría y medida: clasificar triángulos, cuadriláteros, círculos y cuerpos.
  Construir figuras con regla, compás y transportador. Propiedad triangular y suma
  de ángulos interiores. SIMELA (longitud, área, volumen, capacidad). Áreas y
  volúmenes de prismas.
- Estadística y probabilidad: recolectar datos, tablas y gráficos (barras,
  circulares, de línea), media aritmética. Comparar probabilidades en espacios
  finitos, incluidos sucesos seguros e imposibles.

**1.° / 2.° año**
- Números: enteros (temperaturas, nivel del mar, ganancias y pérdidas), recta y
  distancia, regla de los signos. El racional como cociente. Notación científica.
  Potencias con exponente entero y raíces. Discretitud de ℤ y densidad de ℚ.
- Álgebra: fórmulas para regularidades. Expresiones equivalentes. Ecuaciones del
  tipo ax + b = cx + d y sus conjuntos solución (una, infinitas o ninguna).
  Variación uniforme y proporcionalidad directa como función.
- Geometría: mediatriz, bisectriz y circunferencia como lugares geométricos.
  Congruencia de triángulos. Ángulos opuestos por el vértice, adyacentes, y entre
  paralelas cortadas por una transversal. Ternas pitagóricas y demostraciones del
  teorema de Pitágoras por áreas.
- Estadística y probabilidad: variables cualitativas y cuantitativas, media y
  modo. Probabilidad con conteo ordenado, sin fórmulas.

**2.° / 3.° año**
- Números: estrategias con racionales y encuadramiento. Inclusión entre conjuntos
  numéricos. Fórmulas para regularidades con racionales.
- Álgebra y funciones: variaciones lineales y no lineales. Función lineal:
  pendiente como cociente de incrementos y ordenada al origen. Ecuaciones con una
  y dos variables. Sistemas 2×2 resueltos **gráficamente**.
- Geometría: paralelas y perpendiculares con regla y compás. Semejanza y teorema
  de Tales. Pitágoras para cualquier triángulo rectángulo. Movimientos en el
  plano (isometrías).
- Estadística y probabilidad: variables discretas y continuas, intervalos de
  clase. Media, mediana, moda y sus límites. Frecuencia relativa en
  experimentos reales o simulados, comparada con la probabilidad teórica.

### Ciclo Orientado, resumido por año

**3.° / 4.° año**
- Números: modelos de conteo (fórmulas cuando hace falta). Razones y su relación
  con la proporcionalidad. Los racionales no alcanzan para todas las medidas
  (diagonal del cuadrado, circunferencia y diámetro).
- Funciones y álgebra: modelizar con funciones lineales y cuadráticas (dominio,
  intersecciones, máximo o mínimo). Distintas escrituras de la cuadrática
  (factor común, cuadrado de un binomio, diferencia de cuadrados). Sistemas
  lineales resueltos de forma analítica y su relación con la posición de las
  rectas. Restricciones con inecuaciones lineales. Ecuación cuadrática y su
  gráfico.
- Geometría: semejanza y Tales. Perímetros y áreas de figuras semejantes. Razones
  trigonométricas seno, coseno y tangente. Ángulos inscriptos en una
  circunferencia.
- Estadística y probabilidad: muestra y variables. Media, mediana, moda y
  **cuartiles**. Laplace o probabilidad empírica. Conteo de casos favorables y
  posibles, probabilidad geométrica.

**4.° / 5.° año**
- Números: sucesiones aritméticas y geométricas. Segmentos inconmensurables.
  Números reales (número áureo, raíces), aproximación y error.
- Funciones: polinómicas de grado ≤ 4, racionales k/x, exponenciales; comparar
  crecimiento lineal, cuadrático y exponencial. **Logaritmo como inversa de la
  exponencial.** Racionales k/g(x) con g de grado 1, con asíntotas.
- Geometría: trigonometría de cualquier ángulo con la circunferencia
  trigonométrica, teoremas del seno y del coseno.
- Estadística y probabilidad: **varianza y desviación estándar**. Sucesos
  excluyentes, independientes y dependientes. Probabilidad condicional, total y
  de pruebas repetidas.

**5.° / 6.° año**
- Números: transformar radicales. Valor absoluto como distancia. Aproximación a
  π y e como límite de una sucesión.
- Funciones: parte entera, definidas por partes, valor absoluto, racionales
  g(x)/h(x), y funciones seno, coseno y tangente.
- Geometría analítica: distancia y pendiente entre puntos, ecuación de la recta
  explícita e implícita, circunferencia y parábola como lugares geométricos, e
  intersecciones entre rectas y curvas.
- Estadística y probabilidad: **nube de puntos, correlación lineal y recta de
  regresión**. Probabilidad para tomar decisiones.

## 2. Comparación con el temario actual

Hoy el temario arranca en el nivel 0 («Nivelación»), con 15 unidades pensadas
para un adulto que ya pasó por la secundaria: fracciones, porcentajes, potencias,
ecuaciones, funciones, exponencial, logaritmos, sumatorias, conjuntos y lógica.

Ya cubrimos de los NAP: operaciones con fracciones, porcentajes, potencias y
raíces, ecuaciones lineales, inecuaciones, sistemas 2×2, ecuación y función
cuadrática, función lineal, exponencial, logaritmos, conteo, eventos y Laplace,
probabilidad condicional, independencia y Bayes.

**Falta**, y es justo lo que necesita alguien que entra a la secundaria:

- **Números**: naturales y divisibilidad (múltiplos, divisores, primos, MCD,
  mcm), significados de fracción y decimal, enteros y regla de los signos,
  racionales y densidad, notación científica, irracionales y reales, radicales,
  valor absoluto, sucesiones.
- **Álgebra**: pasar del lenguaje cotidiano al simbólico, expresiones
  equivalentes, polinomios y factorización, funciones polinómicas y racionales,
  funciones definidas por partes (la ReLU es una), composición e inversa,
  regiones del plano dadas por inecuaciones.
- **Geometría** (hoy no hay ninguna unidad): ángulos, triángulos y cuadriláteros,
  construcciones y lugares geométricos, medida (SIMELA, áreas y volúmenes),
  Pitágoras, Tales y semejanza, isometrías, trigonometría, geometría analítica.
- **Estadística descriptiva** (hoy solo está la versión probabilística): tablas y
  gráficos, media, mediana y moda, cuartiles, varianza y desvío, correlación y
  recta de regresión.

Varias de estas piezas también le sirven a los niveles de ML: el coseno del
ángulo explica el producto punto, las isometrías anticipan las matrices, la
recta de regresión de la secundaria es el primer modelo de aprendizaje
supervisado, la ReLU es una función por partes y el seno y el coseno vuelven en
la codificación posicional de los transformers.

## 3. Estructura propuesta

Agregar dos niveles de secundaria antes de los actuales y correr los demás un
número. El código no trata ningún número de nivel en forma especial (se
verificó), y el progreso se guarda por unidad, así que renumerar no pierde nada.

| Nivel | Nombre | Contenido |
|---|---|---|
| 0 | Secundaria: ciclo básico (1.° a 3.° año) | 20 unidades nuevas + 6 actuales |
| 1 | Secundaria: ciclo orientado (4.° a 6.° año) | 18 unidades nuevas + 9 actuales |
| 2 | Fundamentos (antes nivel 1) | sin cambios |
| 3 | Matemática para ML (antes 2) | sin cambios |
| 4 | ML clásico (antes 3) | sin cambios |
| 5 | Deep learning (antes 4) | sin cambios |
| 6 | ML avanzado (antes 5) | sin cambios |

Ramas nuevas: **Números**, **Álgebra y funciones**, **Geometría** y
**Estadística**. Las unidades de probabilidad de la secundaria van a la rama de
probabilidad que ya existe.

### Nivel 0: Secundaria, ciclo básico

(* = unidad que ya existe y se mueve a este nivel)

| Unidad | Eje NAP | Año |
|---|---|---|
| Números naturales: sistema decimal, jerarquía y propiedades | Números | 7.°/1.° |
| Múltiplos, divisores, primos, MCD y mcm | Números | 7.°–2.° |
| Fracciones y decimales: qué significan y cómo se representan | Números | 7.°/1.° |
| * Fracciones y operaciones | Números | 7.°/1.° |
| Números enteros: recta, orden y regla de los signos | Números | 1.°/2.° |
| Números racionales: el cociente y la densidad | Números | 1.°/2.°–2.°/3.° |
| * Potencias y raíces | Números | 1.°/2.° |
| Notación científica | Números | 1.°/2.° |
| Proporcionalidad directa e inversa | Álgebra | 7.°/1.° |
| * Porcentajes y proporciones | Números | 7.°/1.° |
| Del lenguaje cotidiano al simbólico: fórmulas y regularidades | Álgebra | 1.°/2.° |
| Expresiones equivalentes: distributiva y factor común | Álgebra | 1.°/2.°–2.°/3.° |
| * Ecuaciones lineales | Álgebra | 1.°/2.° |
| Tablas y gráficos cartesianos | Álgebra | 7.°–1.°/2.° |
| * Concepto de función y gráfico | Álgebra | 2.°/3.° |
| * Función lineal y pendiente | Álgebra | 2.°/3.° |
| Ángulos: opuestos, adyacentes y entre paralelas | Geometría | 1.°/2.° |
| Triángulos y cuadriláteros: propiedades y congruencia | Geometría | 7.°–1.°/2.° |
| Construcciones y lugares geométricos | Geometría | 1.°/2.°–2.°/3.° |
| Medida: SIMELA, perímetros, áreas y volúmenes | Geometría | 7.°–1.°/2.° |
| Teorema de Pitágoras | Geometría | 1.°/2.°–2.°/3.° |
| Teorema de Tales y semejanza | Geometría | 2.°/3.° |
| Movimientos en el plano: traslación, rotación y simetría | Geometría | 2.°/3.° |
| Datos, tablas de frecuencia y gráficos estadísticos | Estadística | 7.°–2.°/3.° |
| Media, mediana y moda | Estadística | 7.°–2.°/3.° |
| Azar: frecuencia relativa y probabilidad de Laplace | Probabilidad | 7.°–2.°/3.° |

### Nivel 1: Secundaria, ciclo orientado

| Unidad | Eje NAP | Año |
|---|---|---|
| Números irracionales y reales: aproximación y error | Números | 3.°/4.°–4.°/5.° |
| Radicales: operaciones y racionalización | Números | 5.°/6.° |
| Valor absoluto, distancia e intervalos | Números | 5.°/6.° |
| Sucesiones aritméticas y geométricas | Números | 4.°/5.° |
| * Notación Σ y sumatorias | Números | — |
| * Conjuntos y operaciones / * Lógica proposicional | — | preuniversitario |
| * Inecuaciones | Álgebra | 3.°/4.° |
| Restricciones con dos variables: regiones del plano | Álgebra | 3.°/4.° |
| * Sistemas de ecuaciones 2×2 (analítico) | Álgebra | 3.°/4.° |
| Polinomios: operaciones, factorización y raíces | Álgebra | 3.°/4.°–4.°/5.° |
| * Ecuación cuadrática / * Función cuadrática | Álgebra | 3.°/4.° |
| Funciones polinómicas | Funciones | 4.°/5.° |
| Proporcionalidad inversa y funciones racionales | Funciones | 4.°/5.°–5.°/6.° |
| * Función exponencial / * Logaritmos | Funciones | 4.°/5.° |
| Composición y función inversa | Funciones | 4.°/5.° |
| Funciones por partes, valor absoluto y parte entera | Funciones | 5.°/6.° |
| Trigonometría en el triángulo rectángulo | Geometría | 3.°/4.° |
| Ángulos en radianes y circunferencia trigonométrica | Geometría | 4.°/5.° |
| Teoremas del seno y del coseno | Geometría | 4.°/5.° |
| Funciones seno, coseno y tangente | Funciones | 5.°/6.° |
| Geometría analítica: distancia, punto medio y recta | Geometría | 5.°/6.° |
| Circunferencia y parábola como lugares geométricos | Geometría | 5.°/6.° |
| Cuartiles, varianza y desviación estándar | Estadística | 3.°/4.°–4.°/5.° |
| Nube de puntos, correlación y recta de regresión | Estadística | 5.°/6.° |

Probabilidad condicional, independencia, Bayes y conteo ya existen (hoy en el
nivel 1, pasarían a ser nivel 2). Los NAP los ubican en 3.° a 5.° año, así que
conviene moverlas también al nivel 1 de secundaria. Queda para decidir al
implementar.

### Cómo se escriben las unidades nuevas

- Mismo formato y riqueza que las actuales: intuición, ejemplo resuelto paso a
  paso, al menos un widget animado, errores comunes, preguntas de opción
  múltiple, ejercicios con datos al azar y ejercicios en papel.
- Pensadas para chicos de 12 a 17 años: frases cortas, ejemplos cotidianos
  (fútbol, recetas, celulares, mapas, temperaturas), una idea por bloque y nada
  de notación que no se haya presentado antes.
- Widgets nuevos que hacen falta: **geometría** (figuras con vértices que se
  arrastran, ángulos y medidas en vivo, para Pitágoras, Tales y las isometrías),
  **recta numérica** (enteros, racionales, valor absoluto e intervalos) y
  **estadística** (tablas de frecuencia, histograma y caja con cuartiles).
- Las unidades actuales que bajan de nivel se revisan para que su prerrequisito
  sea la unidad nueva correspondiente (por ejemplo, «Fracciones y operaciones»
  pasa a requerir «Fracciones y decimales: qué significan»).

## 4. Cuentas con Google

### Cómo funciona

1. «Entrar con Google» en la portada. Google confirma la identidad y devuelve
   nombre, foto y correo.
2. Solo entran los correos que el administrador habilitó (lista de la familia).
   Cualquier otro correo ve «Pedile acceso a quien administra el tutor».
3. **Cada persona tiene su propia base de progreso** (`data/usuarios/<id>.db`).
   Todas las rutas de la app ya reciben la base por una única dependencia
   (`get_database_path`), así que basta con que esa dependencia elija la base de
   quien entró. No hay que tocar las tablas ni cada consulta, y es imposible que
   el progreso de uno se mezcle con el de otro.
4. Una base aparte (`data/cuentas.db`) guarda las cuentas: identificador de
   Google, correo, nombre, rol (administrador o estudiante), si puede usar el
   tutor IA y la fecha del último acceso.
5. El progreso que hoy está en `data/tutor.db` pasa a la cuenta del
   administrador la primera vez que entra.
6. Sin variables de Google configuradas, la app sigue funcionando como hoy, con
   un único usuario local. Así siguen andando los tests y el uso en tu
   computadora.

### Pantallas

- Arriba a la derecha: foto, nombre y «Salir».
- **Panel de familia** (solo administrador): habilitar o quitar correos, ver el
  avance de cada sobrino (unidades dominadas, última actividad, repasos
  pendientes), y activar o desactivar el tutor IA para cada uno.
- Al entrar por primera vez, cada estudiante elige desde dónde empieza («Estoy
  en 1.° año», «Estoy en 4.° año», «Ya terminé la secundaria»). Eso marca el
  punto de partida y el examen de ubicación que ya existe hace el resto.

### Detalles técnicos

- Google OpenID Connect con la biblioteca **Authlib**, y la sesión en una cookie
  firmada (`SessionMiddleware`, con `HttpOnly`, `Secure` y `SameSite=Lax`).
- Variables nuevas en `.env`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `SESSION_SECRET`, `BASE_URL` y `ADMIN_EMAIL`.
- **Tutor IA**: hoy usa una sola clave de OpenRouter. Con varias personas
  conviene un límite diario de consultas por cuenta, y que el administrador
  decida quién lo usa.

## 5. Despliegue en el VPS

- La app ya tiene `Dockerfile` y `docker-compose.yml` y escucha solo en
  `127.0.0.1:8090`. En el servidor falta:
  1. un registro DNS `A` del subdominio apuntando al VPS;
  2. un proxy inverso con HTTPS (Caddy saca el certificado solo; si el VPS ya
     usa Nginx o Traefik, se agrega un sitio ahí);
  3. uvicorn con `--proxy-headers` para que sepa que llega por HTTPS;
  4. el `.env` con las claves, creado a mano en el servidor y fuera del
     repositorio;
  5. una copia de seguridad diaria de `data/` (las bases SQLite) con
     `sqlite3 .backup`.
- En Google Cloud Console: crear un proyecto, la pantalla de consentimiento
  OAuth y un cliente «Aplicación web», con el origen `https://<subdominio>` y la
  URI de redirección `https://<subdominio>/auth/google/callback`.

## 6. Orden de trabajo sugerido

1. Cuentas con Google, bases por usuario y panel de familia, con tests. En local
   funciona sin Google.
2. Despliegue en el VPS (requiere el subdominio y el cliente OAuth).
3. Nuevos niveles y ramas en `mapa.yml`, y los tres widgets nuevos (geometría,
   recta numérica y estadística).
4. Unidades del ciclo básico, empezando por los ejes que los sobrinos van a ver
   primero: números y geometría.
5. Unidades del ciclo orientado.
6. Revisión de las unidades actuales que bajan al nivel de secundaria
   (lenguaje y prerrequisitos).
