'use strict';

/* =========================================================
 * Mis Gastos: PWA de gestión de gastos personales
 * Datos guardados en localStorage (solo en el dispositivo).
 * Importes en céntimos (enteros) para evitar errores de redondeo.
 * ========================================================= */

const APP_VERSION = '57'; // el mismo número que CACHE en sw.js
const STORAGE_KEY = 'gastos-app-v1';

/* Dónde se está usando, para los textos que lo nombran («en este iPhone»). El iPad se presenta como un Mac con pantalla táctil. */
const DEVICE = /iPhone|iPod/.test(navigator.userAgent) ? 'iPhone'
  : /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad'
    : 'dispositivo';

/* Perfiles: cada uno con sus propios datos. Jorge conserva la clave original (los datos ya existentes). */
const PROFILES = [
  { id: 'jorge', name: 'Jorge', key: STORAGE_KEY, emoji: '🐱' },
  { id: 'ana', name: 'Ana', key: STORAGE_KEY + '-ana', emoji: '🐼' },
];
let profile = null; // nadie ha entrado todavía: la app arranca bloqueada

const CATEGORIES = {
  // Los id de las que ya existían se mantienen para no perder los movimientos apuntados
  expense: [
    { id: 'super', name: 'Súper', icon: '🛒', color: '#34c759' },
    { id: 'transporte', name: 'Transporte', icon: '🚗', color: '#007aff' },
    { id: 'comida', name: 'Restaurante', icon: '🍽️', color: '#ff9500' },
    { id: 'bar', name: 'Bar', icon: '🍺', color: '#c98a1b' },
    { id: 'casa', name: 'Hogar', icon: '🏠', color: '#af52de' },
    { id: 'electricidad', name: 'Electricidad', icon: '💡', color: '#ffcc00' },
    { id: 'agua', name: 'Agua', icon: '💧', color: '#32ade6' },
    { id: 'internet', name: 'Internet', icon: '📶', color: '#5e5ce6' },
    { id: 'deporte', name: 'Deporte', icon: '🏋️', color: '#00c7be' },
    { id: 'comunidad', name: 'Comunidad', icon: '🏢', color: '#7d8b99' },
    { id: 'subscripciones', name: 'Subscripciones', icon: '📺', color: '#e0389a' },
    { id: 'ropa', name: 'Ropa', icon: '👕', color: '#a2845e' },
    { id: 'electronica', name: 'Electrónica', icon: '💻', color: '#0a7ea4' },
    { id: 'ocio', name: 'Ocio', icon: '🎉', color: '#ff2d55' },
    { id: 'loteria', name: 'Lotería', icon: '🍀', color: '#2fa84f' },
    { id: 'libreria', name: 'Librería', icon: '📚', color: '#8b5cf6' },
    { id: 'salud', name: 'Salud', icon: '💊', color: '#e5484d' },
    { id: 'estetica', name: 'Estética', icon: '💅', color: '#f472b6' },
    { id: 'viajes', name: 'Viajes', icon: '✈️', color: '#4f6bed' },
    { id: 'regalos', name: 'Regalos', icon: '🎁', color: '#f43f5e' },
    { id: 'formacion', name: 'Formación', icon: '🎓', color: '#1d8a99' },
    { id: 'impuestos', name: 'Impuestos', icon: '🏛️', color: '#92603a' },
    { id: 'otros', name: 'Otros', icon: '📦', color: '#8e8e93' },
  ],
  income: [
    { id: 'nomina', name: 'Nómina', icon: '💼', color: '#34c759' },
    { id: 'flexible', name: 'Retribución flexible', icon: '🎫', color: '#ff9f0a' },
    { id: 'inversiones', name: 'Inversiones', icon: '📊', color: '#5856d6' },
    { id: 'dividendos', name: 'Dividendos', icon: '🪙', color: '#a2845e' },
    { id: 'regalos-ing', name: 'Regalos', icon: '🎁', color: '#f43f5e' }, // los recibidos; los que se hacen son 'regalos'
    { id: 'otros-ing', name: 'Otros', icon: '📥', color: '#8e8e93' },
  ],
};
/** Categorías retiradas: sus movimientos se siguen viendo, pero no se eligen para nuevos. */
const LEGACY_CATS = {
  expense: [{ id: 'facturas', name: 'Facturas', icon: '📄', color: '#ffcc00' }],
  income: [{ id: 'extra', name: 'Extra', icon: '💰', color: '#30b0c7' }],
};
/** Categorías que se pueden elegir (y la retirada que tenga el movimiento que se edita). */
const pickableCats = (type, current) =>
  [...CATEGORIES[type], ...LEGACY_CATS[type].filter((c) => c.id === current)];
const ALL_CATS = [...CATEGORIES.expense, ...CATEGORIES.income, ...LEGACY_CATS.expense, ...LEGACY_CATS.income];
const catById = (id) =>
  ALL_CATS.find((c) => c.id === id) || { id, name: id, icon: '❔', color: '#8e8e93' };

const ASSETS = {
  stock: { name: 'Acciones', icon: '📈', color: '#007aff' },
  etf: { name: 'ETF', icon: '🧺', color: '#30b0c7' },
  crypto: { name: 'Cripto', icon: '🪙', color: '#ff9500' },
  other: { name: 'Otros', icon: '💼', color: '#8e8e93' },
};

/** Logo de una acción o ETF a partir de su ticker (servicio gratuito, sin clave). */
const tickerLogo = (symbol) =>
  `https://financialmodelingprep.com/image-stock/${encodeURIComponent(symbol)}.png`;

/** Icono de una inversión: el logo si existe; si no carga (o no hay), el emoji del tipo. */
function assetIcon(o, cls = 'cat-icon') {
  const a = ASSETS[o.asset] || ASSETS.other;
  const box = el('span', { class: `${cls} asset-icon`, style: `background:${a.color}26` }, a.icon);
  const logo = o.logo || listLogo(o);
  if (logo) {
    // El logo solo se muestra si llega a cargar; mientras tanto (o si falla) se ve el emoji
    const img = el('img', { src: logo, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', decoding: 'async' });
    img.addEventListener('load', () => img.classList.add('loaded'));
    img.addEventListener('error', () => img.remove());
    box.append(img);
  }
  return box;
}

/** Para inversiones guardadas sin logo: lo busca en la lista incluida por nombre o ticker. */
function listLogo(o) {
  if ((o.asset !== 'stock' && o.asset !== 'etf') || !o.name) return '';
  const f = fold(o.name.trim());
  const hit = MARKET_LIST[o.asset].find(([sym, name]) => fold(name) === f || fold(sym) === f || sym === o.symbol);
  return hit ? tickerLogo(hit[0]) : '';
}

/** fetch con tiempo máximo: si el servicio no responde, la app sigue funcionando. */
function fetchWithTimeout(url, { signal, timeout = 8000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  if (signal) signal.addEventListener('abort', () => ctl.abort());
  return fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(timer));
}

const EXCHANGES = {
  MC: 'Madrid', DE: 'Alemania', PA: 'París', AS: 'Ámsterdam', MI: 'Milán', SW: 'Suiza', L: 'Londres',
};
const exchangeOf = (symbol) => {
  const m = /\.([A-Z]+)$/.exec(symbol || '');
  return m ? EXCHANGES[m[1]] || m[1] : 'EE. UU.';
};

/* ---------- Utilidades ---------- */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

/** Crea un elemento DOM. El texto se añade siempre como texto (sin riesgo de inyección HTML). */
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    e.append(c instanceof Node ? c : String(c));
  }
  return e;
}

/* ---------- Diálogos con el estilo de la app (sustituyen a alert/confirm del navegador) ---------- */
const openDialogs = new Set(); // cómo cancelar cada diálogo abierto (al bloquear la app se cierran)
function showDialog({ title = '', message = '', buttons }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const primary = buttons.find((b) => b.primary) || buttons[buttons.length - 1];
    const cancelBtn = buttons.find((b) => b.cancel) || primary;
    const box = el('div', { class: 'dialog-backdrop' },
      el('div', {
        class: 'dialog', role: 'alertdialog', 'aria-modal': 'true',
        'aria-labelledby': title ? 'dlgTitle' : null, 'aria-describedby': message ? 'dlgMsg' : null,
      },
        el('div', { class: 'dialog-text' },
          title ? el('h3', { id: 'dlgTitle' }, title) : null,
          message ? el('p', { id: 'dlgMsg' }, message) : null),
        el('div', { class: 'dialog-actions' + (buttons.length > 2 ? ' stacked' : '') },
          buttons.map((b) => el('button', {
            type: 'button',
            class: ['dialog-btn', b.primary && 'primary', b.danger && 'danger'].filter(Boolean).join(' '),
            onclick: () => close(b.value),
          }, b.label)))));
    function onKey(e) {
      // Con el foco en un botón, Intro pulsa ese botón (no siempre el principal)
      if (e.key === 'Enter' && box.contains(document.activeElement)) { e.stopPropagation(); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(cancelBtn.value); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(primary.value); }
    }
    function close(value) {
      document.removeEventListener('keydown', onKey, true);
      openDialogs.delete(cancel);
      ghostOut(box, 180);
      box.remove();
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      resolve(value);
    }
    const cancel = () => close(cancelBtn.value);
    openDialogs.add(cancel);
    document.addEventListener('keydown', onKey, true);
    document.body.append(box);
    box.querySelector('.dialog-btn.primary').focus();
  });
}
/** Aviso con un solo botón. */
const appAlert = (message, title = '') =>
  showDialog({ title, message, buttons: [{ label: 'Aceptar', value: undefined, primary: true }] });
/** Pregunta Sí/No: devuelve una promesa con true o false. */
const appConfirm = (message, { title = '', ok = 'Aceptar', cancel = 'Cancelar', danger = false } = {}) =>
  showDialog({
    title, message,
    buttons: [{ label: cancel, value: false, cancel: true }, { label: ok, value: true, primary: true, danger }],
  });

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, text) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}

function uid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

const pad = (n) => String(n).padStart(2, '0');
const dateToStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => dateToStr(new Date());
const strToDate = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d || 1);
};
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function shiftMonth(ym, delta) {
  const d = strToDate(ym + '-01');
  d.setMonth(d.getMonth() + delta);
  return dateToStr(d).slice(0, 7);
}
const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const monthName = (ym) =>
  capitalize(strToDate(ym + '-01').toLocaleDateString('es-ES', { month: 'long' }));
const monthLabel = (ym) => `${monthName(ym)} ${ym.slice(0, 4)}`;
function daysInMonth(ym) {
  const d = strToDate(ym + '-01');
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}
function dayLabel(ds) {
  const today = todayStr();
  const y = new Date();
  y.setDate(y.getDate() - 1); // no restar 24 h: los días de cambio de hora tienen 23 o 25
  const yesterday = dateToStr(y);
  if (ds === today) return 'Hoy';
  if (ds === yesterday) return 'Ayer';
  return capitalize(
    strToDate(ds).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
  );
}
const shortDate = (ds) =>
  strToDate(ds).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

function fmt(cents) {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: state.settings.currency || 'EUR',
    useGrouping: 'always', // 1.245,61 € (por defecto es-ES no separa los miles con 4 cifras)
  }).format(cents / 100);
}
/** Importe sin céntimos, para huecos estrechos: 37.058 € */
function fmtRound(cents) {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: state.settings.currency || 'EUR',
    useGrouping: 'always',
    maximumFractionDigits: 0,
  }).format(Math.round(cents / 100));
}
/** Importe con signo explícito: +12,00 € / −12,00 € */
const fmtSigned = (cents) => (cents > 0 ? '+' : cents < 0 ? '−' : '') + fmt(Math.abs(cents));
/** Para ejes de gráficos: 1,5k / 800 */
function fmtCompact(cents) {
  const v = cents / 100;
  if (Math.abs(v) >= 1000) {
    return (v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + 'k';
  }
  return v.toLocaleString('es-ES', { maximumFractionDigits: 0 });
}

/** Convierte "12,50", "12.5", "12,", "1.234,56", "1.234" o "1234" a céntimos. Devuelve NaN si no es válido. */
function parseAmount(input) {
  let s = String(input).trim().replace(/[\s€$£]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 1.500 = mil quinientos
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100);
}
/** Quita del campo lo que no sea cifra, punto o coma (y las comas de más), sin mover el cursor. */
function keepNumeric(input) {
  const clean = (s) => s.replace(/[^\d.,]/g, '').replace(/,/g, (c, i, all) => (all.indexOf(',') === i ? c : ''));
  const v = clean(input.value);
  if (v === input.value) return;
  const caret = clean(input.value.slice(0, input.selectionStart)).length;
  input.value = v;
  input.setSelectionRange(caret, caret);
}
const centsToInput = (c) => (c / 100).toFixed(2).replace('.', ',');

/* Cantidades de inversión: admiten hasta 8 decimales (p. ej. 0,00125 BTC) */
const round8 = (x) => Math.round(x * 1e8) / 1e8;
function parseQty(input) {
  let s = String(input).trim().replace(/\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,8})?$/.test(s)) return NaN;
  return round8(parseFloat(s));
}
const fmtQty = (q) => q.toLocaleString('es-ES', { maximumFractionDigits: 8 });
/** Cantidad aproximada con 4 cifras significativas: 0,8333 / 0,000625 / 12,35 */
const fmtApproxQty = (q) => q.toLocaleString('es-ES', { maximumSignificantDigits: 4 });
const qtyToInput = (q) => String(round8(q)).replace('.', ',');

const pctStr = (x) => (x * 100).toFixed(1).replace('.', ',').replace(/,0$/, '') + ' %';

/* ---------- Persistencia ---------- */
function defaultState() {
  return { version: 3, transactions: [], investments: [], recurring: [], settings: { currency: 'EUR', budget: 0 } };
}

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const RULE_KINDS = ['expense', 'income', 'investment'];

/** Valida y limpia los datos (de localStorage o de una copia importada). Lanza error si no son válidos. */
function normalize(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.transactions)) {
    throw new Error('El archivo no tiene un formato válido.');
  }
  const s = defaultState();
  const st = data.settings || {};
  if (typeof st.currency === 'string' && /^[A-Z]{3}$/.test(st.currency)) s.settings.currency = st.currency;
  if (Number.isInteger(st.budget) && st.budget >= 0) s.settings.budget = st.budget;
  // Nombres puestos a los comercios de las compras con tarjeta (payments.js)
  const shops = (Array.isArray(st.shops) ? st.shops : [])
    .filter((x) => x && typeof x.raw === 'string' && x.raw.trim() && typeof x.name === 'string' && x.name.trim())
    .map((x) => ({ raw: x.raw.slice(0, 60), name: x.name.slice(0, 60) }));
  if (shops.length) s.settings.shops = shops;
  const colors = cleanColors(st.colors); // tema de color elegido (themes.js)
  if (colors) s.settings.colors = colors;

  s.transactions = data.transactions
    .filter(
      (t) =>
        t &&
        (t.type === 'expense' || t.type === 'income') &&
        Number.isInteger(t.amount) &&
        // Solo los resultados de ventas de inversiones pueden ser negativos (pérdidas)
        (t.amount > 0 || (t.type === 'income' && t.investmentId && t.amount !== 0)) &&
        isDate(t.date)
    )
    .map((t) => ({
      id: String(t.id || uid()),
      type: t.type,
      amount: t.amount,
      category: String(t.category || (t.type === 'income' ? 'otros-ing' : 'otros')),
      date: t.date,
      note: String(t.note || '').slice(0, 120),
      createdAt: Number(t.createdAt) || Date.now(),
      investmentId: t.investmentId ? String(t.investmentId) : undefined,
      recurringId: t.recurringId ? String(t.recurringId) : undefined,
      sharedId: t.sharedId ? String(t.sharedId) : undefined,
      shop: t.shop ? String(t.shop).slice(0, 60) : undefined, // comercio de una compra con tarjeta (payments.js)
    }));

  s.investments = (Array.isArray(data.investments) ? data.investments : [])
    .filter(
      (o) =>
        o &&
        isDate(o.date) &&
        Number.isInteger(o.price) &&
        o.price >= 0 &&
        o.asset in ASSETS &&
        typeof o.name === 'string' &&
        o.name.trim() &&
        ((o.op === 'buy' && Number.isFinite(o.qty) && o.qty > 0) ||
          (o.op === 'sell' &&
            Array.isArray(o.lots) &&
            o.lots.length &&
            o.lots.every((l) => l && l.buyId && Number.isFinite(l.qty) && l.qty > 0)))
    )
    .map((o) => {
      const base = {
        id: String(o.id || uid()),
        op: o.op,
        asset: o.asset,
        name: o.name.trim().slice(0, 40),
        date: o.date,
        price: o.price,
        note: String(o.note || '').slice(0, 120),
        createdAt: Number(o.createdAt) || Date.now(),
        symbol: typeof o.symbol === 'string' ? o.symbol.trim().toUpperCase().slice(0, 20) : '',
        logo: typeof o.logo === 'string' && /^https:\/\//.test(o.logo) ? o.logo.slice(0, 300) : '',
      };
      if (o.op === 'buy') {
        return {
          ...base,
          qty: round8(o.qty),
          recurringId: o.recurringId ? String(o.recurringId) : undefined,
          pending: o.pending === true || undefined, // compra automática con precio por confirmar
          // Aportación: solo se sabe el importe. Se guarda como 1 "aportación" cuyo precio es el importe
          amountOnly: o.amountOnly === true || undefined,
        };
      }
      return {
        ...base,
        lots: o.lots.map((l) => ({ buyId: String(l.buyId), qty: round8(l.qty) })),
        incomeId: o.incomeId ? String(o.incomeId) : null,
        amountOnly: o.amountOnly === true || undefined, // venta de aportaciones: price es el importe recibido
      };
    });

  // Fijos: gastos, ingresos e inversiones que se apuntan solos cada mes
  s.recurring = (Array.isArray(data.recurring) ? data.recurring : [])
    .filter(
      (r) =>
        r &&
        RULE_KINDS.includes(r.kind) &&
        Number.isInteger(r.amount) && r.amount > 0 &&
        Number.isInteger(r.day) && r.day >= 1 && r.day <= 31 &&
        isMonth(r.start) &&
        (r.kind !== 'investment' ||
          (r.asset in ASSETS && typeof r.name === 'string' && r.name.trim() &&
            (r.amountOnly === true || (Number.isInteger(r.price) && r.price > 0))))
    )
    .map((r) => {
      const base = {
        id: String(r.id || uid()),
        kind: r.kind,
        amount: r.amount,
        day: r.day,
        start: r.start,
        lastMonth: isMonth(r.lastMonth) ? r.lastMonth : '',
        active: r.active !== false,
        note: String(r.note || '').slice(0, 120),
        createdAt: Number(r.createdAt) || Date.now(),
      };
      if (r.kind !== 'investment') {
        return {
          ...base,
          category: String(r.category || (r.kind === 'income' ? 'otros-ing' : 'otros')),
          shared: r.kind === 'expense' && r.shared === true,
          shareId: r.shareId ? String(r.shareId) : '',
        };
      }
      return {
        ...base,
        asset: r.asset,
        name: r.name.trim().slice(0, 40),
        price: Number.isInteger(r.price) ? r.price : 0,
        amountOnly: r.amountOnly === true || undefined, // aportación mensual: solo el importe
        symbol: typeof r.symbol === 'string' ? r.symbol.trim().toUpperCase().slice(0, 20) : '',
        logo: typeof r.logo === 'string' && /^https:\/\//.test(r.logo) ? r.logo.slice(0, 300) : '',
      };
    });
  return s;
}

function load() {
  if (!profile) return defaultState();
  const raw = localStorage.getItem(profile.key);
  if (!raw) return defaultState();
  try {
    return normalize(JSON.parse(raw));
  } catch (e) {
    // No perder nunca datos: se guarda una copia de lo que no se pudo leer.
    localStorage.setItem(`${profile.key}-corrupt-${Date.now()}`, raw);
    console.error('Datos dañados, se empieza de cero', e);
    return defaultState();
  }
}

/**
 * Guarda en el iPhone y sube los cambios a la nube (si está activada).
 * auto: lo ha apuntado la app sola (fijos), no el usuario.
 */
function save({ auto = false } = {}) {
  if (typeof notePending === 'function') notePending(auto);
  if (!saveLocalOnly()) return;
  if (typeof cloudPushNow === 'function') cloudPushNow();
}
function saveLocalOnly() {
  if (!profile) return false; // bloqueada: nunca se escribe sobre los datos de nadie
  try {
    localStorage.setItem(profile.key, JSON.stringify(state));
    return true;
  } catch (e) {
    appAlert(`Puede que el ${DEVICE} no tenga espacio libre. Detalle: ` + e.message, 'No se pudieron guardar los datos');
    return false;
  }
}

/* ---------- Estado ---------- */
let state = defaultState(); // se cargan los datos del perfil al entrar con su contraseña
const view = {
  tab: 'list',
  month: todayStr().slice(0, 7),
  listType: 'all', // Movimientos: all | expense | income
  calOpen: false, // calendario desplegado
  calWeek: null, // semana marcada en el calendario (su primer día)
  yearMode: 'year', // pestaña Anual: year (un año) | global (todos)
  // hoja de edición
  editingId: null, // movimiento (gasto/ingreso) que se edita
  editingInvId: null, // operación de inversión que se consulta / edita
  readOnly: false,
  formType: 'expense', // expense | income | investment
  formCat: CATEGORIES.expense[0].id,
  invOp: 'buy', // buy | sell
  invAsset: 'stock',
  invPick: null, // activo elegido en el buscador: { symbol, name, logo }
  sellSel: new Map(), // id de compra -> cantidad (texto) a vender
  ruleMode: false, // "Repetir cada mes" activado en la hoja
  editingRuleId: null, // fijo que se edita
  editingSharedId: null, // gasto compartido que se modifica (propuesta al otro)
  pay: null, // compra con tarjeta de la que sale el gasto nuevo
  buyOrder: [], // compra: los dos últimos campos escritos (qty, price, total); el tercero se calcula
};

const txOfMonth = (ym) => state.transactions.filter((t) => t.date.startsWith(ym));
function totals(list) {
  let expense = 0, income = 0;
  for (const t of list) {
    if (t.type === 'expense') expense += t.amount;
    else income += t.amount;
  }
  return { expense, income, balance: income - expense };
}

/* ---------- Inversiones: cálculos ---------- */
const invById = (id) => state.investments.find((o) => o.id === id);
const buys = () => state.investments.filter((o) => o.op === 'buy');
const sells = () => state.investments.filter((o) => o.op === 'sell');
const invKey = (o) => o.asset + '|' + (o.symbol || o.name).trim().toLowerCase();
const buyCost = (b) => Math.round(b.qty * b.price);

/** Cantidad ya vendida de cada compra. */
function soldByBuy() {
  const m = new Map();
  for (const s of sells()) for (const l of s.lots) m.set(l.buyId, round8((m.get(l.buyId) || 0) + l.qty));
  return m;
}
const isBuySold = (buyId) => sells().some((s) => s.lots.some((l) => l.buyId === buyId));

/** Compras con cantidad pendiente de vender, compradas en `asOf` o antes. */
function openLots(asOf = '9999-12-31') {
  const sold = soldByBuy();
  return buys()
    .filter((b) => b.date <= asOf)
    .map((b) => ({ buy: b, remaining: round8(b.qty - (sold.get(b.id) || 0)) }))
    .filter((l) => l.remaining > 1e-9)
    .sort((a, b) => a.buy.name.localeCompare(b.buy.name, 'es') || a.buy.date.localeCompare(b.buy.date));
}

/** Detalle de una venta: coste de lo vendido, importe obtenido y resultado. */
function sellDetails(op) {
  const lines = op.lots
    .map((l) => {
      const buy = invById(l.buyId);
      if (!buy) return null;
      const cost = Math.round(l.qty * buy.price);
      const proceeds = Math.round(l.qty * op.price);
      return { buy, qty: l.qty, cost, proceeds, pnl: proceeds - cost };
    })
    .filter(Boolean);
  if (op.amountOnly) {
    // Venta de aportaciones: el importe recibido se reparte según lo aportado en cada una
    const cost = lines.reduce((a, l) => a + l.cost, 0);
    let left = op.price;
    lines.forEach((l, i) => {
      l.proceeds = i === lines.length - 1 ? left : cost ? Math.round((op.price * l.cost) / cost) : 0;
      left -= l.proceeds;
      l.pnl = l.proceeds - l.cost;
    });
  }
  const sum = (k) => lines.reduce((a, l) => a + l[k], 0);
  return {
    lines,
    qty: round8(lines.reduce((a, l) => a + l.qty, 0)),
    cost: sum('cost'),
    proceeds: sum('proceeds'),
    pnl: sum('pnl'),
  };
}

/** Cartera actual agrupada por activo. */
function portfolio() {
  const groups = new Map();
  for (const l of openLots()) {
    const k = invKey(l.buy);
    if (!groups.has(k)) {
      groups.set(k, { name: l.buy.name, asset: l.buy.asset, symbol: l.buy.symbol, logo: l.buy.logo, qty: 0, cost: 0, contribs: 0 });
    }
    const g = groups.get(k);
    if (l.buy.amountOnly) { g.contribs++; g.cost += Math.round(l.remaining * l.buy.price); continue; } // sin unidades
    g.qty = round8(g.qty + l.remaining);
    g.cost += Math.round(l.remaining * l.buy.price);
  }
  return [...groups.values()].sort((a, b) => b.cost - a.cost);
}

/* ---------- Fijos: se apuntan solos cada mes ---------- */
const ruleById = (id) => state.recurring.find((r) => r.id === id);
const ruleDate = (r, ym) => `${ym}-${pad(Math.min(r.day, daysInMonth(ym)))}`;
/** Primer mes que aún no se ha apuntado. */
function ruleNextMonth(r) {
  const next = r.lastMonth ? shiftMonth(r.lastMonth, 1) : r.start;
  return next > r.start ? next : r.start;
}
/** Fechas que tocaba apuntar hasta hoy y aún no se han apuntado. */
function dueDates(r, today = todayStr()) {
  const out = [];
  let m = ruleNextMonth(r);
  while (out.length < 600) {
    const d = ruleDate(r, m);
    if (d > today) break;
    out.push(d);
    m = shiftMonth(m, 1);
  }
  return out;
}
/** Próxima fecha en la que se apuntará. */
function ruleNextDate(r) {
  let m = ruleNextMonth(r);
  const today = todayStr();
  for (let i = 0; i < 600 && ruleDate(r, m) <= today; i++) m = shiftMonth(m, 1);
  return ruleDate(r, m);
}
/** Precio para una compra automática: el indicado en el fijo (se actualiza al confirmar cada compra). */
const rulePrice = (r) => r.price;

/**
 * El identificador sale del fijo y del mes: si dos dispositivos apuntan el mismo mes a la vez,
 * es el mismo movimiento y no se duplica.
 */
function createOccurrence(r, date) {
  const id = `fijo-${r.id}-${date.slice(0, 7)}`;
  if ((r.kind === 'investment' ? state.investments : state.transactions).some((x) => x.id === id)) return;
  if (r.kind === 'investment' && r.amountOnly) {
    state.investments.push({
      id, op: 'buy', asset: r.asset, name: r.name, symbol: r.symbol, logo: r.logo,
      qty: 1, price: r.amount, amountOnly: true, date, note: r.note, createdAt: Date.now(), recurringId: r.id,
    });
  } else if (r.kind === 'investment') {
    const price = rulePrice(r);
    state.investments.push({
      id, op: 'buy', asset: r.asset, name: r.name, symbol: r.symbol, logo: r.logo,
      qty: round8(r.amount / price), price, date, note: r.note, createdAt: Date.now(),
      recurringId: r.id, pending: true,
    });
  } else {
    const tx = {
      id, type: r.kind, amount: r.amount, category: r.category, date, note: r.note,
      createdAt: Date.now(), recurringId: r.id,
    };
    // Fijo compartido: se apunta mi parte y la otra le llega al otro perfil
    const rs = r.kind === 'expense' && r.shared && r.shareId && sharedById(r.shareId);
    if (isLive(rs) && !sharedById(id)) {
      // Se usa lo acordado con el otro (si hay un cambio sin aceptar, sigue lo anterior)
      const partner = rs.partnerAmount, mine = rs.total - partner;
      Object.assign(tx, { amount: mine, category: rs.category, note: rs.note || '' });
      const item = newSharedItem({
        id, kind: 'expense', total: rs.total, partnerAmount: partner, partnerPct: pctOf(rs), category: rs.category, date,
        note: rs.note || '', ruleShareId: rs.id, fromTxId: tx.id, status: rs.status,
      });
      if (rs.status === 'accepted') setEvent(item, 'auto'); // ya aceptado: se le avisa de que se ha apuntado
      tx.sharedId = item.id;
    }
    state.transactions.push(tx);
  }
}

/**
 * La categoría Extra se retiró: en el perfil de Jorge, sus ingresos (y fijos) pasan a Nómina con «Extra» delante
 * de la nota que tuvieran. No guarda; devuelve cuántos ha cambiado. Repetirla no cambia nada más.
 */
function retireExtra() {
  if (!profile || profile.id !== 'jorge') return 0;
  const old = [
    ...state.transactions.filter((t) => t.type === 'income' && t.category === 'extra'),
    ...state.recurring.filter((r) => r.kind === 'income' && r.category === 'extra'),
  ];
  for (const o of old) {
    o.category = 'nomina';
    if (!/^extra\b/i.test(o.note)) o.note = (o.note ? `Extra · ${o.note}` : 'Extra').slice(0, 120);
  }
  return old.length;
}

/** Apunta todo lo que toque hasta hoy (también los meses en que no se abrió la app). */
function applyRecurring() {
  let n = retireExtra();
  for (const r of state.recurring) {
    if (!r.active) continue;
    for (const d of dueDates(r)) {
      createOccurrence(r, d);
      r.lastMonth = d.slice(0, 7);
      n++;
    }
  }
  if (n) { save({ auto: true }); saveShared(); }
  return n;
}

/* ---------- Perfiles ---------- */
const avatar = (p, cls = 'avatar') => el('span', { class: cls, 'data-p': p.id, 'aria-hidden': 'true' }, p.emoji);

function renderProfileUI() {
  if (!profile) { paintProfile(''); return; }
  paintProfile(profile.id, { colors: state.settings.colors });
  $$('[data-profile-btn]').forEach((b) => {
    b.replaceChildren(avatar(profile), el('span', {}, profile.name), el('span', { class: 'chev', 'aria-hidden': 'true' }, '▾'));
    b.setAttribute('aria-label', `Perfil: ${profile.name}. Cambiar de perfil`);
  });
}

/* ---------- Contraseñas (PIN de 4 cifras) ----------
 * Se guarda solo un resumen (hash PBKDF2 con sal), nunca la contraseña. Si un perfil
 * todavía no tiene contraseña propia, vale la inicial: 1234. */
const PINS_KEY = 'gastos-pins';
const DEFAULT_PIN = '1234';
const PIN_LEN = 4;
const hasSubtle = () => !!(window.crypto && crypto.subtle && window.isSecureContext);
function pinRecords() {
  try { return JSON.parse(localStorage.getItem(PINS_KEY)) || {}; } catch { return {}; }
}
async function hashPin(pin, salt, alg) {
  if (alg === 'pbkdf2') {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 }, key, 256);
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Sin conexión segura (http) no hay WebCrypto: resumen sencillo
  let h = 0x811c9dc5;
  for (const c of salt + pin) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16);
}
async function verifyPin(p, pin) {
  const r = pinRecords()[p.id];
  if (!r) return pin === DEFAULT_PIN;
  if (r.alg === 'pbkdf2' && !hasSubtle()) return false;
  return (await hashPin(pin, r.salt, r.alg)) === r.hash;
}
async function setPin(p, pin) {
  const alg = hasSubtle() ? 'pbkdf2' : 'fnv';
  const salt = uid();
  const recs = pinRecords();
  recs[p.id] = { alg, salt, hash: await hashPin(pin, salt, alg) };
  localStorage.setItem(PINS_KEY, JSON.stringify(recs));
}

/* ---------- Pantalla de bloqueo ---------- */
// touched: ya se ha tocado el teclado desde que se ve esta pantalla
const lockState = { pick: null, pin: '', busy: false, touched: false };

/* Fallos seguidos del PIN. Se guardan en el iPhone: si no, bastaría con cerrar la app para saltarse la espera. */
const FAILS_KEY = 'gastos-pin-fallos';
const PIN_WAITS = [30, 60, 300, 900]; // segundos, cada 5 fallos; después, siempre la última
function pinFails() {
  try { return { n: 0, until: 0, ...JSON.parse(localStorage.getItem(FAILS_KEY)) }; } catch { return { n: 0, until: 0 }; }
}
/** Segundos que quedan de espera (nunca más de la máxima, aunque se cambie la hora del iPhone). */
const pinWait = () => Math.min(PIN_WAITS[PIN_WAITS.length - 1], Math.max(0, Math.ceil((pinFails().until - Date.now()) / 1000)));
/** Apunta un fallo. Devuelve los segundos que toca esperar (0 si aún se puede probar). */
function addPinFail() {
  const n = pinFails().n + 1;
  const wait = n % 5 ? 0 : PIN_WAITS[Math.min(n / 5, PIN_WAITS.length) - 1];
  try { localStorage.setItem(FAILS_KEY, JSON.stringify({ n, until: wait ? Date.now() + wait * 1000 : 0 })); } catch (e) { console.warn('Sin espacio', e); }
  return wait;
}
const waitText = (s) => (s < 60 ? `${s} segundos` : s <= 60 ? '1 minuto' : `${Math.ceil(s / 60)} minutos`);

/** Elegir perfil. Con { link: true } es para unir la cuenta de la nube a un perfil (solo la primera vez). */
function showLockChoose({ link = false } = {}) {
  showLockPanel('lockChoose');
  $('#lockChooseSub').hidden = !link;
  $('#lockProfiles').replaceChildren(
    ...PROFILES.map((p) =>
      el('button', { type: 'button', class: 'lock-profile', onclick: () => (link ? linkProfile(p) : ($('#lockScreen').classList.remove('arrive'), showLockPin(p))) },
        mascot(p), el('span', {}, p.name)))
  );
}

/** Saludo según la hora. */
function greeting(h = new Date().getHours()) {
  return h >= 6 && h < 13 ? 'Buenos días' : h >= 13 && h < 21 ? 'Buenas tardes' : 'Buenas noches';
}

/** Pedir el PIN. Con { fixed: true } (iPhone vinculado) no hay botón de volver. */
function showLockPin(p, { fixed = false } = {}) {
  // Al arrancar se pide el PIN con lo guardado en el iPhone y, al responder la nube, se vuelve
  // a pedir: si es el mismo perfil, se conserva lo que ya se haya tecleado
  const same = !$('#lockPin').hidden && lockState.pick && lockState.pick.id === p.id;
  const typed = same ? lockState.pin : '';
  showLockPanel('lockPin');
  lockState.pick = p;
  lockState.pin = typed;
  paintProfile(p.id); // colores del perfil elegido
  $('#lockBack').hidden = fixed;
  if (!same) { // si ya se veía, no se repinta: el gato o el panda sigue con lo suyo
    const day = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    $('#lockWho').replaceChildren(mascot(p), el('div', { class: 'lock-hello' }, greeting()), el('div', { class: 'lock-name' }, p.name), el('div', { class: 'lock-day' }, day));
    setLockMsg('Introduce tu contraseña');
  }
  drawPinDots();
}

function setLockMsg(text, error = false) {
  const m = $('#lockMsg');
  m.textContent = text;
  m.classList.toggle('error', error);
}

function drawPinDots() {
  $$('#pinDots i').forEach((d, i) => d.classList.toggle('on', i < lockState.pin.length));
  const face = $('#lockWho .mascot');
  if (!face) return;
  if (lockState.pin.length) mascotMood(face, 'open');
  face.classList.toggle('hiding', lockState.pin.length > 0); // se tapa los ojos: no mira tu contraseña
}

async function pinKey(k) {
  if (!lockState.pick || lockState.busy) return;
  lockState.touched = true;
  if (k === 'del') { lockState.pin = lockState.pin.slice(0, -1); drawPinDots(); return; }
  const wait = pinWait();
  if (wait > 0) { setLockMsg(`Demasiados intentos. Espera ${waitText(wait)}.`, true); return; } // que se vea por qué no entra la cifra
  if (lockState.pin.length >= PIN_LEN) return;
  if (!lockState.pin) { // empieza otro intento: fuera el aviso del anterior
    $('#pinDots').classList.remove('shake');
    setLockMsg('Introduce tu contraseña');
  }
  lockState.pin += k;
  drawPinDots();
  if (lockState.pin.length < PIN_LEN) return;

  lockState.busy = true;
  const ok = await verifyPin(lockState.pick, lockState.pin);
  lockState.busy = false;
  if (ok) {
    localStorage.removeItem(FAILS_KEY);
    mascotMood($('#lockWho .mascot'), 'happy');
    unlock(lockState.pick);
    return;
  }
  const wrong = addPinFail();
  lockState.pin = '';
  const dots = $('#pinDots');
  dots.classList.remove('shake');
  void dots.offsetWidth; // reinicia la animación
  dots.classList.add('shake');
  mascotMood($('#lockWho .mascot'), 'sad');
  setTimeout(() => { if (!lockState.pin) dots.classList.remove('shake'); drawPinDots(); }, 450);
  if (wrong) {
    setLockMsg(`Demasiados intentos. Espera ${waitText(wrong)}.`, true);
    setTimeout(() => { if (lockState.pick && !pinWait()) setLockMsg('Introduce tu contraseña'); }, wrong * 1000 + 50);
  } else {
    setLockMsg('Contraseña incorrecta', true);
  }
}

function buildKeypad() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  $('#keypad').replaceChildren(
    ...keys.map((k) =>
      k === ''
        ? el('span')
        : el('button', {
            type: 'button',
            class: 'key' + (k === 'del' ? ' del' : ''),
            'aria-label': k === 'del' ? 'Borrar' : k,
          }, k === 'del' ? lineIcon('backspace') : k))
  );
  $$('#keypad .key').forEach((b, i) => quickTap(b, () => pinKey(keys.filter(Boolean)[i])));
}

function unlock(p) {
  profile = p;
  state = load();
  shared = loadShared();
  view.month = todayStr().slice(0, 7);
  view.tab = 'list';
  view.cmpOpen = false; // la comparación con otros años empieza siempre plegada
  view.listType = 'all';
  view.calOpen = calWasOpen();
  syncShared(); // respuestas del otro perfil a mis gastos compartidos
  applyRecurring(); // fijos pendientes de este perfil
  $('#lockScreen').classList.remove('arrive');
  const gone = ghostOut($('#lockScreen'), 460);
  for (const d of [gone && gone.querySelector('.deco'), $('#appDeco')]) syncDeco($('#lockScreen .deco'), d);
  $('#lockScreen').hidden = true;
  lockState.pick = null;
  lockState.pin = '';
  document.body.classList.remove('locked');
  playEnter();
  render();
  window.scrollTo(0, 0);
  payEnter();
  // Si hay compras con tarjeta por confirmar o gastos compartidos del otro, se muestran nada más entrar
  renderBell();
  if (pays.list.length || myNotifications().actions.length) openNotifs();
  setTimeout(warmSheet, 900);
  // Con la nube: se conecta y trae lo último (mientras, se ve lo guardado en el iPhone)
  if (cloudMode() && cloud.user && linkedProfile() === p) cloudStart();
}

/** Cierra la sesión: se vacía todo lo que había en pantalla y se vuelve a elegir perfil. */
function lock() {
  hideUndo();
  closeTurn();
  for (const cancel of [...openDialogs]) cancel(); // nada de preguntas a medias sobre otro perfil
  cloudStop();
  if (!$('#backdrop').hidden) closeSheet();
  closeNotifs(false);
  closePaySetup();
  closeSecurity();
  closeColors();
  closeSearch(true);
  payLeave();
  profile = null;
  view.tab = 'list';
  state = defaultState();
  shared = { items: [] };
  $('#pinForm').hidden = true;
  $('#pinError').hidden = true;
  render();
  showLockStart();
  clearGhosts(); // nada de lo que se veía se queda en pantalla
  shownBalance = null;
  $('#lockScreen').hidden = false;
  document.body.classList.add('locked');
  syncDeco($('#appDeco'), $('#lockScreen .deco'));
  lockState.touched = false;
  applyUpdate(); // si hay una versión nueva esperando, este es buen momento
}

async function changePin(ev) {
  ev.preventDefault();
  const err = (m) => { $('#pinError').textContent = m; $('#pinError').hidden = false; };
  const oldPin = $('#pinOld').value, n1 = $('#pinNew').value, n2 = $('#pinNew2').value;
  if (!(await verifyPin(profile, oldPin))) return err('La contraseña actual no es correcta.');
  if (!/^\d{4}$/.test(n1)) return err('La nueva contraseña debe tener 4 cifras.');
  if (n1 !== n2) return err('Las dos contraseñas nuevas no coinciden.');
  if (n1 === DEFAULT_PIN) return err('Esa es la inicial y la conoce cualquiera. Elige otra.');
  await setPin(profile, n1);
  renderSecurityRow();
  for (const id of ['#pinOld', '#pinNew', '#pinNew2']) $(id).value = '';
  $('#pinForm').hidden = true;
  $('#pinError').hidden = true;
  appAlert(`A partir de ahora, para entrar en el perfil de ${profile.name} usa la contraseña nueva.`, 'Contraseña cambiada');
}

/* =========================================================
 * Gastos compartidos entre los dos perfiles
 * Se guardan aparte (gastos-shared) porque los ven los dos; los datos privados
 * de cada perfil solo se tocan cuando ese perfil está dentro.
 *  - expense: gasto dividido (a medias, salvo que partnerPct diga otra cosa). from = quien lo pagó y lo creó.
 *  - rule:    propuesta de compartir un fijo cada mes.
 *  - settle:  pago para saldar cuentas (from paga a to).
 * Estados: pending → accepted | rejected; cualquiera de los dos puede cancelarlo.
 * ========================================================= */
const SHARED_KEY = 'gastos-shared';
const SHARED_KINDS = ['expense', 'rule', 'settle'];
const SHARED_STATUS = ['pending', 'accepted', 'rejected', 'cancelled'];
let shared = { items: [] };
const partnerOf = (p = profile) => PROFILES.find((x) => x.id !== p.id);
const profName = (id) => (PROFILES.find((p) => p.id === id) || { name: id }).name;
const sharedById = (id) => shared.items.find((i) => i.id === id);
const isLive = (i) => !!i && (i.status === 'pending' || i.status === 'accepted');
/**
 * Reparto de un gasto: pct es el % de quien no ha pagado (por defecto, la mitad).
 * Los céntimos que sobren los pone quien paga.
 */
const HALF = 50;
const splitBy = (total, pct = HALF) => { const partner = Math.floor((total * pct) / 100); return { mine: total - partner, partner }; };
/** % de quien no ha pagado. Sin guardar (o si un importe viene de una versión anterior), sale de los importes. */
function pctOf(i) {
  const pct = Number.isInteger(i.partnerPct) ? i.partnerPct : HALF;
  if (splitBy(i.total, pct).partner === i.partnerAmount) return pct;
  return Math.min(99, Math.max(1, Math.round((i.partnerAmount / i.total) * 100)));
}
/** "tú 70 % · Ana 30 %" */
const myPctOf = (i) => (i.from === profile.id ? 100 - pctOf(i) : pctOf(i));
function pctText(i) {
  const mine = myPctOf(i);
  return `tú ${mine} % · ${partnerOf().name} ${100 - mine} %`;
}

function normalizeShared(d) {
  const ids = PROFILES.map((p) => p.id);
  const items = (d && Array.isArray(d.items) ? d.items : []).filter(
    (i) =>
      i && i.id && SHARED_KINDS.includes(i.kind) && SHARED_STATUS.includes(i.status) &&
      ids.includes(i.from) && ids.includes(i.to) && i.from !== i.to &&
      Number.isInteger(i.total) && i.total > 0 && isDate(i.date) &&
      (i.kind === 'settle' || (Number.isInteger(i.partnerAmount) && i.partnerAmount >= 0))
  );
  return { items };
}
function loadShared() {
  try { return normalizeShared(JSON.parse(localStorage.getItem(SHARED_KEY) || 'null')); }
  catch { return { items: [] }; }
}
function saveShared() {
  if (typeof notePendingShared === 'function') notePendingShared();
  if (!saveSharedLocalOnly()) return;
  if (typeof cloudPushNow === 'function') cloudPushNow();
}
function saveSharedLocalOnly() {
  if (!profile) return false;
  try { localStorage.setItem(SHARED_KEY, JSON.stringify(shared)); return true; }
  catch (e) { appAlert('Detalle: ' + e.message, 'No se pudieron guardar los gastos compartidos'); return false; }
}

function newSharedItem(fields) {
  const me = profile.id, other = partnerOf().id;
  const now = Date.now();
  const item = {
    id: uid(), from: me, to: other, status: 'pending', createdAt: now, createdBy: me,
    event: 'created', eventBy: me, eventAt: now, seen: { [me]: true, [other]: true },
    note: '', ...fields,
  };
  shared.items.push(item);
  return item;
}
/** Registra un cambio; si notify, al otro le aparece como notificación. */
function setEvent(item, event, notify = true) {
  const me = profile.id;
  const other = item.from === me ? item.to : item.from;
  Object.assign(item, { event, eventBy: me, eventAt: Date.now() });
  item.seen = { ...(item.seen || {}), [me]: true, [other]: !notify };
}

/** Mi parte de un gasto que me han compartido, apuntada en mis movimientos. */
function addMyShare(i) {
  const id = `compartido-${i.id}`; // siempre el mismo: con dos dispositivos no se duplica
  i.toTxId = id;
  if (state.transactions.some((t) => t.id === id)) return;
  const tx = {
    id, type: 'expense', amount: i.partnerAmount, category: i.category, date: i.date,
    note: i.note || '', createdAt: Date.now(), sharedId: i.id,
  };
  state.transactions.push(tx);
}

/** Aplica en mis datos lo que haya hecho el otro: aceptar, rechazar, borrar o fijos ya aceptados. */
function syncShared() {
  if (!profile) return 0;
  const me = profile.id;
  let changed = 0;
  // El movimiento de ese compartido. Una compra con tarjeta que se deshace y se vuelve a añadir repite id:
  // sin mirar también sharedId, el compartido anterior (cancelado) borraría el gasto nuevo.
  const isTx = (i, id) => (x) => x.id === id && x.sharedId === i.id;
  for (const i of shared.items) {
    if (i.kind !== 'expense') continue;
    if (i.to === me && i.status === 'accepted' && !i.toTxId && i.partnerAmount > 0) { addMyShare(i); changed++; continue; }
    if (i.from === me && i.status === 'rejected' && !i.fullApplied) {
      const t = state.transactions.find(isTx(i, i.fromTxId));
      if (t) t.amount = i.total; // no lo acepta: el gasto entero es mío
      i.fullApplied = true;
      changed++;
    }
    const myTx = i.from === me ? i.fromTxId : i.toTxId;
    if (i.status === 'cancelled' && myTx && state.transactions.some(isTx(i, myTx))) {
      state.transactions = state.transactions.filter((x) => !isTx(i, myTx)(x));
      changed++;
    }
    // Cambios aceptados: mi movimiento se ajusta a lo acordado
    const t = isLive(i) && myTx && state.transactions.find(isTx(i, myTx));
    if (t) {
      const want = {
        amount: i.from === me ? i.total - i.partnerAmount : i.partnerAmount,
        category: i.category, date: i.date, note: i.note || '',
      };
      if (Object.keys(want).some((k) => t[k] !== want[k])) { Object.assign(t, want); changed++; }
    }
  }
  // Fijos compartidos con un cambio rechazado: mi fijo vuelve a lo acordado
  for (const i of shared.items) {
    if (i.kind !== 'rule' || i.from !== me || i.status !== 'accepted' || i.proposal) continue;
    const r = state.recurring.find((x) => x.shareId === i.id);
    if (!r) continue;
    const want = { amount: i.total, category: i.category, day: i.day, note: i.note || '' };
    if (Object.keys(want).some((k) => r[k] !== want[k])) { Object.assign(r, want); changed++; }
  }
  if (changed) { save(); saveShared(); }
  return changed;
}

function respondShared(item, accept) {
  if (!item || item.status !== 'pending' || item.to !== profile.id) return;
  item.status = accept ? 'accepted' : 'rejected';
  setEvent(item, item.status);
  if (item.kind === 'rule') {
    // Los meses de ese fijo que ya se habían apuntado siguen la misma respuesta
    for (const o of shared.items) {
      if (o.kind === 'expense' && o.ruleShareId === item.id && o.status === 'pending') {
        o.status = item.status;
        o.seen = { ...o.seen, [o.from]: true, [o.to]: true };
        if (accept && o.partnerAmount > 0) addMyShare(o);
      }
    }
  } else if (accept && item.partnerAmount > 0) {
    addMyShare(item);
  }
  save();
  saveShared();
}

/** Deja de compartir / elimina para los dos. */
function cancelShared(item) {
  if (!item || item.status === 'cancelled') return;
  if (item.kind === 'rule') {
    item.status = 'cancelled';
    setEvent(item, 'cancelled');
    // Los meses aún sin respuesta dejan de compartirse (se le apuntan enteros a quien paga)
    for (const o of shared.items) {
      if (o.kind === 'expense' && o.ruleShareId === item.id && o.status === 'pending') {
        o.status = 'rejected';
        o.seen = { ...o.seen, [o.from]: true, [o.to]: true };
      }
    }
  } else {
    const notify = item.status === 'accepted' || item.kind === 'settle';
    item.status = 'cancelled';
    setEvent(item, 'cancelled', notify);
  }
  syncShared();
  save();
  saveShared();
}

/** Crea, actualiza o cancela la propuesta de compartir un fijo según su interruptor. */
function syncRuleShare(r, pct = HALF) {
  const rs = r.shareId && sharedById(r.shareId);
  if (r.kind === 'expense' && r.shared) {
    const { partner } = splitBy(r.amount, pct);
    const fields = { total: r.amount, partnerAmount: partner, partnerPct: pct, category: r.category, day: r.day, note: r.note };
    if (rs && rs.status === 'accepted') {
      // Ya aceptado: el cambio es una propuesta que el otro tiene que aceptar
      proposeChange(rs, fields);
    } else if (isLive(rs)) {
      Object.assign(rs, fields, { date: ruleDate(r, r.start) });
    } else {
      r.shareId = newSharedItem({ kind: 'rule', ruleId: r.id, ...fields, date: ruleDate(r, r.start) }).id;
    }
  } else if (isLive(rs)) {
    cancelShared(rs);
  }
  saveShared();
}

function ruleShareLabel(r) {
  const rs = r.shared && r.shareId && sharedById(r.shareId);
  if (!rs) return '';
  const other = partnerOf().name;
  if (rs.status === 'pending') return ` · 👥⏳ ${other}`;
  if (rs.status === 'accepted') return (pctOf(rs) === HALF ? ` · 👥 a medias con ${other}` : ` · 👥 ${pctText(rs)}`) + (rs.proposal ? ' · ✏️ cambio pendiente' : '');
  return '';
}

function sharedTag(t) {
  const i = t.sharedId && sharedById(t.sharedId);
  if (!isLive(i)) return null;
  return waitTag(i) || el('span', { class: 'shared-tag' }, `👥 Con ${profName(i.from === profile.id ? i.to : i.from)}`);
}

/** Qué falta por aceptar en algo compartido (null = nada). mine: te toca responder a ti. */
function waitOf(i) {
  if (!isLive(i) || i.kind === 'settle') return null;
  const me = profile.id, other = partnerOf().name;
  if (i.status === 'pending') return i.to === me ? { mine: true, text: 'Pendiente: responde' } : { text: `Pendiente de ${other}` };
  if (i.proposal) return i.proposal.by === me ? { text: `Cambio pendiente de ${other}` } : { mine: true, text: 'Cambio pendiente: revisa' };
  return null;
}
/** Etiqueta ámbar: rellena si te toca a ti, con borde si esperas al otro. */
function waitTag(i) {
  const wait = waitOf(i);
  return wait && el('span', { class: 'wait-tag' + (wait.mine ? ' mine' : '') }, el('i', { 'aria-hidden': 'true' }), wait.text);
}

/** Lo que tengo que responder y los avisos que aún no he visto. */
function myNotifications() {
  if (!profile) return { actions: [], infos: [] };
  const me = profile.id;
  const pendingRules = new Set(shared.items.filter((i) => i.kind === 'rule' && i.status === 'pending').map((i) => i.id));
  const actions = shared.items
    .filter((i) =>
      (i.to === me && i.status === 'pending' && i.kind !== 'settle' && !(i.ruleShareId && pendingRules.has(i.ruleShareId))) ||
      (isLive(i) && i.proposal && i.proposal.by !== me))
    .sort((a, b) => ((b.proposal && b.proposal.at) || b.createdAt) - ((a.proposal && a.proposal.at) || a.createdAt));
  const infos = shared.items
    .filter((i) => i.seen && i.seen[me] === false && i.eventBy !== me)
    .sort((a, b) => b.eventAt - a.eventAt);
  return { actions, infos };
}

/** Saldo: positivo si el otro me debe, negativo si le debo yo. */
function sharedBalance() {
  const me = profile.id;
  let b = 0;
  for (const i of shared.items) {
    if (i.from !== me && i.to !== me) continue;
    if (i.kind === 'expense' && i.status === 'accepted') b += i.from === me ? i.partnerAmount : -i.partnerAmount;
    if (i.kind === 'settle' && i.status !== 'cancelled') b += i.from === me ? i.total : -i.total;
  }
  return b;
}

const sharedDesc = (i) => i.note || catById(i.category).name;

function infoText(i) {
  const who = profName(i.eventBy);
  const d = `«${sharedDesc(i)}» (${fmt(i.total)})`;
  if (i.kind === 'settle') {
    if (i.event === 'cancelled') return `${who} ha borrado el pago de ${fmt(i.total)}.`;
    return i.from === i.eventBy
      ? `${who} ha registrado que te ha pagado ${fmt(i.total)}.`
      : `${who} ha registrado que le has pagado ${fmt(i.total)}.`;
  }
  if (i.kind === 'rule') {
    if (i.event === 'accepted') return `${who} ha aceptado compartir el fijo ${d}. Cada mes se le apuntará su parte.`;
    if (i.event === 'rejected') return `${who} ha rechazado compartir el fijo ${d}. Se te seguirá apuntando entero.`;
    if (i.event === 'cancelled') return `${who} ha dejado de compartir el fijo ${d}.`;
  }
  if (i.event === 'modify-accepted') return `${who} ha aceptado tus cambios en ${d}.`;
  if (i.event === 'modify-rejected') return `${who} ha rechazado tus cambios en ${d}. Se queda como estaba.`;
  if (i.event === 'accepted') return `${who} ha aceptado ${d}. Te debe ${fmt(i.partnerAmount)}.`;
  if (i.event === 'rejected') return `${who} ha rechazado ${d}. Se te ha apuntado el gasto completo.`;
  if (i.event === 'cancelled') return `${who} ha eliminado el gasto compartido ${d}.`;
  if (i.event === 'auto') return `Se ha apuntado tu parte de ${d}: ${fmt(i.partnerAmount)} (${monthLabel(i.date.slice(0, 7)).toLowerCase()}).`;
  return `${who}: ${d}`;
}

function renderBell() {
  const { actions, infos } = myNotifications();
  const n = actions.length + infos.length + pays.list.length;
  $$('[data-bell]').forEach((b) => {
    b.hidden = !profile;
    b.replaceChildren(...[
      lineIcon('bell'),
      n ? el('span', { class: 'badge' }, n > 9 ? '9+' : String(n)) : null,
    ].filter(Boolean));
    b.setAttribute('aria-label', n ? `Notificaciones: ${n} nuevas` : 'Notificaciones');
  });
}

function notifCard(i) {
  const from = profName(i.from);
  const cat = catById(i.category);
  const isRule = i.kind === 'rule';
  const months = isRule ? shared.items.filter((o) => o.ruleShareId === i.id && o.status === 'pending').length : 0;
  const respond = async (accept) => {
    const cur = sharedById(i.id); // puede haber llegado una versión más nueva de la nube
    if (cur) await withSharedGuard(() => respondShared(cur, accept));
    renderNotifs();
    render();
  };
  return el('div', { class: 'card notif-card' },
    el('div', { class: 'notif-head' },
      avatar(PROFILES.find((p) => p.id === i.from)),
      el('span', {}, isRule ? `${from} quiere compartir un gasto fijo contigo` : `${from} ha compartido un gasto contigo`)),
    el('div', { class: 'notif-body' },
      el('span', { class: 'cat-icon', style: `background:${cat.color}26` }, cat.icon),
      el('span', { class: 'tx-main' },
        el('div', { class: 'tx-title' }, sharedDesc(i)),
        el('div', { class: 'tx-note' },
          isRule
            ? `${cat.name} · día ${i.day} de cada mes · total ${fmt(i.total)}`
            : `${cat.name} · ${shortDate(i.date)} · total ${fmt(i.total)}`)),
      el('span', { class: 'tx-amount stacked' },
        el('span', {}, fmt(i.partnerAmount) + (isRule ? '/mes' : '')),
        el('small', { class: 'rule-status' }, pctOf(i) === HALF ? 'tu parte' : `tu parte (${pctOf(i)} %)`))),
    months ? el('p', { class: 'notif-extra' }, `Incluye ${months} mes${months === 1 ? '' : 'es'} ya apuntado${months === 1 ? '' : 's'}.`) : null,
    el('div', { class: 'notif-actions' },
      el('button', { type: 'button', class: 'btn reject', onclick: () => respond(false) }, 'Rechazar'),
      el('button', { type: 'button', class: 'btn accept', onclick: () => respond(true) }, 'Aceptar'))
  );
}

const EVENT_ICONS = {
  accepted: '✅', rejected: '❌', cancelled: '🗑️', auto: '🔁', created: '💸', 'modify-accepted': '✏️', 'modify-rejected': '↩️',
};

/** Cabecera del panel: si solo hay compras con tarjeta, el título ya dice cuántas. */
function notifHead(actions, infos) {
  const n = pays.list.length, only = n > 0 && !actions.length && !infos.length;
  const buys = n === 1 ? '1 compra nueva' : n ? `${n} compras nuevas` : '';
  $('#notifTitle').textContent = only ? buys : 'Notificaciones';
  payUndoButton();
  return { only, buys };
}
function renderNotifs() {
  if ($('#notifList').contains(document.activeElement) && document.activeElement.matches('input')) return; // se está escribiendo: al terminar se repinta
  const { actions, infos } = myNotifications();
  const nodes = [];
  const { only, buys } = notifHead(actions, infos);
  if (buys) nodes.push(...(only ? [] : [el('h2', { class: 'section-title' }, buys)]), el('div', { class: 'pay-list' }, pays.list.map(payCard)));
  if (actions.length) {
    nodes.push(el('h2', { class: 'section-title' }, 'Por responder'),
      ...actions.map((i) => (i.proposal && i.proposal.by !== profile.id ? proposalCard(i) : notifCard(i))));
  }
  if (infos.length) {
    nodes.push(el('h2', { class: 'section-title' }, 'Novedades'),
      el('div', { class: 'card list-group' },
        infos.map((i) => el('div', { class: 'row notif-info' },
          el('span', { class: 'notif-ico', 'aria-hidden': 'true' }, EVENT_ICONS[i.event] || '🔔'),
          el('span', {}, infoText(i))))));
  }
  if (!nodes.length) {
    nodes.push(emptyState(['sleep'], 'bell', 'Todo tranquilo', 'No tienes notificaciones.'));
  }
  $('#notifList').replaceChildren(...nodes);
}

function openNotifs() {
  if (!profile) return;
  renderNotifs();
  $('#notifBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
}
/** Al cerrar, las novedades quedan vistas (lo que hay que responder sigue ahí). */
function closeNotifs(markSeen = true) {
  if ($('#notifBackdrop').hidden) return;
  ghostOut($('#notifBackdrop'));
  $('#notifBackdrop').hidden = true;
  unlockScroll();
  if (markSeen && profile) {
    const me = profile.id;
    const infos = myNotifications().infos;
    for (const i of infos) i.seen = { ...i.seen, [me]: true };
    if (infos.length) saveShared();
    render();
  }
}


/* ---------- Modificar un gasto compartido (propuesta que el otro acepta o rechaza) ---------- */
const PROPOSAL_KEYS = ['total', 'category', 'date', 'note', 'day', 'partnerPct'];

/** Guarda una propuesta de cambio; si no cambia nada respecto a lo acordado, retira la mía. */
function proposeChange(i, ch) {
  const me = profile.id;
  const keys = PROPOSAL_KEYS.filter((k) => k in ch);
  const same = keys.every((k) => (k === 'partnerPct' ? ch[k] === pctOf(i) : (ch[k] ?? '') === (i[k] ?? '')));
  if (same) {
    if (i.proposal && i.proposal.by === me) i.proposal = null;
    return false;
  }
  i.proposal = { ...ch, by: me, at: Date.now() };
  return true;
}

function respondProposal(i, accept) {
  const p = i.proposal;
  if (!p || p.by === profile.id || !isLive(i)) return;
  if (accept) {
    for (const k of [...PROPOSAL_KEYS, 'partnerAmount']) if (k in p) i[k] = p[k];
  }
  i.proposal = null;
  setEvent(i, accept ? 'modify-accepted' : 'modify-rejected');
  syncShared();
  save();
  saveShared();
}

/** Qué hacer al tocar un compartido: responder, modificar o dejar de compartir. */
async function openSharedItem(i) {
  const me = profile.id;
  const other = partnerOf().name;
  if ((i.status === 'pending' && i.to === me) || (i.proposal && i.proposal.by !== me)) return openNotifs();
  if (i.kind === 'rule') {
    const r = i.from === me && state.recurring.find((x) => x.shareId === i.id);
    if (r) return openRuleSheet(r); // quien paga el fijo lo modifica desde su fijo
    if (await appConfirm(`Solo ${profName(i.from)} puede modificarlo, porque es quien lo paga. Si dejas de compartirlo, lo ya apuntado se mantiene.`,
      { title: '¿Dejar de compartir este fijo?', ok: 'Dejar de compartir', danger: true })) {
      await withSharedGuard(() => cancelShared(i));
      render();
    }
    return;
  }
  openSharedEdit(i);
}

function openSharedEdit(i) {
  resetSheet();
  const me = profile.id;
  const other = partnerOf().name;
  view.editingSharedId = i.id;
  const v = i.proposal && i.proposal.by === me ? i.proposal : i; // si ya propuse un cambio, lo sigo editando
  view.formCat = v.category;
  view.sharePct = pctOf(v);
  $('#amountInput').value = centsToInput(v.total);
  $('#dateInput').value = v.date;
  $('#noteInput').value = v.note || '';
  $('#typeSeg').hidden = true;
  $('#sheetTitle').textContent = 'Gasto compartido';
  const payer = i.from === me ? 'tú' : profName(i.from);
  const mine = i.from === me ? i.total - i.partnerAmount : i.partnerAmount;
  $('#invInfo').textContent =
    `Importe total del gasto (pagó ${payer}; ${pctOf(i) === HALF ? 'se divide a medias' : pctText(i)}, tu parte ahora es ${fmt(mine)}). ` +
    (i.status === 'pending'
      ? `${other} aún no lo ha aceptado: verá directamente los cambios.`
      : `Si lo modificas, ${other} recibirá una notificación para aceptar o rechazar el cambio; mientras tanto se queda como está.`) +
    (i.proposal && i.proposal.by === me ? ` Ya tienes un cambio esperando a ${other}: si guardas, lo sustituyes.` : '');
  $('#invInfo').hidden = false;
  $('#deleteBtn').hidden = false;
  $('#deleteBtn').textContent = 'Eliminar para los dos';
  setFormType('expense');
  $('#saveBtn').textContent = i.status === 'pending' ? 'Guardar' : 'Proponer';
  view.amountFresh = true;
  updateQuickUI();
  openBackdrop();
}

function saveSharedEdit() {
  const i = sharedById(view.editingSharedId);
  if (!isLive(i)) return true;
  const total = parseAmount($('#amountInput').value);
  if (!(total > 0)) return showFormError('Introduce un importe válido (por ejemplo 12,50).'), false;
  const date = $('#dateInput').value;
  if (!isDate(date)) return showFormError('Elige una fecha.'), false;
  const ch = {
    total, partnerAmount: splitBy(total, view.sharePct).partner, partnerPct: view.sharePct, category: view.formCat, date,
    note: $('#noteInput').value.trim().slice(0, 120),
  };
  let result = true;
  if (i.status === 'pending' && i.from === profile.id) {
    Object.assign(i, ch); // aún no aceptado: el otro verá ya la versión nueva
  } else if (proposeChange(i, ch)) {
    result = 'proposed';
  }
  syncShared();
  saveShared();
  return result;
}

function proposalCard(i) {
  const p = i.proposal;
  const from = profName(p.by);
  const isRule = i.kind === 'rule';
  const cat = catById(p.category || i.category);
  const me = profile.id;
  const myShare = (x) => (i.from === me ? x.total - x.partnerAmount : x.partnerAmount);
  const lines = [];
  const line = (label, a, b) => lines.push(el('div', { class: 'diff-row' },
    el('span', { class: 'diff-label' }, label), el('span', { class: 'diff-old' }, a), el('span', { 'aria-hidden': 'true' }, '→'), el('strong', {}, b)));
  if (p.total !== i.total) {
    line(isRule ? 'Importe al mes' : 'Importe', fmt(i.total), fmt(p.total));
  }
  const pOld = pctOf(i), pNew = pctOf(p), myPct = (x) => `${i.from === me ? 100 - x : x} %`;
  if (pOld !== pNew) line('Tu porcentaje', myPct(pOld), myPct(pNew));
  if (myShare(p) !== myShare(i)) line('Tu parte', fmt(myShare(i)), fmt(myShare(p)));
  if ('date' in p && p.date !== i.date) line('Fecha', shortDate(i.date), shortDate(p.date));
  if ('day' in p && p.day !== i.day) line('Día', `día ${i.day}`, `día ${p.day}`);
  if (p.category !== i.category) line('Categoría', catById(i.category).name, cat.name);
  if ((p.note || '') !== (i.note || '')) line('Nota', i.note || '—', p.note || '—');
  const respond = async (accept) => {
    const cur = sharedById(i.id);
    if (cur) await withSharedGuard(() => respondProposal(cur, accept));
    renderNotifs();
    render();
  };
  return el('div', { class: 'card notif-card' },
    el('div', { class: 'notif-head' },
      avatar(PROFILES.find((x) => x.id === p.by)),
      el('span', {}, `${from} quiere modificar ${isRule ? 'un fijo compartido' : 'un gasto compartido'}`)),
    el('div', { class: 'notif-body' },
      el('span', { class: 'cat-icon', style: `background:${cat.color}26` }, cat.icon),
      el('span', { class: 'tx-main' },
        el('div', { class: 'tx-title' }, sharedDesc(i)),
        el('div', { class: 'tx-note' }, isRule ? `Fijo · día ${i.day} de cada mes` : `${shortDate(i.date)} · pagó ${profName(i.from)}`))),
    el('div', { class: 'diff' }, lines),
    el('div', { class: 'notif-actions' },
      el('button', { type: 'button', class: 'btn reject', onclick: () => respond(false) }, 'Rechazar'),
      el('button', { type: 'button', class: 'btn accept', onclick: () => respond(true) }, 'Aceptar'))
  );
}

/* ---------- Pestaña Compartidos ---------- */
function sharedRow(i) {
  const me = profile.id;
  const other = partnerOf().name;
  const payer = i.from === me ? 'tú' : profName(i.from);
  let icon, title, sub, right;
  if (i.kind === 'settle') {
    icon = el('span', { class: 'cat-icon', style: 'background:#8e8e9326' }, '💸');
    title = i.from === me ? `Pagaste a ${other}` : `${other} te pagó`;
    sub = `Pago · ${compactDay(i.date)}${i.createdBy === me ? ' · Toca para borrarlo' : ''}`;
    right = el('span', { class: 'tx-amount' }, fmt(i.total));
  } else {
    const cat = catById(i.category);
    icon = el('span', { class: 'cat-icon', style: `background:${cat.color}26` }, cat.icon);
    title = sharedDesc(i);
    let status = { rejected: ' · ✗ Rechazado', cancelled: ' · Eliminado' }[i.status] || '';
    if (i.kind === 'rule') {
      sub = `Paga ${payer} · día ${i.day} de cada mes${status}`;
      right = el('span', { class: 'tx-amount stacked' },
        el('span', {}, `${fmt(i.total)}/mes`),
        el('small', { class: 'rule-status' }, pctOf(i) === HALF ? `${fmt(i.partnerAmount)} cada uno` : `tú ${myPctOf(i)} %`));
    } else {
      sub = `Pagó ${payer} · ${compactDay(i.date)}${status}`;
      const effect = i.status === 'accepted' ? (i.from === me ? i.partnerAmount : -i.partnerAmount) : 0;
      right = el('span', { class: 'tx-amount stacked' },
        el('span', {}, fmt(i.total)),
        el('small', { class: effect > 0 ? 'pos' : effect < 0 ? 'neg' : 'rule-status' }, (effect ? fmtSigned(effect) : pctOf(i) === HALF ? 'a medias' : '') + (pctOf(i) === HALF ? '' : `${effect ? ' · ' : 'tú '}${myPctOf(i)} %`)));
    }
  }
  const onclick = () => {
    i = sharedById(i.id) || i; // versión más reciente
    if (i.kind === 'settle') {
      if (i.createdBy === me && i.status !== 'cancelled') {
        appConfirm(`${partnerOf().name} recibirá un aviso y el saldo volverá a como estaba.`, { title: '¿Borrar este pago?', ok: 'Borrar', danger: true })
          .then(async (yes) => { if (yes) { await withSharedGuard(() => cancelShared(i)); render(); } });
      }
      return;
    }
    if (isLive(i)) openSharedItem(i);
  };
  return el('button', { class: 'tx' + (i.status === 'rejected' || i.status === 'cancelled' ? ' paused' : '') + (waitOf(i) ? ' waiting' : '') + flashCls(i.id), style: flashStyle(i.id), type: 'button', onclick },
    icon,
    el('span', { class: 'tx-main' }, el('div', { class: 'tx-title' }, title), el('div', { class: 'tx-note' }, sub),
      waitTag(i)),
    right);
}

/** Salda toda la deuda. Un doble toque no hace nada: tras el primero ya no se debe nada. */
async function recordSettle() {
  const b = sharedBalance();
  if (!b) return;
  const amount = Math.abs(b);
  const other = partnerOf();
  const payer = b > 0 ? other.id : profile.id; // paga quien debe
  const item = newSharedItem({
    kind: 'settle', from: payer, to: payer === profile.id ? other.id : profile.id,
    total: amount, partnerAmount: 0, date: todayStr(), status: 'accepted',
  });
  setEvent(item, 'created'); // se le avisa al otro
  saveShared();
  flash(item.id);
  render();
  const owner = profile;
  showUndo(`Pago de ${fmt(amount)} registrado`, async () => {
    if (profile !== owner) return;
    await withSharedGuard(() => cancelShared(sharedById(item.id)));
    if (profile === owner) render();
  });
}

function renderShared() {
  const me = profile.id;
  const other = partnerOf();
  const b = sharedBalance();
  $('#sharedBalance').replaceChildren(
    el('div', { class: 'debt-title' }, b > 0 ? `${other.name} te debe` : b < 0 ? `Le debes a ${other.name}` : 'Estáis en paz'),
    debtScene(b === 0 ? null : (b > 0 ? me : other.id) === 'ana' ? 'panda' : 'cat',
      b && el('div', { class: 'balance ' + (b > 0 ? 'pos' : 'neg') }, fmt(Math.abs(b)))),
    b
      ? el('button', { type: 'button', class: 'btn accept settle-btn', onclick: recordSettle }, b > 0 ? `${other.name} me ha pagado` : `He pagado a ${other.name}`)
      : el('p', { class: 'debt-note' }, 'Nadie le debe dinero a nadie.'));

  const items = shared.items.filter((i) => i.from === me || i.to === me);
  const lists = [];
  const section = (title, rows, right = '', cls = '') => {
    if (rows.length) {
      lists.push(el('div', { class: 'day-header' + cls }, el('span', {}, title), el('span', {}, right)),
        el('div', { class: 'day-group' + cls }, rows.map(sharedRow)));
    }
  };
  const ruleStatus = (i) => i.ruleShareId && sharedById(i.ruleShareId) && sharedById(i.ruleShareId).status;
  const pending = items.filter((i) => i.status === 'pending' && i.kind === 'expense' && ruleStatus(i) !== 'pending')
    .concat(items.filter((i) => i.status === 'pending' && i.kind === 'rule'))
    .sort((a, c) => (c.to === me) - (a.to === me) || c.createdAt - a.createdAt); // primero lo que te toca responder
  section(`⏳ Pendientes (${pending.length})`, pending, 'Aún no cuenta en el saldo', ' pending');
  section('Fijos compartidos', items.filter((i) => i.kind === 'rule' && i.status === 'accepted').sort((a, c) => a.day - c.day));

  // Historial por mes
  const hist = items
    .filter((i) => (i.kind === 'settle' && i.status !== 'cancelled') || (i.kind === 'expense' && (i.status === 'accepted' || i.status === 'rejected')))
    .sort((a, c) => c.date.localeCompare(a.date) || c.createdAt - a.createdAt);
  const byMonth = new Map();
  for (const i of hist) {
    const m = i.date.slice(0, 7);
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m).push(i);
  }
  for (const [m, rows] of byMonth) {
    const total = rows.filter((i) => i.kind === 'expense' && i.status === 'accepted').reduce((a, i) => a + i.total, 0);
    section(monthLabel(m), rows, total ? `${fmt(total)} compartido` : '');
  }
  if (!lists.length) {
    lists.push(emptyState([], null, 'Nada compartido todavía',
      `Al añadir un gasto, toca «Compartir» y se dividirá con ${other.name}.`));
  }
  lists.push(el('p', { class: 'footnote' },
    `Los gastos compartidos se dividen a medias, salvo que elijas otro porcentaje, y a cada uno se le apunta su parte en Movimientos (a ${other.name}, cuando lo acepta). ` +
    'Toca un gasto para eliminarlo o un fijo para dejar de compartirlo. Los pagos para saldar cuentas no cuentan como gasto ni como ingreso.'));
  $('#sharedLists').replaceChildren(...lists);
}

/* ---------- Render ---------- */
function render() {
  renderProfileUI();
  renderMonthPicker();
  const TITLES = { fixed: 'Fijos', shared: 'Compartidos', settings: 'Ajustes' }; // pestañas sin selector de mes
  const titled = view.tab in TITLES;
  $('#topbar').hidden = titled;
  $('#monthGrid').hidden = view.tab === 'year';
  // En el resumen global no hay año que elegir
  const global = view.tab === 'year' && view.yearMode === 'global';
  for (const id of ['#prevYear', '#nextYear']) $(id).style.visibility = global ? 'hidden' : '';
  if (global) $('#yearLabel').textContent = 'Global';
  $('#settingsTitle').hidden = !titled;
  $('#pageTitle').textContent = TITLES[view.tab] || '';
  for (const name of ['list', 'stats', 'year', 'fixed', 'shared', 'settings']) $(`#tab-${name}`).hidden = view.tab !== name;
  renderBell();
  $$('.tab-btn').forEach((b, i) => {
    b.classList.toggle('active', b.dataset.tab === view.tab);
    if (b.dataset.tab === view.tab) $('.tabbar').style.setProperty('--tab', i); // el fondo se desliza hasta ella
  });

  if (view.tab === 'list') { renderBackupReminder(); renderSummary(); renderCompare(); renderInvMonth(); renderList(); }
  if (view.tab === 'stats') renderStats();
  if (!$('#searchBackdrop').hidden) renderSearch();
  if (view.tab === 'year') renderYear();
  if (view.tab === 'fixed') renderFixed();
  if (view.tab === 'shared' && profile) renderShared();
  if (view.tab === 'settings') renderSettings();
  resumeEnter();
}

/** Pinta otro mes u otro año. Devuelve cómo deshacerlo, por si al deslizar se vuelve atrás, y lo que se anima al llegar (ver openTurn). */
function showMonth(ym) {
  const was = view.month, y = window.scrollY, onList = view.tab === 'list', before = onList ? shownBalance : null;
  const pinned = onList && $('#listPin').classList.contains('pinned');
  const paint = (m) => {
    view.month = m;
    calTarget = null;
    if (onList) shownBalance = null; // el balance no cuenta todavía: cuenta al llegar
    render();
  };
  paint(ym);
  // A media lista: el mes nuevo empieza por arriba (o por la semana de hoy), con el calendario o el filtro a la vista
  const first = weekGroups().find((g) => 'now' in g.dataset) || weekGroups()[0];
  if (pinned && first) scrollToWeek(Number(first.dataset.week), 'auto');
  return {
    undo: () => { paint(was); window.scrollTo(0, y); },
    ready: (page) => { if (before != null) page.querySelector('.balance')?.replaceChildren(fmt(before)); },
    land: () => {
      playEnter('month');
      if (before != null && shownBalance != null) countTo($('#summary .balance'), before, shownBalance, fmt);
    },
  };
}
/** Cambia de mes o de año con un toque: la página nueva entra por el lado que toca. */
function goMonth(ym) {
  closeTurn();
  if (ym !== view.month) turnPage(ym > view.month ? 1 : -1, () => showMonth(ym));
}
/** Qué trae deslizar a los lados: otro mes en Movimientos y Mes, otro año en Anual (dir: -1 atrás, 1 adelante). */
function swipeTarget(dir) {
  const year = view.tab === 'year' && view.yearMode === 'year';
  if (!profile || !(year || view.tab === 'list' || view.tab === 'stats')) return null;
  return () => showMonth(shiftMonth(view.month, year ? dir * 12 : dir));
}
const TAB_ORDER = ['list', 'stats', 'year', 'fixed', 'shared', 'settings'];
function goTab(tab) {
  if (tab !== view.tab) playEnter(TAB_ORDER.indexOf(tab) > TAB_ORDER.indexOf(view.tab) ? 1 : -1);
  view.tab = tab;
  render();
  window.scrollTo(0, 0);
}
let shownBalance = null; // último balance que se ha visto, para contar desde él

function renderMonthPicker() {
  const year = view.month.slice(0, 4);
  const thisMonth = todayStr().slice(0, 7);
  const withData = new Set(
    [...state.transactions, ...state.investments].map((t) => t.date.slice(0, 7))
  );
  $('#yearLabel').textContent = year;
  $('#monthGrid').replaceChildren(
    ...MONTHS_SHORT.map((label, i) => {
      const ym = `${year}-${pad(i + 1)}`;
      const cls = ['month-btn'];
      if (ym === view.month) cls.push('active');
      if (ym === thisMonth) cls.push('today');
      if (withData.has(ym)) cls.push('has-data');
      return el('button', {
        type: 'button',
        role: 'tab',
        class: cls.join(' '),
        'aria-selected': ym === view.month ? 'true' : 'false',
        'aria-label': monthLabel(ym),
        onclick: () => goMonth(ym),
      }, label);
    })
  );
}

function renderSummary() {
  const { expense, income, balance } = totals(txOfMonth(view.month));
  const box = $('#summary');
  box.replaceChildren(
    el('div', { class: 'balance-label' }, `Balance de ${monthName(view.month).toLowerCase()}`),
    el('div', { class: 'balance ' + (balance < 0 ? 'neg' : 'pos') }, fmt(balance)),
    el('div', { class: 'split' },
      el('div', {},
        el('span', { class: 'split-ico out', 'aria-hidden': 'true' }, '↓'),
        el('span', {}, el('small', {}, 'Gastos'), el('strong', {}, fmt(expense)))),
      el('div', {},
        el('span', { class: 'split-ico in', 'aria-hidden': 'true' }, '↑'),
        el('span', {}, el('small', {}, 'Ingresos'), el('strong', {}, fmt(income))))
    )
  );

  if (shownBalance != null) countTo(box.querySelector('.balance'), shownBalance, balance, fmt);
  shownBalance = profile ? balance : null;

  const budget = state.settings.budget;
  if (budget > 0) {
    const ratio = expense / budget;
    const color = ratio < 0.75 ? 'var(--income)' : ratio < 1 ? 'var(--warn)' : 'var(--expense)';
    const left = budget - expense;
    box.append(
      el('div', { class: 'budget' },
        el('div', { class: 'bar' },
          el('span', { style: `width:${Math.min(ratio, 1) * 100}%;background:${color}` })),
        el('p', {},
          left >= 0
            ? `Te quedan ${fmt(left)} de ${fmt(budget)} (${Math.round(ratio * 100)} %)`
            : `Te has pasado ${fmt(-left)} del presupuesto de ${fmt(budget)}`)
      )
    );
  }
}

function invRow(op) {
  let title, sub, right;
  if (op.op === 'buy' && op.amountOnly) {
    title = `Aportación · ${op.name}`;
    sub = (op.recurringId ? '🔁 ' : '') + dayLabel(op.date);
    right = el('span', { class: 'tx-amount' }, fmt(buyCost(op)));
  } else if (op.op === 'buy') {
    title = `Compra · ${op.name}`;
    sub = (op.pending ? '⏳ Confirma el precio · ' : op.recurringId ? '🔁 ' : '') +
      `${fmtQty(op.qty)} a ${fmt(op.price)} · ${dayLabel(op.date)}`;
    right = el('span', { class: 'tx-amount' }, fmt(buyCost(op)));
  } else {
    const d = sellDetails(op);
    title = `Venta · ${op.name}`;
    sub = op.amountOnly
      ? `${d.lines.length} ${d.lines.length === 1 ? 'aportación' : 'aportaciones'} · ${dayLabel(op.date)}`
      : `${fmtQty(d.qty)} a ${fmt(op.price)} · ${dayLabel(op.date)}`;
    right = el('span', { class: 'tx-amount stacked' },
      el('span', {}, fmt(d.proceeds)),
      el('small', { class: d.pnl < 0 ? 'neg' : d.pnl > 0 ? 'pos' : '' }, fmtSigned(d.pnl)));
  }
  return el('button', { class: 'tx' + flashCls(op.id), style: flashStyle(op.id), type: 'button', onclick: () => openInvSheet(op) },
    assetIcon(op),
    el('span', { class: 'tx-main' }, el('div', { class: 'tx-title' }, title), el('div', { class: 'tx-note' }, sub)),
    right
  );
}

function renderInvMonth() {
  const ops = state.investments
    .filter((o) => o.date.startsWith(view.month))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const box = $('#invMonth');
  if (!ops.length) { box.replaceChildren(); return; }
  const { bought, sold } = invMonthTotals(ops);
  // Plegado: una sola línea con el resumen; al tocarla se ven las operaciones
  const open = !!view.invOpen;
  box.replaceChildren(el('div', { class: 'inv-fold' + (open ? ' open' : '') },
    el('button', {
      type: 'button', class: 'inv-fold-head', 'aria-expanded': String(open),
      onclick: () => { view.invOpen = !open; renderInvMonth(); $('.inv-fold-body')?.classList.add('opening'); },
    },
      el('span', { class: 'inv-fold-icon', 'aria-hidden': 'true' }, '📈'),
      el('span', { class: 'inv-fold-main' },
        el('strong', {}, `Inversiones del mes · ${ops.length}`),
        el('small', {}, [bought ? `Invertido ${fmt(bought)}` : '', sold ? `Vendido ${fmt(sold)}` : ''].filter(Boolean).join(' · '))),
      el('span', { class: 'inv-fold-chev', 'aria-hidden': 'true' }, '›')),
    open ? el('div', { class: 'inv-fold-body' },
      ops.map(invRow),
      el('p', { class: 'inv-note' }, 'No cuentan como gasto; el beneficio o la pérdida de cada venta se apunta en Ingresos.')) : null));
}

/* ---------- Gasto acumulado del mes, comparado con el mismo mes de otros años ---------- */
const CMP_YEARS = 4; // años anteriores que se comparan

/**
 * Gasto acumulado día a día del mes `ym` y del mismo mes de los años anteriores que tengan gastos.
 * Cada serie: { year, ago (0 = el mes que se ve), sums: [céntimos hasta el día 1, 2…], last: último día que se dibuja }
 */
function compareData(ym) {
  const [year, month] = ym.split('-');
  const today = todayStr();
  const list = [];
  for (let ago = 0; ago <= CMP_YEARS; ago++) {
    const m = `${year - ago}-${month}`;
    const spent = txOfMonth(m).filter((t) => t.type === 'expense');
    if (ago && !spent.length) continue;
    const sums = Array(daysInMonth(m)).fill(0);
    let last = 0;
    for (const t of spent) {
      const day = Number(t.date.slice(8, 10));
      sums[day - 1] += t.amount;
      last = Math.max(last, day);
    }
    for (let i = 1; i < sums.length; i++) sums[i] += sums[i - 1];
    // Un mes terminado llega hasta el final; el actual, hasta hoy (o hasta lo último apuntado, si es posterior)
    if (m < today.slice(0, 7)) last = sums.length;
    else if (m === today.slice(0, 7)) last = Math.max(last, Number(today.slice(8, 10)));
    list.push({ year: String(year - ago), ago, sums, last });
  }
  return list;
}
/** Acumulado hasta un día. Los febreros sin día 29 se quedan en su total. null = ese día no ha llegado. */
const spentBy = (s, day) =>
  (s.ago === 0 && day > s.last && s.last < s.sums.length ? null : s.sums[Math.min(day, s.sums.length) - 1]);

function renderCompare() {
  const box = $('#cmpMonth');
  const data = compareData(view.month);
  const [now, ...before] = data;
  if (!before.length && !now.sums.some(Boolean)) { box.replaceChildren(); return; }

  // Plegado: cómo va el mes frente al año más reciente con datos
  let text = 'Sin gastos en este mes de otros años';
  if (before.length) {
    const running = now.last < now.sums.length;
    const diff = now.last ? spentBy(now, now.last) - spentBy(before[0], now.last) : 0;
    text = !now.last ? `Todavía sin gastos; mira ${before[0].year}`
      : (running ? `A día ${now.last}, ` : '')
        + (diff ? `${fmt(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que en ${before[0].year}` : `igual que en ${before[0].year}`);
  }
  const open = !!view.cmpOpen;
  const body = open ? el('div', { class: 'inv-fold-body cmp-body' }) : null;
  box.replaceChildren(el('div', { class: 'inv-fold' + (open ? ' open' : '') },
    el('button', {
      type: 'button', class: 'inv-fold-head', 'aria-expanded': String(open),
      onclick: () => { view.cmpOpen = !open; renderCompare(); $('.cmp-body')?.classList.add('opening'); $('#cmpMonth .inv-fold-head').focus({ preventScroll: true }); },
    },
      el('span', { class: 'inv-fold-icon', 'aria-hidden': 'true' }, '📅'),
      el('span', { class: 'inv-fold-main' },
        el('strong', {}, 'Gasto comparado con otros años'),
        el('small', {}, capitalize(text))),
      el('span', { class: 'inv-fold-chev', 'aria-hidden': 'true' }, '›')),
    body));
  if (body) body.append(...compareChart(data, body.clientWidth - 28)); // 14px de margen a cada lado
}

/** Líneas del gasto acumulado y, debajo, la tabla con los importes del día que se toque (también hace de leyenda). */
function compareChart(data, width) {
  const W = Math.max(240, Math.floor(width)), H = 190;
  const padL = 34, padR = 8, padT = 10, padB = 22;
  const days = Math.max(...data.map((s) => s.sums.length));
  const sc = niceScale(0, Math.max(...data.map((s) => (s.last ? s.sums[s.last - 1] : 0))));
  const x = (day) => padL + ((day - 1) / (days - 1)) * (W - padL - padR);
  const y = (v) => padT + (1 - v / sc.max) * (H - padT - padB);
  const now = data[0];
  const startDay = now.last || days;

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'chart-svg', 'aria-hidden': 'true' });
  for (const t of sc.ticks) {
    root.append(
      svg('line', { x1: padL, x2: W - padR, y1: y(t), y2: y(t), class: 'grid' + (t === 0 ? ' zero' : '') }),
      svg('text', { x: padL - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'tick' }, fmtCompact(t)));
  }
  for (const d of [1, 5, 10, 15, 20, 25, days]) {
    root.append(svg('text', { x: x(d), y: H - 5, 'text-anchor': 'middle', class: 'tick' }, d));
  }
  const cross = svg('line', { y1: padT, y2: H - padB, class: 'cmp-cross' });
  root.append(cross);
  // El mes que se ve va el último, para que quede por encima
  for (const s of [...data].reverse()) {
    if (!s.last) continue;
    const points = s.sums.slice(0, s.last).map((v, i) => `${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`);
    root.append(svg('polyline', { points: points.join(' '), class: `cmp-line y${s.ago}` }));
  }
  const dots = [...data].reverse().map((s) => ({ s, dot: svg('circle', { r: s.ago ? 4 : 5, class: `cmp-dot y${s.ago}` }) }));
  root.append(...dots.map((d) => d.dot));

  const dayHead = el('th', { class: 'num' });
  const rows = data.map((s) => ({ s, cell: el('td', { class: 'num' }) }));
  const table = el('table', { class: 'data-table cmp-table' },
    el('thead', {}, el('tr', {}, el('th', {}, 'Año'), dayHead, el('th', { class: 'num' }, 'Mes entero'))),
    el('tbody', {}, rows.map(({ s, cell }) => el('tr', { class: s.ago ? '' : 'current' },
      el('td', {}, cmpKey(s.ago), s.year),
      cell,
      el('td', { class: 'num' }, s.last < s.sums.length ? '—' : fmt(s.sums[s.sums.length - 1]))))));

  const wrap = el('div', { class: 'chart-wrap cmp-wrap', tabindex: '0', role: 'slider', 'aria-label': 'Día del mes', 'aria-valuemin': '1', 'aria-valuemax': String(days) }, root);
  let day = 0;
  const pick = (d) => {
    d = Math.min(days, Math.max(1, d));
    if (d === day) return;
    day = d;
    for (const a of ['x1', 'x2']) cross.setAttribute(a, x(day));
    for (const { s, dot } of dots) {
      const v = spentBy(s, day);
      dot.style.display = v == null ? 'none' : '';
      if (v == null) continue;
      dot.setAttribute('cx', x(Math.min(day, s.sums.length)));
      dot.setAttribute('cy', y(v));
    }
    dayHead.textContent = `Hasta el día ${day}`;
    for (const { s, cell } of rows) { const v = spentBy(s, day); cell.textContent = v == null ? '—' : fmt(v); }
    wrap.setAttribute('aria-valuenow', day);
    wrap.setAttribute('aria-valuetext', `Día ${day}. ` + data.map((s) => { const v = spentBy(s, day); return `${s.year}: ${v == null ? 'sin datos' : fmt(v)}`; }).join('. '));
  };
  const pickAt = (e) => pick(Math.round(1 + ((e.clientX - root.getBoundingClientRect().left - padL) / (W - padL - padR)) * (days - 1)));
  wrap.addEventListener('pointerdown', pickAt);
  wrap.addEventListener('pointermove', pickAt);
  // Al sacar el ratón vuelve al día de hoy; con el dedo se queda en el que se ha tocado
  wrap.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') pick(startDay); });
  wrap.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: day - 1, ArrowDown: day - 1, ArrowRight: day + 1, ArrowUp: day + 1, Home: 1, End: days }[e.key];
    if (to == null) return;
    e.preventDefault();
    pick(to);
  });
  pick(startDay);

  return [
    el('p', { class: 'chart-sub' }, `Total gastado desde el día 1 de ${monthName(view.month).toLowerCase()}`),
    wrap, table,
    el('p', { class: 'chart-hint' }, 'Toca o desliza sobre el gráfico para ver cada día.'),
  ];
}
/** Muestra de la línea de cada año, igual que en el gráfico. */
function cmpKey(ago) {
  const key = svg('svg', { width: 18, height: 10, viewBox: '0 0 18 10', class: 'cmp-key', 'aria-hidden': 'true' });
  key.append(svg('line', { x1: 2, x2: 16, y1: 5, y2: 5, class: `cmp-line y${ago}` }));
  return key;
}

/** Lo invertido, vendido y ganado (o perdido) en unas operaciones. */
function invMonthTotals(ops) {
  const sellsD = ops.filter((o) => o.op === 'sell').map(sellDetails);
  return {
    bought: ops.filter((o) => o.op === 'buy').reduce((a, o) => a + buyCost(o), 0),
    sold: sellsD.reduce((a, d) => a + d.proceeds, 0),
    pnl: sellsD.reduce((a, d) => a + d.pnl, 0),
    nSells: sellsD.length,
  };
}

/** Pestaña Mes: resumen de las inversiones del mes y cómo va cada activo. */
function renderStatsInvest(ym) {
  const ops = state.investments.filter((o) => o.date.startsWith(ym));
  const box = $('#statsInvest');
  if (!ops.length) {
    box.replaceChildren(el('div', { class: 'empty', style: 'padding:16px' }, 'Sin inversiones este mes.'));
    return;
  }
  const { bought, sold, pnl, nSells } = invMonthTotals(ops);
  const nBuys = ops.length - nSells;
  const groups = new Map();
  for (const o of ops) {
    const k = invKey(o);
    if (!groups.has(k)) groups.set(k, { o, bought: 0, sold: 0, pnl: 0, n: 0 });
    const g = groups.get(k);
    g.n++;
    if (o.op === 'buy') g.bought += buyCost(o);
    else { const d = sellDetails(o); g.sold += d.proceeds; g.pnl += d.pnl; }
  }
  const rows = [...groups.values()].sort((a, b) => b.bought + b.sold - (a.bought + a.sold));
  box.replaceChildren(
    el('div', { class: 'kpis' },
      kpi('Invertido', fmt(bought), '', `${nBuys} ${nBuys === 1 ? 'compra o aportación' : 'compras o aportaciones'}`),
      kpi('Vendido', fmt(sold), '', `${nSells} ${nSells === 1 ? 'venta' : 'ventas'}`),
      kpi('Beneficio / pérdida', nSells ? fmtSigned(pnl) : '—', pnl < 0 ? 'neg' : pnl > 0 ? 'pos' : '', 'ya incluido en Ingresos'),
      kpi('Invertido en el año', fmt(state.investments.filter((o) => o.op === 'buy' && o.date.startsWith(ym.slice(0, 4)) && o.date.slice(0, 7) <= ym)
        .reduce((a, o) => a + buyCost(o), 0)), '', `de enero a ${monthName(ym).toLowerCase()}`)),
    el('div', { class: 'portfolio' },
      el('div', { class: 'portfolio-title' }, 'Por inversión'),
      rows.map((g) => el('div', { class: 'top-row' },
        assetIcon(g.o),
        el('span', { class: 'tx-main' },
          el('div', { class: 'tx-title' }, g.o.name),
          el('div', { class: 'tx-note' }, [g.bought ? `invertido ${fmt(g.bought)}` : '', g.sold ? `vendido ${fmt(g.sold)}` : '']
            .filter(Boolean).join(' · ') + ` · ${g.n} ${g.n === 1 ? 'operación' : 'operaciones'}`)),
        el('span', { class: 'tx-amount' + (g.sold ? (g.pnl < 0 ? ' neg' : ' pos') : '') }, g.sold ? fmtSigned(g.pnl) : fmt(g.bought))))));
}

/* ---------- Movimientos: calendario, filtro y lista por semanas ---------- */

/** Semanas del mes, de lunes a domingo y recortadas al mes: [{ from, to }] (días, 1-31). */
function monthWeeks(ym) {
  const last = daysInMonth(ym);
  const weeks = [];
  let from = 1;
  let to = 7 - ((strToDate(ym + '-01').getDay() + 6) % 7); // primer domingo
  while (from <= last) {
    weeks.push({ from, to: Math.min(to, last) });
    from = to + 1;
    to += 7;
  }
  return weeks;
}
const dayOf = (t) => Number(t.date.slice(8, 10));
const sumAmounts = (list) => list.reduce((a, t) => a + t.amount, 0);

/** "Esta semana" o "21 al 27 dic" */
function weekLabel(ym, { from, to }) {
  const today = todayStr();
  if (today.slice(0, 7) === ym && from <= Number(today.slice(8)) && Number(today.slice(8)) <= to) return 'Esta semana';
  return `${from === to ? from : `${from} al ${to}`} ${MONTHS_SHORT[Number(ym.slice(5)) - 1].toLowerCase()}`;
}
const CAL_KEY = 'gastos-cal-open'; // el calendario se queda como se dejó, en este dispositivo
const calWasOpen = () => { try { return localStorage.getItem(`${CAL_KEY}-${profile.id}`) === '1'; } catch { return false; } };
function toggleCalendar() {
  const pinned = $('#listPin').classList.contains('pinned'), week = view.calWeek;
  view.calOpen = !view.calOpen;
  try { localStorage.setItem(`${CAL_KEY}-${profile.id}`, view.calOpen ? '1' : '0'); } catch { /* sin espacio */ }
  renderList();
  $('.cal-body')?.classList.add('opening');
  if (pinned) scrollToWeek(week, 'auto'); // al plegarlo a media lista, se sigue en la misma semana
}

/** Calendario plegable. Con el filtro en Ingresos enseña los ingresos; si no, los gastos. */
function renderCalendar(list) {
  const box = $('#calMonth');
  const ym = view.month, open = view.calOpen;
  const income = view.listType === 'income';
  const shown = list.filter((t) => t.type === (income ? 'income' : 'expense'));
  const byDay = new Map();
  for (const t of shown) byDay.set(dayOf(t), (byDay.get(dayOf(t)) || 0) + t.amount);
  const what = income ? 'ingresos' : 'gastos';
  const [topDay, top] = [...byDay].sort((a, b) => b[1] - a[1])[0] || [];

  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  box.replaceChildren(el('div', { class: 'inv-fold' + (open ? ' open' : '') },
    el('button', { type: 'button', class: 'inv-fold-head', 'data-key': 'head', 'aria-expanded': String(open), onclick: toggleCalendar },
      el('span', { class: 'inv-fold-icon', 'aria-hidden': 'true' }, '🗓️'),
      el('span', { class: 'inv-fold-main' },
        el('strong', {}, `${capitalize(what)} de ${monthName(ym).toLowerCase()} por día`),
        el('small', {}, open
          ? [income ? null : el('i', { class: 'cal-dot' }), income ? 'Toca un día para ir a su semana' : ' Ingresos · Toca un día para ir a su semana']
          : top > 0 ? `Día con más ${what}: el ${topDay}, ${fmt(top)}` : `Sin ${what} este mes`)),
      el('span', { class: 'inv-fold-chev', 'aria-hidden': 'true' }, '›')),
    open ? calendarBody() : null));
  if (focused) box.querySelector(`[data-key="${focused}"]`)?.focus({ preventScroll: true });

  function calendarBody() {
    const today = todayStr();
    const incomeDays = new Set(income ? [] : list.filter((t) => t.type === 'income').map(dayOf));
    // El color va por orden (del día más bajo al más alto): un alquiler no deja a los demás sin color
    const ranked = [...byDay.values()].sort((a, b) => a - b);
    const level = (v) => (v > 0 ? Math.ceil((4 * (ranked.lastIndexOf(v) + 1)) / ranked.length) : 0);
    const dayCell = (day, week) => {
      const v = byDay.get(day) || 0, ds = `${ym}-${pad(day)}`;
      return el('button', {
        type: 'button', 'data-key': 'd' + day, 'aria-current': ds === today ? 'date' : null,
        class: `cal-cell l${level(v)}` + (ds === today ? ' today' : '') + (ds > today ? ' future' : ''),
        'aria-label': `${dayLabel(ds)}, ${v ? `${fmt(v)} de ${what}` : `sin ${what}`}${incomeDays.has(day) ? ', con ingresos' : ''}`,
        onclick: () => { scrollToWeek(week); hintDay(day); },
      },
        el('span', { class: 'cal-num' }, String(day)),
        el('span', { class: 'cal-amount' }, v ? fmtCompact(v) : ''),
        incomeDays.has(day) ? el('i', { class: 'cal-dot' }) : null);
    };
    return el('div', { class: 'inv-fold-body cal-body' + (income ? ' income' : '') },
      el('div', { class: 'cal-row cal-head', 'aria-hidden': 'true' },
        [...'LMXJVSD'].map((d) => el('span', {}, d)), el('span', {}, 'Semana')),
      monthWeeks(ym).map((w) => {
        const total = shown.reduce((a, t) => a + (dayOf(t) >= w.from && dayOf(t) <= w.to ? t.amount : 0), 0);
        const before = w.from === 1 ? 7 - w.to : 0;
        return el('div', { class: 'cal-row', 'data-week': String(w.from) },
          Array.from({ length: 7 }, (_, i) => {
            const day = w.from + i - before;
            return i < before || day > w.to ? el('span', {}) : dayCell(day, w.from);
          }),
          el('button', {
            type: 'button', class: 'cal-week', 'data-key': 'w' + w.from,
            'aria-label': `${weekLabel(ym, w)}: ${fmt(total)} de ${what}`,
            onclick: () => scrollToWeek(w.from),
          }, Math.abs(total) >= 1000000 ? fmtCompact(total) : fmtRound(total)));
      }));
  }
}

/* --- El calendario sigue a la lista: marca la semana que se está viendo --- */
const weekGroups = () => [...$('#txList').querySelectorAll('.week-group')];
/** Dónde empieza la lista a la vista: debajo del calendario y el filtro (si se quedan fijos) o de la barra de arriba. */
function listTop() {
  const pin = $('#listPin'), css = getComputedStyle(pin);
  if (css.position === 'sticky') return parseFloat(css.top) + pin.offsetHeight;
  return $('#topbar').getBoundingClientRect().bottom;
}
let calTarget = null, calTimer; // semana a la que se está yendo tras tocarla: no se marcan las de en medio

function markWeek(from) {
  view.calWeek = from;
  $('#calMonth').querySelectorAll('.cal-row[data-week]').forEach((r) => {
    const on = Number(r.dataset.week) === from;
    r.classList.toggle('on', on);
    r.querySelector('.cal-week').setAttribute('aria-current', String(on));
  });
}

/** Semana a la vista. Hasta que se llega a la lista, la de hoy (en otros meses, la primera de la lista). */
function followList() {
  const pin = $('#listPin');
  if (view.tab !== 'list') return;
  if (pin.hidden) return pin.classList.remove('pinned');
  const css = getComputedStyle(pin);
  const pinned = css.position === 'sticky' && pin.getBoundingClientRect().top <= parseFloat(css.top) + 1;
  pin.classList.toggle('pinned', pinned);
  if (calTarget != null) return markWeek(calTarget);
  const groups = weekGroups();
  if (!groups.length) return;
  const line = listTop() + 12;
  const at = groups.filter((g) => g.getBoundingClientRect().top <= line).pop();
  const now = groups.find((g) => 'now' in g.dataset);
  markWeek(Number((at || (!pinned && now) || groups[0]).dataset.week));
}

function scrollToWeek(from, behavior = motionOk() ? 'smooth' : 'auto') {
  const groups = weekGroups();
  // Una semana que aún no ha llegado no está en la lista: se va a la más cercana
  const g = groups.find((x) => Number(x.dataset.week) <= from) || groups[groups.length - 1];
  if (!g) return;
  calTarget = Number(g.dataset.week);
  releaseTarget(behavior === 'smooth' ? 600 : 60);
  window.scrollTo({ top: Math.ceil(window.scrollY + g.getBoundingClientRect().top - listTop()), behavior });
  followList();
}
function releaseTarget(ms) {
  clearTimeout(calTimer);
  calTimer = setTimeout(() => { calTarget = null; followList(); }, ms);
}
/** Señala un momento los movimientos del día tocado. */
function hintDay(day) {
  for (const row of $('#txList').querySelectorAll('.tx')) {
    row.classList.remove('hint');
    if (Number(row.dataset.day) !== day) continue;
    void row.offsetWidth; // reinicia la animación si se toca dos veces
    row.classList.add('hint');
  }
}

/** Total de la semana, con la misma flecha y color que en el balance del mes. */
const weekTotal = (kind, name, text) => el('span', { class: `week-total ${kind}`, role: 'img', 'aria-label': `${name}: ${text}` },
  el('i', { 'aria-hidden': 'true' }, kind === 'out' ? '↓' : '↑'), text);

function renderList() {
  const ym = view.month;
  const all = txOfMonth(ym).sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
  );
  const box = $('#txList');
  $('#listPin').hidden = !all.length;
  $('#listPin').classList.toggle('open', view.calOpen);
  $('.list-main').classList.toggle('roomy', view.calOpen || view.listType !== 'all');
  if (!all.length) {
    box.replaceChildren(
      emptyState(['sleep'], null, `Nada en ${monthName(ym).toLowerCase()}`, 'Pulsa + para añadir el primer movimiento.')
    );
    return;
  }
  renderCalendar(all);
  setActive('#listSeg', 'type', view.listType);
  $$('#listSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === view.listType)));

  const what = { all: 'movimientos', expense: 'gastos', income: 'ingresos' }[view.listType];
  const list = all.filter((t) => view.listType === 'all' || t.type === view.listType);
  const today = todayStr();
  box.replaceChildren(...monthWeeks(ym).reverse().map((w) => {
    const items = list.filter((t) => dayOf(t) >= w.from && dayOf(t) <= w.to);
    const start = `${ym}-${pad(w.from)}`, end = `${ym}-${pad(w.to)}`;
    if (!items.length && start > today) return null; // semanas que aún no han llegado
    const out = items.filter((t) => t.type === 'expense'), inc = items.filter((t) => t.type === 'income');
    const incSum = sumAmounts(inc);
    return el('section', { class: 'week-group', 'data-week': String(w.from), ...(start <= today && today <= end ? { 'data-now': '' } : {}) },
      el('div', { class: 'week-head' },
        el('h2', {}, weekLabel(ym, w)),
        items.length ? null : el('span', { class: 'none' }, `Sin ${what}`),
        out.length ? weekTotal('out', 'Gastos', fmt(sumAmounts(out))) : null,
        inc.length ? weekTotal('in', 'Ingresos', incSum < 0 ? fmtSigned(incSum) : fmt(incSum)) : null),
      items.length ? el('div', { class: 'day-group week-list' }, items.map(listRow)) : null);
  }).filter(Boolean));
  box.lastElementChild.append(el('p', { class: 'list-hint' }, 'Mantén pulsado un movimiento para borrarlo'));
  followList();
}

/** "Hoy", "Ayer" o "8 dic" */
function compactDay(ds) {
  const label = dayLabel(ds);
  if (label === 'Hoy' || label === 'Ayer') return label;
  return strToDate(ds).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
}

/** Fila de un movimiento en la lista por semanas. */
function listRow(t) {
  const cat = catById(t.category);
  const signed = t.type === 'expense' ? -t.amount : t.amount;
  const linked = t.investmentId && invById(t.investmentId);
  const day = compactDay(t.date);
  const when = day === 'Hoy' || day === 'Ayer' ? day
    : `${strToDate(t.date).toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '')} ${dayOf(t)}`;
  return el('button', {
    class: 'tx' + (t.sharedId && isLive(sharedById(t.sharedId)) ? ' shared' : '') + (t.sharedId && waitOf(sharedById(t.sharedId)) ? ' waiting' : '') + flashCls(t.id), style: flashStyle(t.id),
    type: 'button', 'data-id': t.id, 'data-day': String(dayOf(t)),
    onclick: () => (linked ? openInvSheet(linked) : openSheet(t)),
  },
    linked && linked.logo
      ? assetIcon(linked)
      : el('span', { class: 'cat-icon', style: `--c:${cat.color}` }, cat.icon),
    el('span', { class: 'tx-main' },
      el('div', { class: 'tx-title' }, cat.name),
      el('div', { class: 'tx-note' }, (t.recurringId ? '🔁 ' : '') + capitalize(when) + (t.note ? ` · ${t.note}` : '')),
      sharedTag(t)),
    el('span', { class: 'tx-amount' + (t.type === 'income' ? (signed < 0 ? ' neg' : ' pos') : '') }, fmtSigned(signed)));
}

/* ---------- Resumen mensual ---------- */

/** Media mensual del resto de meses con movimientos (sin contar `excludeYm`). */
function monthlyAverages(excludeYm) {
  const months = new Set();
  for (const t of state.transactions) {
    const m = t.date.slice(0, 7);
    if (m !== excludeYm) months.add(m);
  }
  const n = months.size;
  const sums = { expense: 0, income: 0, cat: { expense: new Map(), income: new Map() } };
  for (const t of state.transactions) {
    if (!months.has(t.date.slice(0, 7))) continue;
    sums[t.type] += t.amount;
    const map = sums.cat[t.type];
    map.set(t.category, (map.get(t.category) || 0) + t.amount);
  }
  const avg = (v) => (n ? Math.round(v / n) : 0);
  const avgMap = (m) => new Map([...m].map(([k, v]) => [k, avg(v)]));
  return {
    n,
    expense: avg(sums.expense),
    income: avg(sums.income),
    cat: { expense: avgMap(sums.cat.expense), income: avgMap(sums.cat.income) },
  };
}

/** Etiqueta "+12 % (+15,30 €)" comparando con la media. higherIsBad: true para gastos. */
function deltaEl(value, avg, higherIsBad, nMonths) {
  if (!nMonths) return el('span', { class: 'delta' }, 'Sin media');
  if (avg === 0) return el('span', { class: 'delta' + (value > 0 && higherIsBad ? ' bad' : '') }, value > 0 ? 'Nuevo' : '—');
  const diff = value - avg;
  if (diff === 0) return el('span', { class: 'delta' }, '= media');
  if (Math.abs(diff) / Math.abs(avg) < 0.005) return el('span', { class: 'delta' }, '≈ media');
  const worse = higherIsBad ? diff > 0 : diff < 0;
  const sign = diff > 0 ? '+' : '−';
  return el('span', { class: 'delta ' + (worse ? 'bad' : 'good') },
    `${sign}${pctStr(Math.abs(diff) / Math.abs(avg))} (${sign}${fmt(Math.abs(diff))})`);
}

/** Desglose por categoría del mes, con la media de cada categoría marcada en la barra. */
function categoryBreakdown(list, type, avgs, opts = {}) {
  const { period = 'este mes', legend = 'Marca = media mensual de la categoría', compare = true, perMonth = 0, onPick } = opts;
  const higherIsBad = type === 'expense';
  const total = totals(list)[type];
  const byCat = new Map();
  for (const t of list) if (t.type === type) byCat.set(t.category, (byCat.get(t.category) || 0) + t.amount);
  // Incluye también categorías con media pero sin movimientos este mes
  for (const id of avgs.cat[type].keys()) if (!byCat.has(id)) byCat.set(id, 0);

  const rows = [...byCat.entries()]
    .map(([id, amount]) => ({ id, amount, avg: avgs.cat[type].get(id) || 0 }))
    .sort((a, b) => b.amount - a.amount || b.avg - a.avg);
  if (!rows.length) {
    return [el('div', { class: 'empty', style: 'padding:16px' },
      type === 'expense' ? `Sin gastos ${period}.` : `Sin ingresos ${period}.`)];
  }
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.amount, r.avg)));
  const nodes = rows.map((r) => {
    const cat = catById(r.id);
    const pick = onPick && r.amount > 0;
    return el(pick ? 'button' : 'div', { class: 'cat-row', type: pick ? 'button' : null, 'data-cat': pick ? r.id : null, onclick: pick ? () => onPick(r.id) : null },
      el('span', { class: 'cat-icon', style: `background:${cat.color}26` }, cat.icon),
      el('div', { class: 'info' },
        el('div', { class: 'line' }, el('span', {}, cat.name), el('span', {}, fmt(r.amount))),
        el('div', { class: 'bar' },
          el('span', { style: `width:${(Math.max(0, r.amount) / scale) * 100}%;background:${cat.color}` }),
          avgs.n && r.avg > 0 ? el('i', { class: 'avg-mark', style: `left:${(r.avg / scale) * 100}%` }) : null),
        el('div', { class: 'meta' },
          el('span', {},
            (total > 0 ? pctStr(r.amount / total) + ' del total' : '') +
            (perMonth ? ` · media mensual ${fmt(Math.round(r.amount / perMonth))}` : '') +
            (avgs.n ? `${total > 0 ? ' · ' : ''}${compare ? 'media' : 'media anual'} ${fmt(r.avg)}` : '')),
          compare ? deltaEl(r.amount, r.avg, higherIsBad, avgs.n) : null)
      ));
  });
  if (avgs.n) nodes.push(el('div', { class: 'legend-inline' }, el('i'), legend));
  return nodes;
}

const DONUT_MAX = 6; // con más trozos no se distinguen: los pequeños van juntos en «Resto»
const REST = '_resto';
let donutParts = [];

/** Anillo de Mes: en qué se han ido los gastos. Al tocar un trozo se ven sus movimientos. */
function renderDonut(ym, expenses) {
  const byCat = new Map();
  for (const t of expenses) byCat.set(t.category, (byCat.get(t.category) || 0) + t.amount);
  const cats = [...byCat].filter(([, amount]) => amount > 0).sort((a, b) => b[1] - a[1]);
  $('#donutCard').hidden = !cats.length;
  const part = ([id, amount]) => { const c = catById(id); return { id, ids: [id], amount, name: c.name, icon: c.icon, color: c.color }; };
  donutParts = cats.length > DONUT_MAX + 1 ? cats.slice(0, DONUT_MAX).map(part) : cats.map(part);
  const rest = cats.slice(donutParts.length);
  if (rest.length) {
    donutParts.push({ id: REST, ids: rest.map(([id]) => id), amount: rest.reduce((a, [, v]) => a + v, 0), name: 'Resto', icon: '···', color: 'var(--muted)' });
  }
  const total = donutParts.reduce((a, p) => a + p.amount, 0);
  // Rayas repartidas según el gasto; cada categoría tiene al menos una. Las que sobran van a los restos mayores
  const TICKS = 72;
  const exact = donutParts.map((p) => (p.amount / total) * TICKS);
  const ticks = exact.map((x) => Math.max(1, Math.floor(x)));
  let left = TICKS - ticks.reduce((a, n) => a + n, 0);
  while (left !== 0) {
    const step = Math.sign(left);
    let best = -1;
    exact.forEach((x, k) => {
      if (step < 0 && ticks[k] < 2) return;
      if (best < 0 || step * (x - ticks[k]) > step * (exact[best] - ticks[best])) best = k;
    });
    ticks[best] += step;
    left -= step;
  }
  const ring = svg('svg', { viewBox: '0 0 200 200', class: 'donut', 'aria-hidden': 'true' });
  const point = (r, k) => { const a = (k / TICKS) * 2 * Math.PI - Math.PI / 2; return `${(100 + r * Math.cos(a)).toFixed(2)} ${(100 + r * Math.sin(a)).toFixed(2)}`; };
  let at = 0;
  donutParts.forEach((p, n) => {
    const slice = svg('g', { class: 'slice', 'data-cat': p.id, style: `stroke:${p.color}` });
    // Zona de toque continua: entre raya y raya también se acierta
    const C = 2 * Math.PI * 86;
    slice.append(svg('circle', { cx: 100, cy: 100, r: 86, class: 'hit', 'stroke-dasharray': `${(ticks[n] / TICKS) * C} ${C}`, transform: `rotate(${(at / TICKS) * 360 - 90} 100 100)` }));
    for (let k = at; k < at + ticks[n]; k++) slice.append(svg('path', { d: `M${point(76, k + 0.5)}L${point(97, k + 0.5)}`, style: `--k:${k}` }));
    slice.addEventListener('click', () => pickCat(isPicked(p.id) ? null : p.id));
    ring.append(slice);
    at += ticks[n];
  });
  $('#donutBox').replaceChildren(
    el('div', { class: 'donut-ring' }, ring, el('div', { class: 'donut-mid', id: 'donutMid' })),
    el('div', { class: 'donut-legend' }, donutParts.map((p) =>
      el('button', { type: 'button', 'data-cat': p.id, style: `--c:${p.color}`, onclick: () => pickCat(isPicked(p.id) ? null : p.id) },
        el('i', { 'aria-hidden': 'true' }, p.icon), el('span', {}, p.name), el('b', {}, pctStr(p.amount / total))))));
}

const isPicked = (id) => !!view.statCat && view.statCat.ym === view.month && view.statCat.id === id;

/** Elige una categoría del anillo (null = ninguna) y enseña sus movimientos debajo. */
function pickCat(id, fromList) {
  if (fromList && isPicked(id)) id = null;
  // Una categoría pequeña no tiene trozo propio: se marca «Resto», pero se enseñan solo sus movimientos
  const cat = id && id !== REST ? catById(id) : null;
  const slice = donutParts.find((p) => p.id === id) || donutParts.find((p) => p.ids.includes(id));
  if (!slice) id = null;
  view.statCat = id ? { ym: view.month, id } : null;
  $$('#donutBox [data-cat]').forEach((s) => {
    s.classList.toggle('on', !!id && s.dataset.cat === slice.id);
    s.classList.toggle('off', !!id && s.dataset.cat !== slice.id);
  });
  $$('#catBreakdown .cat-row').forEach((r) => r.classList.toggle('on', !!id && r.dataset.cat === id));
  const ids = !id ? [] : id === REST ? slice.ids : [id];
  const total = donutParts.reduce((a, p) => a + p.amount, 0);
  const list = txOfMonth(view.month).filter((t) => t.type === 'expense' && ids.includes(t.category))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const amount = id ? list.reduce((a, t) => a + t.amount, 0) : total;
  $('#donutMid').replaceChildren(
    el('small', {}, id ? (cat ? cat.name : slice.name) : 'Gastado'),
    el('strong', {}, fmt(amount)),
    el('small', {}, id ? pctStr(amount / total) : 'este mes'));
  $('#donutList').replaceChildren(...list.map((t) => {
    const c = catById(t.category);
    return el('button', { class: 'top-row', type: 'button', onclick: () => openSheet(t) },
      el('span', { class: 'cat-icon', style: `background:${c.color}26` }, c.icon),
      el('span', { class: 'tx-main' },
        el('div', { class: 'tx-title' }, t.note || c.name),
        el('div', { class: 'tx-note' }, id === REST ? `${c.name} · ${dayLabel(t.date)}` : dayLabel(t.date))),
      el('span', { class: 'tx-amount' }, fmt(t.amount)));
  }));
  if (fromList && id) $('#donutCard').scrollIntoView({ block: 'center', behavior: motionOk() ? 'smooth' : 'auto' });
}

function renderStats() {
  const ym = view.month;
  const list = txOfMonth(ym);
  const { expense, income, balance } = totals(list);
  const thisMonth = todayStr().slice(0, 7);
  const isFuture = ym > thisMonth;
  const days = ym === thisMonth ? new Date().getDate() : daysInMonth(ym);
  const expenses = list.filter((t) => t.type === 'expense');
  const avgs = monthlyAverages(ym);

  // Día con más gasto
  const byDay = new Map();
  for (const t of expenses) byDay.set(t.date, (byDay.get(t.date) || 0) + t.amount);
  const topDay = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];
  const biggest = [...expenses].sort((a, b) => b.amount - a.amount)[0];

  $('#statsTitle').textContent = monthLabel(ym);

  $('#statsKpis').replaceChildren(
    el('div', { class: 'kpis' },
      kpi('Gastado', fmt(expense), 'neg'),
      kpi('Ingresado', fmt(income), 'pos'),
      kpi('Balance', fmt(balance), balance < 0 ? 'neg' : 'pos'),
      kpi('Tasa de ahorro', income > 0 ? pctStr(balance / income) : '—', balance < 0 ? 'neg' : ''),
      kpi('Media diaria', isFuture ? '—' : fmt(Math.round(expense / days)), '',
        isFuture ? null : `en ${days} día${days === 1 ? '' : 's'}`),
      kpi('Nº de gastos', String(expenses.length), '',
        expenses.length ? `media ${fmt(Math.round(expense / expenses.length))}` : null),
      kpi('Mayor gasto', biggest ? fmt(biggest.amount) : '—', '',
        biggest ? catById(biggest.category).name + (biggest.note ? ` · ${biggest.note}` : '') : null),
      kpi('Día de más gasto', topDay ? fmt(topDay[1]) : '—', '', topDay ? dayLabel(topDay[0]) : null)
    )
  );

  // Totales frente a la media
  const compareRow = (label, value, avg, higherIsBad, cls) =>
    el('div', { class: 'compare-row' },
      el('div', { class: 'left' }, el('small', {}, label), el('strong', { class: cls }, fmt(value))),
      el('div', { class: 'right' },
        avgs.n ? el('div', {}, `Media: ${fmt(avg)}`) : null,
        deltaEl(value, avg, higherIsBad, avgs.n)));
  $('#statsCompare').replaceChildren(
    compareRow('Gastos', expense, avgs.expense, true, 'neg'),
    compareRow('Ingresos', income, avgs.income, false, 'pos'),
    compareRow('Balance', balance, avgs.income - avgs.expense, false, balance < 0 ? 'neg' : '')
  );

  renderDonut(ym, expenses);
  $('#catBreakdown').replaceChildren(...categoryBreakdown(list, 'expense', avgs, { onPick: (id) => pickCat(id, true) }));
  pickCat(view.statCat && view.statCat.ym === ym ? view.statCat.id : null);
  renderStatsInvest(ym);
  $('#incomeBreakdown').replaceChildren(...categoryBreakdown(list, 'income', avgs));

  // Top 5 gastos
  const top = [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 5);
  $('#topExpenses').replaceChildren(
    ...(top.length
      ? top.map((t, i) => {
          const cat = catById(t.category);
          return el('div', { class: 'top-row' },
            el('span', { class: 'rank' }, String(i + 1)),
            el('span', { class: 'cat-icon', style: `background:${cat.color}26` }, cat.icon),
            el('span', { class: 'tx-main' },
              el('div', { class: 'tx-title' }, t.note || cat.name),
              el('div', { class: 'tx-note' }, `${cat.name} · ${dayLabel(t.date)}`)),
            el('span', { class: 'tx-amount' }, fmt(t.amount)));
        })
      : [el('div', { class: 'empty', style: 'padding:16px' }, 'Sin gastos este mes.')])
  );

  $('#avgNote').textContent = avgs.n
    ? 'Media mensual de todos los años de la app (sin contar este mes).'
    : 'La media se calculará cuando haya otros meses con movimientos.';
}

function kpi(label, value, cls = '', sub = null) {
  return el('div', {}, el('small', {}, label), el('strong', { class: cls }, value),
    sub ? el('span', { class: 'sub' }, sub) : null);
}

/* ---------- Gráficos (SVG) ---------- */

/** Escala "bonita" para el eje Y (en céntimos). */
function niceScale(min, max, count = 4) {
  if (min === max) max = min + 10000;
  const rough = (max - min) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v));
  return { min: lo, max: hi, ticks };
}

/** Barra con el extremo de datos redondeado (4px) y la base recta. */
function barPath(x, y0, y1, w) {
  let h = y0 - y1;
  if (Math.abs(h) < 1) { h = h < 0 ? -1 : 1; y1 = y0 - h; }
  const r = Math.min(4, w / 2, Math.abs(h));
  if (h > 0) {
    return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
  }
  return `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
}

/**
 * Gráfico de columnas (una o varias series) con tooltip al tocar.
 * series: [{ name, values: [céntimos], cls: (v) => 'clase-css' }]
 */
function columnChart({ labels, series, width, height = 190, tooltip, highlight }) {
  const W = Math.max(260, Math.floor(width));
  const H = height;
  const padL = 40, padR = 4, padT = 12, padB = 24;
  const all = series.flatMap((s) => s.values);
  const sc = niceScale(Math.min(0, ...all), Math.max(0, ...all));
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const y = (v) => padT + ((sc.max - v) / (sc.max - sc.min)) * plotH;
  const band = plotW / labels.length;
  const gap = 2;
  const n = series.length;
  const barW = Math.min(24, Math.max(3, (band * 0.7 - gap * (n - 1)) / n));
  const groupW = n * barW + gap * (n - 1);

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'chart-svg', 'aria-hidden': 'true' });
  const hl = svg('rect', { class: 'band-hl', x: 0, y: padT, width: band, height: plotH, rx: 6, opacity: 0 });
  root.append(hl);

  for (const t of sc.ticks) {
    root.append(
      svg('line', { x1: padL, x2: W - padR, y1: y(t), y2: y(t), class: 'grid' + (t === 0 ? ' zero' : '') }),
      svg('text', { x: padL - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'tick' }, fmtCompact(t))
    );
  }
  labels.forEach((lab, i) => {
    const bx = padL + i * band + (band - groupW) / 2;
    series.forEach((s, j) => {
      const v = s.values[i];
      if (!v) return;
      root.append(svg('path', { d: barPath(bx + j * (barW + gap), y(0), y(v), barW), class: s.cls(v) }));
    });
    root.append(svg('text', {
      x: padL + i * band + band / 2, y: H - 7, 'text-anchor': 'middle',
      class: 'tick' + (i === highlight ? ' strong' : ''),
    }, lab));
  });

  const wrap = el('div', { class: 'chart-wrap' });
  const tip = el('div', { class: 'chart-tip', hidden: true });
  const show = (i) => {
    hl.setAttribute('x', padL + i * band);
    hl.setAttribute('opacity', 1);
    tip.replaceChildren(...tooltip(i));
    tip.hidden = false;
    const cx = padL + i * band + band / 2;
    const tw = tip.offsetWidth;
    tip.style.left = Math.min(Math.max(cx - tw / 2, 0), W - tw) + 'px';
  };
  const hide = () => { hl.setAttribute('opacity', 0); tip.hidden = true; };
  labels.forEach((_, i) => {
    const hit = svg('rect', { x: padL + i * band, y: 0, width: band, height: H, fill: 'transparent' });
    hit.addEventListener('pointerenter', () => show(i));
    hit.addEventListener('click', () => show(i));
    root.append(hit);
  });
  wrap.addEventListener('pointerleave', hide);
  wrap.append(root, tip);
  return wrap;
}

const tipRow = (swatchCls, label, value) =>
  el('div', { class: 'tip-row' },
    swatchCls ? el('i', { class: 'sw ' + swatchCls }) : null,
    el('span', {}, label),
    el('strong', {}, value));

/* ---------- Resumen anual ---------- */
/** Totales de cada año con algún gasto o ingreso, del más antiguo al más reciente. */
function yearsData() {
  const byYear = new Map();
  for (const t of state.transactions) {
    const y = t.date.slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(t);
  }
  return [...byYear.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([y, list]) => ({ y, ...totals(list) }));
}

/**
 * Medias por año. Solo cuentan los años terminados (el actual, a medias, las bajaría);
 * si todavía no hay ninguno, se usa lo que haya.
 */
function yearAverages(years) {
  const done = years.filter((d) => d.y < todayStr().slice(0, 4));
  const base = done.length ? done : years;
  if (!base.length) return null;
  const avg = (k) => Math.round(base.reduce((a, d) => a + d[k], 0) / base.length);
  const first = base[0].y, last = base[base.length - 1].y;
  return {
    income: avg('income'), expense: avg('expense'), balance: avg('balance'),
    label: base.length === 1 ? `en ${first}` : base.length === 2 ? `${first} y ${last}` : `${first}–${last}`,
  };
}

/**
 * Media anual de cada categoría, con los años terminados. El año en curso no cuenta,
 * porque a medias bajaría la media.
 */
function yearCatAverages() {
  const thisYear = todayStr().slice(0, 4);
  const years = [...new Set(state.transactions.map((t) => t.date.slice(0, 4)))]
    .filter((y) => y < thisYear).sort();
  const sums = { expense: new Map(), income: new Map() };
  for (const t of state.transactions) {
    if (!years.includes(t.date.slice(0, 4))) continue;
    sums[t.type].set(t.category, (sums[t.type].get(t.category) || 0) + t.amount);
  }
  const n = years.length;
  const avgMap = (m) => new Map([...m].map(([k, v]) => [k, Math.round(v / n)]));
  const label = n === 1 ? `de ${years[0]}` : n === 2 ? `de ${years[0]} y ${years[1]}` : `de ${years[0]} a ${years[n - 1]}`;
  return { n, label, cat: { expense: avgMap(sums.expense), income: avgMap(sums.income) } };
}

/** Pestaña Anual: un año concreto o todos juntos. */
function renderYear() {
  const global = view.yearMode === 'global';
  setActive('#yearSeg', 'mode', view.yearMode);
  $('#yearView').hidden = global;
  $('#globalView').hidden = !global;
  if (global) renderGlobal(); else renderOneYear();
}

function renderGlobal() {
  const years = yearsData();
  const { income, expense, balance } = totals(state.transactions);
  const avg = yearAverages(years);
  const best = years.length ? years.reduce((a, d) => (d.balance > a.balance ? d : a)) : null;
  const thisYear = todayStr().slice(0, 4);
  const sign = (v) => (v < 0 ? 'neg' : 'pos');

  $('#globalKpis').replaceChildren(
    el('div', { class: 'kpis four' },
      kpi('Ingresos totales', fmtRound(income), 'pos'),
      kpi('Gastos totales', fmtRound(expense), 'neg'),
      kpi('Ahorro total', fmtRound(balance), sign(balance)),
      kpi('Tasa de ahorro', income > 0 ? pctStr(balance / income) : '—', balance < 0 ? 'neg' : ''),
      kpi('Ingreso medio anual', avg ? fmtRound(avg.income) : '—', '', avg && avg.label),
      kpi('Gasto medio anual', avg ? fmtRound(avg.expense) : '—', '', avg && avg.label),
      kpi('Ahorro medio anual', avg ? fmtRound(avg.balance) : '—', avg && avg.balance < 0 ? 'neg' : '', avg && avg.label),
      kpi('Año con más ahorro', best ? best.y : '—', '', best && fmtRound(best.balance))
    )
  );

  renderGlobalInvest();
  if (!years.length) {
    const empty = () => el('div', { class: 'empty', style: 'padding:16px' }, 'Aún no hay gastos ni ingresos.');
    for (const id of ['#globalChart', '#globalTable', '#globalCats']) $(id).replaceChildren(empty());
    return;
  }

  $('#globalChart').replaceChildren(
    el('div', { class: 'chart-legend' },
      el('span', {}, el('i', { class: 'sw s-income' }), 'Ingresos'),
      el('span', {}, el('i', { class: 'sw s-expense' }), 'Gastos'),
      el('span', {}, el('i', { class: 'sw s-saving' }), 'Ahorro')),
    columnChart({
      labels: years.map((d) => d.y),
      width: ($('#globalChart').clientWidth || 358) - 32,
      height: 220,
      highlight: years.findIndex((d) => d.y === thisYear),
      series: [
        { name: 'Ingresos', values: years.map((d) => d.income), cls: () => 'bar s-income' },
        { name: 'Gastos', values: years.map((d) => d.expense), cls: () => 'bar s-expense' },
        { name: 'Ahorro', values: years.map((d) => d.balance), cls: () => 'bar s-saving' },
      ],
      tooltip: (i) => [
        el('div', { class: 'tip-title' }, years[i].y),
        tipRow('s-income', 'Ingresos', fmt(years[i].income)),
        tipRow('s-expense', 'Gastos', fmt(years[i].expense)),
        tipRow('s-saving', 'Ahorro', fmt(years[i].balance)),
      ],
    }),
    el('p', { class: 'chart-hint' }, 'Toca un año para ver los importes.')
  );

  const amounts = (d) => [
    el('td', { class: 'num' }, fmt(d.income)),
    el('td', { class: 'num' }, fmt(d.expense)),
    el('td', { class: 'num' + (d.balance < 0 ? ' neg' : '') }, fmt(d.balance)),
  ];
  $('#globalTable').replaceChildren(
    el('table', { class: 'data-table' },
      el('thead', {}, el('tr', {}, ['Año', 'Ingresos', 'Gastos', 'Ahorro'].map((c, i) => el('th', { class: i ? 'num' : '' }, c)))),
      el('tbody', {}, years.slice().reverse().map((d) =>
        el('tr', { class: d.y === thisYear ? 'current' : '' },
          el('td', {}, el('button', {
            type: 'button', class: 'year-link', 'aria-label': `Ver el resumen de ${d.y}`,
            onclick: () => { view.month = d.y + view.month.slice(4); view.yearMode = 'year'; playEnter(-1); render(); window.scrollTo(0, 0); },
          }, `${d.y} ›`)),
          amounts(d)))),
      el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), amounts({ income, expense, balance }))))
  );

  // Total de todos los años; la marca es lo que se gasta de media en un año en cada categoría
  const ca = yearCatAverages();
  $('#globalCats').replaceChildren(...categoryBreakdown(state.transactions, 'expense', ca, {
    period: 'todavía', compare: false,
    legend: `Marca = media anual de la categoría (años completos ${ca.label})`,
  }));
}

function renderOneYear() {
  const year = view.month.slice(0, 4);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
  const data = months.map((m) => ({ m, ...totals(txOfMonth(m)) }));
  const yearTx = state.transactions.filter((t) => t.date.startsWith(year));
  const { expense, income, balance } = totals(yearTx);
  const thisYear = todayStr().slice(0, 4);
  const elapsed = year < thisYear ? 12 : year === thisYear ? new Date().getMonth() + 1 : 0;
  const currentIdx = year === thisYear ? new Date().getMonth() : -1;

  const perMonth = (v) => (elapsed ? fmtRound(v / elapsed) : '—');
  const monthsNote = elapsed ? `en ${elapsed} mes${elapsed === 1 ? '' : 'es'}` : null;
  const avg = yearAverages(yearsData());

  $('#yearTitle').textContent = `Resumen ${year}`;
  $('#yearKpis').replaceChildren(
    el('div', { class: 'kpis four' },
      kpi('Ingresos totales', fmtRound(income), 'pos'),
      kpi('Gastos totales', fmtRound(expense), 'neg'),
      kpi('Ahorro', fmtRound(balance), balance < 0 ? 'neg' : 'pos'),
      kpi('Tasa de ahorro', income > 0 ? pctStr(balance / income) : '—', balance < 0 ? 'neg' : ''),
      kpi('Ingreso medio mensual', perMonth(income), '', monthsNote),
      kpi('Gasto medio mensual', perMonth(expense), '', monthsNote),
      kpi('Ahorro medio mensual', perMonth(balance), balance < 0 ? 'neg' : '', monthsNote),
      kpi('Ingreso medio anual', avg ? fmtRound(avg.income) : '—', '', avg && avg.label)
    )
  );

  // Ancho disponible para los gráficos (la tarjeta tiene 16px de padding a cada lado)
  const width = ($('#yearChartMonths').clientWidth || 358) - 32;

  // 1) Ingresos y gastos por mes
  $('#yearChartMonths').replaceChildren(
    el('div', { class: 'chart-legend' },
      el('span', {}, el('i', { class: 'sw s-income' }), 'Ingresos'),
      el('span', {}, el('i', { class: 'sw s-expense' }), 'Gastos')),
    columnChart({
      labels: MONTHS_SHORT.map((m) => m.charAt(0)),
      width,
      highlight: currentIdx,
      series: [
        { name: 'Ingresos', values: data.map((d) => d.income), cls: () => 'bar s-income' },
        { name: 'Gastos', values: data.map((d) => d.expense), cls: () => 'bar s-expense' },
      ],
      tooltip: (i) => [
        el('div', { class: 'tip-title' }, monthLabel(months[i])),
        tipRow('s-income', 'Ingresos', fmt(data[i].income)),
        tipRow('s-expense', 'Gastos', fmt(data[i].expense)),
        tipRow(null, 'Ahorro', fmt(data[i].balance)),
      ],
    }),
    el('p', { class: 'chart-hint' }, 'Toca un mes para ver los importes.')
  );

  // 2) Ahorro mensual (positivo / negativo)
  $('#yearChartSavings').replaceChildren(
    el('p', { class: 'chart-sub' }, 'Ingresos menos gastos de cada mes'),
    columnChart({
      labels: MONTHS_SHORT.map((m) => m.charAt(0)),
      width,
      height: 170,
      highlight: currentIdx,
      series: [{
        name: 'Ahorro',
        values: data.map((d) => d.balance),
        cls: (v) => 'bar ' + (v >= 0 ? 'd-pos' : 'd-neg'),
      }],
      tooltip: (i) => [
        el('div', { class: 'tip-title' }, monthLabel(months[i])),
        tipRow(data[i].balance >= 0 ? 'd-pos' : 'd-neg', data[i].balance >= 0 ? 'Ahorro' : 'Déficit', fmt(data[i].balance)),
      ],
    })
  );

  // 3) Ingresos y gastos por categoría en el año (barras horizontales)
  // Total del año y, debajo, lo que sale al mes en ese año (sin comparar con otros años)
  const noAvg = { n: 0, cat: { expense: new Map(), income: new Map() } };
  const catOpts = { period: `en ${year}`, perMonth: elapsed, compare: false };
  $('#yearCats').replaceChildren(...categoryBreakdown(yearTx, 'expense', noAvg, catOpts));
  $('#yearIncomeCats').replaceChildren(...categoryBreakdown(yearTx, 'income', noAvg, catOpts));

  // 4) Tabla por mes (los mismos datos de los gráficos, en texto)
  const tr = (cells, tag = 'td') => el('tr', {}, cells.map((c, i) => el(tag, { class: i ? 'num' : '' }, c)));
  $('#yearTable').replaceChildren(
    el('table', { class: 'data-table' },
      el('thead', {}, tr(['Mes', 'Ingresos', 'Gastos', 'Ahorro'], 'th')),
      el('tbody', {}, data.map((d, i) =>
        el('tr', { class: (d.income || d.expense ? '' : 'muted') + (i === currentIdx ? ' current' : '') },
          el('td', {}, MONTHS_SHORT[i]),
          el('td', { class: 'num' }, fmt(d.income)),
          el('td', { class: 'num' }, fmt(d.expense)),
          el('td', { class: 'num' + (d.balance < 0 ? ' neg' : '') }, fmt(d.balance))))),
      el('tfoot', {}, el('tr', {},
        el('td', {}, 'Total'),
        el('td', { class: 'num' }, fmt(income)),
        el('td', { class: 'num' }, fmt(expense)),
        el('td', { class: 'num' + (balance < 0 ? ' neg' : '') }, fmt(balance)))))
  );

  // 5) Inversiones
  const yBuys = buys().filter((b) => b.date.startsWith(year));
  const ySells = sells().filter((s) => s.date.startsWith(year)).map(sellDetails);
  const invested = yBuys.reduce((a, b) => a + buyCost(b), 0);
  const proceeds = ySells.reduce((a, d) => a + d.proceeds, 0);
  const pnl = ySells.reduce((a, d) => a + d.pnl, 0);
  const pf = portfolio();
  const pfCost = pf.reduce((a, g) => a + g.cost, 0);
  $('#yearInvest').replaceChildren(
    el('div', { class: 'kpis' },
      kpi(`Invertido en ${year}`, fmt(invested), '', `${yBuys.length} compra${yBuys.length === 1 ? '' : 's'}`),
      kpi(`Vendido en ${year}`, fmt(proceeds), '', `${ySells.length} venta${ySells.length === 1 ? '' : 's'}`),
      kpi('Beneficio / pérdida', ySells.length ? fmtSigned(pnl) : '—', pnl < 0 ? 'neg' : pnl > 0 ? 'pos' : '',
        'ya incluido en Ingresos'),
      kpi('Cartera actual', fmt(pfCost), '', 'a precio de compra')
    ),
    portfolioList(pf)
  );
}

/** "Lo que tienes ahora": cada inversión abierta, a precio de compra. */
function portfolioList(pf) {
  if (!pf.length) return ''; // con null, replaceChildren escribiría «null»
  return el('div', { class: 'portfolio' },
    el('div', { class: 'portfolio-title' }, 'Lo que tienes ahora'),
    pf.map((g) =>
      el('div', { class: 'top-row' },
        assetIcon(g),
        el('span', { class: 'tx-main' },
          el('div', { class: 'tx-title' }, g.name),
          el('div', { class: 'tx-note' }, (g.symbol ? g.symbol + ' · ' : '') + (g.qty > 0
            ? `${fmtQty(g.qty)} · precio medio ${fmt(Math.round(g.cost / g.qty))}` + (g.contribs ? ` · y ${g.contribs} ${g.contribs === 1 ? 'aportación' : 'aportaciones'}` : '')
            : `${g.contribs} ${g.contribs === 1 ? 'aportación' : 'aportaciones'} (sin participaciones)`))),
        el('span', { class: 'tx-amount' }, fmt(g.cost)))));
}

/** Global: todas las inversiones desde el principio, por año y lo que queda en cartera. */
function renderGlobalInvest() {
  const box = $('#globalInvest');
  if (!state.investments.length) {
    box.replaceChildren(el('div', { class: 'empty', style: 'padding:16px' }, 'Aún no hay inversiones.'));
    return;
  }
  const all = invMonthTotals(state.investments);
  const nBuys = buys().length;
  const pf = portfolio();
  const pfCost = pf.reduce((a, g) => a + g.cost, 0);
  const years = [...new Set(state.investments.map((o) => o.date.slice(0, 4)))].sort().reverse();
  const thisYear = todayStr().slice(0, 4);
  const cells = (t) => [
    el('td', { class: 'num' }, fmt(t.bought)),
    el('td', { class: 'num' }, fmt(t.sold)),
    el('td', { class: 'num' + (t.pnl < 0 ? ' neg' : t.pnl > 0 ? ' pos' : '') }, t.nSells ? fmtSigned(t.pnl) : '—'),
  ];
  box.replaceChildren(
    el('div', { class: 'kpis' },
      kpi('Invertido en total', fmt(all.bought), '', `${nBuys} ${nBuys === 1 ? 'compra o aportación' : 'compras o aportaciones'}`),
      kpi('Vendido en total', fmt(all.sold), '', `${all.nSells} ${all.nSells === 1 ? 'venta' : 'ventas'}`),
      kpi('Beneficio / pérdida', all.nSells ? fmtSigned(all.pnl) : '—', all.pnl < 0 ? 'neg' : all.pnl > 0 ? 'pos' : '', 'ya incluido en Ingresos'),
      kpi('Cartera actual', fmt(pfCost), '', 'a precio de compra')),
    el('table', { class: 'data-table invest-table' },
      el('thead', {}, el('tr', {}, ['Año', 'Invertido', 'Vendido', 'Resultado'].map((c, i) => el('th', { class: i ? 'num' : '' }, c)))),
      el('tbody', {}, years.map((y) => el('tr', { class: y === thisYear ? 'current' : '' },
        el('td', {}, y), cells(invMonthTotals(state.investments.filter((o) => o.date.startsWith(y))))))),
      years.length > 1 ? el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), cells(all))) : null),
    portfolioList(pf));
}

function renderSettings() {
  const budgetInput = $('#budgetInput');
  if (document.activeElement !== budgetInput) {
    budgetInput.value = state.settings.budget ? centsToInput(state.settings.budget) : '';
  }
  $('#currencySelect').value = state.settings.currency;
  $('#lockBtn .set-text').textContent = cloudMode() ? 'Bloquear la app' : 'Cerrar sesión y cambiar de perfil';
  renderSyncStatus();
  renderPayStatus();
  renderSecurityRow();
  renderColorsRow();
  if (!$('#colorsBackdrop').hidden) renderColors(); // puede haber cambiado en otro dispositivo
  $('#dataNote').textContent = (cloudMode()
    ? 'Tus datos se guardan en este dispositivo y en tu cuenta de la nube.'
    : 'Los datos se guardan solo en este dispositivo.') +
    (profile ? ` Las copias y el borrado son solo del perfil de ${profile.name}.` : '');
  if (profile) {
    $('#profileCurrent').replaceChildren(avatar(profile), el('span', { class: 'profile-main' },
      el('span', { class: 'tx-title' }, profile.name), el('span', { class: 'tx-note' }, 'Perfil activo')));
  }
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  $('#installHint').hidden = standalone || DEVICE === 'dispositivo'; // las instrucciones son las de Safari en iPhone y iPad
  const lastCopy = profile && backupInfo().last;
  $('#lastBackup').textContent = lastCopy ? shortDate(dateToStr(new Date(lastCopy))) : 'Ninguna';
  const n = state.transactions.length;
  const m = state.investments.length;
  const f = state.recurring.length;
  $('#statsFootnote').textContent =
    `${n} movimiento${n === 1 ? '' : 's'}, ${m} operaci${m === 1 ? 'ón' : 'ones'} de inversión y ${f} fijo${f === 1 ? '' : 's'} guardados.`;
}

/* ---------- Pestaña Fijos ---------- */
function ruleRow(r) {
  let icon, title, sub;
  const when = `Día ${r.day}`;
  if (r.kind === 'investment') {
    icon = assetIcon(r);
    title = r.name;
    const price = rulePrice(r);
    sub = r.amountOnly ? `${when} · aportación mensual` : `${when} · ≈ ${fmtApproxQty(r.amount / price)} a ${fmt(price)}`;
  } else {
    const cat = catById(r.category);
    icon = el('span', { class: 'cat-icon', style: `background:${cat.color}26` }, cat.icon);
    title = r.note || cat.name;
    sub = (r.note ? `${cat.name} · ${when}` : when) + ruleShareLabel(r);
  }
  const status = r.active
    ? `Próximo: ${compactDay(ruleNextDate(r))}`
    : 'Pausado';
  return el('button', {
    class: 'tx' + (r.active ? '' : ' paused') + flashCls(r.id), style: flashStyle(r.id),
    type: 'button',
    onclick: () => openRuleSheet(r),
  },
    icon,
    el('span', { class: 'tx-main' }, el('div', { class: 'tx-title' }, title), el('div', { class: 'tx-note' }, sub)),
    el('span', { class: 'tx-amount stacked' },
      el('span', { class: r.kind === 'income' ? 'pos' : '' }, (r.kind === 'income' ? '+' : r.kind === 'expense' ? '−' : '') + fmt(r.amount)),
      el('small', { class: 'rule-status' }, status))
  );
}

function renderFixed() {
  const sum = (kind) => state.recurring.filter((r) => r.active && r.kind === kind).reduce((a, r) => a + r.amount, 0);
  const inc = sum('income'), exp = sum('expense'), inv = sum('investment');
  $('#fixedSummary').replaceChildren(
    el('div', { class: 'kpis three fixed-kpis' },
      el('div', {}, el('small', {}, 'Ingresos fijos'), el('strong', { class: 'pos' }, fmt(inc))),
      el('div', {}, el('small', {}, 'Gastos fijos'), el('strong', { class: 'neg' }, fmt(exp))),
      el('div', {}, el('small', {}, 'Inversión'), el('strong', {}, fmt(inv))))
  );

  const box = $('#fixedLists');
  if (!state.recurring.length) {
    box.replaceChildren(
      emptyState(['me'], 'repeat', 'Aún no tienes fijos', 'Pulsa + y activa «Repetir» en tu nómina, el alquiler o una suscripción. Se apuntarán solos cada mes.')
    );
    return;
  }
  const order = (a, b) => (b.active - a.active) || a.day - b.day || b.amount - a.amount;
  const sections = [
    ['income', 'Ingresos fijos'],
    ['expense', 'Gastos fijos'],
    ['investment', 'Inversiones periódicas'],
  ];
  box.replaceChildren(
    ...sections.flatMap(([kind, label]) => {
      const rules = state.recurring.filter((r) => r.kind === kind).sort(order);
      if (!rules.length) return [];
      return [el('div', { class: 'fixed-group ' + kind },
        el('div', { class: 'day-header' }, el('span', {}, label), el('span', {}, `${fmt(sum(kind))} al mes`)),
        el('div', { class: 'day-group' }, rules.map(ruleRow)))];
    })
  );
  const pending = buys().filter((b) => b.pending).length;
  if (pending) {
    box.append(el('p', { class: 'inv-note' },
      `Tienes ${pending} compra${pending === 1 ? '' : 's'} automática${pending === 1 ? '' : 's'} con el precio por confirmar (⏳ en Movimientos). ` +
      'Abre cada una y pon el precio real: la cantidad se recalcula para mantener el importe.'));
  }
}

/* ---------- Hoja de añadir / editar ---------- */
function defaultDate() {
  const today = todayStr();
  return today.startsWith(view.month) ? today : view.month + '-01';
}

function setActive(container, attr, value) {
  $$(`${container} button`).forEach((b) => b.classList.toggle('active', b.dataset[attr] === value));
}

function setFormType(type) {
  view.formType = type;
  setActive('#typeSeg', 'type', type);
  const isInv = type === 'investment';
  $('#simplePanel').hidden = isInv;
  $('#amountPanel').hidden = isInv;
  $('#invPanel').hidden = !isInv;
  $('#formError').hidden = true;
  view.catsOpen = false;
  if (isInv) {
    renderInvForm();
    updateQuickUI();
    return;
  }
  updateRepeatUI();
  if (!pickableCats(type, view.formCat).some((c) => c.id === view.formCat)) {
    view.formCat = catsByUse(type)[0].id;
    view.catPicked = false;
    dropChipNote();
  }
  renderCatGrid();
  updateQuickUI();
}

/**
 * Columnas de la rejilla de categorías para que todas las filas queden completas:
 * el mayor divisor del número de categorías que deje botones de al menos 64 px.
 */
function catColumns(n) {
  const avail = (roomy.matches ? 520 : Math.min(window.innerWidth, 640)) - 32; // ancho útil de la hoja (el de styles.css)
  for (let c = n; c > 1; c--) {
    if (n % c === 0 && (avail - 8 * (c - 1)) / c >= 64) return c;
  }
  return 0;
}

/** Una nota elegida de los botones es de su categoría: al cambiar, se quita (la escrita a mano no). */
function dropChipNote() {
  const input = $('#noteInput');
  if (view.noteFromChip && input.value === view.noteFromChip) input.value = '';
  view.noteFromChip = '';
}

function renderCatGrid() {
  const grid = $('#catGrid');
  const all = catsByUse(view.formType, view.formCat);
  // En el formulario rápido, solo las más usadas y "Más" (dos filas de 4)
  const short = isQuick() && !view.catsOpen && all.length > 8;
  const cats = short ? quickCats(all) : all;
  const cols = short ? 4 : catColumns(CATEGORIES[view.formType].length);
  grid.style.gridTemplateColumns = cols ? `repeat(${cols}, minmax(0, 1fr))` : '';
  grid.classList.toggle('wide', cols > 0 && cols <= 3); // pocas columnas: botones en horizontal
  grid.classList.toggle('compact', isQuick());
  grid.replaceChildren(
    ...cats.map((c) =>
      el('button', {
        type: 'button',
        class: 'cat-btn' + (c.id === view.formCat ? ' active' : '') + (c.name.length > 12 ? ' long' : ''),
        style: `--k:${c.color}`,
        'aria-pressed': String(c.id === view.formCat),
        disabled: view.readOnly,
        onclick: () => {
          if (isQuick() && c.id !== view.formCat) dropChipNote();
          view.formCat = c.id;
          view.catPicked = true;
          view.catsOpen = false;
          renderCatGrid();
          updateQuickUI();
        },
      },
        el('span', { class: 'cat-icon' }, c.icon),
        el('span', {}, c.name))
    ),
    ...(short
      ? [el('button', {
          type: 'button', class: 'cat-btn more', 'aria-label': 'Ver todas las categorías',
          onclick: () => { view.catsOpen = true; renderCatGrid(); updateQuickUI(); $('#txForm').scrollTop = 0; },
        }, el('span', { class: 'cat-icon', 'aria-hidden': 'true' }, '⋯'), el('span', {}, 'Más'))]
      : [])
  );
}

/* ---------- Formulario rápido (gastos e ingresos) ----------
 * Todo cabe en una pantalla: importe con teclado propio, frecuentes, las categorías
 * más usadas y una fila con fecha, compartir y repetir.
 * También sirve para los fijos; solo las inversiones usan el formulario completo.
 */
const coarsePointer = matchMedia('(pointer: coarse)').matches; // pantalla táctil

function isQuick() {
  return view.formType !== 'investment' && !view.readOnly && !view.editingInvId;
}

/**
 * Cuánto pesa un uso según lo reciente que sea: hoy 1, hace 2 meses la mitad, hace 4 un cuarto…
 * Así lo que se deja de usar va bajando solo y lo nuevo sube enseguida.
 */
const USE_HALF_LIFE = 60; // días
function useWeight(ds) {
  const days = Math.max(0, (Date.now() - strToDate(ds).getTime()) / 86400000);
  return Math.pow(0.5, days / USE_HALF_LIFE);
}

/** Lo apuntado a mano de un tipo (sin lo automático: fijos y ventas de inversiones). */
const manualTx = (type) => state.transactions.filter((t) => t.type === type && !t.investmentId && !t.recurringId);

/** Categorías de más a menos usada; si empatan, en su orden de siempre. */
function catsByUse(type, current) {
  const use = new Map();
  for (const t of manualTx(type)) use.set(t.category, (use.get(t.category) || 0) + useWeight(t.date));
  return pickableCats(type, current)
    .map((c, i) => ({ c, i, n: use.get(c.id) || 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.c);
}

/** Las 7 más usadas. La elegida sale siempre: si no es de las 7, ocupa el último sitio. */
function quickCats(all) {
  const top = all.slice(0, 7);
  if (!top.some((c) => c.id === view.formCat)) {
    const cur = all.find((c) => c.id === view.formCat);
    if (cur) top[6] = cur;
  }
  return top;
}

/** Notas más usadas de la categoría elegida. Lo que ya es un fijo no hace falta: se apunta solo. */
function frequentNotes() {
  const fixed = new Set(state.recurring.filter((r) => r.active && r.note).map((r) => fold(r.note.trim())));
  const map = new Map();
  for (const t of manualTx(view.formType)) {
    const note = t.note.trim();
    const key = fold(note);
    if (!note || t.category !== view.formCat || fixed.has(key)) continue;
    const s = map.get(key) || { note, category: t.category, use: 0, last: '' };
    s.use += useWeight(t.date);
    if (t.date >= s.last) { s.last = t.date; s.note = note; } // se escribe como la última vez
    map.set(key, s);
  }
  return [...map.values()].sort((a, b) => b.use - a.use || b.last.localeCompare(a.last)).slice(0, 10);
}

/**
 * Fila bajo la nota: las más usadas de la categoría elegida o, mientras se escribe, todo lo
 * que se haya puesto alguna vez y empiece así. Siempre en el mismo sitio, sin mover nada.
 */
function renderFrequent() {
  const row = $('#freqRow');
  const input = $('#noteInput');
  const typing = document.activeElement === input && !!input.value.trim();
  row.hidden = !isQuick();
  if (row.hidden) return;
  const list = typing ? noteSuggestions(input.value, view.formType, view.formCat, view.catPicked) : frequentNotes();
  const note = fold(input.value.trim());
  const mode = typing ? 'typing' : view.formCat;
  const x = row.dataset.mode === mode ? row.scrollLeft : 0; // al cambiar de categoría, desde el principio
  row.dataset.mode = mode;
  if (!list.length) {
    row.replaceChildren(el('span', { class: 'freq-empty' },
      typing ? 'Nota nueva' : `Aquí saldrán tus notas de ${catById(view.formCat).name}`));
    return;
  }
  row.replaceChildren(...list.map((s) => {
    const cat = catById(s.category);
    const on = !typing && fold(s.note) === note && s.category === view.formCat;
    return el('button', {
      type: 'button', class: 'note-chip' + (on ? ' active' : ''), 'aria-pressed': String(on), 'aria-label': `${s.note}, ${cat.name}`,
      onclick: () => {
        input.value = on ? '' : s.note;
        view.noteFromChip = input.value;
        view.formCat = s.category;
        input.blur();
        renderCatGrid();
        updateQuickUI();
      },
    }, typing ? el('span', { 'aria-hidden': 'true' }, cat.icon) : null, s.note);
  }));
  row.scrollLeft = x;
}

/** Con el dedo ya se desplaza sola; esto permite arrastrarla también con el ratón. */
function dragToScroll(row) {
  let from = null, moved = false;
  row.addEventListener('pointerdown', (e) => {
    moved = false;
    if (e.pointerType === 'mouse' && e.button === 0) from = { x: e.clientX, left: row.scrollLeft };
  });
  window.addEventListener('pointermove', (e) => {
    if (!from) return;
    if (Math.abs(e.clientX - from.x) > 4) moved = true;
    if (moved) row.scrollLeft = from.left - (e.clientX - from.x);
  });
  window.addEventListener('pointerup', () => { from = null; });
  row.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  row.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || row.scrollWidth <= row.clientWidth) return;
    e.preventDefault();
    row.scrollLeft += e.deltaY;
  }, { passive: false });
}

/** "dic 2026" */
const shortMonth = (ym) => (isMonth(ym) ? `${MONTHS_SHORT[Number(ym.slice(5)) - 1].toLowerCase()} ${ym.slice(0, 4)}` : '…');

/** Qué va a pasar al guardar un fijo, en una línea. */
function ruleSummary() {
  if (view.editingRuleId) return 'Cambia lo próximo, no lo ya apuntado';
  const day = parseInt($('#repeatDay').value, 10) || 1;
  const start = $('#repeatStart').value;
  if (!isMonth(start)) return `El día ${day} de cada mes`;
  const due = dueDates({ day, start, lastMonth: '' });
  if (!due.length) return `El primero, el ${shortDate(ruleDate({ day }, start))}`;
  if (due.length === 1) return `Ahora se apunta el de ${monthName(due[0].slice(0, 7)).toLowerCase()}; luego, solo`;
  return `Ahora se apuntan ${due.length}, desde ${shortMonth(due[0].slice(0, 7))}`;
}

/** El color de la categoría, oscurecido lo justo para que el texto blanco se lea bien encima. */
function heroColor(hex) {
  let rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = () => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  while (1.05 / (light() + 0.05) < 5) rgb = rgb.map((v) => v * 0.97);
  return `rgb(${rgb.map(Math.round).join(', ')})`;
}

/** Cabecera del formulario: color e icono de la categoría elegida (o los del perfil en inversiones). */
function updateHero() {
  const inv = view.formType === 'investment';
  const cat = catById(view.formCat);
  const form = $('#txForm'), art = $('#heroArt');
  if (inv) form.style.removeProperty('--cat');
  else form.style.setProperty('--cat', heroColor(cat.color));
  const icon = inv ? '📈' : cat.icon;
  if (art.textContent !== icon) art.replaceChildren(el('span', {}, icon)); // el nuevo entra con su animación
}

/** El campo del importe mide lo que su número: así el € va siempre pegado. */
function fitAmount() {
  const v = $('#amountInput').value;
  const fit = $('#amountFit'), before = fit.dataset.v || '';
  fit.dataset.v = v;
  fit.classList.toggle('blank', !v);
  const added = v.length === before.length + 1 && v.startsWith(before); // solo salta la cifra recién tecleada
  fit.replaceChildren(...(added ? [v.slice(0, -1), el('span', { class: 'digit-in' }, v.slice(-1))] : [v || '0']));
  $('#amountPanel').classList.toggle('long', v.length > 8);
}

/** Botón de la fila rápida: icono de línea y texto. */
const chipLabel = (node, icon, text) => node.replaceChildren(lineIcon(icon), el('span', {}, text));

/** Pone el formulario en modo rápido o completo y refresca la fila de botones. */
function updateQuickUI() {
  const quick = isQuick();
  const form = $('#txForm');
  form.classList.toggle('quick', quick);
  form.classList.toggle('cats-open', quick && !!view.catsOpen);
  // La nota es el mismo campo en los dos formularios: en el rápido va justo debajo del importe
  const noteCard = $('#noteCard'), slot = $('#quickNoteSlot');
  if (quick && noteCard.parentNode !== slot) slot.append(noteCard);
  else if (!quick && noteCard.parentNode === slot) $('#shareCard').before(noteCard);
  $('#noteInput').placeholder = quick ? 'Añade una nota' : 'Opcional';
  updateHero();
  fitAmount();
  $('#numpad').hidden = !quick;
  // El calendario del día y el de los meses se abren en el sitio del teclado numérico
  const picks = $('#numpadPick'), dayPanel = $('#dayPanel'), startPanel = $('#startPanel');
  if (quick && dayPanel.parentNode !== picks) picks.append(dayPanel, startPanel);
  else if (!quick && dayPanel.parentNode === picks) { $('#repeatDayRow').after(dayPanel); $('#repeatStartRow').after(startPanel); }
  const canSplit = quick && isSharing();
  if (openPicker === 'split' && !canSplit) openPicker = null;
  $('#numpadKeys').hidden = quick && (openPicker === 'split' || (isRuleForm() && !!openPicker));
  $('#quickSplit').hidden = !canSplit;
  $('#splitPanel').hidden = openPicker !== 'split';
  renderSplit();
  $('#quickRow').hidden = !quick;
  const amount = $('#amountInput');
  amount.inputMode = quick ? 'none' : 'decimal'; // con teclado propio no hace falta el de iOS
  $('#amountFit').classList.toggle('fresh', quick && !!view.amountFresh && !!amount.value);
  renderFrequent();
  if (!quick) return;

  // Al repetir cada mes, el botón de la fecha deja paso al día y al mes de inicio
  const rule = isRuleForm();
  $('#quickDateChip').hidden = rule;
  for (const [id, which, text] of [
    ['#quickDay', 'day', `Día ${$('#repeatDay').value}`],
    ['#quickStart', 'start', `Desde ${shortMonth($('#repeatStart').value).replace(' ' + todayStr().slice(0, 4), '').replace(' 20', ' ’')}`],
  ]) {
    $(id).hidden = !rule;
    $(id).textContent = text;
    $(id).classList.toggle('active', openPicker === which);
    $(id).setAttribute('aria-expanded', String(openPicker === which));
  }
  const active = $('#quickActive');
  active.hidden = !view.editingRuleId;
  active.textContent = $('#ruleActive').checked ? '▶︎ Activo' : '⏸ Pausado';
  active.setAttribute('aria-pressed', String($('#ruleActive').checked));
  chipLabel($('#quickRepeat'), 'repeat', rule ? 'Mensual' : 'Repetir');
  $('#quickRepeat').classList.toggle('active', rule);
  $('#quickRepeat').setAttribute('aria-pressed', String(rule));

  const ds = $('#dateInput').value;
  $('#quickDate').value = ds;
  chipLabel($('#quickDateLabel'), 'calendar', isDate(ds) ? (ds.slice(0, 4) === todayStr().slice(0, 4) ? compactDay(ds) : shortDate(ds)) : 'Fecha');
  $('#quickDateChip').classList.toggle('active', ds !== todayStr());
  const share = $('#quickShare');
  share.hidden = $('#shareCard').hidden;
  share.classList.toggle('active', $('#shareToggle').checked);
  share.setAttribute('aria-pressed', String($('#shareToggle').checked));
  $('#quickRepeat').hidden = $('#repeatToggleRow').hidden || $('#repeatCard').hidden;
  updateSharedLook();
}

/** Tecla del teclado propio: cifras, coma o borrar. */
function pressNumKey(k) {
  const input = $('#amountInput');
  let v = input.value;
  if (k === 'del') v = view.amountFresh ? '' : v.slice(0, -1);
  else {
    if (view.amountFresh) v = ''; // al editar, la primera cifra sustituye al importe
    if (k === ',') { if (!v.includes(',')) v = (v || '0') + ','; }
    else if (v === '0') v = k;
    else if (v.includes(',') ? v.split(',')[1].length < 2 : v.length < 7) v += k;
  }
  view.amountFresh = false;
  input.value = v;
  input.dispatchEvent(new Event('input'));
}

function buildNumpad() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'];
  $('#numpadKeys').replaceChildren(...keys.map((k) =>
    el('button', {
      type: 'button', class: 'num-key' + (k === 'del' ? ' del' : ''), 'aria-label': k === 'del' ? 'Borrar' : k === ',' ? 'Coma' : k,
    }, k === 'del' ? lineIcon('backspace') : k)));
  $$('#numpadKeys .num-key').forEach((b, i) => quickTap(b, () => pressNumKey(keys[i])));
}

function renderInvForm() {
  setActive('#opSeg', 'op', view.invOp);
  setActive('#assetSeg', 'asset', view.invAsset);
  $('#opSeg').hidden = !!view.editingInvId;
  $('#buyPanel').hidden = view.invOp !== 'buy';
  $('#sellPanel').hidden = view.invOp !== 'sell';
  if (view.invOp === 'buy') { updatePickUI(); updateBuyTotal(); }
  else { closeSuggest(); renderLotList(); updateSellPreview(); }
  updateRepeatUI();
}

/* ---------- Repetir cada mes ---------- */
/** ¿Lo que se está rellenando es un fijo? (las ventas y lo ya guardado no pueden serlo) */
/** Inversión en la que solo cuenta el importe: las aportaciones mensuales (y sus compras). */
function isAmountOnlyForm() {
  if (view.formType !== 'investment' || view.invOp !== 'buy') return false;
  if (view.editingInvId) { const b = invById(view.editingInvId); return !!(b && b.amountOnly); }
  return isRuleForm() && view.ruleAmountOnly !== false;
}

function isRuleForm() {
  if (view.editingRuleId) return true;
  if (!view.ruleMode || view.editingId || view.editingInvId || view.editingSharedId) return false;
  return !(view.formType === 'investment' && view.invOp === 'sell');
}

/** ¿Lo que se está rellenando es (o va a ser) compartido? */
const isSharing = () => !!view.editingSharedId || (!$('#shareCard').hidden && $('#shareToggle').checked);
/** ¿Pagó yo? En un gasto nuevo, siempre. */
function iPaidForm() {
  const item = view.editingSharedId && sharedById(view.editingSharedId);
  return !item || item.from === profile.id;
}
/** Mi % en el formulario (view.sharePct es el de quien no ha pagado). */
const myFormPct = () => (iPaidForm() ? 100 - view.sharePct : view.sharePct);

/** Botón y panel del porcentaje. Solo cambia valores: el deslizador no se vuelve a crear mientras se arrastra. */
function renderSplit() {
  if (!profile) return;
  const mine = myFormPct(), other = partnerOf();
  const chip = $('#quickSplit');
  chip.textContent = `${mine}/${100 - mine}${isRuleForm() ? '' : ' %'}`;
  chip.setAttribute('aria-label', `Reparto: tú ${mine} %, ${other.name} ${100 - mine} %. Cambiar`);
  chip.classList.toggle('active', openPicker === 'split' || mine !== HALF);
  chip.setAttribute('aria-expanded', String(openPicker === 'split'));
  if ($('#splitPanel').hidden) return;
  const amount = parseAmount($('#amountInput').value);
  const parts = amount > 0 ? splitBy(amount, view.sharePct) : null;
  const money = (me) => (parts ? fmt(me === iPaidForm() ? parts.mine : parts.partner) : '');
  $('#splitMine').replaceChildren(el('span', {}, `${profile.emoji} Tú`), el('strong', {}, `${mine} %`), el('small', {}, money(true)));
  $('#splitOther').replaceChildren(el('span', {}, `${other.emoji} ${other.name}`), el('strong', {}, `${100 - mine} %`), el('small', {}, money(false)));
  const range = $('#splitRange');
  if (Number(range.value) !== mine) range.value = String(mine);
  range.setAttribute('aria-valuetext', `Tú ${mine} %, ${other.name} ${100 - mine} %`);
  $$('#splitPresets button').forEach((b) => b.classList.toggle('active', Number(b.dataset.pct) === mine));
}
function setMyPct(mine) {
  const m = Math.min(99, Math.max(1, Math.round(mine)));
  view.sharePct = iPaidForm() ? 100 - m : m;
  updateSharedLook();
}

/** Un gasto compartido se distingue a simple vista: colores de los dos, título y reparto en Guardar. */
function updateSharedLook() {
  const editing = !!view.editingSharedId;
  const on = isSharing();
  $('#txForm').classList.toggle('is-shared', on);
  if (!profile) return;
  const other = partnerOf();
  const title = $('#sheetTitle');
  if (!view.editingId && !view.editingInvId && !editing) {
    title.textContent = view.editingRuleId ? 'Editar fijo' : isRuleForm() ? (on ? 'Fijo compartido' : 'Nuevo fijo') : on ? `${view.sharePct === HALF ? 'A medias' : 'Compartido'} con ${other.name}` : { expense: 'Nuevo gasto', income: 'Nuevo ingreso', investment: 'Nueva inversión' }[view.formType];
  }
  // En un fijo compartido hay cinco botones: textos cortos para que quepan
  const tight = on && isRuleForm();
  $('#quickRow').classList.toggle('tight', tight);
  $('#quickRow').classList.toggle('crowd', on || isRuleForm());
  chipLabel($('#quickShare'), 'people', on ? `${tight ? '' : 'Con '}${other.name}` : 'Compartir');
  const base = $('#saveBtn').textContent;
  const rule = isRuleForm();
  if (!on) {
    $('#numpadSave').replaceChildren(...(rule ? [el('span', {}, 'Guardar fijo'), el('small', {}, ruleSummary())] : [base]));
    return;
  }
  const amount = parseAmount($('#amountInput').value);
  renderSplit();
  let parts = view.sharePct === HALF ? 'La mitad cada uno' : `Tú ${myFormPct()} %  ·  ${other.name} ${100 - myFormPct()} %`;
  if (amount > 0) {
    const { mine, partner } = splitBy(amount, view.sharePct);
    const iPaid = iPaidForm();
    parts = `${profile.emoji} Tú ${fmt(iPaid ? mine : partner)}  ·  ${other.emoji} ${other.name} ${fmt(iPaid ? partner : mine)}`;
  }
  $('#numpadSave').replaceChildren(
    el('span', {}, editing ? base : rule ? 'Guardar fijo compartido' : 'Guardar y compartir'),
    el('small', {}, parts));
}

function updateShareUI() {
  refreshShareHint();
  updateSharedLook();
}

function refreshShareHint() {
  const can = !!profile && view.formType === 'expense' && !view.editingId && !view.editingInvId && !view.editingSharedId;
  $('#shareCard').hidden = !can;
  const hint = $('#shareHint');
  if (!can) { hint.hidden = true; return; }
  const other = partnerOf();
  $('#shareLabel').textContent = `👥 Compartir con ${other.name}`;
  const on = $('#shareToggle').checked;
  hint.hidden = !on || isQuick(); // en el rápido, el reparto va en el botón Guardar
  if (hint.hidden) return;
  const amount = parseAmount($('#amountInput').value);
  const split = amount > 0 ? splitBy(amount, view.sharePct) : null;
  const parts = split ? `tú ${fmt(split.mine)} y ${other.name} ${fmt(split.partner)}` : view.sharePct === HALF ? 'la mitad cada uno' : `tú ${myFormPct()} % y ${other.name} ${100 - myFormPct()} %`;
  const rs = view.editingRuleId && ruleById(view.editingRuleId) && sharedById(ruleById(view.editingRuleId).shareId);
  hint.textContent = rs && rs.status === 'accepted'
    ? `Fijo compartido (${parts}). Si cambias el importe, el reparto, la categoría, el día o la nota, ${other.name} tendrá que aceptar el cambio; hasta entonces se apunta como estaba.`
    : isRuleForm()
    ? `Cada mes se divide (${parts}). ${other.name} tendrá que aceptar este fijo una vez; después su parte se le apunta sola.`
    : `Se divide: ${parts}. ${other.name} recibirá una notificación para aceptarlo o rechazarlo; si lo rechaza, se te apunta entero.`;
}

function updateRepeatUI() {
  updateShareUI();
  const canToggle = !view.editingId && !view.editingInvId && !view.editingRuleId && !view.editingSharedId &&
    !(view.formType === 'investment' && view.invOp === 'sell');
  const rule = isRuleForm();
  $('#repeatCard').hidden = !canToggle && !view.editingRuleId;
  $('#repeatToggleRow').hidden = !canToggle;
  $('#repeatDayRow').hidden = !rule;
  $('#repeatStartRow').hidden = !rule;
  $('#ruleActiveRow').hidden = !view.editingRuleId;
  $('#dateCard').hidden = rule;
  renderRepeatPickers();
  updateSharedLook();

  // Inversión periódica: importe fijo cada mes en lugar de cantidad
  const invRule = rule && view.formType === 'investment';
  const onlyAmount = isAmountOnlyForm();
  $('#invAmountRow').hidden = !invRule && !onlyAmount;
  $('#invAmountLabel').textContent = invRule ? 'Importe cada mes' : 'Importe aportado';
  $('#qtyRow').hidden = invRule || onlyAmount;
  $('#priceRow').hidden = onlyAmount;
  $('#buyTotalRow').hidden = onlyAmount;
  $('#priceLabel').textContent = invRule ? 'Precio aprox. por unidad' : 'Precio por unidad';
  $('#buyTotalLabel').textContent = invRule ? 'Unidades aprox. al mes' : 'Total invertido';
  if (view.formType === 'investment') $('#opSeg').hidden = !!view.editingInvId || rule;
  updateBuyTotal();

  const hint = $('#repeatHint');
  hint.hidden = !rule;
  if (!rule) return;
  const day = parseInt($('#repeatDay').value, 10) || 1;
  const start = $('#repeatStart').value;
  let text = `Se apuntará solo el día ${day} de cada mes${day > 28 ? ' (o el último día si el mes es más corto)' : ''}.`;
  if (view.editingRuleId) {
    text += ' Los cambios se aplican a lo que se apunte a partir de ahora; lo ya creado no cambia.';
  } else if (isMonth(start)) {
    const due = dueDates({ day, start, lastMonth: '' });
    if (due.length === 1) text += ` Al guardar se apuntará el de ${monthLabel(due[0].slice(0, 7)).toLowerCase()}.`;
    else if (due.length > 1) {
      text += ` Al guardar se apuntarán ${due.length} (de ${monthLabel(due[0].slice(0, 7)).toLowerCase()} a ${monthLabel(due[due.length - 1].slice(0, 7)).toLowerCase()}).`;
    } else text += ` El primero será el ${shortDate(ruleDate({ day }, start))}.`;
  }
  if (view.formType === 'investment') {
    text += onlyAmount
      ? ' Cada mes se apunta una aportación por ese importe, sin precio ni cantidad.'
      : ' Cada mes se apunta una compra por ese importe con el último precio que hayas confirmado; luego puedes poner el precio real y se recalcula la cantidad.';
  }
  hint.textContent = text;
}

/* Selectores de día y mes (propios, en lugar de los desplegables del sistema) */
let openPicker = null; // 'day' | 'start' | 'split' (reparto) | null
let pickerYear = null;

function renderRepeatPickers() {
  const day = parseInt($('#repeatDay').value, 10) || 1;
  const start = isMonth($('#repeatStart').value) ? $('#repeatStart').value : todayStr().slice(0, 7);
  const dayBtn = $('#repeatDayBtn'), startBtn = $('#repeatStartBtn');
  dayBtn.textContent = `Día ${day}`;
  startBtn.textContent = monthLabel(start);
  dayBtn.classList.toggle('open', openPicker === 'day');
  startBtn.classList.toggle('open', openPicker === 'start');
  dayBtn.setAttribute('aria-expanded', String(openPicker === 'day'));
  startBtn.setAttribute('aria-expanded', String(openPicker === 'start'));

  const dayPanel = $('#dayPanel');
  dayPanel.hidden = openPicker !== 'day' || $('#repeatDayRow').hidden;
  if (!dayPanel.hidden) {
    // Calendario real del mes de inicio: sus días exactos (febrero 28 o 29 en bisiesto) empezando en lunes
    const dim = daysInMonth(start);
    const offset = (strToDate(start + '-01').getDay() + 6) % 7;
    const today = todayStr();
    dayPanel.replaceChildren(...[
      el('div', { class: 'pk-caption' }, monthLabel(start)),
      el('div', { class: 'pk-grid days' },
        ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((w) => el('span', { class: 'pk-wd' }, w)),
        Array.from({ length: offset }, () => el('span')),
        Array.from({ length: dim }, (_, i) => {
          const ds = `${start}-${pad(i + 1)}`;
          return el('button', {
            type: 'button',
            class: 'pk-btn' + (i + 1 === day ? ' active' : '') + (ds === today ? ' today' : ''),
            'aria-label': `Día ${i + 1}`,
            onclick: () => { $('#repeatDay').value = String(i + 1); openPicker = null; updateRepeatUI(); updateQuickUI(); },
          }, String(i + 1));
        })),
      day > 28
        ? el('p', { class: 'pk-note' }, `En los meses que no tengan día ${day} se apuntará el último día del mes.`)
        : null,
    ].filter(Boolean));
  }

  const startPanel = $('#startPanel');
  startPanel.hidden = openPicker !== 'start' || $('#repeatStartRow').hidden;
  if (!startPanel.hidden) {
    const y = pickerYear;
    const thisMonth = todayStr().slice(0, 7);
    const nav = (delta, label, text) => el('button', {
      type: 'button', class: 'icon-btn', 'aria-label': label,
      onclick: () => { pickerYear += delta; renderRepeatPickers(); },
    }, text);
    startPanel.replaceChildren(
      el('div', { class: 'pk-year' }, nav(-1, 'Año anterior', '‹'), el('strong', {}, String(y)), nav(1, 'Año siguiente', '›')),
      el('div', { class: 'pk-grid months' },
        MONTHS_SHORT.map((label, i) => {
          const ym = `${y}-${pad(i + 1)}`;
          return el('button', {
            type: 'button',
            class: 'pk-btn' + (ym === start ? ' active' : '') + (ym === thisMonth ? ' today' : ''),
            'aria-label': monthLabel(ym),
            onclick: () => {
              $('#repeatStart').value = ym;
              const dim = daysInMonth(ym);
              if ((parseInt($('#repeatDay').value, 10) || 1) > dim) $('#repeatDay').value = String(dim);
              openPicker = null;
              updateRepeatUI();
              updateQuickUI();
            },
          }, label);
        })));
  }
}

function togglePicker(which) {
  openPicker = openPicker === which ? null : which;
  if (openPicker === 'start') {
    const v = $('#repeatStart').value;
    pickerYear = Number((isMonth(v) ? v : todayStr()).slice(0, 4));
  }
  renderRepeatPickers();
  updateQuickUI();
}

function setRepeat(on) {
  view.ruleMode = on;
  openPicker = null;
  $('#repeatToggle').checked = on;
  if (on) {
    // Por defecto repite el día y el mes de la fecha elegida
    const d = isDate($('#dateInput').value) ? $('#dateInput').value : todayStr();
    $('#repeatDay').value = String(Number(d.slice(8)));
    $('#repeatStart').value = d.slice(0, 7);
    if (view.formType === 'investment' && !$('#invAmount').value) {
      const q = parseQty($('#invQty').value), p = parseAmount($('#invPrice').value);
      if (q > 0 && p > 0) $('#invAmount').value = centsToInput(Math.round(q * p));
    }
  }
  $('#formError').hidden = true;
  updateRepeatUI();
  if (view.formType !== 'investment') renderCatGrid();
  updateQuickUI();
  $('#txForm').scrollTop = 0;
}

/* ---------- Buscador de acciones / ETFs / criptos ---------- */

const PLACEHOLDERS = {
  stock: 'Busca una empresa o ticker',
  etf: 'Busca un ETF',
  crypto: 'Busca una criptomoneda',
  other: 'Nombre (ej. fondo, oro…)',
};
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

let topCoins = null; // top 250 de CoinGecko (con logos), cacheado 7 días
let topCoinsFailedAt = 0;
const TOPCOINS_KEY = 'gastos-topcoins';
async function loadTopCoins() {
  if (topCoins) return topCoins;
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(TOPCOINS_KEY) || 'null'); } catch { /* caché dañada */ }
  if (cached && Date.now() - cached.t < 7 * 86400000) return (topCoins = cached.list);
  // Si falló hace poco, no se reintenta en cada pulsación
  if (Date.now() - topCoinsFailedAt < 60000) throw new Error('sin conexión');
  try {
    const res = await fetchWithTimeout('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('respuesta inesperada');
    topCoins = data
      .filter((c) => c && c.id && c.symbol && c.name)
      .map((c) => ({ kind: 'crypto', id: c.id, symbol: String(c.symbol).toUpperCase(), name: String(c.name), logo: typeof c.image === 'string' ? c.image : '' }));
    try { localStorage.setItem(TOPCOINS_KEY, JSON.stringify({ t: Date.now(), list: topCoins })); } catch { /* sin espacio */ }
    return topCoins;
  } catch (e) {
    topCoinsFailedAt = Date.now();
    // Sin conexión: mejor una lista caducada que ninguna
    if (cached && Array.isArray(cached.list)) return (topCoins = cached.list);
    throw e;
  }
}

/** Lista base para un tipo de activo (sin conexión, las criptos salen sin logo). */
function baseList(kind) {
  if (kind === 'crypto') {
    if (topCoins) return topCoins;
    return MARKET_LIST.crypto.map(([symbol, name, id]) => ({ kind, id, symbol, name, logo: '' }));
  }
  if (kind === 'other') return [];
  return MARKET_LIST[kind].map(([symbol, name]) => ({ kind, symbol, name, logo: tickerLogo(symbol) }));
}

/** Tus inversiones anteriores de ese tipo (aparecen primero). */
function ownList(kind) {
  const seen = new Set();
  const out = [];
  for (const b of [...buys()].reverse()) {
    if (b.asset !== kind) continue;
    const k = invKey(b);
    if (seen.has(k)) continue;
    seen.add(k);
    let item = { kind, symbol: b.symbol, name: b.name, logo: b.logo, own: true };
    if (!b.symbol) {
      // Compra antigua sin ticker: si está en la lista, se usa el de la lista (con su logo)
      const hit = baseList(kind).find((it) => fold(it.name) === fold(b.name.trim()));
      if (hit) item = { ...hit, own: true };
    }
    out.push(item);
  }
  return out;
}

/** Filtra por nombre o ticker; primero las coincidencias por el principio. */
function filterItems(items, q) {
  const fq = fold(q.trim());
  if (!fq) return items;
  const scored = [];
  items.forEach((it, i) => {
    const sym = fold(it.symbol || '');
    const name = fold(it.name);
    let score = -1;
    if (sym === fq || sym.split('.')[0] === fq) score = 0;
    else if (name.startsWith(fq)) score = 1;
    else if (sym.startsWith(fq)) score = 2;
    else if (name.split(/[\s(-]+/).some((w) => w.startsWith(fq))) score = 3;
    else if (name.includes(fq) || sym.includes(fq)) score = 4;
    if (score >= 0) scored.push({ it, score, i });
  });
  return scored.sort((a, b) => a.score - b.score || a.i - b.i).map((s) => s.it);
}

const itemKey = (it) => (it.id || it.symbol || it.name).toLowerCase();
function mergeItems(...lists) {
  const seen = new Set();
  const out = [];
  for (const it of lists.flat()) {
    const k = itemKey(it);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out;
}

let searchTimer = null;
let searchCtl = null;
const remoteCache = new Map();

/** Muestra el desplegable filtrado por lo que se ha escrito. */
function openSuggest() {
  if (view.readOnly) return;
  const kind = view.invAsset;
  const q = $('#invName').value;
  const local = mergeItems(filterItems(ownList(kind), q), filterItems(baseList(kind), q)).slice(0, 80);
  drawSuggest(local, { kind, q });

  if (kind === 'crypto' && !topCoins) {
    loadTopCoins()
      .then(() => { if (!$('#invSuggest').hidden && view.invAsset === 'crypto') openSuggest(); })
      .catch(() => {
        // Sin internet: se queda la lista incluida (sin logos) y se avisa
        if (!$('#invSuggest').hidden && view.invAsset === 'crypto' && !q.trim()) {
          drawSuggest(local, { kind, q, offline: true });
        }
      });
  }
  // Criptos que no están en el top 250: búsqueda en CoinGecko
  clearTimeout(searchTimer);
  if (searchCtl) searchCtl.abort();
  if (kind === 'crypto' && q.trim().length >= 2) {
    const key = fold(q.trim());
    if (remoteCache.has(key)) {
      drawSuggest(mergeItems(local, remoteCache.get(key)).slice(0, 80), { kind, q });
      return;
    }
    drawSuggest(local, { kind, q, loading: true });
    searchTimer = setTimeout(async () => {
      searchCtl = new AbortController();
      try {
        const res = await fetchWithTimeout(
          `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q.trim())}`,
          { signal: searchCtl.signal }
        );
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const remote = (Array.isArray(data.coins) ? data.coins : [])
          .filter((c) => c && c.id && c.symbol && c.name)
          .slice(0, 25)
          .map((c) => ({
            kind: 'crypto', id: c.id, symbol: String(c.symbol).toUpperCase(), name: String(c.name),
            logo: typeof (c.large || c.thumb) === 'string' ? c.large || c.thumb : '',
          }));
        remoteCache.set(key, remote);
        if (!$('#invSuggest').hidden && $('#invName').value === q) {
          drawSuggest(mergeItems(local, remote).slice(0, 80), { kind, q });
        }
      } catch (e) {
        // Error de red, tiempo agotado o respuesta rara: se sigue con la lista local
        if (!searchCtl.signal.aborted || e.name !== 'AbortError') {
          if (!$('#invSuggest').hidden && $('#invName').value === q) drawSuggest(local, { kind, q, offline: true });
        }
      }
    }, 350);
  }
}

function drawSuggest(items, { kind, q, loading = false, offline = false }) {
  const box = $('#invSuggest');
  const rows = items.map((it) =>
    el('button', {
      type: 'button',
      class: 'sug-row',
      // Se elige al tocar y soltar (click); deslizar el dedo solo mueve la lista
      onclick: () => pickItem(it),
    },
      assetIcon({ asset: it.kind, logo: it.logo }, 'mini-icon'),
      el('span', { class: 'sug-main' },
        el('span', { class: 'sug-name' }, it.name),
        el('span', { class: 'sug-sub' },
          [it.symbol, it.kind === 'crypto' || !it.symbol ? '' : exchangeOf(it.symbol), it.own ? 'ya invertido' : '']
            .filter(Boolean).join(' · ')))));

  const notes = [];
  if (loading) notes.push('Buscando más criptomonedas…');
  if (offline) notes.push('Sin conexión: solo se muestran las de la lista.');
  if (!items.length && !loading) {
    notes.push(kind === 'other'
      ? 'Escribe el nombre de tu inversión.'
      : kind === 'crypto'
        ? 'No se ha encontrado. Puedes dejar el nombre tal cual.'
        : 'No está en la lista. Deja el nombre y escribe su ticker abajo para ver el logo (ej. SAN.MC, AAPL).');
  }
  box.replaceChildren(...rows, ...notes.map((n) => el('div', { class: 'sug-note' }, n)));
  box.hidden = !rows.length && !notes.length;
  fitSuggest();
  if (!q.trim() && rows.length) box.prepend(el('div', { class: 'sug-note head' },
    kind === 'crypto' ? (topCoins ? 'Las más grandes por capitalización' : 'Criptomonedas populares') : 'Escribe para filtrar'));
}

/** La lista cabe entre el buscador y el teclado, y el buscador sube arriba del panel para dejarle sitio. */
function fitSuggest() {
  const box = $('#invSuggest');
  if (box.hidden) return;
  const sheet = box.closest('.sheet');
  const header = sheet.querySelector('.sheet-header').getBoundingClientRect().bottom;
  const field = $('#invName').closest('.card').getBoundingClientRect();
  if (document.activeElement === $('#invName') && field.top - header > 12) sheet.scrollTop += field.top - header - 8;
  const vv = window.visualViewport;
  const bottom = Math.min(sheet.getBoundingClientRect().bottom, vv ? vv.offsetTop + vv.height : innerHeight);
  box.style.maxHeight = Math.max(150, Math.min(320, bottom - box.getBoundingClientRect().top - 10)) + 'px';
}

function closeSuggest() {
  $('#invSuggest').hidden = true;
  clearTimeout(searchTimer);
  if (searchCtl) searchCtl.abort();
}

function pickItem(it) {
  view.invPick = { symbol: it.symbol || '', name: it.name, logo: it.logo || '' };
  $('#invName').value = it.name;
  if (it.kind !== view.invAsset) setAsset(it.kind, true);
  $('#invSymbol').value = it.kind === 'crypto' ? '' : it.symbol || '';
  closeSuggest();
  $('#invName').blur();
  updatePickUI();
}

/** Logo / ticker que se guardarán con la compra según lo elegido o escrito. */
function currentPick() {
  const kind = view.invAsset;
  if (view.invPick) return view.invPick;
  const name = $('#invName').value.trim();
  const sym = $('#invSymbol').value.trim().toUpperCase();
  if ((kind === 'stock' || kind === 'etf') && sym) return { symbol: sym, name, logo: tickerLogo(sym) };
  // Si ya compraste algo con ese nombre, se reutiliza su logo
  const prev = buys().find((b) => b.asset === kind && b.name.toLowerCase() === name.toLowerCase());
  return prev ? { symbol: prev.symbol, name, logo: prev.logo } : { symbol: '', name, logo: '' };
}

function updatePickUI() {
  const kind = view.invAsset;
  const p = currentPick();
  $('#invLogo').replaceChildren(assetIcon({ asset: kind, logo: p.logo }, 'mini-icon'));
  $('#invName').placeholder = PLACEHOLDERS[kind];
  $('#tickerRow').hidden = !(kind === 'stock' || kind === 'etf');
}

function setAsset(asset, keepName = false) {
  view.invAsset = asset;
  setActive('#assetSeg', 'asset', asset);
  if (!keepName) {
    view.invPick = null;
    $('#invName').value = '';
    $('#invSymbol').value = '';
    closeSuggest();
    if (document.activeElement === $('#invName')) openSuggest();
  }
  updatePickUI();
}

function updateBuyTotal() {
  const invRule = isRuleForm() && view.formType === 'investment';
  $('#invTotal').hidden = invRule;
  $('#buyTotal').hidden = !invRule;
  if (invRule) {
    const p = parseAmount($('#invPrice').value);
    const a = parseAmount($('#invAmount').value);
    $('#buyTotal').textContent = a > 0 && p > 0 ? '≈ ' + fmtApproxQty(a / p) : '—';
  }
}

/** Cantidad, precio y total: con dos de ellos (los últimos que se han escrito) se calcula el tercero. */
function onBuyField(field) {
  const order = view.buyOrder.filter((f) => f !== field);
  order.push(field);
  view.buyOrder = order.slice(-2);
  if (view.buyOrder.length < 2) return;
  const target = ['qty', 'price', 'total'].find((f) => !view.buyOrder.includes(f));
  const q = parseQty($('#invQty').value);
  const p = parseAmount($('#invPrice').value);
  const t = parseAmount($('#invTotal').value);
  if (target === 'total') $('#invTotal').value = q > 0 && p > 0 ? centsToInput(Math.round(q * p)) : '';
  if (target === 'qty') $('#invQty').value = t > 0 && p > 0 ? qtyToInput(round8(t / p)) : '';
  if (target === 'price') $('#invPrice').value = t > 0 && q > 0 ? centsToInput(Math.round(t / q)) : '';
}

function renderLotList() {
  const box = $('#lotList');

  // Venta ya registrada: solo lectura
  if (view.editingInvId) {
    const op = invById(view.editingInvId);
    const d = sellDetails(op);
    box.replaceChildren(
      ...d.lines.map((l) =>
        el('div', { class: 'row lot static' },
          assetIcon(l.buy, 'mini-icon'),
          el('span', { class: 'lot-main' },
            el('div', { class: 'tx-title' }, l.buy.amountOnly ? `Aportación de ${fmt(l.cost)}` : `${fmtQty(l.qty)} ${l.buy.name}`),
            el('div', { class: 'tx-note' }, l.buy.amountOnly ? `Del ${shortDate(l.buy.date)}` : `Comprado el ${shortDate(l.buy.date)} a ${fmt(l.buy.price)}`)),
          el('span', { class: 'tx-amount ' + (l.pnl < 0 ? 'neg' : l.pnl > 0 ? 'pos' : '') }, fmtSigned(l.pnl))))
    );
    return;
  }

  const date = isDate($('#dateInput').value) ? $('#dateInput').value : todayStr();
  const lots = openLots(date);
  for (const id of [...view.sellSel.keys()]) {
    if (!lots.some((l) => l.buy.id === id)) view.sellSel.delete(id);
  }
  if (!lots.length) {
    box.replaceChildren(el('div', { class: 'empty', style: 'padding:18px' },
      'No tienes nada pendiente de vender en esa fecha. Registra antes una compra.'));
    return;
  }

  const nodes = [];
  let lastKey = null;
  for (const l of lots) {
    const k = invKey(l.buy);
    if (k !== lastKey) {
      const mine = lots.filter((x) => invKey(x.buy) === k);
      const units = round8(mine.filter((x) => !x.buy.amountOnly).reduce((a, x) => a + x.remaining, 0));
      const given = mine.filter((x) => x.buy.amountOnly).reduce((a, x) => a + Math.round(x.remaining * x.buy.price), 0);
      nodes.push(el('div', { class: 'row lot-group' },
        el('span', { class: 'lot-group-name' }, assetIcon(l.buy, 'mini-icon'), l.buy.name),
        el('span', {}, [units ? `${fmtQty(units)} en cartera` : '', given ? `${fmt(given)} aportados` : ''].filter(Boolean).join(' · '))));
      lastKey = k;
    }
    const id = l.buy.id;
    const selected = view.sellSel.has(id);
    if (l.buy.amountOnly) {
      // Aportación: se vende entera (no hay unidades)
      nodes.push(el('div', { class: 'row lot' + (selected ? ' selected' : ''), onclick: () => toggleLot(l) },
        el('span', { class: 'check', 'aria-hidden': 'true' }, selected ? '✓' : ''),
        el('span', { class: 'lot-main' },
          el('div', { class: 'tx-title' }, `Aportación de ${fmt(Math.round(l.remaining * l.buy.price))}`),
          el('div', { class: 'tx-note' }, `Del ${shortDate(l.buy.date)}`))));
      continue;
    }
    nodes.push(
      el('div', {
        class: 'row lot' + (selected ? ' selected' : ''),
        onclick: (e) => { if (e.target.tagName !== 'INPUT') toggleLot(l); },
      },
        el('span', { class: 'check', 'aria-hidden': 'true' }, selected ? '✓' : ''),
        el('span', { class: 'lot-main' },
          el('div', { class: 'tx-title' }, `${fmtQty(l.remaining)} ${l.buy.name}`),
          el('div', { class: 'tx-note' }, `Compra del ${shortDate(l.buy.date)} a ${fmt(l.buy.price)}`)),
        selected
          ? el('input', {
              class: 'lot-qty',
              type: 'text',
              inputmode: 'decimal',
              value: view.sellSel.get(id),
              'aria-label': 'Cantidad a vender',
              oninput: (e) => { view.sellSel.set(id, e.target.value); updateSellPreview(); },
            })
          : null)
    );
  }
  box.replaceChildren(...nodes);
}

function toggleLot(lot) {
  const id = lot.buy.id;
  if (view.sellSel.has(id)) {
    view.sellSel.delete(id);
  } else {
    // Una venta es siempre de un mismo activo (un único precio de venta)
    const key = invKey(lot.buy);
    for (const otherId of [...view.sellSel.keys()]) {
      const other = invById(otherId);
      if (!other || invKey(other) !== key) view.sellSel.delete(otherId);
    }
    // Tampoco se mezclan aportaciones (solo importe) con compras con unidades
    for (const otherId of [...view.sellSel.keys()]) {
      const other = invById(otherId);
      if (!other || !!other.amountOnly !== !!lot.buy.amountOnly) view.sellSel.delete(otherId);
    }
    view.sellSel.set(id, qtyToInput(lot.remaining));
  }
  $('#formError').hidden = true;
  renderLotList();
  updateSellPreview();
}

/** ¿Lo que se vende son aportaciones? Entonces se pone el importe recibido, no el precio por unidad. */
function sellingContribs() {
  if (view.editingInvId) { const op = invById(view.editingInvId); return !!(op && op.amountOnly); }
  const first = invById([...view.sellSel.keys()][0]);
  return !!(first && first.amountOnly);
}

function updateSellPreview() {
  const box = $('#sellPreview');
  const contribs = sellingContribs();
  $('#sellPriceLabel').textContent = contribs ? 'Importe recibido' : 'Precio de venta por unidad';
  $('#sellHint').textContent = contribs
    ? 'Marca las aportaciones que vendes y pon lo que has recibido en total.'
    : 'Marca lo que vendes. Puedes vender solo una parte cambiando la cantidad.';
  if (view.editingInvId) {
    const op = invById(view.editingInvId);
    const d = sellDetails(op);
    $('#sellPrice').value = centsToInput(op.price);
    box.replaceChildren(...previewRows(d.proceeds, d.cost, d.pnl));
    return;
  }
  const price = parseAmount($('#sellPrice').value);
  if (contribs) {
    let cost = 0;
    for (const [id, str] of view.sellSel) { const b = invById(id); if (b) cost += Math.round(parseQty(str) * b.price); }
    box.replaceChildren(...(price >= 0
      ? previewRows(price, cost, price - cost)
      : [el('div', { class: 'muted-text' }, 'Indica el importe recibido para ver el resultado.')]));
    return;
  }
  let cost = 0, proceeds = 0, ok = view.sellSel.size > 0;
  for (const [id, str] of view.sellSel) {
    const buy = invById(id);
    const q = parseQty(str);
    if (!buy || !(q > 0)) { ok = false; continue; }
    cost += Math.round(q * buy.price);
    if (price >= 0) proceeds += Math.round(q * price);
  }
  if (!view.sellSel.size) {
    box.replaceChildren(el('div', { class: 'muted-text' }, 'Selecciona arriba lo que vendes.'));
  } else if (!(price >= 0) || !ok) {
    box.replaceChildren(el('div', { class: 'muted-text' }, 'Indica la cantidad y el precio de venta para ver el resultado.'));
  } else {
    box.replaceChildren(...previewRows(proceeds, cost, proceeds - cost));
  }
}

function previewRows(proceeds, cost, pnl) {
  return [
    el('div', { class: 'pnl-row' }, el('span', {}, 'Importe de la venta'), el('span', {}, fmt(proceeds))),
    el('div', { class: 'pnl-row' }, el('span', {}, 'Coste de compra'), el('span', {}, fmt(cost))),
    el('div', { class: 'pnl-row total' },
      el('span', {}, pnl >= 0 ? 'Beneficio' : 'Pérdida'),
      el('strong', { class: pnl < 0 ? 'neg' : pnl > 0 ? 'pos' : '' }, fmtSigned(pnl))),
    el('div', { class: 'muted-text' }, pnl === 0
      ? 'Sin beneficio ni pérdida: no se apunta nada en Ingresos.'
      : `Se apuntará en Ingresos › Inversiones como ${fmtSigned(pnl)}.`),
  ];
}

function setSheetDisabled(disabled) {
  $$('#txForm input, #txForm select').forEach((i) => { i.disabled = disabled; });
  $$('#opSeg button, #assetSeg button').forEach((b) => { b.disabled = disabled; });
  $('#saveBtn').hidden = disabled;
  $('#cancelBtn').setAttribute('aria-label', disabled ? 'Cerrar' : 'Cancelar');
}

function resetSheet() {
  view.editingId = null;
  view.editingInvId = null;
  view.readOnly = false;
  view.invOp = 'buy';
  view.invAsset = 'stock';
  view.sellSel = new Map();
  view.ruleMode = false;
  view.editingRuleId = null;
  view.buyOrder = [];
  view.editingSharedId = null;
  view.pay = null;
  view.ruleAmountOnly = true; // las inversiones mensuales nuevas son aportaciones (solo importe)
  view.sharePct = HALF; // siempre a medias, salvo que se cambie
  view.catsOpen = false;
  view.catPicked = false; // ¿ha elegido la categoría a mano?
  view.noteFromChip = '';
  view.amountFresh = false;
  openPicker = null;
  $('#repeatToggle').checked = false;
  $('#shareToggle').checked = false;
  $('#saveBtn').textContent = 'Guardar';
  setSheetDisabled(false);
  $('#typeSeg').hidden = false;
  $$('#typeSeg button').forEach((b) => { b.disabled = false; });
  $('#invInfo').hidden = true;
  $('#formError').hidden = true;
  for (const id of ['#amountInput', '#invName', '#invSymbol', '#invQty', '#invPrice', '#invTotal', '#invAmount', '#sellPrice', '#noteInput']) {
    $(id).value = '';
  }
  view.invPick = null;
  closeSuggest();
  closeNoteSug();
}

function openBackdrop() {
  $('#backdrop').hidden = false;
  document.body.style.overflow = 'hidden';
}

/* ---------- Deshacer un borrado ---------- */
const UNDO_MS = 7000;
let undoTimer = null;
function hideUndo() {
  clearTimeout(undoTimer);
  ghostOut($('#undoToast'), 200);
  $('#undoToast').hidden = true;
  $('#undoToast').replaceChildren();
}
/** Quita unos elementos de los datos y ofrece devolverlos durante unos segundos. */
function removeWithUndo(message, removed) {
  const owner = profile;
  for (const [name, items] of Object.entries(removed)) {
    const ids = new Set(items.map((x) => x.id));
    state[name] = state[name].filter((x) => !ids.has(x.id));
  }
  save();
  showUndo(message, () => {
    if (profile !== owner) return;
    for (const [name, items] of Object.entries(removed)) {
      const have = new Set(state[name].map((x) => x.id));
      state[name].push(...items.filter((x) => !have.has(x.id)));
    }
    save();
    render();
  });
}

/** Aviso de unos segundos con el botón «Deshacer». over: se ve también por encima de un panel abierto. */
function showUndo(message, undo, ms = UNDO_MS) {
  clearTimeout(undoTimer);
  $('#undoToast').replaceChildren(el('span', {}, message), el('button', { type: 'button', onclick: () => { hideUndo(); undo(); } }, 'Deshacer'));
  $('#undoToast').hidden = false;
  undoTimer = setTimeout(hideUndo, ms);
}

/** preset: datos con los que empieza un gasto nuevo { amount, date, note, category, share, info }. */
function openSheet(tx = null, preset = null) {
  const linked = tx && tx.sharedId && sharedById(tx.sharedId);
  if (isLive(linked)) return openSharedItem(linked);
  resetSheet();
  view.editingId = tx ? tx.id : null;
  view.formCat = tx ? tx.category : (preset && preset.category) || catsByUse('expense')[0].id; // la más usada
  $('#sheetTitle').textContent = tx ? 'Editar movimiento' : 'Nuevo';
  const from = tx || preset;
  $('#amountInput').value = from && from.amount ? centsToInput(from.amount) : '';
  $('#dateInput').value = from ? from.date : defaultDate();
  $('#noteInput').value = from ? from.note : '';
  $('#deleteBtn').hidden = !tx;
  $('#deleteBtn').textContent = 'Eliminar movimiento';
  // Un gasto/ingreso existente no se puede convertir en inversión
  $('#typeSeg [data-type="investment"]').disabled = !!tx;
  if (tx && tx.recurringId) {
    const r = ruleById(tx.recurringId);
    $('#invInfo').textContent = r
      ? 'Apuntado automáticamente por un fijo. Si lo cambias, solo cambia este mes; para cambiar los próximos, edítalo en la pestaña Fijos.'
      : 'Apuntado automáticamente por un fijo que ya no existe.';
    $('#invInfo').hidden = false;
  }
  if (preset && preset.share) $('#shareToggle').checked = true;
  if (preset && preset.info) {
    $('#invInfo').textContent = preset.info;
    $('#invInfo').hidden = false;
  }
  setFormType(tx ? tx.type : 'expense');
  if (view.readOnly) setSheetDisabled(true);
  view.amountFresh = !!(from && from.amount);
  updateQuickUI();
  openBackdrop();
  $('#txForm').scrollTop = 0;
  if (!tx && !coarsePointer) $('#amountInput').focus(); // en el móvil ya está el teclado propio
}

function openInvSheet(op) {
  resetSheet();
  view.editingInvId = op.id;
  view.invOp = op.op;
  view.invAsset = op.asset;
  $('#typeSeg').hidden = true;
  $('#dateInput').value = op.date;
  $('#noteInput').value = op.note;
  const info = $('#invInfo');
  const del = $('#deleteBtn');

  if (op.op === 'buy') {
    $('#sheetTitle').textContent = 'Compra';
    $('#invName').value = op.name;
    $('#invSymbol').value = op.asset === 'crypto' ? '' : op.symbol;
    view.invPick = op.symbol || op.logo ? { symbol: op.symbol, name: op.name, logo: op.logo } : null;
    setActive('#assetSeg', 'asset', op.asset);
    $('#invQty').value = qtyToInput(op.qty);
    $('#invPrice').value = centsToInput(op.price);
    $('#invTotal').value = centsToInput(buyCost(op));
    $('#invAmount').value = centsToInput(buyCost(op));
    if (op.amountOnly) $('#sheetTitle').textContent = 'Aportación';
    view.buyOrder = ['qty', 'price'];
    const sold = isBuySold(op.id);
    view.readOnly = sold;
    del.hidden = sold;
    del.textContent = op.amountOnly ? 'Eliminar aportación' : 'Eliminar compra';
    if (sold) {
      info.textContent = 'Esta compra tiene ventas registradas. Para modificarla o borrarla, elimina antes esas ventas.';
      info.hidden = false;
    } else if (op.pending) {
      view.buyOrder = ['total', 'price']; // se mantiene el importe y se recalcula la cantidad
      info.textContent = `Compra automática de tu inversión periódica (${fmt(buyCost(op))}). Pon el precio real al que se compró: la cantidad se recalcula sola para mantener el importe. Al guardar queda confirmada.`;
      info.hidden = false;
    } else if (op.amountOnly) {
      info.textContent = 'Aportación de tu inversión mensual: solo se guarda el importe, sin precio ni cantidad.';
      info.hidden = false;
    } else if (op.recurringId) {
      info.textContent = 'Compra apuntada automáticamente por una inversión periódica.';
      info.hidden = false;
    }
  } else {
    $('#sheetTitle').textContent = 'Venta';
    view.readOnly = true;
    del.hidden = false;
    del.textContent = 'Eliminar venta';
    info.textContent = 'Las ventas no se pueden editar. Si te has equivocado, elimínala (se borrará también su beneficio o pérdida de Ingresos) y regístrala de nuevo.';
    info.hidden = false;
  }
  setFormType('investment');
  setSheetDisabled(view.readOnly);
  openBackdrop();
}

/** Hoja para crear (rule = null) o editar un fijo. */
function openRuleSheet(rule = null) {
  resetSheet();
  view.ruleMode = true;
  view.editingRuleId = rule ? rule.id : null;
  $('#repeatToggle').checked = true;
  $('#repeatDay').value = String(rule ? rule.day : 1);
  $('#repeatStart').value = rule ? rule.start : todayStr().slice(0, 7);
  $('#ruleActive').checked = rule ? rule.active : true;
  $('#noteInput').value = rule ? rule.note : '';
  $('#dateInput').value = defaultDate();
  $('#deleteBtn').hidden = !rule;
  $('#deleteBtn').textContent = 'Eliminar fijo';
  view.formCat = catsByUse('expense')[0].id;
  let type = 'expense';
  if (rule) {
    type = rule.kind;
    if (rule.kind === 'investment') {
      view.invOp = 'buy';
      view.invAsset = rule.asset;
      setActive('#assetSeg', 'asset', rule.asset);
      $('#invName').value = rule.name;
      $('#invSymbol').value = rule.asset === 'crypto' ? '' : rule.symbol;
      view.invPick = rule.symbol || rule.logo ? { symbol: rule.symbol, name: rule.name, logo: rule.logo } : null;
      $('#invAmount').value = centsToInput(rule.amount);
      $('#invPrice').value = rulePrice(rule) ? centsToInput(rulePrice(rule)) : '';
      view.ruleAmountOnly = !!rule.amountOnly; // las de antes, con precio, siguen igual
    } else {
      view.formCat = rule.category;
      $('#amountInput').value = centsToInput(rule.amount);
      const rs = rule.shared && rule.shareId && sharedById(rule.shareId);
      $('#shareToggle').checked = isLive(rs);
      if (isLive(rs)) view.sharePct = pctOf(rs.proposal && rs.proposal.by === profile.id ? rs.proposal : rs);
    }
    // Un fijo no cambia de tipo (gasto, ingreso o inversión)
    $$('#typeSeg button').forEach((b) => { b.disabled = b.dataset.type !== rule.kind; });
  }
  setFormType(type);
  $('#opSeg').hidden = true; // un fijo de inversión siempre es una compra
  view.amountFresh = !!rule;
  updateQuickUI();
  openBackdrop();
  $('#txForm').scrollTop = 0;
}

/** saved: se acaba de guardar; la hoja enseña un ✓ un instante antes de bajar (los datos ya están guardados). */
/**
 * Dibujar el formulario por primera vez cuesta mucho (letras, iconos): se hace nada más entrar, sin que
 * se vea, para que el botón + responda al momento también la primera vez.
 */
function warmSheet() {
  if (!profile || $$('.backdrop, .dialog-backdrop').some((b) => !b.hidden)) return;
  const back = $('#backdrop'), focused = document.activeElement;
  back.style.visibility = 'hidden';
  openSheet();
  void back.offsetHeight;
  back.hidden = true;
  unlockScroll();
  resetSheet();
  back.style.visibility = '';
  if (focused && focused !== document.activeElement && focused !== document.body) focused.focus();
}
function closeSheet(saved = false) {
  const back = $('#backdrop'), drop = back.classList.contains('drop'); // salió del botón +: vuelve a él
  const from = drop ? dropLeft(back) : 0; // cerrada a medio abrir: vuelve desde donde estaba
  const ghost = saved === true ? ghostSaved(back) : ghostOut(back, drop ? DROP_MS + 2 * DROP_READY_MS : undefined);
  if (drop) {
    if (ghost) ghost.classList.remove('dropping');
    dropBack(ghost, $('#fab'), saved === true ? SAVED_MS : 0, from);
    dropDone(back);
    back.classList.remove('drop');
  }
  back.hidden = true;
  unlockScroll();
  document.activeElement && document.activeElement.blur();
  resetSheet();
}

function showFormError(msg) {
  const e = $('#formError');
  e.textContent = msg;
  e.hidden = false;
  if (msg.startsWith('Introduce un importe') && !$('#amountPanel').hidden) shake($('.amount-box'));
  // Solo se mueve el panel (scrollIntoView puede descolocar la página en iOS), y por encima del teclado numérico
  const sheet = e.closest('.sheet');
  const limit = $('#numpad').hidden ? sheet.getBoundingClientRect().bottom : $('#numpad').getBoundingClientRect().top;
  const top = (sheet.querySelector('.form-hero') || sheet.querySelector('.sheet-header')).getBoundingClientRect().bottom;
  const box = e.getBoundingClientRect();
  if (box.bottom > limit) sheet.scrollTop += box.bottom - limit + 8;
  else if (box.top < top) sheet.scrollTop -= top - box.top + 8;
}

let saving = false; // evita guardar dos veces con un doble toque
async function submitForm(ev) {
  ev.preventDefault();
  if (view.readOnly || saving) return;
  saving = true;
  try { await saveForm(); } finally { saving = false; }
}

/** Apunta un movimiento nuevo. Con pct, compartido: aquí va mi parte y al otro le llega la suya para aceptarla. */
function addTx(data, pct = null) {
  const tx = { id: uid(), createdAt: Date.now(), ...data };
  if (pct != null) {
    const { mine, partner } = splitBy(data.amount, pct);
    tx.amount = mine;
    tx.sharedId = newSharedItem({
      kind: 'expense', total: data.amount, partnerAmount: partner, partnerPct: pct, category: data.category, date: data.date, note: data.note, fromTxId: tx.id,
    }).id;
    saveShared();
  }
  state.transactions.push(tx);
  return tx;
}

async function saveForm() {
  if (view.editingSharedId) {
    let result = false;
    const done = await withSharedGuard(() => { result = saveSharedEdit(); if (result) save(); });
    if (!result) return; // falta algún dato: el formulario sigue abierto
    closeSheet(true);
    render();
    if (done && result === 'proposed') {
      appAlert(`${partnerOf().name} recibirá una notificación para aceptarlo o rechazarlo. Mientras tanto, el gasto se queda como estaba.`, 'Cambio enviado');
    }
    return;
  }
  if (isRuleForm()) {
    let ok = false;
    const note = $('#noteInput').value.trim().slice(0, 120);
    // Solo hace falta conexión si el fijo es (o va a ser) compartido
    const r = view.editingRuleId && ruleById(view.editingRuleId);
    const touchesShared = (view.formType === 'expense' && $('#shareToggle').checked) || !!(r && r.shareId && isLive(sharedById(r.shareId)));
    const action = () => { ok = saveRule(note); if (ok) save(); };
    if (touchesShared) await withSharedGuard(action); else action();
    if (!ok) return;
    const paid = view.pay;
    if (paid) payDone(paid);
    closeSheet(true);
    render();
    showFlashed();
    if (paid) payNext();
    return;
  }
  const date = $('#dateInput').value;
  if (!isDate(date)) return showFormError('Elige una fecha.');
  const note = $('#noteInput').value.trim().slice(0, 120);

  if (view.formType === 'investment') {
    if (view.invOp === 'buy' ? !saveBuy(date, note) : !saveSell(date, note)) return;
  } else {
    const amount = parseAmount($('#amountInput').value);
    if (!(amount > 0)) return showFormError('Introduce un importe válido (por ejemplo 12,50).');
    const data = { type: view.formType, amount, category: view.formCat, date, note };
    if (view.editingId) {
      const t = state.transactions.find((x) => x.id === view.editingId);
      if (t) Object.assign(t, data);
      flash(view.editingId);
    } else {
      if (view.pay) data.id = payTxId(view.pay);
      if (view.pay && view.pay.shop && data.type === 'expense') data.shop = view.pay.shop;
      const tx = addTx(data, data.type === 'expense' && $('#shareToggle').checked ? view.sharePct : null);
      flash(tx.id, tx.sharedId);
    }
  }
  save();
  view.month = date.slice(0, 7); // muestra el mes de lo que se acaba de guardar
  if (view.formType !== 'investment' && view.listType !== view.formType) view.listType = 'all'; // que el filtro no lo esconda
  if (view.formType === 'investment') view.invOpen = true; // las inversiones del mes van plegadas
  const paid = view.pay;
  if (paid) payDone(paid);
  closeSheet(true);
  render();
  showFlashed();
  if (paid) payNext();
}

function saveBuy(date, note) {
  const name = $('#invName').value.trim().slice(0, 40);
  if (isAmountOnlyForm()) {
    // Editar una aportación: solo importe, fecha y nota
    const amount = parseAmount($('#invAmount').value);
    if (!name) return showFormError('Escribe el nombre (por ejemplo Apple o Bitcoin).'), false;
    if (!(amount > 0)) return showFormError('Introduce el importe aportado.'), false;
    const b = invById(view.editingInvId);
    const pick = currentPick();
    if (b) flash(b.id);
    if (b) Object.assign(b, { asset: view.invAsset, name, qty: 1, price: amount, date, note,
      symbol: (pick.symbol || '').toUpperCase().slice(0, 20), logo: pick.logo || '' });
    return true;
  }
  const qty = parseQty($('#invQty').value);
  const price = parseAmount($('#invPrice').value);
  if (!name) return showFormError('Escribe el nombre (por ejemplo Apple o Bitcoin).'), false;
  if (!(qty > 0)) return showFormError('Introduce una cantidad válida (por ejemplo 10 o 0,05).'), false;
  if (!(price > 0)) return showFormError('Introduce el precio por unidad.'), false;
  const pick = currentPick();
  const data = {
    op: 'buy', asset: view.invAsset, name, qty, price, date, note,
    symbol: (pick.symbol || '').toUpperCase().slice(0, 20),
    logo: pick.logo || '',
    pending: undefined, // al guardarla, una compra automática queda confirmada
  };
  if (view.editingInvId) {
    const b = invById(view.editingInvId);
    if (b) {
      // Confirmar el precio real de una compra automática lo usa como referencia para las siguientes
      const r = b.pending && b.recurringId && ruleById(b.recurringId);
      if (r) r.price = price;
      Object.assign(b, data);
      flash(b.id);
    }
  } else {
    const id = uid();
    state.investments.push({ id, createdAt: Date.now(), ...data });
    flash(id);
  }
  return true;
}

function saveSell(date, note) {
  if (!view.sellSel.size) return showFormError('Selecciona al menos una compra para vender.'), false;
  const price = parseAmount($('#sellPrice').value);
  const contribs = sellingContribs();
  if (!(price >= 0)) return showFormError(contribs ? 'Introduce el importe que has recibido.' : 'Introduce el precio de venta por unidad.'), false;
  const available = new Map(openLots(date).map((l) => [l.buy.id, l]));
  const lots = [];
  for (const [id, str] of view.sellSel) {
    const lot = available.get(id);
    const q = parseQty(str);
    if (!lot) return showFormError('Una de las compras seleccionadas no está disponible en esa fecha.'), false;
    if (!(q > 0)) return showFormError('Revisa las cantidades a vender.'), false;
    if (q > lot.remaining + 1e-9) {
      return showFormError(`Solo te quedan ${fmtQty(lot.remaining)} de la compra del ${shortDate(lot.buy.date)}.`), false;
    }
    lots.push({ buyId: id, qty: q });
  }
  const first = invById(lots[0].buyId);
  const op = {
    id: uid(), op: 'sell', asset: first.asset, name: first.name, symbol: first.symbol, logo: first.logo,
    date, price, lots, note, incomeId: null, createdAt: Date.now(), amountOnly: contribs || undefined,
  };
  const d = sellDetails(op);
  if (d.pnl !== 0) {
    const income = {
      id: uid(),
      type: 'income',
      amount: d.pnl, // negativo si hay pérdida
      category: 'inversiones',
      date,
      note: contribs ? `Venta de ${op.name}` : `Venta de ${fmtQty(d.qty)} ${op.name}`,
      createdAt: Date.now(),
      investmentId: op.id,
    };
    state.transactions.push(income);
    op.incomeId = income.id;
  }
  state.investments.push(op);
  flash(op.id, op.incomeId);
  return true;
}

function saveRule(note) {
  const day = parseInt($('#repeatDay').value, 10);
  const start = $('#repeatStart').value;
  if (!(day >= 1 && day <= 31)) return showFormError('Elige el día del mes.'), false;
  if (!isMonth(start)) return showFormError('Elige desde qué mes se apunta.'), false;
  let data;
  if (view.formType === 'investment') {
    const name = $('#invName').value.trim().slice(0, 40);
    const amount = parseAmount($('#invAmount').value);
    const onlyAmount = isAmountOnlyForm();
    const price = onlyAmount ? 0 : parseAmount($('#invPrice').value);
    if (!name) return showFormError('Escribe el nombre (por ejemplo Apple o Bitcoin).'), false;
    if (!(amount > 0)) return showFormError('Introduce el importe que inviertes cada mes.'), false;
    if (!onlyAmount && !(price > 0)) return showFormError('Introduce un precio aproximado por unidad para calcular la cantidad.'), false;
    const pick = currentPick();
    data = {
      kind: 'investment', asset: view.invAsset, name, amount, price, amountOnly: onlyAmount || undefined,
      symbol: (pick.symbol || '').toUpperCase().slice(0, 20),
      logo: pick.logo || '',
    };
  } else {
    const amount = parseAmount($('#amountInput').value);
    if (!(amount > 0)) return showFormError('Introduce un importe válido (por ejemplo 12,50).'), false;
    data = { kind: view.formType, amount, category: view.formCat };
    data.shared = view.formType === 'expense' && $('#shareToggle').checked;
  }
  Object.assign(data, { day, start, note });

  if (view.editingRuleId) {
    const r = ruleById(view.editingRuleId);
    if (!r) return true;
    const wasActive = r.active;
    flash(r.id);
    Object.assign(r, data, { active: $('#ruleActive').checked });
    if (r.active && !wasActive) {
      // Al reanudar no se crean los meses que estuvo pausado
      const prev = shiftMonth(todayStr().slice(0, 7), -1);
      if (!r.lastMonth || r.lastMonth < prev) r.lastMonth = prev;
    }
    syncRuleShare(r, view.sharePct);
  } else {
    const r = { id: uid(), createdAt: Date.now(), active: true, lastMonth: '', ...data };
    state.recurring.push(r);
    flash(r.id, `fijo-${r.id}-${todayStr().slice(0, 7)}`); // el fijo y, si ya toca, lo de este mes
    syncRuleShare(r, view.sharePct);
  }
  save(); // el fijo, antes de lo que se apunte solo por él
  applyRecurring();
  return true;
}

/** Borra un gasto compartido para los dos. Se pregunta siempre: al otro le llega el aviso y no se puede deshacer. */
async function deleteSharedTx(t) {
  if (!await appConfirm(`Se eliminará también para ${partnerOf().name}.`,
    { title: '¿Eliminar este gasto compartido?', ok: 'Eliminar', danger: true })) return false;
  await withSharedGuard(() => {
    cancelShared(sharedById(t.sharedId));
    state.transactions = state.transactions.filter((x) => x.id !== t.id);
    save();
  });
  return true;
}

function removeInvOp(op) {
  removeWithUndo(op.op === 'sell' ? 'Venta eliminada' : op.amountOnly ? 'Aportación eliminada' : 'Compra eliminada', {
    investments: state.investments.filter((o) => o.id === op.id),
    transactions: state.transactions.filter((t) => t.investmentId === op.id),
  });
}

/** Borrar desde la lista de Movimientos (manteniendo pulsado): sin preguntar, porque se puede deshacer (salvo los compartidos). */
async function deleteFromList(id, leave) {
  const owner = profile;
  const find = () => profile === owner && state.transactions.find((x) => x.id === id);
  let t = find();
  if (!t) return;
  if (isLive(t.sharedId && sharedById(t.sharedId))) {
    await deleteSharedTx(t);
    if (profile === owner) render();
    return;
  }
  await leave(); // la fila sale de la pantalla
  t = find();    // mientras tanto se ha podido bloquear la app o borrar desde otro móvil
  if (!t) return;
  const op = t.investmentId && invById(t.investmentId);
  if (op) removeInvOp(op);
  else removeWithUndo('Movimiento eliminado', { transactions: [t] });
  render();
}

async function deleteCurrent() {
  if (view.editingSharedId) {
    const i = sharedById(view.editingSharedId);
    if (!await appConfirm(`Se borrará para ti y para ${partnerOf().name}, que recibirá un aviso.`,
      { title: '¿Eliminar este gasto compartido?', ok: 'Eliminar', danger: true })) return;
    await withSharedGuard(() => { cancelShared(i); save(); });
    closeSheet();
    render();
    return;
  } else if (view.editingRuleId) {
    if (!await appConfirm('Ya no se apuntará más. Los movimientos que ya creó se mantienen.',
      { title: '¿Eliminar este fijo?', ok: 'Eliminar', danger: true })) return;
    const id = view.editingRuleId;
    const r = ruleById(id);
    const rs = r && r.shareId && sharedById(r.shareId);
    if (isLive(rs)) {
      // Compartido: al otro ya le llega el aviso, así que no se puede deshacer
      await withSharedGuard(() => {
        cancelShared(sharedById(rs.id));
        state.recurring = state.recurring.filter((x) => x.id !== id);
        save();
      });
    } else if (r) removeWithUndo('Fijo eliminado', { recurring: [r] });
    closeSheet();
    render();
    return;
  } else if (view.editingInvId) {
    const op = invById(view.editingInvId);
    if (!op) return closeSheet();
    if (op.op === 'buy' && isBuySold(op.id)) return; // protegido: tiene ventas
    const ask = op.op === 'sell'
      ? appConfirm('También se borrará su beneficio o pérdida de Ingresos.', { title: '¿Eliminar esta venta?', ok: 'Eliminar', danger: true })
      : appConfirm('', { title: op.amountOnly ? '¿Eliminar esta aportación?' : '¿Eliminar esta compra?', ok: 'Eliminar', danger: true });
    if (!await ask) return;
    removeInvOp(op);
  } else if (view.editingId) {
    const t = state.transactions.find((x) => x.id === view.editingId);
    if (t && isLive(t.sharedId && sharedById(t.sharedId))) {
      if (!await deleteSharedTx(t)) return;
    } else {
      if (!await appConfirm('', { title: '¿Eliminar este movimiento?', ok: 'Eliminar', danger: true })) return;
      removeWithUndo('Movimiento eliminado', { transactions: state.transactions.filter((x) => x.id === view.editingId) });
    }
  } else {
    return;
  }
  closeSheet();
  render();
}

/* ---------- Aviso para hacer una copia de seguridad cada 6 meses ----------
 * De este dispositivo y de cada perfil: cuándo se hizo la última y hasta cuándo se ha aplazado.
 */
const BACKUP_MONTHS = 6;
const BACKUP_SNOOZE_DAYS = 7;
const backupKey = () => `${profile.key}-copia`;
function backupInfo() {
  try { return JSON.parse(localStorage.getItem(backupKey())) || {}; } catch { return {}; }
}
function setBackupInfo(changes) {
  try { localStorage.setItem(backupKey(), JSON.stringify({ ...backupInfo(), ...changes })); } catch (e) { console.warn('Sin espacio', e); }
}
/** Toca si han pasado 6 meses desde la última copia (o, sin ninguna, desde el primer movimiento). */
function backupDue(now = Date.now()) {
  if (!profile || !state.transactions.length) return false;
  const { last, snooze } = backupInfo();
  if (snooze > now) return false;
  const from = new Date(last || strToDate(state.transactions.reduce((a, t) => (t.date < a ? t.date : a), '9999-12-31')).getTime());
  from.setMonth(from.getMonth() + BACKUP_MONTHS);
  return from.getTime() <= now;
}
function renderBackupReminder() {
  const box = $('#backupReminder');
  if (!backupDue()) { box.replaceChildren(); return; }
  const { last } = backupInfo();
  box.replaceChildren(el('div', { class: 'card backup-card' },
    el('strong', {}, '💾 Guarda una copia de seguridad'),
    el('p', {}, (last ? `La última es del ${shortDate(dateToStr(new Date(last)))}. ` : 'Aún no has hecho ninguna en este dispositivo. ') +
      'En el iPhone, elige «Guardar en Archivos».'),
    el('div', { class: 'notif-actions' },
      el('button', { type: 'button', class: 'btn later', onclick: () => { setBackupInfo({ snooze: Date.now() + BACKUP_SNOOZE_DAYS * 86400000 }); render(); } }, 'Más tarde'),
      el('button', { type: 'button', class: 'btn accept', onclick: exportJson }, 'Descargar copia'))));
}

/* ---------- Exportar / importar ---------- */
/** Devuelve false si se ha cancelado el menú Compartir. */
async function shareOrDownload(filename, content, mime) {
  const file = new File([content], filename, { type: mime });
  // En iPhone, el menú Compartir permite guardar en Archivos / iCloud Drive o enviarlo.
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = el('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

function exportCsv() {
  if (!state.transactions.length && !state.investments.length) return appAlert('Añade algún movimiento o inversión primero.', 'No hay datos para exportar');
  // Con el apóstrofo, Excel no toma por fórmula un texto que empiece por = + - @ (los comercios vienen de fuera)
  const q = (s) => `"${String(s).replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`;
  const num = (c) => (c / 100).toFixed(2).replace('.', ',');
  const lines = ['Fecha;Tipo;Categoría;Importe;Nota'];
  const sorted = [...state.transactions].sort((a, b) => a.date.localeCompare(b.date));
  for (const t of sorted) {
    lines.push([
      t.date,
      t.type === 'expense' ? 'Gasto' : 'Ingreso',
      q(catById(t.category).name),
      num(t.type === 'expense' ? -t.amount : t.amount),
      q(t.note),
    ].join(';'));
  }
  if (state.investments.length) {
    lines.push('', 'INVERSIONES (no cuentan como gasto)', 'Fecha;Operación;Tipo;Nombre;Cantidad;Precio unidad;Total;Resultado');
    const inv = [...state.investments].sort((a, b) => a.date.localeCompare(b.date));
    for (const o of inv) {
      const d = o.op === 'sell' ? sellDetails(o) : null;
      lines.push([
        o.date,
        o.op === 'buy' ? (o.amountOnly ? 'Aportación' : 'Compra') : 'Venta',
        ASSETS[o.asset].name,
        q(o.name),
        o.amountOnly ? '' : String(o.op === 'buy' ? o.qty : d.qty).replace('.', ','),
        o.amountOnly ? '' : num(o.price),
        num(o.op === 'buy' ? buyCost(o) : d.proceeds),
        d ? num(d.pnl) : '',
      ].join(';'));
    }
  }
  // BOM para que Excel reconozca las tildes
  shareOrDownload(`gastos-${profile.id}-${todayStr()}.csv`, '﻿' + lines.join('\r\n'), 'text/csv');
}

async function exportJson() {
  const owner = profile;
  const ok = await shareOrDownload(
    `gastos-copia-${profile.id}-${todayStr()}.json`,
    JSON.stringify({ ...state, shared: shared.items, exportedAt: new Date().toISOString() }, null, 2),
    'application/json'
  );
  if (!ok || profile !== owner) return;
  setBackupInfo({ last: Date.now(), snooze: 0 });
  render();
}

async function importJson(file) {
  try {
    const raw = JSON.parse(await file.text());
    if (raw && raw.kind === 'mis-gastos-import') return importMerge(raw);
    const imported = normalize(raw);
    const msg =
      `La copia contiene ${imported.transactions.length} movimientos y ${imported.investments.length} operaciones de inversión. ` +
      `Se reemplazarán los datos actuales del perfil ${profile.name}.`;
    if (!await appConfirm(msg, { title: '¿Restaurar la copia?', ok: 'Restaurar', danger: true })) return;
    state = imported;
    retireExtra(); // la copia puede ser de cuando existía Extra
    // Los gastos compartidos de la copia que ya no estén se recuperan (sin duplicar)
    if (Array.isArray(raw.shared)) {
      const have = new Set(shared.items.map((i) => i.id));
      const back = normalizeShared({ items: raw.shared }).items.filter((i) => !have.has(i.id));
      shared.items.push(...back);
      saveShared();
    }
    syncShared();
    applyRecurring();
    save();
    render();
    appAlert(`Los datos de ${profile.name} se han recuperado de la copia.`, 'Copia restaurada');
  } catch (e) {
    appAlert(e.message, 'No se pudo restaurar la copia');
  }
}

/**
 * Importación de movimientos desde otra herramienta (p. ej. hojas de Numbers):
 * se AÑADEN a los datos actuales sin borrar nada, y los que ya estaban (mismo id)
 * se saltan, así que importar dos veces el mismo archivo no duplica.
 */
async function importMerge(raw) {
  // El archivo indica de quién son los movimientos: solo se importa en ese perfil
  if (raw.profile && raw.profile !== profile.id) {
    const who = (PROFILES.find((p) => p.id === raw.profile) || {}).name || raw.profile;
    appAlert(`Estos movimientos son de ${who}. Entra con el perfil de ${who} para importarlos.`, 'Perfil equivocado');
    return;
  }
  const incoming = normalize({ transactions: raw.transactions || [] }).transactions;
  const have = new Set(state.transactions.map((t) => t.id));
  const fresh = incoming.filter((t) => !have.has(t.id));
  const dup = incoming.length - fresh.length;
  if (!fresh.length) {
    appAlert(`Los ${incoming.length} movimientos de este archivo ya estaban en la app.`, 'Nada que importar');
    return;
  }
  const exp = fresh.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
  const inc = fresh.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
  const msg = `Se añadirán ${fresh.length} movimientos a ${profile.name}` + (raw.source ? ` (${raw.source})` : '') +
    `: ${fmt(exp)} de gastos y ${fmt(inc)} de ingresos.` +
    (dup ? ` ${dup} ya estaban y se saltan.` : '') + ' Lo que ya tienes no se toca.';
  if (!await appConfirm(msg, { title: '¿Importar movimientos?', ok: 'Importar' })) return;
  state.transactions.push(...fresh);
  save();
  render();
  appAlert(`${fresh.length} movimientos añadidos.`, 'Importación hecha');
}

/* ---------- Buscador de movimientos ---------- */
const SEARCH_PAGE = 60; // resultados que se pintan de cada vez
let searchShown = SEARCH_PAGE;
let searchType = 'all';

/** La página de detrás vuelve a moverse, salvo que el buscador siga abierto debajo. */
function unlockScroll() {
  document.body.style.overflow = $('#searchBackdrop').hidden ? '' : 'hidden';
}

function openSearch() {
  if (!profile) return;
  searchShown = SEARCH_PAGE;
  $('#searchBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  renderSearch();
  $('#searchBackdrop .sheet').scrollTop = 0;
}
function closeSearch(reset = false) {
  ghostOut($('#searchBackdrop'));
  $('#searchBackdrop').hidden = true;
  unlockScroll();
  if (reset) resetSearch();
}
function resetSearch() {
  for (const id of ['#searchText', '#searchMin', '#searchMax', '#searchYear', '#searchCat']) $(id).value = '';
  searchType = 'all';
  searchShown = SEARCH_PAGE;
}

/** Desplegables con solo los años y las categorías que se usan (conservando lo elegido). */
function fillSearchSelects() {
  const ySel = $('#searchYear'), cSel = $('#searchCat');
  const year = ySel.value, cat = cSel.value;
  const years = [...new Set(state.transactions.map((t) => t.date.slice(0, 4)))].sort().reverse();
  const opt = (value, text) => el('option', { value }, text);
  ySel.replaceChildren(opt('', 'Todos'), ...years.map((y) => opt(y, y)));
  ySel.value = years.includes(year) ? year : '';

  const groups = [['expense', 'Gastos'], ['income', 'Ingresos']].filter(([t]) => searchType === 'all' || searchType === t);
  const valid = new Set();
  cSel.replaceChildren(opt('', 'Todas'), ...groups.map(([type, label]) => {
    const used = new Set(state.transactions.filter((t) => t.type === type).map((t) => t.category));
    const order = (id) => { const i = ALL_CATS.findIndex((c) => c.id === id); return i < 0 ? 999 : i; };
    const ids = [...used].sort((a, b) => order(a) - order(b));
    ids.forEach((id) => valid.add(id));
    return el('optgroup', { label }, ids.map((id) => { const c = catById(id); return opt(id, `${c.icon} ${c.name}`); }));
  }));
  cSel.value = valid.has(cat) ? cat : '';
}

/** Movimientos que cumplen todos los filtros, del más reciente al más antiguo. */
function searchResults() {
  const words = fold($('#searchText').value).split(/\s+/).filter(Boolean);
  const year = $('#searchYear').value, cat = $('#searchCat').value;
  const min = parseAmount($('#searchMin').value), max = parseAmount($('#searchMax').value);
  return state.transactions
    .filter((t) => {
      if (searchType !== 'all' && t.type !== searchType) return false;
      if (year && !t.date.startsWith(year)) return false;
      if (cat && t.category !== cat) return false;
      const abs = Math.abs(t.amount);
      if (min > 0 && abs < min) return false;
      if (max > 0 && abs > max) return false;
      if (!words.length) return true;
      const text = fold(`${t.note} ${catById(t.category).name}`);
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

function searchRow(t) {
  const cat = catById(t.category);
  const signed = t.type === 'expense' ? -t.amount : t.amount;
  const linked = t.investmentId && invById(t.investmentId);
  const day = strToDate(t.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
  return el('button', { class: 'tx' + (t.sharedId && isLive(sharedById(t.sharedId)) ? ' shared' : '') + flashCls(t.id), style: flashStyle(t.id), type: 'button', onclick: () => (linked ? openInvSheet(linked) : openSheet(t)) },
    el('span', { class: 'cat-icon', style: `background:${cat.color}26` }, cat.icon),
    el('span', { class: 'tx-main' },
      el('div', { class: 'tx-title' }, t.note || cat.name),
      el('div', { class: 'tx-note' }, (t.recurringId ? '🔁 ' : '') + day + (t.note ? ` · ${cat.name}` : '')), sharedTag(t)),
    el('span', { class: 'tx-amount' + (t.type === 'income' ? (signed < 0 ? ' neg' : ' pos') : '') }, fmtSigned(signed)));
}

function renderSearch() {
  setActive('#searchSeg', 'type', searchType);
  fillSearchSelects();
  const list = searchResults();
  const { expense, income } = totals(list);
  const months = new Set(list.map((t) => t.date.slice(0, 7))).size;
  $('#searchSummary').replaceChildren(
    el('div', { class: 'kpis three' },
      kpi('Movimientos', list.length.toLocaleString('es-ES'), '', months ? `en ${months} mes${months === 1 ? '' : 'es'}` : null),
      kpi('Gastos', fmt(expense), expense ? 'neg' : ''),
      kpi('Ingresos', fmt(income), income > 0 ? 'pos' : income < 0 ? 'neg' : '')));

  if (!list.length) {
    $('#searchList').replaceChildren(emptyState(['me'], 'search', 'No encuentro nada', 'Prueba con otra palabra o quita algún filtro.'));
    return;
  }
  // El total de cada mes se calcula con todos los resultados, aunque no se pinten todos
  const net = new Map();
  for (const t of list) {
    const m = t.date.slice(0, 7);
    net.set(m, (net.get(m) || 0) + (t.type === 'expense' ? -t.amount : t.amount));
  }
  const out = [];
  let month = '', group = null;
  for (const t of list.slice(0, searchShown)) {
    const m = t.date.slice(0, 7);
    if (m !== month) {
      month = m;
      group = el('div', { class: 'day-group' });
      out.push(el('div', { class: 'day-header' }, el('span', {}, monthLabel(m)), el('span', {}, fmtSigned(net.get(m)))), group);
    }
    group.append(searchRow(t));
  }
  const left = list.length - searchShown;
  if (left > 0) {
    out.push(el('button', { type: 'button', class: 'search-more', onclick: () => { searchShown += SEARCH_PAGE; renderSearch(); } },
      `Mostrar más (quedan ${left.toLocaleString('es-ES')})`));
  }
  $('#searchList').replaceChildren(...out);
}

/* ---------- Sugerencias al escribir la nota ---------- */
/**
 * Notas ya usadas en movimientos del mismo tipo, con su categoría más habitual.
 * Sin texto: las más repetidas de la categoría elegida. Con texto: las que empiezan
 * igual (o tienen una palabra que empieza igual), primero las más usadas.
 */
function noteSuggestions(query, type, category, picked = false) {
  const q = fold(query.trim());
  const pickable = new Set(CATEGORIES[type].map((c) => c.id));
  const byNote = new Map();
  for (const t of manualTx(type)) {
    const note = t.note.trim();
    if (!note || !pickable.has(t.category)) continue;
    const key = fold(note);
    let s = byNote.get(key);
    if (!s) byNote.set(key, (s = { key, note, n: 0, last: '', cats: new Map() }));
    s.n += useWeight(t.date);
    if (t.date >= s.last) { s.last = t.date; s.note = note; } // se escribe como la última vez
    s.cats.set(t.category, (s.cats.get(t.category) || 0) + useWeight(t.date));
  }
  const out = [];
  for (const s of byNote.values()) {
    // Si la categoría se ha elegido a mano y la nota ya se usó en ella, se respeta
    const cat = picked && s.cats.has(category) ? category : [...s.cats.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const rank = !q ? (cat === category ? 0 : -1) : s.key.startsWith(q) ? 0 : s.key.includes(' ' + q) ? 1 : -1;
    if (rank < 0 || (s.key === q && cat === category)) continue; // ya está escrita tal cual
    out.push({ note: s.note, category: cat, n: s.n, last: s.last, rank });
  }
  const other = (x) => (x.category === category ? 0 : 1); // primero las de la categoría elegida
  return out.sort((a, b) => a.rank - b.rank || other(a) - other(b) || b.n - a.n || b.last.localeCompare(a.last)).slice(0, 10);
}

function closeNoteSug() {
  $('#noteSug').hidden = true;
  $('#noteSug').replaceChildren();
}

function renderNoteSug() {
  const input = $('#noteInput');
  if (isQuick()) { closeNoteSug(); renderFrequent(); return; }
  if (document.activeElement !== input || view.readOnly || view.formType === 'investment' || $('#simplePanel').hidden) return closeNoteSug();
  const list = noteSuggestions(input.value, view.formType, view.formCat);
  if (!list.length) return closeNoteSug();
  $('#noteSug').replaceChildren(...list.map((s) => {
    const cat = catById(s.category);
    return el('button', {
      type: 'button', class: 'note-chip', 'aria-label': `${s.note}, ${cat.name}`,
      onclick: () => {
        input.value = s.note;
        view.formCat = s.category;
        renderCatGrid();
        input.blur();
        closeNoteSug();
      },
    }, el('span', { 'aria-hidden': 'true' }, cat.icon), s.note);
  }));
  $('#noteSug').scrollLeft = 0;
  $('#noteSug').hidden = false;
  revealFocused();
}

/* ---------- Actualizaciones ---------- */
let updateReady = false; // ya está descargada una versión nueva; falta recargar

/** Recarga con la versión nueva, solo en la pantalla de bloqueo y sin nada a medio escribir. */
function applyUpdate() {
  if (!updateReady || $('#lockScreen').hidden) return;
  if ($('#loginEmail').value || $('#loginPass').value) return;
  if (lockState.pin || lockState.busy || lockState.touched) return; // ya se está tecleando el PIN: se aplicará en el próximo bloqueo
  updateReady = false;
  // Sin teclado mientras se recarga: lo que se tecleara ahora se perdería
  $('#lockWait').textContent = 'Actualizando la app…';
  showLockPanel('lockLoading');
  location.reload();
}

async function checkUpdate() {
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg) await reg.update();
  return reg;
}

/** La promesa, pero con un tiempo máximo de espera. */
function inTime(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('sin respuesta')), ms); })])
    .finally(() => clearTimeout(timer));
}

/**
 * Actualiza sin depender del sistema: mira la versión publicada y, si es otra, guarda sus archivos.
 * Se descargan todos antes de guardar ninguno, para no mezclar versiones. Devuelve si hay algo nuevo.
 */
async function updateByHand(onDownload) {
  const get = async (path) => {
    const res = await inTime(fetch(`${path}?fresh=${Date.now()}`, { cache: 'no-store' }), 15000);
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res;
  };
  const sw = await (await get('./sw.js')).text();
  const version = (sw.match(/'gastos-v(\d+)'/) || [])[1];
  if (!version) throw new Error('versión publicada desconocida');
  if (Number(version) <= Number(APP_VERSION)) return false;
  onDownload();
  const paths = [...new Set(sw.match(/'\.\/[^']*'/g).map((s) => s.slice(1, -1)))];
  const files = await Promise.all(paths.map(async (p) => {
    const res = await get(p);
    return [p, new Response(await inTime(res.blob(), 20000), { headers: { 'Content-Type': res.headers.get('Content-Type') || '' } })];
  }));
  for (const name of (await caches.keys()).filter((k) => /^gastos-v\d+$/.test(k))) {
    const cache = await caches.open(name);
    await Promise.all(files.map(([p, res]) => cache.put(p, res.clone())));
  }
  return true;
}

/** Botón de Ajustes: busca una versión nueva y la aplica. */
async function updateNow() {
  if (!('serviceWorker' in navigator)) return;
  const btn = $('#updateBtn');
  const text = btn.querySelector('.set-text');
  btn.disabled = true;
  text.textContent = 'Buscando…';
  try {
    try {
      const reg = await inTime(checkUpdate(), 8000);
      const next = reg && (reg.installing || reg.waiting);
      if (next) {
        text.textContent = 'Descargando…';
        await inTime(new Promise((ok, fail) => {
          const look = () => {
            if (next.state === 'activated') ok();
            if (next.state === 'redundant') fail(new Error('instalación fallida'));
          };
          next.addEventListener('statechange', look);
          look();
        }), 20000);
        updateReady = true;
      }
    } catch (e) {
      console.warn('El sistema no responde; se descarga directamente', e);
    }
    // El iPhone a veces no contesta, o dice que no hay nada nuevo: se comprueba con la versión publicada
    if (!updateReady) updateReady = await updateByHand(() => { text.textContent = 'Descargando…'; });
    if (updateReady) { location.reload(); return; }
    appAlert(`Tienes la última versión (${APP_VERSION}).`, 'Todo al día');
  } catch (e) {
    console.warn('No se pudo actualizar', e);
    appAlert('No se ha podido buscar la actualización. Comprueba que tienes internet e inténtalo de nuevo.', 'Sin actualizar');
  }
  btn.disabled = false;
  text.textContent = 'Buscar actualizaciones';
}

/* ---------- Apariencia: automática (la del sistema), clara u oscura ---------- */
const THEME_KEY = 'gastos-tema'; // de este dispositivo, no del perfil: se ve igual en la pantalla del PIN

function applyTheme(t) {
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t;
  else delete root.dataset.theme;
  // Color de la barra de estado: el del modo elegido (o el del sistema en automático)
  for (const m of $$('meta[data-tc]')) {
    m.media = t ? (m.dataset.tc === t ? 'all' : 'not all') : `(prefers-color-scheme: ${m.dataset.tc})`;
  }
  $$('#themeSeg button').forEach((b) => b.classList.toggle('active', b.dataset.themeOpt === (t || '')));
}

function setTheme(t) {
  if (t) localStorage.setItem(THEME_KEY, t);
  else localStorage.removeItem(THEME_KEY);
  applyTheme(t);
  renderColorsRow();
}

/* ---------- Sin zoom ---------- */
/** iOS no siempre hace caso al viewport: se anula también el gesto de pellizcar. */
function blockZoom() {
  for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
}

/* ---------- Eventos ---------- */
function bindEvents() {
  blockZoom();
  watchScroll();
  restDeco();
  $$('.segmented').forEach(slidingThumb);
  $('.search-open span').replaceChildren(lineIcon('search'));
  holdToDelete($('#txList'), '.tx', deleteFromList);
  swipePages(swipeTarget);
  dragToClose($('#backdrop'), closeSheet);
  dragToClose($('#notifBackdrop'), () => closeNotifs());
  dragToClose($('#searchBackdrop'), () => closeSearch());
  dragToClose($('#payBackdrop'), closePaySetup);
  dragToClose($('#secBackdrop'), closeSecurity);
  dragToClose($('#colorsBackdrop'), closeColors);
  $('#prevYear').addEventListener('click', () => goMonth(shiftMonth(view.month, -12)));
  $$('#yearSeg button').forEach((b) =>
    b.addEventListener('click', () => {
      if (view.yearMode !== b.dataset.mode) playEnter(b.dataset.mode === 'global' ? 1 : -1);
      view.yearMode = b.dataset.mode;
      render();
    }));
  $('#nextYear').addEventListener('click', () => goMonth(shiftMonth(view.month, 12)));
  $$('.tab-btn').forEach((b) =>
    b.addEventListener('click', () => goTab(b.dataset.tab))
  );

  $('#fab').addEventListener('click', () => {
    openSheet();
    // Desde Compartidos, el gasto nuevo ya viene marcado para compartir
    if (view.tab === 'shared') { $('#shareToggle').checked = true; updateShareUI(); updateQuickUI(); }
    dropOpen($('#backdrop'), $('#fab'));
  });
  $('#shareToggle').addEventListener('change', () => { updateShareUI(); updateQuickUI(); });
  // Importes y cantidades del formulario: solo números. En captura, para limpiar antes de que nadie lea el campo
  $('#txForm').addEventListener('input', (e) => {
    if (e.target.matches('#amountInput, [inputmode="decimal"]')) keepNumeric(e.target);
  }, true);
  $('#amountInput').addEventListener('input', () => {
    view.amountFresh = false;
    $('#amountFit').classList.remove('fresh');
    fitAmount();
    updateShareUI();
  });
  buildNumpad();
  $('#cancelBtn').replaceChildren(lineIcon('close'));
  $('#lockBack').replaceChildren(lineIcon('back'));
  dragToScroll($('#freqRow'));
  // Al tocar cualquier otra cosa se deja de escribir la nota y vuelve el teclado numérico
  $('#txForm').addEventListener('click', (e) => {
    const note = $('#noteInput');
    if (isQuick() && document.activeElement === note && !e.target.closest('#noteCard, #freqRow')) note.blur();
    // Tocar fuera del calendario lo cierra y vuelven los números (isConnected: lo tocado dentro se repinta)
    if (isQuick() && openPicker && e.target.isConnected && !e.target.closest('#numpad, #quickRow')) togglePicker(openPicker);
  });
  $('#quickShare').addEventListener('click', () => {
    $('#shareToggle').checked = !$('#shareToggle').checked;
    view.sharePct = HALF; // al activarlo, a medias
    updateShareUI();
    updateQuickUI();
  });
  $('#quickSplit').addEventListener('click', () => togglePicker('split'));
  $('#splitRange').addEventListener('input', (e) => setMyPct(Number(e.target.value)));
  $('#splitMinus').addEventListener('click', () => setMyPct(myFormPct() - 1));
  $('#splitPlus').addEventListener('click', () => setMyPct(myFormPct() + 1));
  $$('#splitPresets button').forEach((b) => b.addEventListener('click', () => setMyPct(Number(b.dataset.pct))));
  $('#quickRepeat').addEventListener('click', () => setRepeat(!isRuleForm()));
  $('#quickDay').addEventListener('click', () => togglePicker('day'));
  $('#quickStart').addEventListener('click', () => togglePicker('start'));
  $('#quickActive').addEventListener('click', () => { $('#ruleActive').checked = !$('#ruleActive').checked; updateQuickUI(); });
  $('#quickDate').addEventListener('change', (e) => {
    if (isDate(e.target.value)) $('#dateInput').value = e.target.value;
    updateQuickUI();
  });
  // En el ordenador, tocar el botón abre el calendario
  $('#quickDate').addEventListener('click', (e) => { try { e.target.showPicker(); } catch (_) { /* iOS ya lo abre */ } });
  $('#noteInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && isQuick()) { e.preventDefault(); e.target.blur(); } // vuelve al formulario, no guarda
  });
  $$('[data-bell]').forEach((b) => b.addEventListener('click', openNotifs));
  $('#notifClose').addEventListener('click', () => closeNotifs());
  $('#payOpen').addEventListener('click', openPaySetup);
  $('#payUndo').addEventListener('click', payUndo);
  $('#payToggle').addEventListener('change', (e) => paySwitch(e.target.checked));
  $('#payClose').addEventListener('click', closePaySetup);
  $('#colorsOpen').addEventListener('click', openColors);
  $('#colorsClose').addEventListener('click', closeColors);
  $('#colorsBackdrop').addEventListener('click', (e) => { if (e.target.id === 'colorsBackdrop') closeColors(); });
  $('#secOpen').addEventListener('click', openSecurity);
  $('#secClose').addEventListener('click', closeSecurity);
  $('#secBackdrop').addEventListener('click', (e) => { if (e.target.id === 'secBackdrop') closeSecurity(); });
  $('#payBackdrop').addEventListener('click', (e) => { if (e.target.id === 'payBackdrop') closePaySetup(); });
  $('#notifBackdrop').addEventListener('click', (e) => { if (e.target.id === 'notifBackdrop') closeNotifs(); });
  // Cambiar de perfil = cerrar sesión (el otro perfil pide su contraseña)
  $$('[data-profile-btn]').forEach((b) => b.addEventListener('click', lock));
  $('#lockBtn').addEventListener('click', lock);
  $('#lockBack').addEventListener('click', () => showLockChoose());
  $('#loginForm').addEventListener('submit', cloudLogin);
  $('#loginLocal').addEventListener('click', useWithoutCloud);
  $('#cloudSignOut').addEventListener('click', cloudSignOut);
  $('#cloudEnable').addEventListener('click', enableCloud);
  $('#changePinBtn').addEventListener('click', () => {
    $('#pinForm').hidden = !$('#pinForm').hidden;
    $('#pinError').hidden = true;
    if (!$('#pinForm').hidden) $('#pinOld').focus();
  });
  $('#pinForm').addEventListener('submit', changePin);
  document.addEventListener('keydown', (e) => {
    if ($('#lockScreen').hidden || !lockState.pick) return;
    if (/^\d$/.test(e.key)) { pinKey(e.key); pressLook($$('#keypad .key').find((b) => b.textContent === e.key)); }
    else if (e.key === 'Backspace') pinKey('del');
    else if (e.key === 'Escape' && !$('#lockBack').hidden) showLockChoose(); // dispositivo vinculado: solo su perfil
  });
  $('#cancelBtn').addEventListener('click', closeSheet);
  $('#backdrop').addEventListener('click', (e) => { if (e.target.id === 'backdrop') closeSheet(); });
  $('#txForm').addEventListener('submit', submitForm);
  $('#deleteBtn').addEventListener('click', deleteCurrent);
  $$('#typeSeg button').forEach((b) => b.addEventListener('click', () => setFormType(b.dataset.type)));
  $$('#opSeg button').forEach((b) => b.addEventListener('click', () => {
    view.invOp = b.dataset.op;
    $('#formError').hidden = true;
    renderInvForm();
  }));
  $$('#assetSeg button').forEach((b) => b.addEventListener('click', () => setAsset(b.dataset.asset)));
  $('#invQty').addEventListener('input', () => onBuyField('qty'));
  $('#invPrice').addEventListener('input', () => { onBuyField('price'); updateBuyTotal(); });
  $('#invTotal').addEventListener('input', () => onBuyField('total'));
  $('#invAmount').addEventListener('input', updateBuyTotal);
  $('#repeatToggle').addEventListener('change', (e) => setRepeat(e.target.checked));
  $('#repeatDayBtn').addEventListener('click', () => togglePicker('day'));
  $('#repeatStartBtn').addEventListener('click', () => togglePicker('start'));
  $('#sellPrice').addEventListener('input', updateSellPreview);
  // Buscador con desplegable
  const nameInput = $('#invName');
  nameInput.addEventListener('focus', openSuggest);
  nameInput.addEventListener('input', () => {
    if (view.invPick && nameInput.value !== view.invPick.name) {
      // Se ha cambiado el nombre elegido: se olvida el ticker/logo de la lista
      if ($('#invSymbol').value === view.invPick.symbol) $('#invSymbol').value = '';
      view.invPick = null;
    }
    $('#formError').hidden = true;
    openSuggest();
    updatePickUI();
  });
  // Al tocar la lista el campo puede perder el foco (iOS): no se cierra mientras se use la lista,
  // sino al tocar fuera de ella
  const sug = $('#invSuggest');
  let sugTouched = false; // se está usando la lista con el dedo
  sug.addEventListener('mousedown', (e) => e.preventDefault()); // ratón: el campo no pierde el foco
  nameInput.addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement !== nameInput && !sug.matches(':hover') && !sug.contains(document.activeElement) && !sugTouched) closeSuggest();
  }, 150));
  sug.addEventListener('touchstart', () => { sugTouched = true; }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    if (sug.hidden || e.target.closest('#invSuggest') || e.target === nameInput) return;
    sugTouched = false;
    if (document.activeElement !== nameInput) closeSuggest();
  });
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); nameInput.blur(); }
  });
  let logoTimer;
  $('#invSymbol').addEventListener('input', () => {
    if (view.invPick && $('#invSymbol').value.trim().toUpperCase() !== view.invPick.symbol) view.invPick = null;
    clearTimeout(logoTimer);
    logoTimer = setTimeout(updatePickUI, 400); // espera a que termine de escribir el ticker
  });
  $('#dateInput').addEventListener('change', () => {
    if (view.formType === 'investment' && view.invOp === 'sell' && !view.editingInvId) {
      renderLotList();
      updateSellPreview();
    }
  });
  $('#amountInput').addEventListener('input', () => { $('#formError').hidden = true; });
  // Escape cierra la hoja que esté encima (el formulario se abre sobre el buscador)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = [['#backdrop', closeSheet], ['#payBackdrop', closePaySetup], ['#secBackdrop', closeSecurity], ['#colorsBackdrop', closeColors],
      ['#notifBackdrop', closeNotifs], ['#searchBackdrop', closeSearch]].find(([id]) => !$(id).hidden);
    if (open) open[1]();
  });

  let following = false;
  window.addEventListener('scroll', () => {
    if (calTarget != null) releaseTarget(150); // sigue en marcha
    if (following) return;
    following = true;
    requestAnimationFrame(() => { following = false; followList(); });
  }, { passive: true });
  if (window.ResizeObserver) {
    const bar = $('#topbar'), root = document.documentElement;
    new ResizeObserver(() => { if (bar.offsetHeight) root.style.setProperty('--bar-h', bar.offsetHeight + 'px'); }).observe(bar);
    new ResizeObserver(() => {
      root.style.setProperty('--pin-h', $('#listPin').offsetHeight + 'px');
      root.style.setProperty('--seg-y', $('#listSeg').offsetTop + 'px');
    }).observe($('#listPin'));
  }

  const side = $('.list-side');
  if (window.ResizeObserver) new ResizeObserver(() => side.style.setProperty('--side-h', side.offsetHeight + 'px')).observe(side);

  let resizeTimer, shownWidth = innerWidth;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (view.tab === 'year') renderYear();
      if (view.tab === 'list' && innerWidth !== shownWidth) renderCompare(); // el teclado solo cambia el alto
      shownWidth = innerWidth;
    }, 150);
  });

  $('#budgetInput').addEventListener('change', (e) => {
    const v = e.target.value.trim();
    const cents = v ? parseAmount(v) : 0;
    if (Number.isNaN(cents)) {
      appAlert('Escribe el importe con números, por ejemplo 1500 o 1.500,50.', 'Importe no válido');
    } else {
      state.settings.budget = cents;
      save();
    }
    e.target.blur();
    renderSettings();
  });
  $('#currencySelect').addEventListener('change', (e) => {
    state.settings.currency = e.target.value;
    save();
    renderSettings();
  });

  $('#exportCsv').addEventListener('click', exportCsv);
  $('#exportJson').addEventListener('click', exportJson);
  $('#importJson').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importJson(f);
    e.target.value = '';
  });
  $('#searchOpen').addEventListener('click', openSearch);
  $('#searchClose').addEventListener('click', () => closeSearch());
  $('#searchReset').addEventListener('click', () => { resetSearch(); renderSearch(); });
  $('#searchBackdrop').addEventListener('click', (e) => { if (e.target.id === 'searchBackdrop') closeSearch(); });
  $$('#listSeg button').forEach((b) =>
    b.addEventListener('click', () => {
      const pinned = $('#listPin').classList.contains('pinned'), week = view.calWeek;
      view.listType = b.dataset.type;
      renderList();
      if (pinned) scrollToWeek(week, 'auto'); // a media lista, se sigue en la misma semana
    }));
  $$('#searchSeg button').forEach((b) =>
    b.addEventListener('click', () => { searchType = b.dataset.type; searchShown = SEARCH_PAGE; renderSearch(); }));
  for (const id of ['#searchText', '#searchMin', '#searchMax']) {
    $(id).addEventListener('input', () => { searchShown = SEARCH_PAGE; renderSearch(); });
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  }
  for (const id of ['#searchYear', '#searchCat']) {
    $(id).addEventListener('change', () => { searchShown = SEARCH_PAGE; renderSearch(); });
  }
  $('#noteInput').addEventListener('focus', renderNoteSug);
  $('#noteInput').addEventListener('input', renderNoteSug);
  // Con retardo: si se toca una sugerencia u otro campo, el toque llega antes de que se muevan
  $('#noteInput').addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement === $('#noteInput')) return;
    closeNoteSug();
    if (isQuick() && !$('#backdrop').hidden) renderFrequent();
  }, 250));
  $$('[data-device]').forEach((s) => { s.textContent = DEVICE; });
  $('#appVersion').textContent = APP_VERSION;
  $('#lockVersion').textContent = `Versión ${APP_VERSION}`;
  applyTheme(localStorage.getItem(THEME_KEY) || '');
  $$('#themeSeg button').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.themeOpt)));
  $('#updateBtn').addEventListener('click', updateNow);
  $('#deleteAll').addEventListener('click', async () => {
    if (!await appConfirm(`Se borrarán todos los movimientos, inversiones, fijos y ajustes del perfil ${profile.name}. No se puede deshacer.`,
      { title: '¿Borrar todos los datos?', ok: 'Borrar todo', danger: true })) return;
    state = defaultState();
    save();
    render();
  });
}

/* ---------- Arranque ---------- */
/* iOS no encoge la pantalla al sacar el teclado: se ajustan las hojas al hueco visible
   para que el importe (y el campo que se está escribiendo) no queden escondidos. */
let fullView = { w: 0, h: 0 }; // alto de la pantalla sin teclado
function fitViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  if (Math.abs(vv.width - fullView.w) > 1) fullView = { w: vv.width, h: 0 }; // se ha girado
  fullView.h = Math.max(fullView.h, vv.height);
  // Con el teclado de iOS abierto, ocupa el sitio del numérico y lo demás se queda donde estaba
  $('#txForm').classList.toggle('kbd', coarsePointer && fullView.h - vv.height > 120); // en el ordenador, solo es una ventana más baja
  const root = document.documentElement.style;
  root.setProperty('--vv-h', vv.height + 'px');
  root.setProperty('--vv-top', vv.offsetTop + 'px');
  revealFocused();
}

/**
 * Deja el campo en el que se escribe a la vista, entre la cabecera fija del panel y el teclado.
 * Solo desplaza el panel: mover la página entera (scrollIntoView) hacía que iOS la descolocara.
 */
function revealFocused() {
  const a = document.activeElement;
  if (!a || !a.closest || !a.matches('input, textarea')) return;
  const sheet = a.closest('.sheet');
  if (!sheet) return;
  const vv = window.visualViewport;
  const header = sheet.querySelector('.sheet-header');
  const box = sheet.getBoundingClientRect();
  const top = (header ? header.getBoundingClientRect().bottom : box.top) + 8;
  const bottom = Math.min(box.bottom, vv ? vv.offsetTop + vv.height : innerHeight) - 12;
  const own = a.getBoundingClientRect();
  if (a.id === 'invName') return fitSuggest(); // el buscador sube arriba para que se vea la lista
  // Las sugerencias de la nota van justo debajo: también tienen que quedar por encima del teclado
  const extra = a.id === 'noteInput' && !$('#noteSug').hidden ? $('#noteSug').getBoundingClientRect() : own;
  const r = { top: own.top, bottom: Math.max(own.bottom, extra.bottom) };
  if (r.top < top) sheet.scrollTop -= top - r.top;
  else if (r.bottom > bottom) sheet.scrollTop += Math.min(r.bottom - bottom, r.top - top);
}
// Al tocar un campo, el teclado tarda en abrirse: se comprueba al momento y cuando ya está fuera
document.addEventListener('focusin', () => { setTimeout(revealFocused, 50); setTimeout(revealFocused, 350); setTimeout(revealFocused, 700); });
if (window.visualViewport) {
  visualViewport.addEventListener('resize', fitViewport);
  visualViewport.addEventListener('scroll', fitViewport);
  fitViewport();
}

bindEvents();
buildKeypad();
cloudBoot(); // sincronización con la nube (si está configurada)
lock(); // al arrancar siempre se pide el PIN (y, con la nube, la primera vez el email y la contraseña)
// Hasta aquí solo se veía el color de fondo. La pantalla de entrada aparece ya terminada, toda a la vez,
// y dos fotogramas después, para que lo pesado del arranque no se coma el principio de la animación
requestAnimationFrame(() => requestAnimationFrame(() => $('#lockScreen').classList.replace('boot', 'arrive')));

// Si la app pasa más de 5 minutos en segundo plano, se bloquea otra vez.
// Al volver (o al cambiar de día) se revisan los fijos del perfil abierto.
const AUTO_LOCK_MS = 5 * 60 * 1000;
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  if (typeof cloudResume === 'function') cloudResume(); // que lleguen ya los cambios del otro
  if (profile && hiddenAt && Date.now() - hiddenAt > AUTO_LOCK_MS) { lock(); return; }
  newDayColors();
  if (applyRecurring() && $('#backdrop').hidden) render();
});
// Colores aleatorios: al cambiar de día, los del día nuevo
function newDayColors() {
  const who = document.documentElement.dataset.profile;
  if (who && paintProfile(who) && !$('#colorsBackdrop').hidden) renderColors();
}
setInterval(newDayColors, 60 * 1000);
setInterval(() => { if (applyRecurring() && $('#backdrop').hidden) render(); }, 60 * 60 * 1000);

// Pide al navegador que no borre los datos por falta de espacio
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// Funcionamiento sin conexión y actualizaciones
if ('serviceWorker' in navigator && window.isSecureContext) {
  const sw = navigator.serviceWorker;
  const hadVersion = !!sw.controller; // la primera instalación no es una actualización
  sw.addEventListener('controllerchange', () => {
    if (!hadVersion) return;
    updateReady = true;
    applyUpdate();
  });
  window.addEventListener('load', () => {
    sw.register('./sw.js', { updateViaCache: 'none' }).catch((e) => console.warn('SW no registrado', e));
  });
  // iOS reanuda la app sin recargarla: al volver se mira si hay versión nueva
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkUpdate().catch(() => {});
  });
}
