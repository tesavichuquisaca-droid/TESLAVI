/* ============================================================
   04-acceso.js — Comodidades del inicio de sesión, compartido por
   index.html (admin), docente.html y estudiante.html:

   - Selector de portal: Administración · Docente · Estudiante
     (se dibuja en cualquier elemento con [data-portales="actual"]).
   - "Recordarme en este dispositivo": guarda carnet/correo y clave en
     ESTE teléfono/PC para entrar solo la próxima vez. "Cerrar sesión"
     lo borra. Si no se tilda, no se guarda nada.
   - Le pide al navegador que ofrezca "¿Guardar contraseña?".
   - Huella (SHA-256) de la clave para poder verificarla SIN internet.
   ============================================================ */
(function () {
  var PORTALES = [
    { id: 'admin', url: 'index.html', texto: 'Administración',
      icono: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>' },
    { id: 'docente', url: 'docente.html', texto: 'Docente',
      icono: '<path d="M2 7l10-4 10 4-10 4z"/><path d="M6 9v5c0 1.7 2.7 3 6 3s6-1.3 6-3V9"/>' },
    { id: 'estudiante', url: 'estudiante.html', texto: 'Estudiante',
      icono: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>' }
  ];

  var css = '' +
    '.portales{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px;margin:0 0 22px;' +
    'background:var(--superficie-2,#EEF2EF);border:1px solid var(--borde,#E3E8E5);border-radius:14px}' +
    '.portales a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:54px;' +
    'padding:6px 4px;border-radius:10px;text-decoration:none;font:600 12.5px/1.15 var(--f-cuerpo,system-ui);' +
    'color:var(--texto-suave,#5B6B63);text-align:center;transition:background .15s ease,color .15s ease}' +
    '.portales a:hover{background:var(--superficie,#fff);color:var(--verde-950,#04180F)}' +
    '.portales a[aria-current="page"]{background:var(--verde-600,#146C46);color:#fff;box-shadow:0 2px 6px rgba(20,108,70,.25)}' +
    '.portales a:focus-visible{outline:3px solid rgba(20,108,70,.35);outline-offset:1px}' +
    '.portales-titulo{font:600 12px/1 var(--f-cuerpo,system-ui);color:var(--texto-suave,#5B6B63);margin:0 0 8px;' +
    'text-transform:uppercase;letter-spacing:.05em}' +
    '.recordarme{display:flex;align-items:center;gap:10px;margin:2px 0 16px;font-size:14px;color:var(--texto,#111);cursor:pointer;' +
    'user-select:none;min-height:40px}' +
    '.recordarme input{width:20px;height:20px;margin:0;accent-color:var(--verde-600,#146C46);flex:0 0 20px}' +
    '.recordarme small{display:block;font-size:12px;color:var(--texto-suave,#5B6B63);margin-top:1px}';

  function inyectarCSS() {
    if (document.getElementById('acceso-estilos')) return;
    var s = document.createElement('style');
    s.id = 'acceso-estilos';
    s.textContent = css;
    document.head.appendChild(s);
  }

  function dibujarPortales() {
    var cont = document.querySelectorAll('[data-portales]');
    if (!cont.length) return;
    inyectarCSS();
    cont.forEach(function (el) {
      var actual = el.getAttribute('data-portales');
      el.innerHTML = '<p class="portales-titulo">¿Cómo querés entrar?</p><nav class="portales" aria-label="Elegir portal">' +
        PORTALES.map(function (p) {
          return '<a href="' + p.url + '"' + (p.id === actual ? ' aria-current="page"' : '') + '>' +
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p.icono + '</svg>' +
            p.texto + '</a>';
        }).join('') + '</nav>';
    });
  }

  function leer(clave) {
    try { return JSON.parse(localStorage.getItem(clave) || 'null'); } catch (e) { return null; }
  }
  function escribir(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { }
  }
  function borrar(clave) {
    try { localStorage.removeItem(clave); } catch (e) { }
  }

  // La clave se guarda codificada (no en texto plano a la vista).
  function codificar(t) { try { return btoa(unescape(encodeURIComponent(String(t)))).split('').reverse().join(''); } catch (e) { return ''; } }
  function decodificar(t) { try { return decodeURIComponent(escape(atob(String(t).split('').reverse().join('')))); } catch (e) { return ''; } }

  window.TeslaviAcceso = {
    /** Huella SHA-256 (para verificar la clave sin internet, sin guardarla). */
    hash: async function (texto) {
      try {
        var datos = new TextEncoder().encode('teslavi:' + String(texto));
        var h = await crypto.subtle.digest('SHA-256', datos);
        return Array.from(new Uint8Array(h)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      } catch (e) { return null; }
    },

    /** "Recordarme": portal = 'admin' | 'docente' | 'estudiante' */
    recordar: function (portal, usuario, clave) {
      escribir('teslavi-recordar-' + portal, { u: usuario, c: codificar(clave), fecha: new Date().toISOString() });
    },
    recordado: function (portal) {
      var r = leer('teslavi-recordar-' + portal);
      if (!r || !r.u || !r.c) return null;
      return { usuario: r.u, clave: decodificar(r.c) };
    },
    olvidar: function (portal) { borrar('teslavi-recordar-' + portal); },

    /** Pide al navegador que ofrezca guardar la contraseña (Chrome/Edge/Android). */
    guardarEnNavegador: function (usuario, clave, nombre) {
      try {
        if (window.PasswordCredential && navigator.credentials && navigator.credentials.store) {
          var cred = new window.PasswordCredential({ id: String(usuario), password: String(clave), name: nombre || String(usuario) });
          navigator.credentials.store(cred).catch(function () { });
        }
      } catch (e) { }
    },

    /** Copia para entrar SIN internet (guarda la huella, nunca la clave). */
    guardarSinInternet: async function (portal, usuario, clave, datos) {
      escribir('teslavi-offline-' + portal, {
        u: String(usuario).toLowerCase(),
        h: await this.hash(String(usuario).toLowerCase() + ':' + clave),
        datos: datos || null,
        fecha: new Date().toISOString()
      });
    },
    /** Devuelve los datos guardados si usuario+clave coinciden, o null. */
    verificarSinInternet: async function (portal, usuario, clave) {
      var g = leer('teslavi-offline-' + portal);
      if (!g || g.u !== String(usuario).toLowerCase()) return null;
      var h = await this.hash(String(usuario).toLowerCase() + ':' + clave);
      return h && h === g.h ? { datos: g.datos, fecha: g.fecha } : null;
    },

    /** Espera una promesa como máximo `ms`. Devuelve { ok, valor } o { tardo: true }
        (la promesa sigue corriendo; sirve para no esperar 7-40 s cuando
        el celular dice tener red pero no hay internet de verdad). */
    conLimite: function (promesa, ms) {
      return new Promise(function (resolve) {
        var listo = false;
        var t = setTimeout(function () { if (!listo) { listo = true; resolve({ tardo: true, promesa: promesa }); } }, ms);
        promesa.then(function (v) { if (!listo) { listo = true; clearTimeout(t); resolve({ ok: true, valor: v }); } },
          function (e) { if (!listo) { listo = true; clearTimeout(t); resolve({ ok: false, error: e }); } });
      });
    },

    /** Perfil del personal (rol/nombre/permisos) para entrar sin internet. */
    guardarPerfil: function (userId, perfil) { escribir('teslavi-perfil-' + userId, perfil); },
    leerPerfil: function (userId) { return leer('teslavi-perfil-' + userId); },

    /** Agrega el renglón "Recordarme" a un formulario (antes del botón de enviar). */
    casillaRecordar: function (form, portal) {
      if (!form || form.querySelector('.recordarme')) return null;
      inyectarCSS();
      var label = document.createElement('label');
      label.className = 'recordarme';
      label.innerHTML = '<input type="checkbox" name="recordarme" checked>' +
        '<span>Recordarme en este dispositivo<small>Entrás directo la próxima vez, aunque no tengas internet.</small></span>';
      var boton = form.querySelector('[type="submit"]');
      form.insertBefore(label, boton);
      var previo = leer('teslavi-recordar-off-' + portal);
      if (previo) label.querySelector('input').checked = false;
      label.querySelector('input').addEventListener('change', function () {
        if (this.checked) borrar('teslavi-recordar-off-' + portal); else escribir('teslavi-recordar-off-' + portal, 1);
      });
      return label.querySelector('input');
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dibujarPortales);
  else dibujarPortales();
})();
