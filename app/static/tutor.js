/* Tutor de matemática: fórmulas, paso a paso y widgets interactivos.
 * Sin dependencias salvo KaTeX (opcional: sin él las fórmulas se ven como texto). */
(function () {
  "use strict";

  var SVG = "http://www.w3.org/2000/svg";
  var reducirMovimiento = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------ utilidades */

  function el(tag, attrs, parent, texto) {
    var nodo = tag.indexOf("svg:") === 0 ? document.createElementNS(SVG, tag.slice(4)) : document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] !== undefined && attrs[k] !== null) nodo.setAttribute(k, attrs[k]); });
    if (texto !== undefined) nodo.textContent = texto;
    if (parent) parent.appendChild(nodo);
    return nodo;
  }

  function fmt(v, dec) {
    if (typeof v !== "number" || !isFinite(v)) return "—";
    var d = dec === undefined ? 4 : dec;
    var s = (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d);
    if (dec === undefined && s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, "");
    if (s === "-0") s = "0";
    return s.replace(".", ",");
  }

  function texComa(s) { return String(s).replace(/(\d),(\d)/g, "$1{,}$2"); }

  var MACROS = {
    "\\ca": "\\htmlClass{ca}{#1}",
    "\\cb": "\\htmlClass{cb}{#1}",
    "\\cc": "\\htmlClass{cc}{#1}",
    "\\cd": "\\htmlClass{cd}{#1}"
  };
  var OPCIONES_KATEX = {
    throwOnError: false,
    macros: MACROS,
    trust: function (ctx) { return ctx.command === "\\htmlClass"; },
    strict: false
  };

  function tex(nodo, latex, display) {
    if (window.katex) {
      var op = Object.assign({}, OPCIONES_KATEX, { displayMode: !!display });
      window.katex.render(texComa(latex), nodo, op);
      // Más ancha que su caja: se parte en renglones (ver partirEnRenglones).
      if (display && nodo.clientWidth && nodo.scrollWidth > nodo.clientWidth + 1) {
        var partida = partirEnRenglones(latex);
        if (partida) window.katex.render(texComa(partida), nodo, op);
      }
    } else {
      nodo.textContent = latex;
    }
  }

  /* ------------------------------------- expresiones para graficar (x^2 + ...) */

  var FUNCIONES = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, abs: Math.abs,
    asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sqrt: Math.sqrt, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max,
    ln: Math.log,
    log: function (x, b) { return Math.log(x) / Math.log(b === undefined ? 10 : b); },
    raiz: function (x, n) { return x < 0 && n % 2 === 1 ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n); },
    round: function (x, n) { var f = Math.pow(10, n || 0); return Math.round(x * f) / f; },
    factorial: function (n) { var r = 1; for (var i = 2; i <= n; i++) r *= i; return r; },
    comb: function (n, k) { if (k < 0 || k > n) return 0; var r = 1; for (var i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; },
    perm: function (n, k) { var r = 1; for (var i = 0; i < k; i++) r *= n - i; return r; },
    phi: function (z) { return 0.5 * (1 + erf(z / Math.SQRT2)); },
    gcd: function (a, b) { a = Math.abs(Math.round(a)); b = Math.abs(Math.round(b)); while (b) { var r = a % b; a = b; b = r; } return a; },
    lcm: function (a, b) { var g = FUNCIONES.gcd(a, b); return g ? Math.abs(Math.round(a) * Math.round(b)) / g : 0; }
  };

  /* erf con precisión de máquina: serie de Taylor cerca de 0 y fracción continua
     de erfc en las colas (Abramowitz–Stegun no alcanza para compararla con Python). */
  function erf(x) {
    var s = x < 0 ? -1 : 1; x = Math.abs(x);
    if (x > 6) return s;
    if (x < 2.5) {
      var suma = 0, termino = x, n = 0;
      while (Math.abs(termino) > 1e-17 * Math.max(Math.abs(suma), 1e-300) || n < 3) {
        suma += termino / (2 * n + 1);
        n++;
        termino *= -x * x / n;
        if (n > 200) break;
      }
      return s * 2 / Math.sqrt(Math.PI) * suma;
    }
    var t = x;
    for (var k = 80; k >= 1; k--) t = x + (k / 2) / t;
    return s * (1 - Math.exp(-x * x) / Math.sqrt(Math.PI) / t);
  }
  var CONSTANTES = { pi: Math.PI, e: Math.E };

  function compilar(fuente) {
    var s = String(fuente).replace(/\*\*/g, "^");
    var i = 0;
    function espacio() { while (i < s.length && /\s/.test(s[i])) i++; }
    function ver(c) { espacio(); return s[i] === c; }
    function tomar(c) { if (ver(c)) { i++; return true; } return false; }
    /* Cada operación arma su propia clausura: con «var» dentro del bucle, todas
       compartirían las mismas variables y «a + b + c» se llamaría a sí misma. */
    function operar(op, izq, der) {
      if (op === "+") return function (e) { return izq(e) + der(e); };
      if (op === "-") return function (e) { return izq(e) - der(e); };
      if (op === "*") return function (e) { return izq(e) * der(e); };
      return function (e) { return izq(e) / der(e); };
    }
    function expr() {
      var izq = termino();
      for (;;) {
        if (tomar("+")) izq = operar("+", izq, termino());
        else if (tomar("-")) izq = operar("-", izq, termino());
        else return izq;
      }
    }
    function termino() {
      var izq = unario();
      for (;;) {
        if (tomar("*")) izq = operar("*", izq, unario());
        else if (tomar("/")) izq = operar("/", izq, unario());
        else return izq;
      }
    }
    function unario() {
      if (tomar("-")) { var u = unario(); return function (e) { return -u(e); }; }
      if (tomar("+")) return unario();
      return potencia();
    }
    function potencia() {
      var base = atomo();
      if (tomar("^")) { var exp = unario(); return function (e) { return Math.pow(base(e), exp(e)); }; }
      return base;
    }
    function atomo() {
      espacio();
      var m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (m) { i += m[0].length; var n = parseFloat(m[0]); return function () { return n; }; }
      m = /^[A-Za-z_][A-Za-z_0-9]*/.exec(s.slice(i));
      if (m) {
        var nombre = m[0]; i += nombre.length;
        if (tomar("(")) {
          var args = [];
          if (!ver(")")) { do { args.push(expr()); } while (tomar(",")); }
          if (!tomar(")")) throw new Error("Falta ) en " + fuente);
          var f = FUNCIONES[nombre];
          if (!f) throw new Error("Función desconocida: " + nombre);
          return function (e) { return f.apply(null, args.map(function (a) { return a(e); })); };
        }
        if (nombre in CONSTANTES) { var k = CONSTANTES[nombre]; return function () { return k; }; }
        return function (e) { return e[nombre]; };
      }
      if (tomar("(")) { var adentro = expr(); if (!tomar(")")) throw new Error("Falta )"); return adentro; }
      throw new Error("No entiendo: " + s.slice(i));
    }
    var resultado = expr();
    espacio();
    if (i < s.length) throw new Error("Sobra texto: " + s.slice(i));
    return resultado;
  }

  /* Plantillas como en el YAML: [[m]], [[b|signo]], [[a|coef]], [[= 2*a]]. */
  function plantilla(texto, valores) {
    return String(texto || "").replace(/\[\[(.+?)\]\]/g, function (_, adentro) {
      var partes = adentro.split("|");
      var cuerpo = partes[0].trim();
      var formato = (partes[1] || "").trim();
      var v = cuerpo.charAt(0) === "=" ? compilar(cuerpo.slice(1))(valores) : valores[cuerpo];
      if (formato === "signo") return v < 0 ? "- " + fmt(-v) : "+ " + fmt(v);
      if (formato === "coef") return v === 1 ? "" : v === -1 ? "-" : fmt(v);
      if (formato === "scoef") return (v < 0 ? "- " : "+ ") + (Math.abs(v) === 1 ? "" : fmt(Math.abs(v)));
      if (formato === "abs") return fmt(Math.abs(v));
      if (formato === "exacto") { var s = fmt(v, 12); return s.indexOf(",") >= 0 ? s.replace(/0+$/, "").replace(/,$/, "") : s; }
      if (/^\d$/.test(formato)) return fmt(v, +formato);
      return fmt(v);
    });
  }

  /* Un nombre corto: como fórmula si es matemática («f(x)», «σ / √B»), como texto si tiene
     palabras («error total», «densidad f»); en el texto, las letras sueltas van en cursiva. */
  function rotulo(nodo, texto) {
    var s = String(texto);
    var sinComandos = s.replace(/\\[A-Za-z]+/g, " ");
    if (/\\text/.test(s) || !/[A-Za-zÁÉÍÓÚáéíóúñÑü]{3,}/.test(sinComandos)) { tex(nodo, s, false); return; }
    s.split(/(\s+)/).forEach(function (t) {
      if (/^[A-Za-zα-ωΑ-Ω]$/.test(t)) el("i", null, nodo, t);
      else nodo.appendChild(document.createTextNode(t));
    });
  }

  function pasoBonito(rango) {
    var bruto = rango / 10;
    var exp = Math.pow(10, Math.floor(Math.log10(bruto)));
    var f = bruto / exp;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * exp;
  }

  function control(contenedor, def, alCambiar) {
    var fila = el("div", { class: "w-control" }, contenedor);
    var id = "w" + Math.random().toString(36).slice(2, 8);
    var etiqueta = el("label", { for: id }, fila);
    /* «n (intentos)»: el símbolo va como fórmula y la aclaración como texto común. */
    var texto = String(def.etiqueta || def.nombre), partes = /^(\S+)\s+\((.+)\)$/.exec(texto);
    if (partes) {
      tex(el("span", {}, etiqueta), partes[1], false);
      el("span", { class: "w-control-nota" }, etiqueta, " (" + partes[2] + ")");
    } else {
      rotulo(etiqueta, texto);
    }
    var rango = el("input", { id: id, type: "range", min: def.min, max: def.max, step: def.paso || 1, value: def.valor }, fila);
    var salida = el("output", { for: id }, fila, fmt(+def.valor));
    rango.addEventListener("input", function () { salida.textContent = fmt(+rango.value); alCambiar(+rango.value); });
    return {
      input: rango,
      poner: function (v) { rango.value = v; salida.textContent = fmt(+rango.value); }
    };
  }

  function boton(contenedor, texto, alClic, presionable) {
    var b = el("button", { type: "button" }, contenedor, texto);
    if (presionable) b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", alClic);
    return b;
  }

  /* ------------------------------------------------------ gráfico de funciones */

  var COLORES = ["a", "b", "c", "d"];

  function grafico(nodo, cfg) {
    var W = 640, H = 400, M = 36;
    var x0 = (cfg.x || [-10, 10])[0], x1 = (cfg.x || [-10, 10])[1];
    var y0 = (cfg.y || [-10, 10])[0], y1 = (cfg.y || [-10, 10])[1];
    var valores = {};
    (cfg.parametros || []).forEach(function (p) { valores[p.nombre] = +p.valor; });
    var funciones = cfg.funciones.map(function (f, i) {
      return { f: compilar(f.expr), color: f.color || COLORES[i % 4], etiqueta: f.etiqueta, punteada: !!f.punteada, discontinua: !!f.discontinua,
               desde: f.desde !== undefined ? compilar(String(f.desde)) : null, hasta: f.hasta !== undefined ? compilar(String(f.hasta)) : null };
    });
    var puntos = (cfg.puntos || []).map(function (p) {
      return { x: compilar(String(p.x)), y: compilar(String(p.y)), etiqueta: p.etiqueta, hueco: !!p.hueco };
    });

    function X(x) { return M + (x - x0) / (x1 - x0) * (W - 2 * M); }
    function Y(y) { return H - M - (y - y0) / (y1 - y0) * (H - 2 * M); }

    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": cfg.titulo || "Gráfico de una función" }, nodo);
    var clipId = "c" + Math.random().toString(36).slice(2, 8);
    var defs = el("svg:defs", null, svg);
    var clip = el("svg:clipPath", { id: clipId }, defs);
    el("svg:rect", { x: M, y: M, width: W - 2 * M, height: H - 2 * M }, clip);

    var ejes = el("svg:g", { class: "w-ejes" }, svg);
    var paso = pasoBonito(x1 - x0), pasoY = pasoBonito(y1 - y0);
    for (var gx = Math.ceil(x0 / paso) * paso; gx <= x1 + 1e-9; gx += paso) {
      el("svg:line", { x1: X(gx), x2: X(gx), y1: M, y2: H - M, class: "w-grilla" }, ejes);
      if (Math.abs(gx) > 1e-9) el("svg:text", { x: X(gx), y: Math.min(Math.max(Y(0) + 16, M + 12), H - M + 16), class: "w-num", "text-anchor": "middle" }, ejes, fmt(gx));
    }
    for (var gy = Math.ceil(y0 / pasoY) * pasoY; gy <= y1 + 1e-9; gy += pasoY) {
      el("svg:line", { x1: M, x2: W - M, y1: Y(gy), y2: Y(gy), class: "w-grilla" }, ejes);
      if (Math.abs(gy) > 1e-9) el("svg:text", { x: Math.min(Math.max(X(0) - 6, M + 22), W - M), y: Y(gy) + 4, class: "w-num", "text-anchor": "end" }, ejes, fmt(gy));
    }
    if (y0 <= 0 && y1 >= 0) el("svg:line", { x1: M, x2: W - M, y1: Y(0), y2: Y(0), class: "w-eje" }, ejes);
    if (x0 <= 0 && x1 >= 0) el("svg:line", { x1: X(0), x2: X(0), y1: M, y2: H - M, class: "w-eje" }, ejes);
    if (cfg.ejes) {
      // Nombres largos («tiempo (h)»): el de x va arriba del eje, pegado al borde derecho.
      el("svg:text", { x: W - M, y: (y0 <= 0 && y1 >= 0 ? Y(0) : H - M) - 6, class: "w-num", "text-anchor": "end" }, ejes, cfg.ejes[0]);
      el("svg:text", { x: (x0 <= 0 && x1 >= 0 ? X(0) : M) + 6, y: M - 8, class: "w-num" }, ejes, cfg.ejes[1]);
    } else {
      el("svg:text", { x: W - M + 4, y: (y0 <= 0 && y1 >= 0 ? Y(0) : H - M) + 4, class: "w-num" }, ejes, "x");
      el("svg:text", { x: (x0 <= 0 && x1 >= 0 ? X(0) : M) + 6, y: M - 8, class: "w-num" }, ejes, "y");
    }

    var fondo = el("svg:g", { "clip-path": "url(#" + clipId + ")" }, svg);
    var curvas = el("svg:g", { "clip-path": "url(#" + clipId + ")" }, svg);
    var caminos = funciones.map(function (f) {
      return el("svg:path", { class: "w-curva " + f.color + (f.punteada ? " punteada" : ""), fill: "none" }, curvas);
    });
    var encima = el("svg:g", { "clip-path": "url(#" + clipId + ")" }, svg);
    function cfgNum(v) { return compilar(String(v)); }
    function deFuncion(o) { return funciones[o.funcion || 0].f; }
    var area = cfg.area ? { f: deFuncion(cfg.area), desde: cfgNum(cfg.area.desde), hasta: cfgNum(cfg.area.hasta) } : null;
    var rect = cfg.rectangulos ? { f: deFuncion(cfg.rectangulos), desde: cfgNum(cfg.rectangulos.desde), hasta: cfgNum(cfg.rectangulos.hasta), n: cfgNum(cfg.rectangulos.n), punto: cfg.rectangulos.punto || "izquierda" } : null;
    var muestras = cfg.muestras ? { f: deFuncion(cfg.muestras), desde: cfgNum(cfg.muestras.desde), hasta: cfgNum(cfg.muestras.hasta), n: cfgNum(cfg.muestras.n) } : null;
    var tang = cfg.tangente ? { f: deFuncion(cfg.tangente), en: cfgNum(cfg.tangente.en), h: cfg.tangente.h !== undefined ? cfgNum(cfg.tangente.h) : null } : null;
    /* region: desigualdades en x e y («2*x + y <= 8»); se pinta la zona que las cumple todas. */
    var region = (cfg.region || []).map(function (d) {
      var partes = String(d).split(/(<=|>=|<|>)/);
      var izq = compilar(partes[0]), der = compilar(partes[2]), menor = partes[1].charAt(0) === "<";
      return function (v) { var r = izq(v) - der(v); return menor ? r <= 1e-9 : r >= -1e-9; };
    });
    /* verticales: rectas x = c punteadas (asíntotas, límites de un tramo). */
    var verticales = (cfg.verticales || []).map(function (v) { return { x: compilar(String(v.x)), etiqueta: v.etiqueta }; });
    function fx(f, x) { var y; try { y = f(Object.assign({}, valores, { x: x })); } catch (e) { y = NaN; } return y; }
    function num(c) { try { return c(valores); } catch (e) { return NaN; } }
    function limpiar(g) { while (g.firstChild) g.removeChild(g.firstChild); }

    /* Área bajo la curva, rectángulos de Riemann y recta tangente o secante.
       Dejan sus resultados en valores (area, suma, pendiente, fa) para las plantillas. */
    function dibujarExtras() {
      limpiar(fondo); limpiar(encima);
      verticales.forEach(function (v) {
        var xv = num(v.x);
        if (!isFinite(xv) || xv < x0 || xv > x1) return;
        el("svg:line", { x1: X(xv), x2: X(xv), y1: M, y2: H - M, class: "w-guia" }, encima);
        if (v.etiqueta) el("svg:text", { x: X(xv) + 5, y: M + 14, class: "w-num" }, encima, v.etiqueta);
      });
      if (region.length) {
        var paso = 4, dr = "", v = Object.assign({}, valores);
        for (var py = M; py < H - M; py += paso) {
          v.y = y0 + (H - M - py - paso / 2) / (H - 2 * M) * (y1 - y0);
          var inicio = null;
          for (var px = M; px <= W - M; px += paso) {
            v.x = x0 + (px + paso / 2 - M) / (W - 2 * M) * (x1 - x0);
            var ok = px < W - M && region.every(function (c) { try { return c(v); } catch (e) { return false; } });
            if (ok && inicio === null) inicio = px;
            if (!ok && inicio !== null) { dr += "M" + inicio + " " + py + "h" + (px - inicio) + "v" + paso + "h" + (inicio - px) + "z"; inicio = null; }
          }
        }
        if (dr) el("svg:path", { d: dr, class: "w-semiplano" }, fondo);
      }
      if (area) {
        var a = num(area.desde), b = num(area.hasta), lo = Math.min(a, b), hi = Math.max(a, b), n = 200, h = (hi - lo) / n;
        var d = "M" + X(lo).toFixed(1) + " " + Y(0).toFixed(1), simpson = 0;
        for (var i = 0; i <= n; i++) {
          var xi = lo + h * i, yi = fx(area.f, xi);
          if (!isFinite(yi)) yi = 0;
          simpson += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * yi;
          d += " L" + X(xi).toFixed(1) + " " + Y(Math.max(Math.min(yi, y1 + (y1 - y0)), y0 - (y1 - y0))).toFixed(1);
        }
        d += " L" + X(hi).toFixed(1) + " " + Y(0).toFixed(1) + " Z";
        if (hi > lo) el("svg:path", { d: d, class: "w-area" }, fondo);
        valores.area = (b >= a ? 1 : -1) * simpson * h / 3;
      }
      if (rect) {
        var ra = num(rect.desde), rb = num(rect.hasta), rn = Math.max(1, Math.min(200, Math.round(num(rect.n)))), dx = (rb - ra) / rn, total = 0;
        for (var j = 0; j < rn; j++) {
          var xl = ra + j * dx;
          var xm = rect.punto === "derecha" ? xl + dx : rect.punto === "medio" ? xl + dx / 2 : xl;
          var alto = fx(rect.f, xm);
          if (!isFinite(alto)) continue;
          total += alto * dx;
          el("svg:rect", { x: Math.min(X(xl), X(xl + dx)), y: Math.min(Y(alto), Y(0)), width: Math.abs(X(xl + dx) - X(xl)), height: Math.abs(Y(alto) - Y(0)), class: "w-rect" }, fondo);
        }
        valores.suma = total;
      }
      if (muestras) {
        /* Los puntos de np.linspace(desde, hasta, n), unidos con segmentos como hace plt.plot. */
        var sa = num(muestras.desde), sb = num(muestras.hasta), sn = Math.max(2, Math.min(400, Math.round(num(muestras.n))));
        var camino = [], pts = [];
        for (var q = 0; q < sn; q++) {
          var sx = sa + (sb - sa) * q / (sn - 1), sy = fx(muestras.f, sx);
          if (!isFinite(sy)) continue;
          camino.push(X(sx).toFixed(1) + "," + Y(sy).toFixed(1));
          pts.push([sx, sy]);
        }
        if (camino.length > 1) el("svg:polyline", { points: camino.join(" "), class: "w-poligonal" }, encima);
        if (sn <= 60) pts.forEach(function (p) {
          el("svg:line", { x1: X(p[0]), y1: Y(0), x2: X(p[0]), y2: Y(p[1]), class: "w-muestra-guia" }, fondo);
          el("svg:circle", { cx: X(p[0]), cy: Y(p[1]), r: 4.5, class: "w-punto" }, encima);
        });
        valores.separacion = (sb - sa) / (sn - 1);
      }
      if (tang) {
        var ta = num(tang.en), fa = fx(tang.f, ta), m, th = tang.h ? num(tang.h) : 0;
        if (tang.h && Math.abs(th) > 1e-12) {
          var fb = fx(tang.f, ta + th);
          m = (fb - fa) / th;
          if (isFinite(fb)) el("svg:circle", { cx: X(ta + th), cy: Y(fb), r: 5.5, class: "w-marca-b" }, encima);
        } else {
          m = (fx(tang.f, ta + 1e-5) - fx(tang.f, ta - 1e-5)) / 2e-5;
        }
        valores.pendiente = m; valores.fa = fa;
        if (isFinite(m) && isFinite(fa)) {
          el("svg:line", { x1: X(x0), y1: Y(fa + m * (x0 - ta)), x2: X(x1), y2: Y(fa + m * (x1 - ta)), class: "w-tangente" }, encima);
          el("svg:circle", { cx: X(ta), cy: Y(fa), r: 5.5, class: "w-marca" }, encima);
        }
      }
    }
    var marcas = el("svg:g", null, svg);
    var trazador = el("svg:g", { class: "w-trazador", visibility: "hidden" }, svg);
    var tv = el("svg:line", { class: "w-guia" }, trazador);
    var th = el("svg:line", { class: "w-guia" }, trazador);
    var tp = el("svg:circle", { r: 6, class: "w-punto" }, trazador);
    var tt = el("svg:text", { class: "w-coord" }, trazador);

    var formula = cfg.formula ? el("div", { class: "w-formula", "aria-live": "polite" }, nodo) : null;
    var explicacion = cfg.explicacion ? el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo) : null;
    if (funciones.some(function (f) { return f.etiqueta; })) {
      var leyenda = el("div", { class: "w-leyenda" }, nodo);
      funciones.forEach(function (f) {
        if (!f.etiqueta) return;
        var s = el("span", { class: f.color }, leyenda);
        rotulo(s, f.etiqueta);
      });
    }

    function dibujar() {
      funciones.forEach(function (f, i) {
        var d = "", antes = null, n = 480;
        var lo = f.desde ? f.desde(valores) : -Infinity, hi = f.hasta ? f.hasta(valores) : Infinity;
        for (var k = 0; k <= n; k++) {
          var x = x0 + (x1 - x0) * k / n;
          var y;
          if (x < lo - 1e-9 || x > hi + 1e-9) { antes = null; continue; }
          try { y = f.f(Object.assign({ x: x }, valores)); } catch (e) { y = NaN; }
          var valido = isFinite(y) && Math.abs(y) < 1e6;
          var salto = antes !== null && valido && Math.abs(y - antes) > (y1 - y0) * (f.discontinua ? 0.04 : 1.5);
          if (!valido) { antes = null; continue; }
          d += (antes === null || salto ? "M" : "L") + X(x).toFixed(1) + " " + Y(y).toFixed(1) + " ";
          antes = y;
        }
        caminos[i].setAttribute("d", d);
      });
      dibujarExtras();
      while (marcas.firstChild) marcas.removeChild(marcas.firstChild);
      puntos.forEach(function (p) {
        var px, py;
        try { px = p.x(valores); py = p.y(valores); } catch (e) { return; }
        if (!isFinite(px) || !isFinite(py) || px < x0 || px > x1 || py < y0 || py > y1) return;
        if (cfg.residuos) {
          /* residuos: el segmento vertical del dato a la curva (el error del modelo en ese punto). */
          var pf = fx(funciones[0].f, px);
          if (isFinite(pf)) el("svg:line", { x1: X(px), y1: Y(py), x2: X(px), y2: Y(Math.max(y0, Math.min(y1, pf))), class: "w-residuo" }, marcas);
        }
        el("svg:circle", { cx: X(px), cy: Y(py), r: 5.5, class: p.hueco ? "w-hueco" : "w-marca" }, marcas);
        if (p.etiqueta) el("svg:text", { x: X(px) + 8, y: Y(py) - 8, class: "w-coord" }, marcas, plantilla(p.etiqueta, valores));
      });
      if (formula) tex(formula, plantilla(cfg.formula, valores), true);
      if (explicacion) explicacion.textContent = plantilla(cfg.explicacion, valores);
    }

    function trazar(x) {
      var f = funciones[0], y;
      try { y = f.f(Object.assign({ x: x }, valores)); } catch (e) { y = NaN; }
      if (!isFinite(y) || y < y0 || y > y1) { trazador.setAttribute("visibility", "hidden"); return; }
      trazador.setAttribute("visibility", "visible");
      var cx = X(x), cy = Y(y), base = Y(Math.min(Math.max(0, y0), y1)), lado = X(Math.min(Math.max(0, x0), x1));
      tv.setAttribute("x1", cx); tv.setAttribute("x2", cx); tv.setAttribute("y1", cy); tv.setAttribute("y2", base);
      th.setAttribute("x1", cx); th.setAttribute("x2", lado); th.setAttribute("y1", cy); th.setAttribute("y2", cy);
      tp.setAttribute("cx", cx); tp.setAttribute("cy", cy);
      tt.setAttribute("x", Math.min(cx + 10, W - 150)); tt.setAttribute("y", Math.max(cy - 12, M + 14));
      tt.textContent = "x = " + fmt(x, 2) + "  →  y = " + fmt(y, 2);
    }

    var controles = el("div", { class: "w-controles" }, nodo);
    var porNombre = {};
    (cfg.parametros || []).forEach(function (p) {
      porNombre[p.nombre] = control(controles, p, function (v) { valores[p.nombre] = v; dibujar(); });
    });

    var botones = el("div", { class: "w-botones" }, nodo);
    var animacion = null;
    if (cfg.animar && porNombre[cfg.animar]) {
      var param = (cfg.parametros || []).filter(function (p) { return p.nombre === cfg.animar; })[0];
      var bAnim = boton(botones, "▶ Animar " + (param.etiqueta ? "" : param.nombre), function () {
        if (animacion) { cancelAnimationFrame(animacion); animacion = null; bAnim.setAttribute("aria-pressed", "false"); bAnim.textContent = "▶ Animar"; return; }
        bAnim.setAttribute("aria-pressed", "true"); bAnim.textContent = "⏸ Pausar";
        var inicio = null;
        (function cuadro(t) {
          if (inicio === null) inicio = t;
          var fase = (Math.sin((t - inicio) / 1400 - Math.PI / 2) + 1) / 2;
          var paso = +(param.paso || 1);
          var v = Math.round((param.min + fase * (param.max - param.min)) / paso) * paso;
          valores[param.nombre] = v; porNombre[param.nombre].poner(v); dibujar();
          animacion = requestAnimationFrame(cuadro);
        })(performance.now());
      }, true);
      bAnim.textContent = "▶ Animar";
    }
    if (cfg.recorrer) {
      var recorrido = null;
      var bRec = boton(botones, "Recorrer la curva", function () {
        if (recorrido) { cancelAnimationFrame(recorrido); recorrido = null; return; }
        var inicio = null;
        (function cuadro(t) {
          if (inicio === null) inicio = t;
          var u = ((t - inicio) / 6000) % 1;
          trazar(x0 + (x1 - x0) * u);
          recorrido = u < 0.999 ? requestAnimationFrame(cuadro) : null;
        })(performance.now());
      });
      bRec.title = "También podés mover el mouse o el dedo sobre el gráfico";
      svg.addEventListener("pointermove", function (ev) {
        if (recorrido) return;
        var r = svg.getBoundingClientRect();
        var x = x0 + ((ev.clientX - r.left) / r.width * W - M) / (W - 2 * M) * (x1 - x0);
        if (x >= x0 && x <= x1) trazar(x);
      });
    }
    if (!botones.children.length) botones.remove();
    dibujar();
  }

  /* ---------------------------------------------------------------- fracción */

  function fraccion(nodo, cfg) {
    var modo = cfg.modo || "barra";
    if (modo === "cuadricula") return cuadricula(nodo, cfg);
    var estado = { n: +(cfg.numerador || 3), d: +(cfg.denominador || 4), k: 1 };
    var max = +(cfg.max || 12);
    var W = 640, H = modo === "circulo" ? 260 : 190;
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Fracción representada" }, nodo);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var cn = control(controles, { nombre: "n", etiqueta: "\\text{numerador (partes que tomo)}", min: 0, max: max * 2, valor: estado.n }, function (v) { estado.n = v; dibujar(); });
    control(controles, { nombre: "d", etiqueta: "\\text{denominador (partes del entero)}", min: 1, max: max, valor: estado.d }, function (v) { estado.d = v; if (estado.n > 2 * v * 2) { estado.n = 2 * v; cn.poner(estado.n); } dibujar(); });
    if (cfg.amplificar !== false) {
      control(controles, { nombre: "k", etiqueta: "\\text{dividir cada parte en } k", min: 1, max: 5, valor: 1 }, function (v) { estado.k = v; dibujar(); });
    }

    function dibujar() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var n = estado.n, d = estado.d, k = estado.k;
      var enteros = Math.max(1, Math.ceil(n / d));
      var partes = d * k, tomadas = n * k;
      if (modo === "circulo") {
        var r = Math.min(100, (W - 40) / (enteros * 2.3)), cy = 130;
        for (var e = 0; e < enteros; e++) {
          var cx = 20 + r + 10 + e * (2 * r + 30);
          for (var i = 0; i < partes; i++) {
            var lleno = e * partes + i < tomadas;
            var a0 = (i / partes) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / partes) * 2 * Math.PI - Math.PI / 2;
            var path = partes === 1
              ? "M" + (cx - r) + " " + cy + " a" + r + " " + r + " 0 1 0 " + 2 * r + " 0 a" + r + " " + r + " 0 1 0 " + -2 * r + " 0"
              : "M" + cx + " " + cy + " L" + (cx + r * Math.cos(a0)) + " " + (cy + r * Math.sin(a0)) +
                " A" + r + " " + r + " 0 " + (a1 - a0 > Math.PI ? 1 : 0) + " 1 " + (cx + r * Math.cos(a1)) + " " + (cy + r * Math.sin(a1)) + " Z";
            el("svg:path", { d: path, class: "w-parte" + (lleno ? " lleno" : "") + (i % k === k - 1 ? "" : " fina") }, svg);
          }
        }
      } else {
        var ancho = W - 40, alto = 46;
        for (var b = 0; b < enteros; b++) {
          var y = 20 + b * (alto + 14);
          for (var j = 0; j < partes; j++) {
            var lleno2 = b * partes + j < tomadas;
            el("svg:rect", { x: 20 + j * ancho / partes, y: y, width: ancho / partes, height: alto, class: "w-parte" + (lleno2 ? " lleno" : "") }, svg);
          }
          el("svg:rect", { x: 20, y: y, width: ancho, height: alto, class: "w-borde-entero" }, svg);
        }
        svg.setAttribute("viewBox", "0 0 " + W + " " + (40 + enteros * (alto + 14)));
      }
      var valor = n / d;
      var l = "\\frac{\\ca{" + n + "}}{\\cb{" + d + "}}";
      if (k > 1) l += " = \\frac{\\ca{" + n + "}\\cdot " + k + "}{\\cb{" + d + "}\\cdot " + k + "} = \\frac{" + n * k + "}{" + d * k + "}";
      l += " = " + fmt(valor) + " = " + fmt(valor * 100, valor * 100 % 1 ? 1 : 0) + "\\%";
      tex(formula, l, true);
      explicacion.textContent = k > 1
        ? "Dividir cada parte en " + k + " no cambia cuánto pintaste: por eso las fracciones son equivalentes."
        : "El entero está partido en " + d + " partes iguales y tomamos " + n + (n > d ? " (más de un entero)." : ".");
    }
    dibujar();
  }

  function cuadricula(nodo, cfg) {
    var p = +(cfg.porcentaje || 25);
    var svg = el("svg:svg", { viewBox: "0 0 330 330", role: "img", "aria-label": "Cuadrícula de 100 casillas" }, nodo);
    svg.style.maxWidth = "330px";
    svg.style.margin = "0 auto";
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var celdas = [];
    for (var i = 0; i < 100; i++) {
      celdas.push(el("svg:rect", { x: 15 + (i % 10) * 30, y: 15 + Math.floor(i / 10) * 30, width: 28, height: 28, rx: 3, class: "w-parte" }, svg));
    }
    function dibujar() {
      celdas.forEach(function (c, i) { c.setAttribute("class", "w-parte" + (i < p ? " lleno" : "")); });
      var l = "\\ca{" + p + "}\\% = \\frac{\\ca{" + p + "}}{100} = " + fmt(p / 100);
      if (cfg.de) l += " \\qquad \\ca{" + p + "}\\% \\text{ de } " + cfg.de + " = " + fmt(p / 100) + " \\cdot " + cfg.de + " = " + fmt(p / 100 * cfg.de);
      tex(formula, l, true);
    }
    control(controles, { nombre: "p", etiqueta: "\\text{porcentaje}", min: 0, max: 100, valor: p }, function (v) { p = v; dibujar(); });
    dibujar();
  }

  /* ---------------------------------------------------------------- Venn */

  function venn(nodo, cfg) {
    var c = { a: +cfg.a, b: +cfg.b, ab: +cfg.ab, total: +cfg.total };
    var et = cfg.etiquetas || {};
    var nombreA = et.a || "A", nombreB = et.b || "B";
    var W = 600, H = 330;
    var A = { x: 235, y: 170, r: 115 }, B = { x: 365, y: 170, r: 115 };
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Diagrama de Venn" }, nodo);
    var id = Math.random().toString(36).slice(2, 8);
    var defs = el("svg:defs", null, svg);
    function circulo(C, extra, padre) { return el("svg:circle", Object.assign({ cx: C.x, cy: C.y, r: C.r }, extra || {}), padre); }
    var clipA = el("svg:clipPath", { id: "ca" + id }, defs); circulo(A, null, clipA);
    var maskSinB = el("svg:mask", { id: "sb" + id }, defs);
    el("svg:rect", { x: 0, y: 0, width: W, height: H, fill: "white" }, maskSinB); circulo(B, { fill: "black" }, maskSinB);
    var maskSinA = el("svg:mask", { id: "sa" + id }, defs);
    el("svg:rect", { x: 0, y: 0, width: W, height: H, fill: "white" }, maskSinA); circulo(A, { fill: "black" }, maskSinA);
    var maskFuera = el("svg:mask", { id: "fu" + id }, defs);
    el("svg:rect", { x: 0, y: 0, width: W, height: H, fill: "white" }, maskFuera); circulo(A, { fill: "black" }, maskFuera); circulo(B, { fill: "black" }, maskFuera);

    el("svg:rect", { x: 10, y: 10, width: W - 20, height: H - 20, rx: 12, class: "w-universo" }, svg);
    var resaltado = el("svg:g", { class: "w-resaltado" }, svg);
    /* Los conteos van debajo de los velos: así lo que queda fuera del nuevo mundo se apaga. */
    var tA = el("svg:text", { x: A.x - 55, y: A.y + 8, class: "w-conteo", "text-anchor": "middle" }, svg);
    var tAB = el("svg:text", { x: (A.x + B.x) / 2, y: A.y + 8, class: "w-conteo", "text-anchor": "middle" }, svg);
    var tB = el("svg:text", { x: B.x + 55, y: B.y + 8, class: "w-conteo", "text-anchor": "middle" }, svg);
    var tF = el("svg:text", { x: 30, y: H - 26, class: "w-conteo-chico" }, svg);
    var velo = el("svg:rect", { x: 10, y: 10, width: W - 20, height: H - 20, rx: 12, class: "w-velo", mask: "url(#fu" + id + ")", visibility: "hidden" }, svg);
    var veloSinB = el("svg:path", { class: "w-velo", visibility: "hidden" }, svg);
    circulo(A, { class: "w-contorno ca-trazo", fill: "none" }, svg);
    circulo(B, { class: "w-contorno cb-trazo", fill: "none" }, svg);
    el("svg:text", { x: A.x - 70, y: 42, class: "w-rotulo ca-relleno" }, svg, nombreA);
    el("svg:text", { x: B.x + 10, y: 42, class: "w-rotulo cb-relleno" }, svg, nombreB);
    var tT = el("svg:text", { x: W - 30, y: H - 26, class: "w-conteo-chico", "text-anchor": "end" }, svg);

    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var botones = el("div", { class: "w-botones", role: "group", "aria-label": "Elegí una región" }, nodo);
    var actual = cfg.inicial || "A∩B";

    function limpiar() { while (resaltado.firstChild) resaltado.removeChild(resaltado.firstChild); velo.setAttribute("visibility", "hidden"); veloSinB.setAttribute("visibility", "hidden"); }
    function pintar(region) {
      limpiar();
      var g = function (attrs) { return el("svg:g", attrs, resaltado); };
      if (region === "A") circulo(A, { class: "w-zona" }, resaltado);
      else if (region === "B") circulo(B, { class: "w-zona" }, resaltado);
      else if (region === "A∩B") circulo(B, { class: "w-zona", "clip-path": "url(#ca" + id + ")" }, resaltado);
      else if (region === "A∪B") { circulo(A, { class: "w-zona" }, resaltado); circulo(B, { class: "w-zona" }, resaltado); }
      else if (region === "A sin B") circulo(A, { class: "w-zona", mask: "url(#sb" + id + ")" }, resaltado);
      else if (region === "no A") { var gg = g({ mask: "url(#sa" + id + ")" }); el("svg:rect", { x: 10, y: 10, width: W - 20, height: H - 20, rx: 12, class: "w-zona" }, gg); }
      else if (region === "A|B" || region === "B|A") {
        var cond = region === "A|B" ? B : A, otro = region === "A|B" ? A : B;
        circulo(cond, { class: "w-zona-suave" }, resaltado);
        var cid = region === "A|B" ? "ca" + id : null;
        if (cid) circulo(B, { class: "w-zona", "clip-path": "url(#" + cid + ")" }, resaltado);
        else { var clipB = defs.querySelector("#cb" + id) || (function () { var cp = el("svg:clipPath", { id: "cb" + id }, defs); circulo(B, null, cp); return cp; })(); circulo(A, { class: "w-zona", "clip-path": "url(#cb" + id + ")" }, resaltado); }
        velo.setAttribute("visibility", "visible");
        var mascara = region === "A|B" ? "sb" : "sa";
        veloSinB.setAttribute("d", "M" + (otro.x - otro.r) + " " + otro.y + " a" + otro.r + " " + otro.r + " 0 1 0 " + 2 * otro.r + " 0 a" + otro.r + " " + otro.r + " 0 1 0 " + -2 * otro.r + " 0");
        veloSinB.setAttribute("mask", "url(#" + mascara + id + ")");
        veloSinB.setAttribute("visibility", "visible");
      }
    }

    var tA_ = "\\text{" + nombreA + "}", tB_ = "\\text{" + nombreB + "}";
    var nA = "\\ca{" + tA_ + "}", nB = "\\cc{" + tB_ + "}";
    var REGIONES = {
      "A": function () { return { n: c.a, d: c.total, l: "P(" + nA + ") = \\frac{n(" + nA + ")}{n(\\text{total})}", e: "Todo el círculo de " + nombreA + "." }; },
      "B": function () { return { n: c.b, d: c.total, l: "P(" + nB + ") = \\frac{n(" + nB + ")}{n(\\text{total})}", e: "Todo el círculo de " + nombreB + "." }; },
      "A∩B": function () { return { n: c.ab, d: c.total, l: "P(" + nA + " \\cap " + nB + ") = \\frac{n(" + nA + " \\cap " + nB + ")}{n(\\text{total})}", e: "Solo la parte compartida: pasan las dos cosas a la vez." }; },
      "A∪B": function () { return { n: c.a + c.b - c.ab, d: c.total, l: "P(" + nA + " \\cup " + nB + ") = \\frac{n(" + nA + ") + n(" + nB + ") - n(\\cap)}{n(\\text{total})}", e: "Pasa al menos una. La parte compartida se resta una vez para no contarla dos veces." }; },
      "A sin B": function () { return { n: c.a - c.ab, d: c.total, l: "P(" + nA + " \\text{ sin } " + nB + ") = \\frac{n(" + nA + ") - n(\\cap)}{n(\\text{total})}", e: "Pasa " + nombreA + " pero no " + nombreB + "." }; },
      "no A": function () { return { n: c.total - c.a, d: c.total, l: "P(\\text{no } " + nA + ") = 1 - P(" + nA + ")", e: "Todo lo que queda afuera de " + nombreA + " (el complemento)." }; },
      "A|B": function () { return { n: c.ab, d: c.b, l: "P(" + nA + " \\mid " + nB + ") = \\frac{n(" + nA + " \\cap " + nB + ")}{n(" + nB + ")}", e: "Sabemos que pasó " + nombreB + ": el resto se apaga y " + nombreB + " pasa a ser el nuevo total." }; },
      "B|A": function () { return { n: c.ab, d: c.a, l: "P(" + nB + " \\mid " + nA + ") = \\frac{n(" + nA + " \\cap " + nB + ")}{n(" + nA + ")}", e: "Sabemos que pasó " + nombreA + ": ahora el total es " + nombreA + "." }; }
    };
    var lista = cfg.regiones || ["A", "B", "A∩B", "A∪B", "no A", "A|B"];
    var porRegion = {};
    lista.forEach(function (r) {
      var texto = r.replace("A", "Ⓐ").replace("B", "Ⓑ").replace("Ⓐ", nombreA.length < 12 ? nombreA : "A").replace("Ⓑ", nombreB.length < 12 ? nombreB : "B");
      if (r === "A|B") texto = nombreA + " sabiendo " + nombreB;
      if (r === "B|A") texto = nombreB + " sabiendo " + nombreA;
      if (r === "no A") texto = "no " + nombreA;
      porRegion[r] = boton(botones, texto, function () { actual = r; actualizar(); }, true);
    });

    function actualizar() {
      tA.textContent = c.a - c.ab; tAB.textContent = c.ab; tB.textContent = c.b - c.ab;
      tF.textContent = "fuera de los dos: " + (c.total - c.a - c.b + c.ab);
      tT.textContent = "total: " + c.total;
      Object.keys(porRegion).forEach(function (r) { porRegion[r].setAttribute("aria-pressed", r === actual ? "true" : "false"); });
      pintar(actual);
      var info = REGIONES[actual]();
      var valor = info.d ? info.n / info.d : NaN;
      tex(formula, info.l + " = \\frac{" + info.n + "}{" + info.d + "} = " + fmt(valor), true);
      explicacion.textContent = info.e;
    }

    if (cfg.editable) {
      var controles = el("div", { class: "w-controles" }, nodo);
      var ctl = {};
      function corregir(origen) {
        c.ab = Math.min(c.ab, c.a, c.b);
        c.total = Math.max(c.total, c.a + c.b - c.ab);
        Object.keys(ctl).forEach(function (k) { if (k !== origen) ctl[k].poner(c[k]); });
        actualizar();
      }
      ctl.total = control(controles, { nombre: "total", etiqueta: "\\text{total}", min: 1, max: 200, valor: c.total }, function (v) { c.total = v; if (c.a + c.b - c.ab > v) { c.total = c.a + c.b - c.ab; } corregir("total"); });
      ctl.a = control(controles, { nombre: "a", etiqueta: "n(A)", min: 0, max: 200, valor: c.a }, function (v) { c.a = v; corregir("a"); });
      ctl.b = control(controles, { nombre: "b", etiqueta: "n(B)", min: 0, max: 200, valor: c.b }, function (v) { c.b = v; corregir("b"); });
      ctl.ab = control(controles, { nombre: "ab", etiqueta: "n(A \\cap B)", min: 0, max: 200, valor: c.ab }, function (v) { c.ab = v; corregir("ab"); });
    }
    actualizar();
  }

  /* --------------------------------------------------------- recta numérica */

  /* Sin modo ni puntos: la recta de las inecuaciones. Con puntos, saltos, tramos o zoom: la recta numérica general. */
  function recta(nodo, cfg) {
    if (cfg.puntos || cfg.saltos || cfg.segmentos || cfg.zoom || cfg.distancia) return rectaNumerica(nodo, cfg);
    return rectaInecuacion(nodo, cfg);
  }

  function rectaInecuacion(nodo, cfg) {
    var min = cfg.min === undefined ? -10 : +cfg.min, max = cfg.max === undefined ? 10 : +cfg.max;
    var s = { v: cfg.valor === undefined ? 3 : +cfg.valor, op: cfg.operador || ">", prueba: cfg.prueba === undefined ? min + 1 : +cfg.prueba };
    var W = 640, H = 130, M = 30;
    function X(x) { return M + (x - min) / (max - min) * (W - 2 * M); }
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Recta numérica" }, nodo);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var botones = el("div", { class: "w-botones", role: "group", "aria-label": "Desigualdad" }, nodo);
    var ops = {};
    var simbolo = { "<": "<", "<=": "\\le", ">": ">", ">=": "\\ge" };
    var texto = { "<": "<", "<=": "≤", ">": ">", ">=": "≥" };
    function cumple(x) { return s.op === "<" ? x < s.v : s.op === "<=" ? x <= s.v : s.op === ">" ? x > s.v : x >= s.v; }

    function dibujar() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var y = 70;
      var izquierda = s.op.charAt(0) === "<";
      el("svg:line", { x1: izquierda ? M : X(s.v), x2: izquierda ? X(s.v) : W - M, y1: y, y2: y, class: "w-rayo" }, svg);
      el("svg:line", { x1: M - 10, x2: W - M + 10, y1: y, y2: y, class: "w-eje" }, svg);
      for (var t = Math.ceil(min); t <= max; t++) {
        el("svg:line", { x1: X(t), x2: X(t), y1: y - 6, y2: y + 6, class: "w-eje" }, svg);
        if ((max - min) <= 24 || t % 2 === 0) el("svg:text", { x: X(t), y: y + 26, class: "w-num", "text-anchor": "middle" }, svg, String(t).replace("-", "−"));
      }
      el("svg:circle", { cx: X(s.v), cy: y, r: 8, class: "w-extremo" + (s.op.length === 2 ? " cerrado" : "") }, svg);
      if (cfg.probar !== false) {
        var ok = cumple(s.prueba);
        el("svg:path", { d: "M" + X(s.prueba) + " " + (y - 14) + " l-7 -14 h14 z", class: ok ? "w-prueba-ok" : "w-prueba-mal" }, svg);
        el("svg:text", { x: X(s.prueba), y: y - 34, class: "w-coord", "text-anchor": "middle" }, svg, (ok ? "✓ " : "✗ ") + fmt(s.prueba));
      }
      var intervalo = izquierda
        ? "(-\\infty;\\ " + fmt(s.v) + (s.op === "<=" ? "]" : ")")
        : (s.op === ">=" ? "[" : "(") + fmt(s.v) + ";\\ +\\infty)";
      tex(formula, "x " + simbolo[s.op] + " " + fmt(s.v) + " \\quad\\Longleftrightarrow\\quad x \\in " + intervalo, true);
      explicacion.textContent = (s.op.length === 2 ? "Círculo lleno: " + fmt(s.v) + " está incluido." : "Círculo vacío: " + fmt(s.v) + " no está incluido.") +
        (cfg.probar !== false ? " Con x = " + fmt(s.prueba) + ": " + fmt(s.prueba) + " " + texto[s.op] + " " + fmt(s.v) + (cumple(s.prueba) ? " es verdadero." : " es falso.") : "");
      Object.keys(ops).forEach(function (o) { ops[o].setAttribute("aria-pressed", o === s.op ? "true" : "false"); });
    }
    if (cfg.editable !== false) {
      control(controles, { nombre: "v", etiqueta: "\\text{límite}", min: min, max: max, paso: cfg.paso || 1, valor: s.v }, function (v) { s.v = v; dibujar(); });
      ["<", "<=", ">", ">="].forEach(function (o) { ops[o] = boton(botones, "x " + texto[o] + " …", function () { s.op = o; dibujar(); }, true); });
    }
    if (cfg.probar !== false) control(controles, { nombre: "p", etiqueta: "\\text{probá un } x", min: min, max: max, paso: 0.5, valor: s.prueba }, function (v) { s.prueba = v; dibujar(); });
    if (!botones.children.length) botones.remove();
    dibujar();
  }

  /* ------------------------------------------------------------- sumatoria */

  function sumatoria(nodo, cfg) {
    var termino = compilar(cfg.termino);
    var desde = +cfg.desde, hasta = +cfg.hasta, tope = +(cfg.max || Math.max(hasta, 10));
    var W = 640, H = 260, M = 36;
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Términos de una sumatoria" }, nodo);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var visibles = hasta - desde + 1;
    var ctl = control(controles, { nombre: "n", etiqueta: "\\text{hasta } n", min: desde, max: tope, valor: hasta }, function (v) { hasta = v; visibles = hasta - desde + 1; dibujar(); });
    var botones = el("div", { class: "w-botones" }, nodo);
    var anim = null;
    boton(botones, "▶ Sumar de a un término", function () {
      if (anim) { clearInterval(anim); anim = null; }
      visibles = 0; dibujar();
      anim = setInterval(function () { visibles++; dibujar(); if (visibles >= hasta - desde + 1) { clearInterval(anim); anim = null; } }, reducirMovimiento ? 50 : 900);
    });

    function dibujar() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var valores = [];
      for (var k = desde; k <= hasta; k++) valores.push(termino({ k: k }));
      var mayor = Math.max.apply(null, valores.map(Math.abs).concat([1]));
      var ancho = (W - 2 * M) / Math.max(valores.length, 1);
      var base = H - M - (valores.some(function (v) { return v < 0; }) ? (H - 2 * M) / 2 : 0);
      var escala = (valores.some(function (v) { return v < 0; }) ? (H - 2 * M) / 2 : H - 2 * M - 20) / mayor;
      el("svg:line", { x1: M, x2: W - M, y1: base, y2: base, class: "w-eje" }, svg);
      var suma = 0, sumados = [];
      valores.forEach(function (v, i) {
        var activo = i < visibles;
        if (activo) { suma += v; sumados.push(v); }
        var h = Math.abs(v) * escala;
        el("svg:rect", { x: M + i * ancho + ancho * 0.15, y: v >= 0 ? base - h : base, width: ancho * 0.7, height: Math.max(h, 1), rx: 3, class: "w-barra" + (activo ? " activa" : "") }, svg);
        el("svg:text", { x: M + i * ancho + ancho / 2, y: (v >= 0 ? base - h : base + h) + (v >= 0 ? -6 : 16), class: "w-num", "text-anchor": "middle" }, svg, fmt(v, 2));
        el("svg:text", { x: M + i * ancho + ancho / 2, y: H - 10, class: "w-num", "text-anchor": "middle" }, svg, "k=" + (desde + i));
      });
      var desarrollo = sumados.length ? sumados.map(function (v, i) { return (i && v < 0 ? "" : i ? "+" : "") + fmt(v); }).join(" ") : "0";
      if (sumados.length > 8) desarrollo = sumados.slice(0, 3).map(fmt).join(" + ") + " + \\cdots + " + fmt(sumados[sumados.length - 1]);
      tex(formula, "\\sum_{k=" + desde + "}^{" + hasta + "} " + (cfg.latex || cfg.termino) + " = " + desarrollo + " = " + fmt(suma), true);
      explicacion.textContent = visibles < hasta - desde + 1
        ? "Llevamos " + visibles + " término" + (visibles === 1 ? "" : "s") + " sumado" + (visibles === 1 ? "" : "s") + "."
        : "Σ significa: reemplazá k por cada valor desde " + desde + " hasta " + hasta + " y sumá todo.";
    }
    dibujar();
  }

  /* -------------------------------------------------------- árbol de probabilidad */

  function arbol(nodo, cfg) {
    var W = 640, filas = [];
    cfg.ramas.forEach(function (r) { (r.hijos && r.hijos.length ? r.hijos : [null]).forEach(function (h) { filas.push({ r: r, h: h }); }); });
    var H = Math.max(200, filas.length * 58 + 30);
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Árbol de probabilidades" }, nodo);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var elegidas = {};
    var raiz = { x: 30, y: H / 2 };
    el("svg:circle", { cx: raiz.x, cy: raiz.y, r: 6, class: "w-nodo" }, svg);
    var hojas = [];
    var fila = 0;
    cfg.ramas.forEach(function (r) {
      var hijos = r.hijos && r.hijos.length ? r.hijos : null;
      var cuantas = hijos ? hijos.length : 1;
      var yMedio = 15 + (fila + cuantas / 2) * 58;
      var p1 = { x: 230, y: yMedio };
      el("svg:line", { x1: raiz.x, y1: raiz.y, x2: p1.x, y2: p1.y, class: "w-rama", "data-rama": r.etiqueta }, svg);
      el("svg:text", { x: (raiz.x + p1.x) / 2, y: (raiz.y + p1.y) / 2 - 8, class: "w-coord", "text-anchor": "middle" }, svg, fmt(+r.p));
      el("svg:circle", { cx: p1.x, cy: p1.y, r: 6, class: "w-nodo" }, svg);
      el("svg:text", { x: p1.x, y: p1.y - 12, class: "w-rotulo-chico", "text-anchor": "middle" }, svg, r.etiqueta);
      (hijos || [null]).forEach(function (h) {
        var y = 15 + (fila + 0.5) * 58;
        if (h) {
          var p2 = { x: 430, y: y };
          var linea = el("svg:line", { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, class: "w-rama" }, svg);
          el("svg:text", { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 - 8, class: "w-coord", "text-anchor": "middle" }, svg, fmt(+h.p));
          var producto = r.p * h.p;
          var g = el("svg:g", { class: "w-hoja", tabindex: "0", role: "button", "aria-pressed": "false" }, svg);
          el("svg:rect", { x: p2.x + 4, y: y - 18, width: 200, height: 36, rx: 8, class: "w-hoja-fondo" }, g);
          el("svg:text", { x: p2.x + 14, y: y + 5, class: "w-rotulo-chico" }, g, r.etiqueta + " y " + h.etiqueta + ": " + fmt(producto));
          var hoja = { g: g, r: r, h: h, p: producto, linea: linea, id: r.etiqueta + "|" + h.etiqueta };
          hojas.push(hoja);
          var alternar = function () { elegidas[hoja.id] = !elegidas[hoja.id]; actualizar(); };
          g.addEventListener("click", alternar);
          g.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); alternar(); } });
        }
        fila++;
      });
    });
    (cfg.marcadas || []).forEach(function (id) { elegidas[id] = true; });

    function actualizar() {
      var sel = hojas.filter(function (h) { return elegidas[h.id]; });
      hojas.forEach(function (h) { h.g.setAttribute("aria-pressed", elegidas[h.id] ? "true" : "false"); h.g.classList.toggle("activa", !!elegidas[h.id]); });
      if (!sel.length) {
        tex(formula, "\\text{Tocá una o más hojas del árbol}", true);
        explicacion.textContent = "Cada camino multiplica las probabilidades de sus ramas. Si elegís varios caminos, se suman.";
        return;
      }
      var partes = sel.map(function (h) { return fmt(+h.r.p) + " \\cdot " + fmt(+h.h.p); });
      var total = sel.reduce(function (a, h) { return a + h.p; }, 0);
      tex(formula, partes.join(" + ") + " = " + fmt(total), true);
      explicacion.textContent = sel.length === 1
        ? "Para seguir un camino se multiplican las probabilidades de sus ramas (regla del producto)."
        : "Caminos distintos no pueden pasar a la vez, así que sus probabilidades se suman (probabilidad total).";
    }
    actualizar();
  }

  /* ------------------------------------------------- vectores y matrices 2×2 */

  function vecTex(a, b) { return "\\begin{pmatrix} " + fmt(a) + " \\\\ " + fmt(b) + " \\end{pmatrix}"; }

  function vectores(nodo, cfg) {
    var modo = cfg.modo || "suma";
    var R = +(cfg.rango || 5);
    var W = 440, H = 440, M = 22;
    var id = Math.random().toString(36).slice(2, 8);
    function X(x) { return M + (x + R) / (2 * R) * (W - 2 * M); }
    function Y(y) { return H - M - (y + R) / (2 * R) * (H - 2 * M); }
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Vectores en el plano" }, nodo);
    svg.style.maxWidth = "470px"; svg.style.margin = "0 auto";
    var defs = el("svg:defs", null, svg);
    ["a", "b", "c", "d", "n"].forEach(function (c) {
      var mk = el("svg:marker", { id: "fl" + c + id, viewBox: "0 0 10 10", refX: 8.5, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto", class: "w-punta " + c }, defs);
      el("svg:path", { d: "M0 0 L10 5 L0 10 z" }, mk);
    });
    var clip = el("svg:clipPath", { id: "cv" + id }, defs);
    el("svg:rect", { x: M, y: M, width: W - 2 * M, height: H - 2 * M }, clip);
    var ejes = el("svg:g", null, svg);
    var paso = R > 6 ? 2 : 1;
    for (var g = -R; g <= R; g++) {
      el("svg:line", { x1: X(g), x2: X(g), y1: Y(-R), y2: Y(R), class: "w-grilla" }, ejes);
      el("svg:line", { x1: X(-R), x2: X(R), y1: Y(g), y2: Y(g), class: "w-grilla" }, ejes);
      if (g !== 0 && g % paso === 0) {
        el("svg:text", { x: X(g), y: Y(0) + 15, class: "w-num", "text-anchor": "middle" }, ejes, String(g).replace("-", "−"));
        el("svg:text", { x: X(0) - 6, y: Y(g) + 4, class: "w-num", "text-anchor": "end" }, ejes, String(g).replace("-", "−"));
      }
    }
    el("svg:line", { x1: X(-R), x2: X(R), y1: Y(0), y2: Y(0), class: "w-eje" }, ejes);
    el("svg:line", { x1: X(0), x2: X(0), y1: Y(-R), y2: Y(R), class: "w-eje" }, ejes);
    var capa = el("svg:g", { "clip-path": "url(#cv" + id + ")" }, svg);
    var rotulos = el("svg:g", null, svg);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var enNumpy = cfg.numpy ? el("pre", { class: "codigo w-numpy", "aria-live": "polite", "aria-label": "Lo mismo en NumPy" }, nodo) : null;
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var botones = el("div", { class: "w-botones" }, nodo);

    var u = cfg.u || [3, 1], v = cfg.v || [1, 2], A = cfg.matriz || [[2, 1], [0, 1]], xv = cfg.x || null;
    var s = { u1: +u[0], u2: +u[1], v1: +v[0], v2: +v[1], k: cfg.k === undefined ? (modo === "combinacion" ? 1 : 2) : +cfg.k, m: cfg.m === undefined ? 1 : +cfg.m,
              a: +A[0][0], b: +A[0][1], c: +A[1][0], d: +A[1][1], x1: xv ? +xv[0] : 1, x2: xv ? +xv[1] : 1, t: 1 };
    if (cfg.simetrica) s.c = s.b;
    var objetivo = cfg.objetivo || null, rastro = [];

    /* Autovectores reales de [[a, b], [c, d]]: cada uno con su λ (vacío si son complejos). */
    function autos(a, b, c, d) {
      var tr = a + d, dt = a * d - b * c, disc = tr * tr - 4 * dt, lista = [];
      if (disc < -1e-12) return lista;
      var rd = Math.sqrt(Math.max(0, disc));
      [(tr + rd) / 2, (tr - rd) / 2].forEach(function (lam) {
        var w;
        if (Math.abs(b) > 1e-12) w = [b, lam - a];
        else if (Math.abs(c) > 1e-12) w = [lam - d, c];
        else w = Math.abs(lam - a) < 1e-12 ? [1, 0] : [0, 1];
        var n = Math.hypot(w[0], w[1]);
        if (n < 1e-12) return;
        w = [w[0] / n, w[1] / n];
        if (lista.some(function (o) { return Math.abs(o.v[0] * w[1] - o.v[1] * w[0]) < 1e-9; })) return;
        lista.push({ lam: lam, v: w });
      });
      return lista;
    }
    /* Valores singulares y direcciones de la SVD de [[a, b], [c, d]] (a partir de AᵀA). */
    function singulares(a, b, c, d) {
      var s11 = a * a + c * c, s12 = a * b + c * d, s22 = b * b + d * d;
      var p = (s11 + s22) / 2, q = Math.sqrt(((s11 - s22) / 2) * ((s11 - s22) / 2) + s12 * s12);
      var v1 = Math.abs(s12) > 1e-12 ? [s12, p + q - s11] : (s11 >= s22 ? [1, 0] : [0, 1]), n = Math.hypot(v1[0], v1[1]);
      v1 = [v1[0] / n, v1[1] / n];
      return { s1: Math.sqrt(p + q), s2: Math.sqrt(Math.max(0, p - q)), v1: v1, v2: [-v1[1], v1[0]] };
    }

    function flecha(xa, ya, xb, yb, color, etiqueta, clase) {
      var largo = Math.hypot(X(xb) - X(xa), Y(yb) - Y(ya));
      el("svg:line", { x1: X(xa), y1: Y(ya), x2: X(xb), y2: Y(yb), class: "w-vector " + color + (clase ? " " + clase : ""), "marker-end": largo > 4 ? "url(#fl" + color + id + ")" : null }, capa);
      if (etiqueta) {
        var dx = xb - xa, dy = yb - ya, n = Math.hypot(dx, dy) || 1;
        el("svg:text", { x: X(xb) + 10 * (-dy / n) + 6 * dx / n, y: Y(yb) - 10 * (dx / n) - 6 * dy / n + 4, class: "w-rotulo-vector " + color, "text-anchor": "middle" }, rotulos, etiqueta);
      }
    }
    function guia(xa, ya, xb, yb) { el("svg:line", { x1: X(xa), y1: Y(ya), x2: X(xb), y2: Y(yb), class: "w-guia" }, capa); }
    function texto(x, y, t) { el("svg:text", { x: X(x), y: Y(y), class: "w-coord", "text-anchor": "middle" }, rotulos, t); }

    function dibujar() {
      while (capa.firstChild) capa.removeChild(capa.firstChild);
      while (rotulos.firstChild) rotulos.removeChild(rotulos.firstChild);
      var nu = Math.hypot(s.u1, s.u2), nv = Math.hypot(s.v1, s.v2);
      if (modo === "suma") {
        var r1 = s.u1 + s.v1, r2 = s.u2 + s.v2;
        flecha(s.u1, s.u2, r1, r2, "b", null, "suave");
        flecha(s.v1, s.v2, r1, r2, "a", null, "suave");
        flecha(0, 0, s.u1, s.u2, "a", "u");
        flecha(0, 0, s.v1, s.v2, "b", "v");
        flecha(0, 0, r1, r2, "c", "u + v");
        tex(formula, "\\ca{u} + \\cb{v} = \\ca{" + vecTex(s.u1, s.u2) + "} + \\cb{" + vecTex(s.v1, s.v2) + "} = \\cc{" + vecTex(r1, r2) + "}", true);
        explicacion.textContent = "Se suma componente a componente. En el dibujo: poné v a continuación de u (o u a continuación de v); se llega al mismo punto.";
      } else if (modo === "escalar") {
        flecha(0, 0, s.k * s.u1, s.k * s.u2, "c", "k·u");
        flecha(0, 0, s.u1, s.u2, "a", "u");
        tex(formula, "\\cd{" + fmt(s.k) + "} \\cdot \\ca{" + vecTex(s.u1, s.u2) + "} = \\cc{" + vecTex(s.k * s.u1, s.k * s.u2) + "}", true);
        explicacion.textContent = s.k < 0 ? "Con k negativo el vector se da vuelta (apunta al revés) y se estira " + fmt(Math.abs(s.k)) + " veces."
          : s.k === 0 ? "Por 0 se obtiene el vector nulo." : s.k < 1 ? "Con k entre 0 y 1 el vector se achica, sin cambiar de dirección." : "Con k mayor que 1 el vector se estira, sin cambiar de dirección.";
      } else if (modo === "punto") {
        var pp = s.u1 * s.v1 + s.u2 * s.v2;
        if (nu > 0) {
          var f = pp / (nu * nu), p1 = f * s.u1, p2 = f * s.u2;
          guia(s.v1, s.v2, p1, p2);
          flecha(0, 0, p1, p2, "d", "proyección", "suave");
        }
        flecha(0, 0, s.u1, s.u2, "a", "u");
        flecha(0, 0, s.v1, s.v2, "b", "v");
        var ang = nu && nv ? Math.acos(Math.max(-1, Math.min(1, pp / (nu * nv)))) * 180 / Math.PI : NaN;
        tex(formula, "\\ca{u} \\cdot \\cb{v} = " + fmt(s.u1) + " \\cdot " + fmt(s.v1) + " + " + fmt(s.u2) + " \\cdot " + fmt(s.v2) + " = " + fmt(pp) +
          (isFinite(ang) ? " \\qquad \\theta \\approx " + fmt(ang, 1) + "^\\circ" : ""), true);
        explicacion.textContent = Math.abs(pp) < 1e-9 ? "Producto punto 0: los vectores son perpendiculares (90°)."
          : pp > 0 ? "Positivo: apuntan más o menos hacia el mismo lado (ángulo menor que 90°)." : "Negativo: apuntan hacia lados opuestos (ángulo mayor que 90°).";
      } else if (modo === "norma") {
        if (cfg.distancia) {
          var d1 = s.v1 - s.u1, d2 = s.v2 - s.u2;
          guia(s.u1, s.u2, s.v1, s.u2); guia(s.v1, s.u2, s.v1, s.v2);
          flecha(s.u1, s.u2, s.v1, s.v2, "c", "v − u");
          el("svg:circle", { cx: X(s.u1), cy: Y(s.u2), r: 6, class: "w-marca" }, capa);
          el("svg:circle", { cx: X(s.v1), cy: Y(s.v2), r: 6, class: "w-marca" }, capa);
          texto(s.u1, s.u2 - 0.6, "P"); texto(s.v1, s.v2 + 0.4, "Q");
          texto((s.u1 + s.v1) / 2, s.u2 - 0.45, fmt(Math.abs(d1))); texto(s.v1 + 0.5, (s.u2 + s.v2) / 2, fmt(Math.abs(d2)));
          tex(formula, "d(P, Q) = \\sqrt{(" + fmt(s.v1) + " - " + fmt(s.u1) + ")^2 + (" + fmt(s.v2) + " - " + fmt(s.u2) + ")^2} = \\sqrt{" + fmt(d1 * d1 + d2 * d2) + "} \\approx " + fmt(Math.hypot(d1, d2), 2), true);
          explicacion.textContent = "La distancia entre dos puntos es la norma de la flecha que va de uno al otro: Pitágoras con las diferencias.";
        } else {
          guia(0, 0, s.u1, 0); guia(s.u1, 0, s.u1, s.u2);
          texto(s.u1 / 2, -0.5 * Math.sign(s.u2 || 1), fmt(s.u1)); texto(s.u1 + 0.5 * Math.sign(s.u1 || 1), s.u2 / 2, fmt(s.u2));
          flecha(0, 0, s.u1, s.u2, "a", "u");
          tex(formula, "\\|\\ca{u}\\| = \\sqrt{" + (s.u1 < 0 ? "(" + fmt(s.u1) + ")" : fmt(s.u1)) + "^2 + " + (s.u2 < 0 ? "(" + fmt(s.u2) + ")" : fmt(s.u2)) + "^2} = \\sqrt{" + fmt(s.u1 * s.u1 + s.u2 * s.u2) + "} \\approx " + fmt(nu, 2), true);
          explicacion.textContent = "La norma es el largo de la flecha: la hipotenusa del triángulo que forman sus componentes.";
        }
      } else if (modo === "transformacion") {
        var t = s.t, a = 1 + t * (s.a - 1), b = t * s.b, c = t * s.c, d = 1 + t * (s.d - 1);
        function T(x, y) { return [a * x + b * y, c * x + d * y]; }
        for (var gi = -2 * R; gi <= 2 * R; gi++) {
          var p = T(gi, -3 * R), q = T(gi, 3 * R);
          el("svg:line", { x1: X(p[0]), y1: Y(p[1]), x2: X(q[0]), y2: Y(q[1]), class: "w-grilla-t" }, capa);
          p = T(-3 * R, gi); q = T(3 * R, gi);
          el("svg:line", { x1: X(p[0]), y1: Y(p[1]), x2: X(q[0]), y2: Y(q[1]), class: "w-grilla-t" }, capa);
        }
        var extra = "", extraTex = "";
        if (cfg.circulo) {
          var circ = [], elip = [];
          for (var ci = 0; ci <= 120; ci++) {
            var th = 2 * Math.PI * ci / 120, cp = T(Math.cos(th), Math.sin(th));
            circ.push(X(Math.cos(th)).toFixed(1) + "," + Y(Math.sin(th)).toFixed(1));
            elip.push(X(cp[0]).toFixed(1) + "," + Y(cp[1]).toFixed(1));
          }
          el("svg:polyline", { points: circ.join(" "), class: "w-circulo" }, capa);
          el("svg:polygon", { points: elip.join(" "), class: "w-elipse" }, capa);
          var sv = singulares(a, b, c, d), av1 = T(sv.v1[0], sv.v1[1]), av2 = T(sv.v2[0], sv.v2[1]);
          flecha(0, 0, sv.v1[0], sv.v1[1], "a", "v₁", "suave");
          flecha(0, 0, sv.v2[0], sv.v2[1], "b", "v₂", "suave");
          flecha(0, 0, av1[0], av1[1], "a", "σ₁u₁");
          flecha(0, 0, av2[0], av2[1], "b", "σ₂u₂");
          var svA = singulares(s.a, s.b, s.c, s.d);
          extraTex += "\\qquad \\sigma_1 = \\ca{" + fmt(svA.s1, 3) + "} \\qquad \\sigma_2 = \\cb{" + fmt(svA.s2, 3) + "}";
          extra += " El círculo de radio 1 se convierte en una elipse. Sus semiejes miden σ₁ ≈ " + fmt(svA.s1, 2) + " y σ₂ ≈ " + fmt(svA.s2, 2) +
            " (los valores singulares): A lleva las direcciones perpendiculares v₁ y v₂ a los semiejes, que también son perpendiculares.";
        } else {
          el("svg:polygon", { points: [[0, 0], [1, 0], [1, 1], [0, 1]].map(function (q) { return X(q[0]) + "," + Y(q[1]); }).join(" "), class: "w-cuadrado" }, capa);
          el("svg:polygon", { points: [[0, 0], [1, 0], [1, 1], [0, 1]].map(function (q) { var r = T(q[0], q[1]); return X(r[0]) + "," + Y(r[1]); }).join(" "), class: "w-paralelogramo" }, capa);
          flecha(0, 0, a, c, "a", "A·e₁");
          flecha(0, 0, b, d, "b", "A·e₂");
        }
        if (cfg.autovectores) {
          var lista = autos(a, b, c, d), listaA = autos(s.a, s.b, s.c, s.d);
          var escalar = Math.abs(s.b) < 1e-12 && Math.abs(s.c) < 1e-12 && Math.abs(s.a - s.d) < 1e-12;
          lista.forEach(function (o, i) {
            el("svg:line", { x1: X(-3 * R * o.v[0]), y1: Y(-3 * R * o.v[1]), x2: X(3 * R * o.v[0]), y2: Y(3 * R * o.v[1]), class: "w-autorrecta" }, capa);
            var lamA = listaA[i] ? listaA[i].lam : o.lam, sg = o.v[1] < 0 ? -1 : 1;
            if (!escalar) el("svg:text", { x: X(0.82 * R * o.v[0] * sg) + 6, y: Y(0.82 * R * o.v[1] * sg) - 6, class: "w-rotulo-auto" }, rotulos, "λ = " + fmt(Math.round(lamA * 100) / 100));
          });
          if (escalar) {
            extra += " A = " + fmt(s.a) + "·I estira todo por igual: cualquier vector es autovector, con λ = " + fmt(s.a) + ".";
            extraTex += "\\qquad \\lambda = " + fmt(s.a);
          } else if (!listaA.length) {
            extra += " No hay rectas que queden en su lugar: A gira el plano y sus autovalores son números complejos.";
          } else {
            extraTex += "\\qquad " + listaA.map(function (o, i) { return "\\lambda_" + (i + 1) + " = " + fmt(Math.round(o.lam * 1000) / 1000); }).join(",\\ ");
            extra += " Las rectas punteadas son las direcciones que A no gira: ahí A solo estira (por λ). " +
              (listaA.length === 2 ? "Las dos forman un ángulo de " + fmt(Math.acos(Math.abs(listaA[0].v[0] * listaA[1].v[0] + listaA[0].v[1] * listaA[1].v[1])) * 180 / Math.PI, 1) + "°." : "Hay una sola.");
          }
        }
        if (xv) {
          var ax = T(s.x1, s.x2);
          flecha(0, 0, s.x1, s.x2, "d", "x", "suave"); flecha(0, 0, ax[0], ax[1], "d", "A·x");
          if (cfg.autovectores) {
            var nx = Math.hypot(s.x1, s.x2), nax = Math.hypot(ax[0], ax[1]);
            if (nx > 1e-9 && Math.abs(s.x1 * ax[1] - s.x2 * ax[0]) <= 1e-6 * nx * Math.max(nax, 1)) {
              extra = " ¡x es un autovector! A·x queda sobre la misma recta que x: A·x = " + fmt(Math.round((ax[0] * s.x1 + ax[1] * s.x2) / (nx * nx) * 1000) / 1000) + " · x." + extra;
            }
          }
        }
        var det = s.a * s.d - s.b * s.c;
        var m = "\\begin{pmatrix} \\ca{" + fmt(s.a) + "} & \\cb{" + fmt(s.b) + "} \\\\ \\ca{" + fmt(s.c) + "} & \\cb{" + fmt(s.d) + "} \\end{pmatrix}";
        tex(formula, (xv || extraTex ? "\\begin{gathered}" : "") + "A = " + m + (xv ? "\\qquad A \\cdot " + vecTex(s.x1, s.x2) + " = " + vecTex(s.a * s.x1 + s.b * s.x2, s.c * s.x1 + s.d * s.x2) : "") +
          (xv || extraTex ? " \\\\[2pt] " : "\\qquad ") + "\\det A = " + fmt(s.a) + " \\cdot " + fmt(s.d) + " - " + (s.b < 0 ? "(" + fmt(s.b) + ")" : fmt(s.b)) + " \\cdot " + (s.c < 0 ? "(" + fmt(s.c) + ")" : fmt(s.c)) + " = " + fmt(det) + extraTex + (xv || extraTex ? "\\end{gathered}" : ""), true);
        explicacion.textContent = (cfg.circulo ? "" : "Las columnas de A dicen a dónde van e₁ (azul) y e₂ (naranja). ") +
          (Math.abs(det) < 1e-9 ? "Determinante 0: el plano se aplasta sobre una recta (o un punto) y no se puede deshacer: A no tiene inversa."
            : cfg.circulo ? "" : "El cuadradito de área 1 pasa a tener área " + fmt(Math.abs(det)) + (det < 0 ? " y queda dado vuelta (determinante negativo)." : ".")) + extra;
      } else if (modo === "combinacion") {
        var cu1 = s.k * s.u1, cu2 = s.k * s.u2, rc1 = cu1 + s.m * s.v1, rc2 = cu2 + s.m * s.v2, detuv = s.u1 * s.v2 - s.u2 * s.v1;
        var alineados = Math.abs(detuv) < 1e-9;
        if (alineados && (nu > 0 || nv > 0)) {
          var bx = nu > 0 ? s.u1 / nu : s.v1 / nv, by = nu > 0 ? s.u2 / nu : s.v2 / nv;
          el("svg:line", { x1: X(-3 * R * bx), y1: Y(-3 * R * by), x2: X(3 * R * bx), y2: Y(3 * R * by), class: "w-generado" }, capa);
        } else if (!alineados) {
          el("svg:rect", { x: M, y: M, width: W - 2 * M, height: H - 2 * M, class: "w-generado-plano" }, capa);
        }
        rastro.forEach(function (p) { el("svg:circle", { cx: X(p[0]), cy: Y(p[1]), r: 2.4, class: "w-rastro" }, capa); });
        if (objetivo) {
          el("svg:circle", { cx: X(objetivo[0]), cy: Y(objetivo[1]), r: 9, class: "w-objetivo" }, capa);
          texto(objetivo[0], objetivo[1] + 0.55, "objetivo");
        }
        flecha(0, 0, s.u1, s.u2, "a", "u", "suave");
        flecha(0, 0, s.v1, s.v2, "b", "v", "suave");
        flecha(0, 0, cu1, cu2, "a", "αu");
        flecha(cu1, cu2, rc1, rc2, "b", "βv");
        flecha(0, 0, rc1, rc2, "c", "αu + βv");
        tex(formula, "\\cd{\\alpha}\\,\\ca{u} + \\cd{\\beta}\\,\\cb{v} = \\cd{" + fmt(s.k) + "} \\ca{" + vecTex(s.u1, s.u2) + "} + \\cd{" + fmt(s.m) + "} \\cb{" + vecTex(s.v1, s.v2) + "} = \\cc{" + vecTex(rc1, rc2) + "}", true);
        var llego = objetivo && Math.abs(rc1 - objetivo[0]) < 1e-9 && Math.abs(rc2 - objetivo[1]) < 1e-9;
        explicacion.textContent = (llego ? "¡Llegaste al objetivo! " : "") + (alineados
          ? "u y v están sobre la misma recta: combinándolos solo se llega a puntos de esa recta (la línea punteada). El espacio generado es una recta."
          : "u y v apuntan en direcciones distintas: eligiendo bien α y β se llega a cualquier punto del plano. El espacio generado es todo el plano.");
      } else if (modo === "proyeccion") {
        var uu = s.u1 * s.u1 + s.u2 * s.u2, uv = s.u1 * s.v1 + s.u2 * s.v2;
        if (uu > 0) {
          var fct = uv / uu, q1 = fct * s.u1, q2 = fct * s.u2, e1 = s.v1 - q1, e2 = s.v2 - q2, ne = Math.hypot(e1, e2);
          el("svg:line", { x1: X(-3 * R * s.u1 / nu), y1: Y(-3 * R * s.u2 / nu), x2: X(3 * R * s.u1 / nu), y2: Y(3 * R * s.u2 / nu), class: "w-generado" }, capa);
          if (ne > 1e-9 && Math.hypot(q1, q2) > 1e-9) {
            var lado = 0.3 * R / 5, a1 = s.u1 / nu * lado, a2 = s.u2 / nu * lado, b1 = e1 / ne * lado, b2 = e2 / ne * lado;
            var sgn = fct >= 0 ? -1 : 1;
            el("svg:polyline", { points: [[q1 + sgn * a1, q2 + sgn * a2], [q1 + sgn * a1 + b1, q2 + sgn * a2 + b2], [q1 + b1, q2 + b2]].map(function (p) { return X(p[0]) + "," + Y(p[1]); }).join(" "), class: "w-angulo-recto" }, capa);
          }
          flecha(0, 0, s.u1, s.u2, "a", "u");
          flecha(0, 0, s.v1, s.v2, "b", "v");
          flecha(0, 0, q1, q2, "c", "p");
          flecha(q1, q2, s.v1, s.v2, "d", "v − p", "suave");
          tex(formula, "\\cc{p} = \\frac{\\ca{u} \\cdot \\cb{v}}{\\ca{u} \\cdot \\ca{u}}\\,\\ca{u} = \\frac{" + fmt(uv) + "}{" + fmt(uu) + "} \\ca{" + vecTex(s.u1, s.u2) + "} = \\cc{" + vecTex(q1, q2) + "}" +
            "\\qquad \\cd{v - p} = \\cd{" + vecTex(e1, e2) + "} \\qquad \\ca{u} \\cdot (\\cd{v - p}) = " + fmt(s.u1 * e1 + s.u2 * e2, 3), true);
          explicacion.textContent = "p es la sombra de v sobre la recta de u: el punto de esa recta más cercano a v. " +
            "Lo que sobra, v − p, es perpendicular a u (producto punto 0) y mide " + fmt(ne, 2) + ": es la distancia de v a la recta.";
        } else {
          flecha(0, 0, s.v1, s.v2, "b", "v");
          tex(formula, "u = 0", true);
          explicacion.textContent = "Con u = 0 no hay recta sobre la cual proyectar.";
        }
      }
      if (enNumpy) mostrarNumpy();
    }

    /* Con numpy: true, debajo de la fórmula se ve la misma cuenta escrita en NumPy, con su resultado. */
    function pyNum(x) { return Number.isInteger(x) ? String(x) : String(+x.toFixed(4)); }
    function pyFloat(x) { var t = pyNum(x); return /[.e]/.test(t) ? t : t + ".0"; }
    function pyArr(xs) { return "np.array([" + xs.map(pyNum).join(", ") + "])"; }
    function pyRes(xs) { return "array([" + xs.map(pyNum).join(", ") + "])"; }
    function mostrarNumpy() {
      var L = [], P = [s.u1, s.u2], Q = [s.v1, s.v2];
      if (modo === "transformacion") {
        L.push(["A = np.array([[" + pyNum(s.a) + ", " + pyNum(s.b) + "], [" + pyNum(s.c) + ", " + pyNum(s.d) + "]])"]);
        if (xv) {
          L.push(["x = " + pyArr([s.x1, s.x2])]);
          L.push(["A @ x", pyRes([s.a * s.x1 + s.b * s.x2, s.c * s.x1 + s.d * s.x2])]);
        }
        L.push(["np.linalg.det(A)", pyFloat(s.a * s.d - s.b * s.c)]);
        if (cfg.autovectores) {
          var la = autos(s.a, s.b, s.c, s.d);
          L.push(["np.linalg.eigvals(A)", la.length ? pyRes(la.map(function (o) { return o.lam; }).concat(la.length === 1 ? [la[0].lam] : [])) : "(dos números complejos)"]);
        }
        if (cfg.circulo) { var sa = singulares(s.a, s.b, s.c, s.d); L.push(["np.linalg.svd(A, compute_uv=False)", pyRes([sa.s1, sa.s2])]); }
      } else if (modo === "combinacion") {
        L.push(["u = " + pyArr(P)], ["v = " + pyArr(Q)], ["a, b = " + pyNum(s.k) + ", " + pyNum(s.m)],
               ["a * u + b * v", pyRes([s.k * P[0] + s.m * Q[0], s.k * P[1] + s.m * Q[1]])]);
      } else if (modo === "proyeccion") {
        var uu2 = P[0] * P[0] + P[1] * P[1], fc = uu2 ? (P[0] * Q[0] + P[1] * Q[1]) / uu2 : NaN;
        L.push(["u = " + pyArr(P)], ["v = " + pyArr(Q)], ["p = (u @ v) / (u @ u) * u", pyRes([fc * P[0], fc * P[1]])], ["u @ (v - p)", pyFloat(0)]);
      } else if (modo === "norma" && cfg.distancia) {
        L.push(["P = " + pyArr(P)], ["Q = " + pyArr(Q)], ["np.linalg.norm(Q - P)", pyFloat(Math.hypot(Q[0] - P[0], Q[1] - P[1]))]);
      } else {
        L.push(["u = " + pyArr(P)]);
        if (modo === "suma" || modo === "punto") L.push(["v = " + pyArr(Q)]);
        if (modo === "suma") L.push(["u + v", pyRes([P[0] + Q[0], P[1] + Q[1]])]);
        if (modo === "escalar") L.push(["k = " + pyNum(s.k)], ["k * u", pyRes([s.k * P[0], s.k * P[1]])]);
        if (modo === "norma") L.push(["np.linalg.norm(u)", pyFloat(Math.hypot(P[0], P[1]))]);
        if (modo === "punto") {
          var pp = P[0] * Q[0] + P[1] * Q[1], nn = Math.hypot(P[0], P[1]) * Math.hypot(Q[0], Q[1]);
          L.push(["u @ v", pyNum(pp)]);
          if (nn > 0) L.push(["np.degrees(np.arccos(u @ v / (np.linalg.norm(u) * np.linalg.norm(v))))", pyFloat(Math.acos(Math.max(-1, Math.min(1, pp / nn))) * 180 / Math.PI)]);
        }
      }
      enNumpy.innerHTML = "";
      L.forEach(function (fila, i) {
        if (i) enNumpy.appendChild(document.createTextNode("\n"));
        enNumpy.appendChild(document.createTextNode(fila[0]));
        if (fila.length > 1) el("span", { class: "py-com" }, enNumpy, "   # → " + fila[1]);
      });
    }

    function deslizador(nombre, etiqueta, min, max, paso) {
      return control(controles, { nombre: nombre, etiqueta: etiqueta, min: min, max: max, paso: paso, valor: s[nombre] }, function (val) { s[nombre] = val; dibujar(); });
    }
    var pasoC = cfg.paso || 0.5;
    if (modo === "transformacion") {
      var cx1, cx2;
      ["a", "b", "c", "d"].forEach(function (n) {
        if (cfg.simetrica && n === "c") return;
        if (cfg.simetrica && n === "b") {
          control(controles, { nombre: "b", etiqueta: "b = c", min: -3, max: 3, paso: 0.5, valor: s.b }, function (val) { s.b = val; s.c = val; dibujar(); });
          return;
        }
        deslizador(n, n, -3, 3, 0.5);
      });
      if (xv) { cx1 = deslizador("x1", "x_1", -R, R, pasoC); cx2 = deslizador("x2", "x_2", -R, R, pasoC); }
      if (xv && cfg.autovectores) {
        /* Girar x alrededor del origen: se frena un momento cada vez que cruza un autovector. */
        var giro = null, bGiro;
        bGiro = boton(botones, "▶ Girar x", function () {
          if (giro) { cancelAnimationFrame(giro); giro = null; bGiro.textContent = "▶ Girar x"; return; }
          bGiro.textContent = "⏸ Pausar";
          var radio = Math.hypot(s.x1, s.x2) || 2, ang = Math.atan2(s.x2, s.x1), antes = null, pausa = 0;
          function cruz(th) { var c = Math.cos(th), sn = Math.sin(th); return c * (s.c * c + s.d * sn) - sn * (s.a * c + s.b * sn); }
          (function cuadro(tt) {
            if (antes === null) antes = tt;
            var dt = tt - antes; antes = tt;
            if (tt >= pausa) {
              var nuevo = ang + dt * 0.0009, c0 = cruz(ang), c1 = cruz(nuevo);
              if (c0 !== 0 && c0 * c1 < 0) {
                var lo = ang, hi = nuevo;
                for (var it = 0; it < 40; it++) { var md = (lo + hi) / 2; if (cruz(lo) * cruz(md) <= 0) hi = md; else lo = md; }
                nuevo = hi; pausa = tt + 1400;
              }
              ang = nuevo;
              s.x1 = radio * Math.cos(ang); s.x2 = radio * Math.sin(ang);
              cx1.poner(s.x1); cx2.poner(s.x2); dibujar();
            }
            giro = requestAnimationFrame(cuadro);
          })(performance.now());
        });
      }
      var anim = null;
      boton(botones, "▶ Ver la transformación", function () {
        if (anim) cancelAnimationFrame(anim);
        var inicio = null;
        (function cuadro(tt) {
          if (inicio === null) inicio = tt;
          s.t = reducirMovimiento ? 1 : Math.min(1, (tt - inicio) / 2200);
          dibujar();
          anim = s.t < 1 ? requestAnimationFrame(cuadro) : null;
        })(performance.now());
      });
    } else {
      deslizador("u1", "u_1", -R, R, pasoC); deslizador("u2", "u_2", -R, R, pasoC);
      if (modo === "suma" || modo === "punto" || modo === "combinacion" || modo === "proyeccion" || (modo === "norma" && cfg.distancia)) {
        deslizador("v1", "v_1", -R, R, pasoC); deslizador("v2", "v_2", -R, R, pasoC);
      }
      if (modo === "combinacion") {
        var cA = deslizador("k", "\\alpha", -3, 3, 0.25), cB = deslizador("m", "\\beta", -3, 3, 0.25), recorrer = null, bRec;
        bRec = boton(botones, "▶ Recorrer combinaciones", function () {
          if (recorrer) { cancelAnimationFrame(recorrer); recorrer = null; bRec.textContent = "▶ Recorrer combinaciones"; return; }
          bRec.textContent = "⏸ Pausar"; rastro = [];
          var inicio = null;
          (function cuadro(tt) {
            if (inicio === null) inicio = tt;
            var q = tt - inicio;
            s.k = 3 * Math.sin(q / 1100); s.m = 3 * Math.sin(q / 1530 + 1);
            cA.poner(s.k); cB.poner(s.m);
            rastro.push([s.k * s.u1 + s.m * s.v1, s.k * s.u2 + s.m * s.v2]);
            if (rastro.length > 700) rastro.shift();
            dibujar();
            recorrer = requestAnimationFrame(cuadro);
          })(performance.now());
        });
      }
      if (modo === "escalar") {
        var ck = deslizador("k", "k", -3, 3, 0.25), animK = null;
        boton(botones, "▶ Animar k", function () {
          if (animK) { cancelAnimationFrame(animK); animK = null; return; }
          var inicio = null;
          (function cuadro(tt) {
            if (inicio === null) inicio = tt;
            s.k = Math.round(3 * Math.sin((tt - inicio) / 1500) * 4) / 4; ck.poner(s.k); dibujar();
            animK = requestAnimationFrame(cuadro);
          })(performance.now());
        });
      }
    }
    if (!botones.children.length) botones.remove();
    dibujar();
  }

  /* --------------------------------------------- distribución de probabilidad */

  function distribucion(nodo, cfg) {
    var valores = {};
    (cfg.parametros || []).forEach(function (p) { valores[p.nombre] = +p.valor; });
    var termino = compilar(cfg.termino);
    var desde = compilar(String(cfg.desde === undefined ? 0 : cfg.desde)), hasta = compilar(String(cfg.hasta));
    var acum = cfg.acumulada !== undefined ? compilar(String(cfg.acumulada)) : null;
    var W = 640, H = 300, M = 34;
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Distribución de probabilidad" }, nodo);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var botones = el("div", { class: "w-botones" }, nodo);

    function dibujar() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var a = Math.round(desde(valores)), b = Math.round(hasta(valores));
      if (b - a > 60) b = a + 60;
      var ks = [], ps = [];
      for (var k = a; k <= b; k++) { var p; try { p = termino(Object.assign({}, valores, { k: k })); } catch (e) { p = 0; } ks.push(k); ps.push(isFinite(p) ? p : 0); }
      var total = 0, mu = 0;
      ps.forEach(function (p, i) { total += p; mu += ks[i] * p; });
      var va = 0; ps.forEach(function (p, i) { va += (ks[i] - mu) * (ks[i] - mu) * p; });
      var c = acum ? acum(valores) : NaN, pac = 0;
      var mayor = Math.max.apply(null, ps.concat([1e-9]));
      var sdN = Math.sqrt(va);
      if (cfg.normal && sdN > 0) mayor = Math.max(mayor, 1 / (sdN * Math.sqrt(2 * Math.PI)));
      var ancho = (W - 2 * M) / ks.length, base = H - M;
      function Xk(x) { return M + (x - a + 0.5) * ancho; }
      el("svg:line", { x1: M, x2: W - M, y1: base, y2: base, class: "w-eje" }, svg);
      ps.forEach(function (p, i) {
        var h = p / mayor * (H - 2 * M - 50), marcada = acum && ks[i] <= c + 1e-9;
        if (marcada) pac += p;
        el("svg:rect", { x: M + i * ancho + ancho * 0.12, y: base - h, width: ancho * 0.76, height: Math.max(h, 0.5), rx: 2, class: "w-barra" + (acum ? (marcada ? " activa" : "") : " activa") }, svg);
        if (ks.length <= 16) el("svg:text", { x: Xk(ks[i]), y: base - h - 6, class: "w-num", "text-anchor": "middle" }, svg, fmt(p, ks.length <= 11 ? 3 : 2));
        if (ks.length <= 25 || ks[i] % 5 === 0) el("svg:text", { x: Xk(ks[i]), y: H - 12, class: "w-num", "text-anchor": "middle" }, svg, String(ks[i]));
      });
      var sd = Math.sqrt(va);
      if (cfg.normal && sd > 0) {
        /* La campana normal con la misma media y el mismo desvío, a la misma escala que las barras. */
        var dN = "";
        for (var q = 0; q <= 200; q++) {
          var xq = a - 0.5 + (b - a + 1) * q / 200, dens = Math.exp(-(xq - mu) * (xq - mu) / (2 * sd * sd)) / (sd * Math.sqrt(2 * Math.PI));
          dN += (q ? "L" : "M") + Xk(xq).toFixed(1) + " " + (base - dens / mayor * (H - 2 * M - 50)).toFixed(1);
        }
        el("svg:path", { d: dN, class: "w-curva b", fill: "none" }, svg);
      }
      if (cfg.media !== false && isFinite(mu)) {
        el("svg:line", { x1: Xk(mu), x2: Xk(mu), y1: M - 6, y2: base, class: "w-media" }, svg);
        el("svg:text", { x: Xk(mu) + 6, y: M + 4, class: "w-coord" }, svg, "μ = " + fmt(mu, 2));
        el("svg:line", { x1: Xk(mu - sd), x2: Xk(mu + sd), y1: M + 14, y2: M + 14, class: "w-desvio" }, svg);
        el("svg:text", { x: Xk(mu + sd) + 6, y: M + 18, class: "w-num" }, svg, "μ ± σ");
      }
      valores.media = mu; valores.varianza = va; valores.desvio = sd; valores.total = total; valores.acum = pac;
      tex(formula, cfg.formula ? plantilla(cfg.formula, valores)
        : "\\mu = E[X] = " + fmt(mu, 3) + "\\qquad \\sigma^2 = \\operatorname{Var}(X) = " + fmt(va, 3) + "\\qquad \\sigma = " + fmt(sd, 3), true);
      explicacion.textContent = acum ? "Barras marcadas: P(X ≤ " + fmt(c) + ") = " + fmt(pac, 4) + "."
        : "Cada barra es la probabilidad de un valor. Todas juntas suman " + fmt(total, 3) + ". La línea es la media: el punto de equilibrio de las barras.";
    }
    var porNombre = {};
    (cfg.parametros || []).forEach(function (p) {
      porNombre[p.nombre] = control(controles, p, function (v) { valores[p.nombre] = v; dibujar(); });
    });
    if (cfg.animar && porNombre[cfg.animar]) {
      var param = cfg.parametros.filter(function (p) { return p.nombre === cfg.animar; })[0], anim = null;
      boton(botones, "▶ Animar", function () {
        if (anim) { cancelAnimationFrame(anim); anim = null; return; }
        var inicio = null;
        (function cuadro(t) {
          if (inicio === null) inicio = t;
          var fase = (Math.sin((t - inicio) / 1600 - Math.PI / 2) + 1) / 2, paso = +(param.paso || 1);
          var v = Math.round((param.min + fase * (param.max - param.min)) / paso) * paso;
          valores[param.nombre] = v; porNombre[param.nombre].poner(v); dibujar();
          anim = requestAnimationFrame(cuadro);
        })(performance.now());
      });
    }
    if (!botones.children.length) botones.remove();
    dibujar();
  }

  /* ------------------------------------- campo: funciones de dos variables */

  var VIRIDIS = [[68, 1, 84], [65, 68, 135], [42, 120, 142], [34, 168, 132], [122, 209, 81], [253, 231, 37]];
  function colorMapa(t, luz) {
    t = Math.max(0, Math.min(1, isFinite(t) ? t : 0));
    var s = t * (VIRIDIS.length - 1), i = Math.min(VIRIDIS.length - 2, Math.floor(s)), f = s - i, k = luz === undefined ? 1 : luz;
    return VIRIDIS[i].map(function (c, j) { return Math.round((c + (VIRIDIS[i + 1][j] - c) * f) * k); });
  }
  function rgb(c) { return "rgb(" + c.join(",") + ")"; }

  /* Generador pseudoaleatorio con semilla (mulberry32): el mismo dibujo cada vez que se abre la página. */
  function azar(semilla) {
    var a = semilla >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function normalAzar(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }

  /* Curvas de nivel con «marching squares»: en cada celda de la grilla, los segmentos
     por donde la función cruza el valor buscado. G[j][i] es el valor en el nodo (i, j). */
  function cortarNivel(p, q, nivel) { return (nivel - p) / (q - p); }
  function nivelesGrilla(G, nx, ny, nivel) {
    var seg = [];
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var a = G[j][i], b = G[j][i + 1], c = G[j + 1][i + 1], d = G[j + 1][i];
      if (!(isFinite(a) && isFinite(b) && isFinite(c) && isFinite(d))) continue;
      var caso = (a > nivel ? 1 : 0) | (b > nivel ? 2 : 0) | (c > nivel ? 4 : 0) | (d > nivel ? 8 : 0);
      if (caso === 0 || caso === 15) continue;
      var ab = [i + cortarNivel(a, b, nivel), j], bc = [i + 1, j + cortarNivel(b, c, nivel)];
      var dc = [i + cortarNivel(d, c, nivel), j + 1], ad = [i, j + cortarNivel(a, d, nivel)];
      var centroAlto = (a + b + c + d) / 4 > nivel;
      switch (caso) {
        case 1: case 14: seg.push([ad, ab]); break;
        case 2: case 13: seg.push([ab, bc]); break;
        case 3: case 12: seg.push([ad, bc]); break;
        case 4: case 11: seg.push([bc, dc]); break;
        case 6: case 9: seg.push([ab, dc]); break;
        case 7: case 8: seg.push([ad, dc]); break;
        case 5:
          if (centroAlto) { seg.push([ab, bc]); seg.push([ad, dc]); } else { seg.push([ad, ab]); seg.push([bc, dc]); }
          break;
        case 10:
          if (centroAlto) { seg.push([ad, ab]); seg.push([bc, dc]); } else { seg.push([ab, bc]); seg.push([ad, dc]); }
          break;
      }
    }
    return seg;
  }

  var COLOR_CAMINO = ["b", "d", "c", "a"];

  function campo(nodo, cfg) {
    var W = 500, H = 500, M = 34;
    var x0 = (cfg.x || [-3, 3])[0], x1 = (cfg.x || [-3, 3])[1];
    var y0 = (cfg.y || [-3, 3])[0], y1 = (cfg.y || [-3, 3])[1];
    var valores = {};
    var defs = cfg.parametros || [];
    defs.forEach(function (p) { valores[p.nombre] = +p.valor; });
    var f = cfg.expr ? compilar(cfg.expr) : null;
    var g = cfg.restriccion ? compilar(cfg.restriccion) : null;
    function cfgNum(v) { return compilar(String(v)); }
    function num(c) { try { var v = c(valores); return typeof v === "number" ? v : NaN; } catch (e) { return NaN; } }
    var amb = {};
    function preparar() { amb = Object.assign({}, valores); }
    function evaluar(fn, x, y) {
      if (!fn) return NaN;
      amb.x = x; amb.y = y;
      var v;
      try { v = fn(amb); } catch (e) { v = NaN; }
      return isFinite(v) ? v : NaN;
    }
    function F(x, y) { return evaluar(f, x, y); }
    var hx = (x1 - x0) * 1e-4, hy = (y1 - y0) * 1e-4;
    function grad(fn, x, y) {
      return [(evaluar(fn, x + hx, y) - evaluar(fn, x - hx, y)) / (2 * hx), (evaluar(fn, x, y + hy) - evaluar(fn, x, y - hy)) / (2 * hy)];
    }
    function hess(x, y) {
      var h = (x1 - x0) * 2e-3, k = (y1 - y0) * 2e-3, c = F(x, y);
      return [(F(x + h, y) - 2 * c + F(x - h, y)) / (h * h),
              (F(x + h, y + k) - F(x + h, y - k) - F(x - h, y + k) + F(x - h, y - k)) / (4 * h * k),
              (F(x, y + k) - 2 * c + F(x, y - k)) / (k * k)];
    }

    function X(x) { return M + (x - x0) / (x1 - x0) * (W - 2 * M); }
    function Y(y) { return H - M - (y - y0) / (y1 - y0) * (H - 2 * M); }

    var paneles = el("div", { class: "w-campo" }, nodo);
    var id = Math.random().toString(36).slice(2, 8);
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": cfg.titulo || "Mapa de una función de dos variables" }, paneles);
    var sdefs = el("svg:defs", null, svg);
    var clip = el("svg:clipPath", { id: "cc" + id }, sdefs);
    el("svg:rect", { x: M, y: M, width: W - 2 * M, height: H - 2 * M }, clip);
    ["a", "b", "c", "d"].forEach(function (c) {
      var mk = el("svg:marker", { id: "fc" + c + id, viewBox: "0 0 10 10", refX: 8.5, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto", class: "w-punta " + c }, sdefs);
      el("svg:path", { d: "M0 0 L10 5 L0 10 z" }, mk);
    });
    var imagen = el("svg:image", { x: M, y: M, width: W - 2 * M, height: H - 2 * M, preserveAspectRatio: "none", class: "w-calor" }, svg);
    var ejes = el("svg:g", null, svg);
    var paso = pasoBonito(x1 - x0), pasoY = pasoBonito(y1 - y0);
    for (var gx = Math.ceil(x0 / paso) * paso; gx <= x1 + 1e-9; gx += paso) {
      el("svg:line", { x1: X(gx), x2: X(gx), y1: M, y2: H - M, class: "w-grilla tenue" }, ejes);
      el("svg:text", { x: X(gx), y: H - M + 16, class: "w-num", "text-anchor": "middle" }, ejes, fmt(gx));
    }
    for (var gy = Math.ceil(y0 / pasoY) * pasoY; gy <= y1 + 1e-9; gy += pasoY) {
      el("svg:line", { x1: M, x2: W - M, y1: Y(gy), y2: Y(gy), class: "w-grilla tenue" }, ejes);
      el("svg:text", { x: M - 6, y: Y(gy) + 4, class: "w-num", "text-anchor": "end" }, ejes, fmt(gy));
    }
    if (y0 <= 0 && y1 >= 0) el("svg:line", { x1: M, x2: W - M, y1: Y(0), y2: Y(0), class: "w-eje" }, ejes);
    if (x0 <= 0 && x1 >= 0) el("svg:line", { x1: X(0), x2: X(0), y1: M, y2: H - M, class: "w-eje" }, ejes);
    var nombres = cfg.ejes || ["x", "y"];
    el("svg:text", { x: W - M + 6, y: H - M + 16, class: "w-num" }, ejes, nombres[0]);
    el("svg:text", { x: M - 6, y: M - 10, class: "w-num", "text-anchor": "end" }, ejes, nombres[1]);
    var capa = el("svg:g", { "clip-path": "url(#cc" + id + ")" }, svg);
    var rotulos = el("svg:g", null, svg);
    var lectura = el("svg:text", { x: W - M, y: M - 10, class: "w-coord", "text-anchor": "end" }, svg);

    /* Vista 3D: la superficie z = f(x, y), que se gira arrastrando o con el deslizador. */
    var svg3 = null, capa3 = null, az = ((cfg.giro === undefined ? -35 : +cfg.giro) * Math.PI) / 180, elev = 30 * Math.PI / 180;
    var W3 = 500, H3 = 440, zr = cfg.z ? [+cfg.z[0], +cfg.z[1]] : null, ALTO = cfg.alto === undefined ? 1.2 : +cfg.alto;
    if (cfg.vista3d && f) {
      svg3 = el("svg:svg", { viewBox: "0 0 " + W3 + " " + H3, role: "img", "aria-label": "La misma función como superficie en 3D", class: "w-vista3d" }, paneles);
      capa3 = el("svg:g", null, svg3);
    }

    var nota = f ? el("p", { class: "w-nota" }, nodo, (svg3 ? "Izquierda: el mapa visto desde arriba. Derecha: la superficie z = f(x, y), que podés girar arrastrándola. " : "") +
      "Colores: violeta = valores bajos, amarillo = valores altos. Cada curva une los puntos donde f vale lo mismo (como las curvas de nivel de un mapa de montaña).") : null;
    var formula = cfg.formula ? el("div", { class: "w-formula", "aria-live": "polite" }, nodo) : null;
    var explicacion = cfg.explicacion ? el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo) : null;
    var leyenda = null;
    var descensos = cfg.descenso ? (Array.isArray(cfg.descenso) ? cfg.descenso : [cfg.descenso]) : [];
    if (descensos.some(function (d) { return d.etiqueta; })) {
      leyenda = el("div", { class: "w-leyenda" }, nodo);
      descensos.forEach(function (d, i) { if (d.etiqueta) el("span", { class: COLOR_CAMINO[i % 4] }, leyenda, "● " + d.etiqueta); });
    }
    if (nota && leyenda) nodo.insertBefore(leyenda, nota);
    var controles = el("div", { class: "w-controles" }, nodo);
    var botones = el("div", { class: "w-botones" }, nodo);

    var punto = cfg.punto ? { x: cfgNum(cfg.punto.x), y: cfgNum(cfg.punto.y) } : null;
    var gradCfg = cfg.gradiente ? (cfg.gradiente === true ? {} : cfg.gradiente) : null;
    var escalaGrad = gradCfg && gradCfg.escala !== undefined ? +gradCfg.escala : 1;
    var direccion = cfg.direccion !== undefined ? cfgNum(cfg.direccion) : null;
    var region = cfg.region ? { xa: cfgNum(cfg.region.x[0]), xb: cfgNum(cfg.region.x[1]), ya: cfgNum(cfg.region.y[0]), yb: cfgNum(cfg.region.y[1]), n: cfgNum(cfg.region.n || 4) } : null;
    var nube = cfg.nube || null;
    var semilla = +(cfg.semilla || 7);
    var mostrarPasos = null;

    function caminoDescenso(d, idx) {
      var px = num(cfgNum(d.inicio[0])), py = num(cfgNum(d.inicio[1])), eta = num(cfgNum(d.eta));
      var n = Math.max(0, Math.min(500, Math.round(num(cfgNum(d.pasos === undefined ? 20 : d.pasos)))));
      var metodo = d.metodo || "gd", beta = d.beta !== undefined ? num(cfgNum(d.beta)) : 0.9, ruido = d.ruido !== undefined ? num(cfgNum(d.ruido)) : 0;
      var b2 = 0.999, vx = 0, vy = 0, mx = 0, my = 0, sx = 0, sy = 0, r = azar(semilla * 7919 + idx * 104729);
      var camino = [[px, py]], lejos = 40 * Math.max(x1 - x0, y1 - y0);
      for (var k = 1; k <= n; k++) {
        var gr = grad(f, px, py), gx = gr[0], gy = gr[1];
        if (!isFinite(gx) || !isFinite(gy)) break;
        if (metodo === "sgd") { gx += ruido * normalAzar(r); gy += ruido * normalAzar(r); }
        if (metodo === "momentum") {
          vx = beta * vx + gx; vy = beta * vy + gy;
          px -= eta * vx; py -= eta * vy;
        } else if (metodo === "adam") {
          mx = beta * mx + (1 - beta) * gx; my = beta * my + (1 - beta) * gy;
          sx = b2 * sx + (1 - b2) * gx * gx; sy = b2 * sy + (1 - b2) * gy * gy;
          var c1 = 1 - Math.pow(beta, k), c2 = 1 - Math.pow(b2, k);
          px -= eta * (mx / c1) / (Math.sqrt(sx / c2) + 1e-8);
          py -= eta * (my / c1) / (Math.sqrt(sy / c2) + 1e-8);
        } else {
          px -= eta * gx; py -= eta * gy;
        }
        camino.push([px, py]);
        if (!(Math.abs(px) < lejos && Math.abs(py) < lejos)) break;
      }
      return camino;
    }

    function puntosNube() {
      var n = Math.max(2, Math.min(2000, Math.round(num(cfgNum(nube.n || 200)))));
      var rho = Math.max(-1, Math.min(1, num(cfgNum(nube.rho === undefined ? 0 : nube.rho))));
      var sx = num(cfgNum(nube.sx === undefined ? 1 : nube.sx)), sy = num(cfgNum(nube.sy === undefined ? 1 : nube.sy));
      var mx = num(cfgNum(nube.mx === undefined ? 0 : nube.mx)), my = num(cfgNum(nube.my === undefined ? 0 : nube.my));
      var r = azar(semilla), pts = [];
      for (var i = 0; i < n; i++) {
        var z1 = normalAzar(r), z2 = normalAzar(r);
        pts.push([mx + sx * z1, my + sy * (rho * z1 + Math.sqrt(1 - rho * rho) * z2)]);
      }
      return pts;
    }

    function flecha(xa, ya, xb, yb, color, etiqueta) {
      var largo = Math.hypot(X(xb) - X(xa), Y(yb) - Y(ya));
      el("svg:line", { x1: X(xa), y1: Y(ya), x2: X(xb), y2: Y(yb), class: "w-vector " + color, "marker-end": largo > 4 ? "url(#fc" + color + id + ")" : null }, capa);
      if (etiqueta) el("svg:text", { x: X(xb) + 8, y: Y(yb) - 8, class: "w-rotulo-vector " + color }, rotulos, etiqueta);
    }
    function limpiar(gr) { while (gr.firstChild) gr.removeChild(gr.firstChild); }
    function trazos(seg, nx, ny, xa, xb, ya, yb) {
      return seg.map(function (s) {
        return "M" + X(xa + s[0][0] / nx * (xb - xa)).toFixed(1) + " " + Y(ya + s[0][1] / ny * (yb - ya)).toFixed(1) +
               "L" + X(xa + s[1][0] / nx * (xb - xa)).toFixed(1) + " " + Y(ya + s[1][1] / ny * (yb - ya)).toFixed(1);
      }).join("");
    }
    function grilla(fn, n) {
      var G = [], lo = Infinity, hi = -Infinity;
      for (var j = 0; j <= n; j++) {
        var fila = [];
        for (var i = 0; i <= n; i++) {
          var v = evaluar(fn, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n);
          fila.push(v);
          if (isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
        }
        G.push(fila);
      }
      return { G: G, lo: lo, hi: hi };
    }

    var lienzo = document.createElement("canvas");
    var caminos = [], segRestr = [], nubePts = [], cortes = [];

    function dibujar() {
      preparar();
      limpiar(capa); limpiar(rotulos);
      var NG = 80, datos = f ? grilla(f, NG) : null;
      if (datos && !zr) zr = cfg.z ? zr : [datos.lo, datos.hi > datos.lo ? datos.hi : datos.lo + 1];
      /* Mapa de calor: un píxel por punto de una grilla de 100 × 100. */
      if (f && lienzo.getContext) {
        var R = 100, ctx = (lienzo.width = R, lienzo.height = R, lienzo.getContext("2d"));
        if (ctx) {
          var img = ctx.createImageData(R, R), lo = zr[0], hi = zr[1];
          for (var py = 0; py < R; py++) for (var px = 0; px < R; px++) {
            var v = F(x0 + (x1 - x0) * (px + 0.5) / R, y1 - (y1 - y0) * (py + 0.5) / R);
            var c = colorMapa((v - lo) / (hi - lo)), o = 4 * (py * R + px);
            img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = isFinite(v) ? 255 : 0;
          }
          ctx.putImageData(img, 0, 0);
          imagen.setAttribute("href", lienzo.toDataURL());
        }
      }
      if (datos) {
        var lista = Array.isArray(cfg.niveles) ? cfg.niveles.map(Number) : [];
        if (!lista.length) {
          var nn = cfg.niveles ? +cfg.niveles : 12, lo2 = zr[0], hi2 = zr[1];
          for (var k = 0; k < nn; k++) lista.push(lo2 + (hi2 - lo2) * (k + 0.5) / nn);
        }
        var d = "";
        lista.forEach(function (nivel) { d += trazos(nivelesGrilla(datos.G, NG, NG, nivel), NG, NG, x0, x1, y0, y1); });
        el("svg:path", { d: d, class: "w-nivel" }, capa);
      }
      segRestr = [];
      if (g) {
        var dg = grilla(g, 120);
        segRestr = nivelesGrilla(dg.G, 120, 120, 0);
        el("svg:path", { d: trazos(segRestr, 120, 120, x0, x1, y0, y1), class: "w-restriccion" }, capa);
      }
      if (region) {
        var ra = num(region.xa), rb = num(region.xb), rc = num(region.ya), rd = num(region.yb);
        var rn = Math.max(1, Math.min(40, Math.round(num(region.n)))), dx = (rb - ra) / rn, dy = (rd - rc) / rn, total = 0;
        for (var ii = 0; ii < rn; ii++) for (var jj = 0; jj < rn; jj++) {
          var cx = ra + (ii + 0.5) * dx, cy = rc + (jj + 0.5) * dy, alto = F(cx, cy);
          if (isFinite(alto)) total += alto * dx * dy;
          el("svg:rect", { x: Math.min(X(ra + ii * dx), X(ra + (ii + 1) * dx)), y: Math.min(Y(rc + jj * dy), Y(rc + (jj + 1) * dy)),
            width: Math.abs(X(ra + (ii + 1) * dx) - X(ra + ii * dx)), height: Math.abs(Y(rc + (jj + 1) * dy) - Y(rc + jj * dy)), class: "w-region" }, capa);
          if (rn <= 10) el("svg:circle", { cx: X(cx), cy: Y(cy), r: 2.5, class: "w-region-centro" }, capa);
        }
        valores.integral = total;
      }
      nubePts = [];
      if (nube) {
        nubePts = puntosNube();
        var n = nubePts.length, sxm = 0, sym = 0;
        nubePts.forEach(function (p) { sxm += p[0]; sym += p[1]; });
        sxm /= n; sym /= n;
        var cxx = 0, cyy = 0, cxy = 0;
        nubePts.forEach(function (p) { cxx += (p[0] - sxm) * (p[0] - sxm); cyy += (p[1] - sym) * (p[1] - sym); cxy += (p[0] - sxm) * (p[1] - sym); });
        cxx /= n - 1; cyy /= n - 1; cxy /= n - 1;
        valores.cov = cxy; valores.corr = cxy / Math.sqrt(cxx * cyy); valores.media_x = sxm; valores.media_y = sym;
        valores.var_x = cxx; valores.var_y = cyy; valores.pendiente = cxy / cxx;
        nubePts.forEach(function (p) { el("svg:circle", { cx: X(p[0]), cy: Y(p[1]), r: n > 400 ? 2 : 3, class: "w-nube" }, capa); });
        if (nube.recta) {
          var m = valores.pendiente, b0 = sym - m * sxm;
          el("svg:line", { x1: X(x0), y1: Y(b0 + m * x0), x2: X(x1), y2: Y(b0 + m * x1), class: "w-tangente" }, capa);
        }
        if (nube.medias !== false) {
          el("svg:line", { x1: X(sxm), x2: X(sxm), y1: M, y2: H - M, class: "w-guia" }, capa);
          el("svg:line", { x1: M, x2: W - M, y1: Y(sym), y2: Y(sym), class: "w-guia" }, capa);
        }
      }
      caminos = descensos.map(function (dd, i) { return f ? caminoDescenso(dd, i) : []; });
      caminos.forEach(function (cam, i) {
        var hasta = mostrarPasos === null ? cam.length : Math.min(cam.length, mostrarPasos + 1);
        var vis = cam.slice(0, hasta), color = COLOR_CAMINO[i % 4];
        el("svg:polyline", { points: vis.map(function (p) { return X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join(" "), class: "w-camino " + color }, capa);
        if (cam.length <= 80) vis.forEach(function (p, k) { el("svg:circle", { cx: X(p[0]), cy: Y(p[1]), r: k === 0 ? 6 : 3.5, class: "w-camino-punto " + color }, capa); });
        else el("svg:circle", { cx: X(vis[0][0]), cy: Y(vis[0][1]), r: 6, class: "w-camino-punto " + color }, capa);
        var fin = vis[vis.length - 1], suf = i === 0 ? "" : String(i + 1);
        var lejos = !(fin[0] >= x0 - 1e-9 && fin[0] <= x1 + 1e-9 && fin[1] >= y0 - 1e-9 && fin[1] <= y1 + 1e-9);
        valores["xf" + suf] = fin[0]; valores["yf" + suf] = fin[1]; valores["ff" + suf] = F(fin[0], fin[1]); valores["pasos" + suf] = vis.length - 1;
        if (lejos) valores["ff" + suf] = NaN;
      });

      if (punto) {
        var ppx = num(punto.x), ppy = num(punto.y), fv = F(ppx, ppy), gr = grad(f, ppx, ppy), hs = hess(ppx, ppy);
        valores.px = ppx; valores.py = ppy; valores.f = fv; valores.fx = gr[0]; valores.fy = gr[1]; valores.norma = Math.hypot(gr[0], gr[1]);
        valores.fxx = hs[0]; valores.fxy = hs[1]; valores.fyy = hs[2]; valores.det = hs[0] * hs[2] - hs[1] * hs[1];
        if (cfg.corte === "x") el("svg:line", { x1: M, x2: W - M, y1: Y(ppy), y2: Y(ppy), class: "w-corte" }, capa);
        if (cfg.corte === "y") el("svg:line", { x1: X(ppx), x2: X(ppx), y1: M, y2: H - M, class: "w-corte" }, capa);
        if (gradCfg) {
          var e = escalaGrad;
          if (gradCfg.negativo) flecha(ppx, ppy, ppx - e * gr[0], ppy - e * gr[1], "b", "−∇f");
          else flecha(ppx, ppy, ppx + e * gr[0], ppy + e * gr[1], "a", "∇f");
          if (g) {
            var gg = grad(g, ppx, ppy);
            valores.gx = gg[0]; valores.gy = gg[1];
            flecha(ppx, ppy, ppx + e * gg[0], ppy + e * gg[1], "c", "∇g");
          }
        } else if (g) {
          var gg2 = grad(g, ppx, ppy);
          valores.gx = gg2[0]; valores.gy = gg2[1];
        }
        if (direccion) {
          var ang = num(direccion) * Math.PI / 180, ux = Math.cos(ang), uy = Math.sin(ang);
          valores.ux = ux; valores.uy = uy; valores.dir = gr[0] * ux + gr[1] * uy;
          flecha(ppx, ppy, ppx + ux, ppy + uy, "d", "u");
        }
        el("svg:circle", { cx: X(ppx), cy: Y(ppy), r: 6.5, class: "w-marca" }, capa);
      }
      dibujar3d();
      if (formula) tex(formula, plantilla(cfg.formula, valores), true);
      if (explicacion) explicacion.textContent = plantilla(cfg.explicacion, valores);
    }

    function P3(x, y, z) {
      var Xn = 2 * (x - x0) / (x1 - x0) - 1, Yn = 2 * (y - y0) / (y1 - y0) - 1;
      var zc = Math.max(zr[0], Math.min(zr[1], z)), Zn = ((zc - zr[0]) / (zr[1] - zr[0]) - 0.5) * ALTO;
      var ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(elev), se = Math.sin(elev);
      var xr = Xn * ca - Yn * sa, yr = Xn * sa + Yn * ca;
      return [W3 / 2 + 140 * xr, H3 / 2 + 10 - 140 * (yr * se + Zn * ce), yr * ce - Zn * se, Xn, Yn, Zn];
    }
    function linea3(pts, clase) {
      var d = "", antes = false;
      pts.forEach(function (p) {
        if (!p || !isFinite(p[2])) { antes = false; return; }
        var q = P3(p[0], p[1], p[2]);
        d += (antes ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1);
        antes = true;
      });
      if (d) el("svg:path", { d: d, class: clase }, capa3);
    }

    function dibujar3d() {
      if (!svg3) return;
      preparar();
      limpiar(capa3);
      var N = 26, P = [], poligonos = [];
      for (var j = 0; j <= N; j++) {
        var fila = [];
        for (var i = 0; i <= N; i++) {
          var x = x0 + (x1 - x0) * i / N, y = y0 + (y1 - y0) * j / N, z = F(x, y);
          fila.push(isFinite(z) ? P3(x, y, z) : null);
        }
        P.push(fila);
      }
      /* Base y ejes. */
      var base = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(function (q) { return P3(q[0], q[1], zr[0]); });
      el("svg:path", { d: base.map(function (q, k) { return (k ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join(""), class: "w-base3d" }, capa3);
      var ex = P3(x1, y0, zr[0]), ey = P3(x0, y1, zr[0]), ez = P3(x0, y0, zr[1]), eo = P3(x0, y0, zr[0]);
      el("svg:line", { x1: eo[0], y1: eo[1], x2: ez[0], y2: ez[1], class: "w-base3d" }, capa3);
      el("svg:text", { x: ex[0] + 8, y: ex[1] + 14, class: "w-num" }, capa3, nombres[0]);
      el("svg:text", { x: ey[0] + 8, y: ey[1] + 4, class: "w-num" }, capa3, nombres[1]);
      el("svg:text", { x: ez[0] - 4, y: ez[1] - 6, class: "w-num", "text-anchor": "end" }, capa3, "z");
      var Lx = -0.35, Ly = -0.55, Lz = 0.76, transp = region ? 0.45 : 1;
      for (var jj = 0; jj < N; jj++) for (var ii = 0; ii < N; ii++) {
        var a = P[jj][ii], b = P[jj][ii + 1], c = P[jj + 1][ii + 1], d = P[jj + 1][ii];
        if (!a || !b || !c || !d) continue;
        var ux = c[3] - a[3], uy = c[4] - a[4], uz = c[5] - a[5], vx = d[3] - b[3], vy = d[4] - b[4], vz = d[5] - b[5];
        var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1;
        if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        var luz = 0.62 + 0.38 * Math.max(0, (nx * Lx + ny * Ly + nz * Lz) / nl);
        var t = ((a[5] + b[5] + c[5] + d[5]) / 4 / ALTO) + 0.5;
        poligonos.push({ prof: (a[2] + b[2] + c[2] + d[2]) / 4, pts: [a, b, c, d], fill: rgb(colorMapa(t, luz)), op: transp });
      }
      if (region) {
        var ra = num(region.xa), rb = num(region.xb), rc = num(region.ya), rd = num(region.yb);
        var rn = Math.max(1, Math.min(12, Math.round(num(region.n)))), dx = (rb - ra) / rn, dy = (rd - rc) / rn;
        var z0 = Math.max(zr[0], Math.min(zr[1], 0));
        for (var bi = 0; bi < rn; bi++) for (var bj = 0; bj < rn; bj++) {
          var xa = ra + bi * dx, xb = xa + dx, ya = rc + bj * dy, yb = ya + dy, h = F(xa + dx / 2, ya + dy / 2);
          if (!isFinite(h)) continue;
          var abajo = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]].map(function (q) { return P3(q[0], q[1], z0); });
          var arriba = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]].map(function (q) { return P3(q[0], q[1], h); });
          var caras = [arriba];
          for (var s = 0; s < 4; s++) caras.push([abajo[s], abajo[(s + 1) % 4], arriba[(s + 1) % 4], arriba[s]]);
          caras.forEach(function (cara, ci) {
            poligonos.push({ prof: cara.reduce(function (acc, q) { return acc + q[2]; }, 0) / 4 - 0.001, pts: cara, clase: ci === 0 ? "w-caja-tapa" : "w-caja-lado" });
          });
        }
      }
      poligonos.sort(function (p, q) { return q.prof - p.prof; });
      poligonos.forEach(function (p) {
        var attrs = { points: p.pts.map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" ") };
        if (p.clase) attrs.class = p.clase;
        else { attrs.fill = p.fill; attrs.class = "w-superficie"; if (p.op < 1) attrs["fill-opacity"] = p.op; }
        el("svg:polygon", attrs, capa3);
      });
      /* Encima de la superficie: restricción, corte, caminos y el punto. */
      if (segRestr.length) {
        segRestr.forEach(function (s) {
          var pa = [x0 + s[0][0] / 120 * (x1 - x0), y0 + s[0][1] / 120 * (y1 - y0)], pb = [x0 + s[1][0] / 120 * (x1 - x0), y0 + s[1][1] / 120 * (y1 - y0)];
          linea3([[pa[0], pa[1], F(pa[0], pa[1])], [pb[0], pb[1], F(pb[0], pb[1])]], "w-restriccion3d");
        });
      }
      caminos.forEach(function (cam, i) {
        var hasta = mostrarPasos === null ? cam.length : Math.min(cam.length, mostrarPasos + 1);
        linea3(cam.slice(0, hasta).map(function (p) { return [p[0], p[1], F(p[0], p[1])]; }), "w-camino " + COLOR_CAMINO[i % 4]);
      });
      if (punto) {
        var ppx = num(punto.x), ppy = num(punto.y), fv = F(ppx, ppy);
        if (cfg.corte === "x" || cfg.corte === "y") {
          var curva = [];
          for (var k = 0; k <= 80; k++) {
            var cx = cfg.corte === "x" ? x0 + (x1 - x0) * k / 80 : ppx, cy = cfg.corte === "y" ? y0 + (y1 - y0) * k / 80 : ppy;
            curva.push([cx, cy, F(cx, cy)]);
          }
          linea3(curva, "w-corte3d");
          var pend = cfg.corte === "x" ? valores.fx : valores.fy, L = (cfg.corte === "x" ? x1 - x0 : y1 - y0) * 0.18;
          if (isFinite(pend)) linea3(cfg.corte === "x" ? [[ppx - L, ppy, fv - L * pend], [ppx + L, ppy, fv + L * pend]] : [[ppx, ppy - L, fv - L * pend], [ppx, ppy + L, fv + L * pend]], "w-tangente");
        }
        if (isFinite(fv)) {
          var q = P3(ppx, ppy, fv), q0 = P3(ppx, ppy, zr[0]);
          el("svg:line", { x1: q[0], y1: q[1], x2: q0[0], y2: q0[1], class: "w-guia" }, capa3);
          el("svg:circle", { cx: q0[0], cy: q0[1], r: 3.5, class: "w-marca" }, capa3);
          el("svg:circle", { cx: q[0], cy: q[1], r: 6, class: "w-marca" }, capa3);
        }
      }
    }

    /* Controles: deslizadores, animación, vista y arrastre del punto sobre el mapa. */
    var porNombre = {};
    defs.forEach(function (p) {
      porNombre[p.nombre] = control(controles, p, function (v) { valores[p.nombre] = v; dibujar(); });
    });
    function poner(nombre, v) {
      var p = defs.filter(function (q) { return q.nombre === nombre; })[0];
      if (!p) return;
      var pasoP = +(p.paso || 1);
      v = Math.max(p.min, Math.min(p.max, Math.round(v / pasoP) * pasoP));
      v = +v.toFixed(6);
      valores[nombre] = v; porNombre[nombre].poner(v);
    }
    if (cfg.animar && porNombre[cfg.animar]) {
      var param = defs.filter(function (p) { return p.nombre === cfg.animar; })[0], anim = null;
      var bAnim = boton(botones, "▶ Animar", function () {
        if (anim) { cancelAnimationFrame(anim); anim = null; bAnim.textContent = "▶ Animar"; bAnim.setAttribute("aria-pressed", "false"); return; }
        bAnim.textContent = "⏸ Pausar"; bAnim.setAttribute("aria-pressed", "true");
        var inicio = null;
        (function cuadro(t) {
          if (inicio === null) inicio = t;
          var fase = (Math.sin((t - inicio) / 1800 - Math.PI / 2) + 1) / 2;
          poner(param.nombre, param.min + fase * (param.max - param.min)); dibujar();
          anim = requestAnimationFrame(cuadro);
        })(performance.now());
      }, true);
    }
    if (descensos.length) {
      var reloj = null;
      boton(botones, "▶ Ver el descenso paso a paso", function () {
        if (reloj) clearInterval(reloj);
        mostrarPasos = 0; dibujar();
        var largo = Math.max.apply(null, caminos.map(function (c) { return c.length; }));
        reloj = setInterval(function () {
          mostrarPasos++;
          if (mostrarPasos >= largo - 1) { clearInterval(reloj); reloj = null; mostrarPasos = null; }
          dibujar();
        }, reducirMovimiento ? 60 : Math.max(60, Math.min(450, 9000 / largo)));
      });
    }
    if (nube || descensos.some(function (d) { return d.metodo === "sgd"; })) {
      boton(botones, "🎲 Otra muestra al azar", function () { semilla = Math.floor(Math.random() * 1e9); dibujar(); });
    }
    if (svg3) {
      var giro = el("label", { class: "w-control w-giro" }, controles);
      el("span", null, giro, "Girar la vista 3D");
      var rango = el("input", { type: "range", min: -180, max: 180, step: 1, value: Math.round(az * 180 / Math.PI) }, giro);
      rango.addEventListener("input", function () { az = +rango.value * Math.PI / 180; dibujar3d(); });
      var arrastre = null, pendiente3 = false;
      svg3.addEventListener("pointerdown", function (ev) { arrastre = [ev.clientX, ev.clientY]; svg3.setPointerCapture(ev.pointerId); });
      svg3.addEventListener("pointermove", function (ev) {
        if (!arrastre) return;
        az -= (ev.clientX - arrastre[0]) * 0.01;
        elev = Math.max(0.12, Math.min(1.35, elev + (ev.clientY - arrastre[1]) * 0.008));
        arrastre = [ev.clientX, ev.clientY];
        var grados = ((az * 180 / Math.PI + 540) % 360) - 180;
        rango.value = Math.round(grados);
        if (!pendiente3) { pendiente3 = true; requestAnimationFrame(function () { pendiente3 = false; dibujar3d(); }); }
      });
      ["pointerup", "pointercancel"].forEach(function (t) { svg3.addEventListener(t, function () { arrastre = null; }); });
    }

    /* Mover el punto (o el inicio del descenso) tocando el mapa, si son parámetros simples. */
    var simple = /^[A-Za-z_]\w*$/;
    var manijas = [];
    if (cfg.punto && simple.test(String(cfg.punto.x)) && simple.test(String(cfg.punto.y)) && porNombre[cfg.punto.x] && porNombre[cfg.punto.y]) manijas.push([String(cfg.punto.x), String(cfg.punto.y)]);
    descensos.forEach(function (d) {
      var a = String(d.inicio[0]), b = String(d.inicio[1]);
      if (simple.test(a) && simple.test(b) && porNombre[a] && porNombre[b] && !manijas.some(function (m) { return m[0] === a && m[1] === b; })) manijas.push([a, b]);
    });
    function aDatos(ev) {
      var r = svg.getBoundingClientRect();
      var sx = (ev.clientX - r.left) / r.width * W, sy = (ev.clientY - r.top) / r.height * H;
      return [x0 + (sx - M) / (W - 2 * M) * (x1 - x0), y0 + (H - M - sy) / (H - 2 * M) * (y1 - y0), sx, sy];
    }
    var tomada = null;
    svg.addEventListener("pointermove", function (ev) {
      var p = aDatos(ev);
      if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) { lectura.textContent = ""; return; }
      preparar();
      lectura.textContent = nombres[0] + " = " + fmt(p[0], 2) + "   " + nombres[1] + " = " + fmt(p[1], 2) + (f ? "   " + (cfg.nombre || "f") + " = " + fmt(F(p[0], p[1]), 2) : "");
      if (tomada) { poner(tomada[0], p[0]); poner(tomada[1], p[1]); dibujar(); }
    });
    svg.addEventListener("pointerleave", function () { lectura.textContent = ""; });
    if (manijas.length) {
      svg.classList.add("w-arrastrable");
      svg.addEventListener("pointerdown", function (ev) {
        var p = aDatos(ev), mejor = null, dist = Infinity;
        manijas.forEach(function (m) {
          var dd = Math.hypot(X(valores[m[0]]) - p[2], Y(valores[m[1]]) - p[3]);
          if (dd < dist) { dist = dd; mejor = m; }
        });
        tomada = mejor;
        svg.setPointerCapture(ev.pointerId);
        poner(tomada[0], p[0]); poner(tomada[1], p[1]); dibujar();
      });
      ["pointerup", "pointercancel"].forEach(function (t) { svg.addEventListener(t, function () { tomada = null; }); });
    }
    if (!botones.children.length) botones.remove();
    dibujar();
  }

  /* ------------------------------------------- datos y modelos (ML clásico) */

  var COLOR_GRUPO_DEFECTO = [[31, 95, 191], [194, 65, 12], [21, 128, 61], [126, 34, 206], [14, 116, 144], [190, 24, 93]];
  function colorVar(nodo, nombre, defecto) {
    var v = getComputedStyle(nodo).getPropertyValue(nombre).trim(), m = /^#([0-9a-f]{6})$/i.exec(v);
    if (!m) return defecto;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* Sistema lineal A x = b por eliminación gaussiana con pivoteo parcial. */
  function resolverSistema(A, b) {
    var n = b.length, Mx = A.map(function (fila, i) { return fila.concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var p = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(Mx[r][c]) > Math.abs(Mx[p][c])) p = r;
      var t = Mx[c]; Mx[c] = Mx[p]; Mx[p] = t;
      if (Math.abs(Mx[c][c]) < 1e-12) Mx[c][c] = 1e-12;
      for (var r2 = c + 1; r2 < n; r2++) {
        var fct = Mx[r2][c] / Mx[c][c];
        if (fct) for (var k = c; k <= n; k++) Mx[r2][k] -= fct * Mx[c][k];
      }
    }
    var x = new Array(n);
    for (var i = n - 1; i >= 0; i--) {
      var s = Mx[i][n];
      for (var j = i + 1; j < n; j++) s -= Mx[i][j] * x[j];
      x[i] = s / Mx[i][i];
    }
    return x;
  }

  /* Impureza de un nodo con n ejemplos, n1 de clase 1: Gini o entropía (en bits). */
  function impureza(n1, n, criterio) {
    if (!n) return 0;
    var p = n1 / n;
    if (criterio === "entropia") return (p > 0 ? -p * Math.log2(p) : 0) + (p < 1 ? -(1 - p) * Math.log2(1 - p) : 0);
    return 1 - p * p - (1 - p) * (1 - p);
  }

  /* Un gráfico chico al costado (curva ROC, ganancia según el corte, error según el grado…). */
  function miniGrafico(contenedor, rx, ry, ejes, titulo) {
    var W = 340, H = 310, ML = 44, MR = 14, MT = 42, MB = 38;
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, class: "w-panel", role: "img", "aria-label": titulo }, contenedor);
    function X(x) { return ML + (x - rx[0]) / (rx[1] - rx[0]) * (W - ML - MR); }
    function Y(y) { return H - MB - (Math.max(ry[0], Math.min(ry[1], y)) - ry[0]) / (ry[1] - ry[0]) * (H - MT - MB); }
    el("svg:text", { x: W / 2, y: 16, class: "w-panel-titulo", "text-anchor": "middle" }, svg, titulo);
    var px = pasoBonito(rx[1] - rx[0]), py = pasoBonito(ry[1] - ry[0]);
    if ((rx[1] - rx[0]) / px > 6) px *= 2;
    if ((ry[1] - ry[0]) / py > 6) py *= 2;
    for (var gx = Math.ceil(rx[0] / px - 1e-9) * px; gx <= rx[1] + 1e-9; gx += px) {
      el("svg:line", { x1: X(gx), x2: X(gx), y1: MT, y2: H - MB, class: "w-grilla tenue" }, svg);
      el("svg:text", { x: X(gx), y: H - MB + 15, class: "w-num", "text-anchor": "middle" }, svg, fmt(+gx.toFixed(6)));
    }
    for (var gy = Math.ceil(ry[0] / py - 1e-9) * py; gy <= ry[1] + 1e-9; gy += py) {
      el("svg:line", { x1: ML, x2: W - MR, y1: Y(gy), y2: Y(gy), class: "w-grilla tenue" }, svg);
      el("svg:text", { x: ML - 5, y: Y(gy) + 4, class: "w-num", "text-anchor": "end" }, svg, fmt(+gy.toFixed(6)));
    }
    el("svg:line", { x1: ML, x2: W - MR, y1: H - MB, y2: H - MB, class: "w-eje" }, svg);
    el("svg:line", { x1: ML, x2: ML, y1: MT, y2: H - MB, class: "w-eje" }, svg);
    el("svg:text", { x: W - MR, y: H - 6, class: "w-num", "text-anchor": "end" }, svg, ejes[0]);
    el("svg:text", { x: 4, y: MT - 8, class: "w-num" }, svg, ejes[1]);
    var capa = el("svg:g", null, svg);
    return {
      capa: capa, X: X, Y: Y,
      limpiar: function () { while (capa.firstChild) capa.removeChild(capa.firstChild); },
      linea: function (pts, clase) {
        el("svg:polyline", { points: pts.filter(function (p) { return isFinite(p[1]); }).map(function (p) { return X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join(" "), class: "w-panel-linea " + (clase || "a") }, capa);
      },
      marca: function (x, y, clase) {
        if (isFinite(x) && isFinite(y)) el("svg:circle", { cx: X(x), cy: Y(y), r: 5.5, class: "w-panel-marca " + (clase || "a") }, capa);
      },
      vertical: function (x) { el("svg:line", { x1: X(x), x2: X(x), y1: MT, y2: H - MB, class: "w-guia" }, capa); }
    };
  }

  function datos(nodo, cfg) {
    var md = cfg.modelo || {}, tipo = md.tipo || "ninguno", unaVar = tipo === "polinomio";
    var W = 500, H = unaVar ? 380 : 500, M = 34;
    var rx = cfg.x || (unaVar ? [0, 6] : [-4, 4]), ry = cfg.y || (unaVar ? [-2, 2] : [-4, 4]);
    var x0 = +rx[0], x1 = +rx[1], y0 = +ry[0], y1 = +ry[1];
    var valores = {}, defs = cfg.parametros || [];
    defs.forEach(function (p) { valores[p.nombre] = +p.valor; });
    var cache = {};
    function num(v, defecto) {
      if (v === undefined || v === null) return defecto;
      var k = String(v);
      try { cache[k] = cache[k] || compilar(k); var r = cache[k](valores); return typeof r === "number" && isFinite(r) ? r : defecto; }
      catch (e) { return defecto; }
    }
    function X(x) { return M + (x - x0) / (x1 - x0) * (W - 2 * M); }
    function Y(y) { return H - M - (y - y0) / (y1 - y0) * (H - 2 * M); }

    /* ---------- los datos: grupos normales (con clase) o una función con ruido (una variable) */
    var cd = cfg.datos || {}, semilla = +(cd.semilla || 7), semillaCentros = 11;
    var verdad = cd.funcion ? compilar(String(cd.funcion)) : null;
    function generar() {
      var r = azar(semilla), pts = [];
      if (unaVar) {
        var a = num(cd.desde, x0), b = num(cd.hasta, x1), n = Math.round(num(cd.n, 12)), nt = Math.round(num(cd.n_prueba, 0)), ruido = num(cd.ruido, 0.3);
        var amb = Object.assign({}, valores);
        for (var i = 0; i < n + nt; i++) {
          amb.x = a + (b - a) * r();
          pts.push({ x: amb.x, y: verdad(amb) + ruido * normalAzar(r), c: 0, prueba: i >= n });
        }
        return pts;
      }
      (cd.puntos || []).forEach(function (p) { pts.push({ x: +p[0], y: +p[1], c: p.length > 2 ? +p[2] : -1, prueba: false }); });
      if (cd.forma) {
        /* Formas que una recta no separa: xor, circulos, espiral, lunas. */
        var nf = Math.round(num(cd.n, 200)), rf = num(cd.ruido, 0.2);
        for (var f = 0; f < nf; f++) {
          var cf = f % 2, px, py;
          if (cd.forma === "xor") {
            px = (r() * 2 - 1) * 3; py = (0.25 + r() * 2.75) * (r() < 0.5 ? -1 : 1);
            if (cf === 1) py = -Math.sign(px || 1) * Math.abs(py); else py = Math.sign(px || 1) * Math.abs(py);
            if (Math.abs(px) < 0.25) px = (px < 0 ? -0.25 : 0.25);
          } else if (cd.forma === "circulos") {
            var rad = cf === 0 ? 1.3 * Math.sqrt(r()) : 2.2 + r() * 0.9, ang = 2 * Math.PI * r();
            px = rad * Math.cos(ang); py = rad * Math.sin(ang);
          } else if (cd.forma === "espiral") {
            var tt = r(), radio = 0.3 + 2.8 * tt, th = 3.4 * Math.PI * tt + cf * Math.PI;
            px = radio * Math.cos(th); py = radio * Math.sin(th);
          } else {
            var tl = Math.PI * r();
            if (cf === 0) { px = Math.cos(tl); py = Math.sin(tl); } else { px = 1 - Math.cos(tl); py = 0.5 - Math.sin(tl); }
            px = 2 * (px - 0.5); py = 2 * (py - 0.25);
          }
          pts.push({ x: px + rf * normalAzar(r), y: py + rf * normalAzar(r), c: cf, prueba: false });
        }
      }
      (cd.grupos || []).forEach(function (g) {
        var n = Math.round(num(g.n, 20)), mx = num(g.mx, 0), my = num(g.my, 0), sx = num(g.sx, 1), sy = num(g.sy, 1);
        var rho = Math.max(-0.999, Math.min(0.999, num(g.rho, 0))), c = g.clase === undefined ? -1 : +g.clase;
        for (var i = 0; i < n; i++) {
          var z1 = normalAzar(r), z2 = normalAzar(r);
          pts.push({ x: mx + sx * z1, y: my + sy * (rho * z1 + Math.sqrt(1 - rho * rho) * z2), c: c, prueba: false });
        }
      });
      var fr = num(cd.prueba, 0);
      if (fr > 0) {
        var idx = pts.map(function (_, i) { return i; });
        for (var j = idx.length - 1; j > 0; j--) { var q = Math.floor(r() * (j + 1)), t = idx[j]; idx[j] = idx[q]; idx[q] = t; }
        for (var k = 0; k < Math.round(fr * pts.length); k++) pts[idx[k]].prueba = true;
      }
      return pts;
    }

    /* ---------- dibujo: ejes, mapa de colores de fondo y capas */
    var cont = el("div", { class: "w-campo" }, nodo);
    var id = Math.random().toString(36).slice(2, 8);
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": cfg.titulo || "Datos y modelo" }, cont);
    var sdefs = el("svg:defs", null, svg);
    el("svg:rect", { x: M, y: M, width: W - 2 * M, height: H - 2 * M }, el("svg:clipPath", { id: "cd" + id }, sdefs));
    var mk = el("svg:marker", { id: "fd" + id, viewBox: "0 0 10 10", refX: 8.5, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto", class: "w-punta d" }, sdefs);
    el("svg:path", { d: "M0 0 L10 5 L0 10 z" }, mk);
    var imagen = el("svg:image", { x: M, y: M, width: W - 2 * M, height: H - 2 * M, preserveAspectRatio: "none", class: "w-fondo-datos" }, svg);
    var paso = pasoBonito(x1 - x0), pasoY = pasoBonito(y1 - y0);
    for (var gx = Math.ceil(x0 / paso - 1e-9) * paso; gx <= x1 + 1e-9; gx += paso) {
      el("svg:line", { x1: X(gx), x2: X(gx), y1: M, y2: H - M, class: "w-grilla tenue" }, svg);
      el("svg:text", { x: X(gx), y: H - M + 16, class: "w-num", "text-anchor": "middle" }, svg, fmt(+gx.toFixed(6)));
    }
    for (var gy = Math.ceil(y0 / pasoY - 1e-9) * pasoY; gy <= y1 + 1e-9; gy += pasoY) {
      el("svg:line", { x1: M, x2: W - M, y1: Y(gy), y2: Y(gy), class: "w-grilla tenue" }, svg);
      el("svg:text", { x: M - 6, y: Y(gy) + 4, class: "w-num", "text-anchor": "end" }, svg, fmt(+gy.toFixed(6)));
    }
    if (y0 <= 0 && y1 >= 0) el("svg:line", { x1: M, x2: W - M, y1: Y(0), y2: Y(0), class: "w-eje" }, svg);
    if (x0 <= 0 && x1 >= 0) el("svg:line", { x1: X(0), x2: X(0), y1: M, y2: H - M, class: "w-eje" }, svg);
    var nombres = cfg.ejes || ["x₁", "x₂"];
    if (unaVar && !cfg.ejes) nombres = ["x", "y"];
    el("svg:text", { x: W - M + 6, y: H - M + 16, class: "w-num" }, svg, nombres[0]);
    el("svg:text", { x: M - 6, y: M - 10, class: "w-num", "text-anchor": "end" }, svg, nombres[1]);
    var capa = el("svg:g", { "clip-path": "url(#cd" + id + ")" }, svg);
    var arriba = el("svg:g", null, svg);
    var lectura = el("svg:text", { x: W - M, y: M - 10, class: "w-coord", "text-anchor": "end" }, svg);

    var TITULOS_PANEL = { lineal: "Curva ROC", knn: "Exactitud según k", kmeans: "Inercia según k (método del codo)", corte: "Ganancia según dónde se corta", polinomio: "Error según el grado", pca: "Varianza según la dirección", red: "Pérdida durante el entrenamiento" };
    var panel = null;
    function armarPanel(rxP, ryP, ejesP) { if (!panel) panel = miniGrafico(cont, rxP, ryP, ejesP, TITULOS_PANEL[tipo]); return panel; }

    var clases = cfg.clases || ["clase 0", "clase 1"];
    var leyenda = el("div", { class: "w-leyenda" }, nodo);
    var formula = cfg.formula ? el("div", { class: "w-formula", "aria-live": "polite" }, nodo) : null;
    var explicacion = cfg.explicacion ? el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo) : null;
    var controles = el("div", { class: "w-controles" }, nodo);
    var botones = el("div", { class: "w-botones" }, nodo);

    var colores = COLOR_GRUPO_DEFECTO;
    function leerColores() { colores = COLOR_GRUPO_DEFECTO.map(function (c, i) { return colorVar(nodo, "--c" + "abcdef".charAt(i), c); }); }
    var lienzo = document.createElement("canvas");
    /* Fondo: colorEn(x, y) devuelve [r, g, b, opacidad] o null. */
    function sombrear(R, colorEn) {
      var ctx = lienzo.getContext && (lienzo.width = R, lienzo.height = R, lienzo.getContext("2d"));
      if (!ctx) return;
      var img = ctx.createImageData(R, R);
      for (var py = 0; py < R; py++) for (var px = 0; px < R; px++) {
        var c = colorEn(x0 + (x1 - x0) * (px + 0.5) / R, y1 - (y1 - y0) * (py + 0.5) / R), o = 4 * (py * R + px);
        if (!c) continue;
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = Math.round(255 * c[3]);
      }
      ctx.putImageData(img, 0, 0);
      imagen.setAttribute("href", lienzo.toDataURL());
    }
    function sinFondo() { imagen.removeAttribute("href"); }
    function mezcla(a, b, t, op) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, op]; }
    function limpiar(g) { while (g.firstChild) g.removeChild(g.firstChild); }

    function punto(p, grupo, extra) {
      var cls = "w-dato " + (grupo >= 0 ? "g" + grupo : "sin") + (p.prueba ? " prueba" : "") + (extra ? " " + extra : "");
      var cx = X(p.x), cy = Y(p.y);
      if (grupo === 1 && tipo !== "kmeans") el("svg:rect", { x: cx - 4.6, y: cy - 4.6, width: 9.2, height: 9.2, class: cls }, capa);
      else el("svg:circle", { cx: cx, cy: cy, r: 5, class: cls }, capa);
    }
    function anillo(p) { el("svg:circle", { cx: X(p.x), cy: Y(p.y), r: 9, class: "w-dato-error" }, capa); }
    /* Una recta a·x + b·y + c = 0 cortada por el recuadro. */
    function recta(a, b, c, clase) {
      var pts = [];
      if (Math.abs(b) > 1e-12) pts = [[x0 - 1, -(a * (x0 - 1) + c) / b], [x1 + 1, -(a * (x1 + 1) + c) / b]];
      else if (Math.abs(a) > 1e-12) pts = [[-c / a, y0 - 1], [-c / a, y1 + 1]];
      if (!pts.length) return;
      el("svg:line", { x1: X(pts[0][0]), y1: Y(pts[0][1]), x2: X(pts[1][0]), y2: Y(pts[1][1]), class: clase }, capa);
    }
    function partir(pts) { return { tr: pts.filter(function (p) { return !p.prueba; }), te: pts.filter(function (p) { return p.prueba; }) }; }

    /* ---------- modelo lineal (logística o SVM) */
    function sigma(s) { return 1 / (1 + Math.exp(-s)); }
    function lineal(pts) {
      var w1 = num(md.w && md.w[0], 0), w2 = num(md.w && md.w[1], 0), b = num(md.b, 0), t = Math.min(0.999, Math.max(0.001, num(md.umbral, 0.5)));
      var corte = Math.log(t / (1 - t)), suave = md.probabilidad !== false;
      sombrear(90, function (x, y) {
        var p = sigma(w1 * x + w2 * y + b);
        if (suave) return mezcla(colores[0], colores[1], p, 0.08 + 0.3 * Math.abs(2 * p - 1));
        return p >= t ? colores[1].concat([0.2]) : colores[0].concat([0.2]);
      });
      if (md.margen) { recta(w1, w2, b - 1, "w-margen"); recta(w1, w2, b + 1, "w-margen"); }
      recta(w1, w2, b - corte, "w-frontera");
      var nw = Math.hypot(w1, w2);
      if (md.vector && nw > 1e-9) {
        var k = (corte - b) / (nw * nw), ax = k * w1, ay = k * w2;
        el("svg:line", { x1: X(ax), y1: Y(ay), x2: X(ax + w1 / nw), y2: Y(ay + w2 / nw), class: "w-vector d", "marker-end": "url(#fd" + id + ")" }, capa);
        el("svg:text", { x: X(ax + w1 / nw) + 8, y: Y(ay + w2 / nw) - 6, class: "w-rotulo-vector d" }, arriba, "w");
      }
      var s = partir(pts), vp = 0, fp = 0, vn = 0, fn = 0, perd = 0, bis = 0, viol = 0;
      s.tr.forEach(function (p) {
        var sc = w1 * p.x + w2 * p.y + b, pr = sigma(sc), pred = pr >= t ? 1 : 0, sg = 2 * p.c - 1;
        if (pred === 1 && p.c === 1) vp++; else if (pred === 1) fp++; else if (p.c === 0) vn++; else fn++;
        perd -= p.c === 1 ? Math.log(Math.max(pr, 1e-12)) : Math.log(Math.max(1 - pr, 1e-12));
        bis += Math.max(0, 1 - sg * sc);
        if (sg * sc < 1 - 1e-9) viol++;
        if (pred !== p.c) anillo(p);
        punto(p, p.c);
      });
      var n = s.tr.length || 1, okT = 0, perdT = 0;
      s.te.forEach(function (p) {
        var pr = sigma(w1 * p.x + w2 * p.y + b);
        if ((pr >= t ? 1 : 0) === p.c) okT++;
        perdT -= p.c === 1 ? Math.log(Math.max(pr, 1e-12)) : Math.log(Math.max(1 - pr, 1e-12));
        punto(p, p.c);
      });
      Object.assign(valores, {
        vp: vp, fp: fp, vn: vn, fn: fn, n: s.tr.length, errores: fp + fn, exactitud: (vp + vn) / n,
        precision: vp + fp ? vp / (vp + fp) : NaN, exhaustividad: vp + fn ? vp / (vp + fn) : NaN, tfp: fp + vn ? fp / (fp + vn) : NaN,
        perdida: perd / n, bisagra: bis / n, violaciones: viol, norma_w: nw, margen: nw > 1e-9 ? 1 / nw : NaN,
        exactitud_prueba: s.te.length ? okT / s.te.length : NaN, perdida_prueba: s.te.length ? perdT / s.te.length : NaN
      });
      valores.f1 = valores.precision + valores.exhaustividad ? 2 * valores.precision * valores.exhaustividad / (valores.precision + valores.exhaustividad) : NaN;
      if (cfg.panel) {
        var P = armarPanel([0, 1], [0, 1], ["tasa de falsos positivos", "exhaustividad"]);
        P.limpiar();
        var orden = s.tr.map(function (p) { return { s: w1 * p.x + w2 * p.y + b, c: p.c }; }).sort(function (a, b2) { return b2.s - a.s; });
        var pos = orden.filter(function (o) { return o.c === 1; }).length, neg = orden.length - pos, tp = 0, fpp = 0, curva = [[0, 0]], auc = 0;
        for (var i = 0; i < orden.length; i++) {
          if (orden[i].c === 1) tp++; else fpp++;
          if (i + 1 < orden.length && orden[i + 1].s === orden[i].s) continue;
          var nuevo = [neg ? fpp / neg : 0, pos ? tp / pos : 0], ant = curva[curva.length - 1];
          auc += (nuevo[0] - ant[0]) * (nuevo[1] + ant[1]) / 2;
          curva.push(nuevo);
        }
        valores.auc = auc;
        P.linea([[0, 0], [1, 1]], "guia");
        P.linea(curva, "b");
        P.marca(valores.tfp, valores.exhaustividad, "b");
      }
    }

    /* ---------- k vecinos más cercanos */
    function vecinos(tr, x, y, k, excluir) {
      var d = tr.map(function (p, i) { return [i === excluir ? Infinity : (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y), i]; });
      d.sort(function (a, b) { return a[0] - b[0]; });
      return d.slice(0, k);
    }
    function votar(tr, v) {
      var unos = 0;
      v.forEach(function (q) { if (tr[q[1]].c === 1) unos++; });
      var pred = 2 * unos > v.length ? 1 : 2 * unos < v.length ? 0 : tr[v[0][1]].c;
      return { unos: unos, pred: pred };
    }
    function exactitudKnn(s, k) {
      var okE = 0, okP = 0;
      s.tr.forEach(function (p) { if (votar(s.tr, vecinos(s.tr, p.x, p.y, k, -1)).pred === p.c) okE++; });
      s.te.forEach(function (p) { if (votar(s.tr, vecinos(s.tr, p.x, p.y, k, -1)).pred === p.c) okP++; });
      return [s.tr.length ? okE / s.tr.length : NaN, s.te.length ? okP / s.te.length : NaN];
    }
    var cachePanel = { clave: null, datos: null };
    function knn(pts) {
      var s = partir(pts), k = Math.max(1, Math.min(s.tr.length, Math.round(num(md.k, 3))));
      sombrear(60, function (x, y) {
        var r = votar(s.tr, vecinos(s.tr, x, y, k, -1)), fr = r.unos / k;
        return mezcla(colores[0], colores[1], r.pred, 0.1 + 0.22 * Math.abs(2 * fr - 1));
      });
      var ex = exactitudKnn(s, k);
      valores.k = k; valores.exactitud = ex[0]; valores.exactitud_prueba = ex[1];
      if (md.consulta) {
        var qx = num(md.consulta[0], 0), qy = num(md.consulta[1], 0), v = vecinos(s.tr, qx, qy, k, -1), r = votar(s.tr, v);
        v.forEach(function (q) { var p = s.tr[q[1]]; el("svg:line", { x1: X(qx), y1: Y(qy), x2: X(p.x), y2: Y(p.y), class: "w-vecino" }, capa); });
        var radio = Math.sqrt(v[v.length - 1][0]);
        el("svg:ellipse", { cx: X(qx), cy: Y(qy), rx: radio / (x1 - x0) * (W - 2 * M), ry: radio / (y1 - y0) * (H - 2 * M), class: "w-radio" }, capa);
        valores.votos = r.unos; valores.votos0 = k - r.unos; valores.prediccion = r.pred; valores.radio = radio;
        s.tr.concat(s.te).forEach(function (p) { punto(p, p.c); });
        el("svg:circle", { cx: X(qx), cy: Y(qy), r: 7.5, class: "w-consulta g" + r.pred }, capa);
      } else {
        s.tr.concat(s.te).forEach(function (p) { punto(p, p.c); });
      }
      if (cfg.panel) {
        var kmax = Math.min(25, s.tr.length), clave = semilla + "|" + pts.length + "|" + kmax;
        if (cachePanel.clave !== clave) {
          var curva = [];
          for (var kk = 1; kk <= kmax; kk++) { var e = exactitudKnn(s, kk); curva.push([kk, e[0], e[1]]); }
          cachePanel = { clave: clave, datos: curva };
        }
        var P = armarPanel([1, kmax], [0.5, 1], ["k", "exactitud"]);
        P.limpiar();
        P.linea(cachePanel.datos.map(function (c) { return [c[0], c[1]]; }), "a");
        if (s.te.length) P.linea(cachePanel.datos.map(function (c) { return [c[0], c[2]]; }), "c");
        P.vertical(k);
      }
    }

    /* ---------- k-means (Lloyd, de a medio paso) */
    var km = { centros: null, asign: null, iter: 0, fase: 0, k: null, cambios: 0, rastro: [] };
    function iniciarCentros(pts, k) {
      var r = azar(semillaCentros), elegidos = [];
      if (md.inicio && md.inicio.length >= k) elegidos = md.inicio.slice(0, k).map(function (c) { return [+c[0], +c[1]]; });
      else {
        var libres = pts.map(function (_, i) { return i; });
        for (var i = 0; i < k && libres.length; i++) { var j = Math.floor(r() * libres.length), p = pts[libres.splice(j, 1)[0]]; elegidos.push([p.x, p.y]); }
      }
      km = { centros: elegidos, asign: null, iter: 0, fase: 0, k: k, cambios: 0, rastro: elegidos.map(function (c) { return [c.slice()]; }) };
    }
    function masCercano(centros, x, y) {
      var mejor = 0, d = Infinity;
      centros.forEach(function (c, i) { var dd = (c[0] - x) * (c[0] - x) + (c[1] - y) * (c[1] - y); if (dd < d) { d = dd; mejor = i; } });
      return [mejor, d];
    }
    function asignar(pts, est) {
      var cambios = 0, nueva = pts.map(function (p, i) { var m = masCercano(est.centros, p.x, p.y)[0]; if (!est.asign || est.asign[i] !== m) cambios++; return m; });
      est.asign = nueva; est.cambios = cambios;
    }
    function mover(pts, est) {
      est.centros = est.centros.map(function (c, j) {
        var sx = 0, sy = 0, n = 0;
        pts.forEach(function (p, i) { if (est.asign[i] === j) { sx += p.x; sy += p.y; n++; } });
        return n ? [sx / n, sy / n] : c;
      });
      est.iter++;
      if (est.rastro) est.centros.forEach(function (c, j) { est.rastro[j].push(c.slice()); });
    }
    function inercia(pts, est) {
      var tot = 0;
      pts.forEach(function (p, i) {
        var j = est.asign ? est.asign[i] : masCercano(est.centros, p.x, p.y)[0], c = est.centros[j];
        tot += (p.x - c[0]) * (p.x - c[0]) + (p.y - c[1]) * (p.y - c[1]);
      });
      return tot;
    }
    function kmeansCompleto(pts, k, intentos) {
      var mejor = Infinity, r = azar(semilla * 31 + k);
      for (var t = 0; t < intentos; t++) {
        var libres = pts.map(function (_, i) { return i; }), centros = [];
        for (var i = 0; i < k; i++) { var p = pts[libres.splice(Math.floor(r() * libres.length), 1)[0]]; centros.push([p.x, p.y]); }
        var est = { centros: centros, asign: null };
        for (var it = 0; it < 50; it++) { asignar(pts, est); if (est.cambios === 0 && it > 0) break; mover(pts, est); }
        mejor = Math.min(mejor, inercia(pts, est));
      }
      return mejor;
    }
    function kmeans(pts) {
      var k = Math.max(1, Math.min(6, Math.round(num(md.k, 3))));
      if (!km.centros || km.k !== k) iniciarCentros(pts, k);
      if (km.asign) sombrear(70, function (x, y) { return colores[masCercano(km.centros, x, y)[0]].concat([0.14]); });
      else sinFondo();
      pts.forEach(function (p, i) { punto(p, km.asign ? km.asign[i] : -1); });
      km.rastro.forEach(function (r, j) {
        if (r.length > 1) el("svg:polyline", { points: r.map(function (c) { return X(c[0]).toFixed(1) + "," + Y(c[1]).toFixed(1); }).join(" "), class: "w-rastro g" + j }, capa);
      });
      km.centros.forEach(function (c, j) {
        var cx = X(c[0]), cy = Y(c[1]);
        el("svg:path", { d: "M" + (cx - 9) + " " + cy + "L" + cx + " " + (cy - 9) + "L" + (cx + 9) + " " + cy + "L" + cx + " " + (cy + 9) + "z", class: "w-centro g" + j }, capa);
      });
      valores.k = k; valores.inercia = inercia(pts, km); valores.iteracion = km.iter; valores.cambios = km.asign ? km.cambios : NaN;
      if (bPaso) bPaso.textContent = km.fase === 0 ? "Paso: asignar cada punto al centro más cercano" : "Paso: mover cada centro al promedio de su grupo";
      if (cfg.panel) {
        var clave = semilla + "|" + pts.length;
        if (cachePanel.clave !== clave) {
          var curva = [];
          for (var kk = 1; kk <= 8; kk++) curva.push([kk, kmeansCompleto(pts, kk, 6)]);
          cachePanel = { clave: clave, datos: curva };
        }
        var P = armarPanel([1, 8], [0, cachePanel.datos[0][1] * 1.05], ["k", "inercia"]);
        P.limpiar();
        P.linea(cachePanel.datos, "a");
        cachePanel.datos.forEach(function (c) { P.marca(c[0], c[1], c[0] === k ? "b" : "a"); });
      }
    }

    /* ---------- un corte de árbol de decisión */
    function evaluarCorte(tr, eje, v, criterio) {
      var iz = [0, 0], de = [0, 0];
      tr.forEach(function (p) { var lado = (eje === "y" ? p.y : p.x) <= v ? iz : de; lado[p.c === 1 ? 1 : 0]++; });
      var ni = iz[0] + iz[1], nd = de[0] + de[1], n = ni + nd || 1;
      var padre = impureza(iz[1] + de[1], n, criterio), ii = impureza(iz[1], ni, criterio), id2 = impureza(de[1], nd, criterio), hijos = (ni * ii + nd * id2) / n;
      return { iz: iz, de: de, ni: ni, nd: nd, padre: padre, ii: ii, id: id2, hijos: hijos, ganancia: padre - hijos, aciertos: Math.max(iz[0], iz[1]) + Math.max(de[0], de[1]) };
    }
    function arbolCorte(pts) {
      var eje = md.eje === "y" ? "y" : "x", v = num(md.valor, 0), crit = md.criterio === "entropia" ? "entropia" : "gini";
      var s = partir(pts), r = evaluarCorte(s.tr, eje, v, crit);
      var claseIz = r.iz[1] > r.iz[0] ? 1 : 0, claseDe = r.de[1] > r.de[0] ? 1 : 0;
      sombrear(80, function (x, y) { var c = (eje === "y" ? y : x) <= v ? claseIz : claseDe; return colores[c].concat([0.16]); });
      if (eje === "x") el("svg:line", { x1: X(v), x2: X(v), y1: M, y2: H - M, class: "w-frontera" }, capa);
      else el("svg:line", { x1: M, x2: W - M, y1: Y(v), y2: Y(v), class: "w-frontera" }, capa);
      s.tr.concat(s.te).forEach(function (p) { punto(p, p.c); });
      Object.assign(valores, {
        izq_n: r.ni, izq_0: r.iz[0], izq_1: r.iz[1], der_n: r.nd, der_0: r.de[0], der_1: r.de[1],
        imp_padre: r.padre, imp_izq: r.ii, imp_der: r.id, imp_hijos: r.hijos, ganancia: r.ganancia,
        exactitud: s.tr.length ? r.aciertos / s.tr.length : NaN, n: s.tr.length
      });
      if (cfg.panel) {
        var a = eje === "y" ? y0 : x0, b = eje === "y" ? y1 : x1, curva = [], mejor = [a, -1];
        for (var i = 0; i <= 160; i++) {
          var u = a + (b - a) * i / 160, g = evaluarCorte(s.tr, eje, u, crit).ganancia;
          curva.push([u, g]);
          if (g > mejor[1] + 1e-12) mejor = [u, g];
        }
        valores.mejor_valor = mejor[0]; valores.ganancia_max = mejor[1];
        var tope = Math.max(0.05, mejor[1] * 1.15);
        var P = armarPanel([a, b], [0, crit === "entropia" ? Math.max(tope, 0.1) : tope], [eje === "y" ? nombres[1] : nombres[0], "ganancia"]);
        P.limpiar();
        P.linea(curva, "c");
        P.vertical(v);
        P.marca(v, r.ganancia, "c");
      }
    }

    /* ---------- polinomio por mínimos cuadrados (con ridge opcional) */
    function ajustarPolinomio(tr, g, lam) {
      var c = (num(cd.desde, x0) + num(cd.hasta, x1)) / 2, h = Math.max(1e-9, (num(cd.hasta, x1) - num(cd.desde, x0)) / 2), n = tr.length || 1;
      var A = [], bb = [];
      for (var i = 0; i <= g; i++) { A.push(new Array(g + 1).fill(0)); bb.push(0); }
      tr.forEach(function (p) {
        var u = (p.x - c) / h, pot = [1];
        for (var i = 1; i <= g; i++) pot.push(pot[i - 1] * u);
        for (var a = 0; a <= g; a++) { bb[a] += pot[a] * p.y / n; for (var b = 0; b <= g; b++) A[a][b] += pot[a] * pot[b] / n; }
      });
      for (var j = 0; j <= g; j++) A[j][j] += (j ? lam : 0) + 1e-10;
      var beta = resolverSistema(A, bb);
      return {
        beta: beta,
        f: function (x) { var u = (x - c) / h, s = 0; for (var i = g; i >= 0; i--) s = s * u + beta[i]; return s; }
      };
    }
    function ecm(pts, f) { if (!pts.length) return NaN; var s = 0; pts.forEach(function (p) { s += (f(p.x) - p.y) * (f(p.x) - p.y); }); return s / pts.length; }
    function polinomio(pts) {
      sinFondo();
      var s = partir(pts), g = Math.max(0, Math.round(num(md.grado, 1))), lam = Math.max(0, num(md.lambda, 0)), mod = ajustarPolinomio(s.tr, g, lam);
      if (md.verdad) {
        var amb = Object.assign({}, valores), v = [];
        for (var i = 0; i <= 200; i++) { amb.x = x0 + (x1 - x0) * i / 200; v.push(X(amb.x).toFixed(1) + "," + Y(verdad(amb)).toFixed(1)); }
        el("svg:polyline", { points: v.join(" "), class: "w-verdad" }, capa);
      }
      if (md.residuos) s.tr.forEach(function (p) { el("svg:line", { x1: X(p.x), y1: Y(p.y), x2: X(p.x), y2: Y(mod.f(p.x)), class: "w-residuo" }, capa); });
      /* Validación cruzada: el dato i del entrenamiento cae en el pliegue i mod k. */
      var kcv = Math.round(num(md.pliegues, 0)), fsel = Math.round(num(md.pliegue, 0));
      function pliegue(f) { var ent = [], val = []; s.tr.forEach(function (p, i) { (i % kcv === f ? val : ent).push(p); }); return { ent: ent, val: val }; }
      function errorCV(gg, lamb) {
        var tot = 0, cnt = 0;
        for (var f = 0; f < kcv; f++) {
          var pl = pliegue(f);
          if (!pl.val.length || !pl.ent.length) continue;
          tot += ecm(pl.val, ajustarPolinomio(pl.ent, gg, lamb).f) * pl.val.length; cnt += pl.val.length;
        }
        return cnt ? tot / cnt : NaN;
      }
      var conCV = kcv >= 2, enPliegue = conCV && fsel >= 1 && fsel <= kcv, sel = enPliegue ? pliegue(fsel - 1) : null;
      var dibujado = enPliegue ? ajustarPolinomio(sel.ent, g, lam) : mod;
      var curva = [];
      for (var j = 0; j <= 300; j++) { var x = x0 + (x1 - x0) * j / 300, y = Math.max(y0 - 50 * (y1 - y0), Math.min(y1 + 50 * (y1 - y0), dibujado.f(x))); curva.push(X(x).toFixed(1) + "," + Y(y).toFixed(1)); }
      el("svg:polyline", { points: curva.join(" "), class: "w-modelo" }, capa);
      s.tr.forEach(function (p, i) { punto(p, enPliegue && i % kcv === fsel - 1 ? 3 : 0); });
      s.te.forEach(function (p) { punto(p, 2); });
      var norma = 0;
      for (var b = 1; b < mod.beta.length; b++) norma += mod.beta[b] * mod.beta[b];
      Object.assign(valores, { grado: g, ecm: ecm(s.tr, mod.f), ecm_prueba: ecm(s.te, mod.f), norma: Math.sqrt(norma), n: s.tr.length });
      if (conCV) {
        valores.ecm_cv = errorCV(g, lam);
        valores.ecm_pliegue = enPliegue ? ecm(sel.val, dibujado.f) : NaN;
        valores.ecm_resto = enPliegue ? ecm(sel.ent, dibujado.f) : NaN;
        valores.n_pliegue = enPliegue ? sel.val.length : NaN;
      }
      if (cfg.panel) {
        var gmax = Math.round(num(md.max_grado, 10)), clave = semilla + "|" + pts.length + "|" + gmax + "|" + lam + "|" + kcv;
        if (cachePanel.clave !== clave) {
          var lista = [];
          for (var gg = 0; gg <= gmax; gg++) { var m2 = ajustarPolinomio(s.tr, gg, lam); lista.push([gg, ecm(s.tr, m2.f), ecm(s.te, m2.f), conCV ? errorCV(gg, lam) : NaN]); }
          cachePanel = { clave: clave, datos: lista };
        }
        var tope = Math.max(cachePanel.datos[0][1], cachePanel.datos[0][2] || 0, cachePanel.datos[0][3] || 0) * 1.1 || 1;
        var P = armarPanel([0, gmax], [0, tope], ["grado", "ECM"]);
        P.limpiar();
        P.linea(cachePanel.datos.map(function (d) { return [d[0], d[1]]; }), "a");
        if (s.te.length) P.linea(cachePanel.datos.map(function (d) { return [d[0], d[2]]; }), "c");
        if (conCV) P.linea(cachePanel.datos.map(function (d) { return [d[0], Math.min(d[3], tope * 3)]; }), "d");
        P.vertical(g);
      }
    }

    /* ---------- PCA: proyectar sobre una dirección */
    function pca(pts) {
      sinFondo();
      var n = pts.length, mx = 0, my = 0;
      pts.forEach(function (p) { mx += p.x; my += p.y; });
      mx /= n; my /= n;
      var cxx = 0, cyy = 0, cxy = 0;
      pts.forEach(function (p) { cxx += (p.x - mx) * (p.x - mx); cyy += (p.y - my) * (p.y - my); cxy += (p.x - mx) * (p.y - my); });
      cxx /= n - 1; cyy /= n - 1; cxy /= n - 1;
      var th = num(md.angulo, 0) * Math.PI / 180, ux = Math.cos(th), uy = Math.sin(th);
      var tr = cxx + cyy, disc = Math.sqrt((cxx - cyy) * (cxx - cyy) + 4 * cxy * cxy), l1 = (tr + disc) / 2, l2 = (tr - disc) / 2;
      var opt = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      var L = 2 * Math.max(x1 - x0, y1 - y0);
      if (md.optimo) el("svg:line", { x1: X(mx - L * Math.cos(opt)), y1: Y(my - L * Math.sin(opt)), x2: X(mx + L * Math.cos(opt)), y2: Y(my + L * Math.sin(opt)), class: "w-optimo" }, capa);
      el("svg:line", { x1: X(mx - L * ux), y1: Y(my - L * uy), x2: X(mx + L * ux), y2: Y(my + L * uy), class: "w-frontera" }, capa);
      pts.forEach(function (p) {
        var t = (p.x - mx) * ux + (p.y - my) * uy, fx = mx + t * ux, fy = my + t * uy;
        if (md.proyecciones !== false) el("svg:line", { x1: X(p.x), y1: Y(p.y), x2: X(fx), y2: Y(fy), class: "w-proyeccion" }, capa);
        punto(p, 0);
        if (md.proyecciones !== false) el("svg:circle", { cx: X(fx), cy: Y(fy), r: 3.2, class: "w-pie" }, capa);
      });
      el("svg:circle", { cx: X(mx), cy: Y(my), r: 6, class: "w-marca" }, capa);
      var v = ux * ux * cxx + 2 * ux * uy * cxy + uy * uy * cyy, grados = opt * 180 / Math.PI;
      Object.assign(valores, { varianza: v, varianza_total: tr, proporcion: v / tr, varianza_max: l1, varianza_min: l2, angulo_optimo: grados, error: tr - v, media_x: mx, media_y: my, cov: cxy, var_x: cxx, var_y: cyy });
      if (cfg.panel) {
        var P = armarPanel([-90, 90], [0, l1 * 1.1], ["ángulo (°)", "varianza"]), curva = [];
        P.limpiar();
        for (var a = -90; a <= 90; a += 2) { var r2 = a * Math.PI / 180, c = Math.cos(r2), s2 = Math.sin(r2); curva.push([a, c * c * cxx + 2 * c * s2 * cxy + s2 * s2 * cyy]); }
        P.linea(curva, "d");
        var ang = ((num(md.angulo, 0) + 90) % 180 + 180) % 180 - 90;
        P.marca(ang, v, "d");
      }
    }

    /* ---------- red neuronal: 2 entradas, 1 o 2 capas ocultas, una salida con sigmoide */
    var ACTIVACIONES = ["lineal", "relu", "tanh", "sigmoide"];
    function activacionRed() {
      if (ACTIVACIONES.indexOf(md.activacion) >= 0) return md.activacion;
      return ACTIVACIONES[Math.max(0, Math.min(3, Math.round(num(md.activacion, 1))))];
    }
    function act(nombre, z) { return nombre === "relu" ? Math.max(0, z) : nombre === "tanh" ? Math.tanh(z) : nombre === "sigmoide" ? sigma(z) : z; }
    function dAct(nombre, z, a) { return nombre === "relu" ? (z > 0 ? 1 : 0) : nombre === "tanh" ? 1 - a * a : nombre === "sigmoide" ? a * (1 - a) : 1; }
    var red = { clave: null, capas: null, paso: 0, historia: [], adam: null };
    function formaRed() { var h = Math.max(1, Math.min(16, Math.round(num(md.ocultas, 4)))), c = Math.max(1, Math.min(2, Math.round(num(md.capas, 1)))), t = [2]; for (var i = 0; i < c; i++) t.push(h); t.push(1); return t; }
    function iniciarRed() {
      var tam = formaRed(), act0 = activacionRed(), esc = num(md.escala_inicial, 1);
      var clave = tam.join("x") + "|" + act0 + "|" + esc + "|" + semilla + "|" + (red.semillaPesos || 0);
      if (red.clave === clave) return;
      var r = azar(1234 + (red.semillaPesos || 0));
      red.capas = [];
      for (var l = 1; l < tam.length; l++) {
        var nin = tam[l - 1], sd = esc * (act0 === "relu" && l < tam.length - 1 ? Math.sqrt(2 / nin) : Math.sqrt(1 / nin)), W = [], b = [];
        for (var j = 0; j < tam[l]; j++) { var fila = []; for (var i = 0; i < nin; i++) fila.push(sd * normalAzar(r)); W.push(fila); b.push(0); }
        red.capas.push({ W: W, b: b });
      }
      red.clave = clave; red.paso = 0; red.historia = []; red.adam = null;
    }
    function adelante(x, y, guardar) {
      var a = [x, y], nombre = activacionRed(), zs = [], as = [a];
      for (var l = 0; l < red.capas.length; l++) {
        var C = red.capas[l], ult = l === red.capas.length - 1, z = [], an = [];
        for (var j = 0; j < C.W.length; j++) {
          var s0 = C.b[j];
          for (var i = 0; i < a.length; i++) s0 += C.W[j][i] * a[i];
          z.push(s0); an.push(ult ? sigma(s0) : act(nombre, s0));
        }
        zs.push(z); as.push(an); a = an;
      }
      return guardar ? { zs: zs, as: as } : a[0];
    }
    function perdidaRed(lista) {
      if (!lista.length) return [NaN, NaN];
      var L = 0, ok = 0;
      lista.forEach(function (p) { var q = Math.min(1 - 1e-12, Math.max(1e-12, adelante(p.x, p.y))); L -= p.c === 1 ? Math.log(q) : Math.log(1 - q); if ((q >= 0.5 ? 1 : 0) === p.c) ok++; });
      return [L / lista.length, ok / lista.length];
    }
    function pasoRed(tr, rnd) {
      var nombre = activacionRed(), lam = Math.max(0, num(md.lambda, 0)), eta = Math.max(0, num(md.tasa, 0.05));
      var lote = Math.round(num(md.lote, 0)), usados = tr;
      if (lote > 0 && lote < tr.length) { usados = []; for (var q = 0; q < lote; q++) usados.push(tr[Math.floor(rnd() * tr.length)]); }
      var G = red.capas.map(function (C) { return { W: C.W.map(function (f) { return f.map(function () { return 0; }); }), b: C.b.map(function () { return 0; }) }; });
      var n = usados.length || 1;
      usados.forEach(function (p) {
        var f = adelante(p.x, p.y, true), L = red.capas.length;
        var delta = [(f.as[L][0] - p.c) / n];
        for (var l = L - 1; l >= 0; l--) {
          var C = red.capas[l], aPrev = f.as[l];
          for (var j = 0; j < C.W.length; j++) { G[l].b[j] += delta[j]; for (var i = 0; i < aPrev.length; i++) G[l].W[j][i] += delta[j] * aPrev[i]; }
          if (l > 0) {
            var nd = [];
            for (var i2 = 0; i2 < aPrev.length; i2++) { var sum = 0; for (var j2 = 0; j2 < C.W.length; j2++) sum += C.W[j2][i2] * delta[j2]; nd.push(sum * dAct(nombre, f.zs[l - 1][i2], aPrev[i2])); }
            delta = nd;
          }
        }
      });
      var usarAdam = md.optimizador !== "gd";
      if (usarAdam && !red.adam) red.adam = { t: 0, m: G.map(function (g) { return { W: g.W.map(function (f) { return f.map(function () { return 0; }); }), b: g.b.map(function () { return 0; }) }; }), v: G.map(function (g) { return { W: g.W.map(function (f) { return f.map(function () { return 0; }); }), b: g.b.map(function () { return 0; }) }; }) };
      if (usarAdam) red.adam.t++;
      function mover(l, tipoP, j, i, g) {
        if (!usarAdam) return eta * g;
        var A = red.adam, mm = A.m[l][tipoP], vv = A.v[l][tipoP];
        var m0 = i === undefined ? mm[j] : mm[j][i], v0 = i === undefined ? vv[j] : vv[j][i];
        m0 = 0.9 * m0 + 0.1 * g; v0 = 0.999 * v0 + 0.001 * g * g;
        if (i === undefined) { mm[j] = m0; vv[j] = v0; } else { mm[j][i] = m0; vv[j][i] = v0; }
        return eta * (m0 / (1 - Math.pow(0.9, A.t))) / (Math.sqrt(v0 / (1 - Math.pow(0.999, A.t))) + 1e-8);
      }
      red.capas.forEach(function (C, l) {
        for (var j = 0; j < C.W.length; j++) {
          C.b[j] -= mover(l, "b", j, undefined, G[l].b[j]);
          for (var i = 0; i < C.W[j].length; i++) C.W[j][i] -= mover(l, "W", j, i, G[l].W[j][i] + lam * C.W[j][i]);
        }
      });
      red.paso++;
    }
    function redNeuronal(pts) {
      iniciarRed();
      var s = partir(pts);
      sombrear(64, function (x, y) { var q = adelante(x, y); return isFinite(q) ? mezcla(colores[0], colores[1], q, 0.08 + 0.3 * Math.abs(2 * q - 1)) : null; });
      if (md.neuronas && red.capas.length === 2) red.capas[0].W.forEach(function (w, j) { recta(w[0], w[1], red.capas[0].b[j], "w-neurona"); });
      s.tr.forEach(function (p) { if ((adelante(p.x, p.y) >= 0.5 ? 1 : 0) !== p.c) anillo(p); punto(p, p.c); });
      s.te.forEach(function (p) { punto(p, p.c); });
      var e = perdidaRed(s.tr), et = perdidaRed(s.te), nparam = 0, norma = 0;
      red.capas.forEach(function (C) { nparam += C.b.length; C.W.forEach(function (f) { nparam += f.length; f.forEach(function (w) { norma += w * w; }); }); });
      Object.assign(valores, { perdida: e[0], exactitud: e[1], perdida_prueba: et[0], exactitud_prueba: et[1], paso: red.paso, parametros: nparam, norma_w: Math.sqrt(norma), n: s.tr.length });
      if (!red.historia.length || red.historia[red.historia.length - 1][0] !== red.paso) red.historia.push([red.paso, e[0], et[0]]);
      if (cfg.panel) {
        var xmax = Math.max(100, Math.ceil(red.paso / 100) * 100), ymax = 0;
        red.historia.forEach(function (h) { if (isFinite(h[1])) ymax = Math.max(ymax, h[1]); if (isFinite(h[2])) ymax = Math.max(ymax, h[2]); });
        ymax = Math.min(5, Math.max(0.8, Math.ceil(ymax * 11) / 10));
        var claveP = xmax + "|" + ymax;
        if (panel && panel.claveRed !== claveP) { panel.capa.parentNode.remove(); panel = null; }
        var P = armarPanel([0, xmax], [0, ymax], ["paso", "pérdida"]);
        P.claveRed = claveP;
        P.limpiar();
        P.linea(red.historia.map(function (h) { return [h[0], h[1]]; }), "a");
        if (s.te.length) P.linea(red.historia.map(function (h) { return [h[0], h[2]]; }), "c");
      }
    }

    function sinModelo(pts) { sinFondo(); pts.forEach(function (p) { punto(p, p.c); }); }
    var MODELOS = { lineal: lineal, knn: knn, kmeans: kmeans, corte: arbolCorte, polinomio: polinomio, pca: pca, red: redNeuronal, ninguno: sinModelo };
    var dibujarModelo = MODELOS[tipo] || sinModelo;

    var pts = [];
    function dibujar() {
      leerColores();
      limpiar(capa); limpiar(arriba);
      pts = generar();
      dibujarModelo(pts);
      if (formula) tex(formula, plantilla(cfg.formula, valores), true);
      if (explicacion) explicacion.textContent = plantilla(cfg.explicacion, valores);
    }

    /* ---------- leyenda */
    var hayPrueba = unaVar ? num(cd.n_prueba, 0) > 0 : num(cd.prueba, 0) > 0;
    if (unaVar) {
      el("span", { class: "a" }, leyenda, "● entrenamiento");
      if (hayPrueba) el("span", { class: "c" }, leyenda, "○ prueba");
      el("span", { class: "b" }, leyenda, "— modelo");
      if (md.verdad) el("span", { class: "n" }, leyenda, "┄ función verdadera");
      if (md.pliegue !== undefined) el("span", { class: "d" }, leyenda, "● pliegue de validación");
    } else if (tipo === "kmeans") {
      el("span", { class: "n" }, leyenda, "◆ centros de los grupos");
    } else if (tipo === "pca") {
      el("span", { class: "n" }, leyenda, "— dirección elegida");
      if (md.optimo) el("span", { class: "d" }, leyenda, "┄ mejor dirección");
    } else {
      el("span", { class: "a" }, leyenda, "● " + clases[0]);
      el("span", { class: "b" }, leyenda, "■ " + clases[1]);
      if (hayPrueba) el("span", { class: "n" }, leyenda, "huecos: datos de prueba");
      if (tipo === "lineal" || tipo === "knn" || tipo === "red") el("span", { class: "n" }, leyenda, tipo !== "knn" ? "◯ mal clasificado" : "");
      if (tipo === "red" && md.neuronas) el("span", { class: "n" }, leyenda, "┄ dónde cambia cada neurona oculta");
    }
    Array.prototype.slice.call(leyenda.children).forEach(function (s) { if (!s.textContent) s.remove(); });
    if (cfg.panel && tipo === "red") {
      var lpr = el("div", { class: "w-leyenda" }, nodo);
      el("span", { class: "a" }, lpr, "pérdida en entrenamiento");
      if (hayPrueba) el("span", { class: "c" }, lpr, "pérdida en prueba");
      nodo.insertBefore(lpr, leyenda.nextSibling);
    }
    if (cfg.panel && (tipo === "knn" || tipo === "polinomio")) {
      var lp = el("div", { class: "w-leyenda" }, nodo);
      el("span", { class: "a" }, lp, tipo === "knn" ? "exactitud en entrenamiento" : "error en entrenamiento");
      if (hayPrueba) el("span", { class: "c" }, lp, tipo === "knn" ? "exactitud en prueba" : "error en prueba");
      if (tipo === "polinomio" && md.pliegues !== undefined) el("span", { class: "d" }, lp, "error de validación cruzada");
      nodo.insertBefore(lp, leyenda.nextSibling);
    }

    /* ---------- controles */
    var porNombre = {};
    defs.forEach(function (p) {
      porNombre[p.nombre] = control(controles, p, function (v) { valores[p.nombre] = v; dibujar(); });
    });
    function poner(nombre, v) {
      var p = defs.filter(function (q) { return q.nombre === nombre; })[0];
      if (!p) return;
      var pasoP = +(p.paso || 1);
      v = Math.max(p.min, Math.min(p.max, Math.round(v / pasoP) * pasoP));
      v = +v.toFixed(6);
      valores[nombre] = v; porNombre[nombre].poner(v);
    }
    if (cfg.animar && porNombre[cfg.animar]) {
      var param = defs.filter(function (p) { return p.nombre === cfg.animar; })[0], anim = null;
      var bAnim = boton(botones, "▶ Animar", function () {
        if (anim) { cancelAnimationFrame(anim); anim = null; bAnim.textContent = "▶ Animar"; bAnim.setAttribute("aria-pressed", "false"); return; }
        bAnim.textContent = "⏸ Pausar"; bAnim.setAttribute("aria-pressed", "true");
        var inicio = null;
        (function cuadro(t) {
          if (inicio === null) inicio = t;
          var fase = (Math.sin((t - inicio) / 1800 - Math.PI / 2) + 1) / 2;
          poner(param.nombre, param.min + fase * (param.max - param.min)); dibujar();
          anim = requestAnimationFrame(cuadro);
        })(performance.now());
      }, true);
    }
    var simple = /^[A-Za-z_]\w*$/;
    /* Ajustar el modelo lineal con descenso por gradiente (logística o SVM), moviendo los deslizadores. */
    if (tipo === "lineal" && md.ajustar && md.w && [md.w[0], md.w[1], md.b].every(function (n) { return simple.test(String(n)) && porNombre[n]; })) {
      var reloj = null;
      boton(botones, md.ajustar === "perceptron" ? "▶ Entrenar con la regla del perceptrón" : "▶ Ajustar con descenso por gradiente", function () {
        if (reloj) { clearInterval(reloj); reloj = null; }
        var w = [valores[md.w[0]], valores[md.w[1]]], b = valores[md.b], tr = partir(pts).tr, n = tr.length || 1, t = 0;
        var lam = num(md.lambda, md.ajustar === "svm" ? 0.05 : 0), eta = md.ajustar === "svm" ? 0.3 : 1;
        reloj = setInterval(function () {
          for (var rep = 0; rep < 8; rep++) {
            t++;
            var g0 = lam * w[0], g1 = lam * w[1], gb = 0;
            tr.forEach(function (p) {
              var sc = w[0] * p.x + w[1] * p.y + b;
              if (md.ajustar === "perceptron") return;
              if (md.ajustar === "svm") {
                var sg = 2 * p.c - 1;
                if (sg * sc < 1) { g0 -= sg * p.x / n; g1 -= sg * p.y / n; gb -= sg / n; }
              } else {
                var e = sigma(sc) - p.c;
                g0 += e * p.x / n; g1 += e * p.y / n; gb += e / n;
              }
            });
            if (md.ajustar === "perceptron") {
              /* Regla del perceptrón: recorre los datos y corrige solo con los mal clasificados. */
              var errs = 0;
              tr.forEach(function (p) { var sg = 2 * p.c - 1; if (sg * (w[0] * p.x + w[1] * p.y + b) <= 0) { w[0] += 0.1 * sg * p.x; w[1] += 0.1 * sg * p.y; b += 0.1 * sg; errs++; } });
              if (errs === 0) t = 400;
              break;
            }
            var et = md.ajustar === "svm" ? eta / Math.sqrt(t) : eta;
            w[0] -= et * g0; w[1] -= et * g1; b -= et * gb;
          }
          poner(md.w[0], w[0]); poner(md.w[1], w[1]); poner(md.b, b);
          dibujar();
          if (t >= 400) { clearInterval(reloj); reloj = null; }
        }, reducirMovimiento ? 20 : 60);
      });
    }
    if (tipo === "red") {
      var relojR = null, rndLote = azar(99), bEntrenar;
      function frenar() { if (relojR) { clearInterval(relojR); relojR = null; } bEntrenar.textContent = "▶ Entrenar"; bEntrenar.setAttribute("aria-pressed", "false"); }
      bEntrenar = boton(botones, "▶ Entrenar", function () {
        if (relojR) { frenar(); return; }
        bEntrenar.textContent = "⏸ Pausar"; bEntrenar.setAttribute("aria-pressed", "true");
        var tope = Math.round(num(md.pasos, 1000)), porCuadro = Math.max(1, Math.round(num(md.pasos_por_cuadro, 5)));
        relojR = setInterval(function () {
          var tr = partir(pts).tr;
          for (var k = 0; k < porCuadro && red.paso < tope; k++) pasoRed(tr, rndLote);
          dibujar();
          if (red.paso >= tope || !isFinite(valores.perdida)) frenar();
        }, reducirMovimiento ? 30 : 50);
      }, true);
      boton(botones, "Un paso", function () { frenar(); pasoRed(partir(pts).tr, rndLote); dibujar(); });
      boton(botones, "↺ Pesos iniciales nuevos", function () { frenar(); red.semillaPesos = (red.semillaPesos || 0) + 1; dibujar(); });
    }
    var bPaso = null;
    if (tipo === "kmeans") {
      bPaso = boton(botones, "Paso", function () {
        if (km.fase === 0) { asignar(pts, km); km.fase = 1; } else { mover(pts, km); km.fase = 0; }
        dibujar();
      });
      var relojK = null;
      boton(botones, "▶ Repetir hasta que nada cambie", function () {
        if (relojK) clearInterval(relojK);
        relojK = setInterval(function () {
          if (km.fase === 0) { asignar(pts, km); km.fase = 1; if (km.cambios === 0 && km.iter > 0) { clearInterval(relojK); relojK = null; } }
          else { mover(pts, km); km.fase = 0; }
          if (km.iter > 60) { clearInterval(relojK); relojK = null; }
          dibujar();
        }, reducirMovimiento ? 80 : 500);
      });
      boton(botones, "↺ Otros centros iniciales", function () { semillaCentros = Math.floor(Math.random() * 1e9); km.centros = null; dibujar(); });
    }
    if (cd.azar !== false && !cd.puntos) {
      boton(botones, "🎲 Otra muestra al azar", function () { semilla = Math.floor(Math.random() * 1e9); km.centros = null; dibujar(); });
    }

    /* ---------- puntero: lectura y arrastre del punto de consulta */
    function aDatos(ev) {
      var r = svg.getBoundingClientRect(), sx = (ev.clientX - r.left) / r.width * W, sy = (ev.clientY - r.top) / r.height * H;
      return [x0 + (sx - M) / (W - 2 * M) * (x1 - x0), y0 + (H - M - sy) / (H - 2 * M) * (y1 - y0)];
    }
    var manija = tipo === "knn" && md.consulta && simple.test(String(md.consulta[0])) && simple.test(String(md.consulta[1])) && porNombre[md.consulta[0]] && porNombre[md.consulta[1]] ? md.consulta : null;
    var tomada = false;
    svg.addEventListener("pointermove", function (ev) {
      var p = aDatos(ev);
      if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) { lectura.textContent = ""; return; }
      var extra = "";
      if (tipo === "lineal") extra = "   p = " + fmt(sigma(num(md.w[0], 0) * p[0] + num(md.w[1], 0) * p[1] + num(md.b, 0)), 2);
      lectura.textContent = nombres[0] + " = " + fmt(p[0], 2) + "   " + nombres[1] + " = " + fmt(p[1], 2) + extra;
      if (tomada) { poner(manija[0], p[0]); poner(manija[1], p[1]); dibujar(); }
    });
    svg.addEventListener("pointerleave", function () { lectura.textContent = ""; });
    if (manija) {
      svg.classList.add("w-arrastrable");
      svg.addEventListener("pointerdown", function (ev) {
        var p = aDatos(ev);
        tomada = true; svg.setPointerCapture(ev.pointerId);
        poner(manija[0], p[0]); poner(manija[1], p[1]); dibujar();
      });
      ["pointerup", "pointercancel"].forEach(function (t) { svg.addEventListener(t, function () { tomada = false; }); });
    }
    if (!botones.children.length) botones.remove();
    if (!controles.children.length) controles.remove();
    dibujar();
  }

  /* ------------------------------------------------ código Python paso a paso */

  var PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";
  var PISTAS_ERROR = {
    NameError: "Usaste un nombre que Python no conoce. Revisá que la variable o función esté definida antes de usarla y que esté escrita igual (las mayúsculas cuentan).",
    SyntaxError: "Python no entiende cómo está escrita una línea. Revisá paréntesis y comillas sin cerrar, y los dos puntos (:) al final de if, for, while y def.",
    IndentationError: "La sangría (los espacios al principio de la línea) no es correcta. Lo que va adentro de un if, for, while o def lleva 4 espacios más que esa línea.",
    TypeError: "Estás combinando tipos que no van juntos (por ejemplo, sumar un texto y un número) o llamando a una función con argumentos de más o de menos.",
    IndexError: "Pediste una posición que no existe. Las posiciones se cuentan desde 0: una lista de 3 elementos tiene las posiciones 0, 1 y 2.",
    KeyError: "El diccionario no tiene esa clave. Fijate cómo está escrita o usá .get() para dar un valor por defecto.",
    ZeroDivisionError: "Hay una división por cero.",
    ValueError: "Una función recibió un valor que no puede usar (por ejemplo, convertir \"hola\" en número, o arrays de formas que no coinciden).",
    AttributeError: "Ese objeto no tiene ese método o atributo. Revisá cómo está escrito y de qué tipo es el objeto."
  };

  function pistaError(mensaje) {
    var tipo = /(\w+(?:Error|Exception))\b/.exec(mensaje || "");
    return tipo && PISTAS_ERROR[tipo[1]] ? PISTAS_ERROR[tipo[1]] : "";
  }

  /* Python corre en un Worker: un bucle infinito no congela la página y se puede cortar. */
  function trabajadorPython(base, preludio) {
    /* global importScripts, loadPyodide */
    importScripts(base + "pyodide.js");
    var py = null;
    self.onmessage = async function (e) {
      var salida = [];
      try {
        if (!py) py = await loadPyodide({ indexURL: base });
        py.setStdout({ batched: function (s) { salida.push(s); } });
        py.setStderr({ batched: function (s) { salida.push(s); } });
        await py.loadPackagesFromImports(e.data.codigo, {
          messageCallback: function (m) {
            if (/^Loading /.test(m)) self.postMessage({ tipo: "cargando", texto: m.replace(/^Loading /, "") });
          },
          errorCallback: function () {}
        });
        self.postMessage({ tipo: "corriendo" });
        py.globals.set("_tutor_codigo", e.data.codigo);
        var imagenes = await py.runPythonAsync(preludio);
        var lista = imagenes.toJs();
        imagenes.destroy();
        self.postMessage({ tipo: "fin", ok: true, salida: salida.join("\n"), imagenes: lista });
      } catch (err) {
        self.postMessage({ tipo: "fin", ok: false, salida: salida.join("\n"), error: String((err && err.message) || err) });
      }
    };
  }

  var PRELUDIO = [
    "import os, sys, io, base64, warnings",
    "os.environ['MPLBACKEND'] = 'agg'",
    "warnings.filterwarnings('ignore', message='.*non-interactive.*')",
    "_tutor_ns = {'__name__': '__main__'}",
    "try:",
    "    exec(compile(_tutor_codigo, '<tu código>', 'exec'), _tutor_ns)",
    "finally:",
    "    sys.stdout.flush()",
    "_tutor_imgs = []",
    "if 'matplotlib.pyplot' in sys.modules:",
    "    import matplotlib.pyplot as _plt",
    "    for _n in _plt.get_fignums():",
    "        _buf = io.BytesIO()",
    "        _plt.figure(_n).savefig(_buf, format='png', dpi=100, bbox_inches='tight')",
    "        _tutor_imgs.append(base64.b64encode(_buf.getvalue()).decode())",
    "    _plt.close('all')",
    "_tutor_imgs"
  ].join("\n");

  var corredor = null;

  function ejecutarPython(codigo, avisar) {
    return new Promise(function (resolver) {
      if (!corredor) {
        var fuente = "(" + trabajadorPython.toString() + ")(" + JSON.stringify(PYODIDE) + ", " + JSON.stringify(PRELUDIO) + ");";
        var url = URL.createObjectURL(new Blob([fuente], { type: "text/javascript" }));
        corredor = new Worker(url);
      }
      var w = corredor, reloj = null;
      function terminar(res) {
        clearTimeout(reloj);
        w.onmessage = null; w.onerror = null;
        resolver(res);
      }
      w.onmessage = function (e) {
        if (e.data.tipo === "corriendo") {
          avisar("Ejecutando…");
          reloj = setTimeout(function () {
            w.terminate(); corredor = null;
            terminar({ ok: false, salida: "", error: "El programa tardó más de 15 segundos y lo corté. ¿Hay un bucle que nunca termina?" });
          }, 15000);
        } else if (e.data.tipo === "cargando") {
          avisar("Descargando bibliotecas (solo la primera vez): " + e.data.texto + "…");
        } else if (e.data.tipo === "fin") {
          terminar(e.data);
        }
      };
      w.onerror = function () {
        w.terminate(); corredor = null;
        terminar({ ok: false, salida: "", error: "No se pudo cargar Python en el navegador. Hace falta conexión a internet la primera vez." });
      };
      w.postMessage({ codigo: codigo });
    });
  }

  function limpiarError(mensaje) {
    var lineas = String(mensaje).split("\n"), desde = -1;
    lineas.forEach(function (l, i) { if (desde < 0 && l.indexOf("<tu código>") >= 0) desde = i; });
    var util = (desde >= 0 ? lineas.slice(desde) : lineas.slice(-3)).filter(function (l) { return l.trim(); });
    return util.join("\n").replace(/^\s*File "<tu código>", line (\d+)(?:, in (\S+))?/gm, function (_, n, donde) {
      return "Línea " + n + (donde && donde !== "<module>" ? " (dentro de " + donde + ")" : "");
    });
  }

  function editorPython(nodo, original) {
    var caja = el("div", { class: "w-editor" }, nodo);
    var area = el("textarea", { class: "w-editor-texto", spellcheck: "false", autocapitalize: "off", autocomplete: "off", "aria-label": "Código para editar" }, caja);
    area.value = original;
    area.rows = Math.min(24, Math.max(4, original.split("\n").length + 1));
    var botones = el("div", { class: "w-botones" }, caja);
    var estado = el("p", { class: "w-editor-estado", "aria-live": "polite" }, caja);
    var salida = el("pre", { class: "w-salida", hidden: "" }, caja);
    var error = el("div", { class: "w-error", hidden: "" }, caja);
    var imagenes = el("div", { class: "w-imagenes" }, caja);
    var corriendo = false;

    function correr() {
      if (corriendo) return;
      corriendo = true; ejecutar.disabled = true;
      estado.textContent = corredor ? "Ejecutando…" : "Cargando Python en tu navegador (la primera vez tarda unos segundos)…";
      salida.hidden = true; error.hidden = true; imagenes.innerHTML = "";
      ejecutarPython(area.value, function (t) { estado.textContent = t; }).then(function (r) {
        corriendo = false; ejecutar.disabled = false;
        estado.textContent = r.ok ? "Listo." : "";
        if (r.salida) { salida.textContent = r.salida; salida.hidden = false; }
        else if (r.ok && !(r.imagenes || []).length) { salida.textContent = "(El programa no imprimió nada. Usá print() para ver resultados.)"; salida.hidden = false; }
        (r.imagenes || []).forEach(function (b64) { el("img", { src: "data:image/png;base64," + b64, alt: "Gráfico generado por tu código" }, imagenes); });
        if (!r.ok) {
          error.innerHTML = "";
          el("pre", {}, error, limpiarError(r.error));
          var pista = pistaError(r.error);
          if (pista) el("p", {}, error, pista);
          error.hidden = false;
        }
      });
    }
    var ejecutar = boton(botones, "▶ Ejecutar", correr);
    ejecutar.classList.add("principal");
    boton(botones, "↺ Volver al original", function () { area.value = original; area.focus(); });
    el("span", { class: "w-atajo" }, botones, "Ctrl + Enter ejecuta");
    area.addEventListener("keydown", function (e) {
      if (e.key === "Tab" && !e.shiftKey) {
        e.preventDefault();
        var i = area.selectionStart;
        area.setRangeText("    ", i, area.selectionEnd, "end");
      } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault(); correr();
      }
    });
    return { caja: caja, foco: function () { area.focus(); }, correr: correr };
  }

  function codigo(nodo, cfg) {
    var raiz = el("div", { class: "w-codigo" }, nodo);
    var vista = el("div", { class: "w-codigo-vista" }, raiz);
    var lineas = el("ol", { class: "w-lineas", "aria-label": "Código" }, vista);
    var filas = (cfg.lineas || String(cfg.codigo).replace(/\n$/, "").split("\n")).map(function (html, i) {
      var li = el("li", { class: "w-linea", "data-n": i + 1 }, lineas);
      el("span", { class: "w-linea-n", "aria-hidden": "true" }, li, String(i + 1));
      el("span", { class: "w-linea-marca", "aria-hidden": "true" }, li);
      var c = el("code", {}, li);
      if (cfg.lineas) c.innerHTML = html || " "; else c.textContent = html || " ";
      return li;
    });

    var traza = cfg.traza;
    if (traza && traza.pasos && traza.pasos.length) {
      var panel = el("div", { class: "w-estado" }, vista);
      var controles = el("div", { class: "w-botones w-pasos-control" }, raiz);
      var bInicio = boton(controles, "⏮", function () { ir(0); });
      bInicio.setAttribute("aria-label", "Ir al principio");
      var bAntes = boton(controles, "◀ Anterior", function () { ir(k - 1); });
      var contador = el("span", { class: "w-contador", "aria-live": "polite" }, controles);
      var bDespues = boton(controles, "Siguiente ▶", function () { ir(k + 1); });
      bDespues.classList.add("principal");
      var bFin = boton(controles, "⏭", function () { ir(traza.pasos.length); });
      bFin.setAttribute("aria-label", "Ir al final");
      var descripcion = el("p", { class: "w-explicacion w-paso-texto", "aria-live": "polite" }, raiz);
      var k = 0;

      /* Paso 0: antes de empezar. Paso i (1..n): el estado anotado en traza.pasos[i-1]. */
      function ir(nuevo) {
        k = Math.max(0, Math.min(traza.pasos.length, nuevo));
        var p = k > 0 ? traza.pasos[k - 1] : null, previo = k > 1 ? traza.pasos[k - 2] : null;
        filas.forEach(function (f) { f.classList.remove("actual", "anterior", "con-error"); });
        if (!p) {
          var primera = traza.pasos[0];
          if (primera && primera.linea) filas[primera.linea - 1].classList.add("actual");
        } else {
          if (previo && previo.linea && p.evento !== "error") filas[previo.linea - 1].classList.add("anterior");
          if (p.linea) filas[p.linea - 1].classList.add(p.evento === "error" ? "con-error" : "actual");
        }
        dibujarEstado(p, previo);
        descripcion.textContent = describir(p, previo);
        contador.textContent = k === 0 ? "Inicio" : "Paso " + k + " de " + traza.pasos.length;
        bInicio.disabled = bAntes.disabled = k === 0;
        bFin.disabled = bDespues.disabled = k === traza.pasos.length;
      }

      function describir(p, previo) {
        if (!p) return "Tocá «Siguiente» para ejecutar el programa de a un paso. La flecha marca la línea que viene; la línea sombreada, la que se acaba de ejecutar.";
        var antes = previo && previo.linea && previo.evento === "linea" ? "Se ejecutó la línea " + previo.linea + ". " : "";
        if (p.evento === "linea") return antes + "Ahora va la línea " + p.linea + ".";
        if (p.evento === "llamada") {
          var vars = p.marcos.length ? p.marcos[p.marcos.length - 1].variables : {};
          var args = Object.keys(vars).map(function (n) { return n + " = " + vars[n]; }).join(", ");
          return antes + "Se llama a la función " + p.funcion + "()" + (args ? " con " + args : "") + ": el programa salta adentro de la función.";
        }
        if (p.evento === "retorno") return antes + "La función " + p.funcion + "() termina y devuelve " + p.devuelve + ". El programa vuelve a donde se la llamó.";
        if (p.evento === "error") return "El programa se detuvo con un error en la línea " + p.linea + ": " + p.error + ". " + pistaError(p.error);
        return antes + "Terminó el programa.";
      }

      function dibujarEstado(p, previo) {
        panel.innerHTML = "";
        el("h3", {}, panel, "Variables");
        var marcos = p ? p.marcos : [];
        var anteriores = {};
        (previo ? previo.marcos : []).forEach(function (m) { anteriores[m.nombre] = m.variables; });
        if (!marcos.length || marcos.every(function (m) { return !Object.keys(m.variables).length; })) {
          el("p", { class: "w-vacio" }, panel, "Todavía no hay variables.");
        }
        marcos.forEach(function (m, i) {
          var nombres = Object.keys(m.variables);
          if (!nombres.length && i === 0) return;
          var caja = el("div", { class: "w-marco" + (i === marcos.length - 1 && i > 0 ? " activo" : "") }, panel);
          if (marcos.length > 1 || i > 0) el("div", { class: "w-marco-nombre" }, caja, i === 0 ? "Programa" : "Dentro de " + m.nombre);
          var tabla = el("dl", {}, caja);
          nombres.forEach(function (n) {
            var antes = anteriores[m.nombre], cambio = !antes || antes[n] !== m.variables[n];
            var fila = el("div", { class: "w-var" + (cambio && previo ? " cambio" : "") }, tabla);
            el("dt", {}, fila, n);
            el("dd", {}, fila, m.variables[n]);
          });
        });
        if (p && p.evento === "retorno") el("p", { class: "w-devuelve" }, panel, p.funcion + "() devuelve " + p.devuelve);
        el("h3", {}, panel, "Salida");
        var texto = p ? p.salida : "";
        el("pre", { class: "w-salida" + (texto ? "" : " vacia") }, panel, texto || "(nada impreso todavía)");
      }

      raiz.setAttribute("tabindex", "0");
      raiz.addEventListener("keydown", function (e) {
        if (e.target !== raiz) return;
        if (e.key === "ArrowRight") { e.preventDefault(); ir(k + 1); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); ir(k - 1); }
      });
      ir(0);
    } else if (cfg.salida_esperada) {
      el("pre", { class: "w-salida" }, raiz, cfg.salida_esperada);
    }

    if (cfg.editable !== false) {
      var abajo = el("div", { class: "w-botones" }, raiz);
      var editor = null, bCorrer = null;
      var bEditar = boton(abajo, "✎ Editar y ejecutar", function () {
        if (!editor) { editor = editorPython(raiz, cfg.codigo.replace(/\n$/, "")); }
        else { editor.caja.hidden = !editor.caja.hidden; }
        bEditar.textContent = editor.caja.hidden ? "✎ Editar y ejecutar" : "Ocultar el editor";
        if (bCorrer) bCorrer.hidden = !editor.caja.hidden;
        if (!editor.caja.hidden) editor.foco();
      });
      if (!(traza && traza.pasos && traza.pasos.length)) {
        /* Sin paso a paso (por ejemplo, gráficos): un botón para ejecutarlo de una. */
        bCorrer = boton(abajo, "▶ Ejecutar", function () {
          if (!editor) editor = editorPython(raiz, cfg.codigo.replace(/\n$/, ""));
          editor.caja.hidden = false; bEditar.textContent = "Ocultar el editor"; bCorrer.hidden = true;
          editor.correr();
        });
        bCorrer.classList.add("principal");
        abajo.insertBefore(bCorrer, bEditar);
      }
    }
  }

  /* ------------------------------------------------------------- arranque */


  /* ---------------------------------------------------------- convolución y pooling sobre una imagen chica */
  var IMAGENES = {
    cruz: ["00000000", "00011000", "00011000", "01111110", "01111110", "00011000", "00011000", "00000000"],
    cuadrado: ["00000000", "00000000", "00111100", "00111100", "00111100", "00111100", "00000000", "00000000"],
    diagonal: ["10000000", "01000000", "00100000", "00010000", "00001000", "00000100", "00000010", "00000001"],
    siete: ["00000000", "01111110", "00000110", "00001100", "00011000", "00110000", "00110000", "00000000"],
    borde: ["00001111", "00001111", "00001111", "00001111", "00001111", "00001111", "00001111", "00001111"]
  };
  var NUCLEOS = {
    identidad: [[0, 0, 0], [0, 1, 0], [0, 0, 0]],
    desenfoque: [[1 / 9, 1 / 9, 1 / 9], [1 / 9, 1 / 9, 1 / 9], [1 / 9, 1 / 9, 1 / 9]],
    bordes_verticales: [[-1, 0, 1], [-1, 0, 1], [-1, 0, 1]],
    bordes_horizontales: [[-1, -1, -1], [0, 0, 0], [1, 1, 1]],
    realce: [[0, -1, 0], [-1, 5, -1], [0, -1, 0]],
    laplaciano: [[0, 1, 0], [1, -4, 1], [0, 1, 0]],
    diagonal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  };
  function convolucion(nodo, cfg) {
    var valores = {}, defs = cfg.parametros || [];
    defs.forEach(function (p) { valores[p.nombre] = +p.valor; });
    var cache = {};
    function num(v, d) {
      if (v === undefined || v === null) return d;
      if (typeof v === "number") return v;
      try { cache[v] = cache[v] || compilar(String(v)); var r = cache[v](valores); return isFinite(r) ? r : d; } catch (e) { return d; }
    }
    var img = (typeof cfg.imagen === "string" ? IMAGENES[cfg.imagen] : cfg.imagen) || IMAGENES.cruz;
    var A = img.map(function (f) { return typeof f === "string" ? f.split("").map(Number) : f.map(Number); });
    var modo = cfg.modo || "convolucion";
    function nucleoActual() {
      if (modo !== "convolucion") { var t = Math.max(1, Math.round(num(cfg.tam, 2))), z = []; for (var i = 0; i < t; i++) { z.push([]); for (var j = 0; j < t; j++) z[i].push(1); } return z; }
      var k = cfg.nucleo;
      if (cfg.nucleos) k = cfg.nucleos[Math.max(0, Math.min(cfg.nucleos.length - 1, Math.round(num(cfg.cual, 0))))];
      if (typeof k === "string") return NUCLEOS[k] || NUCLEOS.identidad;
      return (k || NUCLEOS.identidad).map(function (f) { return f.map(function (v) { return num(v, 0); }); });
    }
    var sel = { i: 0, j: 0 }, reloj = null;
    var svg = el("svg:svg", { role: "img", "aria-label": cfg.titulo || (modo === "convolucion" ? "Convolución" : "Pooling") }, el("div", { class: "w-conv" }, nodo));
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var botones = el("div", { class: "w-botones" }, nodo);
    function celda(g, x, y, t, v, maxAbs, clase) {
      var neg = v < 0, op = maxAbs > 0 ? Math.min(1, Math.abs(v) / maxAbs) : 0;
      el("svg:rect", { x: x, y: y, width: t, height: t, class: "w-celda" + (clase ? " " + clase : "") }, g);
      if (op > 0.001) el("svg:rect", { x: x, y: y, width: t, height: t, class: "w-celda-valor " + (neg ? "neg" : "pos"), "fill-opacity": (0.15 + 0.75 * op).toFixed(3) }, g);
      if (t >= 22) el("svg:text", { x: x + t / 2, y: y + t / 2 + 4, class: "w-celda-num" + (op > 0.6 ? " claro" : ""), "text-anchor": "middle" }, g, fmtCorto(v));
    }
    function fmtCorto(v) { var r = Math.round(v * 100) / 100; return Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : fmt(r, Math.abs(r) < 1 ? 2 : 1); }
    function calcular() {
      var K = nucleoActual(), kt = K.length, pad = modo === "convolucion" ? Math.max(0, Math.round(num(cfg.relleno, 0))) : 0;
      var st = Math.max(1, Math.round(num(cfg.paso, modo === "convolucion" ? 1 : kt)));
      var n = A.length, m = A[0].length, P = [];
      for (var i = 0; i < n + 2 * pad; i++) { P.push([]); for (var j = 0; j < m + 2 * pad; j++) P[i].push(i < pad || j < pad || i >= n + pad || j >= m + pad ? 0 : A[i - pad][j - pad]); }
      var ho = Math.floor((n + 2 * pad - kt) / st) + 1, wo = Math.floor((m + 2 * pad - kt) / st) + 1, O = [];
      for (var a = 0; a < ho; a++) {
        O.push([]);
        for (var b = 0; b < wo; b++) {
          var acc = modo === "maxpool" ? -Infinity : 0;
          for (var u = 0; u < kt; u++) for (var v = 0; v < kt; v++) {
            var x = P[a * st + u][b * st + v];
            if (modo === "maxpool") acc = Math.max(acc, x); else if (modo === "promedio") acc += x / (kt * kt); else acc += K[u][v] * x;
          }
          if (cfg.relu && acc < 0) acc = 0;
          O[a].push(acc);
        }
      }
      return { K: K, kt: kt, pad: pad, st: st, P: P, O: O, ho: ho, wo: wo };
    }
    function dibujar() {
      var R = calcular();
      sel.i = Math.min(sel.i, R.ho - 1); sel.j = Math.min(sel.j, R.wo - 1);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var np = R.P.length, t = Math.max(16, Math.min(30, Math.floor(260 / np))), tk = 30, to = Math.max(16, Math.min(30, Math.floor(260 / Math.max(R.ho, R.wo))));
      var gap = 46, xIn = 10, xK = xIn + np * t + gap, xOut = xK + (modo === "convolucion" ? R.kt * tk + gap : 0), top = 34;
      var W = xOut + R.wo * to + 10, H = top + Math.max(np * t, R.ho * to, R.kt * tk) + 12;
      svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      el("svg:text", { x: xIn, y: 20, class: "w-num" }, svg, R.pad ? "entrada (con relleno)" : "entrada");
      if (modo === "convolucion") el("svg:text", { x: xK, y: 20, class: "w-num" }, svg, "núcleo");
      el("svg:text", { x: xOut, y: 20, class: "w-num" }, svg, modo === "convolucion" ? "salida (mapa)" : "salida");
      var gIn = el("svg:g", null, svg);
      for (var i = 0; i < np; i++) for (var j = 0; j < R.P[0].length; j++) {
        var esRelleno = i < R.pad || j < R.pad || i >= np - R.pad || j >= R.P[0].length - R.pad;
        celda(gIn, xIn + j * t, top + i * t, t, R.P[i][j], 1, esRelleno ? "relleno" : "");
      }
      el("svg:rect", { x: xIn + sel.j * R.st * t, y: top + sel.i * R.st * t, width: R.kt * t, height: R.kt * t, class: "w-ventana" }, svg);
      if (modo === "convolucion") {
        var mk = 0; R.K.forEach(function (f) { f.forEach(function (v) { mk = Math.max(mk, Math.abs(v)); }); });
        var gK = el("svg:g", null, svg);
        for (var u = 0; u < R.kt; u++) for (var v = 0; v < R.kt; v++) celda(gK, xK + v * tk, top + u * tk, tk, R.K[u][v], mk, "");
      }
      var mo = 0; R.O.forEach(function (f) { f.forEach(function (v) { mo = Math.max(mo, Math.abs(v)); }); });
      var gOut = el("svg:g", null, svg);
      R.O.forEach(function (f, a) {
        f.forEach(function (v, b) {
          var g = el("svg:g", { class: "w-celda-sel", tabindex: "0", role: "button", "aria-label": "celda " + (a + 1) + ", " + (b + 1) }, gOut);
          celda(g, xOut + b * to, top + a * to, to, v, mo, "");
          function elegir() { parar(); sel = { i: a, j: b }; dibujar(); }
          g.addEventListener("click", elegir);
          g.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); elegir(); } });
        });
      });
      el("svg:rect", { x: xOut + sel.j * to, y: top + sel.i * to, width: to, height: to, class: "w-ventana" }, svg);
      /* La cuenta de la celda elegida. */
      var terminos = [], vals = [];
      for (var u2 = 0; u2 < R.kt; u2++) for (var v2 = 0; v2 < R.kt; v2++) {
        var x = R.P[sel.i * R.st + u2][sel.j * R.st + v2];
        vals.push(x);
        if (modo === "convolucion" && R.K[u2][v2] !== 0) terminos.push(fmtCorto(R.K[u2][v2]) + " \\cdot " + fmtCorto(x));
      }
      var res = R.O[sel.i][sel.j], cuenta;
      if (modo === "convolucion") cuenta = (terminos.length ? terminos.join(" + ").replace(/\+ -/g, "- ") : "0") + (cfg.relu ? " \\quad\\xrightarrow{\\text{ReLU}}\\quad " : " = ") + fmtCorto(res);
      else cuenta = (modo === "maxpool" ? "\\max" : "\\text{promedio}") + "(" + vals.map(fmtCorto).join(",\\ ") + ") = " + fmtCorto(res);
      Object.assign(valores, { salida: res, fila: sel.i + 1, columna: sel.j + 1, alto: R.ho, ancho: R.wo, relleno: R.pad, paso_conv: R.st });
      tex(formula, (cfg.formula ? plantilla(cfg.formula, valores) + " \\qquad " : "") + "\\text{celda } (" + (sel.i + 1) + ",\\," + (sel.j + 1) + "):\\ " + cuenta, true);
    }
    function parar() { if (reloj) { clearInterval(reloj); reloj = null; bRec.textContent = "▶ Recorrer"; bRec.setAttribute("aria-pressed", "false"); } }
    var bRec = boton(botones, "▶ Recorrer", function () {
      if (reloj) { parar(); return; }
      bRec.textContent = "⏸ Pausar"; bRec.setAttribute("aria-pressed", "true");
      reloj = setInterval(function () {
        var R = calcular();
        sel.j++;
        if (sel.j >= R.wo) { sel.j = 0; sel.i++; }
        if (sel.i >= R.ho) { sel.i = 0; sel.j = 0; parar(); }
        dibujar();
      }, reducirMovimiento ? 400 : 700);
    }, true);
    defs.forEach(function (p) { control(controles, p, function (v) { valores[p.nombre] = v; dibujar(); }); });
    dibujar();
  }

  /* ---------------------------------------------------------- mapa de calor (pesos de atención) */
  function calor(nodo, cfg) {
    var valores = {}, defs = cfg.parametros || [];
    defs.forEach(function (p) { valores[p.nombre] = +p.valor; });
    var cache = {};
    function num(v, d) {
      if (v === undefined || v === null) return d;
      if (typeof v === "number") return v;
      try { cache[v] = cache[v] || compilar(String(v)); var r = cache[v](valores); return isFinite(r) ? r : d; } catch (e) { return d; }
    }
    var filas = cfg.filas || [], cols = cfg.columnas || filas, elegida = Math.max(0, Math.min(filas.length - 1, +(cfg.fila_inicial || 0)));
    var svg = el("svg:svg", { role: "img", "aria-label": cfg.titulo || "Mapa de calor" }, el("div", { class: "w-calor" }, nodo));
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    function vec(lista) { return (lista || []).map(function (v) { return num(v, 0); }); }
    function calcular() {
      var S = [], d = 1;
      if (cfg.consultas) {
        var Q = cfg.consultas.map(vec), K = (cfg.claves || cfg.consultas).map(vec);
        d = Q[0].length;
        for (var i = 0; i < Q.length; i++) { S.push([]); for (var j = 0; j < K.length; j++) { var s0 = 0; for (var k = 0; k < d; k++) s0 += Q[i][k] * K[j][k]; S[i].push(cfg.escalar === false ? s0 : s0 / Math.sqrt(d)); } }
      } else {
        S = (cfg.matriz || []).map(vec);
      }
      var T = Math.max(1e-3, num(cfg.temperatura, 1)), Pm = [];
      S.forEach(function (f, i) {
        var visibles = f.map(function (_, j) { return !(cfg.mascara === "causal" && j > i); });
        if (cfg.softmax === false) { Pm.push(f.map(function (v, j) { return visibles[j] ? v : NaN; })); return; }
        var mx = -Infinity; f.forEach(function (v, j) { if (visibles[j]) mx = Math.max(mx, v / T); });
        var e = f.map(function (v, j) { return visibles[j] ? Math.exp(v / T - mx) : 0; }), z = e.reduce(function (a, b) { return a + b; }, 0);
        Pm.push(e.map(function (v, j) { return visibles[j] ? v / z : NaN; }));
      });
      var Vs = cfg.valores ? cfg.valores.map(vec) : null, out = null;
      if (Vs) out = Pm.map(function (f) { var o = Vs[0].map(function () { return 0; }); f.forEach(function (p, j) { if (isFinite(p)) Vs[j].forEach(function (v, k) { o[k] += p * v; }); }); return o; });
      return { S: S, P: Pm, T: T, d: d, out: out };
    }
    function dibujar() {
      var R = calcular(), t = 52, xl = 84, yl = 34, W = xl + cols.length * t + 8, H = yl + filas.length * t + 8;
      svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      cols.forEach(function (c, j) { el("svg:text", { x: xl + j * t + t / 2, y: yl - 10, class: "w-calor-rot", "text-anchor": "middle" }, svg, c); });
      filas.forEach(function (f, i) {
        var g = el("svg:g", { class: "w-celda-sel", tabindex: "0", role: "button", "aria-label": "fila " + f }, svg);
        el("svg:text", { x: xl - 8, y: yl + i * t + t / 2 + 5, class: "w-calor-rot" + (i === elegida ? " elegida" : ""), "text-anchor": "end" }, g, f);
        R.P[i].forEach(function (p, j) {
          var x = xl + j * t, y = yl + i * t;
          el("svg:rect", { x: x, y: y, width: t, height: t, class: "w-celda" + (isFinite(p) ? "" : " relleno") }, g);
          if (isFinite(p)) {
            var op = cfg.softmax === false ? Math.min(1, Math.abs(p) / (Math.max.apply(null, R.P.map(function (r) { return Math.max.apply(null, r.filter(isFinite).map(Math.abs)); })) || 1)) : p;
            el("svg:rect", { x: x, y: y, width: t, height: t, class: "w-celda-valor " + (p < 0 ? "neg" : "pos"), "fill-opacity": (0.08 + 0.85 * op).toFixed(3) }, g);
            el("svg:text", { x: x + t / 2, y: y + t / 2 + 5, class: "w-celda-num" + (op > 0.55 ? " claro" : ""), "text-anchor": "middle" }, g, fmt(p, 2));
          } else el("svg:text", { x: x + t / 2, y: y + t / 2 + 5, class: "w-celda-num", "text-anchor": "middle" }, g, "—");
        });
        function elegir() { elegida = i; dibujar(); }
        g.addEventListener("click", elegir);
        g.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); elegir(); } });
      });
      el("svg:rect", { x: xl, y: yl + elegida * t, width: cols.length * t, height: t, class: "w-ventana" }, svg);
      var fila = R.P[elegida], puntajes = R.S[elegida];
      valores.fila = elegida + 1;
      fila.forEach(function (p, j) { valores["p" + (j + 1)] = p; valores["s" + (j + 1)] = puntajes[j]; });
      if (R.out) R.out[elegida].forEach(function (v, k) { valores["salida" + (k + 1)] = v; });
      var partes = [];
      if (cfg.softmax !== false) {
        var vis = puntajes.map(function (s0, j) { return isFinite(fila[j]) ? fmt(s0, 2) : null; }).filter(function (v) { return v !== null; });
        partes.push("\\text{" + String(filas[elegida]).replace(/[{}\\]/g, "") + "}:\\ \\operatorname{softmax}\\!\\left(" + (R.T !== 1 ? "\\tfrac{1}{" + fmt(R.T, 2) + "}" : "") + "(" + vis.join(";\\ ") + ")\\right) = (" + fila.filter(isFinite).map(function (p) { return fmt(p, 2); }).join(";\\ ") + ")");
      }
      if (R.out) partes.push("\\text{salida} = (" + R.out[elegida].map(function (v) { return fmt(v, 2); }).join(";\\ ") + ")");
      if (cfg.formula) partes.push(plantilla(cfg.formula, valores));
      tex(formula, partes.length > 1 ? "\\begin{gathered}" + partes.join(" \\\\ ") + "\\end{gathered}" : partes.join(""), true);
    }
    defs.forEach(function (p) { control(controles, p, function (v) { valores[p.nombre] = v; dibujar(); }); });
    dibujar();
  }

  /* ---------------------------------------------- grafo de cómputo (adelante y atrás) */
  /* Cada operación: f (hacia adelante), d (derivadas locales respecto de cada entrada, dadas
     las entradas y la salida), t (cómo se escribe en el nodo) y l (la derivada local en TeX). */
  var OPS_GRAFO = {
    suma: { f: function (a, b) { return a + b; }, d: function (a, b) { return [1, 1]; }, t: function (A, B) { return A + " + " + B; }, l: function () { return ["1", "1"]; } },
    resta: { f: function (a, b) { return a - b; }, d: function () { return [1, -1]; }, t: function (A, B) { return A + " − " + B; }, l: function () { return ["1", "-1"]; } },
    mul: { f: function (a, b) { return a * b; }, d: function (a, b) { return [b, a]; }, t: function (A, B) { return A + " · " + B; }, l: function (A, B) { return [B, A]; } },
    div: { f: function (a, b) { return a / b; }, d: function (a, b) { return [1 / b, -a / (b * b)]; }, t: function (A, B) { return A + " / " + B; }, l: function (A, B) { return ["\\tfrac{1}{" + B + "}", "-\\tfrac{" + A + "}{" + B + "^2}"]; } },
    neg: { f: function (a) { return -a; }, d: function () { return [-1]; }, t: function (A) { return "−" + A; }, l: function () { return ["-1"]; } },
    cuadrado: { f: function (a) { return a * a; }, d: function (a) { return [2 * a]; }, t: function (A) { return A + "²"; }, l: function (A) { return ["2" + A]; } },
    pot: { f: function (a, b, k) { return Math.pow(a, k); }, d: function (a, b, k) { return [k * Math.pow(a, k - 1)]; }, t: function (A, B, k) { return A + "^" + fmt(k); }, l: function (A, B, N, k) { return [fmt(k) + A + "^{" + fmt(k - 1) + "}"]; } },
    exp: { f: function (a) { return Math.exp(a); }, d: function (a) { return [Math.exp(a)]; }, t: function (A) { return "exp(" + A + ")"; }, l: function (A, B, N) { return ["e^{" + A + "} = " + N]; } },
    ln: { f: function (a) { return Math.log(a); }, d: function (a) { return [1 / a]; }, t: function (A) { return "ln(" + A + ")"; }, l: function (A) { return ["\\tfrac{1}{" + A + "}"]; } },
    tanh: { f: function (a) { return Math.tanh(a); }, d: function (a) { var t = Math.tanh(a); return [1 - t * t]; }, t: function (A) { return "tanh(" + A + ")"; }, l: function (A, B, N) { return ["1 - " + N + "^2"]; } },
    relu: { f: function (a) { return Math.max(0, a); }, d: function (a) { return [a > 0 ? 1 : 0]; }, t: function (A) { return "relu(" + A + ")"; }, l: function (A) { return ["[" + A + " > 0]"]; } },
    sigmoide: { f: function (a) { return 1 / (1 + Math.exp(-a)); }, d: function (a) { var s = 1 / (1 + Math.exp(-a)); return [s * (1 - s)]; }, t: function (A) { return "σ(" + A + ")"; }, l: function (A, B, N) { return [N + "(1 - " + N + ")"]; } }
  };

  function grafo(nodo, cfg) {
    var valores = {}, defs = cfg.parametros || [];
    defs.forEach(function (p) { valores[p.nombre] = +p.valor; });
    var cache = {};
    function num(v, d) {
      if (v === undefined || v === null) return d;
      if (typeof v === "number") return v;
      try { cache[v] = cache[v] || compilar(String(v)); var r = cache[v](valores); return isFinite(r) ? r : d; } catch (e) { return d; }
    }
    var nodos = cfg.nodos || [], porId = {};
    nodos.forEach(function (n) { porId[n.id] = n; });
    var salida = porId[cfg.salida] || nodos[nodos.length - 1];
    /* Los nodos con operación, de la salida hacia las hojas (el YAML ya viene en orden topológico). */
    var internos = nodos.filter(function (n) { return n.op; }).reverse();
    var pasoMax = internos.length + 1, paso = 0, reloj = null;
    function nombre(n) { return n.etiqueta || n.id; }
    function corto(v) { return fmt(Math.round(v * 1000) / 1000); }
    function nombreTex(n) { return String(nombre(n)).replace(/^([A-Za-z]+)_?(\d+)$/, "$1_{$2}"); }

    function adelante(cambio) {
      var v = {};
      nodos.forEach(function (n) {
        if (!n.op) v[n.id] = num(n.valor, 0) + (cambio && cambio.id === n.id ? cambio.h : 0);
        else {
          var e = n.entradas.map(function (id) { return v[id]; });
          v[n.id] = OPS_GRAFO[n.op].f(e[0], e[1], n.exponente);
        }
      });
      return v;
    }
    function atras(v, hasta) {
      var g = {}, tocado = {}, cuentas = [];
      nodos.forEach(function (n) { g[n.id] = 0; });
      if (hasta >= 1) { g[salida.id] = 1; tocado[salida.id] = true; }
      for (var i = 0; i < hasta - 1; i++) {
        var n = internos[i], e = n.entradas.map(function (id) { return v[id]; });
        var locales = OPS_GRAFO[n.op].d(e[0], e[1], n.exponente);
        cuentas = n.entradas.map(function (id, j) {
          var antes = g[id], aporte = locales[j] * g[n.id];
          var c = { id: id, local: locales[j], gradSalida: g[n.id], antes: antes, yaTenia: !!tocado[id], aporte: aporte };
          g[id] += aporte; tocado[id] = true; c.despues = g[id];
          return c;
        });
      }
      return { g: g, tocado: tocado, cuentas: cuentas };
    }

    var cajaSvg = el("div", { class: "w-grafo" }, nodo);
    var svg = el("svg:svg", { role: "img", "aria-label": cfg.titulo || "Grafo de cómputo" }, cajaSvg);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var botones = el("div", { class: "w-botones" }, nodo);
    var BW = 96, BH = 58, DX = 124, DY = 76, M = 8;

    function dibujar() {
      /* En pantallas angostas, cajas y separaciones más chicas: el texto queda más grande. */
      var angosto = (nodo.clientWidth || 600) < 520;
      BW = angosto ? 86 : 96; DX = angosto ? 102 : 124;
      var v = adelante(), R = atras(v, paso), actual = paso >= 2 ? internos[paso - 2] : null;
      var maxX = 0, maxY = 0;
      nodos.forEach(function (n) { maxX = Math.max(maxX, n.x); maxY = Math.max(maxY, n.y); });
      var W = M * 2 + maxX * DX + BW, H = M * 2 + maxY * DY + BH;
      svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      svg.style.maxWidth = W + "px";  /* un grafo chico no se agranda de más */
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var defsSvg = el("svg:defs", null, svg);
      var marca = el("svg:marker", { id: "flecha-" + uid, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, defsSvg);
      el("svg:path", { d: "M0,0 L10,5 L0,10 z", class: "w-grafo-punta" }, marca);
      function pos(n) { return { x: M + n.x * DX, y: M + n.y * DY }; }
      /* Aristas: de cada entrada a su nodo. */
      nodos.forEach(function (n) {
        if (!n.op) return;
        var b = pos(n);
        n.entradas.forEach(function (id, j) {
          var a = pos(porId[id]), x1 = a.x + BW, y1 = a.y + BH / 2, x2 = b.x, y2 = b.y + BH / 2 + (n.entradas.length === 2 ? (j === 0 ? -9 : 9) : 0);
          var activa = actual === n, xm = (x1 + x2) / 2;
          el("svg:path", { d: "M" + x1 + "," + y1 + " C" + xm + "," + y1 + " " + xm + "," + y2 + " " + (x2 - 1) + "," + y2, class: "w-grafo-arista" + (activa ? " activa" : ""), "marker-end": "url(#flecha-" + uid + ")" }, svg);
        });
      });
      /* Nodos. */
      nodos.forEach(function (n) {
        var p = pos(n), clase = "w-grafo-nodo" + (n.op ? "" : " hoja") + (actual === n ? " actual" : "") + (actual && actual.entradas.indexOf(n.id) >= 0 ? " recibe" : "") + (paso === 1 && n === salida ? " actual" : "");
        var g = el("svg:g", { class: clase }, svg);
        el("svg:rect", { x: p.x, y: p.y, width: BW, height: BH, rx: 9 }, g);
        var ins = n.op ? n.entradas.map(function (id) { return nombre(porId[id]); }) : [];
        var titulo = nombre(n) + (n.op ? " = " + OPS_GRAFO[n.op].t(ins[0], ins[1], n.exponente) : "");
        el("svg:text", { x: p.x + BW / 2, y: p.y + 17, class: "w-grafo-titulo", "text-anchor": "middle" }, g, titulo);
        el("svg:text", { x: p.x + BW / 2, y: p.y + 35, class: "w-grafo-valor", "text-anchor": "middle" }, g, corto(v[n.id]));
        el("svg:text", { x: p.x + BW / 2, y: p.y + 51, class: "w-grafo-grad" + (R.tocado[n.id] ? "" : " vacio"), "text-anchor": "middle" }, g, "grad " + (R.tocado[n.id] ? corto(R.g[n.id]) : "?"));
      });
      /* Valores para la plantilla: con el paso hacia atrás completo. */
      var completo = atras(v, pasoMax);
      nodos.forEach(function (n) { valores["valor_" + n.id] = v[n.id]; valores["grad_" + n.id] = completo.g[n.id]; });
      var L = nombreTex(salida), lineas = [];
      if (paso === 0) {
        lineas.push("\\text{Hacia adelante: } " + L + " = " + corto(v[salida.id]));
        lineas.push(angosto ? "\\text{(gradientes: sin calcular)}" : "\\text{(los gradientes todavía no se calcularon)}");
      } else if (paso === 1) {
        lineas.push("\\text{Semilla: } \\cb{\\frac{\\partial " + L + "}{\\partial " + L + "} = 1}");
      } else {
        var N = nombreTex(actual), nombresE = actual.entradas.map(function (id) { return nombreTex(porId[id]); });
        var simb = OPS_GRAFO[actual.op].l(nombresE[0], nombresE[1], N, actual.exponente);
        R.cuentas.forEach(function (c, j) {
          var X = nombresE[j];
          var s = "\\frac{\\partial " + L + "}{\\partial " + X + "} \\mathrel{+}= \\underbrace{" + simb[j] + "}_{\\text{local}} \\cdot \\cb{\\frac{\\partial " + L + "}{\\partial " + N + "}}" + (angosto ? " \\\\ " : "") + " = (" + corto(c.local) + ")(" + corto(c.gradSalida) + ")";
          s += c.yaTenia ? (angosto ? " \\\\ \\Rightarrow\\ " : " \\quad\\Rightarrow\\quad ") + corto(c.antes) + " + (" + corto(c.aporte) + ") = \\cb{" + corto(c.despues) + "}" : " = \\cb{" + corto(c.despues) + "}";
          lineas.push(s);
        });
      }
      if (paso === pasoMax) {
        var hojas = nodos.filter(function (n) { return !n.op && !n.constante; });
        lineas.push(angosto ? "\\text{Listo:}" : "\\text{Listo. Gradientes de las hojas" + (cfg.chequeo ? " (y chequeo numérico con } h = 0{,}0001\\text{)" : "") + ":}");
        hojas.forEach(function (n) {
          var s = "\\frac{\\partial " + L + "}{\\partial " + nombreTex(n) + "} = \\cb{" + corto(R.g[n.id]) + "}";
          if (cfg.chequeo) {
            var h = 1e-4, d = (adelante({ id: n.id, h: h })[salida.id] - adelante({ id: n.id, h: -h })[salida.id]) / (2 * h);
            s += angosto ? " \\ (\\text{num.} \\approx " + corto(d) + ")" : " \\qquad \\tfrac{" + L + "(" + nombreTex(n) + " + h) - " + L + "(" + nombreTex(n) + " - h)}{2h} \\approx " + corto(d);
          }
          lineas.push(s);
        });
      }
      if (cfg.formula) lineas.push(plantilla(cfg.formula, valores));
      tex(formula, lineas.length > 1 ? "\\begin{gathered}" + lineas.join(" \\\\[4pt] ") + "\\end{gathered}" : lineas[0], true);
      bAnt.disabled = paso === 0; bSig.disabled = paso === pasoMax;
      estado.textContent = "paso " + paso + " de " + pasoMax;
    }
    var uid = Math.random().toString(36).slice(2, 8);
    function parar() { if (reloj) { clearInterval(reloj); reloj = null; bAnim.textContent = "▶ Retropropagar todo"; bAnim.setAttribute("aria-pressed", "false"); } }
    var bAnt = boton(botones, "← Anterior", function () { parar(); paso = Math.max(0, paso - 1); dibujar(); });
    var bSig = boton(botones, "Siguiente paso →", function () { parar(); paso = Math.min(pasoMax, paso + 1); dibujar(); });
    var bAnim = boton(botones, "▶ Retropropagar todo", function () {
      if (reloj) { parar(); return; }
      if (paso === pasoMax) paso = 0;
      bAnim.textContent = "⏸ Pausar"; bAnim.setAttribute("aria-pressed", "true");
      reloj = setInterval(function () { paso++; dibujar(); if (paso >= pasoMax) parar(); }, reducirMovimiento ? 500 : 1100);
    }, true);
    boton(botones, "↺ Volver al principio", function () { parar(); paso = 0; dibujar(); });
    var estado = el("span", { class: "w-control-nota", "aria-live": "off" }, botones);
    defs.forEach(function (p) { control(controles, p, function (val) { valores[p.nombre] = val; dibujar(); }); });
    dibujar();
  }

  var WIDGETS = { grafico: grafico, fraccion: fraccion, venn: venn, recta: recta, sumatoria: sumatoria, arbol: arbol, vectores: vectores, distribucion: distribucion, campo: campo, datos: datos, codigo: codigo, convolucion: convolucion, calor: calor, grafo: grafo, geometria: geometria, estadistica: estadistica };

  /* ------------------------------------------------ parámetros compartidos */

  /* Deslizadores de los parámetros (salvo los que se mueven arrastrando un punto) y la
     función que fija un valor redondeado al paso y dentro del rango. */
  function parametrosWidget(cfg, valores, controles, ocultos, alCambiar) {
    var defs = {}, ctl = {};
    (cfg.parametros || []).forEach(function (p) {
      defs[p.nombre] = p;
      valores[p.nombre] = +p.valor;
      if (!ocultos[p.nombre] || p.deslizador) ctl[p.nombre] = control(controles, p, function (v) { valores[p.nombre] = v; alCambiar(); });
    });
    return function poner(nombre, v) {
      var p = defs[nombre], paso = +(p.paso || 1);
      v = Math.min(+p.max, Math.max(+p.min, Math.round((v - p.min) / paso) * paso + +p.min));
      v = +v.toFixed(6);
      if (valores[nombre] === v) return false;
      valores[nombre] = v;
      if (ctl[nombre]) ctl[nombre].poner(v);
      return true;
    };
  }

  function evaluador(valores) {
    var cache = {};
    return function (e) {
      if (typeof e === "number") return e;
      var s = String(e);
      if (!cache[s]) cache[s] = compilar(s);
      try { return cache[s](valores); } catch (err) { return NaN; }
    };
  }

  function textosVivos(cfg, valores, formula, explicacion) {
    if (cfg.formula) tex(formula, texComa(plantilla(cfg.formula, valores)), true);
    if (cfg.explicacion) textoRico(explicacion, plantilla(cfg.explicacion, valores));
  }

  /* Texto con **negrita** y $fórmulas$, para las explicaciones escritas en el YAML. */
  function textoRico(nodo, s) {
    while (nodo.firstChild) nodo.removeChild(nodo.firstChild);
    String(s).split(/(\$[^$]+\$|\*\*[^*]+\*\*)/).forEach(function (trozo) {
      if (!trozo) return;
      if (trozo.charAt(0) === "$" && trozo.length > 2) tex(el("span", null, nodo), trozo.slice(1, -1), false);
      else if (trozo.slice(0, 2) === "**" && trozo.length > 4) el("strong", null, nodo, trozo.slice(2, -2));
      else nodo.appendChild(document.createTextNode(trozo));
    });
  }

  /* ---------------------------------------------------------------- geometría */

  var SIMPLE = /^[A-Za-z_]\w*$/;

  /* «Ap» es la imagen de A: se lee A′ (y «App», A″). */
  function primas(id) {
    return String(id).replace(/^([A-Z]\d*)(p+)$/, function (_, a, p) { return a + (p.length === 1 ? "′" : "″"); });
  }

  function anguloEn(P, V, Q) {
    var a1 = Math.atan2(P[1] - V[1], P[0] - V[0]), a2 = Math.atan2(Q[1] - V[1], Q[0] - V[0]);
    var d = Math.abs(a1 - a2);
    if (d > Math.PI) d = 2 * Math.PI - d;
    return d * 180 / Math.PI;
  }

  function areaPoligono(ps) {
    var s = 0;
    for (var i = 0; i < ps.length; i++) { var p = ps[i], q = ps[(i + 1) % ps.length]; s += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(s) / 2;
  }

  function transformarPunto(p, f, pts, num) {
    if (f.traslacion) return [p[0] + num(f.traslacion[0]), p[1] + num(f.traslacion[1])];
    if (f.rotacion) {
      var c = pts[f.rotacion.centro], t = num(f.rotacion.angulo) * Math.PI / 180, dx = p[0] - c[0], dy = p[1] - c[1];
      return [c[0] + dx * Math.cos(t) - dy * Math.sin(t), c[1] + dx * Math.sin(t) + dy * Math.cos(t)];
    }
    if (f.homotecia) {
      var o = pts[f.homotecia.centro], k = num(f.homotecia.razon);
      return [o[0] + k * (p[0] - o[0]), o[1] + k * (p[1] - o[1])];
    }
    if (f.simetria && f.simetria.centro) { var s = pts[f.simetria.centro]; return [2 * s[0] - p[0], 2 * s[1] - p[1]]; }
    var A = pts[f.simetria.eje[0]], B = pts[f.simetria.eje[1]], ux = B[0] - A[0], uy = B[1] - A[1], L = ux * ux + uy * uy;
    var t2 = ((p[0] - A[0]) * ux + (p[1] - A[1]) * uy) / L, hx = A[0] + t2 * ux, hy = A[1] + t2 * uy;
    return [2 * hx - p[0], 2 * hy - p[1]];
  }

  /* Calcula las coordenadas de todos los puntos (también imágenes y puntos medios) y deja en
     valores lo que usan las plantillas: A_x, A_y, d_AB, ang_BAC, area_ABC, per_ABC, radio_O. */
  function geoCalcular(cfg, valores) {
    var num = evaluador(valores), pts = {};
    function poner(id, xy) { pts[id] = xy; valores[id + "_x"] = xy[0]; valores[id + "_y"] = xy[1]; }
    (cfg.puntos || []).forEach(function (p) { poner(p.id, [num(p.x), num(p.y)]); });
    (cfg.figuras || []).forEach(function (f) {
      if (f.tipo === "imagen") {
        f.de.forEach(function (id) { poner(id + (f.sufijo || "p"), transformarPunto(pts[id], f, pts, num)); });
      } else if (f.tipo === "punto_medio") {
        var a = pts[f.de[0]], b = pts[f.de[1]];
        poner(f.id, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      }
    });
    var ids = Object.keys(pts);
    ids.forEach(function (a) {
      ids.forEach(function (b) { if (a !== b) valores["d_" + a + b] = Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]); });
    });
    (cfg.figuras || []).forEach(function (f) {
      if (f.tipo === "angulo") {
        valores["ang_" + f.vertices.join("")] = anguloEn(pts[f.vertices[0]], pts[f.vertices[1]], pts[f.vertices[2]]);
      } else if (f.tipo === "poligono" || (f.tipo === "imagen" && f.de.length >= 3)) {
        var vs = f.tipo === "poligono" ? f.vertices : f.de.map(function (id) { return id + (f.sufijo || "p"); });
        var ps = vs.map(function (id) { return pts[id]; }), per = 0;
        for (var i = 0; i < vs.length; i++) {
          per += Math.hypot(ps[i][0] - ps[(i + 1) % vs.length][0], ps[i][1] - ps[(i + 1) % vs.length][1]);
          var previo = vs[(i + vs.length - 1) % vs.length], siguiente = vs[(i + 1) % vs.length];
          valores["ang_" + previo + vs[i] + siguiente] = anguloEn(pts[previo], pts[vs[i]], pts[siguiente]);
        }
        valores["area_" + vs.join("")] = areaPoligono(ps);
        valores["per_" + vs.join("")] = per;
      } else if (f.tipo === "circulo") {
        valores["radio_" + f.centro] = f.pasa ? Math.hypot(pts[f.pasa][0] - pts[f.centro][0], pts[f.pasa][1] - pts[f.centro][1]) : num(f.radio);
      }
    });
    return pts;
  }

  function corto2(v) { return fmt(Math.round(v * 100) / 100); }

  function geometria(nodo, cfg) {
    var x0 = (cfg.x || [-1, 10])[0], x1 = (cfg.x || [-1, 10])[1], y0 = (cfg.y || [-1, 7])[0], y1 = (cfg.y || [-1, 7])[1];
    var M = 22, esc = Math.min(596 / (x1 - x0), (cfg.alto || 360) / (y1 - y0));
    var W = Math.round((x1 - x0) * esc + 2 * M), H = Math.round((y1 - y0) * esc + 2 * M);
    function X(x) { return M + (x - x0) * esc; }
    function Y(y) { return H - M - (y - y0) * esc; }
    var valores = {};
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": cfg.titulo || "Construcción geométrica", class: "w-geo" }, nodo);
    svg.style.maxWidth = W + "px";
    var clipId = "g" + Math.random().toString(36).slice(2, 8);
    el("svg:rect", { x: M, y: M, width: W - 2 * M, height: H - 2 * M }, el("svg:clipPath", { id: clipId }, el("svg:defs", null, svg)));
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var nombresParam = {};
    (cfg.parametros || []).forEach(function (p) { nombresParam[p.nombre] = true; });
    var manijas = (cfg.puntos || []).filter(function (p) {
      return p.mover !== false && p.x !== p.y && SIMPLE.test(String(p.x)) && SIMPLE.test(String(p.y)) && nombresParam[p.x] && nombresParam[p.y];
    });
    var ocultos = {};
    manijas.forEach(function (p) { ocultos[p.x] = true; ocultos[p.y] = true; });
    var poner = parametrosWidget(cfg, valores, controles, ocultos, dibujar);
    var pts = {};

    function linea(a, b, clase, extra) { return el("svg:line", Object.assign({ x1: X(a[0]), y1: Y(a[1]), x2: X(b[0]), y2: Y(b[1]), class: clase }, extra || {}), svg); }
    function texto(x, y, t, clase, ancla) { return el("svg:text", { x: x, y: y, class: clase || "w-coord", "text-anchor": ancla || "middle", "dominant-baseline": "middle" }, svg, t); }
    function centro() {
      var ids = Object.keys(pts), sx = 0, sy = 0;
      ids.forEach(function (id) { sx += pts[id][0]; sy += pts[id][1]; });
      return ids.length ? [sx / ids.length, sy / ids.length] : [0, 0];
    }
    /* Un rótulo al lado de un punto o de un segmento, corrido hacia afuera de la figura. */
    function afuera(p, c, dist) {
      var dx = X(p[0]) - X(c[0]), dy = Y(p[1]) - Y(c[1]), L = Math.hypot(dx, dy) || 1;
      return [X(p[0]) + dx / L * dist, Y(p[1]) + dy / L * dist];
    }
    function rectaLarga(P, dir, desde) {
      var L = Math.hypot(dir[0], dir[1]) || 1, k = 4 * (x1 - x0 + y1 - y0);
      var a = desde ? P : [P[0] - dir[0] / L * k, P[1] - dir[1] / L * k], b = [P[0] + dir[0] / L * k, P[1] + dir[1] / L * k];
      return [a, b];
    }
    function arco(P, V, Q, color, conTexto, radio, orientado) {
      var vx = X(V[0]), vy = Y(V[1]), r = radio || 24;
      if (orientado) {
        /* Medido en sentido antihorario de P a Q, entre 0° y 360° (circunferencia trigonométrica). */
        var m1 = Math.atan2(P[1] - V[1], P[0] - V[0]), dm = Math.atan2(Q[1] - V[1], Q[0] - V[0]) - m1;
        while (dm < 0) dm += 2 * Math.PI;
        while (dm >= 2 * Math.PI) dm -= 2 * Math.PI;
        if (dm > 0.001) {
          var o1 = [vx + Math.cos(m1) * r, vy - Math.sin(m1) * r], o2 = [vx + Math.cos(m1 + dm) * r, vy - Math.sin(m1 + dm) * r];
          var largo = dm > Math.PI ? 1 : 0;
          el("svg:path", { d: "M" + vx + " " + vy + " L" + o1[0] + " " + o1[1] + " A" + r + " " + r + " 0 " + largo + " 0 " + o2[0] + " " + o2[1] + " Z", class: "w-geo-sector " + color }, svg);
          el("svg:path", { d: "M" + o1[0] + " " + o1[1] + " A" + r + " " + r + " 0 " + largo + " 0 " + o2[0] + " " + o2[1], class: "w-geo-arco " + color }, svg);
        }
        if (conTexto) {
          var mo = m1 + dm / 2, ro = r + 17;
          texto(vx + Math.cos(mo) * ro, vy - Math.sin(mo) * ro, fmt(Math.round(dm * 1800 / Math.PI) / 10) + "°", "w-coord " + color);
        }
        return;
      }
      var s1 = Math.atan2(Y(P[1]) - vy, X(P[0]) - vx), s2 = Math.atan2(Y(Q[1]) - vy, X(Q[0]) - vx);
      var d = s2 - s1;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d <= -Math.PI) d += 2 * Math.PI;
      var ang = anguloEn(P, V, Q);
      if (Math.abs(ang - 90) < 0.05) {
        var a = [Math.cos(s1) * r * 0.6, Math.sin(s1) * r * 0.6], b = [Math.cos(s2) * r * 0.6, Math.sin(s2) * r * 0.6];
        el("svg:path", { d: "M" + (vx + a[0]) + " " + (vy + a[1]) + " L" + (vx + a[0] + b[0]) + " " + (vy + a[1] + b[1]) + " L" + (vx + b[0]) + " " + (vy + b[1]), class: "w-geo-arco " + color }, svg);
      } else if (ang > 0.05) {
        var e1 = [vx + Math.cos(s1) * r, vy + Math.sin(s1) * r], e2 = [vx + Math.cos(s1 + d) * r, vy + Math.sin(s1 + d) * r];
        el("svg:path", { d: "M" + vx + " " + vy + " L" + e1[0] + " " + e1[1] + " A" + r + " " + r + " 0 0 " + (d > 0 ? 1 : 0) + " " + e2[0] + " " + e2[1] + " Z", class: "w-geo-sector " + color }, svg);
        el("svg:path", { d: "M" + e1[0] + " " + e1[1] + " A" + r + " " + r + " 0 0 " + (d > 0 ? 1 : 0) + " " + e2[0] + " " + e2[1], class: "w-geo-arco " + color }, svg);
      }
      if (conTexto) {
        var m = s1 + d / 2, rt = r + 17;
        texto(vx + Math.cos(m) * rt, vy + Math.sin(m) * rt, fmt(Math.round(ang * 10) / 10) + "°", "w-coord " + color);
      }
    }
    function medidaSegmento(a, b, c, color) {
      var mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      var nx = -(Y(b[1]) - Y(a[1])), ny = X(b[0]) - X(a[0]), L = Math.hypot(nx, ny) || 1;
      var hacia = (X(mid[0]) - X(c[0])) * nx + (Y(mid[1]) - Y(c[1])) * ny >= 0 ? 1 : -1;
      texto(X(mid[0]) + nx / L * 14 * hacia, Y(mid[1]) + ny / L * 14 * hacia, corto2(Math.hypot(b[0] - a[0], b[1] - a[1])) + (cfg.unidad ? " " + cfg.unidad : ""), "w-coord w-geo-medida " + (color || ""));
    }
    function flecha(a, b, color) {
      linea(a, b, "w-geo-trazo " + color);
      var ang = Math.atan2(Y(b[1]) - Y(a[1]), X(b[0]) - X(a[0])), bx = X(b[0]), by = Y(b[1]);
      el("svg:path", { d: "M" + bx + " " + by + " L" + (bx - 12 * Math.cos(ang - 0.4)) + " " + (by - 12 * Math.sin(ang - 0.4)) + " L" + (bx - 12 * Math.cos(ang + 0.4)) + " " + (by - 12 * Math.sin(ang + 0.4)) + " Z", class: "w-geo-punta " + color }, svg);
    }

    function dibujarFondo() {
      var paso = (x1 - x0) <= 24 ? 1 : pasoBonito(x1 - x0);
      if (cfg.cuadricula !== false) {
        for (var gx = Math.ceil(x0 / paso) * paso; gx <= x1 + 1e-9; gx += paso) el("svg:line", { x1: X(gx), x2: X(gx), y1: M, y2: H - M, class: "w-grilla" }, svg);
        for (var gy = Math.ceil(y0 / paso) * paso; gy <= y1 + 1e-9; gy += paso) el("svg:line", { x1: M, x2: W - M, y1: Y(gy), y2: Y(gy), class: "w-grilla" }, svg);
      }
      if (cfg.ejes) {
        if (y0 <= 0 && y1 >= 0) el("svg:line", { x1: M, x2: W - M, y1: Y(0), y2: Y(0), class: "w-eje" }, svg);
        if (x0 <= 0 && x1 >= 0) el("svg:line", { x1: X(0), x2: X(0), y1: M, y2: H - M, class: "w-eje" }, svg);
        var cada = (x1 - x0) / paso > 16 ? 2 : 1;
        for (var tx = Math.ceil(x0 / paso) * paso, i = 0; tx <= x1 + 1e-9; tx += paso, i++) {
          if (Math.abs(tx) > 1e-9 && i % cada === 0) el("svg:text", { x: X(tx), y: Math.min(Math.max(Y(0) + 15, M + 10), H - 6), class: "w-num", "text-anchor": "middle" }, svg, fmt(tx).replace("-", "−"));
        }
        for (var ty = Math.ceil(y0 / paso) * paso, j = 0; ty <= y1 + 1e-9; ty += paso, j++) {
          if (Math.abs(ty) > 1e-9 && j % cada === 0) el("svg:text", { x: Math.min(Math.max(X(0) - 6, M + 16), W - M), y: Y(ty) + 4, class: "w-num", "text-anchor": "end" }, svg, fmt(ty).replace("-", "−"));
        }
      }
    }

    function dibujar() {
      while (svg.childNodes.length > 1) svg.removeChild(svg.lastChild);
      pts = geoCalcular(cfg, valores);
      dibujarFondo();
      var c = centro(), recorte = el("svg:g", { "clip-path": "url(#" + clipId + ")" }, svg);
      var visibles = {};
      (cfg.puntos || []).forEach(function (p) { if (!p.oculto) visibles[p.id] = p; });
      (cfg.figuras || []).forEach(function (f) {
        var color = f.color || "a";
        // Un punto que no existe (por ejemplo, un triángulo imposible) no se dibuja ni arrastra sus figuras.
        var usa = [].concat(f.vertices || [], f.de || [], f.a || [], f.por || [], f.lado || [], f.desde || [], f.hacia || [], f.centro || [], f.pasa || []);
        if (usa.some(function (id) { return typeof id === "string" && pts[id] && !(isFinite(pts[id][0]) && isFinite(pts[id][1])); })) return;
        if (f.tipo === "poligono" || (f.tipo === "imagen" && f.de.length >= 3 && f.poligono !== false)) {
          var vs = f.tipo === "poligono" ? f.vertices : f.de.map(function (id) { return id + (f.sufijo || "p"); });
          var d = vs.map(function (id, i) { return (i ? "L" : "M") + X(pts[id][0]) + " " + Y(pts[id][1]); }).join(" ") + " Z";
          el("svg:path", { d: d, class: "w-geo-poligono " + (f.tipo === "imagen" ? color || "b" : color) + (f.relleno === false ? " sin-relleno" : "") }, svg);
          var cp = [0, 0];
          vs.forEach(function (id) { cp[0] += pts[id][0] / vs.length; cp[1] += pts[id][1] / vs.length; });
          if (f.lados) vs.forEach(function (id, i) { medidaSegmento(pts[id], pts[vs[(i + 1) % vs.length]], cp, color); });
          if (f.angulos) vs.forEach(function (id, i) { arco(pts[vs[(i + vs.length - 1) % vs.length]], pts[id], pts[vs[(i + 1) % vs.length]], f.angulos === true ? "c" : f.angulos, true); });
        }
        if (f.tipo === "imagen") {
          f.de.forEach(function (id) {
            var idp = id + (f.sufijo || "p");
            if (f.guias) linea(pts[id], pts[idp], "w-guia");
            if (f.puntos !== false) visibles[idp] = { id: idp, color: color === "a" ? "b" : color };
          });
          if (f.rotacion && f.guias) arco(pts[f.de[0]], pts[f.rotacion.centro], pts[f.de[0] + (f.sufijo || "p")], "d", true, 34);
        } else if (f.tipo === "segmento") {
          linea(pts[f.de], pts[f.a], "w-geo-trazo " + color + (f.punteado ? " punteado" : ""));
          if (f.medida) medidaSegmento(pts[f.de], pts[f.a], c, color);
        } else if (f.tipo === "vector") {
          flecha(pts[f.de], pts[f.a], color);
        } else if (f.tipo === "recta" || f.tipo === "semirrecta") {
          var A = pts[f.por ? f.por[0] : f.desde], B = pts[f.por ? f.por[1] : f.hacia];
          var r = rectaLarga(A, [B[0] - A[0], B[1] - A[1]], f.tipo === "semirrecta");
          el("svg:line", { x1: X(r[0][0]), y1: Y(r[0][1]), x2: X(r[1][0]), y2: Y(r[1][1]), class: "w-geo-trazo fino " + color }, recorte);
        } else if (f.tipo === "paralela" || f.tipo === "perpendicular") {
          var P = pts[f.a[0]], Q = pts[f.a[1]], dir = f.tipo === "paralela" ? [Q[0] - P[0], Q[1] - P[1]] : [P[1] - Q[1], Q[0] - P[0]];
          var rp = rectaLarga(pts[f.por], dir, false);
          el("svg:line", { x1: X(rp[0][0]), y1: Y(rp[0][1]), x2: X(rp[1][0]), y2: Y(rp[1][1]), class: "w-geo-trazo fino " + color }, recorte);
        } else if (f.tipo === "mediatriz") {
          var m1 = pts[f.de[0]], m2 = pts[f.de[1]], medio = [(m1[0] + m2[0]) / 2, (m1[1] + m2[1]) / 2];
          var rm = rectaLarga(medio, [m1[1] - m2[1], m2[0] - m1[0]], false);
          el("svg:line", { x1: X(rm[0][0]), y1: Y(rm[0][1]), x2: X(rm[1][0]), y2: Y(rm[1][1]), class: "w-geo-trazo fino punteado " + color }, recorte);
          arco(m1, medio, rm[1], color, false, 12);
        } else if (f.tipo === "bisectriz") {
          var V = pts[f.vertices[1]], u1 = pts[f.vertices[0]], u2 = pts[f.vertices[2]];
          var l1 = Math.hypot(u1[0] - V[0], u1[1] - V[1]) || 1, l2 = Math.hypot(u2[0] - V[0], u2[1] - V[1]) || 1;
          var rb = rectaLarga(V, [(u1[0] - V[0]) / l1 + (u2[0] - V[0]) / l2, (u1[1] - V[1]) / l1 + (u2[1] - V[1]) / l2], true);
          el("svg:line", { x1: X(rb[0][0]), y1: Y(rb[0][1]), x2: X(rb[1][0]), y2: Y(rb[1][1]), class: "w-geo-trazo fino punteado " + color }, recorte);
        } else if (f.tipo === "circulo") {
          el("svg:circle", { cx: X(pts[f.centro][0]), cy: Y(pts[f.centro][1]), r: valores["radio_" + f.centro] * esc, class: "w-geo-circulo " + color + (f.relleno ? " relleno" : "") }, recorte);
        } else if (f.tipo === "angulo") {
          arco(pts[f.vertices[0]], pts[f.vertices[1]], pts[f.vertices[2]], f.color || "c", f.medida !== false, f.radio, f.orientado);
        } else if (f.tipo === "cuadrado") {
          var s1 = pts[f.lado[0]], s2 = pts[f.lado[1]], n = [-(s2[1] - s1[1]), s2[0] - s1[0]];
          if (f.afuera) {
            var o = pts[f.afuera];
            if ((o[0] - s1[0]) * n[0] + (o[1] - s1[1]) * n[1] > 0) n = [-n[0], -n[1]];
          }
          var s3 = [s2[0] + n[0], s2[1] + n[1]], s4 = [s1[0] + n[0], s1[1] + n[1]];
          el("svg:path", { d: "M" + X(s1[0]) + " " + Y(s1[1]) + " L" + X(s2[0]) + " " + Y(s2[1]) + " L" + X(s3[0]) + " " + Y(s3[1]) + " L" + X(s4[0]) + " " + Y(s4[1]) + " Z", class: "w-geo-poligono cuadrado " + color }, svg);
          if (f.area !== false) texto(X((s1[0] + s3[0]) / 2), Y((s1[1] + s3[1]) / 2), corto2(n[0] * n[0] + n[1] * n[1]) + (cfg.unidad ? " " + cfg.unidad + "²" : ""), "w-coord " + color);
        } else if (f.tipo === "punto_medio") {
          visibles[f.id] = { id: f.id, color: color };
        }
      });
      Object.keys(visibles).forEach(function (id) {
        var p = visibles[id], xy = pts[id], arrastra = manijas.indexOf(p) >= 0;
        if (!xy || !isFinite(xy[0]) || !isFinite(xy[1])) return;
        el("svg:circle", { cx: X(xy[0]), cy: Y(xy[1]), r: arrastra ? 9 : 5.5, class: "w-geo-punto " + (p.color || "") + (arrastra ? " manija" : "") }, svg);
        var etiqueta = p.etiqueta !== undefined ? plantilla(p.etiqueta, valores) : primas(id);
        if (etiqueta) {
          var lugar = afuera(xy, c, 18);
          texto(lugar[0], lugar[1], etiqueta, "w-coord w-geo-nombre");
        }
      });
      textosVivos(cfg, valores, formula, explicacion);
    }

    if (manijas.length) {
      svg.classList.add("w-arrastrable");
      var tomada = null;
      var aDatos = function (ev) {
        var r = svg.getBoundingClientRect();
        var sx = (ev.clientX - r.left) / r.width * W, sy = (ev.clientY - r.top) / r.height * H;
        return [x0 + (sx - M) / esc, y0 + (H - M - sy) / esc, sx, sy];
      };
      svg.addEventListener("pointerdown", function (ev) {
        var q = aDatos(ev), mejor = null, dist = 40;
        manijas.forEach(function (m) {
          var xy = pts[m.id], dd = Math.hypot(X(xy[0]) - q[2], Y(xy[1]) - q[3]);
          if (dd < dist) { dist = dd; mejor = m; }
        });
        if (!mejor) return;
        tomada = mejor;
        svg.setPointerCapture(ev.pointerId);
        ev.preventDefault();
      });
      svg.addEventListener("pointermove", function (ev) {
        if (!tomada) return;
        var q = aDatos(ev), a = poner(tomada.x, q[0]), b = poner(tomada.y, q[1]);
        if (a || b) dibujar();
      });
      ["pointerup", "pointercancel"].forEach(function (t) { svg.addEventListener(t, function () { tomada = null; }); });
      el("p", { class: "w-nota" }, nodo, "Arrastrá los puntos grandes.");
    }
    dibujar();
  }

  /* ------------------------------------------------------ recta numérica */

  function rectaCalcular(cfg, valores) {
    var num = evaluador(valores);
    if (cfg.zoom) {
      var obj = num(cfg.zoom.objetivo), k = Math.max(0, Math.round(num(cfg.zoom.nivel))), paso = Math.pow(10, -k);
      valores.objetivo = obj;
      valores.izq = +(Math.floor(obj / paso + 1e-9) * paso).toFixed(k);
      valores.der = +(valores.izq + paso).toFixed(k);
    }
    if (cfg.distancia) valores.dist = Math.abs(num(cfg.distancia.hasta) - num(cfg.distancia.desde));
    return num;
  }

  function sinMenos(t) { return String(t).replace(/-/g, "−"); }

  function rectaNumerica(nodo, cfg) {
    var valores = {}, W = 640, M = 30;
    var alto = 150 + (cfg.distancia ? 34 : 0) + ((cfg.saltos || []).length ? 30 : 0), yL = alto - 52 - (cfg.distancia ? 34 : 0);
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + alto, role: "img", "aria-label": cfg.titulo || "Recta numérica", class: "w-recta" }, nodo);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var nombresParam = {};
    (cfg.parametros || []).forEach(function (p) { nombresParam[p.nombre] = true; });
    var manijas = (cfg.puntos || []).filter(function (p) { return p.mover !== false && SIMPLE.test(String(p.x)) && nombresParam[p.x]; });
    var ocultos = {};
    manijas.forEach(function (p) { ocultos[p.x] = true; });
    var poner = parametrosWidget(cfg, valores, controles, ocultos, dibujar);
    var a = 0, b = 1;
    function X(x) { return M + (x - a) / (b - a) * (W - 2 * M); }
    function cl(x) { return Math.min(W - M + 12, Math.max(M - 12, X(x))); }

    function dibujar() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var num = rectaCalcular(cfg, valores), dec = 0, paso, i, t;
      if (cfg.zoom) {
        a = valores.izq; b = valores.der; dec = Math.max(0, Math.round(num(cfg.zoom.nivel))) + 1; paso = (b - a) / 10;
      } else {
        a = num(cfg.min === undefined ? -10 : cfg.min); b = num(cfg.max === undefined ? 10 : cfg.max);
        paso = cfg.marcas ? num(cfg.marcas) : (b - a) <= 24 ? 1 : pasoBonito(b - a);
        dec = Math.max(0, -Math.floor(Math.log10(paso) + 1e-9));
      }
      (cfg.segmentos || []).forEach(function (s) {
        var d = num(s.desde), h = num(s.hasta), color = s.color || "b";
        el("svg:line", { x1: cl(d), x2: cl(h), y1: yL, y2: yL, class: "w-recta-tramo " + color }, svg);
        [[d, s.abierto && s.abierto[0]], [h, s.abierto && s.abierto[1]]].forEach(function (e) {
          if (e[0] >= a && e[0] <= b) el("svg:circle", { cx: X(e[0]), cy: yL, r: 7, class: "w-extremo " + (e[1] ? "" : "cerrado ") + color }, svg);
        });
      });
      el("svg:line", { x1: M - 14, x2: W - M + 14, y1: yL, y2: yL, class: "w-eje" }, svg);
      el("svg:path", { d: "M" + (W - M + 20) + " " + yL + " l-9 -5 v10 z", class: "w-recta-punta" }, svg);
      var division = cfg.division ? Math.round(num(cfg.division)) : 0;
      if (division > 1 && (b - a) * division <= 240) {
        for (t = Math.ceil(a * division - 1e-9); t <= b * division + 1e-9; t++) el("svg:line", { x1: X(t / division), x2: X(t / division), y1: yL - 5, y2: yL + 5, class: "w-recta-menor" }, svg);
      }
      var n = Math.round((b - a) / paso), cada = n > 24 ? 2 : 1;
      for (i = 0; i <= n; i++) {
        t = a + i * paso;
        var entero = Math.abs(t - Math.round(t)) < 1e-9;
        el("svg:line", { x1: X(t), x2: X(t), y1: yL - (entero || cfg.zoom ? 9 : 6), y2: yL + (entero || cfg.zoom ? 9 : 6), class: "w-eje" }, svg);
        if (i % cada === 0) el("svg:text", { x: X(t), y: yL + 26, class: "w-num" + (entero ? " entero" : ""), "text-anchor": "middle" }, svg, sinMenos(fmt(t, cfg.zoom ? dec : undefined)));
      }
      if (cfg.zoom) {
        el("svg:line", { x1: X(valores.objetivo), x2: X(valores.objetivo), y1: yL - 26, y2: yL + 12, class: "w-recta-objetivo" }, svg);
        el("svg:text", { x: X(valores.objetivo), y: yL - 34, class: "w-coord", "text-anchor": "middle" }, svg, cfg.zoom.etiqueta ? plantilla(cfg.zoom.etiqueta, valores) : "");
      }
      (cfg.saltos || []).forEach(function (s, k) {
        var d = num(s.desde), h = num(s.hasta), color = s.color || ["a", "b", "c", "d"][k % 4];
        var xa = X(d), xb = X(h), alt = Math.min(64, 16 + Math.abs(xb - xa) * 0.25) + (k % 2) * 6;
        el("svg:path", { d: "M" + xa + " " + (yL - 4) + " Q" + (xa + xb) / 2 + " " + (yL - 4 - 2 * alt) + " " + xb + " " + (yL - 4), class: "w-recta-salto " + color }, svg);
        var dir = xb >= xa ? 1 : -1;
        el("svg:path", { d: "M" + xb + " " + (yL - 4) + " l" + (-dir * 4) + " -11 l" + (-dir * 8) + " 6 z", class: "w-geo-punta " + color }, svg);
        if (s.etiqueta) el("svg:text", { x: (xa + xb) / 2, y: yL - 10 - alt, class: "w-coord " + color, "text-anchor": "middle" }, svg, sinMenos(plantilla(s.etiqueta, valores)));
      });
      if (cfg.distancia) {
        var da = num(cfg.distancia.desde), dh = num(cfg.distancia.hasta), yb = yL + 44;
        el("svg:path", { d: "M" + X(da) + " " + (yb - 8) + " V" + yb + " H" + X(dh) + " V" + (yb - 8), class: "w-recta-llave" }, svg);
        el("svg:text", { x: (X(da) + X(dh)) / 2, y: yb + 20, class: "w-coord", "text-anchor": "middle" }, svg, cfg.distancia.etiqueta ? sinMenos(plantilla(cfg.distancia.etiqueta, valores)) : "distancia " + fmt(valores.dist));
      }
      (cfg.puntos || []).forEach(function (p, k) {
        var x = num(p.x);
        if (!(x >= a - 1e-9 && x <= b + 1e-9)) return;
        var arrastra = manijas.indexOf(p) >= 0, color = p.color || ["b", "a", "c", "d"][k % 4];
        el("svg:circle", { cx: X(x), cy: yL, r: arrastra ? 9 : 6.5, class: "w-geo-punto " + color + (arrastra ? " manija" : "") }, svg);
        var et = p.etiqueta !== undefined ? plantilla(p.etiqueta, valores) : fmt(x);
        if (et) el("svg:text", { x: X(x), y: p.abajo ? yL + 46 : yL - 18 - (k % 2) * 16, class: "w-coord " + color, "text-anchor": "middle" }, svg, sinMenos(et));
      });
      textosVivos(cfg, valores, formula, explicacion);
    }

    if (cfg.zoom) {
      var botones = el("div", { class: "w-botones" }, nodo);
      var nivel = String(cfg.zoom.nivel);
      if (nombresParam[nivel]) {
        boton(botones, "🔍 Acercar", function () { if (poner(nivel, valores[nivel] + 1)) dibujar(); });
        boton(botones, "Alejar", function () { if (poner(nivel, valores[nivel] - 1)) dibujar(); });
      }
    }
    if (manijas.length) {
      svg.classList.add("w-arrastrable");
      var tomada = null;
      var aX = function (ev) { var r = svg.getBoundingClientRect(); return a + ((ev.clientX - r.left) / r.width * W - M) / (W - 2 * M) * (b - a); };
      svg.addEventListener("pointerdown", function (ev) {
        var x = aX(ev), mejor = null, dist = Infinity;
        manijas.forEach(function (m) { var dd = Math.abs(valores[m.x] - x); if (dd < dist) { dist = dd; mejor = m; } });
        tomada = mejor;
        svg.setPointerCapture(ev.pointerId);
        if (poner(tomada.x, x)) dibujar();
      });
      svg.addEventListener("pointermove", function (ev) { if (tomada && poner(tomada.x, aX(ev))) dibujar(); });
      ["pointerup", "pointercancel"].forEach(function (t) { svg.addEventListener(t, function () { tomada = null; }); });
      el("p", { class: "w-nota" }, nodo, "Arrastrá los puntos grandes sobre la recta.");
    }
    dibujar();
  }

  /* ------------------------------------------------------------ estadística */

  /* Medidas de un conjunto de datos. Los cuartiles son la mediana de cada mitad (si hay una
     cantidad impar de datos, la mediana no entra en ninguna mitad). La varianza divide por n. */
  function estadResumen(datos) {
    var v = datos.slice().sort(function (p, q) { return p - q; }), n = v.length;
    if (!n) return { n: 0 };
    function med(arr) { var m = arr.length; return m % 2 ? arr[(m - 1) / 2] : (arr[m / 2 - 1] + arr[m / 2]) / 2; }
    var suma = 0, i;
    for (i = 0; i < n; i++) suma += v[i];
    var media = suma / n, mitad = Math.floor(n / 2);
    var inf = v.slice(0, mitad), sup = v.slice(n % 2 ? mitad + 1 : mitad), cuad = 0;
    for (i = 0; i < n; i++) cuad += (v[i] - media) * (v[i] - media);
    var conteo = {}, maxf = 0;
    v.forEach(function (x) { conteo[x] = (conteo[x] || 0) + 1; maxf = Math.max(maxf, conteo[x]); });
    var modas = Object.keys(conteo).filter(function (k) { return conteo[k] === maxf; }).map(Number);
    var q1 = inf.length ? med(inf) : v[0], q3 = sup.length ? med(sup) : v[n - 1];
    return {
      n: n, suma: suma, media: media, mediana: med(v), q1: q1, q3: q3, riq: q3 - q1, minimo: v[0], maximo: v[n - 1],
      rango: v[n - 1] - v[0], varianza: cuad / n, desvio: Math.sqrt(cuad / n),
      moda: maxf > 1 && modas.length === 1 ? modas[0] : NaN, cant_modas: maxf > 1 ? modas.length : 0, modas: maxf > 1 ? modas : []
    };
  }

  function regresion(puntos) {
    var n = puntos.length, mx = 0, my = 0, sxx = 0, syy = 0, sxy = 0;
    puntos.forEach(function (p) { mx += p[0] / n; my += p[1] / n; });
    puntos.forEach(function (p) { sxx += (p[0] - mx) * (p[0] - mx); syy += (p[1] - my) * (p[1] - my); sxy += (p[0] - mx) * (p[1] - my); });
    var m = sxx ? sxy / sxx : NaN;
    return { n: n, media_x: mx, media_y: my, m: m, b: my - m * mx, r: sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN, cov: sxy / n };
  }

  var EXPERIMENTOS = {
    moneda: function () { return [["cara", 1 / 2], ["ceca", 1 / 2]]; },
    dado: function () { return [1, 2, 3, 4, 5, 6].map(function (k) { return [k, 1 / 6]; }); },
    dos_dados: function () { var r = []; for (var s = 2; s <= 12; s++) r.push([s, (6 - Math.abs(s - 7)) / 36]); return r; },
    bolsa: function (cfg) {
      var total = 0;
      cfg.bolsa.forEach(function (b) { total += b.cantidad; });
      return cfg.bolsa.map(function (b) { return [b.nombre, b.cantidad / total]; });
    }
  };

  function estadistica(nodo, cfg) {
    var modo = cfg.modo || "puntos";
    var valores = {};
    var formula, explicacion, controles, botones;
    function piezas() {
      formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
      explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
      controles = el("div", { class: "w-controles" }, nodo);
      botones = el("div", { class: "w-botones" }, nodo);
    }
    if (modo === "azar") return azarWidget(nodo, cfg, valores);
    if (modo === "dispersion") return dispersionWidget(nodo, cfg, valores);
    if (modo === "barras") return barrasWidget(nodo, cfg, valores);

    /* puntos, caja e histograma: una lista de números */
    var W = 640, M = 34, H = modo === "histograma" ? 300 : 250;
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": cfg.titulo || "Datos", class: "w-estad" }, nodo);
    piezas();
    var originales = cfg.datos.slice(), datos = cfg.datos.slice();
    var paso = cfg.paso || 1;
    var rx = cfg.x || [Math.floor(Math.min.apply(null, datos)) - 1, Math.ceil(Math.max.apply(null, datos)) + 1];
    var poner = parametrosWidget(cfg, valores, controles, {}, dibujar);
    void poner;
    var num = evaluador(valores);
    function X(x) { return M + (x - rx[0]) / (rx[1] - rx[0]) * (W - 2 * M); }
    var marcar = cfg.marcar || (modo === "caja" ? ["mediana", "cuartiles"] : ["media", "mediana"]);
    var yEje = H - 40;

    function marcadores(r, yTop) {
      if (marcar.indexOf("desvio") >= 0) {
        el("svg:rect", { x: X(r.media - r.desvio), y: yTop, width: Math.max(0, X(r.media + r.desvio) - X(r.media - r.desvio)), height: yEje - yTop, class: "w-estad-banda" }, svg);
        el("svg:text", { x: X(r.media + r.desvio), y: yTop - 6, class: "w-num", "text-anchor": "middle" }, svg, "media + desvío");
        el("svg:text", { x: X(r.media - r.desvio), y: yTop - 6, class: "w-num", "text-anchor": "middle" }, svg, "media − desvío");
      }
      if (marcar.indexOf("mediana") >= 0) {
        el("svg:line", { x1: X(r.mediana), x2: X(r.mediana), y1: yTop, y2: yEje, class: "w-estad-mediana" }, svg);
        el("svg:text", { x: X(r.mediana), y: yTop - (marcar.indexOf("desvio") >= 0 ? 22 : 6), class: "w-coord c", "text-anchor": "middle" }, svg, "mediana " + fmt(r.mediana, 2).replace(/,?0+$/, ""));
      }
      if (marcar.indexOf("media") >= 0) {
        el("svg:path", { d: "M" + X(r.media) + " " + (yEje + 2) + " l-10 16 h20 z", class: "w-estad-media" }, svg);
        el("svg:text", { x: X(r.media), y: yEje + 32, class: "w-coord b", "text-anchor": "middle" }, svg, "media " + corto2(r.media));
      }
    }

    function dibujar() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var r = estadResumen(datos);
      Object.keys(r).forEach(function (k) { if (typeof r[k] === "number") valores[k] = r[k]; });
      var pasoEje = (rx[1] - rx[0]) <= 24 ? 1 : pasoBonito(rx[1] - rx[0]), t;
      el("svg:line", { x1: M - 10, x2: W - M + 10, y1: yEje, y2: yEje, class: "w-eje" }, svg);
      for (t = Math.ceil(rx[0] / pasoEje) * pasoEje; t <= rx[1] + 1e-9; t += pasoEje) {
        el("svg:line", { x1: X(t), x2: X(t), y1: yEje, y2: yEje + 6, class: "w-eje" }, svg);
        if (marcar.indexOf("media") < 0 || modo === "histograma") el("svg:text", { x: X(t), y: yEje + 22, class: "w-num", "text-anchor": "middle" }, svg, sinMenos(fmt(t)));
        else el("svg:text", { x: X(t), y: yEje + 50, class: "w-num", "text-anchor": "middle" }, svg, sinMenos(fmt(t)));
      }
      if (cfg.unidad) el("svg:text", { x: W - M + 12, y: yEje - 8, class: "w-num", "text-anchor": "end" }, svg, cfg.unidad);
      if (modo === "histograma") {
        var ancho = num(cfg.ancho || 1), desde = cfg.desde !== undefined ? num(cfg.desde) : Math.floor(r.minimo / ancho) * ancho;
        var clases = Math.max(1, Math.ceil((r.maximo - desde) / ancho + 1e-9));
        if (Math.abs((r.maximo - desde) / ancho - Math.round((r.maximo - desde) / ancho)) < 1e-9) clases = Math.round((r.maximo - desde) / ancho) + 1;
        var cuenta = [];
        for (var c = 0; c < clases; c++) cuenta.push(0);
        datos.forEach(function (x) { cuenta[Math.min(clases - 1, Math.floor((x - desde) / ancho + 1e-9))]++; });
        var maxc = Math.max.apply(null, cuenta), alto = yEje - 40;
        cuenta.forEach(function (k, j) {
          var xa = X(desde + j * ancho), xb = X(desde + (j + 1) * ancho), h = k / maxc * alto;
          el("svg:rect", { x: xa, y: yEje - h, width: Math.max(0, xb - xa), height: h, class: "w-estad-barra" }, svg);
          if (k) el("svg:text", { x: (xa + xb) / 2, y: yEje - h - 6, class: "w-coord", "text-anchor": "middle" }, svg, String(k));
        });
        valores.clases = clases;
        valores.ancho = ancho;
      } else {
        var pilas = {}, maxPila = 1;
        var pos = datos.map(function (x) {
          var clave = Math.round(x / paso) * paso, k = pilas[clave] = (pilas[clave] || 0) + 1;
          maxPila = Math.max(maxPila, k);
          return k;
        });
        var yTop = modo === "caja" ? 96 : 40, sep = Math.min(20, (yEje - yTop - 14) / maxPila);
        if (modo === "caja") {
          var yc = 58;
          el("svg:line", { x1: X(r.minimo), x2: X(r.q1), y1: yc, y2: yc, class: "w-estad-bigote" }, svg);
          el("svg:line", { x1: X(r.q3), x2: X(r.maximo), y1: yc, y2: yc, class: "w-estad-bigote" }, svg);
          [r.minimo, r.maximo].forEach(function (x) { el("svg:line", { x1: X(x), x2: X(x), y1: yc - 10, y2: yc + 10, class: "w-estad-bigote" }, svg); });
          el("svg:rect", { x: X(r.q1), y: yc - 18, width: Math.max(1, X(r.q3) - X(r.q1)), height: 36, class: "w-estad-caja" }, svg);
          el("svg:line", { x1: X(r.mediana), x2: X(r.mediana), y1: yc - 18, y2: yc + 18, class: "w-estad-mediana fuerte" }, svg);
          [["Q1", r.q1], ["Q3", r.q3]].forEach(function (q) { el("svg:text", { x: X(q[1]), y: yc - 26, class: "w-coord a", "text-anchor": "middle" }, svg, q[0] + " = " + corto2(q[1])); });
        }
        marcadores(r, yTop - (modo === "caja" ? 0 : 0));
        datos.forEach(function (x, i) {
          var esModa = r.modas.indexOf(x) >= 0 && marcar.indexOf("moda") >= 0;
          el("svg:circle", { cx: X(x), cy: yEje - 11 - (pos[i] - 1) * sep, r: Math.min(8, sep / 2 + 1), class: "w-estad-dato" + (esModa ? " moda" : ""), "data-i": i }, svg);
        });
      }
      textosVivos(cfg, valores, formula, explicacion);
    }

    if (cfg.editable !== false && modo !== "histograma") {
      svg.classList.add("w-arrastrable");
      var tomado = -1;
      var aX = function (ev) { var rr = svg.getBoundingClientRect(); return rx[0] + ((ev.clientX - rr.left) / rr.width * W - M) / (W - 2 * M) * (rx[1] - rx[0]); };
      svg.addEventListener("pointerdown", function (ev) {
        var t = ev.target.getAttribute && ev.target.getAttribute("data-i");
        if (t === null || t === undefined) return;
        tomado = +t;
        svg.setPointerCapture(ev.pointerId);
      });
      svg.addEventListener("pointermove", function (ev) {
        if (tomado < 0) return;
        var x = Math.min(rx[1], Math.max(rx[0], Math.round(aX(ev) / paso) * paso));
        x = +x.toFixed(6);
        if (x !== datos[tomado]) { datos[tomado] = x; dibujar(); }
      });
      ["pointerup", "pointercancel"].forEach(function (t) { svg.addEventListener(t, function () { tomado = -1; }); });
      boton(botones, "+ Agregar un dato", function () {
        var r = estadResumen(datos);
        datos.push(+(Math.round((r.n ? r.media : rx[0]) / paso) * paso).toFixed(6)); dibujar();
      });
      boton(botones, "− Quitar el último", function () { if (datos.length > 1) { datos.pop(); dibujar(); } });
      boton(botones, "↺ Datos originales", function () { datos = originales.slice(); dibujar(); });
      el("p", { class: "w-nota" }, nodo, "Arrastrá cualquier dato para cambiar su valor.");
    }
    if (!botones.children.length) botones.remove();
    dibujar();
  }

  function barrasWidget(nodo, cfg, valores) {
    var W = 640, H = 290, M = 30;
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": cfg.titulo || "Gráfico de barras", class: "w-estad" }, nodo);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var botones = el("div", { class: "w-botones" }, nodo);
    var circular = !!cfg.circular;
    parametrosWidget(cfg, valores, controles, {}, dibujar);
    var num = evaluador(valores);
    var colores = ["a", "b", "c", "d", "e", "f"];
    function dibujar() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var f = cfg.frecuencias.map(function (x) { return Math.max(0, num(x)); }), total = 0;
      f.forEach(function (x) { total += x; });
      valores.total = total;
      f.forEach(function (x, i) { valores["f" + i] = x; valores["porc" + i] = total ? x / total * 100 : 0; });
      if (circular) {
        var cx = 200, cy = H / 2, r = 115, ang = -Math.PI / 2;
        f.forEach(function (x, i) {
          var a = total ? x / total * 2 * Math.PI : 0, color = colores[i % 6];
          if (a >= 2 * Math.PI - 1e-9) el("svg:circle", { cx: cx, cy: cy, r: r, class: "w-estad-sector " + color }, svg);
          else if (a > 0) {
            var p1 = [cx + r * Math.cos(ang), cy + r * Math.sin(ang)], p2 = [cx + r * Math.cos(ang + a), cy + r * Math.sin(ang + a)];
            el("svg:path", { d: "M" + cx + " " + cy + " L" + p1[0] + " " + p1[1] + " A" + r + " " + r + " 0 " + (a > Math.PI ? 1 : 0) + " 1 " + p2[0] + " " + p2[1] + " Z", class: "w-estad-sector " + color }, svg);
            if (a > 0.3) {
              var m = ang + a / 2;
              el("svg:text", { x: cx + r * 0.62 * Math.cos(m), y: cy + r * 0.62 * Math.sin(m) + 4, class: "w-coord", "text-anchor": "middle" }, svg, fmt(Math.round(x / total * 1000) / 10) + " %");
            }
          }
          ang += a;
          var ly = 40 + i * 30;
          el("svg:rect", { x: 360, y: ly - 11, width: 16, height: 16, rx: 3, class: "w-estad-sector " + color }, svg);
          el("svg:text", { x: 384, y: ly + 2, class: "w-coord" }, svg, cfg.categorias[i] + ": " + fmt(x) + " (" + fmt(Math.round((total ? x / total : 0) * 1000) / 10) + " %)");
        });
      } else {
        var maxf = Math.max.apply(null, f.concat([1])), k = f.length, anchoB = (W - 2 * M) / k, base = H - 46, alto = base - 34;
        el("svg:line", { x1: M, x2: W - M, y1: base, y2: base, class: "w-eje" }, svg);
        f.forEach(function (x, i) {
          var h = x / maxf * alto, xa = M + i * anchoB + anchoB * 0.15, color = colores[i % 6];
          el("svg:rect", { x: xa, y: base - h, width: anchoB * 0.7, height: h, rx: 3, class: "w-estad-sector " + color }, svg);
          el("svg:text", { x: xa + anchoB * 0.35, y: base - h - 8, class: "w-coord", "text-anchor": "middle" }, svg, fmt(x) + (cfg.porcentajes ? " · " + fmt(Math.round((total ? x / total : 0) * 1000) / 10) + " %" : ""));
          el("svg:text", { x: xa + anchoB * 0.35, y: base + 20, class: "w-num grande", "text-anchor": "middle" }, svg, cfg.categorias[i]);
        });
      }
      textosVivos(cfg, valores, formula, explicacion);
    }
    var b = boton(botones, circular ? "Ver como barras" : "Ver como gráfico circular", function () {
      circular = !circular; b.textContent = circular ? "Ver como barras" : "Ver como gráfico circular"; dibujar();
    });
    dibujar();
  }

  function dispersionWidget(nodo, cfg, valores) {
    var W = 640, H = 400, M = 44;
    var rx = cfg.x, ry = cfg.y, puntos = cfg.puntos.map(function (p) { return p.slice(); }), originales = cfg.puntos.map(function (p) { return p.slice(); });
    var mostrar = cfg.recta !== false, paso = cfg.paso || 0.5;
    function X(x) { return M + (x - rx[0]) / (rx[1] - rx[0]) * (W - 2 * M); }
    function Y(y) { return H - M - (y - ry[0]) / (ry[1] - ry[0]) * (H - 2 * M); }
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": cfg.titulo || "Nube de puntos", class: "w-estad" }, nodo);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion", "aria-live": "polite" }, nodo);
    var controles = el("div", { class: "w-controles" }, nodo);
    var botones = el("div", { class: "w-botones" }, nodo);
    parametrosWidget(cfg, valores, controles, {}, dibujar);
    var num = evaluador(valores);
    function dibujar() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var px = pasoBonito(rx[1] - rx[0]), py = pasoBonito(ry[1] - ry[0]), t;
      for (t = Math.ceil(rx[0] / px) * px; t <= rx[1] + 1e-9; t += px) {
        el("svg:line", { x1: X(t), x2: X(t), y1: M, y2: H - M, class: "w-grilla" }, svg);
        el("svg:text", { x: X(t), y: H - M + 18, class: "w-num", "text-anchor": "middle" }, svg, sinMenos(fmt(t)));
      }
      for (t = Math.ceil(ry[0] / py) * py; t <= ry[1] + 1e-9; t += py) {
        el("svg:line", { x1: M, x2: W - M, y1: Y(t), y2: Y(t), class: "w-grilla" }, svg);
        el("svg:text", { x: M - 6, y: Y(t) + 4, class: "w-num", "text-anchor": "end" }, svg, sinMenos(fmt(t)));
      }
      el("svg:line", { x1: M, x2: W - M, y1: H - M, y2: H - M, class: "w-eje" }, svg);
      el("svg:line", { x1: M, x2: M, y1: M, y2: H - M, class: "w-eje" }, svg);
      var ejes = cfg.ejes || ["x", "y"];
      el("svg:text", { x: W - M, y: H - 8, class: "w-coord", "text-anchor": "end" }, svg, ejes[0]);
      el("svg:text", { x: M + 6, y: M - 14, class: "w-coord" }, svg, ejes[1]);
      var r = regresion(puntos);
      Object.keys(r).forEach(function (k) { valores[k] = r[k]; });
      if (cfg.prediccion !== undefined) valores.pred = r.m * num(cfg.prediccion) + r.b;
      if (mostrar && isFinite(r.m)) {
        if (cfg.residuos) puntos.forEach(function (p) { el("svg:line", { x1: X(p[0]), x2: X(p[0]), y1: Y(p[1]), y2: Y(r.m * p[0] + r.b), class: "w-guia" }, svg); });
        el("svg:line", { x1: X(rx[0]), y1: Y(r.m * rx[0] + r.b), x2: X(rx[1]), y2: Y(r.m * rx[1] + r.b), class: "w-curva b" }, svg);
        el("svg:circle", { cx: X(r.media_x), cy: Y(r.media_y), r: 7, class: "w-marca" }, svg);
        if (cfg.prediccion !== undefined) {
          var xp = num(cfg.prediccion);
          el("svg:line", { x1: X(xp), x2: X(xp), y1: H - M, y2: Y(valores.pred), class: "w-guia" }, svg);
          el("svg:line", { x1: M, x2: X(xp), y1: Y(valores.pred), y2: Y(valores.pred), class: "w-guia" }, svg);
          el("svg:circle", { cx: X(xp), cy: Y(valores.pred), r: 6, class: "w-geo-punto b" }, svg);
        }
      }
      puntos.forEach(function (p, i) { el("svg:circle", { cx: X(p[0]), cy: Y(p[1]), r: 7, class: "w-estad-dato", "data-i": i }, svg); });
      textosVivos(cfg, valores, formula, explicacion);
    }
    var b = boton(botones, mostrar ? "Ocultar la recta" : "Mostrar la recta de regresión", function () {
      mostrar = !mostrar; b.textContent = mostrar ? "Ocultar la recta" : "Mostrar la recta de regresión"; dibujar();
    });
    if (cfg.editable !== false) {
      svg.classList.add("w-arrastrable");
      var tomado = -1;
      svg.addEventListener("pointerdown", function (ev) {
        var t = ev.target.getAttribute && ev.target.getAttribute("data-i");
        if (t === null || t === undefined) return;
        tomado = +t; svg.setPointerCapture(ev.pointerId);
      });
      svg.addEventListener("pointermove", function (ev) {
        if (tomado < 0) return;
        var rr = svg.getBoundingClientRect(), sx = (ev.clientX - rr.left) / rr.width * W, sy = (ev.clientY - rr.top) / rr.height * H;
        var x = rx[0] + (sx - M) / (W - 2 * M) * (rx[1] - rx[0]), y = ry[0] + (H - M - sy) / (H - 2 * M) * (ry[1] - ry[0]);
        x = Math.min(rx[1], Math.max(rx[0], Math.round(x / paso) * paso)); y = Math.min(ry[1], Math.max(ry[0], Math.round(y / paso) * paso));
        if (x !== puntos[tomado][0] || y !== puntos[tomado][1]) { puntos[tomado] = [+x.toFixed(6), +y.toFixed(6)]; dibujar(); }
      });
      ["pointerup", "pointercancel"].forEach(function (t) { svg.addEventListener(t, function () { tomado = -1; }); });
      boton(botones, "↺ Datos originales", function () { puntos = originales.map(function (p) { return p.slice(); }); dibujar(); });
      el("p", { class: "w-nota" }, nodo, "Arrastrá cualquier punto y mirá cómo cambian la recta y la correlación.");
    }
    dibujar();
  }

  function azarWidget(nodo, cfg, valores) {
    var W = 640, M = 36, H1 = 220, H2 = 180;
    var resultados = EXPERIMENTOS[cfg.experimento](cfg), nombres = resultados.map(function (r) { return String(r[0]); });
    var suceso = (cfg.suceso || [resultados[0][0]]).map(String);
    var p = 0;
    resultados.forEach(function (r) { if (suceso.indexOf(String(r[0])) >= 0) p += r[1]; });
    var svg = el("svg:svg", { viewBox: "0 0 " + W + " " + H1, role: "img", "aria-label": "Frecuencias de cada resultado", class: "w-estad" }, nodo);
    var svg2 = el("svg:svg", { viewBox: "0 0 " + W + " " + H2, role: "img", "aria-label": "Frecuencia relativa a medida que se repite el experimento", class: "w-estad" }, nodo);
    var ultimo = el("p", { class: "w-explicacion w-azar-ultimo", "aria-live": "polite" }, nodo);
    var formula = el("div", { class: "w-formula", "aria-live": "polite" }, nodo);
    var explicacion = el("p", { class: "w-explicacion" }, nodo);
    var botones = el("div", { class: "w-botones" }, nodo);
    var conteo, historia, n, exitos;
    function reiniciar() { conteo = nombres.map(function () { return 0; }); historia = []; n = 0; exitos = 0; ultimo.textContent = "Todavía no tiraste."; }
    function tirar(veces) {
      var sal;
      for (var k = 0; k < veces; k++) {
        var u = Math.random(), acum = 0, i = 0;
        for (; i < resultados.length - 1; i++) { acum += resultados[i][1]; if (u < acum) break; }
        conteo[i]++; n++;
        if (suceso.indexOf(nombres[i]) >= 0) exitos++;
        if (historia.length < 4000) historia.push(exitos / n);
        sal = nombres[i];
      }
      ultimo.textContent = veces === 1 ? "Salió: " + sal : "Tiraste " + veces + " veces más. La última salió: " + sal;
      dibujar();
    }
    function dibujar() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      while (svg2.firstChild) svg2.removeChild(svg2.firstChild);
      valores.n = n; valores.exitos = exitos; valores.fr = n ? exitos / n : NaN; valores.p = p;
      var k = nombres.length, ancho = (W - 2 * M) / k, base = H1 - 34, alto = base - 30;
      var tope = Math.max(0.5, Math.max.apply(null, resultados.map(function (r) { return r[1]; })) * 1.6);
      el("svg:line", { x1: M, x2: W - M, y1: base, y2: base, class: "w-eje" }, svg);
      el("svg:text", { x: M, y: 16, class: "w-num" }, svg, "frecuencia relativa de cada resultado (la raya es la probabilidad)");
      nombres.forEach(function (nom, i) {
        var fr = n ? conteo[i] / n : 0, h = Math.min(fr, tope) / tope * alto, xa = M + i * ancho + ancho * 0.18;
        var enSuceso = suceso.indexOf(nom) >= 0;
        el("svg:rect", { x: xa, y: base - h, width: ancho * 0.64, height: h, rx: 2, class: "w-estad-barra" + (enSuceso ? " suceso" : "") }, svg);
        var yp = base - resultados[i][1] / tope * alto;
        el("svg:line", { x1: xa - 4, x2: xa + ancho * 0.64 + 4, y1: yp, y2: yp, class: "w-estad-teorica" }, svg);
        el("svg:text", { x: xa + ancho * 0.32, y: base + 18, class: "w-num grande", "text-anchor": "middle" }, svg, nom);
        if (n && k <= 8) el("svg:text", { x: xa + ancho * 0.32, y: base - h - 6, class: "w-num", "text-anchor": "middle" }, svg, String(conteo[i]));
      });
      var b2 = H2 - 28, a2 = b2 - 24, nMax = Math.max(10, historia.length);
      function X2(i) { return M + i / nMax * (W - 2 * M); }
      function Y2(v) { return b2 - v * a2; }
      el("svg:line", { x1: M, x2: W - M, y1: b2, y2: b2, class: "w-eje" }, svg2);
      el("svg:line", { x1: M, x2: M, y1: Y2(1), y2: b2, class: "w-eje" }, svg2);
      [0, 0.5, 1].forEach(function (v) { el("svg:text", { x: M - 6, y: Y2(v) + 4, class: "w-num", "text-anchor": "end" }, svg2, fmt(v)); });
      el("svg:line", { x1: M, x2: W - M, y1: Y2(p), y2: Y2(p), class: "w-estad-teorica" }, svg2);
      el("svg:text", { x: W - M, y: Y2(p) - 6, class: "w-coord", "text-anchor": "end" }, svg2, "probabilidad " + fmt(Math.round(p * 1000) / 1000));
      el("svg:text", { x: W - M, y: H2 - 6, class: "w-num", "text-anchor": "end" }, svg2, "cantidad de tiradas: " + n);
      if (historia.length) {
        var paso = Math.max(1, Math.floor(historia.length / 600)), d = "";
        for (var i = 0; i < historia.length; i += paso) d += (d ? " L" : "M") + X2(i + 1).toFixed(1) + " " + Y2(historia[i]).toFixed(1);
        d += " L" + X2(historia.length).toFixed(1) + " " + Y2(historia[historia.length - 1]).toFixed(1);
        el("svg:path", { d: d, class: "w-curva a", fill: "none" }, svg2);
      }
      textosVivos(cfg, valores, formula, explicacion);
    }
    [1, 10, 100, 1000].forEach(function (v) { boton(botones, v === 1 ? "Tirar una vez" : "Tirar " + v + " veces", function () { tirar(v); }); });
    boton(botones, "↺ Empezar de nuevo", function () { reiniciar(); dibujar(); });
    reiniciar();
    dibujar();
  }

  function iniciarWidgets() {
    document.querySelectorAll(".widget[data-widget]").forEach(function (nodo) {
      var tipo = nodo.getAttribute("data-widget");
      var cfg;
      try { cfg = JSON.parse(nodo.getAttribute("data-config")); } catch (e) { return; }
      nodo.innerHTML = "";
      try { WIDGETS[tipo](nodo, cfg); }
      catch (e) { nodo.textContent = "No se pudo dibujar este gráfico: " + e.message; console.error(e); }
    });
  }

  /* Una fórmula fija más ancha que su caja (en un celular, o en una tarjeta angosta) se parte en
     renglones donde había un \qquad de primer nivel, en vez de obligar a desplazarla de costado. */
  function partirEnRenglones(latex) {
    var partes = [], llaves = 0, entornos = 0, izq = 0, inicio = 0;
    function comando(i, nombre) { return latex.startsWith(nombre, i) && !/[a-zA-Z]/.test(latex.charAt(i + nombre.length)); }
    for (var i = 0; i < latex.length; i++) {
      var c = latex.charAt(i), escapado = i > 0 && latex.charAt(i - 1) === "\\";
      if (c === "{" && !escapado) llaves++;
      else if (c === "}" && !escapado) llaves--;
      // Dentro de un gathered (que ya son renglones) también se puede partir; en otros entornos, no.
      else if (comando(i, "\\begin") && !latex.startsWith("\\begin{gathered}", i)) entornos++;
      else if (comando(i, "\\end") && !latex.startsWith("\\end{gathered}", i)) entornos--;
      else if (comando(i, "\\left")) izq++;
      else if (comando(i, "\\right")) izq--;
      else if (llaves === 0 && entornos === 0 && izq === 0 && comando(i, "\\qquad")) {
        partes.push(latex.slice(inicio, i));
        inicio = i + 6;
        i += 5;
      }
    }
    partes.push(latex.slice(inicio));
    partes = partes.map(function (p) { return p.trim(); }).filter(Boolean);
    return partes.length > 1 ? "\\begin{gathered} " + partes.join(" \\\\[4pt] ") + " \\end{gathered}" : null;
  }

  function ajustarAncho(nodo) {
    var ancho = nodo.clientWidth;
    if (!ancho || ancho === nodo._ancho) return;  // oculta, o ya ajustada para este ancho
    nodo._ancho = ancho;
    tex(nodo, nodo._tex, true);  // tex la parte en renglones si no entra
  }

  var observadorAncho = window.ResizeObserver ? new ResizeObserver(function (entradas) {
    // En el cuadro siguiente: cambiar el tamaño dentro del aviso dispararía otro aviso.
    entradas.forEach(function (e) { requestAnimationFrame(function () { ajustarAncho(e.target); }); });
  }) : null;

  function iniciarFormulas() {
    document.querySelectorAll(".tex").forEach(function (nodo) {
      var latex = nodo.textContent, display = nodo.getAttribute("data-display") === "1";
      tex(nodo, latex, display);
      // Si cambia el ancho (o aparece una fórmula que estaba oculta) se vuelve a acomodar.
      if (display && observadorAncho && partirEnRenglones(latex)) {
        nodo._tex = latex;
        nodo._ancho = nodo.clientWidth;
        observadorAncho.observe(nodo);
      }
    });
    if (window.renderMathInElement) {
      window.renderMathInElement(document.getElementById("contenido") || document.body, Object.assign({}, OPCIONES_KATEX, {
        delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }],
        ignoredClasses: ["tex", "widget", "katex"],
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "option", "input"]
      }));
    }
  }

  function iniciarPasos() {
    document.querySelectorAll("ol.pasos[data-revelar]").forEach(function (lista) {
      var pasos = Array.prototype.slice.call(lista.children);
      if (pasos.length < 2) return;
      var visibles = 1;
      pasos.forEach(function (p, i) { if (i > 0) p.classList.add("oculto"); });
      var barra = el("div", { class: "controles-pasos" });
      lista.after(barra);
      var siguiente = el("button", { type: "button", class: "boton-secundario" }, barra);
      var todos = el("button", { type: "button", class: "boton-terciario" }, barra, "Ver todos");
      function actualizar() {
        siguiente.textContent = "Siguiente paso (" + (visibles + 1) + " de " + pasos.length + ")";
        if (visibles >= pasos.length) barra.remove();
      }
      siguiente.addEventListener("click", function () {
        var p = pasos[visibles++];
        p.classList.remove("oculto"); p.classList.add("recien");
        actualizar();
      });
      todos.addEventListener("click", function () {
        pasos.forEach(function (p) { p.classList.remove("oculto"); });
        visibles = pasos.length; actualizar();
      });
      actualizar();
    });
  }

  function iniciarTamano() {
    document.querySelectorAll("[data-tamano]").forEach(function (b) {
      b.addEventListener("click", function () {
        var actual = parseFloat(getComputedStyle(document.documentElement).fontSize);
        var nuevo = Math.min(28, Math.max(14, actual + 2 * +b.getAttribute("data-tamano")));
        document.documentElement.style.fontSize = nuevo + "px";
        try { localStorage.setItem("tamano", nuevo); } catch (e) { /* sin almacenamiento */ }
      });
    });
    document.querySelectorAll("[data-imprimir]").forEach(function (b) { b.addEventListener("click", function () { window.print(); }); });
  }

  function iniciar() {
    iniciarTamano();
    iniciarPasos();
    iniciarWidgets();
    iniciarFormulas();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();

  window.TutorMat = { compilar: compilar, plantilla: plantilla, fmt: fmt, opsGrafo: OPS_GRAFO,
    geoCalcular: geoCalcular, rectaCalcular: rectaCalcular, estadResumen: estadResumen, regresion: regresion, experimentos: EXPERIMENTOS };
})();
