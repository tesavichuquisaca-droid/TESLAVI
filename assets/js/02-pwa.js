/* ============================================================
   02-pwa.js — App instalable (PWA), modo sin internet y
   notificaciones push. Compartido por index.html, docente.html,
   estudiante.html y usuarios.html.

   window.TeslaviPWA:
     .instalar()                       → muestra el diálogo "Instalar app"
     .estadoNotificaciones()           → 'no-soportado' | 'ios-instalar' | 'denegado' | 'activo' | 'inactivo'
     .activarNotificaciones(cliente, datos)
         cliente = supabaseClient de la página
         datos   = { tipo: 'estudiante'|'docente'|'staff', estudiante_id?, docente_ci?, nombre? }
     .resincronizar(cliente, datos)    → si ya dio permiso, re-vincula el teléfono al usuario (sin preguntar)
     .tarjetaNotificaciones(contenedor, cliente, datos) → dibuja la tarjeta "Activar notificaciones"
   ============================================================ */
(function () {
  // Clave PÚBLICA VAPID (es pública a propósito; la privada vive solo en Supabase).
  var VAPID_PUBLICA = 'BD-Zk2nhyZEQ9hYLJEWLPBbTOSEmVFKdZ2jutG36J8F3NzocqN5-p_dbGfeNuZg9iAreDvvCfGw2E1ENwvr8_Dg';

  var soportaSW = 'serviceWorker' in navigator;
  var registroSW = null;
  var eventoInstalar = null;

  var esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var esInstalada = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  /* ---------------- Estilos (usa los tokens del sistema) ---------------- */
  var css = '' +
    '.pwa-banner-offline{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:1200;' +
    'background:var(--alerta-bg,#FFF3E0);color:var(--alerta-texto,#8A4B00);border:1px solid var(--alerta-borde,#FCD9A8);' +
    'padding:8px 14px;border-radius:999px;font:600 13px/1.3 var(--f-cuerpo,system-ui);box-shadow:var(--sombra-2,0 4px 12px rgba(0,0,0,.12));' +
    'display:none;align-items:center;gap:8px;max-width:calc(100vw - 32px)}' +
    '.pwa-banner-offline.visible{display:flex}' +
    '.pwa-btn-instalar{position:fixed;left:16px;bottom:16px;z-index:1150;display:none;align-items:center;gap:8px;' +
    'background:var(--verde-600,#146C46);color:#fff;border:0;border-radius:999px;padding:10px 16px;' +
    'font:600 14px/1 var(--f-cuerpo,system-ui);box-shadow:var(--sombra-3,0 6px 18px rgba(0,0,0,.2));cursor:pointer}' +
    '.pwa-btn-instalar.visible{display:inline-flex}' +
    '.pwa-btn-instalar .x{margin-left:4px;opacity:.75;font-size:16px;line-height:1;padding:0 2px}' +
    '.pwa-tarjeta-notif{border:1px solid var(--borde,#E3E8E5);background:var(--superficie,#fff);border-radius:var(--radio,12px);' +
    'padding:14px 16px;margin:16px 0;display:flex;gap:12px;align-items:flex-start;text-align:left}' +
    '.pwa-tarjeta-notif .ico{flex:0 0 36px;height:36px;border-radius:50%;display:grid;place-items:center;' +
    'background:var(--verde-50,#E8F3EE);color:var(--verde-600,#146C46)}' +
    '.pwa-tarjeta-notif h4{margin:0 0 4px;font:700 14px/1.3 var(--f-cuerpo,system-ui);color:var(--texto,#111)}' +
    '.pwa-tarjeta-notif p{margin:0 0 10px;font-size:13px;line-height:1.45;color:var(--texto-suave,#555)}' +
    '.pwa-tarjeta-notif button{background:var(--verde-600,#146C46);color:#fff;border:0;border-radius:8px;padding:8px 14px;' +
    'font:600 13px/1 var(--f-cuerpo,system-ui);cursor:pointer;min-height:36px}' +
    '.pwa-tarjeta-notif button[disabled]{opacity:.6;cursor:default}' +
    '.pwa-tarjeta-notif.activa .ico{background:var(--ok-bg,#E7F6EC);color:var(--ok-texto,#146C46)}';
  function inyectarCSS() {
    if (document.getElementById('pwa-estilos')) return;
    var s = document.createElement('style');
    s.id = 'pwa-estilos';
    s.textContent = css;
    document.head.appendChild(s);
  }

  /* ---------------- Registro del Service Worker ---------------- */
  if (soportaSW) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        registroSW = reg;
      }).catch(function (e) { console.warn('No se pudo registrar el Service Worker', e); });
    });
    navigator.serviceWorker.addEventListener('message', function (ev) {
      if (ev.data && ev.data.tipo === 'datos-sin-conexion') mostrarBannerOffline(true);
    });
  }

  /* ---------------- Aviso "sin internet" ---------------- */
  var banner = null;
  function mostrarBannerOffline(datosGuardados) {
    if (!document.body) return;
    inyectarCSS();
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'pwa-banner-offline';
      banner.setAttribute('role', 'status');
      document.body.appendChild(banner);
    }
    banner.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55M5 12.55a10.94 10.94 0 0 1 5.17-2.39M10.71 5.05A16 16 0 0 1 22.58 9M1.42 9a15.91 15.91 0 0 1 4.7-2.88M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/></svg>' +
      '<span>Sin internet — ' + (datosGuardados ? 'mostrando los datos guardados' : 'se muestran los datos guardados; no se pueden guardar cambios') + '</span>';
    banner.classList.add('visible');
  }
  function ocultarBannerOffline() { if (banner) banner.classList.remove('visible'); }
  window.addEventListener('offline', function () { mostrarBannerOffline(false); });
  window.addEventListener('online', function () {
    ocultarBannerOffline();
    if (window.toast) window.toast('Volvió la conexión a internet.', 'info');
  });
  document.addEventListener('DOMContentLoaded', function () {
    if (navigator.onLine === false) mostrarBannerOffline(false);
  });

  /* ---------------- Botón "Instalar app" ---------------- */
  var btnInstalar = null;
  function mostrarBotonInstalar() {
    try { if (localStorage.getItem('teslavi-pwa-no-instalar') === '1') return; } catch (e) { }
    inyectarCSS();
    if (!btnInstalar) {
      btnInstalar = document.createElement('button');
      btnInstalar.type = 'button';
      btnInstalar.className = 'pwa-btn-instalar';
      btnInstalar.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
        '<span>Instalar app</span><span class="x" aria-label="No mostrar más" title="No mostrar más">×</span>';
      btnInstalar.addEventListener('click', function (ev) {
        if (ev.target.classList.contains('x')) {
          try { localStorage.setItem('teslavi-pwa-no-instalar', '1'); } catch (e) { }
          btnInstalar.classList.remove('visible');
          return;
        }
        window.TeslaviPWA.instalar();
      });
      document.body.appendChild(btnInstalar);
    }
    btnInstalar.classList.add('visible');
  }
  /* Si la página tiene sus propios botones [data-pwa-instalar] (ej. el
     portal del estudiante), se muestran esos en lugar del flotante. */
  function mostrarBotonesPropios() {
    var propios = document.querySelectorAll('[data-pwa-instalar]');
    propios.forEach(function (b) { b.hidden = false; });
    return propios.length > 0;
  }
  function alHaberInstalable() {
    if (!mostrarBotonesPropios()) mostrarBotonInstalar();
  }
  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    eventoInstalar = ev;
    if (document.body) alHaberInstalable();
    else document.addEventListener('DOMContentLoaded', alHaberInstalable);
  });
  // En iPhone no existe el aviso automático: se muestra el botón propio
  // (al tocarlo explica "Compartir → Agregar a inicio").
  document.addEventListener('DOMContentLoaded', function () {
    if (esIOS && !esInstalada) mostrarBotonesPropios();
  });
  window.addEventListener('appinstalled', function () {
    eventoInstalar = null;
    document.querySelectorAll('[data-pwa-instalar]').forEach(function (b) { b.hidden = true; });
    if (btnInstalar) btnInstalar.classList.remove('visible');
    if (window.toast) window.toast('App instalada. Ya la tenés en tu pantalla de inicio.');
  });

  /* ---------------- Push ---------------- */
  function base64UrlAUint8(b64) {
    var relleno = '='.repeat((4 - b64.length % 4) % 4);
    var base64 = (b64 + relleno).replace(/-/g, '+').replace(/_/g, '/');
    var crudo = atob(base64);
    var arr = new Uint8Array(crudo.length);
    for (var i = 0; i < crudo.length; i++) arr[i] = crudo.charCodeAt(i);
    return arr;
  }

  function soportaPush() {
    return soportaSW && 'PushManager' in window && 'Notification' in window;
  }

  async function obtenerRegistro() {
    if (registroSW) return registroSW;
    registroSW = await navigator.serviceWorker.register('sw.js');
    return navigator.serviceWorker.ready;
  }

  async function guardarSuscripcion(cliente, sub, datos) {
    var json = sub.toJSON();
    var res = await cliente.rpc('registrar_suscripcion_push', {
      p_endpoint: json.endpoint,
      p_p256dh: json.keys.p256dh,
      p_auth: json.keys.auth,
      p_tipo: datos.tipo,
      p_estudiante_id: datos.estudiante_id || null,
      p_docente_ci: datos.docente_ci || null,
      p_nombre: datos.nombre || null,
      p_dispositivo: navigator.userAgent.slice(0, 200)
    });
    if (res.error) throw res.error;
  }

  window.TeslaviPWA = {
    esIOS: esIOS,
    esInstalada: esInstalada,

    instalar: async function () {
      if (eventoInstalar) {
        eventoInstalar.prompt();
        try { await eventoInstalar.userChoice; } catch (e) { }
        eventoInstalar = null;
        if (btnInstalar) btnInstalar.classList.remove('visible');
      } else if (esIOS) {
        alert('Para instalar en iPhone: tocá el botón Compartir (cuadrado con flecha) y elegí "Agregar a inicio".');
      } else {
        alert('Abrí el menú del navegador (⋮) y elegí "Instalar app" o "Agregar a la pantalla de inicio".');
      }
    },

    estadoNotificaciones: async function () {
      if (esIOS && !esInstalada) return 'ios-instalar';
      if (!soportaPush()) return 'no-soportado';
      if (Notification.permission === 'denied') return 'denegado';
      if (Notification.permission !== 'granted') return 'inactivo';
      try {
        var reg = await navigator.serviceWorker.ready;
        var sub = await reg.pushManager.getSubscription();
        return sub ? 'activo' : 'inactivo';
      } catch (e) { return 'inactivo'; }
    },

    activarNotificaciones: async function (cliente, datos) {
      if (esIOS && !esInstalada) throw new Error('En iPhone primero instalá la app: botón Compartir → "Agregar a inicio", y abrila desde el ícono.');
      if (!soportaPush()) throw new Error('Este navegador no permite notificaciones. Probá con Chrome.');
      var permiso = await Notification.requestPermission();
      if (permiso !== 'granted') throw new Error('No diste permiso para las notificaciones. Podés activarlo en la configuración del navegador.');
      await obtenerRegistro();
      var reg = await navigator.serviceWorker.ready;
      var sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlAUint8(VAPID_PUBLICA) });
      }
      await guardarSuscripcion(cliente, sub, datos);
      return true;
    },

    resincronizar: async function (cliente, datos) {
      try {
        if (!soportaPush() || Notification.permission !== 'granted' || navigator.onLine === false) return;
        var reg = await navigator.serviceWorker.ready;
        var sub = await reg.pushManager.getSubscription();
        if (sub) await guardarSuscripcion(cliente, sub, datos);
      } catch (e) { console.warn('No se pudo re-vincular las notificaciones', e); }
    },

    tarjetaNotificaciones: async function (contenedor, cliente, datos) {
      if (!contenedor) return;
      inyectarCSS();
      var estado = await this.estadoNotificaciones();
      var icono = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
      var textos = {
        'activo': ['Notificaciones activadas', 'Vas a recibir en este teléfono los avisos del instituto.', null],
        'inactivo': ['Activá las notificaciones', 'Recibí en tu teléfono los avisos del instituto y recordatorios importantes.', 'Activar notificaciones'],
        'denegado': ['Notificaciones bloqueadas', 'Las bloqueaste en este navegador. Para recibir avisos, permitilas desde el candado de la barra de direcciones (Configuración del sitio → Notificaciones).', null],
        'ios-instalar': ['Instalá la app para recibir avisos', 'En iPhone: tocá Compartir (cuadrado con flecha) → "Agregar a inicio", abrí la app desde el ícono y volvé a entrar.', null],
        'no-soportado': ['Notificaciones no disponibles', 'Este navegador no permite notificaciones. Abrí la página con Chrome para recibir avisos.', null]
      };
      var t = textos[estado] || textos['inactivo'];
      contenedor.innerHTML = '<div class="pwa-tarjeta-notif' + (estado === 'activo' ? ' activa' : '') + '">' +
        '<div class="ico">' + icono + '</div><div><h4></h4><p></p>' +
        (t[2] ? '<button type="button"></button>' : '') + '</div></div>';
      contenedor.querySelector('h4').textContent = t[0];
      contenedor.querySelector('p').textContent = t[1];
      var self = this;
      var btn = contenedor.querySelector('button');
      if (btn) {
        btn.textContent = t[2];
        btn.addEventListener('click', async function () {
          btn.disabled = true;
          btn.textContent = 'Activando…';
          try {
            await self.activarNotificaciones(cliente, datos);
            if (window.toast) window.toast('Notificaciones activadas.');
          } catch (e) {
            console.error(e);
            if (window.toast) window.toast(e.message || 'No se pudieron activar las notificaciones.', 'error');
            else alert(e.message);
          }
          self.tarjetaNotificaciones(contenedor, cliente, datos);
        });
      } else if (estado === 'activo') {
        this.resincronizar(cliente, datos);
      }
    }
  };
})();
