/* ============================================================
   03-movil.js — Tablas manejables en el celular.
   Recorre las tablas de la página y, según cuántas columnas tienen:
     - hasta 12 columnas  → "tabla-tarjetas": en el celular cada fila
       se ve como una tarjeta con "Etiqueta: valor" (ver 04-movil.css).
     - más de 12 columnas o encabezado de varias filas → "tabla-matriz":
       se desliza de costado con el nombre del estudiante fijo.
   Como las tablas se dibujan con JavaScript (al cargar datos), se
   vuelve a revisar cada vez que cambia el contenido de la página.
   Para excluir una tabla: <table data-movil="normal">.
   ============================================================ */
(function () {
  var MAX_COLUMNAS_TARJETA = 12;
  // Encabezado EXACTO de la columna que pasa a ser el título de la tarjeta
  // ("Docente (Mañana)" NO cuenta: es un dato, no el nombre de la fila).
  var RE_TITULO = /^(estudiante|estudiantes|alumno|nombre|nombres|nombre completo|nombres y apellidos|apellidos y nombres|docente|asignatura|materia)$/i;
  var RE_NUMERO = /^(#|n[ºo°]\.?|nro\.?)$/i;
  var RE_ACCIONES = /^(acci[oó]n(es)?|opciones|$)/i;

  function textoLimpio(el) {
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  }

  // Encabezados expandiendo colspan: ['#', 'Estudiante', ...]
  function encabezados(fila) {
    var out = [];
    Array.prototype.forEach.call(fila.cells, function (c) {
      var t = textoLimpio(c);
      for (var i = 0; i < (c.colSpan || 1); i++) out.push(t);
    });
    return out;
  }

  function filaEncabezado(tabla) {
    if (tabla.tHead && tabla.tHead.rows.length) return { fila: tabla.tHead.rows[tabla.tHead.rows.length - 1], filas: tabla.tHead.rows.length };
    var primera = tabla.rows[0];
    if (primera && primera.cells.length && Array.prototype.every.call(primera.cells, function (c) { return c.tagName === 'TH'; })) {
      return { fila: primera, filas: 1, enCuerpo: true };
    }
    return null;
  }

  function excluida(tabla) {
    return tabla.getAttribute('data-movil') === 'normal' ||
      tabla.closest('.documento-oficial, .sidebar, [data-movil="normal"]');
  }

  function procesarMatriz(tabla, enc) {
    tabla.classList.add('tabla-matriz');
    tabla.classList.remove('tabla-tarjetas');
    var idx = enc.indexOf(enc.filter(function (h) { return RE_TITULO.test(h); })[0]);
    if (idx < 0) idx = RE_NUMERO.test(enc[0] || '') ? 1 : 0;
    Array.prototype.forEach.call(tabla.rows, function (tr) {
      var col = 0;
      Array.prototype.forEach.call(tr.cells, function (c) {
        if (col === idx && (c.colSpan || 1) === 1) c.classList.add('col-fija');
        col += c.colSpan || 1;
      });
    });
  }

  function procesarTarjetas(tabla, enc, filaEnc) {
    tabla.classList.add('tabla-tarjetas');
    tabla.classList.remove('tabla-matriz');
    var idxTitulo = -1;
    enc.some(function (h, i) { if (RE_TITULO.test(h)) { idxTitulo = i; return true; } return false; });

    var grupos = Array.prototype.slice.call(tabla.tBodies);
    if (tabla.tFoot) {
      // Pie (ej. "Promedio de la clase"): la 1ª celda es el título, el resto con etiqueta
      Array.prototype.forEach.call(tabla.tFoot.rows, function (tr) {
        var col = 0;
        Array.prototype.forEach.call(tr.cells, function (c, i) {
          var span = c.colSpan || 1;
          if (i === 0) { c.classList.add('td-titulo'); c.removeAttribute('data-label'); }
          else {
            var h = enc[col] || '';
            if (h && !RE_NUMERO.test(h)) c.setAttribute('data-label', h);
          }
          col += span;
        });
      });
    }
    grupos.forEach(function (tb) {
      Array.prototype.forEach.call(tb.rows, function (tr) {
        if (tr === filaEnc) return;
        var col = 0;
        Array.prototype.forEach.call(tr.cells, function (td) {
          var span = td.colSpan || 1;
          var h = enc[col] || '';
          col += span;
          if (td.tagName !== 'TD') return;
          if (span > 1 && tr.cells.length === 1) return; // fila "sin datos"
          var botones = td.querySelectorAll('button, a.btn, a.btn-ingresar, a.btn-secundario').length;
          var campos = td.querySelectorAll('input, select, textarea').length;
          var vacia = !textoLimpio(td) && !botones && !campos && !td.querySelector('svg, img, canvas');

          td.classList.toggle('td-vacia', vacia);
          if (RE_NUMERO.test(h)) { td.classList.add('td-numero'); td.removeAttribute('data-label'); return; }
          if (col - span === idxTitulo) { td.classList.add('td-titulo'); td.removeAttribute('data-label'); return; }
          if (botones && !campos && (RE_ACCIONES.test(h) || botones >= 1 && !textoLimpio(td).replace(/[^\w]/g, '').length)) {
            td.classList.add('td-acciones'); td.removeAttribute('data-label'); return;
          }
          if (botones >= 2) td.classList.add('td-botones');
          if (h) td.setAttribute('data-label', h); else td.removeAttribute('data-label');
        });
      });
    });
  }

  function procesar() {
    var tablas = document.querySelectorAll('.content-area table, .modal-card table, .main-content table');
    Array.prototype.forEach.call(tablas, function (tabla) {
      if (excluida(tabla)) return;
      var fe = filaEncabezado(tabla);
      if (!fe) return;
      var enc = encabezados(fe.fila);
      if (!enc.length) return;
      if (fe.filas > 1 || enc.length > MAX_COLUMNAS_TARJETA) procesarMatriz(tabla, enc);
      else procesarTarjetas(tabla, enc, fe.enCuerpo ? fe.fila : null);
    });
  }

  var pendiente = null;
  function programar() {
    if (pendiente) return;
    pendiente = setTimeout(function () { pendiente = null; procesar(); }, 120);
  }

  document.addEventListener('DOMContentLoaded', function () {
    procesar();
    new MutationObserver(programar).observe(document.body, { childList: true, subtree: true });
  });
  window.TeslaviMovil = { procesar: procesar };
})();
