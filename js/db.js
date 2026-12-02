/**
 * Capa de datos — Obra Bañadores — Salta
 * - Sesión persistente por 5 minutos de inactividad (incluso si se cierra la app sin querer)
 * - Ingreso rápido con Huella Digital (WebAuthn Platform Authenticator)
 * - Solapa Ficha confidencial con contraseña distinta a la de ingreso + autorización del Administrador
 * - Notificaciones al Administrador ante nuevos registros y solicitudes de acceso a Ficha
 * - Cruce estricto de Nombre, Apellido, DNI y Edad entre Entregas, Padrón y Ficha
 *   (la foto SOLO se comparte entre solapas cuando Nombre+Apellido y DNI coinciden)
 * - Padrón inicial real de 177 personas pre-cargado
 */
window.RoperiaDB = (() => {
  const ADMIN_EMAIL = 'fmatias.salta@gmail.com';
  const SESSION_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutos exactos

  const KEYS = {
    USERS: 'roperia_obs_users_v5',
    SESSION: 'roperia_obs_session_v5',
    BIOMETRIC: 'roperia_obs_biometric_v1',
    LAST_EMAIL: 'roperia_obs_last_email_v1',
    BENEFICIARIES: 'roperia_obs_beneficiaries_v4',
    DELIVERIES: 'roperia_obs_deliveries_v4',
    FICHAS: 'roperia_obs_fichas_v2',
    CLOUD_CFG: 'roperia_ma_cloud_cfg_v1',
    THEME: 'roperia_obs_theme_v1',
    PADRON_SEEDED: 'roperia_obs_padron_pdf_v2',
    ALMACEN_ITEMS: 'roperia_obs_almacen_items_v1',
    ALMACEN_MOVES: 'roperia_obs_almacen_moves_v1',
    ALMACEN_FREEZERS: 'roperia_obs_almacen_freezers_v1',
    VIDEOS: 'roperia_obs_videos_v1'
  };

  const GARMENT_KEYS = ['remeras', 'pantalones', 'abrigo', 'medias', 'ropa_interior', 'zapatillas'];

  const GARMENT_SIZES = {
    remeras: ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'],
    pantalones: ['36', '38', '40', '42', '44', '46', '48', '50'],
    abrigo: ['S', 'M', 'L', 'XL', 'XXL'],
    zapatillas: ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45'],
    medias: ['Único', '35–39', '40–45'],
    ropa_interior: ['S', 'M', 'L', 'XL', 'XXL']
  };

  // Migrar usuarios previos v4 si existen
  (function migratePrevUsers() {
    try {
      const oldU = localStorage.getItem('roperia_obs_users_v4');
      if (!localStorage.getItem(KEYS.USERS) && oldU) {
        const parsed = JSON.parse(oldU);
        if (Array.isArray(parsed)) {
          localStorage.setItem(KEYS.USERS, JSON.stringify(parsed.map((u) => Object.assign({
            admin_seen: u.email === ADMIN_EMAIL,
            ficha_access_status: u.email === ADMIN_EMAIL ? 'approved' : 'none',
            ficha_pass_hash: '',
            ficha_pass_salt: '',
            ficha_requested_at: ''
          }, u))));
        }
      }
    } catch (_) {}
  })();

  (function applyUrlCloudParams() {
    try {
      const params = new URLSearchParams(window.location.search);
      const url = (params.get('sb_url') || '').trim();
      const key = (params.get('sb_key') || '').trim();
      if (url && key) {
        localStorage.setItem(KEYS.CLOUD_CFG, JSON.stringify({ url: url.replace(/\/+$/, ''), key }));
        window.history.replaceState({}, document.title, window.location.origin + window.location.pathname);
      }
    } catch (_) {}
  })();

  function formatDisplayName(lastName, firstName) {
    const ln = String(lastName || '').trim();
    const fn = String(firstName || '').trim();
    if (ln && fn) return `${ln}, ${fn}`;
    return ln || fn || 'Sin nombre';
  }

  function normalizeTextKey(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  function normalizeDni(dni) {
    return String(dni || '').replace(/\D+/g, '').trim();
  }

  function normalizeGender(val) {
    const g = String(val || '').trim().toLowerCase();
    if (g === 'otros' || g === 'otro' || g === 'o' || g === 'x') return 'Otros';
    if (g === 'mujer' || g === 'f' || g.startsWith('fem') || (g.startsWith('m') && !g.startsWith('mas'))) return 'Mujer';
    return 'Hombre';
  }

  function buildPersonNameKey(lastName, firstName, fullName) {
    const ln = String(lastName || '').trim();
    const fn = String(firstName || '').trim();
    if (ln || fn) return normalizeTextKey(`${ln} ${fn}`);
    return normalizeTextKey(fullName || '');
  }

  function isStrictNameAndDniMatch(a, b) {
    const dniA = normalizeDni(a.dni);
    const dniB = normalizeDni(b.dni);
    if (!dniA || !dniB || dniA !== dniB) return false;
    const keyA = buildPersonNameKey(a.last_name, a.first_name, a.full_name);
    const keyB = buildPersonNameKey(b.last_name, b.first_name, b.full_name);
    return Boolean(keyA && keyB && keyA === keyB);
  }

  function getTheme() {
    try { return localStorage.getItem(KEYS.THEME) === 'dark' ? 'dark' : 'light'; } catch (_) { return 'light'; }
  }

  function setTheme(mode) {
    const clean = mode === 'dark' ? 'dark' : 'light';
    try { localStorage.setItem(KEYS.THEME, clean); } catch (_) {}
    document.documentElement.setAttribute('data-theme', clean);
    return clean;
  }

  function normalizeCloudUrl(raw) {
    return String(raw || '')
      .trim()
      .replace(/\/(rest|auth|storage|realtime)\/v\d+\/?.*$/i, '')
      .replace(/\/+$/, '');
  }

  function getCloudConfig() {
    try {
      const stored = JSON.parse(localStorage.getItem(KEYS.CLOUD_CFG) || 'null');
      if (stored && stored.url && stored.key) {
        const cleanUrl = normalizeCloudUrl(stored.url);
        const cleanKey = String(stored.key).trim();
        if (cleanUrl && cleanKey) return { url: cleanUrl, key: cleanKey };
      }
    } catch (_) {}
    const fileCfg = window.ROPERIA_CONFIG || {};
    if (fileCfg.SUPABASE_URL && fileCfg.SUPABASE_ANON_KEY) {
      return {
        url: normalizeCloudUrl(fileCfg.SUPABASE_URL),
        key: String(fileCfg.SUPABASE_ANON_KEY).trim()
      };
    }
    return null;
  }

  function isCloudMode() { return Boolean(getCloudConfig()); }

  function setCloudConfig(url, key) {
    const cleanUrl = normalizeCloudUrl(url);
    const cleanKey = String(key || '').trim();
    if (!cleanUrl || !cleanKey) localStorage.removeItem(KEYS.CLOUD_CFG);
    else localStorage.setItem(KEYS.CLOUD_CFG, JSON.stringify({ url: cleanUrl, key: cleanKey }));
    localStorage.removeItem(KEYS.SESSION);
  }

  function clearCloudConfig() {
    localStorage.removeItem(KEYS.CLOUD_CFG);
    localStorage.removeItem(KEYS.SESSION);
  }

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  async function hashPassword(password, salt) {
    const input = `${salt}::${password}`;
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch (_) {}
    }
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'fnv_' + (h >>> 0).toString(16);
  }

  // =========================================================================
  // PETICIONES SUPABASE
  // =========================================================================
  async function supabaseRequest(path, options = {}) {
    const cfg = getCloudConfig();
    if (!cfg) throw new Error('Supabase no configurado');
    const session = getSession();
    const headers = Object.assign({ apikey: cfg.key, 'Content-Type': 'application/json' }, options.headers || {});
    if (session && session.access_token && !options.noAuth) {
      headers.Authorization = `Bearer ${session.access_token}`;
    } else if (!headers.Authorization && !String(cfg.key).startsWith('sb_publishable_')) {
      headers.Authorization = `Bearer ${cfg.key}`;
    }

    const res = await fetch(`${cfg.url}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }

    if (!res.ok) {
      const msg = (data && (data.msg || data.error_description || data.message || data.hint)) || `Error de nube (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  function isStandaloneApp() {
    try {
      return Boolean(
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true
      );
    } catch (_) { return false; }
  }

  async function syncCloudProfile(user, isNewSignup = false) {
    if (!isCloudMode() || !user || !user.id) return;
    try {
      const payload = {
        id: user.id,
        email: user.email,
        full_name: user.name,
        role: user.role,
        last_login_at: new Date().toISOString()
      };
      if (isStandaloneApp()) payload.pwa_installed = true;
      if (isNewSignup) {
        const isAdm = user.role === 'admin';
        payload.account_status = isAdm ? 'approved' : 'pending';
        payload.active = isAdm;
        payload.can_edit_roperia = isAdm;
        payload.can_edit_almacen = isAdm;
        payload.admin_seen = isAdm;
        payload.ficha_access_status = isAdm ? 'approved' : 'none';
      }
      await supabaseRequest('/rest/v1/user_profiles?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: payload
      });
    } catch (_) {}
  }

  async function markCurrentDeviceInstalled() {
    const u = getCurrentUser();
    if (!u) return;
    if (isCloudMode()) {
      try {
        await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(u.id)}`, {
          method: 'PATCH',
          body: { pwa_installed: true }
        });
      } catch (_) {}
      return;
    }
    const users = readJSON(KEYS.USERS, []);
    const rec = users.find((x) => x.email === u.email);
    if (rec && !rec.pwa_installed) {
      rec.pwa_installed = true;
      writeJSON(KEYS.USERS, users);
    }
  }

  // =========================================================================
  // SESIÓN CON TIEMPO DE 5 MINUTOS (SE MANTIENE ABIERTA 5 MIN SI SALÍS)
  // =========================================================================
  function getSession() {
    const s = readJSON(KEYS.SESSION, null);
    if (!s || !s.user) return null;
    const expectedMode = isCloudMode() ? 'cloud' : 'local';
    if (s.mode !== expectedMode) return null;
    const lastAct = Number(s.lastActivityAt || 0);
    if (!lastAct || (Date.now() - lastAct) >= SESSION_TIMEOUT_MS) {
      localStorage.removeItem(KEYS.SESSION);
      return null;
    }
    return s;
  }

  function touchSessionActivity() {
    const s = readJSON(KEYS.SESSION, null);
    if (!s || !s.user) return false;
    if ((Date.now() - Number(s.lastActivityAt || 0)) >= SESSION_TIMEOUT_MS) {
      localStorage.removeItem(KEYS.SESSION);
      return false;
    }
    s.lastActivityAt = Date.now();
    writeJSON(KEYS.SESSION, s);
    return true;
  }

  function isSessionExpired() {
    const raw = readJSON(KEYS.SESSION, null);
    if (!raw || !raw.user) return false;
    return (Date.now() - Number(raw.lastActivityAt || 0)) >= SESSION_TIMEOUT_MS;
  }

  function getCurrentUser() {
    const s = getSession();
    return s ? s.user : null;
  }

  function isAdmin() {
    const u = getCurrentUser();
    return Boolean(u && u.role === 'admin');
  }

  function canEditRoperia() {
    const s = getSession();
    if (!s || !s.user) return false;
    if (s.user.role === 'admin') return true;
    if (!isCloudMode()) {
      const users = readJSON(KEYS.USERS, []);
      const rec = users.find((x) => x.email === s.user.email);
      if (rec) return Boolean(rec.can_edit_roperia);
    }
    return Boolean(s.user.can_edit_roperia);
  }

  function canEditAlmacen() {
    const s = getSession();
    if (!s || !s.user) return false;
    if (s.user.role === 'admin') return true;
    if (!isCloudMode()) {
      const users = readJSON(KEYS.USERS, []);
      const rec = users.find((x) => x.email === s.user.email);
      if (rec) return Boolean(rec.can_edit_almacen);
    }
    return Boolean(s.user.can_edit_almacen);
  }

  async function refreshCurrentUserPermissions() {
    const s = getSession();
    if (!s || !s.user) return;
    if (s.user.role === 'admin' || String(s.user.email || '').toLowerCase() === ADMIN_EMAIL) {
      s.user.role = 'admin';
      s.user.can_edit_roperia = true;
      s.user.can_edit_almacen = true;
      writeJSON(KEYS.SESSION, s);
      return;
    }
    if (isCloudMode()) {
      const rows = await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(s.user.id)}&select=account_status,active,can_edit_roperia,can_edit_almacen,ficha_access_status`);
      const prof = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!prof || prof.account_status === 'expelled' || prof.account_status === 'pending' || prof.active === false) {
        logout();
        throw new Error('__ACCOUNT_REVOKED__');
      }
      s.user.can_edit_roperia = Boolean(prof.can_edit_roperia);
      s.user.can_edit_almacen = Boolean(prof.can_edit_almacen);
      writeJSON(KEYS.SESSION, s);
      return;
    }
    const users = readJSON(KEYS.USERS, []);
    const rec = users.find((x) => x.email === s.user.email);
    if (!rec || rec.account_status === 'expelled' || rec.account_status === 'pending' || rec.active === false) {
      logout();
      throw new Error('__ACCOUNT_REVOKED__');
    }
    s.user.can_edit_roperia = Boolean(rec.can_edit_roperia);
    s.user.can_edit_almacen = Boolean(rec.can_edit_almacen);
    writeJSON(KEYS.SESSION, s);
  }

  function isFichaUnlocked() {
    const s = getSession();
    return Boolean(s && s.fichaUnlocked === true);
  }

  function setFichaUnlocked(val) {
    const s = getSession();
    if (!s) return;
    s.fichaUnlocked = Boolean(val);
    s.lastActivityAt = Date.now();
    writeJSON(KEYS.SESSION, s);
  }

  function getLastLoginEmail() {
    try { return localStorage.getItem(KEYS.LAST_EMAIL) || ''; } catch (_) { return ''; }
  }

  // =========================================================================
  // AUTENTICACIÓN POR CONTRASEÑA
  // =========================================================================
  // Envío automático de notificación por correo al Administrador (FormSubmit gratuito por HTTPS)
  function notifyAdminByEmail({ subject, message, userName, userEmail }) {
    try {
      if (!/^https?:$/.test(window.location.protocol)) return;
      if (String(userEmail || '').toLowerCase() === ADMIN_EMAIL) return;
      fetch(`https://formsubmit.co/ajax/${encodeURIComponent(ADMIN_EMAIL)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          _subject: subject || 'Obra Bañadores — Notificación de Usuario',
          _template: 'table',
          _captcha: 'false',
          Usuario: userName || 'Sin nombre',
          Correo: userEmail || '',
          Detalle: message || '',
          Fecha: new Date().toLocaleString('es-AR')
        })
      }).catch(() => {});
    } catch (_) {}
  }

  async function register({ firstName, lastName, email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const fn = String(firstName || '').trim();
    const ln = String(lastName || '').trim();
    const fullName = [fn, ln].filter(Boolean).join(' ').trim();
    const pass = String(password || '');

    if (!fn || !ln) throw new Error('Completá tu nombre y apellido.');
    if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('Ingresá una dirección de correo válida.');
    if (pass.length < 4) throw new Error('Elegí una contraseña de al menos 4 caracteres.');

    const role = cleanEmail === ADMIN_EMAIL ? 'admin' : 'volunteer';
    localStorage.setItem(KEYS.LAST_EMAIL, cleanEmail);

    if (isCloudMode()) {
      const cloudPass = pass.length < 6 ? `${pass}__obs` : pass;
      const data = await supabaseRequest('/auth/v1/signup', {
        method: 'POST',
        noAuth: true,
        body: { email: cleanEmail, password: cloudPass, data: { full_name: fullName, role } }
      });
      if (!data.access_token) {
        throw new Error('Cuenta creada. Desactivá "Confirm email" en Supabase Auth para registro inmediato.');
      }
      const user = { id: data.user.id, email: data.user.email, name: fullName, role };
      const loginHash = await hashPassword(pass, user.id);
      writeJSON(KEYS.SESSION, {
        mode: 'cloud',
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        user,
        loginCheckHash: loginHash,
        fichaUnlocked: false,
        lastActivityAt: Date.now()
      });
      await syncCloudProfile(user, true);

      if (role !== 'admin') {
        notifyAdminByEmail({
          subject: `Obra Bañadores: Solicitud de ingreso (${fullName})`,
          message: `${fullName} (${cleanEmail}) creó una cuenta y solicita tu autorización para ingresar a la app de Obra Bañadores. Abrí la app para Aceptar o Rechazar.`,
          userName: fullName,
          userEmail: cleanEmail
        });
        localStorage.removeItem(KEYS.SESSION);
        return { pendingApproval: true, user };
      }
      return { pendingApproval: false, user };
    }

    const users = readJSON(KEYS.USERS, []);
    const dup = users.find((u) => u.email === cleanEmail);
    if (dup) {
      if (dup.account_status === 'expelled') {
        throw new Error('Este correo fue restringido por el Administrador y no puede volver a registrarse.');
      }
      if (dup.account_status === 'pending') {
        throw new Error('Tu solicitud con este correo ya fue enviada y espera aprobación del Administrador.');
      }
      throw new Error('Ese correo ya está registrado. Tocá "Iniciar sesión" e ingresá con tu contraseña.');
    }

    const isAdm = role === 'admin';
    const salt = generateId();
    const passHash = await hashPassword(pass, salt);
    const created = {
      id: generateId(),
      name: fullName,
      email: cleanEmail,
      role,
      account_status: isAdm ? 'approved' : 'pending',
      active: isAdm,
      can_edit_roperia: isAdm,
      can_edit_almacen: isAdm,
      pwa_installed: isStandaloneApp(),
      admin_seen: isAdm,
      ficha_access_status: isAdm ? 'approved' : 'none',
      ficha_pass_hash: '',
      ficha_pass_salt: '',
      ficha_requested_at: '',
      salt,
      passHash,
      created_at: new Date().toISOString(),
      last_login_at: new Date().toISOString()
    };
    users.push(created);
    writeJSON(KEYS.USERS, users);

    const publicUser = { id: created.id, name: created.name, email: created.email, role: created.role };
    if (!isAdm) {
      notifyAdminByEmail({
        subject: `Obra Bañadores: Solicitud de ingreso (${fullName})`,
        message: `${fullName} (${cleanEmail}) creó una cuenta y solicita tu autorización para ingresar a la app de Obra Bañadores. Abrí la app para Aceptar o Rechazar.`,
        userName: fullName,
        userEmail: cleanEmail
      });
      return { pendingApproval: true, user: publicUser };
    }

    const loginHash = await hashPassword(pass, created.id);
    writeJSON(KEYS.SESSION, {
      mode: 'local',
      user: publicUser,
      loginCheckHash: loginHash,
      fichaUnlocked: false,
      lastActivityAt: Date.now()
    });
    return { pendingApproval: false, user: publicUser };
  }

  async function login({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const pass = String(password || '');

    if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('Ingresá tu correo electrónico.');
    if (!pass) throw new Error('Ingresá tu contraseña.');

    const role = cleanEmail === ADMIN_EMAIL ? 'admin' : 'volunteer';
    localStorage.setItem(KEYS.LAST_EMAIL, cleanEmail);

    if (isCloudMode()) {
      const cloudPass = pass.length < 6 ? `${pass}__obs` : pass;
      const data = await supabaseRequest('/auth/v1/token?grant_type=password', {
        method: 'POST',
        noAuth: true,
        body: { email: cleanEmail, password: cloudPass }
      });
      const u = data.user || {};
      const user = {
        id: u.id,
        email: u.email,
        name: (u.user_metadata && u.user_metadata.full_name) || u.email,
        role
      };
      const loginHash = await hashPassword(pass, user.id);
      writeJSON(KEYS.SESSION, {
        mode: 'cloud',
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        user,
        loginCheckHash: loginHash,
        fichaUnlocked: false,
        lastActivityAt: Date.now()
      });

      if (role !== 'admin') {
        const rows = await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(user.id)}&select=account_status,active`);
        const prof = Array.isArray(rows) && rows[0] ? rows[0] : null;
        if (!prof) {
          localStorage.removeItem(KEYS.SESSION);
          throw new Error('Tu acceso fue eliminado por el Administrador.');
        }
        if (prof.account_status === 'pending') {
          localStorage.removeItem(KEYS.SESSION);
          throw new Error('Tu cuenta está pendiente de autorización del Administrador.');
        }
        if (prof.account_status === 'expelled' || prof.active === false) {
          localStorage.removeItem(KEYS.SESSION);
          throw new Error('Tu acceso fue eliminado o restringido por el Administrador.');
        }
      }
      await syncCloudProfile(user, false);
      return user;
    }

    const users = readJSON(KEYS.USERS, []);
    const existing = users.find((u) => u.email === cleanEmail);
    if (!existing) {
      throw new Error('No encontramos una cuenta con ese correo. Tocá "Crear cuenta" para registrarte.');
    }
    const candidate = await hashPassword(pass, existing.salt);
    if (candidate !== existing.passHash) {
      throw new Error('Contraseña incorrecta. Verificala e intentá de nuevo.');
    }
    if (role !== 'admin') {
      if (existing.account_status === 'pending') {
        throw new Error('Tu cuenta está pendiente de autorización del Administrador.');
      }
      if (existing.account_status === 'expelled' || existing.active === false) {
        throw new Error('Tu acceso fue restringido o expulsado por el Administrador.');
      }
    }
    existing.last_login_at = new Date().toISOString();
    existing.role = role;
    if (isStandaloneApp()) existing.pwa_installed = true;
    if (role === 'admin') {
      existing.account_status = 'approved';
      existing.active = true;
      existing.ficha_access_status = 'approved';
      existing.admin_seen = true;
    }
    writeJSON(KEYS.USERS, users);

    const publicUser = { id: existing.id, name: existing.name, email: existing.email, role };
    const loginHash = await hashPassword(pass, existing.id);
    writeJSON(KEYS.SESSION, {
      mode: 'local',
      user: publicUser,
      loginCheckHash: loginHash,
      fichaUnlocked: false,
      lastActivityAt: Date.now()
    });
    return publicUser;
  }

  function logout() {
    localStorage.removeItem(KEYS.SESSION);
  }

  // =========================================================================
  // HUELLA DIGITAL (WEBAUTHN — SOLO AUTENTICADOR BIOMÉTRICO DEL DISPOSITIVO)
  // =========================================================================
  function bufToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToBuf(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  async function isFingerprintHardwareAvailable() {
    try {
      if (!window.PublicKeyCredential || !navigator.credentials) return false;
      if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch (_) {
      return false;
    }
  }

  function getSavedFingerprintMeta(email) {
    const map = readJSON(KEYS.BIOMETRIC, {});
    if (email) {
      const clean = String(email).trim().toLowerCase();
      return map[clean] || null;
    }
    const last = getLastLoginEmail();
    if (last && map[last]) return map[last];
    const all = Object.values(map);
    return all.length ? all[0] : null;
  }

  function hasFingerprintForCurrentUser() {
    const u = getCurrentUser();
    return Boolean(u && getSavedFingerprintMeta(u.email));
  }

  async function enableFingerprintForCurrentUser() {
    const user = getCurrentUser();
    const session = getSession();
    if (!user || !session) throw new Error('Debés iniciar sesión primero.');
    const ok = await isFingerprintHardwareAvailable();
    if (!ok) {
      throw new Error('Este dispositivo o navegador no tiene lector de huella digital habilitado (requiere HTTPS y sensor biométrico).');
    }

    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);
    const userIdBytes = new TextEncoder().encode(user.id || user.email);

    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'Obra Bañadores — Salta' },
        user: {
          id: userIdBytes,
          name: user.email,
          displayName: user.name
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 }
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred'
        },
        timeout: 60000,
        attestation: 'none'
      }
    });

    if (!cred || !cred.rawId) throw new Error('No se completó el registro de la huella digital.');

    const map = readJSON(KEYS.BIOMETRIC, {});
    map[user.email] = {
      credentialId: bufToBase64(cred.rawId),
      user,
      mode: session.mode,
      access_token: session.access_token || '',
      refresh_token: session.refresh_token || '',
      loginCheckHash: session.loginCheckHash || '',
      registeredAt: new Date().toISOString()
    };
    writeJSON(KEYS.BIOMETRIC, map);
    return true;
  }

  function disableFingerprintForCurrentUser() {
    const u = getCurrentUser();
    if (!u) return;
    const map = readJSON(KEYS.BIOMETRIC, {});
    delete map[u.email];
    writeJSON(KEYS.BIOMETRIC, map);
  }

  async function loginWithFingerprint(preferredEmail = '') {
    const ok = await isFingerprintHardwareAvailable();
    if (!ok) throw new Error('Lector de huella digital no disponible en este dispositivo.');

    const meta = getSavedFingerprintMeta(preferredEmail);
    if (!meta || !meta.credentialId) {
      throw new Error('Todavía no activaste la huella digital en este dispositivo. Ingresá con tu clave y activala en Configuración.');
    }

    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{
          id: base64ToBuf(meta.credentialId),
          type: 'public-key',
          transports: ['internal']
        }],
        userVerification: 'required',
        timeout: 60000
      }
    });

    if (!assertion) throw new Error('No se pudo validar la huella digital.');

    // Verificar que la cuenta siga activa en modo local
    if (!isCloudMode()) {
      const users = readJSON(KEYS.USERS, []);
      const existing = users.find((u) => u.email === meta.user.email);
      if (existing && existing.active === false) {
        throw new Error('Tu acceso fue pausado por el Administrador.');
      }
    }

    const expectedMode = isCloudMode() ? 'cloud' : 'local';
    if (meta.mode !== expectedMode) {
      throw new Error('Cambió el modo de conexión. Ingresá con tu contraseña para reactivar la huella.');
    }

    localStorage.setItem(KEYS.LAST_EMAIL, meta.user.email);
    writeJSON(KEYS.SESSION, {
      mode: expectedMode,
      access_token: meta.access_token || '',
      refresh_token: meta.refresh_token || '',
      user: meta.user,
      loginCheckHash: meta.loginCheckHash || '',
      fichaUnlocked: false,
      lastActivityAt: Date.now()
    });
    return meta.user;
  }

  // =========================================================================
  // AUTORIZACIÓN CONFIDENCIAL DE FICHAS + NOTIFICACIONES AL ADMINISTRADOR
  // =========================================================================
  async function getCurrentUserRecord() {
    const u = getCurrentUser();
    if (!u) return null;
    if (isCloudMode()) {
      try {
        const rows = await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(u.id)}&select=*`);
        if (Array.isArray(rows) && rows[0]) {
          const r = rows[0];
          return {
            id: r.id,
            name: r.full_name || u.name,
            email: r.email || u.email,
            role: r.email === ADMIN_EMAIL ? 'admin' : (r.role || 'volunteer'),
            active: r.active !== false,
            can_edit_roperia: r.email === ADMIN_EMAIL ? true : Boolean(r.can_edit_roperia),
            can_edit_almacen: r.email === ADMIN_EMAIL ? true : Boolean(r.can_edit_almacen),
            admin_seen: Boolean(r.admin_seen),
            ficha_access_status: r.email === ADMIN_EMAIL ? 'approved' : (r.ficha_access_status || 'none'),
            ficha_pass_hash: r.ficha_pass_hash || '',
            ficha_pass_salt: r.ficha_pass_salt || '',
            ficha_requested_at: r.ficha_requested_at || ''
          };
        }
      } catch (_) {}
      return {
        id: u.id, name: u.name, email: u.email, role: u.role,
        ficha_access_status: u.role === 'admin' ? 'approved' : 'none',
        ficha_pass_hash: '', ficha_pass_salt: ''
      };
    }
    const users = readJSON(KEYS.USERS, []);
    const rec = users.find((x) => x.email === u.email);
    if (!rec) return null;
    if (rec.email === ADMIN_EMAIL) rec.ficha_access_status = 'approved';
    return rec;
  }

  async function ensureDifferentFromAppPassword(fichaPassword) {
    const s = getSession();
    const u = getCurrentUser();
    if (!u) throw new Error('Sesión no iniciada.');
    const pass = String(fichaPassword || '');
    if (pass.length < 4) throw new Error('La contraseña de Ficha debe tener al menos 4 caracteres.');

    // Comparar contra la clave de ingreso a la app
    if (s && s.loginCheckHash) {
      const candidate = await hashPassword(pass, u.id);
      if (candidate === s.loginCheckHash) {
        throw new Error('La contraseña de Ficha debe ser DISTINTA a tu contraseña de ingreso a la app.');
      }
    }
    if (!isCloudMode()) {
      const users = readJSON(KEYS.USERS, []);
      const rec = users.find((x) => x.email === u.email);
      if (rec && rec.salt && rec.passHash) {
        const same = await hashPassword(pass, rec.salt);
        if (same === rec.passHash) {
          throw new Error('La contraseña de Ficha debe ser DISTINTA a tu contraseña de ingreso a la app.');
        }
      }
    }
  }

  async function requestOrSetupFichaPassword(fichaPassword) {
    const u = getCurrentUser();
    if (!u) throw new Error('Debés iniciar sesión primero.');
    await ensureDifferentFromAppPassword(fichaPassword);

    const salt = generateId();
    const passHash = await hashPassword(fichaPassword, salt);
    const admin = u.role === 'admin';
    const nextStatus = admin ? 'approved' : 'pending';
    const nowIso = new Date().toISOString();

    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(u.id)}`, {
        method: 'PATCH',
        body: {
          ficha_access_status: nextStatus,
          ficha_pass_hash: passHash,
          ficha_pass_salt: salt,
          ficha_requested_at: nowIso
        }
      });
    } else {
      const users = readJSON(KEYS.USERS, []);
      const rec = users.find((x) => x.email === u.email);
      if (!rec) throw new Error('Cuenta no encontrada.');
      rec.ficha_access_status = nextStatus;
      rec.ficha_pass_hash = passHash;
      rec.ficha_pass_salt = salt;
      rec.ficha_requested_at = nowIso;
      writeJSON(KEYS.USERS, users);
    }

    if (admin) {
      setFichaUnlocked(true);
    } else {
      notifyAdminByEmail({
        subject: `Obra Bañadores: Solicitud de acceso a Fichas (${u.name})`,
        message: `${u.name} (${u.email}) solicita autorización para ingresar a la solapa confidencial Fichas. Abrí la app en tu Panel de Administrador y tocá "Autorizar Ficha" una sola vez.`,
        userName: u.name,
        userEmail: u.email
      });
    }
    return nextStatus;
  }

  async function unlockFichaWithPassword(fichaPassword) {
    const rec = await getCurrentUserRecord();
    if (!rec) throw new Error('Sesión no encontrada.');
    if (rec.ficha_access_status !== 'approved' && rec.ficha_access_status !== 'reader' && rec.role !== 'admin') {
      throw new Error('Todavía no contás con autorización del Administrador para abrir Fichas.');
    }
    if (!rec.ficha_pass_hash || !rec.ficha_pass_salt) {
      throw new Error('Primero configurá tu contraseña exclusiva de Ficha.');
    }
    const candidate = await hashPassword(String(fichaPassword || ''), rec.ficha_pass_salt);
    if (candidate !== rec.ficha_pass_hash) {
      throw new Error('Contraseña de Ficha incorrecta.');
    }
    const s = getSession();
    if (s) {
      s.fichaUnlocked = true;
      s.fichaReadOnly = rec.role !== 'admin' && rec.ficha_access_status === 'reader';
      s.lastActivityAt = Date.now();
      writeJSON(KEYS.SESSION, s);
    }
    return true;
  }

  function isFichaReadOnly() {
    const s = getSession();
    if (!s || !s.user) return true;
    if (s.user.role === 'admin') return false;
    return Boolean(s.fichaReadOnly);
  }

  async function listUsers() {
    if (!isAdmin()) return [];
    if (isCloudMode()) {
      try {
        const rows = await supabaseRequest('/rest/v1/user_profiles?select=*&order=created_at.desc');
        if (Array.isArray(rows)) {
          return rows.map((r) => {
            const isAdm = r.email === ADMIN_EMAIL;
            const status = isAdm ? 'approved' : (r.account_status || (r.active === false ? 'expelled' : 'approved'));
            return {
              id: r.id,
              name: r.full_name || r.email,
              email: r.email,
              role: isAdm ? 'admin' : (r.role || 'volunteer'),
              account_status: status,
              active: isAdm ? true : (r.active !== false && status === 'approved'),
              can_edit_roperia: isAdm ? true : Boolean(r.can_edit_roperia),
              can_edit_almacen: isAdm ? true : Boolean(r.can_edit_almacen),
              pwa_installed: Boolean(r.pwa_installed),
              admin_seen: Boolean(r.admin_seen),
              ficha_access_status: isAdm ? 'approved' : (r.ficha_access_status || 'none'),
              ficha_requested_at: r.ficha_requested_at || '',
              created_at: r.created_at,
              last_login_at: r.last_login_at
            };
          });
        }
      } catch (_) {}
      return [];
    }
    return readJSON(KEYS.USERS, []).map((u) => {
      const isAdm = u.email === ADMIN_EMAIL;
      const status = isAdm ? 'approved' : (u.account_status || (u.active === false ? 'expelled' : 'approved'));
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: isAdm ? 'admin' : (u.role || 'volunteer'),
        account_status: status,
        active: isAdm ? true : (u.active !== false && status === 'approved'),
        can_edit_roperia: isAdm ? true : Boolean(u.can_edit_roperia),
        can_edit_almacen: isAdm ? true : Boolean(u.can_edit_almacen),
        pwa_installed: Boolean(u.pwa_installed),
        admin_seen: Boolean(u.admin_seen),
        ficha_access_status: isAdm ? 'approved' : (u.ficha_access_status || 'none'),
        ficha_requested_at: u.ficha_requested_at || '',
        created_at: u.created_at,
        last_login_at: u.last_login_at || u.created_at
      };
    });
  }

  async function setUserAccountStatus(userId, status) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede habilitar o expulsar usuarios.');
    const clean = status === 'approved' ? 'approved' : 'expelled';
    const isActive = clean === 'approved';
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: { account_status: clean, active: isActive, admin_seen: true }
      });
      return clean;
    }
    const users = readJSON(KEYS.USERS, []);
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'admin') throw new Error('No se puede modificar al Administrador.');
    target.account_status = clean;
    target.active = isActive;
    target.admin_seen = true;
    writeJSON(KEYS.USERS, users);
    return clean;
  }

  async function setUserFichaAccess(userId, status) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede autorizar el acceso a Fichas.');
    const allowed = ['approved', 'reader', 'rejected', 'none'];
    const clean = allowed.includes(status) ? status : 'none';
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: { ficha_access_status: clean, admin_seen: true }
      });
      return clean;
    }
    const users = readJSON(KEYS.USERS, []);
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'admin') throw new Error('No se puede modificar al Administrador.');
    target.ficha_access_status = clean;
    target.admin_seen = true;
    writeJSON(KEYS.USERS, users);
    return clean;
  }

  async function setUserModulePermissions(userId, perms = {}) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede cambiar permisos de edición.');
    const patch = {};
    if (perms.can_edit_roperia !== undefined) patch.can_edit_roperia = Boolean(perms.can_edit_roperia);
    if (perms.can_edit_almacen !== undefined) patch.can_edit_almacen = Boolean(perms.can_edit_almacen);

    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: patch
      });
      return patch;
    }
    const users = readJSON(KEYS.USERS, []);
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'admin') throw new Error('No se puede modificar al Administrador.');
    Object.assign(target, patch);
    writeJSON(KEYS.USERS, users);
    return patch;
  }

  async function deleteUserAccount(userId) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede eliminar usuarios.');
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: {
          account_status: 'expelled',
          active: false,
          can_edit_roperia: false,
          can_edit_almacen: false,
          ficha_access_status: 'rejected',
          admin_seen: true
        }
      });
      return true;
    }
    const users = readJSON(KEYS.USERS, []);
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'admin') throw new Error('No se puede eliminar al Administrador.');
    writeJSON(KEYS.USERS, users.filter((u) => u.id !== userId));
    return true;
  }

  async function markAllRegistrationsSeen() {
    if (!isAdmin()) return;
    if (isCloudMode()) {
      try {
        await supabaseRequest('/rest/v1/user_profiles?admin_seen=eq.false', {
          method: 'PATCH',
          body: { admin_seen: true }
        });
      } catch (_) {}
      return;
    }
    const users = readJSON(KEYS.USERS, []);
    let changed = false;
    users.forEach((u) => {
      if (!u.admin_seen) { u.admin_seen = true; changed = true; }
    });
    if (changed) writeJSON(KEYS.USERS, users);
  }

  async function toggleUserActive(userId) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede gestionar cuentas.');
    if (isCloudMode()) {
      const list = await listUsers();
      const target = list.find((u) => u.id === userId);
      if (!target || target.role === 'admin') throw new Error('No se puede desactivar al Administrador.');
      const next = !target.active;
      await supabaseRequest(`/rest/v1/user_profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: { active: next }
      });
      return next;
    }
    const users = readJSON(KEYS.USERS, []);
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'admin') throw new Error('No se puede desactivar al Administrador.');
    target.active = target.active === false ? true : false;
    writeJSON(KEYS.USERS, users);
    return target.active;
  }

  // =========================================================================
  // PADRÓN / ENTREGAS (CON DNI, EDAD, GÉNERO, FOTO + CRUCE ESTRICTO CON FICHA)
  // =========================================================================
  function normalizePerson(raw) {
    const ln = String(raw.last_name || '').trim();
    const fn = String(raw.first_name || '').trim();
    const full = ln || fn ? formatDisplayName(ln, fn) : String(raw.full_name || 'Sin nombre').trim();

    return {
      id: raw.id,
      last_name: ln,
      first_name: fn,
      full_name: full,
      dni: String(raw.dni || '').trim(),
      gender: normalizeGender(raw.gender),
      age: raw.age !== undefined && raw.age !== null && raw.age !== '' ? Number(raw.age) : '',
      size_top: String(raw.size_top || '').trim(),
      size_pants: String(raw.size_pants || '').trim(),
      photo_url: String(raw.photo_url || '').trim(),
      notes: String(raw.notes || '').trim(),
      active: raw.active !== false,
      created_by: raw.created_by || '',
      created_at: raw.created_at || ''
    };
  }

  function normalizeFicha(raw) {
    const ln = String(raw.last_name || '').trim();
    const fn = String(raw.first_name || '').trim();
    const full = ln || fn ? formatDisplayName(ln, fn) : String(raw.full_name || 'Sin nombre').trim();
    return {
      id: raw.id,
      last_name: ln,
      first_name: fn,
      full_name: full,
      gender: normalizeGender(raw.gender),
      age: raw.age !== undefined && raw.age !== null && raw.age !== '' ? Number(raw.age) : '',
      dni: String(raw.dni || '').trim(),
      dni_status: String(raw.dni_status || '').trim(),
      cuil: String(raw.cuil || '').trim(),
      phone: String(raw.phone || '').trim(),
      birth_date: String(raw.birth_date || '').trim(),
      birth_place: String(raw.birth_place || '').trim(),
      current_location: String(raw.current_location || '').trim(),
      reference_address: String(raw.reference_address || '').trim(),
      family_group: String(raw.family_group || '').trim(),
      family_phone: String(raw.family_phone || '').trim(),
      health: String(raw.health || '').trim(),
      education: String(raw.education || '').trim(),
      trade: String(raw.trade || '').trim(),
      jobs: String(raw.jobs || '').trim(),
      institutions: String(raw.institutions || '').trim(),
      observations: String(raw.observations || '').trim(),
      photo_url: String(raw.photo_url || '').trim(),
      attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
      created_by_name: String(raw.created_by_name || '').trim(),
      created_at: raw.created_at || '',
      updated_at: raw.updated_at || ''
    };
  }

  function ensureLocalInitialPadron() {
    const initial = Array.isArray(window.ROPERIA_INITIAL_PADRON) ? window.ROPERIA_INITIAL_PADRON : [];
    if (!initial.length) return;
    if (localStorage.getItem(KEYS.PADRON_SEEDED) === '1') return;

    const current = readJSON(KEYS.BENEFICIARIES, []);
    const existingKeys = new Set(current.map((p) => buildPersonNameKey(p.last_name, p.first_name, p.full_name)));

    let changed = false;
    const nowIso = new Date().toISOString();
    for (const item of initial) {
      const full = formatDisplayName(item.last_name, item.first_name);
      const k = buildPersonNameKey(item.last_name, item.first_name, full);
      if (existingKeys.has(k)) continue;
      current.push({
        id: generateId(),
        last_name: item.last_name,
        first_name: item.first_name,
        full_name: full,
        dni: '',
        gender: normalizeGender(item.gender),
        age: '',
        size_top: '',
        size_pants: '',
        photo_url: '',
        notes: '',
        active: true,
        created_by: 'Padrón inicial',
        created_at: nowIso
      });
      existingKeys.add(k);
      changed = true;
    }
    if (changed) writeJSON(KEYS.BENEFICIARIES, current);
    localStorage.setItem(KEYS.PADRON_SEEDED, '1');
  }

  async function syncInitialPadronToActiveStore() {
    const initial = Array.isArray(window.ROPERIA_INITIAL_PADRON) ? window.ROPERIA_INITIAL_PADRON : [];
    if (!initial.length) return 0;
    const existing = await listBeneficiaries();
    const existingKeys = new Set(existing.map((p) => buildPersonNameKey(p.last_name, p.first_name, p.full_name)));
    const toAdd = initial.filter((item) => !existingKeys.has(buildPersonNameKey(item.last_name, item.first_name, '')));
    if (!toAdd.length) return 0;

    if (isCloudMode()) {
      const user = getCurrentUser();
      const payload = toAdd.map((item) => ({
        last_name: item.last_name,
        first_name: item.first_name,
        full_name: formatDisplayName(item.last_name, item.first_name),
        dni: '',
        gender: normalizeGender(item.gender),
        age: null,
        size_top: '',
        size_pants: '',
        photo_url: '',
        notes: '',
        active: true,
        created_by: user ? user.id : null
      }));
      await supabaseRequest('/rest/v1/beneficiaries', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: payload
      });
      return payload.length;
    }
    localStorage.removeItem(KEYS.PADRON_SEEDED);
    ensureLocalInitialPadron();
    return toAdd.length;
  }

  async function listBeneficiaries() {
    if (isCloudMode()) {
      const rows = await supabaseRequest('/rest/v1/beneficiaries?select=*&active=eq.true&order=full_name.asc');
      return (Array.isArray(rows) ? rows : []).map(normalizePerson);
    }
    ensureLocalInitialPadron();
    return readJSON(KEYS.BENEFICIARIES, [])
      .filter((b) => b.active !== false)
      .map(normalizePerson)
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'));
  }

  // Cruce automático Padrón -> Ficha:
  // Migra Nombre, Apellido, Género, Edad, DNI y Foto (sin talles de ropa)
  async function crossSyncPersonToFicha(person) {
    const fichas = await listFichas();
    const personKey = buildPersonNameKey(person.last_name, person.first_name, person.full_name);
    const cleanDni = normalizeDni(person.dni);

    const match = fichas.find((f) => {
      if (cleanDni && normalizeDni(f.dni) === cleanDni) return true;
      return buildPersonNameKey(f.last_name, f.first_name, f.full_name) === personKey;
    });

    if (match) {
      const dniConflict = cleanDni && normalizeDni(match.dni) && normalizeDni(match.dni) !== cleanDni;
      const canSharePhoto = !dniConflict;
      const updatedPhoto = canSharePhoto ? (person.photo_url || match.photo_url || '') : match.photo_url;
      const updatedAge = person.age !== '' ? person.age : match.age;
      const updatedDni = person.dni || match.dni || '';

      if (isCloudMode()) {
        try {
          await supabaseRequest(`/rest/v1/fichas?id=eq.${encodeURIComponent(match.id)}`, {
            method: 'PATCH',
            body: {
              dni: updatedDni,
              age: updatedAge === '' ? null : Number(updatedAge),
              gender: person.gender || match.gender,
              photo_url: updatedPhoto,
              updated_at: new Date().toISOString()
            }
          });
        } catch (_) {}
      } else {
        const list = readJSON(KEYS.FICHAS, []);
        const idx = list.findIndex((x) => x.id === match.id);
        if (idx >= 0) {
          list[idx].dni = updatedDni;
          list[idx].age = updatedAge;
          list[idx].gender = person.gender || list[idx].gender;
          list[idx].photo_url = updatedPhoto;
          list[idx].updated_at = new Date().toISOString();
          writeJSON(KEYS.FICHAS, list);
        }
      }
      if (canSharePhoto && !person.photo_url && match.photo_url) {
        await updateBeneficiaryPhotoOnly(person.id, match.photo_url);
      }
    } else {
      const user = getCurrentUser();
      const rec = {
        last_name: person.last_name,
        first_name: person.first_name,
        full_name: person.full_name,
        gender: person.gender,
        age: person.age === '' ? null : Number(person.age),
        dni: person.dni || '',
        cuil: '',
        birth_date: '',
        birth_place: '',
        current_location: '',
        reference_address: '',
        family_group: '',
        health: '',
        education: '',
        trade: '',
        jobs: '',
        institutions: '',
        observations: '',
        photo_url: person.photo_url || '',
        attachments: [],
        created_by_name: user ? user.name : 'Migrado del Padrón'
      };
      if (isCloudMode()) {
        try {
          await supabaseRequest('/rest/v1/fichas', { method: 'POST', body: rec });
        } catch (_) {}
      } else {
        const list = readJSON(KEYS.FICHAS, []);
        list.push(Object.assign({ id: generateId(), created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, rec, { age: person.age }));
        writeJSON(KEYS.FICHAS, list);
      }
    }
  }

  let _migratingFichasPromise = null;

  // Migrar automáticamente el Padrón a Fichas SOLO cuando Fichas está completamente vacío (evita duplicados y respeta borrados manuales)
  async function ensureAllPadronMigratedToFichas(beneficiariesList) {
    if (_migratingFichasPromise) return _migratingFichasPromise;
    _migratingFichasPromise = (async () => {
      const people = Array.isArray(beneficiariesList) ? beneficiariesList : await listBeneficiaries();
      if (!people.length) return;

      if (isCloudMode()) {
        try {
          const existingFichas = await listFichas();
          if (existingFichas.length > 0) return; // Ya inicializado: respetar fichas borradas manualmente
          const seen = new Set();
          const toInsert = [];
          for (const p of people) {
            const k = buildPersonNameKey(p.last_name, p.first_name, p.full_name);
            if (!k || seen.has(k)) continue;
            seen.add(k);
            toInsert.push({
              last_name: p.last_name,
              first_name: p.first_name,
              full_name: p.full_name,
              gender: p.gender,
              age: p.age === '' ? null : Number(p.age),
              dni: p.dni || '',
              cuil: '',
              birth_date: '',
              birth_place: '',
              current_location: '',
              reference_address: '',
              family_group: '',
              health: '',
              education: '',
              trade: '',
              jobs: '',
              institutions: '',
              observations: '',
              photo_url: p.photo_url || '',
              attachments: [],
              created_by_name: 'Padrón'
            });
          }
          if (toInsert.length) {
            await supabaseRequest('/rest/v1/fichas', {
              method: 'POST',
              headers: { Prefer: 'return=minimal' },
              body: toInsert
            });
          }
        } catch (_) {}
        return;
      }

      const list = readJSON(KEYS.FICHAS, []);
      if (list.length > 0) return; // Respetar borrados manuales en Fichas
      const byKey = new Map();
      let changed = false;
      const nowIso = new Date().toISOString();

      for (const p of people) {
        const k = buildPersonNameKey(p.last_name, p.first_name, p.full_name);
        if (!k || byKey.has(k)) continue;
        const rec = {
          id: generateId(),
          last_name: p.last_name,
          first_name: p.first_name,
          full_name: p.full_name,
          gender: p.gender,
          age: p.age === '' ? '' : p.age,
          dni: p.dni || '',
          cuil: '',
          birth_date: '',
          birth_place: '',
          current_location: '',
          reference_address: '',
          family_group: '',
          health: '',
          education: '',
          trade: '',
          jobs: '',
          institutions: '',
          observations: '',
          photo_url: p.photo_url || '',
          attachments: [],
          created_by_name: 'Padrón',
          created_at: nowIso,
          updated_at: nowIso
        };
        list.push(rec);
        byKey.set(k, rec);
        changed = true;
      }
      if (changed) writeJSON(KEYS.FICHAS, list);
    })();
    try { await _migratingFichasPromise; } finally { _migratingFichasPromise = null; }
  }

  // Limpieza automática (Admin): elimina los 5 duplicados ortográficos indicados y deduplica Padrón y Fichas conservando siempre la copia más completa
  let _cleanupDoneThisLoad = false;
  async function runAdminCleanupDuplicates() {
    if (!isAdmin() || _cleanupDoneThisLoad) return { removedFichas: 0, removedBeneficiaries: 0 };
    _cleanupDoneThisLoad = true;

    const DEPRECATED_EXACT_MAP = {
      barbozajose: 'barbosajose',
      veltransebastian: 'beltransebastian',
      minolamatias: 'minolamatiasalberto',
      ruizjesus: 'ruizjesusc',
      diazgabriel: 'diazvillagrangabriel'
    };

    const scoreFicha = (f) => {
      let s = 0;
      const fields = ['dni', 'dni_status', 'cuil', 'phone', 'birth_date', 'birth_place', 'current_location', 'reference_address', 'family_group', 'family_phone', 'health', 'education', 'trade', 'jobs', 'institutions', 'observations', 'photo_url'];
      fields.forEach((k) => { if (String(f[k] || '').trim()) s += (k === 'photo_url' || k === 'dni' ? 5 : 2); });
      if (f.age !== '' && f.age !== null && f.age !== undefined) s += 2;
      if (Array.isArray(f.attachments) && f.attachments.length) s += 4 * f.attachments.length;
      return s;
    };

    const scorePerson = (p) => {
      let s = 0;
      ['dni', 'size_top', 'size_pants', 'photo_url', 'notes'].forEach((k) => { if (String(p[k] || '').trim()) s += (k === 'photo_url' || k === 'dni' ? 5 : 2); });
      if (p.age !== '' && p.age !== null && p.age !== undefined) s += 2;
      return s;
    };

    let removedFichas = 0;
    let removedBeneficiaries = 0;

    try {
      // 1. Deduplicar FICHAS (conservando siempre el registro con más datos y fusionando campos faltantes)
      const fichas = await listFichas();
      const fichaGroups = new Map();
      for (const f of fichas) {
        const rawKey = buildPersonNameKey(f.last_name, f.first_name, f.full_name);
        if (!rawKey) continue;
        const canonical = DEPRECATED_EXACT_MAP[rawKey] || rawKey;
        const dniKey = normalizeDni(f.dni);
        // Si dos fichas tienen el mismo nombre pero DNIs distintos no vacíos, se mantienen separadas
        let bucketKey = canonical;
        if (dniKey) {
          const existingGroup = fichaGroups.get(canonical);
          if (existingGroup && existingGroup.some((x) => normalizeDni(x.dni) && normalizeDni(x.dni) !== dniKey)) {
            bucketKey = `${canonical}__dni_${dniKey}`;
          }
        }
        if (!fichaGroups.has(bucketKey)) fichaGroups.set(bucketKey, []);
        fichaGroups.get(bucketKey).push(f);
      }

      const fichasToDelete = [];
      for (const [bKey, grp] of fichaGroups.entries()) {
        // Eliminar nombres deprecados incluso si quedaron solos sin su par
        if (grp.length === 1) {
          const rk = buildPersonNameKey(grp[0].last_name, grp[0].first_name, grp[0].full_name);
          if (DEPRECATED_EXACT_MAP[rk] && scoreFicha(grp[0]) === 0) {
            fichasToDelete.push(grp[0].id);
          }
          continue;
        }
        // Elegir el registro más completo (desempate: nombre canónico, luego más antiguo)
        grp.sort((a, b) => {
          const sa = scoreFicha(a), sb = scoreFicha(b);
          if (sb !== sa) return sb - sa;
          const aDep = DEPRECATED_EXACT_MAP[buildPersonNameKey(a.last_name, a.first_name, a.full_name)] ? 1 : 0;
          const bDep = DEPRECATED_EXACT_MAP[buildPersonNameKey(b.last_name, b.first_name, b.full_name)] ? 1 : 0;
          if (aDep !== bDep) return aDep - bDep;
          return String(a.created_at || '').localeCompare(String(b.created_at || ''));
        });
        const keeper = grp[0];
        const patch = {};
        let needsPatch = false;
        const mergeFields = ['dni', 'dni_status', 'cuil', 'phone', 'birth_date', 'birth_place', 'current_location', 'reference_address', 'family_group', 'family_phone', 'health', 'education', 'trade', 'jobs', 'institutions', 'observations', 'photo_url'];
        for (let i = 1; i < grp.length; i++) {
          const dup = grp[i];
          mergeFields.forEach((k) => {
            if (!String(keeper[k] || '').trim() && String(dup[k] || '').trim()) {
              keeper[k] = dup[k];
              patch[k] = dup[k];
              needsPatch = true;
            }
          });
          if ((keeper.age === '' || keeper.age === null) && dup.age !== '' && dup.age !== null) {
            keeper.age = dup.age;
            patch.age = Number(dup.age);
            needsPatch = true;
          }
          if (Array.isArray(dup.attachments) && dup.attachments.length) {
            const curAtts = Array.isArray(keeper.attachments) ? keeper.attachments : [];
            const names = new Set(curAtts.map((x) => x.name));
            const extra = dup.attachments.filter((x) => !names.has(x.name));
            if (extra.length) {
              keeper.attachments = curAtts.concat(extra);
              patch.attachments = keeper.attachments;
              needsPatch = true;
            }
          }
          fichasToDelete.push(dup.id);
        }
        if (needsPatch && isCloudMode()) {
          try {
            await supabaseRequest(`/rest/v1/fichas?id=eq.${encodeURIComponent(keeper.id)}`, { method: 'PATCH', body: patch });
          } catch (_) {}
        }
      }

      if (fichasToDelete.length) {
        if (isCloudMode()) {
          for (const fid of fichasToDelete) {
            try {
              await supabaseRequest(`/rest/v1/fichas?id=eq.${encodeURIComponent(fid)}`, { method: 'DELETE' });
              removedFichas++;
            } catch (_) {}
          }
        } else {
          const delSet = new Set(fichasToDelete);
          const cur = readJSON(KEYS.FICHAS, []);
          writeJSON(KEYS.FICHAS, cur.filter((f) => !delSet.has(f.id)));
          removedFichas = fichasToDelete.length;
        }
      }

      // 2. Deduplicar PADRÓN (beneficiaries) y eliminar los 5 nombres duplicados indicados (conservando entregas)
      const people = await listBeneficiaries();
      const deliveries = await listDeliveries();
      const delivByBen = new Map();
      deliveries.forEach((d) => {
        if (!delivByBen.has(d.beneficiary_id)) delivByBen.set(d.beneficiary_id, []);
        delivByBen.get(d.beneficiary_id).push(d);
      });

      const benGroups = new Map();
      for (const p of people) {
        const rawKey = buildPersonNameKey(p.last_name, p.first_name, p.full_name);
        if (!rawKey) continue;
        const canonical = DEPRECATED_EXACT_MAP[rawKey] || rawKey;
        const dniKey = normalizeDni(p.dni);
        let bucketKey = canonical;
        if (dniKey) {
          const existingGroup = benGroups.get(canonical);
          if (existingGroup && existingGroup.some((x) => normalizeDni(x.dni) && normalizeDni(x.dni) !== dniKey)) {
            bucketKey = `${canonical}__dni_${dniKey}`;
          }
        }
        if (!benGroups.has(bucketKey)) benGroups.set(bucketKey, []);
        benGroups.get(bucketKey).push(p);
      }

      const bensToDelete = [];
      for (const grp of benGroups.values()) {
        if (grp.length === 1) {
          const rk = buildPersonNameKey(grp[0].last_name, grp[0].first_name, grp[0].full_name);
          if (DEPRECATED_EXACT_MAP[rk] && !(delivByBen.get(grp[0].id) || []).length) {
            bensToDelete.push({ id: grp[0].id, keeperId: null });
          }
          continue;
        }
        grp.sort((a, b) => {
          const aDep = DEPRECATED_EXACT_MAP[buildPersonNameKey(a.last_name, a.first_name, a.full_name)] ? 1 : 0;
          const bDep = DEPRECATED_EXACT_MAP[buildPersonNameKey(b.last_name, b.first_name, b.full_name)] ? 1 : 0;
          if (aDep !== bDep) return aDep - bDep;
          const sa = scorePerson(a) + ((delivByBen.get(a.id) || []).length * 3);
          const sb = scorePerson(b) + ((delivByBen.get(b.id) || []).length * 3);
          if (sb !== sa) return sb - sa;
          return String(a.created_at || '').localeCompare(String(b.created_at || ''));
        });
        const keeper = grp[0];
        const patch = {};
        let needsPatch = false;
        for (let i = 1; i < grp.length; i++) {
          const dup = grp[i];
          ['dni', 'size_top', 'size_pants', 'photo_url', 'notes'].forEach((k) => {
            if (!String(keeper[k] || '').trim() && String(dup[k] || '').trim()) {
              keeper[k] = dup[k];
              patch[k] = dup[k];
              needsPatch = true;
            }
          });
          if ((keeper.age === '' || keeper.age === null) && dup.age !== '' && dup.age !== null) {
            keeper.age = dup.age;
            patch.age = Number(dup.age);
            needsPatch = true;
          }
          bensToDelete.push({ id: dup.id, keeperId: keeper.id });
        }
        if (needsPatch && isCloudMode()) {
          try {
            await supabaseRequest(`/rest/v1/beneficiaries?id=eq.${encodeURIComponent(keeper.id)}`, { method: 'PATCH', body: patch });
          } catch (_) {}
        }
      }

      if (bensToDelete.length) {
        if (isCloudMode()) {
          for (const item of bensToDelete) {
            // Si el duplicado tenía entregas, moverlas primero al titular antes de borrarlo
            const dupDels = delivByBen.get(item.id) || [];
            if (item.keeperId && dupDels.length) {
              const keeperDates = new Set((delivByBen.get(item.keeperId) || []).map((d) => d.delivery_date));
              for (const dd of dupDels) {
                if (!keeperDates.has(dd.delivery_date)) {
                  try {
                    await supabaseRequest(`/rest/v1/deliveries?id=eq.${encodeURIComponent(dd.id)}`, {
                      method: 'PATCH',
                      body: { beneficiary_id: item.keeperId }
                    });
                  } catch (_) {}
                }
              }
            }
            try {
              await supabaseRequest(`/rest/v1/beneficiaries?id=eq.${encodeURIComponent(item.id)}`, { method: 'DELETE' });
              removedBeneficiaries++;
            } catch (_) {}
          }
        } else {
          const delSet = new Set(bensToDelete.map((x) => x.id));
          writeJSON(KEYS.BENEFICIARIES, readJSON(KEYS.BENEFICIARIES, []).filter((b) => !delSet.has(b.id)));
          removedBeneficiaries = bensToDelete.length;
        }
      }
    } catch (_) {}

    return { removedFichas, removedBeneficiaries };
  }

  async function updateBeneficiaryPhotoOnly(id, photoUrl) {
    if (!id || !photoUrl) return;
    if (isCloudMode()) {
      try {
        await supabaseRequest(`/rest/v1/beneficiaries?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { photo_url: photoUrl }
        });
      } catch (_) {}
      return;
    }
    const items = readJSON(KEYS.BENEFICIARIES, []);
    const idx = items.findIndex((b) => b.id === id);
    if (idx >= 0) {
      items[idx].photo_url = photoUrl;
      writeJSON(KEYS.BENEFICIARIES, items);
    }
  }

  // Cruce automático Ficha -> Padrón/Entregas:
  // Solo cruza Nombre, Apellido, DNI, Edad y Género. Foto SOLO si Nombre+Apellido+DNI coinciden.
  async function crossSyncFichaToPerson(ficha) {
    const people = await listBeneficiaries();
    const strictMatch = people.find((p) => isStrictNameAndDniMatch(p, ficha));
    const nameOnlyMatch = !strictMatch
      ? people.find((p) => buildPersonNameKey(p.last_name, p.first_name, p.full_name) === buildPersonNameKey(ficha.last_name, ficha.first_name, ficha.full_name) && !normalizeDni(p.dni))
      : null;

    const target = strictMatch || nameOnlyMatch;
    if (target) {
      // Si el registro previo tenía DNI vacío, ahora que le asignamos DNI desde Ficha pasa a coincidir exacto
      const sharePhoto = Boolean(normalizeDni(ficha.dni)) && (Boolean(strictMatch) || !normalizeDni(target.dni));
      const nextPhoto = sharePhoto ? (ficha.photo_url || target.photo_url || '') : target.photo_url;
      const nextAge = ficha.age !== '' ? ficha.age : target.age;

      if (isCloudMode()) {
        try {
          await supabaseRequest(`/rest/v1/beneficiaries?id=eq.${encodeURIComponent(target.id)}`, {
            method: 'PATCH',
            body: {
              dni: ficha.dni || target.dni,
              age: nextAge === '' ? null : Number(nextAge),
              gender: ficha.gender || target.gender,
              photo_url: nextPhoto
            }
          });
        } catch (_) {}
      } else {
        const items = readJSON(KEYS.BENEFICIARIES, []);
        const idx = items.findIndex((b) => b.id === target.id);
        if (idx >= 0) {
          items[idx].dni = ficha.dni || items[idx].dni;
          items[idx].age = nextAge;
          items[idx].gender = ficha.gender || items[idx].gender;
          items[idx].photo_url = nextPhoto;
          writeJSON(KEYS.BENEFICIARIES, items);
        }
      }
      // Si el padrón ya tenía foto y coinciden Nombre+Apellido+DNI, copiar foto a la ficha también
      if (sharePhoto && !ficha.photo_url && target.photo_url) {
        await updateFichaPhotoOnly(ficha.id, target.photo_url);
      }
    } else {
      // Crear persona en Padrón solo con Nombre, Apellido, DNI, Edad, Género y Foto (si tiene DNI)
      const user = getCurrentUser();
      const cleanRec = {
        last_name: ficha.last_name,
        first_name: ficha.first_name,
        full_name: ficha.full_name,
        dni: ficha.dni,
        gender: ficha.gender,
        age: ficha.age === '' ? null : Number(ficha.age),
        size_top: '',
        size_pants: '',
        photo_url: normalizeDni(ficha.dni) ? (ficha.photo_url || '') : '',
        notes: '',
        active: true
      };
      if (isCloudMode()) {
        try {
          cleanRec.created_by = user ? user.id : null;
          await supabaseRequest('/rest/v1/beneficiaries', { method: 'POST', body: cleanRec });
        } catch (_) {}
      } else {
        const items = readJSON(KEYS.BENEFICIARIES, []);
        items.push(Object.assign(
          { id: generateId(), created_by: user ? user.name : '', created_at: new Date().toISOString() },
          cleanRec,
          { age: ficha.age }
        ));
        writeJSON(KEYS.BENEFICIARIES, items);
      }
    }
  }

  async function updateFichaPhotoOnly(id, photoUrl) {
    if (!id || !photoUrl) return;
    if (isCloudMode()) {
      try {
        await supabaseRequest(`/rest/v1/fichas?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { photo_url: photoUrl }
        });
      } catch (_) {}
      return;
    }
    const list = readJSON(KEYS.FICHAS, []);
    const idx = list.findIndex((f) => f.id === id);
    if (idx >= 0) {
      list[idx].photo_url = photoUrl;
      writeJSON(KEYS.FICHAS, list);
    }
  }

  async function saveBeneficiary({ id, last_name, first_name, dni, gender, age, size_top, size_pants, photo_url, notes }) {
    if (!canEditRoperia()) {
      throw new Error('No tenés autorización para modificar datos en Ropería y Padrón. Pedile permiso al Administrador.');
    }
    const ln = String(last_name || '').trim();
    const fn = String(first_name || '').trim();
    if (!ln && !fn) throw new Error('Ingresá el apellido y nombre.');
    const full_name = formatDisplayName(ln, fn);
    let parsedAge = null;
    if (age !== '' && age !== null && age !== undefined) {
      const n = parseInt(age, 10);
      if (!isNaN(n)) parsedAge = Math.max(18, Math.min(120, n));
    }
    const cleanGender = normalizeGender(gender);
    const cleanDni = String(dni || '').trim();
    const cleanDniDigits = normalizeDni(cleanDni);
    const user = getCurrentUser();

    // Validar que el DNI sea único para evitar duplicados de distintas personas
    if (cleanDniDigits) {
      const existingAll = await listBeneficiaries();
      const dupDni = existingAll.find((b) => b.id !== id && normalizeDni(b.dni) === cleanDniDigits);
      if (dupDni) {
        throw new Error(`Ya existe otra persona registrada con el DNI ${cleanDni} (${dupDni.full_name}). Verificá el documento.`);
      }
    }

    let saved;
    if (isCloudMode()) {
      const payload = {
        last_name: ln,
        first_name: fn,
        full_name,
        dni: cleanDni,
        gender: cleanGender,
        age: parsedAge,
        size_top: String(size_top || '').trim(),
        size_pants: String(size_pants || '').trim(),
        photo_url: String(photo_url || '').trim(),
        notes: String(notes || '').trim(),
        active: true
      };
      if (id) {
        const res = await supabaseRequest(`/rest/v1/beneficiaries?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: payload
        });
        saved = normalizePerson(res[0]);
      } else {
        payload.created_by = user ? user.id : null;
        const res = await supabaseRequest('/rest/v1/beneficiaries', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: payload
        });
        saved = normalizePerson(res[0]);
      }
    } else {
      const items = readJSON(KEYS.BENEFICIARIES, []);
      const rec = {
        last_name: ln,
        first_name: fn,
        full_name,
        dni: cleanDni,
        gender: cleanGender,
        age: parsedAge === null ? '' : parsedAge,
        size_top: String(size_top || '').trim(),
        size_pants: String(size_pants || '').trim(),
        photo_url: String(photo_url || '').trim(),
        notes: String(notes || '').trim()
      };
      if (id) {
        const idx = items.findIndex((b) => b.id === id);
        if (idx === -1) throw new Error('Persona no encontrada.');
        items[idx] = Object.assign({}, items[idx], rec);
        writeJSON(KEYS.BENEFICIARIES, items);
        saved = normalizePerson(items[idx]);
      } else {
        const created = Object.assign(
          { id: generateId(), active: true, created_by: user ? user.name : '', created_at: new Date().toISOString() },
          rec
        );
        items.push(created);
        writeJSON(KEYS.BENEFICIARIES, items);
        saved = normalizePerson(created);
      }
    }

    await crossSyncPersonToFicha(saved);
    return saved;
  }

  async function deleteBeneficiary(id) {
    if (!canEditRoperia()) throw new Error('No tenés autorización para eliminar personas del Padrón. Pedile permiso al Administrador.');
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/beneficiaries?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
      return;
    }
    writeJSON(KEYS.BENEFICIARIES, readJSON(KEYS.BENEFICIARIES, []).filter((b) => b.id !== id));
    writeJSON(KEYS.DELIVERIES, readJSON(KEYS.DELIVERIES, []).filter((d) => d.beneficiary_id !== id));
  }

  // =========================================================================
  // FICHAS CONFIDENCIALES (CRUD + DOCUMENTACIÓN ADJUNTA)
  // =========================================================================
  async function listFichas() {
    if (isCloudMode()) {
      try {
        const rows = await supabaseRequest('/rest/v1/fichas?select=*&order=full_name.asc');
        return (Array.isArray(rows) ? rows : []).map(normalizeFicha);
      } catch (_) {
        return [];
      }
    }
    return readJSON(KEYS.FICHAS, [])
      .map(normalizeFicha)
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'));
  }

  async function saveFicha(data) {
    if (isFichaReadOnly()) {
      throw new Error('Tu acceso a Fichas es Solo Lector. Pedile al Administrador permiso de edición.');
    }
    const ln = String(data.last_name || '').trim();
    const fn = String(data.first_name || '').trim();
    if (!ln && !fn) throw new Error('Ingresá Nombre y Apellido.');
    const full_name = formatDisplayName(ln, fn);
    let parsedAge = null;
    if (data.age !== '' && data.age !== null && data.age !== undefined) {
      const n = parseInt(data.age, 10);
      if (!isNaN(n)) parsedAge = Math.max(0, Math.min(120, n));
    }
    const cleanDni = String(data.dni || '').trim();
    const cleanDniDigits = normalizeDni(cleanDni);
    if (cleanDniDigits) {
      const allF = await listFichas();
      const dupF = allF.find((f) => f.id !== data.id && normalizeDni(f.dni) === cleanDniDigits);
      if (dupF) {
        throw new Error(`Ya existe otra ficha cargada con el DNI ${cleanDni} (${dupF.full_name}). Editá esa ficha o verificá el DNI.`);
      }
    }

    const user = getCurrentUser();
    const payload = {
      last_name: ln,
      first_name: fn,
      full_name,
      gender: normalizeGender(data.gender),
      age: parsedAge,
      dni: String(data.dni || '').trim(),
      dni_status: String(data.dni_status || '').trim() || (String(data.dni || '').trim() ? 'Tiene DNI' : ''),
      cuil: String(data.cuil || '').trim(),
      phone: String(data.phone || '').trim(),
      birth_date: String(data.birth_date || '').trim(),
      birth_place: String(data.birth_place || '').trim(),
      current_location: String(data.current_location || '').trim(),
      reference_address: String(data.reference_address || '').trim(),
      family_group: String(data.family_group || '').trim(),
      family_phone: String(data.family_phone || '').trim(),
      health: String(data.health || '').trim(),
      education: String(data.education || '').trim(),
      trade: String(data.trade || '').trim(),
      jobs: String(data.jobs || '').trim(),
      institutions: String(data.institutions || '').trim(),
      observations: String(data.observations || '').trim(),
      photo_url: String(data.photo_url || '').trim(),
      attachments: Array.isArray(data.attachments) ? data.attachments : [],
      updated_at: new Date().toISOString()
    };

    let saved;
    if (isCloudMode()) {
      if (data.id) {
        const res = await supabaseRequest(`/rest/v1/fichas?id=eq.${encodeURIComponent(data.id)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: payload
        });
        saved = normalizeFicha(res[0]);
      } else {
        payload.created_by_name = user ? user.name : '';
        const res = await supabaseRequest('/rest/v1/fichas', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: payload
        });
        saved = normalizeFicha(res[0]);
      }
    } else {
      const list = readJSON(KEYS.FICHAS, []);
      const localRec = Object.assign({}, payload, { age: parsedAge === null ? '' : parsedAge });
      if (data.id) {
        const idx = list.findIndex((f) => f.id === data.id);
        if (idx === -1) throw new Error('Ficha no encontrada.');
        list[idx] = Object.assign({}, list[idx], localRec);
        writeJSON(KEYS.FICHAS, list);
        saved = normalizeFicha(list[idx]);
      } else {
        const created = Object.assign(
          { id: generateId(), created_by_name: user ? user.name : '', created_at: new Date().toISOString() },
          localRec
        );
        list.push(created);
        writeJSON(KEYS.FICHAS, list);
        saved = normalizeFicha(created);
      }
    }

    await crossSyncFichaToPerson(saved);
    return saved;
  }

  async function deleteFicha(id) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede eliminar fichas.');
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/fichas?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
      return;
    }
    writeJSON(KEYS.FICHAS, readJSON(KEYS.FICHAS, []).filter((f) => f.id !== id));
  }

  // =========================================================================
  // ENTREGAS (SIN DEPÓSITO)
  // =========================================================================
  async function listDeliveries({ fromDate, toDate, beneficiaryId } = {}) {
    if (isCloudMode()) {
      const params = ['select=*', 'order=delivery_date.desc,created_at.desc'];
      if (fromDate) params.push(`delivery_date=gte.${encodeURIComponent(fromDate)}`);
      if (toDate) params.push(`delivery_date=lte.${encodeURIComponent(toDate)}`);
      if (beneficiaryId) params.push(`beneficiary_id=eq.${encodeURIComponent(beneficiaryId)}`);
      const rows = await supabaseRequest(`/rest/v1/deliveries?${params.join('&')}`);
      return Array.isArray(rows) ? rows : [];
    }
    let list = readJSON(KEYS.DELIVERIES, []);
    if (fromDate) list = list.filter((d) => d.delivery_date >= fromDate);
    if (toDate) list = list.filter((d) => d.delivery_date <= toDate);
    if (beneficiaryId) list = list.filter((d) => d.beneficiary_id === beneficiaryId);
    return list.sort((a, b) => (b.delivery_date || '').localeCompare(a.delivery_date || ''));
  }

  async function upsertDelivery(record) {
    if (!canEditRoperia()) throw new Error('No tenés autorización para registrar o modificar datos en Ropería. Pedile permiso al Administrador.');
    const user = getCurrentUser();
    const sizesDelivered = record.sizes_delivered && typeof record.sizes_delivered === 'object' ? record.sizes_delivered : {};

    const clean = {
      beneficiary_id: record.beneficiary_id,
      delivery_date: record.delivery_date,
      remeras: Math.max(0, parseInt(record.remeras, 10) || 0),
      pantalones: Math.max(0, parseInt(record.pantalones, 10) || 0),
      abrigo: Math.max(0, parseInt(record.abrigo, 10) || 0),
      medias: Math.max(0, parseInt(record.medias, 10) || 0),
      ropa_interior: Math.max(0, parseInt(record.ropa_interior, 10) || 0),
      zapatillas: Math.max(0, parseInt(record.zapatillas, 10) || 0),
      sizes_delivered: sizesDelivered,
      notes: String(record.notes || '').trim(),
      volunteer_name: user ? user.name : 'Voluntario',
      updated_at: new Date().toISOString()
    };

    const total = GARMENT_KEYS.reduce((acc, k) => acc + clean[k], 0);
    if (total === 0 && !clean.notes) {
      throw new Error('Marcá al menos una prenda o escribí una observación para registrar.');
    }

    if (isCloudMode()) {
      clean.volunteer_id = user ? user.id : null;
      const res = await supabaseRequest('/rest/v1/deliveries?on_conflict=beneficiary_id,delivery_date', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: clean
      });
      return res[0];
    }

    const list = readJSON(KEYS.DELIVERIES, []);
    const idx = list.findIndex((d) => d.beneficiary_id === clean.beneficiary_id && d.delivery_date === clean.delivery_date);
    let savedRecord;
    if (idx >= 0) {
      list[idx] = Object.assign({}, list[idx], clean);
      savedRecord = list[idx];
    } else {
      savedRecord = Object.assign({ id: generateId(), created_at: new Date().toISOString() }, clean);
      list.push(savedRecord);
    }
    writeJSON(KEYS.DELIVERIES, list);
    return savedRecord;
  }

  async function deleteDelivery(id) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede eliminar entregas.');
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/deliveries?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
      return;
    }
    writeJSON(KEYS.DELIVERIES, readJSON(KEYS.DELIVERIES, []).filter((d) => d.id !== id));
  }

  // =========================================================================
  // MANUAL PDF + ANEXOS INDIVIDUALES (ALMACENADOS EN INDEXEDDB)
  // =========================================================================
  function openManualIDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('Navegador sin soporte de almacenamiento de archivos.')); return; }
      const req = window.indexedDB.open('ObraBanadoresManualDB', 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs');
        if (!db.objectStoreNames.contains('anexos')) db.createObjectStore('anexos', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('No se pudo abrir la base local del Manual.'));
    });
  }

  const BUILTIN_MANUAL_DISMISSED_KEY = 'roperia_obs_builtin_manual_dismissed_v1';
  const BUILTIN_ANEXO_DISMISSED_KEY = 'roperia_obs_builtin_anexo4_dismissed_v1';

  async function fetchBuiltinPdfBuffer(relUrl) {
    try {
      const res = await fetch(relUrl);
      if (!res.ok) return null;
      return await res.arrayBuffer();
    } catch (_) {
      return null;
    }
  }

  async function saveManualPDF(file, customTitle = '') {
    if (!isAdmin()) throw new Error('Solo el Administrador puede subir o cambiar el Manual PDF.');
    if (!file) throw new Error('Seleccioná un archivo PDF.');
    const buf = await file.arrayBuffer();
    const cleanName = file.name || 'Manual_Obra_Banadores.pdf';
    const record = {
      name: cleanName,
      title: String(customTitle || '').trim() || cleanName.replace(/\.pdf$/i, ''),
      type: file.type || 'application/pdf',
      size: file.size || buf.byteLength,
      updated_at: new Date().toISOString(),
      buffer: buf
    };
    try { localStorage.removeItem(BUILTIN_MANUAL_DISMISSED_KEY); } catch (_) {}
    const db = await openManualIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('docs', 'readwrite');
      tx.objectStore('docs').put(record, 'manual_pdf');
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error('No se pudo guardar el Manual.'));
    });
  }

  async function getManualPDF() {
    let stored = null;
    try {
      const db = await openManualIDB();
      stored = await new Promise((resolve, reject) => {
        const tx = db.transaction('docs', 'readonly');
        const req = tx.objectStore('docs').get('manual_pdf');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      stored = null;
    }
    if (stored && stored.buffer) return stored;

    if (localStorage.getItem(BUILTIN_MANUAL_DISMISSED_KEY) === '1') return null;

    const buf = await fetchBuiltinPdfBuffer('./docs/manual-obra-banadores.pdf');
    if (!buf) return null;
    const builtinRec = {
      name: 'Manual_de_Procedimiento_Obra_Banadores.pdf',
      title: 'Manual de Procedimiento — Obra Bañadores',
      type: 'application/pdf',
      size: buf.byteLength,
      updated_at: '2026-11-28T00:00:00.000Z',
      buffer: buf
    };
    try {
      const db = await openManualIDB();
      await new Promise((resolve) => {
        const tx = db.transaction('docs', 'readwrite');
        tx.objectStore('docs').put(builtinRec, 'manual_pdf');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
    return builtinRec;
  }

  async function deleteManualPDF() {
    if (!isAdmin()) throw new Error('Solo el Administrador puede quitar el Manual.');
    try { localStorage.setItem(BUILTIN_MANUAL_DISMISSED_KEY, '1'); } catch (_) {}
    const db = await openManualIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('docs', 'readwrite');
      tx.objectStore('docs').delete('manual_pdf');
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function addManualAnexo(file, title) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede agregar anexos.');
    if (!file) throw new Error('Seleccioná un archivo PDF.');
    const buf = await file.arrayBuffer();
    const cleanName = file.name || 'Anexo.pdf';
    const record = {
      id: generateId(),
      title: String(title || '').trim() || cleanName.replace(/\.pdf$/i, ''),
      name: cleanName,
      type: file.type || 'application/pdf',
      size: file.size || buf.byteLength,
      created_at: new Date().toISOString(),
      buffer: buf
    };
    const db = await openManualIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('anexos', 'readwrite');
      tx.objectStore('anexos').put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error('No se pudo guardar el anexo.'));
    });
  }

  async function listManualAnexos() {
    let rows = [];
    try {
      const db = await openManualIDB();
      rows = await new Promise((resolve, reject) => {
        const tx = db.transaction('anexos', 'readonly');
        const req = tx.objectStore('anexos').getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      rows = [];
    }

    const hasBuiltinAnexo = rows.some((r) => r.id === 'builtin-anexo-iv-merienda');
    if (!hasBuiltinAnexo && localStorage.getItem(BUILTIN_ANEXO_DISMISSED_KEY) !== '1') {
      const buf = await fetchBuiltinPdfBuffer('./docs/anexo-iv-servicio-de-merienda.pdf');
      if (buf) {
        const builtinAnexo = {
          id: 'builtin-anexo-iv-merienda',
          title: 'Anexo IV — Servicio de Merienda',
          name: 'Anexo_IV_Servicio_de_Merienda.pdf',
          type: 'application/pdf',
          size: buf.byteLength,
          created_at: '2026-11-28T00:00:00.000Z',
          buffer: buf
        };
        rows.push(builtinAnexo);
        try {
          const db = await openManualIDB();
          await new Promise((resolve) => {
            const tx = db.transaction('anexos', 'readwrite');
            tx.objectStore('anexos').put(builtinAnexo);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          });
        } catch (_) {}
      }
    }

    rows.sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
    return rows;
  }

  async function deleteManualAnexo(id) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede quitar anexos.');
    if (id === 'builtin-anexo-iv-merienda') {
      try { localStorage.setItem(BUILTIN_ANEXO_DISMISSED_KEY, '1'); } catch (_) {}
    }
    const db = await openManualIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('anexos', 'readwrite');
      tx.objectStore('anexos').delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function exportBackupJSON() {
    const [beneficiaries, deliveries, fichas] = await Promise.all([
      listBeneficiaries(),
      listDeliveries(),
      listFichas()
    ]);
    return JSON.stringify(
      { app: 'Obra Banadores Salta', exported_at: new Date().toISOString(), beneficiaries, deliveries, fichas },
      null,
      2
    );
  }

  // =========================================================================
  // ALMACÉN (MERIENDA + FREEZERS DE PAN + LISTADO GENERAL EDITABLE)
  // =========================================================================
  const DEFAULT_MERIENDA_ITEMS = [
    { id: 'mer-te', name: 'Té', unit: 'paquetes', quantity: 0, section: 'merienda', notes: '' },
    { id: 'mer-azucar', name: 'Azúcar', unit: 'paquetes', quantity: 0, section: 'merienda', notes: '' },
    { id: 'mer-dulces', name: 'Dulces', unit: 'paquetes', quantity: 0, section: 'merienda', notes: '' },
    { id: 'mer-mermelada', name: 'Mermelada / Dulce de leche', unit: 'frascos', quantity: 0, section: 'merienda', notes: '' }
  ];
  const FIXED_MERIENDA_IDS = new Set(['mer-te', 'mer-azucar']);
  const FIXED_MERIENDA_NAMES = new Set(['te', 'azucar']);
  const FIXED_MERIENDA_ITEMS = DEFAULT_MERIENDA_ITEMS.filter((d) => FIXED_MERIENDA_IDS.has(d.id));

  const DEFAULT_FREEZERS = [
    { id: 'freezer-cocina', label: 'Freezer Cocina', has_bread: false, bags: 0, note: '', updated_by: '', updated_at: '' },
    { id: 'freezer-oficina', label: 'Freezer Oficina', has_bread: false, bags: 0, note: '', updated_by: '', updated_at: '' }
  ];

  function ensureLocalAlmacenSeed() {
    let items = readJSON(KEYS.ALMACEN_ITEMS, null);
    if (!Array.isArray(items)) {
      items = DEFAULT_MERIENDA_ITEMS.map((x) => Object.assign({ created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, x));
      writeJSON(KEYS.ALMACEN_ITEMS, items);
    } else {
      let changed = false;
      FIXED_MERIENDA_ITEMS.forEach((def) => {
        if (!items.some((i) => i.id === def.id || (i.section === 'merienda' && normalizeTextKey(i.name) === normalizeTextKey(def.name)))) {
          items.unshift(Object.assign({ created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, def));
          changed = true;
        }
      });
      if (changed) writeJSON(KEYS.ALMACEN_ITEMS, items);
    }
    let freezers = readJSON(KEYS.ALMACEN_FREEZERS, null);
    if (!Array.isArray(freezers) || freezers.length < 2) {
      freezers = DEFAULT_FREEZERS.map((f) => Object.assign({}, f));
      writeJSON(KEYS.ALMACEN_FREEZERS, freezers);
    }
    return { items, freezers };
  }

  function encodeAlmacenMeta(section, notes, expiryDate) {
    const cleanNotes = String(notes || '').trim();
    const cleanExp = String(expiryDate || '').trim();
    const parts = [];
    if (section === 'merienda') parts.push('__merienda__');
    if (cleanExp) parts.push(`[VENC:${cleanExp}]`);
    if (cleanNotes) parts.push(cleanNotes);
    return parts.join(' ').trim();
  }

  function decodeAlmacenMeta(rawNotes) {
    let txt = String(rawNotes || '');
    const isMerienda = txt.includes('__merienda__');
    txt = txt.replace(/__merienda__/g, '').trim();
    let expiry_date = '';
    const m = txt.match(/\[VENC:(\d{4}-\d{2}-\d{2})\]/);
    if (m) {
      expiry_date = m[1];
      txt = txt.replace(/\[VENC:\d{4}-\d{2}-\d{2}\]/g, '').trim();
    }
    return { section: isMerienda ? 'merienda' : 'general', expiry_date, notes: txt };
  }

  async function listAlmacenItems() {
    if (isCloudMode()) {
      try {
        const rows = await supabaseRequest('/rest/v1/almacen_items?select=*&order=created_at.asc');
        if (Array.isArray(rows)) {
          let mapped = rows.map((r) => {
            const meta = decodeAlmacenMeta(r.notes);
            return {
              id: r.id,
              name: r.name,
              unit: r.unit || 'unidades',
              quantity: Math.max(0, Number(r.quantity) || 0),
              section: meta.section,
              expiry_date: meta.expiry_date,
              notes: meta.notes,
              created_at: r.created_at,
              updated_at: r.updated_at || r.created_at
            };
          });
          // Sembrar tarjetas de Merienda SOLO si no hay ninguna cargada aún (evita recrear tarjetas renombradas o eliminadas)
          const existingMer = mapped.filter((x) => x.section === 'merienda');
          const alreadySeededMer = localStorage.getItem('roperia_obs_merienda_seeded_v1') === '1';
          if (existingMer.length === 0 && !alreadySeededMer) {
            try {
              const inserted = await supabaseRequest('/rest/v1/almacen_items', {
                method: 'POST',
                headers: { Prefer: 'return=representation' },
                body: DEFAULT_MERIENDA_ITEMS.map((d) => ({
                  name: d.name,
                  unit: d.unit,
                  quantity: 0,
                  notes: '__merienda__'
                }))
              });
              if (Array.isArray(inserted)) {
                inserted.forEach((r) => {
                  const meta = decodeAlmacenMeta(r.notes);
                  mapped.unshift({
                    id: r.id,
                    name: r.name,
                    unit: r.unit || 'unidades',
                    quantity: Math.max(0, Number(r.quantity) || 0),
                    section: meta.section,
                    expiry_date: meta.expiry_date,
                    notes: meta.notes,
                    created_at: r.created_at,
                    updated_at: r.updated_at || r.created_at
                  });
                });
                localStorage.setItem('roperia_obs_merienda_seeded_v1', '1');
              }
            } catch (_) {
              DEFAULT_MERIENDA_ITEMS.forEach((d) => mapped.unshift(Object.assign({ expiry_date: '', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, d)));
            }
          } else if (existingMer.length > 0 && !alreadySeededMer) {
            localStorage.setItem('roperia_obs_merienda_seeded_v1', '1');
          }
          writeJSON(KEYS.ALMACEN_ITEMS, mapped);
          return mapped;
        }
      } catch (_) {}
    }
    return ensureLocalAlmacenSeed().items;
  }

  async function listAlmacenFreezers() {
    if (isCloudMode()) {
      try {
        const rows = await supabaseRequest('/rest/v1/almacen_freezers?select=*&order=id.asc');
        if (Array.isArray(rows)) {
          // Siempre conservar ambas tarjetas base de freezers (Cocina y Oficina) para que nunca desaparezca ninguna
          const byId = new Map(rows.map((r) => [r.id, r]));
          const merged = DEFAULT_FREEZERS.map((def) => Object.assign({}, def, byId.get(def.id) || {}));
          rows.forEach((r) => {
            if (!DEFAULT_FREEZERS.some((d) => d.id === r.id)) merged.push(r);
          });
          writeJSON(KEYS.ALMACEN_FREEZERS, merged);
          return merged;
        }
      } catch (_) {}
    }
    return ensureLocalAlmacenSeed().freezers;
  }

  async function listAlmacenMovements() {
    if (isCloudMode()) {
      try {
        const rows = await supabaseRequest('/rest/v1/almacen_movements?action=not.in.(novedad,almacen_nota)&select=*&order=created_at.desc&limit=120');
        if (Array.isArray(rows)) return rows;
      } catch (_) {}
    }
    return readJSON(KEYS.ALMACEN_MOVES, []).filter((m) => m && m.action !== 'novedad' && m.action !== 'almacen_nota');
  }

  async function deleteAlmacenMovement(moveId) {
    if (!canEditAlmacen()) {
      throw new Error('No tenés autorización para eliminar movimientos del Almacén.');
    }
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/almacen_movements?id=eq.${encodeURIComponent(moveId)}`, { method: 'DELETE' });
    }
    const moves = readJSON(KEYS.ALMACEN_MOVES, []);
    writeJSON(KEYS.ALMACEN_MOVES, moves.filter((m) => m.id !== moveId));
  }

  async function clearAlmacenMovements() {
    if (!canEditAlmacen()) {
      throw new Error('No tenés autorización para limpiar el historial del Almacén.');
    }
    if (isCloudMode()) {
      await supabaseRequest('/rest/v1/almacen_movements?action=not.in.(novedad,almacen_nota)', { method: 'DELETE' });
    }
    const moves = readJSON(KEYS.ALMACEN_MOVES, []);
    writeJSON(KEYS.ALMACEN_MOVES, moves.filter((m) => m && (m.action === 'novedad' || m.action === 'almacen_nota')));
  }

  // Novedades del día (Ropería) compartidas en la nube usando almacen_movements (action='novedad')
  async function listRoperiaNovedades() {
    if (isCloudMode()) {
      try {
        const rows = await supabaseRequest('/rest/v1/almacen_movements?action=eq.novedad&select=*&order=created_at.desc&limit=100');
        if (Array.isArray(rows)) {
          return rows.map((r) => ({
            id: r.id,
            date: r.item_name || String(r.created_at || '').slice(0, 10),
            text: r.note || '',
            author: r.volunteer_name || 'Voluntario',
            created_at: r.created_at || ''
          }));
        }
      } catch (_) {}
    }
    return readJSON(KEYS.ALMACEN_MOVES, [])
      .filter((m) => m && m.action === 'novedad')
      .map((r) => ({
        id: r.id,
        date: r.item_name || String(r.created_at || '').slice(0, 10),
        text: r.note || '',
        author: r.volunteer_name || 'Voluntario',
        created_at: r.created_at || ''
      }));
  }

  async function addRoperiaNovedad({ date, text }) {
    const cleanText = String(text || '').trim();
    if (!cleanText) throw new Error('Escribí la novedad antes de guardar.');
    const u = getCurrentUser();
    const cleanDate = String(date || new Date().toISOString().slice(0, 10)).trim();
    const author = u ? u.name : 'Voluntario';
    const now = new Date().toISOString();
    if (isCloudMode()) {
      const res = await supabaseRequest('/rest/v1/almacen_movements', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: {
          item_name: cleanDate,
          unit: 'nota',
          action: 'novedad',
          qty: 1,
          location: 'Ropería',
          note: cleanText,
          volunteer_name: author
        }
      });
      const r = Array.isArray(res) && res[0] ? res[0] : {};
      return { id: r.id || generateId(), date: cleanDate, text: cleanText, author, created_at: r.created_at || now };
    }
    const rec = {
      id: generateId(),
      item_name: cleanDate,
      unit: 'nota',
      action: 'novedad',
      qty: 1,
      location: 'Ropería',
      note: cleanText,
      volunteer_name: author,
      created_at: now
    };
    const moves = readJSON(KEYS.ALMACEN_MOVES, []);
    moves.unshift(rec);
    writeJSON(KEYS.ALMACEN_MOVES, moves);
    return { id: rec.id, date: cleanDate, text: cleanText, author, created_at: now };
  }

  async function deleteRoperiaNovedad(id) {
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/almacen_movements?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
    const moves = readJSON(KEYS.ALMACEN_MOVES, []);
    writeJSON(KEYS.ALMACEN_MOVES, moves.filter((m) => m.id !== id));
  }

  // Notas / Observaciones de Almacén General compartidas en la nube usando almacen_movements (action='almacen_nota')
  async function listAlmacenNotas() {
    if (isCloudMode()) {
      try {
        const rows = await supabaseRequest('/rest/v1/almacen_movements?action=eq.almacen_nota&select=*&order=created_at.desc&limit=100');
        if (Array.isArray(rows)) {
          return rows.map((r) => ({
            id: r.id,
            date: r.item_name || String(r.created_at || '').slice(0, 10),
            text: r.note || '',
            author: r.volunteer_name || 'Voluntario',
            created_at: r.created_at || ''
          }));
        }
      } catch (_) {}
    }
    return readJSON(KEYS.ALMACEN_MOVES, [])
      .filter((m) => m && m.action === 'almacen_nota')
      .map((r) => ({
        id: r.id,
        date: r.item_name || String(r.created_at || '').slice(0, 10),
        text: r.note || '',
        author: r.volunteer_name || 'Voluntario',
        created_at: r.created_at || ''
      }));
  }

  async function addAlmacenNota({ date, text }) {
    const cleanText = String(text || '').trim();
    if (!cleanText) throw new Error('Escribí la nota u observación antes de guardar.');
    const u = getCurrentUser();
    const cleanDate = String(date || new Date().toISOString().slice(0, 10)).trim();
    const author = u ? u.name : 'Voluntario';
    const now = new Date().toISOString();
    if (isCloudMode()) {
      const res = await supabaseRequest('/rest/v1/almacen_movements', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: {
          item_name: cleanDate,
          unit: 'nota',
          action: 'almacen_nota',
          qty: 1,
          location: 'Almacén',
          note: cleanText,
          volunteer_name: author
        }
      });
      const r = Array.isArray(res) && res[0] ? res[0] : {};
      return { id: r.id || generateId(), date: cleanDate, text: cleanText, author, created_at: r.created_at || now };
    }
    const rec = {
      id: generateId(),
      item_name: cleanDate,
      unit: 'nota',
      action: 'almacen_nota',
      qty: 1,
      location: 'Almacén',
      note: cleanText,
      volunteer_name: author,
      created_at: now
    };
    const moves = readJSON(KEYS.ALMACEN_MOVES, []);
    moves.unshift(rec);
    writeJSON(KEYS.ALMACEN_MOVES, moves);
    return { id: rec.id, date: cleanDate, text: cleanText, author, created_at: now };
  }

  async function deleteAlmacenNota(id) {
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/almacen_movements?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
    const moves = readJSON(KEYS.ALMACEN_MOVES, []);
    writeJSON(KEYS.ALMACEN_MOVES, moves.filter((m) => m.id !== id));
  }

  async function recordAlmacenMovement({ item_id, item_name, unit, action, qty, location, note }) {
    const u = getCurrentUser();
    const move = {
      id: generateId(),
      item_id: String(item_id || ''),
      item_name: String(item_name || '').trim(),
      unit: String(unit || 'unidades').trim(),
      action: action === 'in' ? 'in' : (action === 'undo' ? 'undo' : 'out'),
      qty: Math.max(1, Number(qty) || 1),
      location: location || 'Almacén',
      note: String(note || '').trim(),
      volunteer_name: u ? u.name : 'Voluntario',
      created_at: new Date().toISOString()
    };
    if (isCloudMode()) {
      try {
        await supabaseRequest('/rest/v1/almacen_movements', {
          method: 'POST',
          body: {
            item_name: move.item_name,
            unit: move.unit,
            action: move.action,
            qty: move.qty,
            location: move.location,
            note: move.note,
            volunteer_name: move.volunteer_name
          }
        });
      } catch (_) {}
    }
    const moves = readJSON(KEYS.ALMACEN_MOVES, []);
    moves.unshift(move);
    if (moves.length > 500) moves.length = 500;
    writeJSON(KEYS.ALMACEN_MOVES, moves);
    return move;
  }

  async function saveAlmacenItem({ id, name, unit, quantity, section, notes, expiry_date }) {
    if (!canEditAlmacen()) {
      throw new Error('No tenés autorización para modificar el Almacén. Pedile permiso al Administrador.');
    }
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Escribí el nombre del insumo.');
    const cleanUnit = String(unit || 'unidades').trim() || 'unidades';
    const qty = Math.max(0, parseInt(quantity, 10) || 0);
    const sec = section === 'merienda' ? 'merienda' : 'general';
    const cleanNotes = String(notes || '').trim();
    const cleanExpiry = sec === 'merienda' ? '' : String(expiry_date || '').trim();
    const encodedNotes = encodeAlmacenMeta(sec, cleanNotes, cleanExpiry);
    const now = new Date().toISOString();

    if (isCloudMode()) {
      const currentList = await listAlmacenItems();
      if (id) {
        const prevItem = currentList.find((x) => x.id === id);
        const prevQty = prevItem ? (Number(prevItem.quantity) || 0) : qty;
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id));
        if (isUuid) {
          await supabaseRequest(`/rest/v1/almacen_items?id=eq.${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: { name: cleanName, unit: cleanUnit, quantity: qty, notes: encodedNotes, updated_at: now }
          });
          if (qty !== prevQty) {
            const diff = qty - prevQty;
            await recordAlmacenMovement({
              item_id: id,
              item_name: cleanName,
              unit: cleanUnit,
              action: sec === 'merienda' ? (diff > 0 ? 'out' : 'undo') : (diff > 0 ? 'in' : 'out'),
              qty: Math.abs(diff),
              location: sec === 'merienda' ? 'Merienda' : 'Almacén General',
              note: 'Ajuste manual'
            });
          }
          return { id, name: cleanName, unit: cleanUnit, quantity: qty, section: sec, expiry_date: cleanExpiry, notes: cleanNotes, updated_at: now };
        }
      }
      const res = await supabaseRequest('/rest/v1/almacen_items', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: { name: cleanName, unit: cleanUnit, quantity: qty, notes: encodedNotes, updated_at: now }
      });
      const r = Array.isArray(res) && res[0] ? res[0] : {};
      const createdId = r.id || generateId();
      if (qty > 0) {
        await recordAlmacenMovement({
          item_id: createdId,
          item_name: cleanName,
          unit: cleanUnit,
          action: 'in',
          qty,
          location: sec === 'merienda' ? 'Merienda' : 'Almacén General',
          note: 'Carga inicial'
        });
      }
      return { id: createdId, name: cleanName, unit: cleanUnit, quantity: qty, section: sec, expiry_date: cleanExpiry, notes: cleanNotes, created_at: r.created_at || now, updated_at: now };
    }

    const { items } = ensureLocalAlmacenSeed();
    if (id) {
      const idx = items.findIndex((x) => x.id === id);
      if (idx !== -1) {
        const prevQty = Number(items[idx].quantity) || 0;
        items[idx] = Object.assign({}, items[idx], {
          name: cleanName, unit: cleanUnit, quantity: qty, section: sec, expiry_date: cleanExpiry, notes: cleanNotes, updated_at: now
        });
        writeJSON(KEYS.ALMACEN_ITEMS, items);
        if (qty !== prevQty) {
          const diff = qty - prevQty;
          await recordAlmacenMovement({
            item_id: items[idx].id,
            item_name: cleanName,
            unit: cleanUnit,
            action: sec === 'merienda' ? (diff > 0 ? 'out' : 'undo') : (diff > 0 ? 'in' : 'out'),
            qty: Math.abs(diff),
            location: sec === 'merienda' ? 'Merienda' : 'Almacén General',
            note: 'Ajuste manual'
          });
        }
        return items[idx];
      }
    }

    const created = {
      id: generateId(),
      name: cleanName,
      unit: cleanUnit,
      quantity: qty,
      section: sec,
      expiry_date: cleanExpiry,
      notes: cleanNotes,
      created_at: now,
      updated_at: now
    };
    items.push(created);
    writeJSON(KEYS.ALMACEN_ITEMS, items);
    if (qty > 0) {
      await recordAlmacenMovement({
        item_id: created.id,
        item_name: cleanName,
        unit: cleanUnit,
        action: 'in',
        qty,
        location: sec === 'merienda' ? 'Merienda' : 'Almacén General',
        note: 'Carga inicial'
      });
    }
    return created;
  }

  // En Merienda el contador suma retiros (+1 = retiré 1, -1 = corregir retiro); en Almacén General gestiona stock/retiros
  async function adjustAlmacenItemQty(itemId, delta, note = '') {
    if (!canEditAlmacen()) {
      throw new Error('No tenés autorización para modificar el Almacén. Pedile permiso al Administrador.');
    }
    const items = isCloudMode() ? await listAlmacenItems() : ensureLocalAlmacenSeed().items;
    const item = items.find((x) => x.id === itemId);
    if (!item) throw new Error('Insumo no encontrado.');
    const d = parseInt(delta, 10) || 0;
    if (d === 0) return item;
    const prev = Math.max(0, Number(item.quantity) || 0);
    const next = Math.max(0, prev + d);
    if (next === prev) return item;
    item.quantity = next;
    item.updated_at = new Date().toISOString();

    if (isCloudMode()) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(item.id));
      if (isUuid) {
        await supabaseRequest(`/rest/v1/almacen_items?id=eq.${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          body: { quantity: next, updated_at: item.updated_at }
        });
      }
    } else {
      writeJSON(KEYS.ALMACEN_ITEMS, items);
    }

    const isMerienda = item.section === 'merienda';
    await recordAlmacenMovement({
      item_id: item.id,
      item_name: item.name,
      unit: item.unit,
      action: isMerienda ? (d > 0 ? 'out' : 'undo') : (d > 0 ? 'in' : 'out'),
      qty: Math.abs(next - prev),
      location: isMerienda ? 'Merienda' : 'Almacén General',
      note: isMerienda ? (d > 0 ? 'Retiro de área' : 'Corrección de retiro') : note
    });
    return item;
  }

  async function deleteAlmacenItem(itemId) {
    if (!canEditAlmacen()) {
      throw new Error('No tenés autorización para eliminar insumos del Almacén. Pedile permiso al Administrador.');
    }
    const items = isCloudMode() ? await listAlmacenItems() : ensureLocalAlmacenSeed().items;
    const target = items.find((x) => x.id === itemId);
    if (!target) return;
    if (isCloudMode()) {
      await supabaseRequest(`/rest/v1/almacen_items?id=eq.${encodeURIComponent(itemId)}`, { method: 'DELETE' });
    } else {
      writeJSON(KEYS.ALMACEN_ITEMS, items.filter((x) => x.id !== itemId));
    }
  }

  function decodeFreezerPayload(rawNote, fallbackBags = 0) {
    const str = String(rawNote || '').trim();
    if (str.startsWith('{"__v":2')) {
      try {
        const parsed = JSON.parse(str);
        const items = Array.isArray(parsed.items)
          ? parsed.items.map((it) => ({
              id: String(it.id || generateId()),
              name: String(it.name || 'Producto').trim(),
              qty: Math.max(0, parseInt(it.qty, 10) || 0),
              expiry_date: String(it.expiry_date || '').trim()
            }))
          : [];
        return { items, note: String(parsed.note || '').trim() };
      } catch (_) {}
    }
    const items = [];
    const nBags = Math.max(0, parseInt(fallbackBags, 10) || 0);
    if (nBags > 0) {
      items.push({ id: 'legacy-pan', name: 'Pan', qty: nBags, expiry_date: '' });
    }
    return { items, note: str };
  }

  function encodeFreezerPayload(items, note) {
    return JSON.stringify({
      __v: 2,
      items: (items || []).map((it) => ({
        id: String(it.id || generateId()),
        name: String(it.name || '').trim(),
        qty: Math.max(0, parseInt(it.qty, 10) || 0),
        expiry_date: String(it.expiry_date || '').trim()
      })),
      note: String(note || '').trim()
    });
  }

  async function persistFreezerRecord(f) {
    const freezers = ensureLocalAlmacenSeed().freezers;
    const idx = freezers.findIndex((x) => x.id === f.id);
    if (idx >= 0) freezers[idx] = f;
    else freezers.push(f);
    writeJSON(KEYS.ALMACEN_FREEZERS, freezers);
    if (isCloudMode()) {
      try {
        await supabaseRequest('/rest/v1/almacen_freezers?on_conflict=id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: f
        });
      } catch (_) {}
    }
  }

  async function getFreezerById(freezerId) {
    const list = await listAlmacenFreezers();
    const f = list.find((x) => x.id === freezerId);
    if (!f) throw new Error('Freezer no encontrado.');
    return Object.assign({}, f);
  }

  async function saveFreezerItem(freezerId, { id, name, qty, expiry_date }) {
    if (!canEditAlmacen()) throw new Error('No tenés autorización para modificar los freezers.');
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Escribí el nombre del producto (ej. Pan, Fiambre, Gaseosa...).');
    const cleanQty = Math.max(0, parseInt(qty, 10) || 0);
    const cleanExp = String(expiry_date || '').trim();
    const u = getCurrentUser();
    const f = await getFreezerById(freezerId);
    const payload = decodeFreezerPayload(f.note, f.bags);
    let actionType = 'in';
    let actionQty = Math.max(1, cleanQty);

    if (id) {
      const idx = payload.items.findIndex((x) => x.id === id);
      if (idx >= 0) {
        const diff = cleanQty - (payload.items[idx].qty || 0);
        actionType = diff >= 0 ? 'in' : 'out';
        actionQty = Math.abs(diff);
        payload.items[idx] = { id, name: cleanName, qty: cleanQty, expiry_date: cleanExp };
      } else {
        payload.items.push({ id: generateId(), name: cleanName, qty: cleanQty, expiry_date: cleanExp });
      }
    } else {
      payload.items.push({ id: generateId(), name: cleanName, qty: cleanQty, expiry_date: cleanExp });
    }

    const totalQty = payload.items.reduce((s, it) => s + (Number(it.qty) || 0), 0);
    f.bags = totalQty;
    f.has_bread = totalQty > 0;
    f.note = encodeFreezerPayload(payload.items, payload.note);
    f.updated_by = u ? u.name : 'Voluntario';
    f.updated_at = new Date().toISOString();
    await persistFreezerRecord(f);

    if (actionQty > 0) {
      await recordAlmacenMovement({
        item_name: cleanName,
        unit: 'u.',
        action: actionType,
        qty: actionQty,
        location: f.label,
        note: cleanExp ? `Vence ${cleanExp}` : ''
      });
    }
    return f;
  }

  async function adjustFreezerItemQty(freezerId, itemId, delta) {
    if (!canEditAlmacen()) throw new Error('No tenés autorización para modificar los freezers.');
    const u = getCurrentUser();
    const f = await getFreezerById(freezerId);
    const payload = decodeFreezerPayload(f.note, f.bags);
    const it = payload.items.find((x) => x.id === itemId);
    if (!it) return f;
    const prev = Math.max(0, Number(it.qty) || 0);
    const next = Math.max(0, prev + (parseInt(delta, 10) || 0));
    if (next === prev) return f;
    it.qty = next;
    const totalQty = payload.items.reduce((s, x) => s + (Number(x.qty) || 0), 0);
    f.bags = totalQty;
    f.has_bread = totalQty > 0;
    f.note = encodeFreezerPayload(payload.items, payload.note);
    f.updated_by = u ? u.name : 'Voluntario';
    f.updated_at = new Date().toISOString();
    await persistFreezerRecord(f);
    await recordAlmacenMovement({
      item_name: it.name,
      unit: 'u.',
      action: next > prev ? 'in' : 'out',
      qty: Math.abs(next - prev),
      location: f.label,
      note: ''
    });
    return f;
  }

  async function deleteFreezerItem(freezerId, itemId) {
    if (!canEditAlmacen()) throw new Error('No tenés autorización para modificar los freezers.');
    const u = getCurrentUser();
    const f = await getFreezerById(freezerId);
    const payload = decodeFreezerPayload(f.note, f.bags);
    const removed = payload.items.find((x) => x.id === itemId);
    payload.items = payload.items.filter((x) => x.id !== itemId);
    const totalQty = payload.items.reduce((s, x) => s + (Number(x.qty) || 0), 0);
    f.bags = totalQty;
    f.has_bread = totalQty > 0;
    f.note = encodeFreezerPayload(payload.items, payload.note);
    f.updated_by = u ? u.name : 'Voluntario';
    f.updated_at = new Date().toISOString();
    await persistFreezerRecord(f);
    if (removed && (removed.qty || 0) > 0) {
      await recordAlmacenMovement({
        item_name: removed.name,
        unit: 'u.',
        action: 'out',
        qty: removed.qty,
        location: f.label,
        note: 'Retirado del freezer'
      });
    }
    return f;
  }

  async function saveFreezerNote(freezerId, noteText) {
    if (!canEditAlmacen()) throw new Error('No tenés autorización para modificar las notas del freezer.');
    const u = getCurrentUser();
    const f = await getFreezerById(freezerId);
    const payload = decodeFreezerPayload(f.note, f.bags);
    payload.note = String(noteText || '').trim();
    const totalQty = payload.items.reduce((s, x) => s + (Number(x.qty) || 0), 0);
    f.bags = totalQty;
    f.has_bread = totalQty > 0;
    f.note = encodeFreezerPayload(payload.items, payload.note);
    f.updated_by = u ? u.name : 'Voluntario';
    f.updated_at = new Date().toISOString();
    await persistFreezerRecord(f);
    return f;
  }

  async function updateAlmacenFreezer(freezerId, { has_bread, bags, note, actionType, actionQty }) {
    if (!canEditAlmacen()) {
      throw new Error('No tenés autorización para modificar los freezers del Almacén. Pedile permiso al Administrador.');
    }
    const u = getCurrentUser();
    const f = await getFreezerById(freezerId);
    const cleanBags = Math.max(0, parseInt(bags, 10) || 0);
    f.bags = cleanBags;
    f.has_bread = has_bread !== undefined ? Boolean(has_bread) : cleanBags > 0;
    if (!f.has_bread) f.bags = 0;
    if (note !== undefined) f.note = String(note || '').trim();
    f.updated_by = u ? u.name : 'Voluntario';
    f.updated_at = new Date().toISOString();
    await persistFreezerRecord(f);
    if (actionType) {
      await recordAlmacenMovement({
        item_name: 'Freezer',
        unit: 'u.',
        action: actionType,
        qty: Math.max(1, Number(actionQty) || 1),
        location: f.label,
        note: f.has_bread ? 'Actualizado' : 'Vaciado'
      });
    }
    return f;
  }

  // =========================================================================
  // VIDEOS DE LA FUNDACIÓN (PORTADA HORIZONTAL + LINK DE DESCARGA A DRIVE)
  // =========================================================================
  async function listFoundationVideos() {
    if (isCloudMode()) {
      try {
        const rows = await supabaseRequest('/rest/v1/foundation_videos?select=*&order=created_at.desc');
        if (Array.isArray(rows)) return rows;
      } catch (_) {}
    }
    return readJSON(KEYS.VIDEOS, []);
  }

  async function addFoundationVideo({ title, link_url, thumb_url }) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede agregar videos.');
    const cleanTitle = String(title || '').trim();
    let cleanUrl = String(link_url || '').trim();
    if (!cleanTitle) throw new Error('Escribí un título para el video.');
    if (!cleanUrl) throw new Error('Pegá el link de descarga de Google Drive.');
    if (!/^https?:\/\//i.test(cleanUrl)) cleanUrl = 'https://' + cleanUrl;

    const u = getCurrentUser();
    const rec = {
      id: generateId(),
      title: cleanTitle,
      link_url: cleanUrl,
      thumb_url: String(thumb_url || '').trim(),
      created_by: u ? u.name : 'Administrador',
      created_at: new Date().toISOString()
    };

    if (isCloudMode()) {
      try {
        const res = await supabaseRequest('/rest/v1/foundation_videos', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: {
            title: rec.title,
            link_url: rec.link_url,
            thumb_url: rec.thumb_url,
            created_by: rec.created_by
          }
        });
        if (Array.isArray(res) && res[0]) return res[0];
      } catch (_) {}
    }
    const list = readJSON(KEYS.VIDEOS, []);
    list.unshift(rec);
    writeJSON(KEYS.VIDEOS, list);
    return rec;
  }

  async function deleteFoundationVideo(videoId) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede eliminar videos.');
    if (isCloudMode()) {
      try {
        await supabaseRequest(`/rest/v1/foundation_videos?id=eq.${encodeURIComponent(videoId)}`, { method: 'DELETE' });
      } catch (_) {}
    }
    writeJSON(KEYS.VIDEOS, readJSON(KEYS.VIDEOS, []).filter((v) => v.id !== videoId));
  }

  async function importBackupJSON(jsonText) {
    if (!isAdmin()) throw new Error('Solo el Administrador puede restaurar respaldos.');
    const parsed = JSON.parse(jsonText);
    if (!Array.isArray(parsed.beneficiaries) || !Array.isArray(parsed.deliveries)) {
      throw new Error('Archivo de respaldo no válido.');
    }
    writeJSON(KEYS.BENEFICIARIES, parsed.beneficiaries.map(normalizePerson));
    writeJSON(KEYS.DELIVERIES, parsed.deliveries);
    if (Array.isArray(parsed.fichas)) writeJSON(KEYS.FICHAS, parsed.fichas.map(normalizeFicha));
  }

  return {
    ADMIN_EMAIL,
    SESSION_TIMEOUT_MS,
    GARMENT_SIZES,
    getTheme,
    setTheme,
    getCloudConfig,
    isCloudMode,
    setCloudConfig,
    clearCloudConfig,
    getCurrentUser,
    isAdmin,
    canEditRoperia,
    canEditAlmacen,
    refreshCurrentUserPermissions,
    touchSessionActivity,
    isSessionExpired,
    isFichaUnlocked,
    isFichaReadOnly,
    setFichaUnlocked,
    getLastLoginEmail,
    register,
    login,
    logout,
    isFingerprintHardwareAvailable,
    getSavedFingerprintMeta,
    hasFingerprintForCurrentUser,
    enableFingerprintForCurrentUser,
    disableFingerprintForCurrentUser,
    loginWithFingerprint,
    getCurrentUserRecord,
    requestOrSetupFichaPassword,
    unlockFichaWithPassword,
    listUsers,
    setUserAccountStatus,
    setUserModulePermissions,
    deleteUserAccount,
    markCurrentDeviceInstalled,
    setUserFichaAccess,
    markAllRegistrationsSeen,
    toggleUserActive,
    listBeneficiaries,
    syncInitialPadronToActiveStore,
    saveBeneficiary,
    deleteBeneficiary,
    listFichas,
    ensureAllPadronMigratedToFichas,
    runAdminCleanupDuplicates,
    saveFicha,
    deleteFicha,
    listDeliveries,
    upsertDelivery,
    deleteDelivery,
    saveManualPDF,
    getManualPDF,
    deleteManualPDF,
    addManualAnexo,
    listManualAnexos,
    deleteManualAnexo,
    listAlmacenItems,
    listAlmacenFreezers,
    listAlmacenMovements,
    deleteAlmacenMovement,
    clearAlmacenMovements,
    listRoperiaNovedades,
    addRoperiaNovedad,
    deleteRoperiaNovedad,
    listAlmacenNotas,
    addAlmacenNota,
    deleteAlmacenNota,
    saveAlmacenItem,
    adjustAlmacenItemQty,
    deleteAlmacenItem,
    updateAlmacenFreezer,
    decodeFreezerPayload,
    saveFreezerItem,
    adjustFreezerItemQty,
    deleteFreezerItem,
    saveFreezerNote,
    listFoundationVideos,
    addFoundationVideo,
    deleteFoundationVideo,
    exportBackupJSON,
    importBackupJSON
  };
})();
