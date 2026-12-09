'use strict';

/* =========================================================
 * Sincronización con la nube (Firebase) entre los iPhones de Jorge y Ana.
 *
 * - Cada iPhone queda vinculado a una cuenta (email + contraseña) y a su perfil.
 *   Después solo se pide el PIN de 4 cifras.
 * - Datos privados en users/{uid}/tx|inv|rec/{id} y users/{uid}/meta/main (ajustes).
 *   Compartidos en shared/{id}. Las reglas del servidor impiden leer lo del otro.
 * - La app sigue trabajando con su copia local (localStorage): cada vez que se guarda,
 *   se suben solo los documentos que han cambiado; lo que llega de la nube sustituye
 *   a la copia local. Firestore guarda una caché propia y una cola de cambios, así que
 *   funciona sin conexión y sincroniza al volver la cobertura.
 * Este archivo se carga antes que app.js; solo usa sus funciones cuando ya existen.
 * ========================================================= */

const CLOUD_LINK_KEY = 'gastos-nube';
const CLOUD_LOCAL_KEY = 'gastos-nube-desactivada';
const CLOUD_COLS = { tx: 'transactions', inv: 'investments', rec: 'recurring' };

const cloud = {
  configured: !!(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey),
  localOnly: localStorage.getItem(CLOUD_LOCAL_KEY) === '1',
  backend: null,
  failed: false,
  authKnown: false,
  user: null,
  unsubs: [],
  synced: null, // id -> JSON de lo último que hay en la nube, por colección
  got: null,
  live: false,
  starting: false,
  status: 'off', // off | connecting | live | offline | error
};

const cloudMode = () => cloud.configured && !cloud.localOnly;

/** JSON con las claves ordenadas, para comparar objetos sin que importe el orden. */
function stableJson(v) {
  return JSON.stringify(v, (k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {})
      : x);
}
const plainCopy = (o) => JSON.parse(JSON.stringify(o)); // sin propiedades undefined

function cloudLink() {
  try { return JSON.parse(localStorage.getItem(CLOUD_LINK_KEY)) || null; } catch { return null; }
}
function setCloudLink(link) {
  if (link) localStorage.setItem(CLOUD_LINK_KEY, JSON.stringify(link));
  else localStorage.removeItem(CLOUD_LINK_KEY);
}
/** Perfil al que está vinculado este iPhone (si la sesión de la nube coincide). */
function linkedProfile() {
  const l = cloudLink();
  if (!l || (cloud.user && l.uid !== cloud.user.uid)) return null;
  return PROFILES.find((p) => p.id === l.profile) || null;
}

/* ---------- Arranque ---------- */
function cloudBoot() {
  if (!cloudMode()) return;
  cloud.status = 'connecting';
  const attach = () => {
    if (cloud.backend || cloud.failed) return;
    if (!window.CloudBackend) {
      cloud.failed = true;
      cloud.status = 'error';
      onCloudAuthKnown();
      return;
    }
    cloud.backend = window.CloudBackend;
    cloud.backend.onAuth((user) => {
      cloud.user = user;
      cloud.authKnown = true;
      onCloudAuthKnown();
    });
  };
  window.addEventListener('cloud-backend', attach);
  if (window.CloudBackend || window.CloudBackendError) attach();
  // Si la nube tarda mucho (p. ej. sin cobertura), se sigue con lo guardado en el iPhone
  setTimeout(() => {
    if (cloud.authKnown) return;
    if (!cloud.backend) { cloud.failed = true; cloud.status = 'error'; }
    onCloudAuthKnown();
  }, 8000);
  window.addEventListener('online', () => { if (profile && cloud.user && !cloud.live) cloudStart(); renderSyncStatus(); });
  window.addEventListener('offline', renderSyncStatus);
}

function onCloudAuthKnown() {
  if (profile) {
    // Ya dentro (entró con el PIN y los datos del iPhone): se conecta ahora
    if (cloud.user && linkedProfile() === profile) cloudStart();
    else if (cloud.authKnown && !cloud.user) lock(); // la sesión de la nube se cerró
    renderSyncStatus();
    return;
  }
  showLockStart();
}

/** Qué pantalla mostrar al bloquear o arrancar. */
function showLockStart() {
  if (!cloudMode()) return showLockChoose();
  const linked = linkedProfile();
  if (cloud.user) {
    if (linked) return showLockPin(linked, { fixed: true });
    return resolveLink();
  }
  if (linked && (!cloud.authKnown || cloud.failed)) {
    // Aún sin respuesta de la nube (o sin conexión): se entra con los datos del iPhone
    return showLockPin(linked, { fixed: true });
  }
  if (!cloud.authKnown && !cloud.failed) return showLockPanel('lockLoading');
  return showLockLogin();
}

function showLockPanel(id) {
  lockState.pick = null;
  lockState.pin = '';
  document.documentElement.dataset.profile = '';
  for (const p of ['lockChoose', 'lockPin', 'lockLogin', 'lockLoading']) $('#' + p).hidden = p !== id;
}

function showLockLogin(message = '') {
  showLockPanel('lockLogin');
  const err = $('#loginError');
  const msg = message || (cloud.failed ? 'No se puede conectar con la nube. Comprueba que tienes internet.' : '');
  err.textContent = msg;
  err.hidden = !msg;
  $('#loginBtn').disabled = false;
}

/** Tras iniciar sesión: averigua de quién es la cuenta (o lo pregunta la primera vez). */
async function resolveLink() {
  showLockPanel('lockLoading');
  try {
    const doc = await cloud.backend.getDoc(`users/${cloud.user.uid}`);
    const p = doc && PROFILES.find((x) => x.id === doc.profile);
    if (p) {
      setCloudLink({ uid: cloud.user.uid, profile: p.id, email: cloud.user.email });
      return showLockPin(p, { fixed: true });
    }
  } catch (e) {
    return showLockLogin('No se pudo leer tu cuenta. Comprueba la conexión e inténtalo de nuevo.');
  }
  showLockChoose({ link: true });
}

async function linkProfile(p) {
  const ok = await appConfirm(
    `Tu cuenta (${cloud.user.email}) quedará unida al perfil de ${p.name}. No se puede cambiar después.`,
    { title: `¿Eres ${p.name}?`, ok: `Soy ${p.name}` });
  if (!ok) return;
  try {
    await cloud.backend.setDoc(`users/${cloud.user.uid}`, { profile: p.id });
  } catch (e) {
    return appAlert('Comprueba la conexión a internet e inténtalo de nuevo.', 'No se pudo vincular');
  }
  setCloudLink({ uid: cloud.user.uid, profile: p.id, email: cloud.user.email });
  showLockPin(p, { fixed: true });
}

const LOGIN_ERRORS = {
  'auth/invalid-credential': 'Email o contraseña incorrectos.',
  'auth/invalid-login-credentials': 'Email o contraseña incorrectos.',
  'auth/wrong-password': 'Email o contraseña incorrectos.',
  'auth/user-not-found': 'Email o contraseña incorrectos.',
  'auth/invalid-email': 'El email no es válido.',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.',
  'auth/network-request-failed': 'Sin conexión a internet.',
  'auth/user-disabled': 'Esta cuenta está desactivada.',
};

async function cloudLogin(ev) {
  ev.preventDefault();
  const email = $('#loginEmail').value.trim();
  const pass = $('#loginPass').value;
  if (!email || !pass) return showLockLogin('Escribe tu email y tu contraseña.');
  if (!cloud.backend) return showLockLogin('No se puede conectar con la nube. Comprueba que tienes internet y vuelve a abrir la app.');
  $('#loginBtn').disabled = true;
  try {
    await cloud.backend.signIn(email, pass);
    $('#loginPass').value = '';
    // onAuth avisa y se continúa en onCloudAuthKnown
  } catch (e) {
    showLockLogin(LOGIN_ERRORS[e.code] || 'No se pudo iniciar sesión: ' + (e.message || e));
  }
}

async function useWithoutCloud() {
  const ok = await appConfirm(
    'Los datos se guardarán solo en este iPhone y no se sincronizarán con el otro. Puedes activar la nube más tarde en Ajustes.',
    { title: '¿Usar sin sincronizar?', ok: 'Usar sin nube' });
  if (!ok) return;
  cloud.localOnly = true;
  localStorage.setItem(CLOUD_LOCAL_KEY, '1');
  cloudStop();
  showLockChoose();
}

function enableCloud() {
  localStorage.removeItem(CLOUD_LOCAL_KEY);
  location.reload();
}

async function cloudSignOut() {
  const ok = await appConfirm(
    'Tus datos siguen guardados en la nube. Se borrará la copia de este iPhone y, para volver a usar la app aquí, tendrás que iniciar sesión otra vez.',
    { title: '¿Cerrar sesión en este iPhone?', ok: 'Cerrar sesión', danger: true });
  if (!ok) return;
  const key = profile && profile.key;
  cloudStop();
  setCloudLink(null);
  if (key) localStorage.removeItem(key);
  localStorage.removeItem(SHARED_KEY);
  try { await cloud.backend.signOut(); } catch (e) { /* sin conexión: se cierra igualmente en el iPhone */ }
  cloud.user = null;
  lock();
}

/* ---------- Sincronización de datos ---------- */
function emptySynced() {
  return { tx: new Map(), inv: new Map(), rec: new Map(), shared: new Map(), settings: '' };
}

function cloudStop() {
  for (const u of cloud.unsubs) { try { u(); } catch (e) { /* ya cerrada */ } }
  cloud.unsubs = [];
  cloud.live = false;
  cloud.starting = false;
  cloud.synced = null;
  cloud.got = null;
  if (cloud.status === 'live') cloud.status = 'connecting';
}

function onCloudError(e) {
  console.warn('Error de sincronización', e);
  cloud.status = e && e.code === 'permission-denied' ? 'error' : 'offline';
  renderSyncStatus();
}

/** Guarda una copia de lo que había en el iPhone antes de sustituirlo por lo de la nube. */
function backupLocalBeforeCloud(uid) {
  const flag = `gastos-nube-copia-${uid}`;
  if (localStorage.getItem(flag)) return;
  if (state.transactions.length || state.investments.length || state.recurring.length) {
    localStorage.setItem(`${profile.key}-antes-de-la-nube`, JSON.stringify(state));
  }
  localStorage.setItem(flag, '1');
}

async function cloudStart() {
  if (!profile || !cloud.user || !cloud.backend || cloud.starting || cloud.live) return;
  const me = profile;
  const uid = cloud.user.uid;
  const base = `users/${uid}`;
  cloud.starting = true;
  cloud.status = 'connecting';
  renderSyncStatus();
  let meta;
  try {
    meta = await cloud.backend.getDoc(`${base}/meta/main`);
  } catch (e) {
    cloud.starting = false;
    cloud.status = 'offline'; // se reintenta al volver la conexión
    renderSyncStatus();
    return;
  }
  if (profile !== me || !cloud.user) { cloud.starting = false; return; }

  cloud.synced = emptySynced();
  if (!meta || !meta.initialized) {
    // Primera vez con esta cuenta: se sube lo que hay en este iPhone
    cloudPushNow(true);
    cloud.backend.commit([{
      type: 'set', path: `${base}/meta/main`,
      data: { initialized: true, profile: me.id, settings: plainCopy(state.settings) },
    }]);
    cloud.synced.settings = stableJson(state.settings);
  } else {
    backupLocalBeforeCloud(uid); // a partir de ahora manda lo que hay en la nube
  }

  cloud.got = {};
  const need = ['tx', 'inv', 'rec', 'meta', 'shared'];
  const ready = (k) => {
    if (!cloud.got) return;
    cloud.got[k] = true;
    if (!cloud.live && need.every((n) => cloud.got[n])) cloudGoLive();
  };
  for (const [k, name] of Object.entries(CLOUD_COLS)) {
    cloud.unsubs.push(cloud.backend.subscribe(`${base}/${k}`, (docs) => {
      onRemoteList(k, name, docs);
      ready(k);
    }, onCloudError));
  }
  cloud.unsubs.push(cloud.backend.subscribeDoc(`${base}/meta/main`, (d) => {
    if (profile && d && d.settings) {
      const norm = normalize({ transactions: [], settings: d.settings }).settings;
      state.settings = norm;
      if (cloud.synced) cloud.synced.settings = stableJson(norm);
      saveLocalOnly();
      if (cloud.live) render();
    }
    ready('meta');
  }, onCloudError));
  cloud.unsubs.push(cloud.backend.subscribe('shared', (docs) => {
    onRemoteShared(docs);
    ready('shared');
  }, onCloudError));
  cloud.starting = false;
}

function onRemoteList(k, name, docs) {
  if (!profile || !cloud.synced) return;
  // Se validan igual que una copia importada
  const data = { transactions: state.transactions, investments: state.investments, recurring: state.recurring, settings: state.settings };
  data[name] = docs;
  const list = normalize(data)[name];
  state[name] = list;
  cloud.synced[k] = new Map(list.map((o) => [o.id, stableJson(o)]));
  saveLocalOnly();
  if (cloud.live) afterRemoteChange();
}

function onRemoteShared(docs) {
  if (!profile || !cloud.synced) return;
  const items = normalizeShared({ items: docs }).items;
  cloud.synced.shared = new Map(items.map((i) => [i.id, stableJson(i)]));
  // La primera vez en este iPhone se suben los compartidos que solo estaban aquí
  const flag = `gastos-nube-compartidos-${cloud.user.uid}`;
  if (!localStorage.getItem(flag)) {
    const have = new Set(items.map((i) => i.id));
    const me = profile.id;
    for (const i of shared.items) if (!have.has(i.id) && (i.from === me || i.to === me)) items.push(i);
    localStorage.setItem(flag, '1');
  }
  shared = { items };
  saveSharedLocalOnly();
  if (cloud.live) afterRemoteChange();
}

function afterRemoteChange() {
  syncShared(); // lo que haya hecho el otro (aceptar, rechazar, borrar…)
  cloudPushNow();
  render();
  if (!$('#notifBackdrop').hidden) renderNotifs();
}

function cloudGoLive() {
  cloud.live = true;
  cloud.status = 'live';
  syncShared();
  applyRecurring();
  cloudPushNow(); // sube lo que estuviera pendiente (shared locales, fijos…)
  render();
  if (!$('#notifBackdrop').hidden) renderNotifs(); // con los datos recién llegados
  else if (myNotifications().actions.length && $('#backdrop').hidden) openNotifs();
}

function diffOps(ops, path, map, list) {
  const seen = new Set();
  for (const o of list) {
    seen.add(o.id);
    const json = stableJson(o);
    if (map.get(o.id) !== json) {
      ops.push({ type: 'set', path: `${path}/${o.id}`, data: plainCopy(o) });
      map.set(o.id, json);
    }
  }
  for (const id of [...map.keys()]) {
    if (!seen.has(id)) {
      ops.push({ type: 'delete', path: `${path}/${id}` });
      map.delete(id);
    }
  }
}

/** Sube a la nube solo lo que ha cambiado desde la última vez. */
function cloudPushNow(force = false) {
  if (!cloudMode() || !profile || !cloud.user || !cloud.backend || !cloud.synced) return;
  if (!cloud.live && !force) return;
  const base = `users/${cloud.user.uid}`;
  const ops = [];
  for (const [k, name] of Object.entries(CLOUD_COLS)) diffOps(ops, `${base}/${k}`, cloud.synced[k], state[name]);
  const me = profile.id;
  diffOps(ops, 'shared', cloud.synced.shared, shared.items.filter((i) => i.from === me || i.to === me));
  const s = stableJson(state.settings);
  if (cloud.live && cloud.synced.settings !== s) {
    ops.push({ type: 'set', path: `${base}/meta/main`, data: { initialized: true, profile: me, settings: plainCopy(state.settings) } });
    cloud.synced.settings = s;
  }
  if (ops.length) cloud.backend.commit(ops);
}

/* ---------- Estado en Ajustes ---------- */
function renderSyncStatus() {
  const card = document.getElementById('syncCard');
  if (!card) return;
  const statusEl = $('#syncStatus');
  $('#cloudSignOut').hidden = !(cloudMode() && cloud.user);
  $('#cloudEnable').hidden = !(cloud.configured && cloud.localOnly);
  $('#syncAccountRow').hidden = !(cloudMode() && cloud.user);
  if (cloud.user) $('#syncAccount').textContent = cloud.user.email || '';
  let text;
  if (!cloud.configured) text = 'Solo en este iPhone (nube sin configurar)';
  else if (cloud.localOnly) text = 'Solo en este iPhone';
  else if (cloud.status === 'error') text = '⚠️ Sin acceso a la nube';
  else if (!navigator.onLine || cloud.status === 'offline') text = '⏳ Sin conexión: se sincronizará al volver';
  else if (cloud.live) text = '✓ Sincronizado';
  else text = 'Conectando…';
  statusEl.textContent = text;
}
