# Cómo escribir el temario

El temario son archivos YAML en esta carpeta:

- `mapa.yml`: el **mapa de prerrequisitos**. Lista todas las unidades, de nivelación a ML avanzado, con qué necesita cada una. Es lo que ordena el recorrido.
- `<id>.yml`: el **contenido** de una unidad (teoría, test, ejercicios). Una unidad del mapa tiene contenido cuando su línea dice `archivo: <id>.yml`.

Antes de dar por terminado un cambio, corré los tests: validan el mapa, cada unidad y **todos** los ejercicios con muchas semillas.

```bash
.venv/bin/python -m pytest -q
```

Para ver un resumen del mapa (orden, unidades con y sin contenido):

```bash
.venv/bin/python -m app.mapa
```

## El mapa (`mapa.yml`)

Cada unidad es una línea:

```yaml
- {id: funcion_lineal, nombre: "Función lineal y pendiente", nivel: 0, rama: nivelacion, requiere: [funciones], archivo: funcion_lineal.yml}
```

- `requiere`: solo los prerrequisitos **directos**. Si `B` requiere `A` y `C` requiere `B`, `C` no tiene que repetir `A` (el validador lo marca como «sobra»).
- Un prerrequisito no puede ser de un nivel mayor que la unidad, y no puede haber ciclos.
- `archivo` es opcional: sin archivo, la unidad aparece en el mapa y se puede marcar como sabida a mano.

## Una unidad (`<id>.yml`)

`probabilidad_condicional.yml` y `fracciones.yml` sirven de modelo. Campos:

| Campo | Qué es |
|---|---|
| `id`, `titulo` | El `id` tiene que coincidir con el del mapa. |
| `objetivos` | Lista de lo que la persona va a poder hacer. |
| `intuicion` | La idea con palabras simples, antes de cualquier fórmula. |
| `bloques` | La teoría: fórmulas explicadas, ejemplos paso a paso, gráficos interactivos (ver abajo). |
| `ejemplo_vida`, `ejemplo_empresa` | `{titulo, texto, calculo}`: un ejemplo cotidiano y uno de trabajo. |
| `errores_comunes` | Lista de `{error, correccion}`. |
| `resumen` | Lista corta de ideas para repasar. |
| `items_opcion_multiple` | El test. Cada opción incorrecta debería tener un `por_que` que explique el error. |
| `ejercicios` | Práctica con números al azar y corrección automática. |
| `ejercicios_papel` | Ejercicios para resolver en papel y mandar una foto. |

Los tests exigen, por unidad, al menos: un `ejemplo_resuelto`, un bloque visual, 4 preguntas de opción múltiple (cada una con algún `por_que`), 2 ejercicios y 2 errores comunes.

### Bloques de teoría

| `tipo` | Para qué | Campos principales |
|---|---|---|
| `texto` | Explicación libre | `titulo`, `texto` |
| `formula` | Una fórmula explicada parte por parte, con colores | `latex`, `lectura`, `partes: [{simbolo, color, significado}]`, `cuando` |
| `ejemplo_resuelto` | Paso a paso, se revela de a un paso | `enunciado`, `pasos: [{texto, formula, por_que}]`, `resultado` |
| `tabla` | Tablas de propiedades o de datos | `columnas`, `filas`, `nota` |
| `grafico` | Funciones con controles deslizantes y animación | `funciones: [{expr, etiqueta}]`, `parametros: [{nombre, etiqueta, min, max, paso, valor}]`, `animar`, `recorrer`, `puntos`, `formula`, `x`, `y`, `ejes: ['tiempo (h)', 'costo']`, `region`, `verticales` (detalle abajo) |
| `vectores` | Flechas en el plano y matrices como transformación | `modo: suma / escalar / punto / norma / combinacion / proyeccion / transformacion`, `u`, `v`, `k`, `m`, `matriz: [[a, b], [c, d]]`, `x`, `distancia` (en `norma`), `objetivo: [x, y]` (en `combinacion`), `autovectores`, `simetrica`, `circulo` (en `transformacion`), `rango`, `paso`, `numpy: true` (muestra la misma cuenta en NumPy, en vivo) |
| `campo` | Funciones de dos variables: mapa de curvas de nivel y superficie 3D | `expr` (en `x`, `y` y los parámetros), `x`, `y`, `z`, `niveles`, `vista3d`, `punto`, `gradiente`, `direccion`, `corte`, `restriccion`, `region`, `descenso`, `nube`, `ejes`, `nombre`, `parametros`, `animar`, `formula` (detalle abajo) |
| `datos` | Datos de ejemplo con un modelo de ML encima: frontera lineal (logística o SVM), k vecinos, k-means, un corte de árbol, un polinomio que se ajusta o PCA | `datos`, `modelo: {tipo, ...}`, `parametros`, `panel`, `clases`, `formula` (detalle abajo) |
| `distribucion` | Barras de una distribución discreta, con media y desvío | `termino` (en `k` y los parámetros), `desde`, `hasta`, `parametros`, `animar`, `acumulada` (marca $P(X \le c)$), `media`, `normal: true` (superpone la normal con la misma media y desvío), `formula` |
| `codigo` | Un programa de Python que se ejecuta **paso a paso** (línea actual, variables de cada función, lo impreso) y se puede editar y correr en el navegador | `codigo`, `texto`, `consigna`, `paso_a_paso: false` (solo mostrar y ejecutar, para Matplotlib o programas largos), `muestra_error: true` (el programa termina en un error a propósito), `editable: false` |
| `fraccion` | Barra, círculo o cuadrícula de 100 | `modo: barra / circulo / cuadricula`, `numerador`, `denominador`, `porcentaje`, `de` |
| `venn` | Diagrama de Venn con regiones y condicionales | `total`, `a`, `b`, `ab`, `etiquetas`, `regiones`, `inicial`, `editable` |
| `recta` | Inecuaciones en la recta numérica, o una recta numérica con puntos que se arrastran | Inecuación: `min`, `max`, `valor`, `operador`, `prueba`. Recta numérica: `min`, `max`, `marcas`, `division`, `puntos: [{x, etiqueta, color, abajo}]`, `saltos` y `segmentos: [{desde, hasta, etiqueta, color, abierto}]`, `distancia: {desde, hasta}` (calcula `[[dist]]`), `zoom: {objetivo, nivel}` (acercar de a un decimal; calcula `[[izq]]` y `[[der]]`), `parametros`, `formula` |
| `geometria` | Construcciones con puntos que se arrastran: polígonos, rectas, circunferencias, ángulos y movimientos | `puntos: [{id, x, y}]` (el id con mayúscula), `figuras` (detalle abajo), `x`, `y`, `alto`, `unidad`, `parametros`, `formula` |
| `estadistica` | Datos en una recta, diagrama de caja, histograma, barras, dispersión o un experimento al azar repetido | `modo: puntos / caja / histograma / barras / dispersion / azar` (detalle abajo), `formula` |
| `sumatoria` | Barras que se van sumando | `termino` (en `k`), `latex`, `desde`, `hasta`, `max` |
| `arbol` | Árbol de probabilidades | `ramas: [{etiqueta, p, hijos: [{etiqueta, p}]}]`, `marcadas` |
| `convolucion` | Una imagen, un núcleo y el mapa de salida; se toca una celda de la salida para ver su cuenta, o «Recorrer» la barre entera | `imagen` (`cruz`, `cuadrado`, `diagonal`, `siete`, `borde`, o una lista de filas de dígitos como `'00110'`, hasta 12 × 12), `nucleo` (`identidad`, `desenfoque`, `bordes_verticales`, `bordes_horizontales`, `realce`, `laplaciano`, `diagonal`, o una matriz cuadrada con números o parámetros), `nucleos: [...]` + `cual` (elegir uno con un deslizador), `relleno`, `paso`, `relu: true`, `modo: maxpool / promedio` (con `tam`), `parametros`, `formula` (detalle abajo) |
| `calor` | Mapa de calor de pesos de atención: cada fila es la softmax de sus puntajes | `filas`, `columnas`, `consultas` y `claves` (vectores; los puntajes son $\mathbf{q}\cdot\mathbf{k}/\sqrt{d}$, o sin dividir con `escalar: false`) o `matriz` (los puntajes directos), `valores` (calcula la salida de la fila elegida), `softmax: false` (muestra los puntajes crudos), `temperatura`, `mascara: causal`, `fila_inicial`, `parametros`, `formula` |
| `grafo` | Grafo de cómputo: el valor de cada nodo hacia adelante y el gradiente que se propaga hacia atrás, nodo por nodo | `nodos: [{id, x, y, valor}]` para las hojas y `[{id, x, y, op, entradas}]` para las operaciones (`suma`, `resta`, `mul`, `div`, `neg`, `cuadrado`, `pot` con `exponente`, `exp`, `ln`, `tanh`, `relu`, `sigmoide`), en orden (cada nodo después de sus entradas), `etiqueta`, `constante: true` (una hoja que no se lista al final), `salida` (por defecto, el último nodo), `chequeo: true` (compara con la derivada numérica), `parametros`, `formula` (detalle abajo) |

Todos aceptan `titulo`, `texto` (antes del widget) y `consigna` (qué probar). **La `consigna` no usa plantillas**: un `[[c]]` se vería tal cual. La `explicacion` (debajo de la fórmula) sí usa plantillas; en `geometria`, `recta` y `estadistica` acepta además **negrita** y `$fórmulas$`, y en los demás bloques se muestra como texto plano.

**Fórmulas largas.** Una fórmula en bloque (o la `formula` de un gráfico) que no entra en el ancho disponible se parte sola en renglones en cada `\qquad` de primer nivel (fuera de llaves y de entornos como `pmatrix`; dentro de un `gathered` sí). Separá con `\qquad` las partes que se pueden leer por separado y la fórmula se va a ver bien también en un celular; lo que no se pueda partir se desplaza de costado.

**Colores en fórmulas.** `\ca{...}`, `\cb{...}`, `\cc{...}` y `\cd{...}` pintan una parte de la fórmula; en `partes`, `color: a` (o `b`, `c`, `d`) pinta el renglón que la explica del mismo color.

**Gráficos.** Las expresiones usan `x`, los parámetros, `^` para potencias y las funciones `sqrt`, `abs`, `exp`, `ln`, `log(x, base)`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan` (en radianes), `floor`, `factorial`, `phi` (la acumulada de la normal estándar, $\Phi(z)$), etc. En el navegador no hay `a if c else b`: armá la cuenta con `max`, `min` o `abs`. Un parámetro no se puede llamar `e` ni `pi`: el navegador los lee como las constantes y el gráfico saldría mal (el temario no carga si pasa). En `formula`, `puntos[].etiqueta` y similares se usan las mismas plantillas que en los ejercicios (`[[m]]`, `[[b|signo]]`, `[[= (c - b)/a | 2]]`).

**Extras de los gráficos** (para cálculo). Las expresiones de estos campos usan los parámetros del gráfico; `funcion` es el índice de la curva (0 la primera):

- `tangente: {funcion: 0, en: 'a'}` dibuja la recta tangente en `x = a`. Con `h: 'h'` dibuja la **secante** entre `a` y `a + h` (animá `h` hacia 0 para ver cómo se vuelve tangente). Calcula `[[pendiente]]` y `[[fa]]`.
- `area: {funcion: 0, desde: 'a', hasta: 'b'}` sombrea el área con signo y calcula `[[area]]`.
- `rectangulos: {funcion: 0, desde: '0', hasta: '3', n: 'n', punto: izquierda}` dibuja una suma de Riemann (`punto`: `izquierda`, `medio` o `derecha`) y calcula `[[suma]]`.
- `muestras: {funcion: 0, desde: '-1', hasta: '3', n: 'n'}` marca los `n` puntos de `np.linspace(desde, hasta, n)` sobre la curva, unidos con segmentos como `plt.plot`, y calcula `[[separacion]]`.
- `puntos: [{x, y, etiqueta, hueco: true}]` dibuja un punto vacío (un agujero, para límites, o una reconstrucción al lado del dato original).
- `residuos: true` (con `puntos`) une cada punto con la primera curva mediante un segmento vertical: el error del modelo en ese dato.
- Cada curva acepta `desde` y `hasta` (expresiones) para dibujarse solo en un tramo, por ejemplo una cuerda entre `a` y `b`.
- Cada curva acepta `punteada: true` (por ejemplo, una asíntota o una función de referencia) y `discontinua: true`: no une los saltos verticales, para `floor` o funciones por partes (con `puntos` y `hueco: true` se marcan los extremos abiertos).
- `verticales: [{x: 2, etiqueta: 'x = 2'}]` dibuja rectas verticales punteadas (asíntotas verticales, un valor que se excluye del dominio).
- `region: ['y <= 2*x + 1', 'x + y <= 6']` sombrea los puntos que cumplen **todas** las desigualdades (en `x`, `y` y los parámetros; `<`, `<=`, `>` o `>=`): semiplanos y regiones factibles de inecuaciones con dos variables.

**El bloque `campo`** dibuja $f(x, y)$ como mapa de curvas de nivel (y, con `vista3d: true`, como superficie que se puede girar; `z: [min, max]` fija la altura). Todo lo que sigue es opcional y usa expresiones con los parámetros:

- `punto: {x, y}` marca un punto (se arrastra si `x` e `y` son parámetros) y calcula `[[px]]`, `[[py]]`, `[[f]]`, `[[fx]]`, `[[fy]]`, `[[norma]]`, `[[fxx]]`, `[[fxy]]`, `[[fyy]]` y `[[det]]` (del hessiano).
- `gradiente: {escala: 0.5, negativo: true}` dibuja $\nabla f$ (o $-\nabla f$) en el punto; `direccion: 'theta'` (en grados) dibuja $\mathbf{u}$ y calcula `[[dir]]`, la derivada direccional; `corte: x` o `y` dibuja el corte por el punto.
- `restriccion: 'x^2 + y^2 - 5'` dibuja la curva $g = 0$ y, con `punto`, calcula `[[gx]]` y `[[gy]]` (y dibuja $\nabla g$ si hay `gradiente`): para Lagrange.
- `region: {x: [a, b], y: [c, d], n: 'n'}` sombrea un rectángulo con prismas y calcula `[[integral]]`.
- `descenso:` un camino o una lista, cada uno con `inicio: [x, y]`, `eta`, `pasos`, `metodo` (`gd`, `sgd`, `momentum` o `adam`), `beta`, `ruido` (para `sgd`) y `etiqueta` (aparece en la leyenda). Calcula `[[xf]]`, `[[yf]]`, `[[ff]]` y `[[pasos]]` del primero; `[[xf2]]`, `[[ff2]]`, etc. de los siguientes. Si un camino diverge, `[[ff]]` se muestra como «—». Los colores de los caminos van en orden: naranja, violeta, verde, azul.
- `nube: {n, rho, sx, sy, mx, my, recta: true, medias: false}` agrega una muestra normal bivariada (con o sin `expr`) y calcula `[[cov]]`, `[[corr]]`, `[[pendiente]]`, `[[media_x]]`, `[[media_y]]`, `[[var_x]]` y `[[var_y]]`. Con `nube` o `metodo: sgd` aparece el botón «Otra muestra al azar».
- `ejes: ['w', 'b']` cambia los nombres de los ejes y `nombre: 'ECM'` el de la función en la lectura del puntero.

**El bloque `datos`** dibuja puntos generados al azar (con semilla fija: se ven igual cada vez) y un modelo encima. Con `panel: true` agrega un gráfico al costado que depende del modelo.

- `datos: {grupos: [{n, mx, my, sx, sy, rho, clase}], prueba: 0.3, semilla}`: nubes normales; `clase` es 0 o 1 (o se omite, para k-means y PCA). Con `prueba`, esa fracción de los puntos queda como datos de prueba (huecos): el modelo no los usa para aprender. También se pueden dar `puntos: [[x, y, clase], ...]`.
- Para `polinomio` los datos son de una variable: `datos: {funcion: 'sin(x)', n: 12, n_prueba: 30, ruido: 0.3, desde, hasta}`.
- El botón «Otra muestra al azar» sortea otros datos (`azar: false` lo oculta).

| `modelo.tipo` | Opciones | Calcula | `panel: true` |
|---|---|---|---|
| `lineal` | `w: ['w1', 'w2']`, `b`, `umbral`, `probabilidad: false` (colores sin degradé), `margen: true` (las rectas $\mathbf{w}\cdot\mathbf{x} + b = \pm 1$), `vector: true` (dibuja $\mathbf{w}$), `ajustar: logistica` o `svm` (botón que entrena con descenso por gradiente y mueve los deslizadores), `lambda` | `exactitud`, `perdida` (entropía cruzada), `vp`, `fp`, `vn`, `fn`, `precision`, `exhaustividad`, `f1`, `tfp`, `errores`, `n`, `bisagra`, `violaciones`, `norma_w`, `margen`, `exactitud_prueba`, `perdida_prueba` | curva ROC y `auc` |
| `knn` | `k`, `consulta: ['qx', 'qy']` (un punto que se arrastra, con sus vecinos) | `exactitud` (entrenamiento), `exactitud_prueba`, `votos`, `votos0`, `prediccion`, `radio` | exactitud según `k` |
| `kmeans` | `k`, `inicio: [[x, y], ...]` (centros iniciales fijos) | `inercia`, `iteracion`, `cambios`; botones para avanzar de a medio paso | inercia según `k` (codo) |
| `corte` | `eje: x` o `y`, `valor`, `criterio: gini` o `entropia` | `izq_n`, `izq_0`, `izq_1`, `der_n`, `der_0`, `der_1`, `imp_padre`, `imp_izq`, `imp_der`, `imp_hijos`, `ganancia`, `exactitud` | ganancia según el corte, `mejor_valor`, `ganancia_max` |
| `polinomio` | `grado`, `lambda` (ridge), `verdad: true` (la función verdadera punteada), `residuos: true`, `max_grado`, `pliegues` (validación cruzada con ese $k$; el dato $i$ va al pliegue $i \bmod k$), `pliegue` (de 1 a $k$: ese pliegue queda afuera, se pinta de otro color y el polinomio dibujado se ajusta sin él; 0 = ninguno) | `ecm`, `ecm_prueba`, `norma` (de los coeficientes), `grado`, `n`; con `pliegues`: `ecm_cv`, `ecm_pliegue`, `ecm_resto`, `n_pliegue` | error de entrenamiento y de prueba según el grado (y de validación cruzada, con `pliegues`) |
| `pca` | `angulo` (en grados), `optimo: true` (la mejor dirección punteada), `proyecciones: false` | `varianza`, `varianza_total`, `proporcion`, `varianza_max`, `varianza_min`, `angulo_optimo`, `error`, `media_x`, `media_y`, `cov`, `var_x`, `var_y` | varianza según el ángulo |
| `ninguno` | — | — | — |

En clasificación, la clase 0 es azul y redonda, y la clase 1 naranja y cuadrada (`clases: ['sano', 'enfermo']` cambia los nombres de la leyenda). Los puntos mal clasificados llevan un anillo.

El bloque `distribucion` calcula `[[media]]`, `[[varianza]]`, `[[desvio]]`, `[[total]]` y `[[acum]]` para usar en su `formula`.

**Redes neuronales en el bloque `datos`.** Además de `grupos` y `puntos`, `datos: {forma: xor / circulos / espiral / lunas, n, ruido, prueba, semilla}` genera dos clases que una recta no separa. Con `modelo: {tipo: red}` se entrena una red en vivo, con los botones «Entrenar», «Un paso» y «Pesos iniciales nuevos»:

| Opción | Qué es |
|---|---|
| `ocultas` | Neuronas por capa oculta (1 a 16). |
| `capas` | Capas ocultas (1 o 2). |
| `activacion` | `relu`, `tanh`, `sigmoide` o `lineal`, o una expresión que dé 0 a 3 (en ese orden: lineal, relu, tanh, sigmoide) para elegirla con un deslizador. |
| `tasa`, `optimizador` | La tasa de aprendizaje y `adam` (por defecto) o `gd` (descenso simple). |
| `lambda` | Decaimiento de pesos (L2). |
| `lote` | Tamaño del mini-lote; 0 usa todos los datos en cada paso. |
| `escala_inicial` | Multiplica los pesos iniciales (para ver qué pasa con pesos muy chicos o muy grandes). |
| `pasos`, `pasos_por_cuadro` | Cuántos pasos entrena y cada cuántos redibuja. |
| `neuronas: true` | Con una sola capa oculta, dibuja la recta donde cambia cada neurona. |

Calcula `perdida`, `exactitud`, `perdida_prueba`, `exactitud_prueba` (con `prueba` en los datos), `paso`, `parametros` y `norma_w`; con `panel: true` dibuja las curvas de pérdida. En el modelo `lineal`, `ajustar: perceptron` agrega un botón que entrena con la regla del perceptrón (corrige solo con los puntos mal clasificados).

El bloque `convolucion` calcula `[[alto]]`, `[[ancho]]`, `[[fila]]`, `[[columna]]` y `[[salida]]` (la celda elegida); su fórmula muestra sola la suma de productos de esa celda. El bloque `grafo` calcula `[[valor_<id>]]` y `[[grad_<id>]]` para cada nodo.

**El bloque `geometria`.** Cada punto es `{id, x, y}`, con expresiones en los parámetros; un punto cuyos `x` e `y` son dos parámetros distintos se arrastra con el mouse o el dedo (`mover: false` lo deja fijo y se usa el deslizador). La vista va de `x: [-1, 10]` a `y: [-1, 7]` si no se indica otra cosa. Las figuras se dibujan en orden y solo pueden usar puntos definidos antes; casi todas aceptan `color: a / b / c / d`:

| `tipo` | Campos |
|---|---|
| `poligono` | `vertices: [A, B, C, ...]`, `relleno: false`; calcula los ángulos interiores |
| `segmento` | `de`, `a`, `medida: true` (escribe la longitud), `punteado: true` |
| `vector` | `de`, `a` |
| `recta`, `semirrecta` | `por: [A, B]`; `desde`, `hacia` |
| `paralela`, `perpendicular` | `a: [P, Q]` (la recta de referencia), `por: R` |
| `mediatriz` | `de: [A, B]` |
| `bisectriz`, `angulo` | `vertices: [B, A, C]` es el ángulo en `A`. El ángulo acepta `radio` (en píxeles), `medida: false` y `orientado: true` (medido en sentido antihorario de 0° a 360°, para la circunferencia trigonométrica) |
| `circulo` | `centro` y `radio` (expresión) o `pasa: P`; `relleno: true` |
| `cuadrado` | `lado: [A, B]`, `afuera: C` (del lado opuesto a `C`), `area: false` |
| `punto_medio` | `id: M`, `de: [A, B]`: define un punto nuevo que las figuras siguientes pueden usar |
| `imagen` | `de: [A, B, C]` y una de `traslacion: [dx, dy]`, `rotacion: {centro, angulo}`, `simetria: {eje: [P, Q]}` o `{centro: O}`, `homotecia: {centro, razon}`; `sufijo` (por defecto `p`: la imagen de `A` es `Ap`), `guias: true`, `poligono: false` |

En `formula` y `explicacion` se pueden usar `A_x` y `A_y` (coordenadas), `d_AB` (distancia entre dos puntos), `ang_BAC` (el ángulo en `A` de cada `angulo` y de cada vértice de un polígono, en grados) y `radio_O` (el radio del círculo de centro `O`).

**El bloque `estadistica`.** Según `modo`:

- `puntos`, `caja` e `histograma`: `datos: [...]`, `x: [min, max]`, `paso`, `editable: true` (arrastrar, agregar y sacar datos), `marcar: [media, mediana, moda, desvio, cuartiles]`, `ancho` y `desde` (los intervalos del histograma), `unidad`. Calculan `n`, `suma`, `media`, `mediana`, `moda` (solo si hay una sola; si no, `cant_modas` dice cuántas), `minimo`, `maximo`, `rango`, `q1`, `q3`, `riq`, `varianza` y `desvio`. Los cuartiles son las medianas de cada mitad, **sin la mediana** cuando $n$ es impar (como se enseña en la escuela), y la varianza divide por $n$.
- `barras`: `categorias`, `frecuencias` (expresiones, para moverlas con parámetros), `porcentajes: true`, `circular: true` (gráfico de torta).
- `dispersion`: `puntos: [[x, y], ...]`, `x`, `y`, `ejes: ['horas', 'nota']`, `editable`, `recta: true` (la recta de cuadrados mínimos), `residuos: true`, `prediccion: 'h'` (marca el valor que predice la recta en `x = h`), `parametros`. Calcula `m`, `b`, `r`, `cov`, `media_x`, `media_y` y `pred`.
- `azar`: `experimento: moneda / dado / dos_dados / bolsa` (con `bolsa: [{nombre, cantidad}]`) y `suceso: [...]` (los resultados que cuentan como éxito). Repite el experimento y dibuja la frecuencia relativa; calcula `n`, `exitos`, `fr` y `p` (la probabilidad teórica).

**Etiquetas de los deslizadores.** `'n (intentos)'` muestra $n$ como fórmula y «(intentos)» como texto. Todo lo que no tenga esa forma se dibuja como fórmula: `'éxitos'` o `'β del momentum'` se ven en cursiva y sin espacios. Escribí siempre `símbolo (aclaración)`.

### Código Python

- **En cualquier texto**: `` `x = 1` `` es código en línea, y un bloque entre ` ```python ` y ` ``` ` se muestra coloreado (también en enunciados de ejercicios).
- **El bloque `codigo` se ejecuta al cargar el temario** (con el Python del servidor) para armar el paso a paso: si el programa falla sin `muestra_error: true`, si declara `muestra_error: true` y no falla, o si supera los 400 pasos, la unidad no carga. Así un programa del temario nunca muestra un resultado equivocado. Con `paso_a_paso: false` no se ejecuta en el servidor (por eso los gráficos de Matplotlib van así). Para no pasar de 400 pasos, **no recorras datos con un `for`: vectorizá con NumPy** (un bucle sobre 1000 valores ya no entra). En el servidor no hay SciPy: para la normal usá `statistics.NormalDist`.
- **El editor** corre Python en el navegador con [Pyodide](https://pyodide.org) (incluye NumPy y Matplotlib, que se descargan la primera vez). Los gráficos aparecen como imágenes; un programa que tarda más de 15 segundos se corta.

## Ejercicios con números al azar

```yaml
- id: fl-raiz
  enunciado: '¿En qué valor de $x$ corta el eje x la recta $y = [[m|coef]]x [[b|signo]]$?'
  parametros:
    m: {valores: [-5, -4, -2, -1, 1, 2, 4, 5]}
    r: {min: -6, max: 6, paso: 0.5, excluir: [0]}
  derivados:
    b: -m * r
  condicion: den(b) == 1
  respuestas:
    - {nombre: x, etiqueta: '$x$', expr: r}
  pistas:
    - 'Cortar el eje x significa $y = 0$.'
  solucion:
    - texto: Igualo a cero.
      formula: '[[m|coef]]x [[b|signo]] = 0'
  paso_clave: 'La raíz es la solución de $mx + b = 0$.'
```

- **`parametros`**: `{min, max, paso, excluir}`, `{valores: [...]}` (también textos) o un valor fijo.
- **`derivados`**: se calculan en orden a partir de los parámetros.
- **`condicion`**: si no se cumple, se vuelve a sortear.
- **Conviene generar desde la respuesta**: elegí primero la solución (`r`) y construí el enunciado a partir de ella. Así los números quedan lindos.
- **`respuestas`**: `formato` puede ser `numero` (por defecto: acepta 0,75 · 0.75 · 3/4 · 75 % y redondeos con 2 decimales o más), `entero`, `fraccion_irreducible`, `porcentaje` (la `expr` es la proporción: 0,25 para 25 %) u `opcion` (con `opciones: [...]`).
- **`sin_orden: true`**: las respuestas se pueden escribir en cualquier orden (por ejemplo, las dos raíces).
- **`ejecutar: true`** (ejercicios de programación): el test corre el bloque ` ```python ` del enunciado con 40 semillas y compara las últimas líneas que imprime con las respuestas, en orden (una línea por respuesta). Así se garantiza que la respuesta es lo que de verdad imprime el programa.

Las cuentas son exactas (fracciones) y se pueden usar `sqrt`, `raiz(x, n)`, `abs`, `log(x, base)`, `ln`, `exp`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan` (en radianes), `round`, `floor`, `ceil`, `gcd`, `lcm`, `%` (resto), `//` (división entera), `comb`, `perm`, `factorial`, `min`, `max`, `num`, `den`, `pi`, `e`, comparaciones, `and`/`or`/`not` y `a if condición else b`.

### Plantillas

| Escribís | Con `b = -3` se ve | Para |
|---|---|---|
| `[[b]]` | `-3` | Un valor |
| `[[= 2*b + 1]]` | `-5` | Una cuenta |
| `[[b\|signo]]` | `- 3` | Escribir `x [[b\|signo]]` → «x - 3» |
| `[[b\|coef]]` | `-3` (y nada si es 1, `-` si es −1) | Coeficientes: `[[a\|coef]]x` |
| `[[b\|scoef]]` | `- 3` (y `+ ` si es 1) | Coeficiente con signo: `[[a\|coef]]x [[b\|scoef]]y` |
| `[[b\|abs]]` | `3` | Valor absoluto |
| `[[= 3/4 \| frac]]` / `tfrac` | `3/4` / `\frac{3}{4}` | Fracciones |
| `[[= 0.25 \| pct]]` | `25 %` | Porcentajes |
| `[[= 1/3 \| 2]]` | `0,33` | Decimales fijos |
| `[[= 2.50 \| exacto]]` | `2,5` | El valor sin redondear y sin ceros de más (hasta 12 decimales) |

## Reglas de YAML que evitan errores silenciosos

1. **Dentro de `{...}` poné entre comillas simples cualquier texto con comas**: `{id: a, texto: '0,75', por_que: 'Sumaste, no restaste.'}`. Sin comillas, YAML corta el texto en la coma. El validador detecta el caso más común (valores vacíos), pero no todos.
2. **Comillas simples si el texto tiene `: `** (dos puntos y espacio), empieza con `[[`, `*`, `'` o `{`, o contiene `#`.
3. **Dentro de comillas simples, un apóstrofo se escribe doble**: `'it''s'`.
4. **No uses `$` para plata**: el signo `$` abre fórmulas. Escribí «pesos».
5. **Intervalos con punto y coma**: `$(3;\ 5)$`, porque la coma es decimal (`0,75`).
6. **LaTeX dentro de una expresión de texto** (`'...' if c == 0 else ...`): usá cadenas crudas `r'p \\wedge q'` entre comillas dobles de YAML.
7. Las tablas de Markdown no se dibujan; para una tabla dentro de un enunciado usá `$$\begin{array}...\end{array}$$`.
8. **Listas de Python en ejercicios**: `[[[a]], [[b]]]` funciona (el primer corchete es de la lista), pero una lista anidada sin plantillas, como `[[1, 2], [3, 4]]`, se confunde con una plantilla: escribila `[ [1, 2], [3, 4] ]` o armala con `reshape`. En los bloques `codigo` no hay plantillas y se escribe normal.
   Lo mismo si una plantilla va después de un corchete doble: `[[1, [[a]]], ...]` falla; escribilo `[ [1, [[a]]], [1, [[b]]] ]`.
9. **En `objetivos` y `resumen`, comillas si hay `: `**: `- Usar propiedades: det(AB)…` sin comillas YAML lo lee como un objeto (el validador ahora lo rechaza).
10. **Números con decimales dentro del código de un enunciado**: `[[eta]]` con `eta = 0.1` se ve `0,1`, que en Python es una tupla. Usá enteros (`eta = [[k]] / 4`) o escribí el decimal fijo en el código (`eta = 0.1`).
11. **`[[= x | 4]]` deja ceros a la derecha** (`0,5000`). Para «hasta 4 decimales» usá `[[= round(x, 4)]]`.
12. **Ejercicios con `ejecutar: true`**: cada respuesta corresponde, en orden, a una línea que imprime el programa. Si una respuesta no se imprime, la prueba falla.
13. **Las expresiones ya son exactas**: `2/m` o `x0*64/100` son fracciones exactas; no hace falta (ni existe) `Fraction(...)`.
