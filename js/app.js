/**
 * Controlador principal — Obra Bañadores — Salta
 * - Bloqueo automático a los 5 minutos de inactividad (si salís o cerrás queda abierta 5 min)
 * - Botón "Atrás" del celular cierra modales o vuelve atrás sin salir de la app
 * - Encabezado azul limpio: solo "Obra Bañadores" + menú ⋮
 * - Orden de pestañas: Jornada · Padrón · Fichas · Manual · Estadísticas
 * - Padrón sin numeración por fila, con Total (Hombres · Mujeres · Otros) y migración completa a Fichas
 * - Fichas confidenciales con clave distinta + autorización Admin + estadísticas sociales internas + PDF A4
 * - Manual protagonista (tapa + lectura + descarga PDF) + Anexos individuales (título + lectura + descarga)
 */
(() => {
  const { GARMENTS, UI_ICONS } = window.RoperiaIcons;
  const DB = window.RoperiaDB;
  const PDF = window.RoperiaPDF;

  const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

  const state = {
    view: 'entregas',
    selectedDate: todayISO(),
    beneficiaries: [],
    dayDeliveries: [],
    allDeliveries: [],
    fichas: [],
    fichasExpanded: false,
    fichaAttachments: [],
    activeFichaDetailId: null,
    reportPeriod: 'day',
    reportDeliveries: [],
    reportMeta: { title: '', periodLabel: '', fileSlug: '' },
    activeDeliveryModal: null,
    deferredInstallPrompt: null,
    lastTouchMs: 0,
    manualRecord: null,
    anexosList: [],
    manualSearchIndex: [],
    almacenItems: [],
    almacenFreezers: [],
    almacenMovements: [],
    novedades: [],
    almacenNotas: []
  };

  let activeManualBlobUrl = '';
  let activeReaderBlobUrl = '';

  function todayISO() { return toISO(new Date()); }
  function toISO(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  function parseISO(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function shiftDate(iso, delta) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + delta);
    return toISO(d);
  }
  function getMostRecentWednesdayISO() {
    const d = new Date();
    const diff = (d.getDay() + 7 - 3) % 7;
    d.setDate(d.getDate() - diff);
    return toISO(d);
  }
  function getWeekBounds(iso) {
    const d = parseISO(iso);
    const day = d.getDay();
    const diffMon = day === 0 ? -6 : 1 - day;
    const mon = new Date(d);
    mon.setDate(d.getDate() + diffMon);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    return { from: toISO(mon), to: toISO(sun) };
  }
  function getMonthBounds(ym) {
    const [y, m] = ym.split('-').map(Number);
    return { from: toISO(new Date(y, m - 1, 1)), to: toISO(new Date(y, m, 0)) };
  }
  function formatHumanDate(iso) {
    const d = parseISO(iso);
    const str = d.toLocaleDateString('es-AR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
  function formatShortAR(iso) {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function getInitials(fullName) {
    const parts = String(fullName || '?').replace(/,/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return ((parts[0][0] || '') + (parts[1] ? parts[1][0] : '')).toUpperCase();
  }
  function formatPersonMeta(p) {
    const parts = [];
    if (p.dni) parts.push(`DNI ${p.dni}`);
    if (p.age !== '' && p.age !== null && p.age !== undefined) parts.push(`${p.age} años`);
    if (p.size_top) parts.push(`Rem ${p.size_top}`);
    if (p.size_pants) parts.push(`Pant ${p.size_pants}`);
    return parts.length ? parts.join(' · ') : '—';
  }
  function genderPillHtml(gender) {
    if (gender === 'Mujer') return '<span class="gender-pill gender-pill--m">Mujer</span>';
    if (gender === 'Otros') return '<span class="gender-pill gender-pill--o">Otros</span>';
    return '<span class="gender-pill gender-pill--h">Hombre</span>';
  }

  function toast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type === 'success' ? 'toast--success' : ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function applyThemeUI(mode) {
    const current = DB.setTheme(mode);
    const dark = current === 'dark';
    const chk = document.getElementById('toggle-dark-mode');
    if (chk) chk.checked = dark;
    const lbl = document.getElementById('menu-dark-label');
    if (lbl) lbl.textContent = dark ? 'Modo claro' : 'Modo oscuro';
  }

  function compressImageToDataURL(file, maxDim = 320, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
        img.onload = () => {
          const canvas = document.createElement('canvas');
          if (maxDim === 320) {
            canvas.width = 320;
            canvas.height = 320;
            const ctx = canvas.getContext('2d');
            const minSide = Math.min(img.width, img.height);
            ctx.drawImage(img, (img.width - minSide) / 2, (img.height - minSide) / 2, minSide, minSide, 0, 0, 320, 320);
          } else {
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          }
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
  }

  function injectIcons() {
    document.querySelectorAll('[data-ui-icon]').forEach((el) => {
      const key = el.getAttribute('data-ui-icon');
      if (UI_ICONS[key]) el.innerHTML = UI_ICONS[key];
    });
  }

  function setupPWA() {
    if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
    });
    window.addEventListener('appinstalled', () => {
      state.deferredInstallPrompt = null;
      DB.markCurrentDeviceInstalled();
      toast('¡Aplicación instalada en tu dispositivo!', 'success');
    });
  }

  function closeTopDropdown() {
    const dd = document.getElementById('top-dropdown');
    const btn = document.getElementById('btn-top-menu');
    if (dd) dd.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  // =========================================================================
  // BOTÓN ATRÁS DEL CELULAR (CIERRA MODALES O VUELVE SIN CERRAR LA APP)
  // =========================================================================
  function getOpenModals() {
    return Array.from(document.querySelectorAll('.modal-backdrop')).filter((m) => !m.hidden);
  }

  function setupMobileBackNavigation() {
    try { history.replaceState({ view: 'entregas' }, ''); } catch (_) {}
    window.addEventListener('popstate', () => {
      const openModals = getOpenModals();
      if (openModals.length) {
        openModals[openModals.length - 1].hidden = true;
        return;
      }
      const dd = document.getElementById('top-dropdown');
      if (dd && !dd.hidden) {
        closeTopDropdown();
        return;
      }
      if (state.view !== 'entregas') {
        switchView('entregas', false);
      }
    });
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.hidden) {
      el.hidden = false;
      try { history.pushState({ modal: id }, ''); } catch (_) {}
    }
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  // =========================================================================
  // MONITOR DE 5 MINUTOS DE INACTIVIDAD (SI SALÍS QUEDA ABIERTA 5 MIN)
  // =========================================================================
  function recordUserActivity() {
    const now = Date.now();
    if (now - state.lastTouchMs < 4000) return;
    state.lastTouchMs = now;
    if (!document.getElementById('app-shell').hidden) {
      const stillAlive = DB.touchSessionActivity();
      if (!stillAlive) handleSessionTimeout();
    }
  }

  function handleSessionTimeout() {
    DB.logout();
    renderAuthOrApp(true);
  }

  function startInactivityWatcher() {
    ['click', 'keydown', 'touchstart', 'pointerdown', 'scroll'].forEach((ev) => {
      window.addEventListener(ev, recordUserActivity, { passive: true });
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (!document.getElementById('app-shell').hidden) {
          if (!DB.getCurrentUser()) handleSessionTimeout();
          else DB.touchSessionActivity();
        }
      }
    });

    setInterval(() => {
      if (!document.getElementById('app-shell').hidden) {
        if (!DB.getCurrentUser()) handleSessionTimeout();
      }
    }, 10000);
  }

  // =========================================================================
  // PANTALLA DE ACCESO
  // =========================================================================
  function updateSyncBadges() {
    const cloud = DB.isCloudMode();
    const authPill = document.getElementById('auth-mode-pill');
    const authText = document.getElementById('auth-mode-text');
    const sidePill = document.getElementById('sidebar-sync-pill');
    const cfgBadge = document.getElementById('config-cloud-badge');

    if (cloud) {
      authPill.className = 'sync-pill sync-pill--cloud';
      authText.textContent = 'Nube Compartida Activa (Supabase)';
      sidePill.className = 'sync-pill sync-pill--cloud';
      sidePill.querySelector('.sync-label').textContent = 'Nube Compartida';
      cfgBadge.className = 'badge badge--cloud';
      cfgBadge.textContent = 'Conectado en vivo';
    } else {
      authPill.className = 'sync-pill sync-pill--local';
      authText.textContent = 'Modo local en este dispositivo';
      sidePill.className = 'sync-pill sync-pill--local';
      sidePill.querySelector('.sync-label').textContent = 'Modo Local';
      cfgBadge.className = 'badge badge--local';
      cfgBadge.textContent = 'Modo Local';
    }

    const cfg = DB.getCloudConfig();
    document.getElementById('cfg-supabase-url').value = cfg ? cfg.url : '';
    document.getElementById('cfg-supabase-key').value = cfg ? cfg.key : '';
    document.getElementById('quick-sb-url').value = cfg ? cfg.url : '';
    document.getElementById('quick-sb-key').value = cfg ? cfg.key : '';
  }

  function setAuthTab(mode) {
    const isLogin = mode === 'login';
    document.getElementById('tab-login').classList.toggle('active', isLogin);
    document.getElementById('tab-register').classList.toggle('active', !isLogin);
    document.getElementById('login-form').hidden = !isLogin;
    document.getElementById('register-form').hidden = isLogin;
    document.getElementById('login-error').hidden = true;
    document.getElementById('register-error').hidden = true;
  }

  function renderAuthOrApp(timedOut = false) {
    updateSyncBadges();
    const expiredBeforeCheck = !timedOut && DB.isSessionExpired();
    const user = DB.getCurrentUser();
    const authScreen = document.getElementById('auth-screen');
    const appShell = document.getElementById('app-shell');

    if (!user) {
      authScreen.hidden = false;
      appShell.hidden = true;
      document.getElementById('auth-timeout-notice').hidden = !(timedOut || expiredBeforeCheck);
      const lastEmail = DB.getLastLoginEmail();
      if (lastEmail && !document.getElementById('login-email').value) {
        document.getElementById('login-email').value = lastEmail;
      }
      return;
    }

    authScreen.hidden = true;
    appShell.hidden = false;
    document.getElementById('auth-timeout-notice').hidden = true;

    const admin = DB.isAdmin();
    const initial = (user.name || user.email || 'U').trim().charAt(0).toUpperCase();
    document.getElementById('sidebar-user-avatar').textContent = initial;
    document.getElementById('sidebar-user-name').textContent = user.name;
    document.getElementById('sidebar-user-email').textContent = user.email;
    document.getElementById('sidebar-role-badge').hidden = !admin;
    document.getElementById('menu-user-name').textContent = user.name;
    document.getElementById('menu-user-email').textContent = user.email;

    document.getElementById('nav-admin-desktop').hidden = !admin;
    document.getElementById('menu-item-admin').hidden = !admin;
    document.getElementById('manual-admin-actions').hidden = !admin;
    document.getElementById('btn-open-add-anexo').hidden = !admin;
    document.getElementById('btn-open-add-video').hidden = !admin;

    const cfgRole = document.getElementById('cfg-role-badge');
    cfgRole.textContent = admin ? 'Administrador' : 'Usuario';
    cfgRole.className = admin ? 'badge badge--admin' : 'badge badge--local';
    document.getElementById('cfg-user-display').textContent = `${user.name} (${user.email})`;

    if (!admin && state.view === 'admin') state.view = 'entregas';

    loadAllData();
  }

  async function loadAllData() {
    try {
      await DB.refreshCurrentUserPermissions();
    } catch (err) {
      if (err && err.message === '__ACCOUNT_REVOKED__') {
        toast('Tu acceso fue eliminado o revocado por el Administrador.');
        renderAuthOrApp();
        return;
      }
      toast(err.message || 'Error al verificar permisos.');
    }

    try {
      // Limpieza automática de duplicados + los 5 registros ortográficos duplicados (solo Admin, 1 vez por carga)
      if (DB.isAdmin() && typeof DB.runAdminCleanupDuplicates === 'function') {
        const cleaned = await DB.runAdminCleanupDuplicates();
        if (cleaned && (cleaned.removedFichas > 0 || cleaned.removedBeneficiaries > 0)) {
          toast(`Limpieza automática lista: ${cleaned.removedFichas} ficha(s) y ${cleaned.removedBeneficiaries} contacto(s) duplicados eliminados.`, 'success');
        }
      }

      let [beneficiaries, allDeliveries, almacenItems, almacenFreezers, almacenMovements, novedades, almacenNotas] = await Promise.all([
        DB.listBeneficiaries().catch(() => []),
        DB.listDeliveries().catch(() => []),
        DB.listAlmacenItems().catch(() => []),
        DB.listAlmacenFreezers().catch(() => []),
        DB.listAlmacenMovements().catch(() => []),
        DB.listRoperiaNovedades().catch(() => []),
        DB.listAlmacenNotas().catch(() => [])
      ]);
      // Si la nube arranca vacía, cargar automáticamente el padrón inicial
      if (DB.isCloudMode() && beneficiaries.length === 0) {
        try {
          const seeded = await DB.syncInitialPadronToActiveStore();
          if (seeded > 0) beneficiaries = await DB.listBeneficiaries();
        } catch (_) {}
      }
      // Solo migrar Padrón -> Fichas si Fichas está vacío (respeta fichas eliminadas manualmente)
      await DB.ensureAllPadronMigratedToFichas(beneficiaries);
      const fichas = await DB.listFichas().catch(() => []);

      state.beneficiaries = beneficiaries;
      state.allDeliveries = allDeliveries;
      state.dayDeliveries = allDeliveries.filter((d) => d.delivery_date === state.selectedDate);
      state.fichas = fichas;
      state.almacenItems = almacenItems;
      state.almacenFreezers = almacenFreezers;
      state.almacenMovements = almacenMovements;
      state.novedades = novedades;
      state.almacenNotas = almacenNotas;
      refreshAlmacenBadge();
      refreshNovedadesBadge();
      renderCurrentView();
      if (DB.isAdmin()) refreshAdminNotificationsBadge();
    } catch (err) {
      toast(err.message || 'Error al cargar datos.');
    }
  }

  function refreshNovedadesBadge() {
    const list = state.novedades || [];
    const todayNotes = list.filter((n) => n.date === state.selectedDate);
    const count = todayNotes.length || list.length;
    const label = count > 9 ? '9+' : String(count);
    ['novedades-badge', 'roperia-badge-desktop', 'roperia-badge-mobile'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.hidden = count === 0;
      el.textContent = label;
    });
  }

  function refreshAlmacenBadge() {
    const seenKey = 'roperia_obs_almacen_seen_at_v1';
    const seenAt = localStorage.getItem(seenKey) || '';
    const moves = state.almacenMovements || [];
    const unread = seenAt
      ? moves.filter((m) => m && m.created_at && m.created_at > seenAt)
      : (moves.length ? [moves[0]] : []);
    const notesCount = (state.almacenNotas || []).length;
    const notesBadge = document.getElementById('almacen-notas-badge');
    if (notesBadge) {
      notesBadge.hidden = notesCount === 0;
      notesBadge.textContent = notesCount > 9 ? '9+' : String(notesCount);
    }
    const tabCount = notesCount + (state.view === 'almacen' ? 0 : unread.length);
    ['almacen-badge-desktop', 'almacen-badge-mobile'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.hidden = tabCount === 0;
      el.textContent = tabCount > 9 ? '9+' : String(tabCount);
    });
  }

  // =========================================================================
  // NOTIFICACIONES INMEDIATAS PARA EL ADMINISTRADOR
  // =========================================================================
  async function refreshAdminNotificationsBadge() {
    if (!DB.isAdmin()) {
      document.getElementById('admin-live-alert').hidden = true;
      return;
    }
    const users = await DB.listUsers();
    const pendingAccounts = users.filter((u) => u.role !== 'admin' && u.account_status === 'pending');
    const pendingFicha = users.filter((u) => u.role !== 'admin' && u.account_status === 'approved' && u.ficha_access_status === 'pending');
    const totalAlerts = new Set([...pendingAccounts.map((u) => u.id), ...pendingFicha.map((u) => u.id)]).size;

    ['admin-badge-desktop', 'admin-badge-menu', 'admin-badge-topdot'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.hidden = totalAlerts === 0;
      el.textContent = totalAlerts;
    });

    const banner = document.getElementById('admin-live-alert');
    const itemsWrap = document.getElementById('admin-live-alert-items');
    if (totalAlerts > 0 && state.view !== 'admin') {
      document.getElementById('admin-live-alert-text').textContent =
        `🔔 Tenés ${totalAlerts} ${totalAlerts === 1 ? 'solicitud pendiente' : 'solicitudes pendientes'} de autorización:`;

      const accRows = pendingAccounts.map((u) => `
        <div class="admin-live-card-row">
          <div>
            <strong>🆕 ${escapeHtml(u.name)}</strong> (${escapeHtml(u.email)}) desea ingresar a la aplicación
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-xs" data-live-acc-editor="${u.id}">Aceptar</button>
            <button type="button" class="btn btn-outline btn-xs" data-live-acc-reader="${u.id}">Solo Lector</button>
            <button type="button" class="btn btn-accent btn-xs" data-live-acc-reject="${u.id}">Denegar</button>
          </div>
        </div>`).join('');

      const fichaRows = pendingFicha.map((u) => `
        <div class="admin-live-card-row">
          <div>
            <strong>🔒 ${escapeHtml(u.name)}</strong> (${escapeHtml(u.email)}) solicita ingresar a Fichas
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-xs" data-live-ficha-approve="${u.id}">Aceptar</button>
            <button type="button" class="btn btn-outline btn-xs" data-live-ficha-reader="${u.id}">Solo Lector</button>
            <button type="button" class="btn btn-accent btn-xs" data-live-ficha-reject="${u.id}">Denegar</button>
          </div>
        </div>`).join('');

      itemsWrap.innerHTML = accRows + fichaRows;
      banner.hidden = false;

      itemsWrap.querySelectorAll('[data-live-acc-editor]').forEach((b) => {
        b.onclick = async () => {
          const uid = b.getAttribute('data-live-acc-editor');
          try {
            await DB.setUserAccountStatus(uid, 'approved');
            await DB.setUserModulePermissions(uid, { can_edit_roperia: true, can_edit_almacen: true });
            toast('Usuario aceptado con permisos de edición (Ropería y Almacén).', 'success');
            await refreshAdminNotificationsBadge();
            if (state.view === 'admin') await renderAdminView();
          } catch (err) { toast(err.message); }
        };
      });
      itemsWrap.querySelectorAll('[data-live-acc-reader]').forEach((b) => {
        b.onclick = async () => {
          const uid = b.getAttribute('data-live-acc-reader');
          try {
            await DB.setUserAccountStatus(uid, 'approved');
            await DB.setUserModulePermissions(uid, { can_edit_roperia: false, can_edit_almacen: false });
            toast('Usuario aceptado como Solo Lector (solo consulta, sin editar ni ver Fichas).', 'success');
            await refreshAdminNotificationsBadge();
            if (state.view === 'admin') await renderAdminView();
          } catch (err) { toast(err.message); }
        };
      });
      itemsWrap.querySelectorAll('[data-live-acc-reject]').forEach((b) => {
        b.onclick = async () => {
          try {
            await DB.deleteUserAccount(b.getAttribute('data-live-acc-reject'));
            toast('Solicitud de ingreso denegada.');
            await refreshAdminNotificationsBadge();
            if (state.view === 'admin') await renderAdminView();
          } catch (err) { toast(err.message); }
        };
      });
      itemsWrap.querySelectorAll('[data-live-ficha-approve]').forEach((b) => {
        b.onclick = async () => {
          try {
            await DB.setUserFichaAccess(b.getAttribute('data-live-ficha-approve'), 'approved');
            toast('Acceso a Fichas autorizado (Edición).', 'success');
            await refreshAdminNotificationsBadge();
            if (state.view === 'ficha') await renderFichaAdminRequestsBox();
          } catch (err) { toast(err.message); }
        };
      });
      itemsWrap.querySelectorAll('[data-live-ficha-reader]').forEach((b) => {
        b.onclick = async () => {
          try {
            await DB.setUserFichaAccess(b.getAttribute('data-live-ficha-reader'), 'reader');
            toast('Acceso a Fichas autorizado como Solo Lector.', 'success');
            await refreshAdminNotificationsBadge();
            if (state.view === 'ficha') await renderFichaAdminRequestsBox();
          } catch (err) { toast(err.message); }
        };
      });
      itemsWrap.querySelectorAll('[data-live-ficha-reject]').forEach((b) => {
        b.onclick = async () => {
          try {
            await DB.setUserFichaAccess(b.getAttribute('data-live-ficha-reject'), 'rejected');
            toast('Acceso a Fichas denegado.');
            await refreshAdminNotificationsBadge();
            if (state.view === 'ficha') await renderFichaAdminRequestsBox();
          } catch (err) { toast(err.message); }
        };
      });
    } else {
      banner.hidden = true;
      itemsWrap.innerHTML = '';
    }
  }

  // =========================================================================
  // NAVEGACIÓN
  // =========================================================================
  function switchView(viewName, pushHist = true) {
    if (viewName === 'admin' && !DB.isAdmin()) return;
    closeTopDropdown();
    if (pushHist && viewName !== state.view) {
      try { history.pushState({ view: viewName }, ''); } catch (_) {}
    }
    state.view = viewName;
    document.querySelectorAll('.view').forEach((v) => {
      const active = v.id === `view-${viewName}`;
      v.hidden = !active;
      v.classList.toggle('active', active);
    });
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === viewName);
    });
    renderCurrentView();
    if (DB.isAdmin()) refreshAdminNotificationsBadge();
  }

  function renderCurrentView() {
    if (state.view === 'entregas') renderDeliveriesView();
    if (state.view === 'padron') renderPadronView();
    if (state.view === 'ficha') renderFichaView();
    if (state.view === 'almacen') renderAlmacenView();
    if (state.view === 'manual') renderManualView();
    if (state.view === 'estadisticas') renderStatsView();
    if (state.view === 'admin') renderAdminView();
  }

  function buildLastVisitMap() {
    const map = new Map();
    for (const d of state.allDeliveries) {
      const cur = map.get(d.beneficiary_id) || { count: 0, lastDate: '' };
      cur.count += 1;
      if (!cur.lastDate || d.delivery_date > cur.lastDate) cur.lastDate = d.delivery_date;
      map.set(d.beneficiary_id, cur);
    }
    return map;
  }

  function renderAvatarHtml(person) {
    const hasPhoto = Boolean(person.photo_url);
    const inner = hasPhoto
      ? `<img src="${escapeHtml(person.photo_url)}" alt="${escapeHtml(person.full_name)}" />`
      : `<span>${escapeHtml(getInitials(person.full_name))}</span>`;
    const zoomIcon = hasPhoto ? `<span class="avatar-zoom-badge" title="Ampliar foto">🔍</span>` : '';
    return `<button type="button" class="avatar-btn" data-zoom-person="${person.id}" title="${hasPhoto ? 'Ver foto en grande' : 'Agregar foto'}">${inner}${zoomIcon}</button>`;
  }

  // =========================================================================
  // VISTA 1: JORNADA (SIN NUMERACIÓN POR FILA)
  // =========================================================================
  function setSelectedDate(iso) {
    state.selectedDate = iso;
    document.getElementById('delivery-date').value = iso;
    state.dayDeliveries = state.allDeliveries.filter((d) => d.delivery_date === iso);
    refreshNovedadesBadge();
    renderDeliveriesView();
  }

  function renderDeliveriesView() {
    document.getElementById('delivery-date').value = state.selectedDate;
    document.getElementById('date-human-label').textContent = formatHumanDate(state.selectedDate);

    const stats = PDF.computeSummary(state.dayDeliveries);
    document.getElementById('day-people-count').textContent = stats.totalDeliveries;
    document.getElementById('day-garments-count').textContent = stats.totalGarments;

    document.getElementById('day-garment-pills').innerHTML = GARMENTS.map((g) => `
      <div class="garment-stat-pill">
        ${g.svg}
        <span class="garment-stat-name">${g.label}</span>
        <span class="garment-stat-meta"><strong>${stats.totals[g.key]}</strong></span>
      </div>`).join('');

    const deliveryByPerson = new Map(state.dayDeliveries.map((d) => [d.beneficiary_id, d]));
    const lastVisitMap = buildLastVisitMap();
    const q = (document.getElementById('delivery-search').value || '').trim().toLowerCase();
    const filterVal = document.getElementById('delivery-filter').value;
    document.getElementById('btn-clear-search').hidden = !q;

    const filtered = state.beneficiaries.filter((b) => {
      const hasDel = deliveryByPerson.has(b.id);
      if (filterVal === 'pending' && hasDel) return false;
      if (filterVal === 'delivered' && !hasDel) return false;
      if (!q) return true;
      return (
        b.full_name.toLowerCase().includes(q) ||
        (b.dni || '').toLowerCase().includes(q) ||
        (b.gender || '').toLowerCase().includes(q) ||
        (b.size_top || '').toLowerCase().includes(q) ||
        (b.size_pants || '').toLowerCase().includes(q)
      );
    });

    const wrap = document.getElementById('delivery-people-wrap');

    if (state.beneficiaries.length === 0) {
      wrap.innerHTML = `
        <div class="empty-state">
          <h3>Todavía no hay personas en el listado</h3>
          <p>Tocá <strong>"+ Agregar al Padrón"</strong> para cargar una persona con su DNI, edad y foto.</p>
          <div style="margin-top:12px;">
            <button type="button" class="btn btn-primary" id="btn-empty-add-del">+ Agregar al Padrón</button>
          </div>
        </div>`;
      document.getElementById('btn-empty-add-del').onclick = () => openPersonModal(null, '');
      return;
    }

    if (!filtered.length) {
      wrap.innerHTML = `
        <div class="empty-state">
          <h3>No encontramos coincidencias</h3>
          ${q ? `<button type="button" class="btn btn-primary" id="btn-quick-add-del" style="margin-top:10px;">+ Agregar "${escapeHtml(q)}"</button>` : ''}
        </div>`;
      const qb = document.getElementById('btn-quick-add-del');
      if (qb) qb.onclick = () => openPersonModal(null, document.getElementById('delivery-search').value.trim());
      return;
    }

    const rowsHtml = filtered.map((p) => {
      const del = deliveryByPerson.get(p.id);
      const visit = lastVisitMap.get(p.id);
      const lastDateStr = visit && visit.lastDate
        ? `${formatShortAR(visit.lastDate)}${visit.lastDate === state.selectedDate ? ' <span class="today-badge">Hoy</span>' : ''}`
        : '<span class="muted-text">Sin visitas</span>';

      const delGarments = del ? GARMENTS.filter((g) => (del[g.key] || 0) > 0) : [];
      const chipsHtml = del
        ? `<div class="person-delivered-mini">${
            delGarments.length
              ? delGarments.map((g) => {
                  const sz = del.sizes_delivered && del.sizes_delivered[g.key] ? ` (${del.sizes_delivered[g.key]})` : '';
                  return `<span class="mini-garment-chip" style="background:${g.softBg};color:${g.color};">${g.svg}${g.shortLabel}${sz}${del[g.key] > 1 ? ` ×${del[g.key]}` : ''}</span>`;
                }).join('')
              : `<span class="mini-garment-chip">Sin entrega de prendas</span>`
          }</div>${del.notes ? `<div class="muted-text" style="font-size:0.78rem;margin-top:4px;">📝 ${escapeHtml(del.notes)}</div>` : ''}`
        : '';

      const obsText = (del && del.notes ? del.notes.trim() : '') || (p.notes ? p.notes.trim() : '');
      const obsFlagHtml = obsText
        ? `<span class="obs-flag-badge" title="${escapeHtml(obsText)}">📝 Observación</span>`
        : '';

      return `
        <tr class="${del ? 'row-delivered' : ''}">
          <td class="cell-avatar">${renderAvatarHtml(p)}</td>
          <td class="person-name-cell">
            <strong>${escapeHtml(p.full_name)}</strong>${obsFlagHtml}
            <div style="margin-top:2px;">${genderPillHtml(p.gender)} <small class="muted-text">· ${escapeHtml(formatPersonMeta(p))}</small></div>
            ${chipsHtml}
          </td>
          <td class="center col-num-hide-xs">${escapeHtml(p.dni || '—')}</td>
          <td class="center">${lastDateStr}</td>
          <td class="right cell-actions">
            <div class="row-actions">
              <button type="button" class="btn ${del ? 'btn-accent-outline' : 'btn-accent'} btn-sm" data-open-delivery="${p.id}">
                ${del ? 'Editar' : 'Registrar'}
              </button>
              <button type="button" class="btn btn-outline btn-sm" data-history-person="${p.id}">Historial</button>
            </div>
          </td>
        </tr>`;
    }).join('');

    wrap.innerHTML = `
      <table class="people-table">
        <thead>
          <tr>
            <th>Foto</th>
            <th>Apellido y Nombre</th>
            <th class="center col-num-hide-xs">DNI</th>
            <th class="center">Última Asistencia</th>
            <th class="right">Acciones</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;

    bindPersonTableActions(wrap);
  }

  function bindPersonTableActions(container) {
    container.querySelectorAll('[data-open-delivery]').forEach((b) => {
      b.onclick = () => openDeliveryModal(b.getAttribute('data-open-delivery'));
    });
    container.querySelectorAll('[data-history-person]').forEach((b) => {
      b.onclick = () => openHistoryModal(b.getAttribute('data-history-person'));
    });
    container.querySelectorAll('[data-zoom-person]').forEach((b) => {
      b.onclick = () => openPhotoZoom(b.getAttribute('data-zoom-person'));
    });
    container.querySelectorAll('[data-edit-person]').forEach((b) => {
      b.onclick = () => {
        const p = state.beneficiaries.find((x) => x.id === b.getAttribute('data-edit-person'));
        openPersonModal(p);
      };
    });
    container.querySelectorAll('[data-delete-person]').forEach((b) => {
      b.onclick = async () => {
        const p = state.beneficiaries.find((x) => x.id === b.getAttribute('data-delete-person'));
        if (!p) return;
        if (!confirm(`¿Eliminar a ${p.full_name} y su historial?`)) return;
        try {
          await DB.deleteBeneficiary(p.id);
          toast('Persona eliminada.');
          await loadAllData();
        } catch (err) {
          toast(err.message);
        }
      };
    });
  }

  // =========================================================================
  // VISTA 2: PADRÓN (SIN NUMERACIÓN POR FILA · TOTAL CON H / M / OTROS)
  // =========================================================================
  function renderPadronView() {
    const lastVisitMap = buildLastVisitMap();
    const deliveryByPerson = new Map(state.dayDeliveries.map((d) => [d.beneficiary_id, d]));
    const canEdit = DB.canEditRoperia();

    const q = (document.getElementById('people-search').value || '').trim().toLowerCase();
    const filterVal = document.getElementById('padron-filter').value;
    document.getElementById('btn-clear-people-search').hidden = !q;

    const filtered = state.beneficiaries.filter((b) => {
      const hasDel = deliveryByPerson.has(b.id);
      if (filterVal === 'pending' && hasDel) return false;
      if (filterVal === 'delivered' && !hasDel) return false;
      if (!q) return true;
      return (
        b.full_name.toLowerCase().includes(q) ||
        (b.dni || '').toLowerCase().includes(q) ||
        (b.gender || '').toLowerCase().includes(q) ||
        (b.size_top || '').toLowerCase().includes(q) ||
        (b.size_pants || '').toLowerCase().includes(q)
      );
    });

    const cH = filtered.filter((p) => p.gender === 'Hombre').length;
    const cM = filtered.filter((p) => p.gender === 'Mujer').length;
    const cO = filtered.filter((p) => p.gender === 'Otros').length;
    const elTot = document.getElementById('padron-stat-total');
    if (elTot) elTot.textContent = filtered.length;
    const elH = document.getElementById('padron-stat-h');
    if (elH) elH.textContent = cH;
    const elM = document.getElementById('padron-stat-m');
    if (elM) elM.textContent = cM;
    const elO = document.getElementById('padron-stat-o');
    if (elO) elO.textContent = cO;
    const oldBadge = document.getElementById('people-count-badge');
    if (oldBadge) oldBadge.textContent = `Total en Padrón: ${filtered.length} (${cH} Hombres · ${cM} Mujeres · ${cO} Otros)`;

    const wrap = document.getElementById('people-list-wrap');
    if (state.beneficiaries.length === 0) {
      wrap.innerHTML = `
        <div class="empty-state">
          <h3>Todavía no hay personas cargadas</h3>
          <p>Tocá <strong>"+ Agregar al Padrón"</strong> para empezar.</p>
          <div style="margin-top:12px;">
            <button type="button" class="btn btn-primary" id="btn-padron-empty-add">+ Agregar al Padrón</button>
          </div>
        </div>`;
      document.getElementById('btn-padron-empty-add').onclick = () => openPersonModal(null, '');
      return;
    }

    if (!filtered.length) {
      wrap.innerHTML = `
        <div class="empty-state">
          <h3>No se encontraron coincidencias</h3>
          ${q ? `<button type="button" class="btn btn-primary" id="btn-quick-add-padron" style="margin-top:10px;">+ Agregar "${escapeHtml(q)}"</button>` : ''}
        </div>`;
      const qb = document.getElementById('btn-quick-add-padron');
      if (qb) qb.onclick = () => openPersonModal(null, document.getElementById('people-search').value.trim());
      return;
    }

    const rowsHtml = filtered.map((p) => {
      const del = deliveryByPerson.get(p.id);
      const visit = lastVisitMap.get(p.id);
      const lastDateStr = visit && visit.lastDate
        ? `${formatShortAR(visit.lastDate)}${visit.lastDate === state.selectedDate ? ' <span class="today-badge">Hoy</span>' : ''}`
        : '<span class="muted-text">Sin visitas</span>';

      return `
        <tr class="${del ? 'row-delivered' : ''}">
          <td class="cell-avatar">${renderAvatarHtml(p)}</td>
          <td class="person-name-cell">
            <strong>${escapeHtml(p.full_name)}</strong>
            <div style="margin-top:2px;">${genderPillHtml(p.gender)} <small class="muted-text">· ${escapeHtml(formatPersonMeta(p))}</small></div>
          </td>
          <td class="center col-num-hide-xs">${escapeHtml(p.dni || '—')}</td>
          <td class="center">${lastDateStr}</td>
          <td class="right cell-actions">
            <div class="row-actions">
              <button type="button" class="btn btn-outline btn-xs" data-edit-person="${p.id}">Editar</button>
              <button type="button" class="btn btn-outline btn-xs" data-history-person="${p.id}">Historial</button>
              ${canEdit ? `<button type="button" class="btn btn-danger-outline btn-xs" data-delete-person="${p.id}">Eliminar</button>` : ''}
            </div>
          </td>
        </tr>`;
    }).join('');

    wrap.innerHTML = `
      <table class="people-table">
        <thead>
          <tr>
            <th>Foto</th>
            <th>Apellido y Nombre</th>
            <th class="center col-num-hide-xs">DNI</th>
            <th class="center">Última Asistencia</th>
            <th class="right">Acciones</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;

    bindPersonTableActions(wrap);
  }

  // =========================================================================
  // VISTA 3: FICHAS CONFIDENCIALES + ESTADÍSTICAS SOCIALES INTERNAS
  // =========================================================================
  async function renderFichaView() {
    const gatePanel = document.getElementById('ficha-gate-panel');
    const mainPanel = document.getElementById('ficha-main-panel');

    if (DB.isFichaUnlocked()) {
      gatePanel.hidden = true;
      mainPanel.hidden = false;
      const ro = DB.isFichaReadOnly();
      document.getElementById('btn-toggle-ficha-form').hidden = ro;
      if (ro) document.getElementById('ficha-form-card').hidden = true;
      renderFichaStatsAndCards();
      if (DB.isAdmin()) renderFichaAdminRequestsBox();
      return;
    }

    gatePanel.hidden = false;
    mainPanel.hidden = true;

    const setupForm = document.getElementById('ficha-setup-form');
    const unlockForm = document.getElementById('ficha-unlock-form');
    const pendingBox = document.getElementById('ficha-pending-box');
    const titleEl = document.getElementById('ficha-gate-title');
    const descEl = document.getElementById('ficha-gate-desc');
    const setupBtn = document.getElementById('btn-ficha-setup-submit');

    setupForm.hidden = true;
    unlockForm.hidden = true;
    pendingBox.hidden = true;
    document.getElementById('ficha-setup-error').hidden = true;
    document.getElementById('ficha-unlock-error').hidden = true;

    const rec = await DB.getCurrentUserRecord();
    const admin = DB.isAdmin();
    const status = rec ? rec.ficha_access_status : 'none';
    const hasPass = Boolean(rec && rec.ficha_pass_hash);

    if (admin) {
      if (!hasPass) {
        titleEl.textContent = 'Configurá tu contraseña de Fichas';
        descEl.textContent = 'Como Administrador tenés acceso autorizado. Elegí una contraseña distinta a la de ingreso a la app para proteger las fichas confidenciales.';
        setupBtn.textContent = 'GUARDAR CONTRASEÑA E INGRESAR';
        setupForm.hidden = false;
      } else {
        titleEl.textContent = 'Ingresar a Fichas (Confidencial)';
        descEl.textContent = 'Ingresá tu contraseña exclusiva de Fichas para ver y editar la información confidencial.';
        unlockForm.hidden = false;
      }
      return;
    }

    if ((status === 'approved' || status === 'reader') && hasPass) {
      titleEl.textContent = 'Ingresar a Fichas (Confidencial)';
      descEl.textContent = status === 'reader'
        ? 'Tu acceso fue autorizado como Solo Lector. Ingresá tu contraseña exclusiva de Fichas.'
        : 'Tu acceso fue autorizado por el Administrador. Ingresá tu contraseña exclusiva de Fichas.';
      unlockForm.hidden = false;
    } else if ((status === 'approved' || status === 'reader') && !hasPass) {
      titleEl.textContent = 'Creá tu contraseña de Fichas';
      descEl.textContent = 'El Administrador ya autorizó tu acceso. Definí una contraseña distinta a tu clave de ingreso.';
      setupBtn.textContent = 'GUARDAR CONTRASEÑA';
      setupForm.hidden = false;
    } else if (status === 'pending') {
      titleEl.textContent = 'Autorización pendiente del Administrador';
      descEl.textContent = 'Esta sección contiene información confidencial y requiere autorización única del Administrador.';
      pendingBox.hidden = false;
    } else if (status === 'rejected') {
      titleEl.textContent = 'Acceso no autorizado';
      descEl.textContent = 'Tu solicitud no fue autorizada por el Administrador. Si necesitás volver a solicitarlo, completá abajo.';
      setupBtn.textContent = 'Volver a solicitar autorización';
      setupForm.hidden = false;
    } else {
      titleEl.textContent = 'Sección Confidencial — Fichas';
      descEl.textContent = 'Creá una contraseña distinta a tu clave de la app para solicitar la autorización al Administrador.';
      setupBtn.textContent = 'SOLICITAR AUTORIZACIÓN AL ADMINISTRADOR';
      setupForm.hidden = false;
    }
  }

  async function renderFichaAdminRequestsBox() {
    const box = document.getElementById('ficha-admin-requests-box');
    const listEl = document.getElementById('ficha-admin-requests-list');
    if (!DB.isAdmin()) { box.hidden = true; return; }

    const users = await DB.listUsers();
    const pending = users.filter((u) => u.role !== 'admin' && u.ficha_access_status === 'pending');
    if (!pending.length) {
      box.hidden = true;
      return;
    }

    box.hidden = false;
    listEl.innerHTML = pending.map((u) => `
      <div class="admin-user-row">
        <div>
          <strong>${escapeHtml(u.name)}</strong> solicita autorización para ingresar a Fichas
          <div class="muted-text" style="margin:0;font-size:0.8rem;">${escapeHtml(u.email)}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" data-ficha-inline-accept="${u.id}">Aceptar</button>
          <button type="button" class="btn btn-outline btn-sm" data-ficha-inline-reader="${u.id}">Solo Lector</button>
          <button type="button" class="btn btn-accent btn-sm" data-ficha-inline-deny="${u.id}">Denegar</button>
        </div>
      </div>`).join('');

    listEl.querySelectorAll('[data-ficha-inline-accept]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DB.setUserFichaAccess(btn.getAttribute('data-ficha-inline-accept'), 'approved');
          toast('Acceso autorizado para siempre (Edición).', 'success');
          await renderFichaAdminRequestsBox();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    listEl.querySelectorAll('[data-ficha-inline-reader]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DB.setUserFichaAccess(btn.getAttribute('data-ficha-inline-reader'), 'reader');
          toast('Acceso autorizado como Solo Lector en Fichas.', 'success');
          await renderFichaAdminRequestsBox();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    listEl.querySelectorAll('[data-ficha-inline-deny]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DB.setUserFichaAccess(btn.getAttribute('data-ficha-inline-deny'), 'rejected');
          toast('Acceso denegado.');
          await renderFichaAdminRequestsBox();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
  }

  function renderTopCategoriesChart(containerId, items, color) {
    const counts = new Map();
    items.forEach((raw) => {
      const txt = String(raw || '').trim();
      if (!txt) return;
      const key = txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const wrap = document.getElementById(containerId);
    if (!sorted.length) {
      wrap.innerHTML = '<p class="muted-text" style="margin:0;font-size:0.84rem;">Aún sin datos cargados en este campo.</p>';
      return;
    }
    const maxV = Math.max(1, sorted[0][1]);
    wrap.innerHTML = sorted.map(([lbl, cnt]) => {
      const pct = Math.round((cnt / maxV) * 100);
      return `
        <div class="hbar-row">
          <span class="hbar-label"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(lbl)}</span></span>
          <div class="hbar-track"><div class="hbar-fill" style="width:${pct}%;background:${color};"></div></div>
          <span class="hbar-val">${cnt}</span>
        </div>`;
    }).join('');
  }

  function renderFichaSocialCharts(allFichas) {
    // 1. Estado de Documentación (DNI) con porcentajes exactos
    const totalF = allFichas.length;
    const dniCounts = { 'Tiene DNI': 0, 'Sin DNI': 0, 'En trámite': 0, 'Perdido': 0, 'Sin relevar': 0 };
    allFichas.forEach((f) => {
      const st = f.dni_status || (f.dni ? 'Tiene DNI' : 'Sin relevar');
      if (dniCounts[st] !== undefined) dniCounts[st] += 1;
      else dniCounts['Sin relevar'] += 1;
    });
    const dniRows = [
      ['Tiene DNI', '#16804d'],
      ['En trámite', '#3B6FD8'],
      ['Sin DNI', '#c6534c'],
      ['Perdido', '#D97736'],
      ['Sin relevar', '#8E99AD']
    ];
    document.getElementById('ficha-chart-dni').innerHTML = dniRows.map(([lbl, col]) => {
      const v = dniCounts[lbl] || 0;
      const pct = totalF ? Math.round((v / totalF) * 100) : 0;
      return `
        <div class="hbar-row">
          <span class="hbar-label"><span>${lbl}</span></span>
          <div class="hbar-track"><div class="hbar-fill" style="width:${pct}%;background:${col};"></div></div>
          <span class="hbar-val" style="min-width:74px;">${v} (${pct}%)</span>
        </div>`;
    }).join('');

    const ageMap = { '18 a 30 años': 0, '31 a 45 años': 0, '46 a 60 años': 0, 'Mayores (+60)': 0, 'Sin dato': 0 };
    allFichas.forEach((f) => {
      const b = PDF.getAgeBucket(f.age);
      ageMap[b] = (ageMap[b] || 0) + 1;
    });
    const ageRows = [
      ['18 a 30 años', '#3B6FD8'],
      ['31 a 45 años', '#5B63C6'],
      ['46 a 60 años', '#D97736'],
      ['Mayores (+60)', '#C94A43'],
      ['Sin dato', '#9CA3AF']
    ];
    const maxA = Math.max(1, ...ageRows.map(([k]) => ageMap[k] || 0));
    document.getElementById('ficha-chart-ages').innerHTML = ageRows.map(([lbl, col]) => {
      const v = ageMap[lbl] || 0;
      return `
        <div class="hbar-row">
          <span class="hbar-label"><span>${lbl}</span></span>
          <div class="hbar-track"><div class="hbar-fill" style="width:${Math.round((v / maxA) * 100)}%;background:${col};"></div></div>
          <span class="hbar-val">${v}</span>
        </div>`;
    }).join('');

    renderTopCategoriesChart('ficha-chart-trades', allFichas.map((f) => f.trade), '#2D8F6F');
    renderTopCategoriesChart('ficha-chart-edu', allFichas.map((f) => f.education), '#5B63C6');
    renderTopCategoriesChart('ficha-chart-inst', allFichas.map((f) => f.institutions), '#D97736');
  }

  function renderFichaStatsAndCards() {
    const all = state.fichas;
    const countH = all.filter((f) => f.gender === 'Hombre').length;
    const countM = all.filter((f) => f.gender === 'Mujer').length;
    const countO = all.filter((f) => f.gender === 'Otros').length;
    const countComplete = all.filter((f) => Boolean(f.photo_url && String(f.dni || '').trim())).length;

    document.getElementById('ficha-stat-total').textContent = all.length;
    document.getElementById('ficha-stat-h').textContent = countH;
    document.getElementById('ficha-stat-m').textContent = countM;
    document.getElementById('ficha-stat-o').textContent = countO;
    document.getElementById('ficha-stat-complete').textContent = countComplete;

    // Siempre renderizar estadísticas sociales debajo de las tarjetas de Fichas
    renderFichaSocialCharts(all);

    const q = (document.getElementById('ficha-search').value || '').trim().toLowerCase();
    document.getElementById('btn-clear-ficha-search').hidden = !q;

    const filtered = all.filter((ficha) => {
      if (!q) return true;
      return (
        ficha.full_name.toLowerCase().includes(q) ||
        `${ficha.first_name} ${ficha.last_name}`.toLowerCase().includes(q) ||
        (ficha.dni || '').toLowerCase().includes(q)
      );
    });

    document.getElementById('ficha-count-badge').textContent =
      `${filtered.length} ${filtered.length === 1 ? 'ficha' : 'fichas'}`;

    const grid = document.getElementById('ficha-cards-grid');
    const expandWrap = document.getElementById('ficha-expand-wrap');
    const expandBtn = document.getElementById('btn-toggle-ficha-expand');
    const collapseTopWrap = document.getElementById('ficha-collapse-top-wrap');
    if (!filtered.length) {
      expandWrap.hidden = true;
      collapseTopWrap.hidden = true;
      grid.innerHTML = `
        <div class="card empty-state" style="grid-column:1 / -1;">
          <h3>${all.length ? 'No encontramos fichas con ese nombre o DNI' : 'Todavía no hay fichas cargadas'}</h3>
          <p>${all.length ? 'Probá con otro apellido o número de DNI.' : 'Tocá "+ Cargar Ficha" para comenzar.'}</p>
        </div>`;
      return;
    }

    const PREVIEW_LIMIT = 2;
    const isCollapsed = !q && !state.fichasExpanded && filtered.length > PREVIEW_LIMIT;
    const visibleList = isCollapsed ? filtered.slice(0, PREVIEW_LIMIT) : filtered;

    if (!q && filtered.length > PREVIEW_LIMIT) {
      if (state.fichasExpanded) {
        collapseTopWrap.hidden = false;
        expandWrap.hidden = false;
        expandBtn.className = 'btn btn-accent btn-block';
        expandBtn.textContent = '▲ Contraer listado de fichas';
      } else {
        collapseTopWrap.hidden = true;
        expandWrap.hidden = false;
        expandBtn.className = 'btn btn-primary btn-block';
        expandBtn.textContent = `▼ Desplegar todas las fichas (${filtered.length})`;
      }
    } else {
      collapseTopWrap.hidden = true;
      expandWrap.hidden = true;
    }

    grid.innerHTML = visibleList.map((ficha) => {
      const hasPhoto = Boolean(ficha.photo_url);
      const isComplete = Boolean(hasPhoto && String(ficha.dni || '').trim());
      const photoInner = hasPhoto
        ? `<img src="${escapeHtml(ficha.photo_url)}" alt="${escapeHtml(ficha.full_name)}" />`
        : `<span>${escapeHtml(getInitials(ficha.full_name))}</span>`;
      const zoomBadge = hasPhoto ? `<span class="avatar-zoom-badge" title="Foto cargada">🔍</span>` : '';
      const completeCheck = isComplete
        ? `<span class="ficha-complete-check" title="Ficha completa">✓</span>`
        : '';
      return `
        <div class="ficha-card ${isComplete ? 'ficha-card--complete' : ''}" data-open-ficha="${ficha.id}" role="button" tabindex="0">
          <div class="ficha-card-photo" style="position:relative;overflow:visible;">
            <div style="width:100%;height:100%;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;">${photoInner}</div>
            ${zoomBadge}
          </div>
          <div class="ficha-card-info" style="padding-right:0;">
            <strong>${escapeHtml(ficha.full_name)}</strong>
            <div class="ficha-card-dni">DNI: ${escapeHtml(ficha.dni || 'Sin cargar')}${ficha.age !== '' ? ` · ${ficha.age} años` : ''}</div>
          </div>
          ${completeCheck}
        </div>`;
    }).join('');

    grid.querySelectorAll('[data-open-ficha]').forEach((card) => {
      card.onclick = () => openFichaDetailModal(card.getAttribute('data-open-ficha'));
    });
  }

  function setFichaPhotoPreview(dataUrl) {
    document.getElementById('ficha-photo-data').value = dataUrl || '';
    const box = document.getElementById('ficha-photo-preview');
    const rmBtn = document.getElementById('btn-ficha-remove-photo');
    if (dataUrl) {
      box.innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="Foto" />`;
      rmBtn.hidden = false;
    } else {
      box.innerHTML = `<span class="photo-placeholder-txt">Sin foto</span>`;
      rmBtn.hidden = true;
    }
  }

  function renderFichaAttachmentsList() {
    const wrap = document.getElementById('ficha-attachments-list');
    if (!state.fichaAttachments.length) { wrap.innerHTML = ''; return; }
    wrap.innerHTML = state.fichaAttachments.map((att, idx) => `
      <span class="attachment-chip">
        <span>📄</span>
        <a href="${att.dataUrl}" download="${escapeHtml(att.name)}" target="_blank">${escapeHtml(att.name)}</a>
        <button type="button" class="attachment-remove" data-rm-att="${idx}" aria-label="Quitar">×</button>
      </span>`).join('');

    wrap.querySelectorAll('[data-rm-att]').forEach((btn) => {
      btn.onclick = () => {
        state.fichaAttachments.splice(Number(btn.getAttribute('data-rm-att')), 1);
        renderFichaAttachmentsList();
      };
    });
  }

  function resetFichaForm() {
    document.getElementById('ficha-id').value = '';
    document.getElementById('ficha-form-title').textContent = 'Nueva Ficha Personal';
    document.getElementById('btn-save-ficha').textContent = 'GUARDAR FICHA';
    document.getElementById('ficha-form').reset();
    setFichaPhotoPreview('');
    state.fichaAttachments = [];
    renderFichaAttachmentsList();
  }

  function loadFichaIntoForm(ficha) {
    document.getElementById('ficha-form-card').hidden = false;
    document.getElementById('btn-toggle-ficha-form').textContent = 'Ocultar formulario';
    document.getElementById('ficha-id').value = ficha.id;
    document.getElementById('ficha-form-title').textContent = `Editando Ficha: ${ficha.full_name}`;
    document.getElementById('btn-save-ficha').textContent = 'ACTUALIZAR FICHA';

    document.getElementById('ficha-firstname').value = ficha.first_name || '';
    document.getElementById('ficha-lastname').value = ficha.last_name || '';
    document.getElementById('ficha-gender').value = ficha.gender || 'Hombre';
    document.getElementById('ficha-age').value = ficha.age !== '' ? ficha.age : '';
    document.getElementById('ficha-dni').value = ficha.dni || '';
    document.getElementById('ficha-dni-status').value = ficha.dni_status || (ficha.dni ? 'Tiene DNI' : '');
    document.getElementById('ficha-cuil').value = ficha.cuil || '';
    document.getElementById('ficha-phone').value = ficha.phone || '';
    document.getElementById('ficha-birthdate').value = ficha.birth_date || '';
    document.getElementById('ficha-birthplace').value = ficha.birth_place || '';
    document.getElementById('ficha-location').value = ficha.current_location || '';
    document.getElementById('ficha-ref-address').value = ficha.reference_address || '';
    document.getElementById('ficha-family').value = ficha.family_group || '';
    document.getElementById('ficha-family-phone').value = ficha.family_phone || '';
    document.getElementById('ficha-health').value = ficha.health || '';
    document.getElementById('ficha-education').value = ficha.education || '';
    document.getElementById('ficha-trade').value = ficha.trade || '';
    document.getElementById('ficha-jobs').value = ficha.jobs || '';
    document.getElementById('ficha-institutions').value = ficha.institutions || '';
    document.getElementById('ficha-observations').value = ficha.observations || '';
    setFichaPhotoPreview(ficha.photo_url || '');
    state.fichaAttachments = Array.isArray(ficha.attachments) ? ficha.attachments.map((x) => Object.assign({}, x)) : [];
    renderFichaAttachmentsList();
    document.getElementById('ficha-form-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function openFichaDetailModal(fichaId) {
    const idx = state.fichas.findIndex((f) => f.id === fichaId);
    if (idx === -1) return;
    const f = state.fichas[idx];
    state.activeFichaDetailId = f.id;

    const av = document.getElementById('ficha-detail-avatar');
    av.innerHTML = f.photo_url ? `<img src="${escapeHtml(f.photo_url)}" alt="" />` : escapeHtml(getInitials(f.full_name));
    document.getElementById('ficha-detail-num').textContent = 'Ficha Personal Confidencial';
    document.getElementById('ficha-detail-name').textContent = f.full_name;
    document.getElementById('ficha-detail-dni').textContent = `DNI: ${f.dni || 'Sin cargar'} · ${f.gender}${f.age !== '' ? ` · ${f.age} años` : ''}`;
    document.getElementById('btn-delete-ficha').hidden = !DB.isAdmin();
    document.getElementById('btn-edit-ficha').hidden = DB.isFichaReadOnly();

    const fieldRow = (label, val, full = false) => `
      <div class="ficha-detail-item ${full ? 'ficha-detail-item--full' : ''}">
        <span>${label}</span>
        <strong>${escapeHtml(val || '—')}</strong>
      </div>`;

    const docsHtml = (f.attachments && f.attachments.length)
      ? `<div class="ficha-detail-item ficha-detail-item--full">
           <span>Documentación adjunta (${f.attachments.length})</span>
           <div class="attachments-list" style="margin-top:6px;">
             ${f.attachments.map((att) => `
               <span class="attachment-chip">
                 <span>📄</span>
                 <a href="${att.dataUrl}" download="${escapeHtml(att.name)}" target="_blank">${escapeHtml(att.name)}</a>
               </span>`).join('')}
           </div>
         </div>`
      : fieldRow('Documentación adjunta', 'Sin archivos adjuntos', true);

    const dniStatusTxt = f.dni_status || (f.dni ? 'Tiene DNI' : 'Sin relevar');
    document.getElementById('ficha-detail-body').innerHTML = `
      <div class="ficha-detail-grid">
        ${fieldRow('Nombre y Apellido', f.full_name)}
        ${fieldRow('Género / Edad', `${f.gender}${f.age !== '' ? ` · ${f.age} años` : ''}`)}
        ${fieldRow('DNI N°', f.dni)}
        ${fieldRow('Estado del DNI', dniStatusTxt)}
        ${fieldRow('CUIL', f.cuil)}
        ${fieldRow('Teléfono celular', f.phone)}
        ${fieldRow('Fecha de nacimiento', f.birth_date ? formatShortAR(f.birth_date) : '—')}
        ${fieldRow('Lugar de nacimiento', f.birth_place)}
        ${fieldRow('Lugar donde se encuentra', f.current_location)}
        ${fieldRow('Dirección de referencia', f.reference_address)}
        ${fieldRow('Grupo Familiar', f.family_group)}
        ${fieldRow('Teléfono de familiar o contacto', f.family_phone)}
        ${fieldRow('Salud', f.health)}
        ${fieldRow('Estudios', f.education)}
        ${fieldRow('Oficio', f.trade)}
        ${fieldRow('Trabajos', f.jobs)}
        ${fieldRow('Fundaciones o Instituciones que asiste', f.institutions)}
        ${docsHtml}
        ${fieldRow('Observaciones', f.observations, true)}
      </div>`;

    openModal('modal-ficha-detail');
  }

  // =========================================================================
  // VISTA 4: MANUAL (BUSCADOR DE INSTRUCCIONES + TAPA + ANEXOS INDIVIDUALES)
  // =========================================================================
  async function extractPdfTextPages(buffer) {
    if (!window.pdfjsLib || !buffer) return [];
    try {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
      const pdfDoc = await window.pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise;
      const pages = [];
      for (let i = 1; i <= pdfDoc.numPages; i++) {
        const page = await pdfDoc.getPage(i);
        const tc = await page.getTextContent();
        const text = tc.items.map((it) => it.str || '').join(' ').replace(/\s+/g, ' ').trim();
        pages.push({ pageNum: i, text });
      }
      return pages;
    } catch (_) {
      return [];
    }
  }

  async function rebuildManualSearchIndex() {
    const idx = [];
    if (state.manualRecord && state.manualRecord.buffer) {
      const title = state.manualRecord.title || String(state.manualRecord.name || 'Manual').replace(/\.pdf$/i, '');
      const pages = await extractPdfTextPages(state.manualRecord.buffer);
      idx.push({
        docId: 'manual',
        kicker: 'Manual de la Fundación',
        title,
        filename: state.manualRecord.name || 'Manual.pdf',
        buffer: state.manualRecord.buffer,
        pages
      });
    }
    for (const ax of state.anexosList) {
      if (!ax.buffer) continue;
      const pages = await extractPdfTextPages(ax.buffer);
      idx.push({
        docId: ax.id,
        kicker: 'Anexo del Manual',
        title: ax.title,
        filename: ax.name || `${ax.title}.pdf`,
        buffer: ax.buffer,
        pages
      });
    }
    state.manualSearchIndex = idx;
    runManualKeywordSearch();
  }

  function runManualKeywordSearch() {
    const inp = document.getElementById('manual-keyword-search');
    const clearBtn = document.getElementById('btn-clear-manual-search');
    const statusEl = document.getElementById('manual-search-status');
    const resultsEl = document.getElementById('manual-search-results');
    const rawQ = (inp ? inp.value : '').trim();
    clearBtn.hidden = !rawQ;

    if (!rawQ) {
      resultsEl.hidden = true;
      resultsEl.innerHTML = '';
      const totalDocs = (state.manualRecord ? 1 : 0) + state.anexosList.length;
      statusEl.textContent = totalDocs
        ? `Listo para buscar palabras clave en ${totalDocs} documento(s) cargado(s).`
        : 'Subí el Manual o Anexos en PDF para buscar instrucciones por palabra clave.';
      return;
    }

    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const qNorm = norm(rawQ);
    const hits = [];

    for (const doc of state.manualSearchIndex) {
      // Coincidencia por título
      if (norm(doc.title).includes(qNorm) && !doc.pages.length) {
        hits.push({ doc, pageNum: 1, snippet: `Coincidencia en el título: ${doc.title}` });
      }
      for (const pg of doc.pages) {
        const textNorm = norm(pg.text);
        const pos = textNorm.indexOf(qNorm);
        if (pos >= 0) {
          const start = Math.max(0, pos - 55);
          const end = Math.min(pg.text.length, pos + rawQ.length + 85);
          const excerpt = (start > 0 ? '…' : '') + pg.text.slice(start, end) + (end < pg.text.length ? '…' : '');
          hits.push({ doc, pageNum: pg.pageNum, snippet: excerpt });
        }
      }
    }

    if (!hits.length) {
      statusEl.textContent = `No se encontraron instrucciones con "${rawQ}".`;
      resultsEl.hidden = true;
      resultsEl.innerHTML = '';
      return;
    }

    statusEl.textContent = `Encontramos ${hits.length} coincidencia(s) para "${rawQ}". Tocá un resultado para ir directo a esa página:`;
    resultsEl.hidden = false;
    const safeRegex = new RegExp(`(${rawQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig');

    resultsEl.innerHTML = hits.slice(0, 20).map((h, i) => {
      const highlighted = escapeHtml(h.snippet).replace(safeRegex, '<mark>$1</mark>');
      return `
        <div class="manual-hit-row" data-hit-idx="${i}" role="button" tabindex="0">
          <div class="manual-hit-head">
            <span>📄 ${escapeHtml(h.doc.title)}</span>
            <span>Página ${h.pageNum} →</span>
          </div>
          <div class="manual-hit-snippet">${highlighted}</div>
        </div>`;
    }).join('');

    resultsEl.querySelectorAll('[data-hit-idx]').forEach((row) => {
      row.onclick = () => {
        const hit = hits[Number(row.getAttribute('data-hit-idx'))];
        if (hit) {
          openPdfReaderModal({
            title: hit.doc.title,
            filename: hit.doc.filename,
            buffer: hit.doc.buffer,
            kicker: hit.doc.kicker,
            targetPage: hit.pageNum
          });
        }
      };
    });
  }

  let activeReaderPayload = null;
  let activeReaderRotation = 0;

  async function renderPdfPagesInto(container, iframeEl, buffer, scale = 1.5, targetPage = 1, extraRotation = 0) {
    if (window.pdfjsLib) {
      try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
        const pdfDoc = await window.pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise;
        container.innerHTML = '';
        container.hidden = false;
        container.classList.toggle('is-rotated', extraRotation !== 0);
        iframeEl.hidden = true;
        let targetEl = null;
        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          const page = await pdfDoc.getPage(pageNum);
          const baseRot = page.rotate || 0;
          const vp = page.getViewport({ scale, rotation: (baseRot + extraRotation) % 360 });
          const item = document.createElement('div');
          item.className = 'manual-page-item';
          const c = document.createElement('canvas');
          c.width = vp.width;
          c.height = vp.height;
          const cap = document.createElement('div');
          cap.className = 'manual-page-caption';
          cap.textContent = `Página ${pageNum} de ${pdfDoc.numPages}`;
          item.appendChild(c);
          item.appendChild(cap);
          container.appendChild(item);
          if (pageNum === targetPage) targetEl = item;
          await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        }
        if (targetEl && targetPage > 1) {
          setTimeout(() => targetEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }), 80);
        }
        return pdfDoc.numPages;
      } catch (_) {}
    }
    container.hidden = true;
    iframeEl.hidden = false;
    return 0;
  }

  async function openPdfReaderModal({ title, filename, buffer, kicker = 'Anexo · Vista horizontal', targetPage = 1 }) {
    if (activeReaderBlobUrl) {
      URL.revokeObjectURL(activeReaderBlobUrl);
      activeReaderBlobUrl = '';
    }
    activeReaderPayload = { title, filename, buffer, kicker, targetPage };
    activeReaderRotation = 0;
    const blob = new Blob([buffer], { type: 'application/pdf' });
    activeReaderBlobUrl = URL.createObjectURL(blob);
    const sizeKb = Math.max(1, Math.round(buffer.byteLength / 1024));

    document.getElementById('pdf-reader-kicker').textContent = kicker;
    document.getElementById('pdf-reader-title').textContent = title || filename;
    document.getElementById('pdf-reader-meta').textContent = `Cargando páginas... (${sizeKb} KB)`;
    const dl = document.getElementById('btn-pdf-reader-download');
    dl.href = activeReaderBlobUrl;
    dl.download = filename || 'Documento.pdf';

    const pagesWrap = document.getElementById('pdf-reader-pages');
    const iframeEl = document.getElementById('pdf-reader-iframe');
    iframeEl.src = activeReaderBlobUrl;
    pagesWrap.innerHTML = '<p class="muted-text" style="padding:24px;">Abriendo PDF...</p>';
    pagesWrap.hidden = false;
    iframeEl.hidden = true;

    openModal('modal-pdf-reader');
    const totalPages = await renderPdfPagesInto(pagesWrap, iframeEl, buffer, 1.55, targetPage, activeReaderRotation);
    document.getElementById('pdf-reader-meta').textContent = totalPages
      ? `${totalPages} páginas · ${sizeKb} KB`
      : `PDF · ${sizeKb} KB`;
  }

  function renderVideosGrid(videos) {
    const admin = DB.isAdmin();
    const grid = document.getElementById('videos-list-grid');
    if (!grid) return;
    if (!videos || !videos.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1 / -1;padding:18px;">
        <p style="margin:0;">Todavía no hay videos cargados.${admin ? ' Tocá "+ Agregar Video" para subir una portada horizontal y su link de Google Drive.' : ''}</p>
      </div>`;
      return;
    }
    grid.innerHTML = videos.map((v) => `
      <div class="video-card">
        <a href="${escapeHtml(v.link_url)}" target="_blank" rel="noopener noreferrer" class="video-thumb-wrap" style="text-decoration:none;">
          ${v.thumb_url
            ? `<img src="${escapeHtml(v.thumb_url)}" alt="${escapeHtml(v.title)}" />`
            : `<span style="font-size:2.4rem;">🎬</span>`}
          <span class="video-play-badge">▶</span>
        </a>
        <div class="video-card-body">
          <div class="video-card-title">${escapeHtml(v.title)}</div>
          <div class="video-card-actions">
            <a href="${escapeHtml(v.link_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="flex:1;text-decoration:none;">
              🔗 Link de descarga (Drive)
            </a>
            ${admin ? `<button type="button" class="btn btn-danger-outline btn-xs" data-del-video="${v.id}">Eliminar</button>` : ''}
          </div>
        </div>
      </div>`).join('');

    grid.querySelectorAll('[data-del-video]').forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm('¿Eliminar este video de la lista?')) return;
        try {
          await DB.deleteFoundationVideo(btn.getAttribute('data-del-video'));
          toast('Video eliminado.');
          await renderManualView();
        } catch (err) { toast(err.message); }
      };
    });
  }

  async function renderManualView() {
    const admin = DB.isAdmin();
    const emptyEl = document.getElementById('manual-empty-state');
    const loadedEl = document.getElementById('manual-loaded-wrap');
    const delBtn = document.getElementById('btn-delete-manual');

    const [rec, anexos, videos] = await Promise.all([
      DB.getManualPDF(),
      DB.listManualAnexos(),
      DB.listFoundationVideos()
    ]);
    state.manualRecord = rec;
    state.anexosList = anexos;
    renderVideosGrid(videos);

    if (activeManualBlobUrl) {
      URL.revokeObjectURL(activeManualBlobUrl);
      activeManualBlobUrl = '';
    }

    if (!rec || !rec.buffer) {
      emptyEl.hidden = false;
      loadedEl.hidden = true;
      delBtn.hidden = true;
    } else {
      const blob = new Blob([rec.buffer], { type: 'application/pdf' });
      activeManualBlobUrl = URL.createObjectURL(blob);
      const sizeKb = Math.max(1, Math.round((rec.size || rec.buffer.byteLength) / 1024));
      const when = rec.updated_at ? new Date(rec.updated_at).toLocaleDateString('es-AR') : '';
      const displayTitle = rec.title || String(rec.name || 'Manual de la Fundación').replace(/\.pdf$/i, '');

      document.getElementById('manual-file-name').textContent = displayTitle;
      document.getElementById('manual-file-meta').textContent = `Formato PDF · ${sizeKb} KB${when ? ` · Actualizado el ${when}` : ''}`;
      const dlLink = document.getElementById('btn-download-manual');
      dlLink.href = activeManualBlobUrl;
      dlLink.download = rec.name || 'Manual_Obra_Banadores.pdf';

      emptyEl.hidden = true;
      loadedEl.hidden = false;
      delBtn.hidden = !admin;

      const coverFrame = document.getElementById('manual-cover-frame');
      const pagesWrap = document.getElementById('manual-pages-scroll');
      const iframeEl = document.getElementById('manual-pdf-frame');
      pagesWrap.hidden = true;
      iframeEl.hidden = true;

      if (window.pdfjsLib) {
        try {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
          const pdfDoc = await window.pdfjsLib.getDocument({ data: new Uint8Array(rec.buffer.slice(0)) }).promise;
          document.getElementById('manual-file-meta').textContent =
            `Formato PDF · ${pdfDoc.numPages} páginas · ${sizeKb} KB${when ? ` · Actualizado el ${when}` : ''}`;
          const p1 = await pdfDoc.getPage(1);
          const vp1 = p1.getViewport({ scale: 0.9 });
          const coverCanvas = document.getElementById('manual-cover-canvas');
          coverCanvas.width = vp1.width;
          coverCanvas.height = vp1.height;
          await p1.render({ canvasContext: coverCanvas.getContext('2d'), viewport: vp1 }).promise;
          coverFrame.hidden = false;
        } catch (_) {
          coverFrame.hidden = true;
        }
      } else {
        coverFrame.hidden = true;
      }
    }

    // Renderizar Anexos individuales debajo
    const anexosEl = document.getElementById('anexos-list');
    if (!anexos.length) {
      anexosEl.innerHTML = `<p class="muted-text" style="margin:0;">${admin ? 'Todavía no agregaste anexos. Tocá "+ Agregar Anexo PDF" para subir anexos como Servicio de Merienda.' : 'Todavía no hay anexos cargados.'}</p>`;
      rebuildManualSearchIndex();
      return;
    }

    anexosEl.innerHTML = anexos.map((ax) => `
      <div class="anexo-row">
        <div class="anexo-row-left">
          <div class="anexo-icon-box">📄</div>
          <span class="anexo-title">${escapeHtml(ax.title)}</span>
        </div>
        <div class="anexo-actions">
          <button type="button" class="btn btn-accent btn-xs" data-download-anexo="${ax.id}">Descargar</button>
          ${admin ? `<button type="button" class="btn btn-danger-outline btn-xs" data-delete-anexo="${ax.id}" title="Quitar anexo" aria-label="Quitar">×</button>` : ''}
        </div>
      </div>`).join('');

    anexosEl.querySelectorAll('[data-download-anexo]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const ax = state.anexosList.find((x) => x.id === btn.getAttribute('data-download-anexo'));
        if (!ax || !ax.buffer) return;
        const blob = new Blob([ax.buffer], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = ax.name || `${ax.title}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      };
    });
    anexosEl.querySelectorAll('[data-delete-anexo]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const ax = state.anexosList.find((x) => x.id === btn.getAttribute('data-delete-anexo'));
        if (!ax || !confirm(`¿Quitar el anexo "${ax.title}"?`)) return;
        try {
          await DB.deleteManualAnexo(ax.id);
          toast('Anexo eliminado.');
          await renderManualView();
        } catch (err) { toast(err.message); }
      };
    });
    rebuildManualSearchIndex();
  }

  // =========================================================================
  // VISTA 5: ESTADÍSTICAS (EXCLUSIVO DE ROPA)
  // =========================================================================
  function initStatsInputs() {
    const today = todayISO();
    const curYear = new Date().getFullYear();
    document.getElementById('report-day-input').value = today;
    document.getElementById('report-week-input').value = today;
    document.getElementById('report-month-input').value = today.slice(0, 7);
    document.getElementById('report-from-input').value = today.slice(0, 8) + '01';
    document.getElementById('report-to-input').value = today;

    const yearSel = document.getElementById('report-year-input');
    yearSel.innerHTML = [curYear - 1, curYear, curYear + 1]
      .map((y) => `<option value="${y}" ${y === curYear ? 'selected' : ''}>${y}</option>`)
      .join('');
    document.querySelector('[data-period="year"]').textContent = `Año ${curYear}`;
  }

  function setReportPeriodTab(period) {
    state.reportPeriod = period;
    document.querySelectorAll('.period-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-period') === period);
    });
    ['day', 'week', 'month', 'year', 'range'].forEach((p) => {
      document.getElementById(`period-input-${p}`).hidden = p !== period;
    });
    renderStatsView();
  }

  function getActiveReportQuery() {
    const p = state.reportPeriod;
    if (p === 'day') {
      const day = document.getElementById('report-day-input').value || todayISO();
      return { fromDate: day, toDate: day, year: Number(day.slice(0, 4)), title: 'Reporte Diario', periodLabel: `Día: ${formatHumanDate(day)}`, fileSlug: `dia_${day}` };
    }
    if (p === 'week') {
      const ref = document.getElementById('report-week-input').value || todayISO();
      const { from, to } = getWeekBounds(ref);
      return { fromDate: from, toDate: to, year: Number(to.slice(0, 4)), title: 'Reporte Semanal', periodLabel: `Semana del ${formatShortAR(from)} al ${formatShortAR(to)}`, fileSlug: `semana_${from}_a_${to}` };
    }
    if (p === 'month') {
      const ym = document.getElementById('report-month-input').value || todayISO().slice(0, 7);
      const { from, to } = getMonthBounds(ym);
      const label = parseISO(from).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
      return { fromDate: from, toDate: to, year: Number(ym.slice(0, 4)), title: 'Reporte Mensual', periodLabel: `Mes: ${label.charAt(0).toUpperCase() + label.slice(1)}`, fileSlug: `mes_${ym}` };
    }
    if (p === 'year') {
      const y = Number(document.getElementById('report-year-input').value) || new Date().getFullYear();
      return { fromDate: `${y}-01-01`, toDate: `${y}-12-31`, year: y, title: `Reporte Anual ${y}`, periodLabel: `Año completo ${y}`, fileSlug: `anio_${y}` };
    }
    const rawFrom = document.getElementById('report-from-input').value || todayISO();
    const rawTo = document.getElementById('report-to-input').value || rawFrom;
    const from = rawFrom <= rawTo ? rawFrom : rawTo;
    const to = rawFrom <= rawTo ? rawTo : rawFrom;
    return { fromDate: from, toDate: to, year: Number(to.slice(0, 4)), title: 'Reporte por Período', periodLabel: `Del ${formatShortAR(from)} al ${formatShortAR(to)}`, fileSlug: `periodo_${from}_a_${to}` };
  }

  function renderStatsView() {
    const q = getActiveReportQuery();
    state.reportMeta = q;
    document.getElementById('report-period-summary').textContent = q.periodLabel;

    const benMap = new Map(state.beneficiaries.map((b) => [b.id, b]));
    const deliveries = state.allDeliveries.filter((d) => d.delivery_date >= q.fromDate && d.delivery_date <= q.toDate);
    state.reportDeliveries = deliveries;
    const stats = PDF.computeSummary(deliveries, benMap);

    document.getElementById('rep-total-deliveries').textContent = stats.totalDeliveries;
    document.getElementById('rep-unique-people').textContent = stats.uniquePeople;
    document.getElementById('rep-gender-split').textContent =
      `${stats.genderCounts.Hombre} H · ${stats.genderCounts.Mujer} M · ${stats.genderCounts.Otros} O`;
    document.getElementById('rep-total-garments').textContent = stats.totalGarments;

    renderGenericDonut('chart-donut-wrap', GARMENTS.map((g) => ({ label: g.label, val: stats.totals[g.key], color: g.color })), stats.totalGarments, 'prendas');
    renderHorizontalBarChart(stats);
    renderGenericDonut('chart-gender-wrap', [
      { label: 'Hombres', val: stats.genderCounts.Hombre, color: '#3B6FD8' },
      { label: 'Mujeres', val: stats.genderCounts.Mujer, color: '#D46293' },
      { label: 'Otros', val: stats.genderCounts.Otros, color: '#2D8F6F' }
    ], stats.uniquePeople, 'personas');
    renderAgeBarChart(stats);
    renderAnnualBarChart(q.year);
    renderStatsAlmacenPeriod(q.fromDate, q.toDate);

    const tbody = document.getElementById('report-table-body');
    if (!deliveries.length) {
      tbody.innerHTML = `<tr><td colspan="12" style="text-align:center;padding:24px;" class="muted-text">No hay registros en este período.</td></tr>`;
    } else {
      tbody.innerHTML = deliveries.map((d) => {
        const p = benMap.get(d.beneficiary_id);
        const sum = (d.remeras || 0) + (d.pantalones || 0) + (d.abrigo || 0) + (d.medias || 0) + (d.ropa_interior || 0) + (d.zapatillas || 0);
        return `<tr>
          <td>${formatShortAR(d.delivery_date)}</td>
          <td><strong>${escapeHtml(p ? p.full_name : 'Persona eliminada')}</strong></td>
          <td class="num">${escapeHtml(p ? p.gender : '—')}</td>
          <td class="num">${p && p.age !== '' ? p.age : '—'}</td>
          <td class="num">${d.remeras || 0}</td>
          <td class="num">${d.pantalones || 0}</td>
          <td class="num">${d.abrigo || 0}</td>
          <td class="num">${d.medias || 0}</td>
          <td class="num">${d.ropa_interior || 0}</td>
          <td class="num">${d.zapatillas || 0}</td>
          <td class="num"><strong>${sum}</strong></td>
          <td>${escapeHtml(d.volunteer_name || '—')}</td>
        </tr>`;
      }).join('');
    }
  }

  function renderGenericDonut(containerId, slices, total, centerLabel) {
    const wrap = document.getElementById(containerId);
    const r = 64, circ = 2 * Math.PI * r;
    let offset = 0;

    const segs = total > 0
      ? slices.map((s) => {
          if (!s.val) return '';
          const dash = (s.val / total) * circ;
          const svg = `<circle cx="88" cy="88" r="${r}" fill="none" stroke="${s.color}" stroke-width="22"
            stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}"
            stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 88 88)"/>`;
          offset += dash;
          return svg;
        }).join('')
      : `<circle cx="88" cy="88" r="${r}" fill="none" stroke="var(--ma-border)" stroke-width="22"/>`;

    const legend = slices.map((s) => {
      const pct = total > 0 ? Math.round((s.val / total) * 100) : 0;
      return `
        <div class="donut-legend-row">
          <span class="donut-legend-left"><i class="legend-swatch" style="background:${s.color};"></i><span>${s.label}</span></span>
          <strong>${s.val} <small class="muted-text">(${pct}%)</small></strong>
        </div>`;
    }).join('');

    wrap.innerHTML = `
      <div class="donut-svg-wrap">
        <svg viewBox="0 0 176 176" width="176" height="176">${segs}</svg>
        <div class="donut-center"><strong>${total}</strong><span>${centerLabel}</span></div>
      </div>
      <div class="donut-legend">${legend}</div>`;
  }

  function renderHorizontalBarChart(stats) {
    const maxVal = Math.max(1, ...GARMENTS.map((g) => stats.totals[g.key]));
    document.getElementById('chart-hbar-wrap').innerHTML = GARMENTS.map((g) => {
      const val = stats.totals[g.key];
      const pct = Math.round((val / maxVal) * 100);
      return `
        <div class="hbar-row">
          <span class="hbar-label">${g.svg}<span>${g.shortLabel}</span></span>
          <div class="hbar-track"><div class="hbar-fill" style="width:${pct}%;background:${g.color};"></div></div>
          <span class="hbar-val">${val}</span>
        </div>`;
    }).join('');
  }

  function renderAgeBarChart(stats) {
    const buckets = [
      ['18 a 30 años', '#3B6FD8'],
      ['31 a 45 años', '#5B63C6'],
      ['46 a 60 años', '#D97736'],
      ['Mayores (+60)', '#C94A43'],
      ['Sin dato', '#9CA3AF']
    ];
    const maxVal = Math.max(1, ...buckets.map(([k]) => stats.ageBuckets[k] || 0));
    document.getElementById('chart-age-wrap').innerHTML = buckets.map(([label, color]) => {
      const val = stats.ageBuckets[label] || 0;
      const pct = Math.round((val / maxVal) * 100);
      return `
        <div class="hbar-row">
          <span class="hbar-label"><span>${label}</span></span>
          <div class="hbar-track"><div class="hbar-fill" style="width:${pct}%;background:${color};"></div></div>
          <span class="hbar-val">${val}</span>
        </div>`;
    }).join('');
  }

  function renderAnnualBarChart(year) {
    document.getElementById('annual-chart-title').textContent = `Evolución Mensual y Anual ${year}`;
    const months = Array.from({ length: 12 }, () => ({ garments: 0, people: new Set() }));

    for (const d of state.allDeliveries) {
      if (!d.delivery_date || !d.delivery_date.startsWith(`${year}-`)) continue;
      const mIdx = Number(d.delivery_date.slice(5, 7)) - 1;
      if (mIdx < 0 || mIdx > 11) continue;
      const sum = (d.remeras || 0) + (d.pantalones || 0) + (d.abrigo || 0) + (d.medias || 0) + (d.ropa_interior || 0) + (d.zapatillas || 0);
      months[mIdx].garments += sum;
      months[mIdx].people.add(`${d.delivery_date}_${d.beneficiary_id}`);
    }

    const maxVal = Math.max(5, ...months.map((m) => Math.max(m.garments, m.people.size)));
    const W = 640, H = 200, padB = 28, padT = 18, plotH = H - padB - padT;
    const slotW = (W - 24) / 12;

    const gridLines = [0.25, 0.5, 0.75, 1].map((f) => {
      const y = padT + plotH * (1 - f);
      return `<line x1="12" y1="${y}" x2="${W - 12}" y2="${y}" stroke="var(--ma-border)" stroke-width="1"/>`;
    }).join('');

    const bars = months.map((m, i) => {
      const xBase = 16 + i * slotW;
      const gH = Math.round((m.garments / maxVal) * plotH);
      const pH = Math.round((m.people.size / maxVal) * plotH);
      const gY = padT + plotH - gH;
      const pY = padT + plotH - pH;
      return `
        <g>
          <rect x="${xBase + 4}" y="${gY}" width="14" height="${gH}" rx="3" fill="#3B6FD8"><title>${MONTHS_SHORT[i]}: ${m.garments} prendas</title></rect>
          <rect x="${xBase + 21}" y="${pY}" width="14" height="${pH}" rx="3" fill="#D5352C"><title>${MONTHS_SHORT[i]}: ${m.people.size} personas</title></rect>
          ${m.garments > 0 ? `<text x="${xBase + 11}" y="${gY - 4}" text-anchor="middle" font-size="9" font-weight="600" fill="var(--ma-heading)">${m.garments}</text>` : ''}
          <text x="${xBase + 19}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--ma-muted)">${MONTHS_SHORT[i]}</text>
        </g>`;
    }).join('');

    document.getElementById('chart-annual-wrap').innerHTML = `
      <svg class="annual-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución mensual ${year}">
        ${gridLines}
        <line x1="12" y1="${padT + plotH}" x2="${W - 12}" y2="${padT + plotH}" stroke="var(--ma-border)" stroke-width="1.2"/>
        ${bars}
      </svg>`;
  }

  function renderStatsAlmacenPeriod(fromDate, toDate) {
    const moves = state.almacenMovements || [];
    const byMerienda = new Map();
    const byGeneral = new Map();

    moves.forEach((m) => {
      if (!m || !m.created_at) return;
      const loc = String(m.location || '').toLowerCase();
      if (loc.includes('freezer')) return; // No incluye freezers
      const isoDay = String(m.created_at).slice(0, 10);
      if (isoDay < fromDate || isoDay > toDate) return;
      const isMer = loc.includes('merienda');
      const key = `${m.item_name}__${m.unit || 'u.'}`;
      if (isMer) {
        if (m.action !== 'out' && m.action !== 'undo') return;
        const sign = m.action === 'undo' ? -1 : 1;
        const cur = byMerienda.get(key) || { name: m.item_name, unit: m.unit || 'u.', qty: 0 };
        cur.qty += sign * (Number(m.qty) || 1);
        byMerienda.set(key, cur);
      } else {
        const cur = byGeneral.get(key) || { name: m.item_name, unit: m.unit || 'u.', out: 0, inQty: 0 };
        if (m.action === 'in') cur.inQty += (Number(m.qty) || 1);
        else if (m.action === 'out') cur.out += (Number(m.qty) || 1);
        else if (m.action === 'undo') cur.out = Math.max(0, cur.out - (Number(m.qty) || 1));
        byGeneral.set(key, cur);
      }
    });

    // 1. Merienda del período
    const merRows = Array.from(byMerienda.values())
      .map((r) => ({ name: r.name, unit: r.unit, qty: Math.max(0, r.qty) }))
      .filter((r) => r.qty > 0)
      .sort((a, b) => b.qty - a.qty);

    const totalMer = merRows.reduce((s, r) => s + r.qty, 0);
    const badge = document.getElementById('rep-almacen-total-badge');
    if (badge) badge.textContent = `${totalMer} ${totalMer === 1 ? 'retiro' : 'retiros'}`;

    const palette = ['#273576', '#3B6FD8', '#2D8F6F', '#D97736', '#7E64C4', '#c6534c'];
    const wrap = document.getElementById('chart-almacen-period');
    if (wrap) {
      if (!merRows.length) {
        wrap.innerHTML = '<p class="muted-text" style="margin:0;font-size:0.85rem;">No se registraron retiros de Merienda en este período.</p>';
      } else {
        const maxV = Math.max(1, merRows[0].qty);
        wrap.innerHTML = merRows.map((r, i) => `
          <div class="hbar-row hbar-row--almacen">
            <span class="hbar-label"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(r.name)}</span></span>
            <div class="hbar-track"><div class="hbar-fill" style="width:${Math.round((r.qty / maxV) * 100)}%;background:${palette[i % palette.length]};"></div></div>
            <span class="hbar-val">${r.qty} ${escapeHtml(r.unit)}</span>
          </div>`).join('');
      }
    }

    // 2. Almacén General (retiros, reposiciones del período + stock actual y vencimientos)
    const generalItems = (state.almacenItems || []).filter((x) => x.section !== 'merienda');
    const today = todayISO();
    const expiredCount = generalItems.filter((x) => x.expiry_date && x.expiry_date < today).length;
    const zeroCount = generalItems.filter((x) => (Number(x.quantity) || 0) <= 0).length;
    const totalGenOut = Array.from(byGeneral.values()).reduce((s, r) => s + r.out, 0);
    const totalGenIn = Array.from(byGeneral.values()).reduce((s, r) => s + r.inQty, 0);

    const genBadge = document.getElementById('rep-almacen-gen-badge');
    if (genBadge) genBadge.textContent = `${generalItems.length} ${generalItems.length === 1 ? 'insumo' : 'insumos'}`;

    const kpiEl = document.getElementById('rep-almacen-gen-kpis');
    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="padron-stat-card padron-stat-card--total">
          <strong class="padron-stat-num">${totalGenOut}</strong>
          <span class="padron-stat-lbl">Retiros período</span>
        </div>
        <div class="padron-stat-card padron-stat-card--o">
          <strong class="padron-stat-num">${totalGenIn}</strong>
          <span class="padron-stat-lbl">Reposiciones</span>
        </div>
        <div class="padron-stat-card padron-stat-card--h">
          <strong class="padron-stat-num">${zeroCount}</strong>
          <span class="padron-stat-lbl">Sin stock (0)</span>
        </div>
        <div class="padron-stat-card" style="${expiredCount > 0 ? 'border-color:#d5352c;' : ''}">
          <strong class="padron-stat-num" style="color:${expiredCount > 0 ? '#d5352c' : 'var(--ma-heading)'};">${expiredCount}</strong>
          <span class="padron-stat-lbl">Vencidos</span>
        </div>`;
    }

    const genWrap = document.getElementById('chart-almacen-general-period');
    if (genWrap) {
      const genMovRows = Array.from(byGeneral.values())
        .filter((r) => r.out > 0 || r.inQty > 0)
        .sort((a, b) => (b.out + b.inQty) - (a.out + a.inQty));
      if (genMovRows.length) {
        const maxG = Math.max(1, ...genMovRows.map((r) => Math.max(r.out, r.inQty)));
        genWrap.innerHTML = genMovRows.map((r, i) => `
          <div class="hbar-row hbar-row--almacen">
            <span class="hbar-label"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(r.name)}</span></span>
            <div class="hbar-track"><div class="hbar-fill" style="width:${Math.round((Math.max(r.out, r.inQty) / maxG) * 100)}%;background:${palette[(i + 2) % palette.length]};"></div></div>
            <span class="hbar-val">−${r.out} / +${r.inQty} ${escapeHtml(r.unit)}</span>
          </div>`).join('');
      } else if (generalItems.length) {
        const sortedStock = [...generalItems].sort((a, b) => (b.quantity || 0) - (a.quantity || 0));
        const maxS = Math.max(1, sortedStock[0].quantity || 1);
        genWrap.innerHTML = `<p class="muted-text" style="margin:0 0 8px;font-size:0.8rem;">Sin movimientos en este período — mostrando stock actual:</p>` +
          sortedStock.map((it, i) => {
            const isExp = Boolean(it.expiry_date && it.expiry_date < today);
            return `
              <div class="hbar-row hbar-row--almacen">
                <span class="hbar-label"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;${isExp ? 'color:#d5352c;font-weight:700;' : ''}">${isExp ? '⚠️ ' : ''}${escapeHtml(it.name)}</span></span>
                <div class="hbar-track"><div class="hbar-fill" style="width:${Math.round(((it.quantity || 0) / maxS) * 100)}%;background:${isExp ? '#d5352c' : palette[(i + 1) % palette.length]};"></div></div>
                <span class="hbar-val">${it.quantity || 0} ${escapeHtml(it.unit)}</span>
              </div>`;
          }).join('');
      } else {
        genWrap.innerHTML = '<p class="muted-text" style="margin:0;font-size:0.85rem;">Todavía no hay insumos cargados en Almacén General.</p>';
      }
    }
  }

  // =========================================================================
  // VISTA 4: ALMACÉN (MERIENDA CON +/− ESTILO ROPERÍA + FREEZERS + RENGLONES)
  // =========================================================================
  function getExpiryStatus(expiryDate) {
    if (!expiryDate) return null;
    const today = todayISO();
    if (expiryDate < today) return { state: 'expired', label: `⚠️ VENCIDO (${formatShortAR(expiryDate)})` };
    const diffDays = Math.ceil((parseISO(expiryDate) - parseISO(today)) / 86400000);
    if (diffDays <= 15) return { state: 'soon', label: `⏳ Vence ${formatShortAR(expiryDate)}` };
    return { state: 'ok', label: `Vence: ${formatShortAR(expiryDate)}` };
  }

  function renderAlmacenView() {
    const meriendaItems = (state.almacenItems || []).filter((x) => x.section === 'merienda');
    const generalItems = (state.almacenItems || []).filter((x) => x.section !== 'merienda');
    const freezers = state.almacenFreezers || [];
    const movements = state.almacenMovements || [];
    const baseMeriendaIds = new Set(['mer-te', 'mer-azucar']);
    const baseMeriendaNames = new Set(['te', 'azucar']);
    const normKey = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

    // Mostrar aviso de movimientos nuevos al entrar y limpiar burbuja de la solapa
    const seenKey = 'roperia_obs_almacen_seen_at_v1';
    const prevSeen = localStorage.getItem(seenKey) || '';
    const newMoves = prevSeen ? movements.filter((m) => m && m.created_at && m.created_at > prevSeen) : [];
    const bannerEl = document.getElementById('almacen-new-banner');
    if (bannerEl) {
      if (newMoves.length > 0) {
        const last = newMoves[0];
        document.getElementById('almacen-new-banner-text').textContent =
          `🔔 ${newMoves.length} movimiento(s) nuevo(s) — Último: ${last.volunteer_name || 'Voluntario'} (${last.item_name}).`;
        bannerEl.hidden = false;
      } else {
        bannerEl.hidden = true;
      }
    }
    localStorage.setItem(seenKey, new Date().toISOString());
    refreshAlmacenBadge();

    // 1. Merienda (tarjetas con + / − estilo Ropería, solo "Retirado", nombres editables + tarjetas extra)
    const merGrid = document.getElementById('almacen-merienda-grid');
    merGrid.innerHTML = meriendaItems.map((item) => {
      const qty = item.quantity || 0;
      const isBase = baseMeriendaIds.has(item.id) || baseMeriendaNames.has(normKey(item.name));
      const isExtra = !isBase;
      return `
        <div class="merienda-card">
          <div>
            <div class="merienda-card-title">${escapeHtml(item.name)}</div>
            <div class="merienda-card-unit">Retirado</div>
          </div>
          <div class="merienda-stepper">
            <button type="button" class="merienda-step-btn" data-alm-delta="-1" data-alm-id="${item.id}" ${qty <= 0 ? 'disabled style="opacity:0.4;"' : ''} aria-label="Restar">−</button>
            <span class="merienda-step-val">${qty}</span>
            <button type="button" class="merienda-step-btn merienda-step-btn--plus" data-alm-delta="1" data-alm-id="${item.id}" aria-label="Sumar retiro">+</button>
          </div>
          <div style="display:flex;gap:10px;align-items:center;justify-content:center;">
            <button type="button" class="btn-link" style="font-size:0.75rem;" data-alm-edit="${item.id}">✏️ Editar</button>
            ${isExtra ? `<button type="button" class="btn-link" style="font-size:0.75rem;color:var(--ma-red);" data-alm-del="${item.id}">Quitar</button>` : ''}
          </div>
        </div>`;
    }).join('');

    // 2. Freezers de Pan (Cocina y Oficina — siempre visibles + Observación destacada)
    const frGrid = document.getElementById('almacen-freezers-grid');
    frGrid.innerHTML = freezers.map((f) => {
      const avail = Boolean(f.has_bread && (f.bags || 0) > 0);
      const upd = f.updated_at
        ? `Actualizado: ${new Date(f.updated_at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${f.updated_by ? ` · ${escapeHtml(f.updated_by)}` : ''}`
        : 'Sin movimientos aún';
      return `
        <div class="freezer-card ${avail ? 'freezer-card--available' : ''}">
          <div class="freezer-head">
            <span class="freezer-title">❄️ ${escapeHtml(f.label)}</span>
            <span class="badge ${avail ? 'badge--cloud' : 'badge--local'}">${avail ? `🥖 Pan disponible (${f.bags})` : 'Sin pan'}</span>
          </div>
          <div class="freezer-status">
            ${avail
              ? `Hay <strong>${f.bags} ${f.bags === 1 ? 'bolsa' : 'bolsas'} de pan</strong> disponibles.`
              : 'No hay bolsas de pan cargadas en este freezer.'}
            ${f.note ? `<div class="freezer-note-box">📝 <strong>Observación:</strong> ${escapeHtml(f.note)}</div>` : ''}
            <div class="muted-text" style="font-size:0.74rem;margin-top:4px;">${upd}</div>
          </div>
          <div class="freezer-actions">
            <button type="button" class="btn btn-primary btn-xs" data-fr-add="${f.id}">+ Cargar pan</button>
            <button type="button" class="btn btn-outline btn-xs" data-fr-note="${f.id}">✏️ Observación</button>
            ${avail ? `<button type="button" class="btn btn-outline btn-xs" data-fr-take="${f.id}">− Usé 1 bolsa</button>` : ''}
            ${avail ? `<button type="button" class="btn btn-danger-outline btn-xs" data-fr-clear="${f.id}">Sin pan (0)</button>` : ''}
          </div>
        </div>`;
    }).join('');

    // 3. Listado de Almacén General (con fecha de vencimiento + alerta en ROJO si está vencido)
    const q = (document.getElementById('almacen-search').value || '').trim().toLowerCase();
    document.getElementById('btn-clear-almacen-search').hidden = !q;
    const filtered = generalItems.filter((i) => !q || i.name.toLowerCase().includes(q) || (i.notes || '').toLowerCase().includes(q));
    document.getElementById('almacen-count-badge').textContent = `${filtered.length} ${filtered.length === 1 ? 'insumo' : 'insumos'}`;

    const listWrap = document.getElementById('almacen-list-wrap');
    if (!filtered.length) {
      listWrap.innerHTML = `
        <div class="empty-state">
          <h3>${generalItems.length ? 'No encontramos insumos con ese nombre' : 'Todavía no hay insumos en el listado general'}</h3>
          <p>Tocá <strong>"+ Agregar Insumo"</strong> para cargar productos como latas de pescado, atún, fideos, arroz, shampoo o jabón con su vencimiento.</p>
        </div>`;
    } else {
      listWrap.innerHTML = `<div class="almacen-compact-list">${filtered.map((item) => {
        const zero = (item.quantity || 0) <= 0;
        const fechaRef = item.updated_at || item.created_at;
        const fechaStr = fechaRef
          ? new Date(fechaRef).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
          : '';
        const exp = getExpiryStatus(item.expiry_date);
        const rowCls = exp && exp.state === 'expired'
          ? 'almacen-compact-row--expired'
          : (exp && exp.state === 'soon' ? 'almacen-compact-row--soon' : '');
        const expBadge = exp
          ? `<span class="expiry-badge expiry-badge--${exp.state}">${escapeHtml(exp.label)}</span>`
          : '';
        return `
          <div class="almacen-compact-row ${rowCls}">
            <div class="almacen-compact-info">
              <div class="almacen-compact-name">${escapeHtml(item.name)} ${expBadge}</div>
              <div class="almacen-compact-meta">
                ${fechaStr ? `📅 Carga / reposición: ${fechaStr}` : ''}${item.notes ? ` · ${escapeHtml(item.notes)}` : ''}
              </div>
            </div>
            <div class="almacen-compact-controls">
              <span class="almacen-stock-pill ${zero ? 'almacen-stock-pill--zero' : ''}">${item.quantity || 0} ${escapeHtml(item.unit)}</span>
              <button type="button" class="btn btn-accent btn-xs" data-alm-delta="-1" data-alm-id="${item.id}" ${zero ? 'disabled style="opacity:0.4;"' : ''}>− Retiré</button>
              <button type="button" class="btn btn-primary btn-xs" data-alm-delta="1" data-alm-id="${item.id}">+ Cargué</button>
              <button type="button" class="btn btn-outline btn-xs" data-alm-edit="${item.id}" title="Editar">Editar</button>
              <button type="button" class="btn btn-danger-outline btn-xs" data-alm-del="${item.id}" title="Eliminar">Eliminar</button>
            </div>
          </div>`;
      }).join('')}</div>`;
    }

    // 4. Historial: últimos 5 retiros y reposiciones + botón para eliminar individualmente
    const moveFilter = document.getElementById('almacen-moves-filter').value;
    const visMoves = movements.filter((m) => {
      if (moveFilter === 'all') return true;
      if (moveFilter === 'out') return m.action === 'out';
      return m.action === 'in';
    }).slice(0, 5);
    const movesEl = document.getElementById('almacen-moves-list');
    const canEditAlm = DB.canEditAlmacen();
    const clearBtn = document.getElementById('btn-clear-almacen-moves');
    if (clearBtn) clearBtn.hidden = !canEditAlm || movements.length === 0;

    if (!visMoves.length) {
      movesEl.innerHTML = '<p class="muted-text">Aún no se registraron retiros ni reposiciones.</p>';
    } else {
      movesEl.innerHTML = visMoves.map((m) => {
        const dt = m.created_at
          ? new Date(m.created_at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
          : '';
        const isIn = m.action === 'in';
        const isUndo = m.action === 'undo';
        const verb = isIn ? 'cargó' : (isUndo ? 'corrigió (−)' : 'retiró');
        const badgeLbl = isIn ? 'Ingreso +' : (isUndo ? 'Corrección' : 'Retiro');
        return `
          <div class="almacen-move-row">
            <div>
              <span class="badge ${isIn ? 'badge--cloud' : 'badge--admin'}" style="margin-right:6px;">${badgeLbl}</span>
              <strong>${escapeHtml(m.volunteer_name || 'Voluntario')}</strong> ${verb}
              <strong>${m.qty} ${escapeHtml(m.unit || '')} de ${escapeHtml(m.item_name)}</strong>
              <span class="muted-text">(${escapeHtml(m.location || 'Almacén')}${m.note ? ` · ${escapeHtml(m.note)}` : ''})</span>
            </div>
            <div class="almacen-move-right">
              <span class="muted-text" style="font-size:0.78rem;margin:0;">${dt}</span>
              ${canEditAlm ? `<button type="button" class="btn-move-del" data-del-move="${m.id}" title="Eliminar movimiento" aria-label="Eliminar movimiento">×</button>` : ''}
            </div>
          </div>`;
      }).join('');
    }

    // Bind eventos de Almacén
    const viewEl = document.getElementById('view-almacen');
    viewEl.querySelectorAll('[data-alm-delta]').forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-alm-id');
        const delta = Number(btn.getAttribute('data-alm-delta'));
        try {
          const updated = await DB.adjustAlmacenItemQty(id, delta);
          if (updated.section === 'merienda') {
            toast(delta > 0 ? `Retiro registrado: +1 ${updated.unit} de ${updated.name}.` : `Corrección: −1 ${updated.unit} de ${updated.name}.`, 'success');
          } else {
            toast(delta < 0 ? `Retiro anotado: −1 ${updated.unit} de ${updated.name}.` : `Sumado: +1 ${updated.unit} de ${updated.name}.`, 'success');
          }
          await loadAllData();
        } catch (err) { toast(err.message); }
      };
    });
    viewEl.querySelectorAll('[data-alm-edit]').forEach((btn) => {
      btn.onclick = () => {
        const item = (state.almacenItems || []).find((x) => x.id === btn.getAttribute('data-alm-edit'));
        if (item) openAlmacenItemModal(item);
      };
    });
    viewEl.querySelectorAll('[data-alm-del]').forEach((btn) => {
      btn.onclick = async () => {
        const item = (state.almacenItems || []).find((x) => x.id === btn.getAttribute('data-alm-del'));
        if (!item) return;
        if (!confirm(`¿Eliminar "${item.name}" del listado del Almacén?`)) return;
        try {
          await DB.deleteAlmacenItem(item.id);
          toast(`"${item.name}" eliminado del listado.`);
          await loadAllData();
        } catch (err) { toast(err.message); }
      };
    });
    viewEl.querySelectorAll('[data-del-move]').forEach((btn) => {
      btn.onclick = async () => {
        const mid = btn.getAttribute('data-del-move');
        try {
          await DB.deleteAlmacenMovement(mid);
          toast('Movimiento eliminado.');
          await loadAllData();
        } catch (err) { toast(err.message); }
      };
    });
    viewEl.querySelectorAll('[data-fr-add]').forEach((btn) => {
      btn.onclick = () => {
        const f = freezers.find((x) => x.id === btn.getAttribute('data-fr-add'));
        if (f) openFreezerModal(f, 'add');
      };
    });
    viewEl.querySelectorAll('[data-fr-note]').forEach((btn) => {
      btn.onclick = () => {
        const f = freezers.find((x) => x.id === btn.getAttribute('data-fr-note'));
        if (f) openFreezerModal(f, 'edit');
      };
    });
    viewEl.querySelectorAll('[data-fr-take]').forEach((btn) => {
      btn.onclick = async () => {
        const f = freezers.find((x) => x.id === btn.getAttribute('data-fr-take'));
        if (!f) return;
        const nextBags = Math.max(0, (f.bags || 1) - 1);
        try {
          await DB.updateAlmacenFreezer(f.id, { has_bread: nextBags > 0, bags: nextBags, note: f.note || '', actionType: 'out', actionQty: 1 });
          toast(`Se descontó 1 bolsa de pan de ${f.label}.`, 'success');
          await loadAllData();
        } catch (err) { toast(err.message); }
      };
    });
    viewEl.querySelectorAll('[data-fr-clear]').forEach((btn) => {
      btn.onclick = async () => {
        const f = freezers.find((x) => x.id === btn.getAttribute('data-fr-clear'));
        if (!f) return;
        if (!confirm(`¿Marcar ${f.label} sin pan (0 bolsas)? La tarjeta seguirá visible.`)) return;
        try {
          await DB.updateAlmacenFreezer(f.id, { has_bread: false, bags: 0, note: '', actionType: 'out', actionQty: Math.max(1, f.bags || 1) });
          toast(`${f.label} marcado en 0 bolsas.`);
          await loadAllData();
        } catch (err) { toast(err.message); }
      };
    });
  }

  function openFreezerModal(freezer, mode = 'add') {
    if (!DB.canEditAlmacen()) {
      alert('No tenés autorización para modificar los freezers del Almacén. Pedile permiso al Administrador.');
      return;
    }
    document.getElementById('freezer-form-id').value = freezer.id;
    document.getElementById('freezer-form-mode').value = mode;
    const isAdd = mode === 'add';
    document.getElementById('modal-freezer-title').textContent = isAdd
      ? `Cargar pan — ${freezer.label}`
      : `Editar bolsas y observación — ${freezer.label}`;
    document.getElementById('freezer-bags-label').textContent = isAdd
      ? '¿Cuántas bolsas de pan sumás?'
      : 'Cantidad total de bolsas en el freezer';
    document.getElementById('freezer-form-bags').value = isAdd ? 2 : (freezer.bags || 0);
    document.getElementById('freezer-form-bags').min = isAdd ? 1 : 0;
    document.getElementById('freezer-form-note').value = freezer.note || '';
    openModal('modal-freezer');
    setTimeout(() => document.getElementById(isAdd ? 'freezer-form-bags' : 'freezer-form-note').focus(), 60);
  }

  function openNovedadesModal() {
    document.getElementById('modal-novedades-date').textContent = `Jornada del ${formatShortAR(state.selectedDate)} · Bloc compartido entre voluntarios`;
    document.getElementById('novedad-text-input').value = '';
    renderNovedadesList();
    openModal('modal-novedades');
    setTimeout(() => document.getElementById('novedad-text-input').focus(), 60);
  }

  function renderNovedadesList() {
    const wrap = document.getElementById('novedades-list');
    if (!wrap) return;
    const list = state.novedades || [];
    if (!list.length) {
      wrap.innerHTML = '<p class="muted-text" style="margin:4px 0;">Todavía no hay novedades anotadas. Escribí arriba cualquier pendiente o aviso del día.</p>';
      return;
    }
    wrap.innerHTML = list.map((n) => {
      const dt = n.created_at
        ? new Date(n.created_at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        : '';
      const dateLbl = n.date ? formatShortAR(n.date) : '';
      return `
        <div class="novedad-item">
          <div style="min-width:0;flex:1;">
            <div class="novedad-item-text">${escapeHtml(n.text)}</div>
            <div class="novedad-item-meta">📅 ${escapeHtml(dateLbl)} · ✍️ ${escapeHtml(n.author || 'Voluntario')}${dt ? ` · ${dt}` : ''}</div>
          </div>
          <button type="button" class="btn-move-del" data-del-novedad="${n.id}" title="Quitar novedad" aria-label="Quitar novedad">×</button>
        </div>`;
    }).join('');
    wrap.querySelectorAll('[data-del-novedad]').forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm('¿Eliminar esta novedad?')) return;
        try {
          await DB.deleteRoperiaNovedad(btn.getAttribute('data-del-novedad'));
          toast('Novedad eliminada.');
          await loadAllData();
          renderNovedadesList();
        } catch (err) { toast(err.message); }
      };
    });
  }

  function openAlmacenNotasModal() {
    const sub = document.getElementById('modal-almacen-notas-sub');
    if (sub) sub.textContent = 'Bloc compartido entre voluntarios · Almacén General';
    document.getElementById('almacen-nota-text-input').value = '';
    renderAlmacenNotasList();
    openModal('modal-almacen-notas');
    setTimeout(() => document.getElementById('almacen-nota-text-input').focus(), 60);
  }

  function renderAlmacenNotasList() {
    const wrap = document.getElementById('almacen-notas-list');
    if (!wrap) return;
    const list = state.almacenNotas || [];
    if (!list.length) {
      wrap.innerHTML = '<p class="muted-text" style="margin:4px 0;">Todavía no hay notas u observaciones cargadas en Almacén. Escribí arriba cualquier aviso o pendiente.</p>';
      return;
    }
    wrap.innerHTML = list.map((n) => {
      const dt = n.created_at
        ? new Date(n.created_at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        : '';
      const dateLbl = n.date ? formatShortAR(n.date) : '';
      return `
        <div class="novedad-item">
          <div style="min-width:0;flex:1;">
            <div class="novedad-item-text">${escapeHtml(n.text)}</div>
            <div class="novedad-item-meta">📅 ${escapeHtml(dateLbl)} · ✍️ ${escapeHtml(n.author || 'Voluntario')}${dt ? ` · ${dt}` : ''}</div>
          </div>
          <button type="button" class="btn-move-del" data-del-alm-nota="${n.id}" title="Quitar nota" aria-label="Quitar nota">×</button>
        </div>`;
    }).join('');
    wrap.querySelectorAll('[data-del-alm-nota]').forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm('¿Eliminar esta nota del Almacén?')) return;
        try {
          await DB.deleteAlmacenNota(btn.getAttribute('data-del-alm-nota'));
          toast('Nota eliminada.');
          await loadAllData();
          renderAlmacenNotasList();
        } catch (err) { toast(err.message); }
      };
    });
  }

  function openAlmacenItemModal(item = null, defaultSection = 'general') {
    if (!DB.canEditAlmacen()) {
      alert('No tenés autorización para modificar el Almacén. Solicitá al Administrador que habilite tu permiso una única vez.');
      return;
    }
    const sec = item ? (item.section || 'general') : defaultSection;
    const isMer = sec === 'merienda';
    document.getElementById('modal-almacen-title').textContent = item
      ? `Editar: ${item.name}`
      : (isMer ? 'Agregar Tarjeta de Merienda' : 'Agregar Insumo al Almacén');
    document.getElementById('almacen-item-id').value = item ? item.id : '';
    document.getElementById('almacen-item-section').value = sec;
    document.getElementById('almacen-item-name').value = item ? item.name : '';
    document.getElementById('almacen-item-name').readOnly = false;
    document.getElementById('almacen-item-qty').value = item ? (item.quantity || 0) : (isMer ? 0 : 1);
    document.getElementById('almacen-item-unit').value = item ? (item.unit || 'unidades') : 'unidades';
    document.getElementById('almacen-item-notes').value = item ? (item.notes || '') : '';
    const expWrap = document.getElementById('almacen-item-expiry-wrap');
    const expInput = document.getElementById('almacen-item-expiry');
    if (expWrap) expWrap.hidden = isMer;
    if (expInput) expInput.value = item ? (item.expiry_date || '') : '';
    openModal('modal-almacen-item');
    setTimeout(() => document.getElementById(item ? 'almacen-item-qty' : 'almacen-item-name').focus(), 60);
  }

  function openDownloadFichasModal() {
    if (!state.fichas.length) {
      toast('Todavía no hay fichas cargadas para descargar.');
      return;
    }
    document.getElementById('dl-ficha-search').value = '';
    populateDownloadFichasSelect('');
    document.getElementById('btn-dl-ficha-all-confirm').textContent = `Descargar Todas las Fichas (${state.fichas.length} páginas A4)`;
    openModal('modal-download-fichas');
  }

  function populateDownloadFichasSelect(query) {
    const q = String(query || '').trim().toLowerCase();
    const sel = document.getElementById('dl-ficha-select');
    const matches = state.fichas.filter((f) =>
      !q || f.full_name.toLowerCase().includes(q) || (f.dni || '').toLowerCase().includes(q)
    );
    if (!matches.length) {
      sel.innerHTML = '<option value="">Sin coincidencias</option>';
      return;
    }
    sel.innerHTML = matches.map((f) =>
      `<option value="${f.id}">${escapeHtml(f.full_name)}${f.dni ? ` — DNI ${escapeHtml(f.dni)}` : ''}</option>`
    ).join('');
  }

  // =========================================================================
  // VISTA 6: PANEL EXCLUSIVO DE ADMINISTRADOR
  // =========================================================================
  async function renderAdminView() {
    if (!DB.isAdmin()) return;

    const notifEl = document.getElementById('admin-notifications-list');
    const listEl = document.getElementById('admin-users-list');
    listEl.innerHTML = '<p class="muted-text">Cargando...</p>';

    const users = await DB.listUsers();
    const approvedCount = users.filter((u) => u.account_status === 'approved' && u.active).length;
    const pendingAccList = users.filter((u) => u.role !== 'admin' && u.account_status === 'pending');
    const installedCount = users.filter((u) => u.pwa_installed).length;

    document.getElementById('admin-kpi-total').textContent = users.length;
    document.getElementById('admin-kpi-active').textContent = approvedCount;
    document.getElementById('admin-kpi-pending').textContent = pendingAccList.length;
    document.getElementById('admin-kpi-installed').textContent = installedCount;

    document.getElementById('admin-users-count').textContent =
      `${users.length} ${users.length === 1 ? 'persona' : 'personas'}`;

    const pendingFicha = users.filter((u) => u.role !== 'admin' && u.account_status === 'approved' && u.ficha_access_status === 'pending');

    if (!pendingAccList.length && !pendingFicha.length) {
      notifEl.innerHTML = '<p class="muted-text">No tenés solicitudes pendientes por el momento.</p>';
    } else {
      const accHtml = pendingAccList.map((u) => `
        <div class="admin-user-row" style="border-color:var(--ma-navy);">
          <div>
            <strong>🆕 Solicitud de ingreso a la app: ${escapeHtml(u.name)}</strong>
            <div class="muted-text" style="margin:0;font-size:0.8rem;">${escapeHtml(u.email)} desea ingresar</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-xs" data-acc-approve-editor="${u.id}">Aceptar</button>
            <button type="button" class="btn btn-outline btn-xs" data-acc-approve-reader="${u.id}">Solo Lector</button>
            <button type="button" class="btn btn-accent btn-xs" data-acc-reject="${u.id}">Denegar</button>
          </div>
        </div>`).join('');

      const fichaHtml = pendingFicha.map((u) => `
        <div class="admin-user-row" style="border-color:var(--ma-red);">
          <div>
            <strong>🔒 Solicitud de acceso a Fichas: ${escapeHtml(u.name)}</strong>
            <div class="muted-text" style="margin:0;font-size:0.8rem;">${escapeHtml(u.email)}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-xs" data-ficha-approve="${u.id}">Aceptar</button>
            <button type="button" class="btn btn-outline btn-xs" data-ficha-reader="${u.id}">Solo Lector</button>
            <button type="button" class="btn btn-accent btn-xs" data-ficha-reject="${u.id}">Denegar</button>
          </div>
        </div>`).join('');

      notifEl.innerHTML = accHtml + fichaHtml;
    }

    if (!users.length) {
      listEl.innerHTML = '<p class="muted-text">Todavía no hay otros usuarios registrados.</p>';
    } else {
      listEl.innerHTML = users.map((u) => {
        const when = u.created_at ? new Date(u.created_at).toLocaleDateString('es-AR') : '';
        const isEditor = Boolean(u.can_edit_roperia || u.can_edit_almacen);
        const accBadge = u.role === 'admin'
          ? '<span class="badge badge--admin">Admin · Acceso total</span>'
          : u.account_status === 'pending'
            ? '<span class="badge badge--admin">Pendiente de aprobar</span>'
            : u.account_status === 'expelled' || !u.active
              ? '<span class="badge badge--local" style="color:var(--ma-red);">Acceso eliminado</span>'
              : isEditor
                ? `<span class="badge badge--cloud">Autorizado${u.ficha_access_status === 'approved' ? ' · Fichas OK' : ''}</span>`
                : `<span class="badge badge--local">Solo Lector${u.ficha_access_status === 'approved' ? ' · Fichas OK' : ''}</span>`;

        return `
          <div class="admin-user-row">
            <div>
              <strong>${escapeHtml(u.name)}</strong> ${accBadge}
              <div class="muted-text" style="margin:0;font-size:0.8rem;">${escapeHtml(u.email)}${when ? ` · Alta: ${when}` : ''}${u.pwa_installed ? ' · 📲 App instalada' : ''}</div>
            </div>
            ${u.role === 'admin'
              ? '<span class="muted-text" style="font-size:0.78rem;">Cuenta principal</span>'
              : `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${u.account_status === 'pending'
                    ? `<button type="button" class="btn btn-primary btn-xs" data-acc-approve-editor="${u.id}">Aceptar</button>
                       <button type="button" class="btn btn-outline btn-xs" data-acc-approve-reader="${u.id}">Solo Lector</button>
                       <button type="button" class="btn btn-accent btn-xs" data-acc-reject="${u.id}">Denegar</button>`
                    : u.account_status === 'expelled' || !u.active
                      ? `<button type="button" class="btn btn-primary btn-xs" data-acc-approve="${u.id}">Re-habilitar</button>`
                      : `<details class="perm-dropdown" style="display:inline-block;">
                          <summary class="btn btn-primary btn-xs" style="list-style:none;cursor:pointer;">🔑 Autorizar permisos ▾</summary>
                          <div style="margin-top:6px;padding:10px 12px;border:1px solid var(--ma-border);border-radius:8px;background:var(--ma-surface);display:flex;flex-direction:column;gap:8px;font-size:0.82rem;min-width:230px;">
                            <label style="display:flex;align-items:flex-start;gap:7px;cursor:pointer;">
                              <input type="checkbox" style="margin-top:3px;" data-perm-rop="${u.id}" ${u.can_edit_roperia ? 'checked' : ''} />
                              <span><strong>Ropería y Padrón</strong><br/><small class="muted-text">Registrar prendas, editar y eliminar en el Padrón</small></span>
                            </label>
                            <label style="display:flex;align-items:flex-start;gap:7px;cursor:pointer;">
                              <input type="checkbox" style="margin-top:3px;" data-perm-alm="${u.id}" ${u.can_edit_almacen ? 'checked' : ''} />
                              <span><strong>Almacén</strong><br/><small class="muted-text">Retirar, cargar, editar insumos, tarjetas y freezers</small></span>
                            </label>
                            <label style="display:flex;align-items:flex-start;gap:7px;cursor:pointer;">
                              <input type="checkbox" style="margin-top:3px;" data-perm-ficha="${u.id}" ${u.ficha_access_status === 'approved' ? 'checked' : ''} />
                              <span><strong>Fichas (Confidencial)</strong><br/><small class="muted-text">Autorizar acceso con contraseña propia</small></span>
                            </label>
                          </div>
                        </details>
                        <button type="button" class="btn btn-danger-outline btn-xs" data-acc-delete="${u.id}">Eliminar acceso</button>`}
                </div>`}
          </div>`;
      }).join('');
    }

    document.querySelectorAll('[data-perm-rop]').forEach((cb) => {
      cb.onchange = async () => {
        try {
          await DB.setUserModulePermissions(cb.getAttribute('data-perm-rop'), { can_edit_roperia: cb.checked });
          toast(cb.checked ? 'Permiso otorgado en Ropería y Padrón.' : 'Permiso quitado en Ropería y Padrón.', 'success');
        } catch (err) { toast(err.message); cb.checked = !cb.checked; }
      };
    });
    document.querySelectorAll('[data-perm-alm]').forEach((cb) => {
      cb.onchange = async () => {
        try {
          await DB.setUserModulePermissions(cb.getAttribute('data-perm-alm'), { can_edit_almacen: cb.checked });
          toast(cb.checked ? 'Permiso otorgado en Almacén.' : 'Permiso quitado en Almacén.', 'success');
        } catch (err) { toast(err.message); cb.checked = !cb.checked; }
      };
    });
    document.querySelectorAll('[data-perm-ficha]').forEach((cb) => {
      cb.onchange = async () => {
        try {
          await DB.setUserFichaAccess(cb.getAttribute('data-perm-ficha'), cb.checked ? 'approved' : 'none');
          toast(cb.checked ? 'Acceso a Fichas autorizado.' : 'Acceso a Fichas revocado.', 'success');
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); cb.checked = !cb.checked; }
      };
    });

    document.querySelectorAll('[data-acc-approve-editor]').forEach((btn) => {
      btn.onclick = async () => {
        const uid = btn.getAttribute('data-acc-approve-editor');
        try {
          await DB.setUserAccountStatus(uid, 'approved');
          await DB.setUserModulePermissions(uid, { can_edit_roperia: true, can_edit_almacen: true });
          toast('Usuario aceptado con permisos de edición.', 'success');
          await renderAdminView();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    document.querySelectorAll('[data-acc-approve-reader]').forEach((btn) => {
      btn.onclick = async () => {
        const uid = btn.getAttribute('data-acc-approve-reader');
        try {
          await DB.setUserAccountStatus(uid, 'approved');
          await DB.setUserModulePermissions(uid, { can_edit_roperia: false, can_edit_almacen: false });
          toast('Usuario habilitado como Solo Lector (solo consulta).', 'success');
          await renderAdminView();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    document.querySelectorAll('[data-acc-approve]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DB.setUserAccountStatus(btn.getAttribute('data-acc-approve'), 'approved');
          toast('Usuario habilitado para ingresar a la app.', 'success');
          await renderAdminView();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    document.querySelectorAll('[data-acc-reject]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DB.deleteUserAccount(btn.getAttribute('data-acc-reject'));
          toast('Solicitud rechazada y cuenta eliminada.');
          await renderAdminView();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    document.querySelectorAll('[data-acc-delete]').forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm('¿Eliminar este usuario? Si vuelve a crear una cuenta, te llegará una notificación para que elijas si lo aceptás o no.')) return;
        try {
          await DB.deleteUserAccount(btn.getAttribute('data-acc-delete'));
          toast('Usuario eliminado correctamente.');
          await renderAdminView();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    document.querySelectorAll('[data-ficha-approve]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DB.setUserFichaAccess(btn.getAttribute('data-ficha-approve'), 'approved');
          toast('Acceso a Fichas autorizado (Edición).', 'success');
          await renderAdminView();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    document.querySelectorAll('[data-ficha-reader]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DB.setUserFichaAccess(btn.getAttribute('data-ficha-reader'), 'reader');
          toast('Acceso a Fichas autorizado como Solo Lector.', 'success');
          await renderAdminView();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    document.querySelectorAll('[data-ficha-reject]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DB.setUserFichaAccess(btn.getAttribute('data-ficha-reject'), 'rejected');
          toast('Solicitud rechazada.');
          await renderAdminView();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
    document.querySelectorAll('[data-ficha-revoke]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await DB.setUserFichaAccess(btn.getAttribute('data-ficha-revoke'), 'none');
          toast('Permiso de Fichas revocado.');
          await renderAdminView();
          await refreshAdminNotificationsBadge();
        } catch (err) { toast(err.message); }
      };
    });
  }

  // =========================================================================
  // MODALES DE REGISTRO DE PRENDAS, PERSONAS, FOTO ZOOM E HISTORIAL
  // =========================================================================
  function pickDefaultSizeForPerson(person, garmentKey) {
    const sizes = DB.GARMENT_SIZES[garmentKey] || [];
    if ((garmentKey === 'remeras' || garmentKey === 'abrigo' || garmentKey === 'ropa_interior') && person.size_top && sizes.includes(person.size_top)) {
      return person.size_top;
    }
    if (garmentKey === 'pantalones' && person.size_pants && sizes.includes(person.size_pants)) {
      return person.size_pants;
    }
    return sizes[0] || '';
  }

  function openDeliveryModal(beneficiaryId) {
    if (!DB.canEditRoperia()) {
      alert('No tenés autorización para modificar o registrar datos en Ropería. Solicitá al Administrador que habilite tu permiso una única vez.');
      return;
    }
    const person = state.beneficiaries.find((b) => b.id === beneficiaryId);
    if (!person) return;
    const existing = state.dayDeliveries.find((d) => d.beneficiary_id === beneficiaryId) || null;

    const quantities = {};
    const sizes = {};
    GARMENTS.forEach((g) => {
      quantities[g.key] = existing ? Number(existing[g.key]) || 0 : 0;
      sizes[g.key] = (existing && existing.sizes_delivered && existing.sizes_delivered[g.key]) || pickDefaultSizeForPerson(person, g.key);
    });
    state.activeDeliveryModal = { beneficiary: person, existing, quantities, sizes };

    const av = document.getElementById('modal-delivery-avatar');
    av.innerHTML = person.photo_url ? `<img src="${escapeHtml(person.photo_url)}" alt="" />` : escapeHtml(getInitials(person.full_name));

    document.getElementById('modal-delivery-date-label').textContent = `Jornada del ${formatShortAR(state.selectedDate)}`;
    document.getElementById('modal-delivery-title').textContent = person.full_name;
    document.getElementById('modal-delivery-sizes').textContent = `${person.gender} · ${formatPersonMeta(person)}`;
    document.getElementById('delivery-notes').value = existing ? existing.notes || '' : '';
    document.getElementById('btn-delete-delivery').hidden = !existing || !DB.isAdmin();

    renderGarmentPicker();
    openModal('modal-delivery');
  }

  function renderGarmentPicker() {
    const ctx = state.activeDeliveryModal;
    if (!ctx) return;
    const grid = document.getElementById('garment-picker-grid');

    grid.innerHTML = GARMENTS.map((g) => {
      const qty = ctx.quantities[g.key] || 0;
      const selected = qty > 0;
      const curSize = ctx.sizes[g.key] || '';
      const sizeList = DB.GARMENT_SIZES[g.key] || [];
      const sizeOptions = sizeList.map((sz) =>
        `<option value="${escapeHtml(sz)}" ${sz === curSize ? 'selected' : ''}>Talle ${escapeHtml(sz)}</option>`
      ).join('');

      return `
        <div class="garment-tile ${selected ? 'selected' : ''}" data-garment-toggle="${g.key}">
          <span class="garment-tile-check">${qty > 1 ? qty : '✓'}</span>
          <div class="garment-tile-art" style="background:${g.softBg};">${g.svg}</div>
          <div class="garment-tile-label">${g.label}</div>
          <select class="tile-size-select" data-size-select="${g.key}" aria-label="Talle de ${g.label}">${sizeOptions}</select>
          <div class="qty-stepper">
            <button type="button" class="qty-btn" data-qty-delta="-1" data-qty-key="${g.key}" aria-label="Restar">−</button>
            <span class="qty-value">${qty}</span>
            <button type="button" class="qty-btn" data-qty-delta="1" data-qty-key="${g.key}" aria-label="Sumar">+</button>
          </div>
        </div>`;
    }).join('');

    grid.querySelectorAll('[data-garment-toggle]').forEach((tile) => {
      tile.onclick = () => {
        const key = tile.getAttribute('data-garment-toggle');
        ctx.quantities[key] = ctx.quantities[key] > 0 ? 0 : 1;
        renderGarmentPicker();
      };
    });
    grid.querySelectorAll('[data-size-select]').forEach((sel) => {
      sel.onclick = (e) => e.stopPropagation();
      sel.onchange = (e) => {
        e.stopPropagation();
        ctx.sizes[sel.getAttribute('data-size-select')] = sel.value;
      };
    });
    grid.querySelectorAll('[data-qty-delta]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const key = btn.getAttribute('data-qty-key');
        const delta = Number(btn.getAttribute('data-qty-delta'));
        ctx.quantities[key] = Math.max(0, (ctx.quantities[key] || 0) + delta);
        renderGarmentPicker();
      };
    });
  }

  async function saveActiveDelivery() {
    const ctx = state.activeDeliveryModal;
    if (!ctx) return;
    const notesVal = String(document.getElementById('delivery-notes').value || '').trim();
    const total = GARMENTS.reduce((sum, g) => sum + Math.max(0, Number(ctx.quantities[g.key]) || 0), 0);
    if (total === 0 && !notesVal && ctx.existing) {
      if (!confirm(`Dejaste todas las prendas en 0 y sin observación. ¿Querés eliminar el registro de ${ctx.beneficiary.full_name} de este día?`)) return;
      try {
        await DB.deleteDelivery(ctx.existing.id);
        closeModal('modal-delivery');
        toast('Registro eliminado.');
        await loadAllData();
      } catch (err) {
        toast(err.message || 'No se pudo eliminar.');
      }
      return;
    }
    try {
      await DB.upsertDelivery(Object.assign(
        { beneficiary_id: ctx.beneficiary.id, delivery_date: state.selectedDate, sizes_delivered: ctx.sizes, notes: notesVal },
        ctx.quantities
      ));
      closeModal('modal-delivery');
      toast(total === 0 ? 'Observación guardada correctamente.' : 'Registro guardado correctamente.', 'success');
      await loadAllData();
    } catch (err) {
      toast(err.message || 'No se pudo guardar.');
    }
  }

  async function deleteActiveDelivery() {
    const ctx = state.activeDeliveryModal;
    if (!ctx || !ctx.existing) return;
    if (!confirm(`¿Eliminar el registro de ${ctx.beneficiary.full_name}?`)) return;
    try {
      await DB.deleteDelivery(ctx.existing.id);
      closeModal('modal-delivery');
      toast('Registro eliminado.');
      await loadAllData();
    } catch (err) {
      toast(err.message);
    }
  }

  function setPersonPhotoPreview(dataUrl) {
    document.getElementById('person-photo-data').value = dataUrl || '';
    const box = document.getElementById('person-photo-preview');
    const rmBtn = document.getElementById('btn-remove-photo');
    if (dataUrl) {
      box.innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="Vista previa" />`;
      rmBtn.hidden = false;
    } else {
      box.innerHTML = `<span class="photo-placeholder-txt">Sin foto</span>`;
      rmBtn.hidden = true;
    }
  }

  function openPersonModal(person = null, prefillText = '') {
    if (!DB.canEditRoperia()) {
      alert('No tenés autorización para agregar o modificar datos en el Padrón. Solicitá al Administrador que habilite tu permiso una única vez.');
      return;
    }
    document.getElementById('modal-person-title').textContent = person ? 'Editar persona' : 'Agregar al Padrón';
    document.getElementById('person-id').value = person ? person.id : '';

    let ln = person ? person.last_name : '';
    let fn = person ? person.first_name : '';
    if (!person && prefillText) {
      const parts = prefillText.split(/[,\s]+/).filter(Boolean);
      ln = parts[0] || '';
      fn = parts.slice(1).join(' ');
    }

    document.getElementById('person-lastname').value = ln;
    document.getElementById('person-firstname').value = fn;
    document.getElementById('person-dni').value = person ? person.dni || '' : '';
    document.getElementById('person-gender').value = person ? person.gender || 'Hombre' : 'Hombre';
    document.getElementById('person-age').value = person && person.age !== '' ? person.age : '';
    document.getElementById('person-size-top').value = person ? person.size_top || '' : '';
    document.getElementById('person-size-pants').value = person ? person.size_pants || '' : '';
    document.getElementById('person-notes').value = person ? person.notes || '' : '';
    setPersonPhotoPreview(person ? person.photo_url : '');

    openModal('modal-person');
    setTimeout(() => document.getElementById('person-lastname').focus(), 60);
  }

  function openPhotoZoom(personId) {
    const person = state.beneficiaries.find((b) => b.id === personId);
    if (!person) return;
    if (!person.photo_url) {
      openPersonModal(person);
      toast('Tocá "Sacar foto" o "Subir imagen" para cargarle la foto.');
      return;
    }
    document.getElementById('zoom-person-name').textContent = person.full_name;
    document.getElementById('zoom-person-meta').textContent = `${person.gender} · ${formatPersonMeta(person)}`;
    document.getElementById('zoom-photo-img').src = person.photo_url;
    openModal('modal-photo-zoom');
  }

  function openHistoryModal(beneficiaryId) {
    const person = state.beneficiaries.find((b) => b.id === beneficiaryId);
    if (!person) return;
    document.getElementById('modal-history-title').textContent = person.full_name;
    const body = document.getElementById('modal-history-body');
    const deliveries = state.allDeliveries.filter((d) => d.beneficiary_id === beneficiaryId);

    if (!deliveries.length) {
      body.innerHTML = '<div class="empty-state"><p>Esta persona todavía no tiene registros cargados.</p></div>';
    } else {
      body.innerHTML = `<div class="history-list">${deliveries.map((d) => {
        const chips = GARMENTS.filter((g) => (d[g.key] || 0) > 0)
          .map((g) => {
            const sz = d.sizes_delivered && d.sizes_delivered[g.key] ? ` (${d.sizes_delivered[g.key]})` : '';
            return `<span class="mini-garment-chip" style="background:${g.softBg};color:${g.color};">${g.svg} ${g.label}${sz}: ${d[g.key]}</span>`;
          }).join('');
        return `
          <div class="history-item">
            <div class="history-item-head">
              <span>${formatShortAR(d.delivery_date)}</span>
              <span>Cargó: ${escapeHtml(d.volunteer_name || '—')}</span>
            </div>
            <div class="person-delivered-mini">${chips || '<span class="mini-garment-chip">Sin entrega de prendas</span>'}</div>
            ${d.notes ? `<p class="muted-text" style="margin-top:6px;">Observación: ${escapeHtml(d.notes)}</p>` : ''}
          </div>`;
      }).join('')}</div>`;
    }
    openModal('modal-history');
  }

  function exportDayPDF() {
    const user = DB.getCurrentUser();
    const benMap = new Map(state.beneficiaries.map((b) => [b.id, b]));
    const res = PDF.downloadPDF({
      title: 'Reporte Diario',
      periodLabel: `Jornada: ${formatHumanDate(state.selectedDate)}`,
      fileSlug: `dia_${state.selectedDate}`,
      deliveries: state.dayDeliveries,
      beneficiaryMap: benMap,
      generatedBy: user ? user.name : ''
    });
    if (res && res.mode === 'jspdf') toast(`PDF exportado: ${res.filename}`, 'success');
  }

  function exportCurrentReportPDF() {
    const user = DB.getCurrentUser();
    const benMap = new Map(state.beneficiaries.map((b) => [b.id, b]));
    const res = PDF.downloadPDF({
      title: state.reportMeta.title || 'Reporte Estadístico',
      periodLabel: state.reportMeta.periodLabel || '',
      fileSlug: state.reportMeta.fileSlug || 'reporte',
      deliveries: state.reportDeliveries,
      beneficiaryMap: benMap,
      generatedBy: user ? user.name : ''
    });
    if (res && res.mode === 'jspdf') toast(`PDF exportado: ${res.filename}`, 'success');
  }

  function exportPadronPDF() {
    const user = DB.getCurrentUser();
    const res = PDF.downloadPadronPDF({
      beneficiaries: state.beneficiaries,
      lastVisitMap: buildLastVisitMap(),
      generatedBy: user ? user.name : ''
    });
    if (res && res.mode === 'jspdf') toast(`Padrón PDF exportado: ${res.filename}`, 'success');
  }

  function bindEvents() {
    document.getElementById('tab-login').onclick = () => setAuthTab('login');
    document.getElementById('tab-register').onclick = () => setAuthTab('register');

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('login-error');
      errEl.hidden = true;
      try {
        await DB.login({
          email: document.getElementById('login-email').value,
          password: document.getElementById('login-password').value
        });
        document.getElementById('login-password').value = '';
        toast('¡Bienvenido/a a Obra Bañadores!', 'success');
        renderAuthOrApp();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });

    document.getElementById('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('register-error');
      const okEl = document.getElementById('register-success');
      errEl.hidden = true;
      okEl.hidden = true;
      try {
        const res = await DB.register({
          firstName: document.getElementById('reg-firstname').value,
          lastName: document.getElementById('reg-lastname').value,
          email: document.getElementById('reg-email').value,
          password: document.getElementById('reg-password').value
        });
        document.getElementById('reg-password').value = '';
        if (res && res.pendingApproval) {
          okEl.textContent = '¡Solicitud enviada! El Administrador recibió tu pedido y te avisaremos cuando habilite tu cuenta para ingresar.';
          okEl.hidden = false;
          toast('Solicitud enviada al Administrador para su aprobación.', 'success');
        } else {
          toast('¡Cuenta creada correctamente!', 'success');
          renderAuthOrApp();
        }
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });

    // Menú ⋮
    document.getElementById('btn-top-menu').onclick = (e) => {
      e.stopPropagation();
      const dd = document.getElementById('top-dropdown');
      const next = dd.hidden;
      dd.hidden = !next;
      e.currentTarget.setAttribute('aria-expanded', String(next));
    };
    document.addEventListener('click', (e) => {
      const dd = document.getElementById('top-dropdown');
      if (dd && !dd.hidden && !dd.contains(e.target) && !e.target.closest('#btn-top-menu')) {
        closeTopDropdown();
      }
    });
    document.getElementById('menu-item-admin').onclick = () => switchView('admin');
    document.getElementById('btn-open-admin-from-alert').onclick = () => switchView('admin');
    document.getElementById('menu-item-config').onclick = () => switchView('config');
    document.getElementById('menu-item-dark').onclick = () => {
      applyThemeUI(DB.getTheme() === 'dark' ? 'light' : 'dark');
      closeTopDropdown();
    };
    document.getElementById('menu-item-logout').onclick = () => { closeTopDropdown(); DB.logout(); renderAuthOrApp(); };

    document.getElementById('toggle-dark-mode').addEventListener('change', (e) => {
      applyThemeUI(e.target.checked ? 'dark' : 'light');
    });

    ['btn-logout-desktop', 'btn-logout-config'].forEach((id) => {
      document.getElementById(id).onclick = () => { DB.logout(); renderAuthOrApp(); };
    });

    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.onclick = () => switchView(btn.getAttribute('data-view'));
    });

    // Jornada
    document.getElementById('delivery-date').addEventListener('change', (e) => { if (e.target.value) setSelectedDate(e.target.value); });
    document.getElementById('btn-prev-day').onclick = () => setSelectedDate(shiftDate(state.selectedDate, -1));
    document.getElementById('btn-next-day').onclick = () => setSelectedDate(shiftDate(state.selectedDate, 1));
    document.getElementById('btn-jump-wednesday').onclick = () => setSelectedDate(getMostRecentWednesdayISO());

    document.getElementById('delivery-search').addEventListener('input', renderDeliveriesView);
    document.getElementById('delivery-filter').addEventListener('change', renderDeliveriesView);
    document.getElementById('btn-clear-search').onclick = () => {
      document.getElementById('delivery-search').value = '';
      renderDeliveriesView();
    };
    document.getElementById('btn-add-person-fast').onclick = () =>
      openPersonModal(null, document.getElementById('delivery-search').value.trim());

    // Padrón
    document.getElementById('people-search').addEventListener('input', renderPadronView);
    document.getElementById('padron-filter').addEventListener('change', renderPadronView);
    document.getElementById('btn-clear-people-search').onclick = () => {
      document.getElementById('people-search').value = '';
      renderPadronView();
    };
    document.getElementById('btn-add-person').onclick = () =>
      openPersonModal(null, document.getElementById('people-search').value.trim());
    document.getElementById('btn-export-padron-pdf').onclick = exportPadronPDF;

    // Fotos persona
    document.getElementById('btn-remove-photo').onclick = () => setPersonPhotoPreview('');
    ['person-photo-camera', 'person-photo-file'].forEach((id) => {
      document.getElementById(id).addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          setPersonPhotoPreview(await compressImageToDataURL(f));
          toast('Foto cargada.', 'success');
        } catch (err) { toast(err.message); }
        e.target.value = '';
      });
    });

    document.getElementById('person-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const id = document.getElementById('person-id').value || null;
        const saved = await DB.saveBeneficiary({
          id,
          last_name: document.getElementById('person-lastname').value,
          first_name: document.getElementById('person-firstname').value,
          dni: document.getElementById('person-dni').value.trim(),
          gender: document.getElementById('person-gender').value,
          age: document.getElementById('person-age').value,
          size_top: document.getElementById('person-size-top').value,
          size_pants: document.getElementById('person-size-pants').value,
          photo_url: document.getElementById('person-photo-data').value,
          notes: document.getElementById('person-notes').value
        });
        closeModal('modal-person');
        toast(`${saved.full_name} guardado y sincronizado con Fichas.`, 'success');
        await loadAllData();
      } catch (err) { toast(err.message); }
    });

    document.getElementById('btn-save-delivery').onclick = saveActiveDelivery;
    document.getElementById('btn-delete-delivery').onclick = deleteActiveDelivery;

    // Fichas
    document.getElementById('ficha-setup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('ficha-setup-error');
      errEl.hidden = true;
      const p1 = document.getElementById('ficha-new-pass').value;
      const p2 = document.getElementById('ficha-new-pass-confirm').value;
      if (p1 !== p2) {
        errEl.textContent = 'Las contraseñas de Fichas no coinciden.';
        errEl.hidden = false;
        return;
      }
      try {
        const status = await DB.requestOrSetupFichaPassword(p1);
        document.getElementById('ficha-new-pass').value = '';
        document.getElementById('ficha-new-pass-confirm').value = '';
        toast(
          status === 'approved'
            ? 'Contraseña de Fichas configurada y desbloqueada.'
            : 'Solicitud enviada al Administrador para su autorización.',
          'success'
        );
        renderFichaView();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });

    document.getElementById('ficha-unlock-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('ficha-unlock-error');
      errEl.hidden = true;
      try {
        await DB.unlockFichaWithPassword(document.getElementById('ficha-unlock-pass').value);
        document.getElementById('ficha-unlock-pass').value = '';
        toast('Fichas desbloqueadas.', 'success');
        renderFichaView();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });

    document.getElementById('btn-ficha-recheck').onclick = () => renderFichaView();

    document.getElementById('btn-toggle-ficha-form').onclick = () => {
      const card = document.getElementById('ficha-form-card');
      card.hidden = !card.hidden;
      document.getElementById('btn-toggle-ficha-form').textContent = card.hidden ? '+ Cargar Ficha' : 'Ocultar formulario';
      if (!card.hidden) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    document.getElementById('manual-keyword-search').addEventListener('input', runManualKeywordSearch);
    document.getElementById('btn-clear-manual-search').onclick = () => {
      document.getElementById('manual-keyword-search').value = '';
      runManualKeywordSearch();
    };

    document.getElementById('btn-download-all-fichas').onclick = openDownloadFichasModal;
    document.getElementById('dl-ficha-search').addEventListener('input', (e) => populateDownloadFichasSelect(e.target.value));
    document.getElementById('btn-dl-ficha-selected').onclick = () => {
      const fid = document.getElementById('dl-ficha-select').value;
      const idx = state.fichas.findIndex((x) => x.id === fid);
      if (idx === -1) { toast('Seleccioná una persona primero.'); return; }
      try {
        const user = DB.getCurrentUser();
        const res = PDF.downloadSingleFichaPDF({ ficha: state.fichas[idx], num: idx + 1, generatedBy: user ? user.name : '' });
        closeModal('modal-download-fichas');
        if (res && res.filename) toast(`Ficha A4 descargada: ${res.filename}`, 'success');
      } catch (err) { toast(err.message); }
    };
    document.getElementById('btn-dl-ficha-all-confirm').onclick = () => {
      try {
        const user = DB.getCurrentUser();
        const res = PDF.downloadAllFichasPDF({ fichas: state.fichas, generatedBy: user ? user.name : '' });
        closeModal('modal-download-fichas');
        if (res && res.filename) toast(`Todas las fichas A4 descargadas: ${res.filename}`, 'success');
      } catch (err) { toast(err.message); }
    };

    // Almacén + Novedades del día
    const btnNov = document.getElementById('btn-novedades-dia');
    if (btnNov) btnNov.onclick = openNovedadesModal;
    const novForm = document.getElementById('novedad-form');
    if (novForm) {
      novForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await DB.addRoperiaNovedad({
            date: state.selectedDate,
            text: document.getElementById('novedad-text-input').value
          });
          document.getElementById('novedad-text-input').value = '';
          toast('Novedad guardada.', 'success');
          await loadAllData();
          renderNovedadesList();
        } catch (err) { toast(err.message); }
      });
    }
    const btnAlmNotas = document.getElementById('btn-almacen-notas');
    if (btnAlmNotas) btnAlmNotas.onclick = openAlmacenNotasModal;
    const almNotaForm = document.getElementById('almacen-nota-form');
    if (almNotaForm) {
      almNotaForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await DB.addAlmacenNota({
            date: todayISO(),
            text: document.getElementById('almacen-nota-text-input').value
          });
          document.getElementById('almacen-nota-text-input').value = '';
          toast('Nota de Almacén guardada.', 'success');
          await loadAllData();
          renderAlmacenNotasList();
        } catch (err) { toast(err.message); }
      });
    }
    const clearMovesBtn = document.getElementById('btn-clear-almacen-moves');
    if (clearMovesBtn) {
      clearMovesBtn.onclick = async () => {
        if (!confirm('¿Limpiar todo el historial de retiros y reposiciones del Almacén?')) return;
        try {
          await DB.clearAlmacenMovements();
          toast('Historial limpiado.');
          await loadAllData();
        } catch (err) { toast(err.message); }
      };
    }
    const freezerForm = document.getElementById('freezer-form');
    if (freezerForm) {
      freezerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fid = document.getElementById('freezer-form-id').value;
        const mode = document.getElementById('freezer-form-mode').value || 'add';
        const f = (state.almacenFreezers || []).find((x) => x.id === fid);
        if (!f) return;
        const entered = Math.max(0, parseInt(document.getElementById('freezer-form-bags').value, 10) || 0);
        const note = document.getElementById('freezer-form-note').value.trim();
        const nextBags = mode === 'add' ? ((f.bags || 0) + Math.max(1, entered)) : entered;
        try {
          await DB.updateAlmacenFreezer(f.id, {
            has_bread: nextBags > 0,
            bags: nextBags,
            note,
            actionType: mode === 'add' ? 'in' : (nextBags !== (f.bags || 0) ? (nextBags > (f.bags || 0) ? 'in' : 'out') : ''),
            actionQty: mode === 'add' ? Math.max(1, entered) : Math.max(1, Math.abs(nextBags - (f.bags || 0)))
          });
          closeModal('modal-freezer');
          toast(`${f.label} actualizado (${nextBags} bolsa${nextBags === 1 ? '' : 's'}).`, 'success');
          await loadAllData();
        } catch (err) { toast(err.message); }
      });
    }

    document.getElementById('btn-add-merienda-card').onclick = () => openAlmacenItemModal(null, 'merienda');
    document.getElementById('btn-add-almacen-item').onclick = () => openAlmacenItemModal(null, 'general');
    document.getElementById('almacen-search').addEventListener('input', renderAlmacenView);
    document.getElementById('btn-clear-almacen-search').onclick = () => {
      document.getElementById('almacen-search').value = '';
      renderAlmacenView();
    };
    document.getElementById('almacen-moves-filter').addEventListener('change', renderAlmacenView);
    document.getElementById('almacen-item-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const expEl = document.getElementById('almacen-item-expiry');
        const saved = await DB.saveAlmacenItem({
          id: document.getElementById('almacen-item-id').value || null,
          section: document.getElementById('almacen-item-section').value || 'general',
          name: document.getElementById('almacen-item-name').value,
          quantity: document.getElementById('almacen-item-qty').value,
          unit: document.getElementById('almacen-item-unit').value,
          expiry_date: expEl ? expEl.value : '',
          notes: document.getElementById('almacen-item-notes').value
        });
        closeModal('modal-almacen-item');
        toast(`"${saved.name}" guardado (${saved.quantity} ${saved.unit}).`, 'success');
        await loadAllData();
      } catch (err) { toast(err.message); }
    });
    document.getElementById('btn-almacen-pdf').onclick = () => {
      try {
        const user = DB.getCurrentUser();
        const res = PDF.downloadAlmacenPDF({
          items: state.almacenItems,
          freezers: state.almacenFreezers,
          movements: state.almacenMovements,
          generatedBy: user ? user.name : ''
        });
        if (res && res.filename) toast(`Reporte Almacén PDF descargado: ${res.filename}`, 'success');
      } catch (err) { toast(err.message); }
    };

    document.getElementById('btn-download-single-ficha').onclick = () => {
      const idx = state.fichas.findIndex((x) => x.id === state.activeFichaDetailId);
      if (idx === -1) return;
      try {
        const user = DB.getCurrentUser();
        const res = PDF.downloadSingleFichaPDF({ ficha: state.fichas[idx], num: idx + 1, generatedBy: user ? user.name : '' });
        if (res && res.filename) toast(`Ficha A4 descargada: ${res.filename}`, 'success');
      } catch (err) { toast(err.message); }
    };

    document.getElementById('btn-reset-ficha-form').onclick = resetFichaForm;
    document.getElementById('btn-ficha-remove-photo').onclick = () => setFichaPhotoPreview('');

    ['ficha-photo-camera', 'ficha-photo-file'].forEach((id) => {
      document.getElementById(id).addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          setFichaPhotoPreview(await compressImageToDataURL(f));
          toast('Foto cargada en la Ficha.', 'success');
        } catch (err) { toast(err.message); }
        e.target.value = '';
      });
    });

    document.getElementById('ficha-doc-input').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      for (const f of files) {
        if (f.size > 2.2 * 1024 * 1024) {
          toast(`"${f.name}" supera 2 MB. Elegí un archivo más liviano.`);
          continue;
        }
        try {
          const dataUrl = f.type.startsWith('image/')
            ? await compressImageToDataURL(f, 1100, 0.75)
            : await readFileAsDataURL(f);
          state.fichaAttachments.push({ name: f.name, type: f.type || 'application/octet-stream', dataUrl });
        } catch (err) { toast(err.message); }
      }
      renderFichaAttachmentsList();
      e.target.value = '';
    });

    document.getElementById('ficha-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const id = document.getElementById('ficha-id').value || null;
        const saved = await DB.saveFicha({
          id,
          first_name: document.getElementById('ficha-firstname').value,
          last_name: document.getElementById('ficha-lastname').value,
          gender: document.getElementById('ficha-gender').value,
          age: document.getElementById('ficha-age').value,
          dni: document.getElementById('ficha-dni').value,
          dni_status: document.getElementById('ficha-dni-status').value,
          cuil: document.getElementById('ficha-cuil').value,
          phone: document.getElementById('ficha-phone').value,
          birth_date: document.getElementById('ficha-birthdate').value,
          birth_place: document.getElementById('ficha-birthplace').value,
          current_location: document.getElementById('ficha-location').value,
          reference_address: document.getElementById('ficha-ref-address').value,
          family_group: document.getElementById('ficha-family').value,
          family_phone: document.getElementById('ficha-family-phone').value,
          health: document.getElementById('ficha-health').value,
          education: document.getElementById('ficha-education').value,
          trade: document.getElementById('ficha-trade').value,
          jobs: document.getElementById('ficha-jobs').value,
          institutions: document.getElementById('ficha-institutions').value,
          observations: document.getElementById('ficha-observations').value,
          photo_url: document.getElementById('ficha-photo-data').value,
          attachments: state.fichaAttachments
        });
        resetFichaForm();
        document.getElementById('ficha-form-card').hidden = true;
        document.getElementById('btn-toggle-ficha-form').textContent = '+ Cargar Ficha';
        toast(id ? `Ficha de ${saved.full_name} actualizada.` : `Ficha de ${saved.full_name} guardada.`, 'success');
        await loadAllData();
      } catch (err) { toast(err.message); }
    });

    document.getElementById('ficha-search').addEventListener('input', renderFichaStatsAndCards);
    document.getElementById('btn-clear-ficha-search').onclick = () => {
      document.getElementById('ficha-search').value = '';
      renderFichaStatsAndCards();
    };
    document.getElementById('btn-toggle-ficha-expand').onclick = () => {
      state.fichasExpanded = !state.fichasExpanded;
      renderFichaStatsAndCards();
    };
    document.getElementById('btn-collapse-ficha-top').onclick = () => {
      state.fichasExpanded = false;
      renderFichaStatsAndCards();
    };
    document.getElementById('btn-jump-ficha-stats').onclick = () => {
      const panel = document.getElementById('ficha-stats-panel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    document.getElementById('btn-edit-ficha').onclick = () => {
      const f = state.fichas.find((x) => x.id === state.activeFichaDetailId);
      closeModal('modal-ficha-detail');
      if (f) loadFichaIntoForm(f);
    };

    document.getElementById('btn-delete-ficha').onclick = async () => {
      const f = state.fichas.find((x) => x.id === state.activeFichaDetailId);
      if (!f) return;
      if (!confirm(`¿Eliminar la ficha confidencial de ${f.full_name}?`)) return;
      try {
        await DB.deleteFicha(f.id);
        closeModal('modal-ficha-detail');
        toast('Ficha eliminada.');
        await loadAllData();
      } catch (err) { toast(err.message); }
    };

    // Manual PDF + Anexos
    document.getElementById('input-upload-manual').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        await DB.saveManualPDF(f);
        toast('Manual PDF cargado correctamente.', 'success');
        await renderManualView();
      } catch (err) { toast(err.message); }
      e.target.value = '';
    });
    document.getElementById('btn-delete-manual').onclick = async () => {
      if (!confirm('¿Quitar el Manual principal?')) return;
      try {
        await DB.deleteManualPDF();
        toast('Manual quitado.');
        await renderManualView();
      } catch (err) { toast(err.message); }
    };

    document.getElementById('manual-cover-frame').onclick = () => {
      const dl = document.getElementById('btn-download-manual');
      if (dl && dl.href) dl.click();
    };
    document.getElementById('btn-pdf-rotate-landscape').onclick = async () => {
      if (!activeReaderPayload || !activeReaderPayload.buffer) return;
      activeReaderRotation = activeReaderRotation === 0 ? 90 : 0;
      const pagesWrap = document.getElementById('pdf-reader-pages');
      const iframeEl = document.getElementById('pdf-reader-iframe');
      await renderPdfPagesInto(pagesWrap, iframeEl, activeReaderPayload.buffer, 1.55, 1, activeReaderRotation);
    };

    document.getElementById('btn-open-add-anexo').onclick = () => {
      document.getElementById('add-anexo-form').reset();
      openModal('modal-add-anexo');
    };
    document.getElementById('anexo-file-input').addEventListener('change', (e) => {
      const f = e.target.files[0];
      const titleInp = document.getElementById('anexo-title-input');
      if (f && !titleInp.value.trim()) {
        titleInp.value = f.name.replace(/\.pdf$/i, '');
      }
    });
    document.getElementById('add-anexo-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fileInp = document.getElementById('anexo-file-input');
      const titleInp = document.getElementById('anexo-title-input');
      if (!fileInp.files[0]) { toast('Elegí un archivo PDF.'); return; }
      try {
        await DB.addManualAnexo(fileInp.files[0], titleInp.value);
        closeModal('modal-add-anexo');
        toast('Anexo agregado correctamente.', 'success');
        await renderManualView();
      } catch (err) { toast(err.message); }
    });

    // Videos de la Fundación (portada horizontal + link Drive)
    const setVideoThumbPreview = (dataUrl) => {
      document.getElementById('video-thumb-data').value = dataUrl || '';
      const box = document.getElementById('video-thumb-preview');
      const rmBtn = document.getElementById('btn-remove-video-thumb');
      if (dataUrl) {
        box.innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="Portada" />`;
        rmBtn.hidden = false;
      } else {
        box.innerHTML = '<span class="muted-text" style="font-size:0.84rem;">Sin portada cargada (formato horizontal 16:9)</span>';
        rmBtn.hidden = true;
      }
    };
    document.getElementById('btn-open-add-video').onclick = () => {
      document.getElementById('add-video-form').reset();
      setVideoThumbPreview('');
      openModal('modal-add-video');
    };
    document.getElementById('btn-remove-video-thumb').onclick = () => setVideoThumbPreview('');
    document.getElementById('video-thumb-file').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        setVideoThumbPreview(await compressImageToDataURL(f, 820, 0.78));
        toast('Portada cargada.', 'success');
      } catch (err) { toast(err.message); }
      e.target.value = '';
    });
    document.getElementById('add-video-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await DB.addFoundationVideo({
          title: document.getElementById('video-title-input').value,
          link_url: document.getElementById('video-link-input').value,
          thumb_url: document.getElementById('video-thumb-data').value
        });
        closeModal('modal-add-video');
        toast('Video guardado en Manual y Videos.', 'success');
        await renderManualView();
      } catch (err) { toast(err.message); }
    });

    // Admin
    document.getElementById('btn-mark-notifs-seen').onclick = async () => {
      await DB.markAllRegistrationsSeen();
      toast('Avisos marcados como leídos.');
      await renderAdminView();
      await refreshAdminNotificationsBadge();
    };
    document.getElementById('btn-sync-initial-padron').onclick = async () => {
      try {
        const added = await DB.syncInitialPadronToActiveStore();
        toast(added > 0 ? `Se cargaron ${added} personas del Padrón oficial.` : 'Las 177 personas del Padrón ya están cargadas.', 'success');
        await loadAllData();
      } catch (err) { toast(err.message); }
    };

    // Estadísticas y PDF
    document.getElementById('btn-day-pdf').onclick = exportDayPDF;
    document.querySelectorAll('.period-tab').forEach((tab) => {
      tab.onclick = () => setReportPeriodTab(tab.getAttribute('data-period'));
    });
    ['report-day-input', 'report-week-input', 'report-month-input', 'report-year-input', 'report-from-input', 'report-to-input'].forEach(
      (id) => document.getElementById(id).addEventListener('change', renderStatsView)
    );
    document.getElementById('btn-export-report-pdf').onclick = exportCurrentReportPDF;

    // Nube
    document.getElementById('btn-auth-cloud-setup').onclick = () => openModal('modal-cloud-quick');

    document.getElementById('cloud-quick-form').addEventListener('submit', (e) => {
      e.preventDefault();
      DB.setCloudConfig(document.getElementById('quick-sb-url').value, document.getElementById('quick-sb-key').value);
      closeModal('modal-cloud-quick');
      toast('Supabase conectado.', 'success');
      renderAuthOrApp();
    });
    document.getElementById('btn-quick-local').onclick = () => {
      DB.clearCloudConfig();
      closeModal('modal-cloud-quick');
      toast('Modo Local activado.');
      renderAuthOrApp();
    };
    document.getElementById('cloud-config-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const u = document.getElementById('cfg-supabase-url').value.trim();
      const k = document.getElementById('cfg-supabase-key').value.trim();
      if (!u || !k) { toast('Completá URL y Anon Key.'); return; }
      DB.setCloudConfig(u, k);
      toast('Conectado a Supabase. Volvé a iniciar sesión para sincronizar.', 'success');
      renderAuthOrApp();
    });
    document.getElementById('btn-disconnect-cloud').onclick = () => {
      DB.clearCloudConfig();
      toast('Modo Local activado.');
      renderAuthOrApp();
    };
    document.getElementById('btn-copy-share-link').onclick = async () => {
      const cfg = DB.getCloudConfig();
      if (!cfg) { toast('Primero guardá la configuración de Supabase.'); return; }
      const shareUrl = `${window.location.origin}${window.location.pathname}?sb_url=${encodeURIComponent(cfg.url)}&sb_key=${encodeURIComponent(cfg.key)}`;
      try { await navigator.clipboard.writeText(shareUrl); toast('Enlace compartido copiado.', 'success'); }
      catch (_) { prompt('Copiá este enlace:', shareUrl); }
    };

    document.getElementById('btn-export-json').onclick = async () => {
      const json = await DB.exportBackupJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ObraBanadores_Respaldo_${todayISO()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast('Respaldo descargado.', 'success');
    };
    document.getElementById('input-import-json').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        await DB.importBackupJSON(await f.text());
        toast('Respaldo restaurado.', 'success');
        await loadAllData();
      } catch (err) { toast(err.message); }
      e.target.value = '';
    });

    document.querySelectorAll('[data-close-modal]').forEach((b) => {
      b.onclick = () => closeModal(b.getAttribute('data-close-modal'));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.hidden = true; });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyThemeUI(DB.getTheme());
    injectIcons();
    setupPWA();
    initStatsInputs();
    bindEvents();
    setupMobileBackNavigation();
    startInactivityWatcher();
    renderAuthOrApp();
  });
})();
