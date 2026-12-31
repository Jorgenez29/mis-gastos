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
  broken: false, // se ha cortado la escucha de la nube: hay que volver a empezar
  status: 'off', // off | connecting | live | offline | error
};

const cloudMode = () => cloud.configured && !cloud.localOnly;
window.CLOUD_DELETE = Object.freeze({ deleteField: true }); // marca para borrar un campo en la nube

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
    if (cloud.backend) return;
    if (!window.CloudBackend) {
      cloud.failed = true;
      cloud.status = 'error';
      onCloudAuthKnown();
      return;
    }
    cloud.backend = window.CloudBackend;
    cloud.failed = false; // aunque haya tardado, ya está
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
  window.addEventListener('online', () => { cloudResume(); renderSyncStatus(); });
  window.addEventListener('offline', renderSyncStatus);
}

function onCloudAuthKnown() {
  if (!cloudMode()) return; // mientras tanto se ha elegido usar la app sin nube
  if (profile) {
    // Ya dentro (entró con el PIN y los datos del iPhone): se conecta ahora
    if (cloud.user && linkedProfile() === profile) { cloudStart(); payWatch(); }
    else if (cloud.authKnown && !cloud.user) lock(); // la sesión de la nube se cerró
    renderSyncStatus();
    return;
  }
  showLockStart();
  payEarly();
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
  paintProfile('');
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
    `Los datos se guardarán solo en este ${DEVICE} y no se sincronizarán con el otro. Puedes activar la nube más tarde en Ajustes.`,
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
  if (profile && pendingRead(profile.key)) {
    return appAlert('Hay cambios hechos en este dispositivo que aún no se han subido a la nube. Conéctate a internet, espera a que ponga «Sincronizado» e inténtalo de nuevo.', 'Quedan cambios por subir');
  }
  const ok = await appConfirm(
    `Tus datos siguen guardados en la nube. Se borrará todo lo guardado en este ${DEVICE} y, para volver a usar la app aquí, tendrás que iniciar sesión otra vez.`,
    { title: `¿Cerrar sesión en este ${DEVICE}?`, ok: 'Cerrar sesión', danger: true });
  if (!ok) return;
  const key = profile && profile.key;
  cloudStop();
  setCloudLink(null);
  if (key) {
    for (const end of ['', '-compras', '-sin-subir', '-antes-de-la-nube']) localStorage.removeItem(key + end);
    for (const k of Object.keys(localStorage)) if (k.startsWith(`${key}-corrupt-`)) localStorage.removeItem(k);
  }
  localStorage.removeItem(SHARED_KEY);
  try { await cloud.backend.signOut(); } catch (e) { /* sin conexión: se cierra igualmente en el iPhone */ }
  cloud.user = null;
  lock();
  location.reload(); // la conexión con Firebase se ha cerrado para poder borrar su copia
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
  cloud.broken = false;
  cloud.synced = null;
  cloud.got = null;
  if (cloud.status === 'live') cloud.status = 'connecting';
}

function onCloudError(e) {
  console.warn('Error de sincronización', e);
  cloud.broken = true; // Firebase no vuelve a escuchar solo: se reinicia al volver a la app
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
  if (!profile || !cloud.user || !cloud.backend || cloud.starting) return;
  if (cloud.broken) cloudStop();
  if (cloud.live || cloud.unsubs.length) return; // conectada o esperando los primeros datos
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
  // Hasta tenerlo todo no se toca lo que hay en pantalla; entonces se junta de una vez
  const first = (k, data) => {
    if (!cloud.got) return;
    cloud.got[k] = data;
    if (!cloud.live && need.every((n) => n in cloud.got)) cloudGoLive();
  };
  for (const [k, name] of Object.entries(CLOUD_COLS)) {
    cloud.unsubs.push(cloud.backend.subscribe(`${base}/${k}`, (docs) => {
      if (cloud.live) onRemoteList(k, name, docs); else first(k, docs);
    }, onCloudError));
  }
  cloud.unsubs.push(cloud.backend.subscribeDoc(`${base}/meta/main`, (d) => {
    if (cloud.live) { onRemoteSettings(d); render(); } else first('meta', d);
  }, onCloudError));
  cloud.unsubs.push(cloud.backend.subscribe('shared', (docs) => {
    if (cloud.live) onRemoteShared(docs); else first('shared', docs);
  }, onCloudError));
  cloud.starting = false;
}

/* ---------- Cambios hechos antes de conectar ----------
 * Desde que se abre la app hasta que responde la nube (o toda la sesión, sin cobertura) se puede
 * seguir apuntando. Lo que se añade, cambia o borra en ese rato se anota aquí y, al conectar, se
 * junta con lo de la nube en lugar de perderse.
 *   { tx: { id: 1 | 2 }, inv, rec, shared, settings }   1 = lo hizo el usuario, 2 = un fijo automático
 */
const pendingKey = (key) => `${key}-sin-subir`;
function pendingRead(key) {
  try { return JSON.parse(localStorage.getItem(pendingKey(key))) || null; } catch { return null; }
}
function pendingWrite(key, p) {
  try { localStorage.setItem(pendingKey(key), JSON.stringify(p)); } catch (e) { console.warn('Sin espacio', e); }
}
/** ¿Hay que anotar? Solo en un dispositivo ya unido a la cuenta y mientras no esté conectado. */
function pendingActive() {
  const l = cloudLink();
  return !!(profile && cloud.configured && !cloud.live && l && l.profile === profile.id);
}
function changedIds(before, now) {
  const old = new Map((before || []).map((o) => [o.id, stableJson(o)]));
  const ids = [];
  for (const o of now) {
    if (old.get(o.id) !== stableJson(o)) ids.push(o.id);
    old.delete(o.id);
  }
  return [...ids, ...old.keys()]; // nuevos o cambiados, y borrados
}
/** Se llama justo antes de guardar: compara con lo que había guardado. */
function notePending(auto) {
  if (!pendingActive()) return;
  let before = {};
  try { before = JSON.parse(localStorage.getItem(profile.key)) || {}; } catch { /* no había nada legible */ }
  const p = pendingRead(profile.key) || {};
  let any = false;
  for (const [k, name] of Object.entries(CLOUD_COLS)) {
    for (const id of changedIds(before[name], state[name])) {
      p[k] = p[k] || {};
      if (p[k][id] !== 1) p[k][id] = auto ? 2 : 1;
      any = true;
    }
  }
  if (!auto && stableJson(before.settings || defaultState().settings) !== stableJson(state.settings)) { p.settings = 1; any = true; }
  if (any) pendingWrite(profile.key, p);
}
function notePendingShared() {
  if (!pendingActive()) return;
  const have = new Set(loadShared().items.map((i) => i.id));
  const fresh = shared.items.filter((i) => !have.has(i.id));
  if (!fresh.length) return;
  const p = pendingRead(profile.key) || {};
  p.shared = p.shared || {};
  for (const i of fresh) p.shared[i.id] = 1;
  pendingWrite(profile.key, p);
}

/** Lo de la nube con los cambios de este dispositivo que aún no se habían subido. */
function mergePending(k, remote, local, marks, remoteRules, newRules) {
  if (!marks) return remote;
  const out = new Map(remote.map((o) => [o.id, o]));
  const mine = new Map(local.map((o) => [o.id, o]));
  for (const [id, who] of Object.entries(marks)) {
    const l = mine.get(id), r = out.get(id);
    if (!l) { if (who === 1) out.delete(id); continue; }
    if (k === 'rec') {
      if (!r && who !== 1) continue; // el fijo se borró en otro dispositivo
      const last = r && r.lastMonth > l.lastMonth ? r.lastMonth : l.lastMonth;
      out.set(id, { ...(who === 1 ? l : r), lastMonth: last });
    } else if (who === 1) {
      out.set(id, l);
    } else if (!r) {
      // Apuntado solo por un fijo: vale si en la nube ese mes no se había apuntado ya (y borrado)
      const rule = remoteRules.get(l.recurringId);
      if (rule ? rule.lastMonth < l.date.slice(0, 7) : newRules.has(l.recurringId)) out.set(id, l);
    }
  }
  return [...out.values()];
}

/** Primeros datos de la nube: se juntan con lo que se haya hecho mientras conectaba. */
function applyFirstData() {
  const got = cloud.got;
  const p = pendingRead(profile.key) || {};
  const remote = {};
  for (const [k, name] of Object.entries(CLOUD_COLS)) {
    remote[k] = normalize({ transactions: [], [name]: got[k] })[name];
    cloud.synced[k] = new Map(remote[k].map((o) => [o.id, stableJson(o)]));
  }
  const rules = new Map(remote.rec.map((r) => [r.id, r]));
  const newRules = new Set(Object.keys(p.rec || {}).filter((id) => p.rec[id] === 1 && !rules.has(id)));
  for (const [k, name] of Object.entries(CLOUD_COLS)) {
    state[name] = mergePending(k, remote[k], state[name], p[k], rules, newRules);
  }
  const mySettings = state.settings;
  onRemoteSettings(got.meta);
  if (p.settings) state.settings = mySettings;
  const myShared = shared.items.filter((i) => p.shared && p.shared[i.id]);
  onRemoteShared(got.shared);
  const have = new Set(shared.items.map((i) => i.id));
  shared.items.push(...myShared.filter((i) => !have.has(i.id)));
  saveLocalOnly();
  saveSharedLocalOnly();
}

function onRemoteSettings(d) {
  if (!profile || !d || !d.settings) return;
  state.settings = normalize({ transactions: [], settings: d.settings }).settings;
  if (cloud.synced) cloud.synced.settings = stableJson(state.settings);
  saveLocalOnly();
}

function onRemoteList(k, name, docs) {
  if (!profile || !cloud.synced) return;
  if (cloud.hold) { cloud.deferred[k] = docs; return; } // a mitad de un cambio protegido: se aplica luego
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
  if (cloud.hold) { cloud.deferred.shared = docs; return; }
  const items = normalizeShared({ items: docs }).items;
  cloud.synced.shared = new Map(items.map((i) => [i.id, plainCopy(i)]));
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
  else if (hasNewNotifs() && $('#backdrop').hidden && $('#payBackdrop').hidden && $('#secBackdrop').hidden && $('#colorsBackdrop').hidden && !document.querySelector('.dialog-backdrop:not(.ghost)')) openNotifs();
}

/** Claves de los avisos pendientes: cambian si llega uno nuevo (o un evento nuevo en uno que ya estaba). */
function notifKeys() {
  const { actions, infos } = myNotifications();
  return new Set([
    ...actions.map((i) => `a:${i.id}:${(i.proposal && i.proposal.at) || i.createdAt}`),
    ...infos.map((i) => `i:${i.id}:${i.eventAt}`),
  ]);
}
/** ¿Ha llegado algún aviso que no estuviera ya? (y anota los actuales como conocidos) */
function hasNewNotifs() {
  const now = notifKeys();
  const prev = cloud.knownNotifs || new Set();
  cloud.knownNotifs = now;
  return [...now].some((k) => !prev.has(k));
}

/**
 * Al volver a la app (o recuperar internet): iOS suele dejar colgada la conexión mientras la app
 * está en segundo plano, y los cambios del otro no llegarían hasta reiniciarla. Se reconecta.
 */
function cloudResume() {
  if (!profile || !cloud.user || !cloud.backend) return;
  payWatch(); // puede haber compras nuevas
  if (!cloud.live || cloud.broken) { cloudStart(); return; }
  if (cloud.hold || !navigator.onLine || !cloud.backend.reconnect) return;
  cloud.backend.reconnect().catch((e) => console.warn('No se pudo reconectar', e));
}

function cloudGoLive() {
  applyFirstData();
  cloud.live = true;
  cloud.status = 'live';
  syncShared();
  applyRecurring();
  cloudPushNow(); // sube lo que estuviera pendiente (shared locales, fijos…)
  localStorage.removeItem(pendingKey(profile.key)); // ya está en la cola de Firebase
  render();
  cloud.knownNotifs = notifKeys();
  if (!$('#notifBackdrop').hidden) renderNotifs(); // con los datos recién llegados
  else if (myNotifications().actions.length && $('#backdrop').hidden && $('#payBackdrop').hidden && $('#secBackdrop').hidden && $('#colorsBackdrop').hidden) openNotifs();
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
  if (cloud.hold) return; // un cambio protegido en curso: se sube al terminar
  const base = `users/${cloud.user.uid}`;
  const ops = [];
  for (const [k, name] of Object.entries(CLOUD_COLS)) diffOps(ops, `${base}/${k}`, cloud.synced[k], state[name]);
  const me = profile.id;
  if (!cloud.hold) {
    for (const op of sharedOps()) { ops.push(op); applySharedOp(op); }
  }
  const s = stableJson(state.settings);
  if (cloud.live && cloud.synced.settings !== s) {
    ops.push({ type: 'set', path: `${base}/meta/main`, data: { initialized: true, profile: me, settings: plainCopy(state.settings) } });
    cloud.synced.settings = s;
  }
  if (ops.length) cloud.backend.commit(ops);
}

/* ---------- Gastos compartidos: cambios campo a campo y protegidos ----------
 * Cada gasto compartido es un documento que pueden tocar los dos. Para no pisarse:
 *  - Solo se suben los campos que han cambiado (si uno marca un aviso como visto y el otro
 *    acepta a la vez, se guardan las dos cosas).
 *  - Responder, modificar o eliminar pasa por withSharedGuard: en el servidor se comprueba
 *    que nadie lo haya cambiado mientras tanto; si no, no se aplica y se avisa.
 */
const sharedCore = (o) => stableJson({ ...o, seen: null }); // lo que importa (sin "visto")

function sharedDelta(item, base) {
  const path = `shared/${item.id}`;
  const cur = plainCopy(item);
  if (!base) return { type: 'set', path, data: cur };
  const f = {};
  for (const k of new Set([...Object.keys(cur), ...Object.keys(base)])) {
    if (k === 'id') continue;
    if (k === 'seen') {
      const a = cur.seen || {}, b = base.seen || {};
      for (const who of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (a[who] !== b[who]) f[`seen.${who}`] = who in a ? a[who] : window.CLOUD_DELETE;
      }
    } else if (!(k in cur)) {
      f[k] = window.CLOUD_DELETE;
    } else if (stableJson(cur[k]) !== stableJson(base[k])) {
      f[k] = cur[k];
    }
  }
  return Object.keys(f).length ? { type: 'update', path, fields: f } : null;
}

/** Cambios en mis gastos compartidos respecto a lo último que hay en la nube. */
function sharedOps() {
  const me = profile.id;
  const ops = [];
  for (const i of shared.items) {
    if (i.from !== me && i.to !== me) continue;
    const op = sharedDelta(i, cloud.synced.shared.get(i.id));
    if (op) ops.push(op);
  }
  return ops;
}

/** Anota en la copia de "lo que hay en la nube" un cambio ya enviado. */
function applySharedOp(op) {
  const id = op.path.slice('shared/'.length);
  if (op.type === 'set') return cloud.synced.shared.set(id, plainCopy(op.data));
  const o = plainCopy(cloud.synced.shared.get(id) || { id });
  for (const [k, v] of Object.entries(op.fields)) {
    if (k.startsWith('seen.')) {
      o.seen = o.seen || {};
      if (v === window.CLOUD_DELETE) delete o.seen[k.slice(5)]; else o.seen[k.slice(5)] = v;
    } else if (v === window.CLOUD_DELETE) delete o[k];
    else o[k] = plainCopy(v);
  }
  cloud.synced.shared.set(id, o);
}

function sharedConflict() {
  const e = new Error('conflict');
  e.code = 'conflict';
  return e;
}

/**
 * Ejecuta un cambio en gastos compartidos (responder, modificar, eliminar) comprobando en la
 * nube que nadie lo ha cambiado a la vez. Si choca o no hay conexión, se deshace y se avisa.
 * Sin nube se aplica directamente. Devuelve true si el cambio se ha hecho.
 */
async function withSharedGuard(action) {
  if (!cloudMode()) { action(); return true; }
  if (cloud.hold) return false; // ya hay uno en curso (p. ej. doble toque)
  const other = partnerOf().name;
  const noNet = async () => {
    await appAlert(`Para responder, modificar o eliminar un gasto compartido hace falta conexión a internet. Así ${other} y tú no os pisáis los cambios.`, 'Sin conexión');
    return false;
  };
  if (!cloud.live || !cloud.user || !navigator.onLine) return noNet();

  const before = { state: plainCopy(state), shared: plainCopy(shared) };
  cloud.hold = true;
  cloud.deferred = {};
  let ops = [];
  try {
    action();
    ops = sharedOps();
    const checks = ops.filter((o) => o.type === 'update');
    const bases = checks.map((o) => sharedCore(cloud.synced.shared.get(o.path.slice('shared/'.length))));
    if (ops.length) {
      await cloud.backend.transact(checks.map((o) => o.path), (docs) => {
        docs.forEach((d, n) => {
          const server = d && normalizeShared({ items: [d] }).items[0];
          if (!server || sharedCore(server) !== bases[n]) throw sharedConflict();
        });
        return ops;
      });
      ops.forEach(applySharedOp);
    }
  } catch (e) {
    // No se ha hecho nada: se vuelve a como estaba y se aplica lo que haya llegado de la nube
    state = before.state;
    shared = before.shared;
    saveLocalOnly();
    saveSharedLocalOnly();
    const deferred = cloud.deferred;
    cloud.hold = false;
    cloud.deferred = null;
    for (const [k, name] of Object.entries(CLOUD_COLS)) if (deferred[k]) onRemoteList(k, name, deferred[k]);
    if (deferred.shared) onRemoteShared(deferred.shared);
    render();
    if (!$('#notifBackdrop').hidden) renderNotifs();
    if (e && e.code === 'conflict') {
      await appAlert(`${other} acaba de cambiar este gasto compartido. Revisa cómo ha quedado y, si hace falta, vuelve a intentarlo.`, 'Se ha cruzado un cambio');
      return false;
    }
    console.warn('Cambio compartido no aplicado', e);
    return noNet();
  }
  const deferred = cloud.deferred;
  cloud.hold = false;
  cloud.deferred = null;
  // Si se escribió algo, la nube manda enseguida la versión nueva; si no, se aplica lo recibido
  if (!ops.length && deferred.shared) onRemoteShared(deferred.shared);
  cloudPushNow(); // mis movimientos (mi parte, etc.)
  return true;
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
  if (!cloud.configured) text = `Solo en este ${DEVICE} (nube sin configurar)`;
  else if (cloud.localOnly) text = `Solo en este ${DEVICE}`;
  else if (cloud.status === 'error') text = '⚠️ Sin acceso a la nube';
  else if (!navigator.onLine || cloud.status === 'offline') text = '⏳ Sin conexión: se sincronizará al volver';
  else if (cloud.live) text = '✓ Sincronizado';
  else text = 'Conectando…';
  statusEl.textContent = text;
}
