'use strict';

/* =========================================================
 * Compras pagadas con el iPhone (tarjetas de la Cartera).
 *
 * Una web no puede leer la Cartera, pero Atajos sí se entera de cada pago: una automatización
 * («Al usar cualquier tarjeta») envía el importe y el comercio a un buzón de Firestore, y la app
 * los recoge al abrirse para que solo haya que confirmarlos.
 *
 * - buzon/{clave}/compras/{id} = { compra: "8,73 €Froiz" }. La clave es larga y al azar: quien la
 *   tenga puede dejar compras, pero no leer nada (firestore.rules). La clave de cada uno se guarda
 *   en users/{uid}/meta/compras.
 * - Nada se apunta solo: el aviso de la Cartera también salta con pagos rechazados.
 * - Lo confirmado o descartado se borra del buzón unos segundos después, por si se deshace.
 * Este archivo se carga antes que app.js; solo usa sus funciones cuando ya existen.
 * ========================================================= */

const PAY_UNDO_MS = 9000; // algo más de lo que dura el aviso «Deshacer»
const PAY_WAIT_MS = 12000; // lo que se espera a internet
const pays = {
  key: '', // clave del buzón ('' = sin activar)
  checked: false, // ya se ha mirado en la nube cuál es la clave
  list: [], // compras por confirmar
  draft: {}, // id -> lo elegido en su tarjeta, antes de añadirla
  done: {}, // id -> cuándo se confirmó o descartó, hasta que desaparezca del buzón
  turn: 0, // cambia al entrar o bloquear: lo que llegue de antes no cuenta
  busy: false,
  early: null, // lo recogido mientras se teclea el PIN
  timers: [],
  switching: false, // se está activando o desactivando
  seen: false, // ya se ha visto la guía
  undo: [], // lo que aún se puede deshacer, en orden
  leaving: 0, // tarjetas saliendo de la pantalla
};

const payStore = (p) => `${p.key}-compras`;
const payTxId = (p) => `compra-${p.id}`;
const payReady = () => !!(profile && cloudMode() && cloud.user && cloud.backend && linkedProfile() === profile);

function payRead(p) {
  try { return JSON.parse(localStorage.getItem(payStore(p))) || {}; } catch { return {}; }
}
function paySave() {
  if (!profile) return;
  try { localStorage.setItem(payStore(profile), JSON.stringify({ key: pays.key, list: pays.list, done: pays.done, seen: pays.seen })); } catch (e) { console.warn('Sin espacio', e); }
}

/* ---------- Leer lo que manda el atajo ---------- */
const PAY_CURRENCIES = { '€': 'EUR', $: 'USD', US$: 'USD', '£': 'GBP' };

/** «8,73 €Froiz» → { amount: 873, currency: 'EUR', shop: 'Froiz' }. amount es 0 si no se entiende. */
function parsePayment(text) {
  const s = String(text).replace(/[\s\u00a0\u202f]+/g, ' ').trim().slice(0, 300);
  const m = s.match(/^([A-Z]{3}|[A-Z]{0,2}\$|[€£])? ?(\d[\d.,]*) ?([A-Z]{3}|[A-Z]{0,2}\$|[€£])? ?[|·,;–-]? ?(.*)$/);
  if (!m) return { amount: 0, currency: '', shop: s.replace(/^[|·,;–\- ]+/, '').slice(0, 60) };
  const [, before, number, after, shop] = m;
  const sign = after || before || '';
  const plain = /,\d{3}(,|\.|$)/.test(number) && !/\.\d{3},/.test(number) ? number.replace(/,/g, '') : number; // 1,234.56
  return { amount: parseAmount(plain) || 0, currency: PAY_CURRENCIES[sign] || sign, shop: shop.trim().slice(0, 60) };
}
function toPayment({ id, at, text }) {
  const d = new Date(at);
  return { id, at, date: dateToStr(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, ...parsePayment(text) };
}
/** ¿Se puede apuntar tal cual? No, si falta el importe o es en otra moneda. */
const payClear = (p) => p.amount > 0 && (!p.currency || p.currency === state.settings.currency);

/* ---------- Recoger las compras del buzón ---------- */
/** Al entrar: lo último que se sabía y, si ha dado tiempo, lo recogido mientras se tecleaba el PIN. */
function payEnter() {
  const saved = payRead(profile);
  pays.turn++;
  pays.busy = false;
  pays.checked = false;
  pays.key = typeof saved.key === 'string' ? saved.key : '';
  pays.list = Array.isArray(saved.list) ? saved.list : [];
  pays.done = saved.done || {};
  pays.seen = !!saved.seen;
  if (pays.early && pays.early.key === pays.key && pays.early.owner === profile) payReceive(pays.early.docs, true);
  pays.early = null;
  payWatch();
}
function payLeave() {
  pays.turn++;
  pays.busy = false;
  pays.timers.forEach(clearTimeout);
  Object.assign(pays, { key: '', checked: false, list: [], draft: {}, done: {}, early: null, timers: [], switching: false, seen: false, undo: [], leaving: 0 });
  payUndoButton();
}
/** Mira ahora y un par de veces más: el aviso de la Cartera puede tardar medio minuto en llegar. */
function payWatch() {
  pays.timers.forEach(clearTimeout);
  pays.timers = [0, 15000, 45000].map((ms) => setTimeout(payRefresh, ms));
}

/** Con la app aún bloqueada: se van trayendo, para que al entrar ya estén. No se enseña nada. */
async function payEarly() {
  const owner = linkedProfile();
  if (profile || pays.early || !owner || !cloud.user || !cloud.backend) return;
  const { key } = payRead(owner);
  if (!key) return;
  const turn = pays.turn;
  try {
    const docs = await inTime(cloud.backend.inboxList(key), PAY_WAIT_MS);
    if (turn === pays.turn && !profile) pays.early = { owner, key, docs };
  } catch (e) { /* se vuelve a mirar al entrar */ }
}

async function payRefresh() {
  if (!payReady() || pays.busy) return;
  const turn = pays.turn;
  pays.busy = true;
  try {
    if (!pays.checked) { // se ha podido activar o quitar en otro dispositivo
      const meta = await inTime(cloud.backend.getDoc(`users/${cloud.user.uid}/meta/compras`), PAY_WAIT_MS);
      if (turn !== pays.turn) return;
      const key = (meta && !meta.off && meta.key) || '';
      if (key !== pays.key) { pays.key = key; pays.list = []; pays.done = {}; paySave(); payRepaint(); }
      pays.checked = true;
    }
    if (!pays.key) return;
    const docs = await inTime(cloud.backend.inboxList(pays.key), PAY_WAIT_MS);
    if (turn === pays.turn) payReceive(docs);
  } catch (e) {
    console.warn('No se han podido mirar las compras', e);
  } finally {
    if (turn === pays.turn) pays.busy = false;
  }
}

function payReceive(docs, quiet = false) {
  const now = Date.now(), here = new Set(docs.map((d) => d.id));
  const booked = new Set(state.transactions.map((t) => t.id)); // apuntadas ya, quizá en otro dispositivo
  for (const d of docs) if (booked.has(payTxId(d)) && !(d.id in pays.done)) pays.done[d.id] = 0;
  const old = (id) => now - pays.done[id] > PAY_UNDO_MS;
  payErase(docs.map((d) => d.id).filter((id) => id in pays.done && old(id)));
  for (const id of Object.keys(pays.done)) if (!here.has(id) && old(id)) delete pays.done[id];

  const had = pays.list.map((p) => p.id).join(), known = new Set(pays.list.map((p) => p.id));
  pays.list = docs.filter((d) => !(d.id in pays.done)).map(toPayment).sort((a, b) => b.at - a.at);
  paySave();
  if (quiet || pays.list.map((p) => p.id).join() === had) return;
  payRepaint();
  const open = $$('.backdrop:not(.ghost), .dialog-backdrop:not(.ghost)').some((b) => !b.hidden);
  if (!open && pays.list.some((p) => !known.has(p.id))) openNotifs();
}
function payErase(ids) {
  if (ids.length && payReady() && pays.key) cloud.backend.commit(ids.map((id) => ({ type: 'delete', path: `buzon/${pays.key}/compras/${id}` })));
}
function payRepaint() {
  renderBell();
  if (!$('#notifBackdrop').hidden) renderNotifs();
  renderPayStatus();
}

/* ---------- Nombres de los comercios ----------
 * El iPhone a veces pasa un nombre que no dice nada («REDSYS*0231»). Se cambia una vez con el lápiz y se
 * recuerda en los ajustes (state.settings.shops): desde entonces sale siempre con el nombre elegido.
 */
const shopKey = (s) => fold(String(s)).replace(/\s+/g, ' ').trim();
/** Solo las letras, para reconocerlo aunque cambie un número («Mercadona 4821» y «Mercadona 1120»). Si son pocas, no vale. */
const shopLetters = (s) => { const k = shopKey(s).replace(/[^a-z]+/g, ' ').trim(); return k.length >= 8 ? k : ''; };
const sameShop = (a, b) => shopKey(a) === shopKey(b) || (!!shopLetters(a) && shopLetters(a) === shopLetters(b));

function shopName(shop) {
  const list = state.settings.shops || [];
  const hit = list.find((x) => shopKey(x.raw) === shopKey(shop)) || list.find((x) => sameShop(x.raw, shop));
  return hit ? hit.name : shop;
}
/** name vacío: vuelve a salir con el nombre original. */
function setShopName(shop, name) {
  const next = name.replace(/\s+/g, ' ').trim().slice(0, 60) || shop;
  state.settings.shops = (state.settings.shops || []).filter((x) => shopKey(x.raw) !== shopKey(shop));
  if (shopName(shop) !== next) state.settings.shops.push({ raw: shop, name: next }); // si ya sale así, no hay nada que recordar
  if (!state.settings.shops.length) delete state.settings.shops;
  save();
}

/* ---------- Tarjetas de las compras ---------- */
/** Lo elegido en cada tarjeta antes de añadirla: { cat, share, pick, naming, text }. */
const payDraft = (p) => (pays.draft[p.id] = pays.draft[p.id] || {});
const payName = (p) => (p.shop ? shopName(p.shop) : '');
const payCat = (p) => payDraft(p).cat || payGuess(p);

/**
 * Categoría de un comercio según lo que se puso otras veces: lo último apuntado desde ese mismo comercio
 * o, si es la primera vez, los gastos cuya nota lo menciona. null si no hay nada parecido.
 */
function payGuess(p) {
  if (!p.shop) return null;
  const pickable = new Set(CATEGORIES.expense.map((c) => c.id));
  const mine = manualTx('expense').filter((t) => pickable.has(t.category));
  const same = mine.filter((t) => t.shop && sameShop(t.shop, p.shop))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)[0];
  if (same) return same.category;
  const names = [shopKey(payName(p)), shopKey(p.shop)].filter((q) => q.length >= 3);
  const words = (a, b) => ` ${a} `.includes(` ${b} `);
  const use = new Map();
  for (const t of mine) {
    const note = shopKey(t.note);
    if (note.length < 3 || !names.some((q) => words(note, q) || words(q, note))) continue;
    use.set(t.category, (use.get(t.category) || 0) + useWeight(t.date));
  }
  return use.size ? [...use].sort((a, b) => b[1] - a[1])[0][0] : null;
}
/** Un gasto igual, ese día o el de al lado: puede que ya se apuntara a mano. */
function payTwin(p) {
  if (!payClear(p)) return null;
  const day = strToDate(p.date).getTime();
  return state.transactions.find((t) => {
    if (t.type !== 'expense' || Math.abs(strToDate(t.date).getTime() - day) > 90000000) return false; // un día (o 25 h)
    const s = t.sharedId && sharedById(t.sharedId);
    return t.amount === p.amount || (s && s.total === p.amount);
  });
}

const payDay = (ds) => {
  const d = dayLabel(ds);
  return d === 'Hoy' || d === 'Ayer' ? d : capitalize(strToDate(ds).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }));
};
const payPlain = (p) => `${(p.amount / 100).toLocaleString('es-ES', { minimumFractionDigits: 2 })} ${p.currency}`;

function payCard(p) {
  const d = payDraft(p), cat = payCat(p) && catById(payCat(p)), ok = payClear(p), twin = payTwin(p);
  const name = payName(p) || 'Compra con tarjeta', other = partnerOf();
  const redraw = (change) => { Object.assign(d, change); payRedraw(p); };
  const pick = () => redraw({ pick: !d.pick });
  const parts = ok && d.share ? splitBy(p.amount) : null;

  const head = d.naming ? payNaming(p, redraw) : el('div', { class: 'pay-head' },
    el('button', { type: 'button', class: 'pay-ico', 'aria-label': cat ? `Categoría: ${cat.name}. Cambiar` : 'Elegir categoría', onclick: pick }, cat ? cat.icon : lineIcon('card')),
    el('div', { class: 'pay-main' },
      p.shop
        ? el('button', { type: 'button', class: 'pay-name', 'aria-label': `${name}. Cambiar el nombre`, onclick: () => { redraw({ naming: true, text: name }); const i = $('#notifList .pay-naming input'); i.focus(); i.select(); } }, el('span', {}, name), lineIcon('pencil'))
        : el('div', { class: 'pay-name' }, el('span', {}, name)),
      el('div', { class: 'pay-sub' },
        cat ? el('button', { type: 'button', class: 'pay-cat', 'aria-expanded': String(!!d.pick), onclick: pick }, cat.name, lineIcon('down')) : null,
        el('span', {}, `${payDay(p.date)}, ${p.time}`))),
    el('div', { class: 'pay-amount' + (p.amount && !ok ? ' foreign' : '') }, ok ? fmt(p.amount) : p.amount ? payPlain(p) : '¿? €'));

  const share = el('button', { type: 'button', class: 'pay-share', role: 'switch', 'aria-checked': String(!!d.share), onclick: () => redraw({ share: !d.share }) },
    avatar(other),
    el('span', { class: 'pay-share-text' }, `Compartir con ${other.name}`,
      parts ? el('small', {}, `Tú ${fmt(parts.mine)} · ${other.name} ${fmt(parts.partner)}`) : null),
    el('i', { class: 'pay-switch', 'aria-hidden': 'true' }));

  return el('article', { class: 'pay-card' + (cat ? ' tinted' : ''), 'data-pay': p.id, style: cat ? `--cat:${heroColor(cat.color)}` : null, 'aria-label': name },
    cat ? el('span', { class: 'pay-art', 'aria-hidden': 'true' }, cat.icon) : null,
    head,
    !cat || d.pick ? payPicker(p, cat, redraw) : null,
    twin ? el('div', { class: 'pay-warn', role: 'note' },
      el('span', { 'aria-hidden': 'true' }, '⚠️'),
      el('span', {}, el('b', {}, `Ya tienes un gasto de ${fmt(p.amount)}`), ` (${payDay(twin.date).toLowerCase()}): ${twin.note ? `${twin.note}, ${catById(twin.category).name}` : catById(twin.category).name}. ¿Es el mismo?`)) : null,
    share,
    el('div', { class: 'pay-go' },
      el('button', { type: 'button', class: 'pay-no', onclick: () => payDrop(p) }, 'Descartar'),
      el('button', { type: 'button', class: 'pay-more', 'aria-label': 'Más opciones: fecha, nota, reparto', onclick: () => payEdit(p) }, lineIcon('more')),
      el('button', {
        type: 'button', class: 'pay-yes' + (cat ? '' : ' wait'),
        onclick: () => { if (!cat) { const row = payNode(p).querySelector('.pay-pick'); shake(row); } else if (ok) payAdd(p); else payEdit(p); },
      }, !cat ? 'Elige categoría' : !ok ? 'Poner importe' : twin ? 'Añadir igualmente' : 'Añadir')));
}

/** Categorías en fila, de más a menos usada. Al elegir una, la tarjeta se tiñe de su color. */
function payPicker(p, cat, redraw) {
  const row = el('div', { class: 'pay-pick', role: 'group', 'aria-label': 'Categoría' }, catsByUse('expense').map((c) =>
    el('button', { type: 'button', class: 'pay-opt' + (cat && c.id === cat.id ? ' on' : ''), style: `--k:${c.color}`, 'aria-pressed': String(!!cat && c.id === cat.id), onclick: () => redraw({ cat: c.id, pick: false }) },
      el('i', { 'aria-hidden': 'true' }, c.icon), el('span', {}, c.name))));
  dragToScroll(row);
  return row;
}

function payNaming(p, redraw) {
  const d = payDraft(p);
  const input = el('input', {
    type: 'text', maxlength: 60, value: d.text, 'aria-label': 'Nombre del comercio', autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'done',
    oninput: (e) => { d.text = e.target.value; },
  });
  const close = (name) => {
    d.naming = false;
    input.blur(); // con el campo activo no se repinta la lista
    if (name === undefined) return redraw({});
    setShopName(p.shop, name);
    renderNotifs(); // puede haber más compras del mismo sitio
  };
  return el('form', { class: 'pay-naming', novalidate: true, onsubmit: (e) => { e.preventDefault(); close(input.value); } },
    el('div', { class: 'pay-field' }, input,
      el('button', { type: 'button', class: 'pay-x', 'aria-label': 'Cancelar', onclick: () => close() }, lineIcon('close')),
      el('button', { type: 'submit', class: 'pay-ok', 'aria-label': 'Guardar el nombre' }, lineIcon('check'))),
    el('p', {}, 'El iPhone lo llama ', el('b', {}, `«${p.shop}»`), '. A partir de ahora saldrá siempre con el nombre que pongas.'));
}

const payNode = (p) => $$('#notifList .pay-card').find((c) => c.dataset.pay === p.id);
/** Repinta una sola tarjeta; el color pasa poco a poco del que tenía al nuevo. */
function payRedraw(p) {
  const old = payNode(p);
  if (!old) return;
  const card = payCard(p), color = card.style.getPropertyValue('--cat'), tinted = card.classList.contains('tinted');
  const from = old.querySelector('.pay-pick'), to = card.querySelector('.pay-pick');
  card.style.setProperty('--cat', old.style.getPropertyValue('--cat') || color);
  card.classList.toggle('tinted', old.classList.contains('tinted'));
  old.replaceWith(card);
  if (from && to) to.scrollLeft = from.scrollLeft;
  void card.offsetWidth;
  card.style.setProperty('--cat', color);
  card.classList.toggle('tinted', tinted);
}

/* ---------- Confirmar o descartar ---------- */
/** Ya está resuelta: deja de salir y, pasado el tiempo de deshacer, se borra del buzón. */
function payDone(p) {
  const turn = pays.turn;
  pays.done[p.id] = Date.now();
  pays.list = pays.list.filter((x) => x.id !== p.id);
  paySave();
  setTimeout(() => { if (turn === pays.turn && p.id in pays.done) { payErase([p.id]); delete pays.draft[p.id]; } }, PAY_UNDO_MS);
}
function payBack(p) {
  delete pays.done[p.id];
  pays.list = [...pays.list.filter((x) => x.id !== p.id), p].sort((a, b) => b.at - a.at);
  paySave();
}
/* Deshacer va en la cabecera del panel, donde no tapa las tarjetas: así se pueden resolver varias seguidas. Cada
 * toque recupera la última, mientras no se haya borrado del buzón. */
const payUndoable = () => (pays.undo = pays.undo.filter((u) => Date.now() - u.at < PAY_UNDO_MS - 500));
function payUndoButton() {
  const last = payUndoable().slice(-1)[0];
  $('#payUndo').hidden = !last;
  if (last) $('#payUndo').setAttribute('aria-label', `Deshacer. ${last.message}`);
}
/** Destello al añadir o descartar: se ilumina el borde, el halo se abre y se apaga. El texto se lee siempre. */
function payUndoFlash() {
  const b = $('#payUndo'), grow = motionOk() ? 1.1 : 1; // con «Reducir movimiento», solo la luz
  if (b.hidden) return;
  b.getAnimations().forEach((a) => a.cancel()); // con toques seguidos, vuelve a empezar
  b.animate([
    { background: 'rgba(255, 255, 255, .22)', boxShadow: '0 0 0 0 #fff, 0 0 0 0 rgba(255, 255, 255, .75)', transform: 'none' },
    { background: 'rgba(255, 255, 255, .4)', boxShadow: '0 0 0 2px #fff, 0 0 18px 5px rgba(255, 255, 255, .75)', transform: `scale(${grow})`, offset: 0.25 },
    { background: 'rgba(255, 255, 255, .22)', boxShadow: '0 0 0 10px rgba(255, 255, 255, 0), 0 0 18px 5px rgba(255, 255, 255, 0)', transform: 'none' },
  ], { duration: 650, easing: 'ease-out' });
}
async function payUndo() {
  const owner = profile, turn = pays.turn, last = payUndoable().pop();
  payUndoButton();
  if (!last || !await last.undo() || profile !== owner || turn !== pays.turn) return;
  render();
  if (!$('#notifBackdrop').hidden) renderNotifs();
}

/** Tras resolver una, la tarjeta se va por su lado (dir) y el hueco se cierra. Si no queda nada que ver, se cierra el panel. */
async function payAfter(p, dir, message, undo) {
  const turn = pays.turn, card = payNode(p);
  pays.undo.push({ at: Date.now(), message, undo });
  setTimeout(() => { if (turn === pays.turn) payUndoButton(); }, PAY_UNDO_MS);
  const rest = () => { const { actions, infos } = myNotifications(); return [actions, infos]; };
  notifHead(...rest());
  payUndoFlash();
  if (card && motionOk()) {
    pays.leaving++;
    card.inert = true;
    const h = `${card.offsetHeight}px`, gone = { opacity: 0, transform: `translateX(${dir * 70}px) scale(.96)` };
    await card.animate([
      { opacity: 1, transform: 'none', height: h, marginBottom: '12px' }, { ...gone, height: h, marginBottom: '12px', offset: 0.45 },
      { ...gone, height: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' },
    ], { duration: 260, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {});
    if (turn !== pays.turn) return; // se ha bloqueado mientras tanto
    card.remove();
    if (--pays.leaving) return; // hay otra saliendo: se repinta todo al acabar la última
  }
  render();
  if ($('#notifBackdrop').hidden) return;
  if (pays.list.length || rest().some((l) => l.length)) return renderNotifs();
  closeNotifs();
  if (payUndoable().length) showUndo(payUndoable().slice(-1)[0].message, payUndo, 3000); // ya no hay panel: aviso breve
}

function payAdd(p) {
  const category = payCat(p), share = !!payDraft(p).share;
  let tx = state.transactions.find((t) => t.id === payTxId(p));
  if (!tx) {
    tx = addTx({ id: payTxId(p), type: 'expense', amount: p.amount, category, date: p.date, note: payName(p), shop: p.shop || undefined }, share ? HALF : null);
    save();
  }
  payDone(p);
  const text = `${payName(p) || catById(category).name}: ${fmt(p.amount)}${share ? ` a medias con ${partnerOf().name}` : ` en ${catById(category).name}`}`;
  payAfter(p, 1, text, async () => {
    const drop = () => { state.transactions = state.transactions.filter((t) => t.id !== tx.id); save(); };
    if (!isLive(tx.sharedId && sharedById(tx.sharedId))) drop();
    else if (!await withSharedGuard(() => { cancelShared(sharedById(tx.sharedId)); drop(); })) return false;
    payBack(p);
    return true;
  });
}
function payDrop(p) {
  payDone(p);
  payAfter(p, -1, 'Compra descartada', () => { payBack(p); return true; });
}
/** Abre el formulario con la compra ya puesta: para cambiar la fecha, la nota, el reparto… */
function payEdit(p) {
  const ok = payClear(p);
  closeNotifs();
  openSheet(null, {
    amount: ok ? p.amount : 0, date: p.date, note: payName(p), category: payCat(p), share: !!payDraft(p).share,
    info: ok ? '' : p.amount ? `Pagaste ${payPlain(p)}: pon el importe en ${state.settings.currency}.` : 'El iPhone no ha pasado el importe de esta compra: ponlo tú.',
  });
  view.pay = p;
}
/** Tras guardar una desde el formulario: si quedan más, se vuelve a la lista. */
function payNext() {
  if (!pays.list.length) return;
  const turn = pays.turn;
  setTimeout(() => {
    if (turn === pays.turn && pays.list.length && $$('.backdrop:not(.ghost), .dialog-backdrop:not(.ghost)').every((b) => b.hidden)) openNotifs();
  }, 1300);
}

/* ---------- Ajustes: activarlo y guía del atajo ---------- */
function renderPayStatus() {
  const toggle = $('#payToggle');
  if (!pays.switching) toggle.checked = !!pays.key; // mientras cambia, se queda donde se ha puesto
  toggle.disabled = !!pays.switching;
  if (!$('#payBackdrop').hidden) renderPaySetup();
}
function openPaySetup() {
  if (!profile) return;
  if (pays.key && !pays.seen) { pays.seen = true; paySave(); }
  renderPaySetup();
  $('#payBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  $('#payBackdrop .sheet').scrollTop = 0;
}
function closePaySetup() {
  if ($('#payBackdrop').hidden) return;
  ghostOut($('#payBackdrop'));
  $('#payBackdrop').hidden = true;
  unlockScroll();
}

function copyRow(label, text) {
  const hint = el('span', { class: 'copy-do' }, 'Copiar');
  return el('button', {
    type: 'button', class: 'copy-row', 'aria-label': `Copiar ${label}`,
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(text);
        hint.textContent = 'Copiado ✓';
        setTimeout(() => { hint.textContent = 'Copiar'; }, 1800);
      } catch (e) {
        appAlert(text, 'Cópialo a mano');
      }
    },
  }, el('code', {}, text), hint);
}

/** Cómo queda la automatización: captura real de lo que ya hay y, debajo, dibujada, la acción que se añade. */
function shortcutFigure() {
  const chip = (t) => el('span', { class: 'sc-chip' }, t);
  const row = (name, ...value) => el('div', { class: 'sc-row' }, el('span', {}, name), el('span', { class: 'sc-value' }, ...value));
  const field = (name, ...value) => el('div', { class: 'sc-row sc-field' }, el('i', { class: 'sc-minus' }), el('span', {}, name), el('span', { class: 'sc-value' }, ...value), el('i', { class: 'sc-grip' }));
  const add = () => el('div', { class: 'sc-row sc-field sc-add' }, el('i', { class: 'sc-plus' }), el('span', {}, 'Añadir nuevo campo'));
  const inside = (name) => el('p', { class: 'sc-inside' }, 'Al tocar ', el('b', {}, '«1 ítem»'), ' de ', el('b', {}, name), ' se abre otra pantalla:');
  const item = () => el('span', { class: 'sc-tap' }, '1 ítem');
  const tray = svg('svg', { viewBox: '0 0 24 24', class: 'line-icon' });
  tray.append(svg('path', { d: 'M8.500 8H7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1.500M12 4v10M9 11.200l3 3 3-3' }));
  return el('figure', { class: 'sc' },
    el('img', { src: 'icons/automatizacion.webp', width: 780, height: 311, alt: 'Atajos: «Al usar Cualquier tarjeta» y, debajo, «Mostrar notificación» con Importe y Comercio.' }),
    el('div', { class: 'sc-card' },
      el('div', { class: 'sc-head' }, el('span', { class: 'sc-ico' }, tray), el('span', {}, 'Obtener contenido de ', chip('https://firestore…'))),
      row('Método', 'POST'), row('Cabeceras', '›'), row('Cuerpo de la solicitud', 'JSON'),
      field('fields', item()), add()),
    inside('fields'),
    el('div', { class: 'sc-card' }, field('compra', item()), add()),
    inside('compra'),
    el('div', { class: 'sc-card' }, field('stringValue', chip('Importe'), chip('Comercio')), add()),
    el('figcaption', {}, 'Los dos primeros bloques son una captura real. El resto es un dibujo hecho a partir de la pantalla de un iPhone: puede cambiar algún detalle.'));
}

function renderPaySetup() {
  const p = (...c) => el('p', { class: 'pay-text' }, ...c), b = (t) => el('b', {}, t);
  const title = (t) => el('h2', { class: 'section-title' }, t), step = (...c) => el('li', {}, ...c);
  const can = cloudMode() && cloud.user, on = !!(can && pays.key);
  $('#payBody').replaceChildren(...[
    title('Qué hace'),
    el('div', { class: 'card pay-about' },
      p('Cada vez que pagas con el iPhone, un atajo manda a la app el importe y el comercio. Al abrirla te salen las compras nuevas y solo tienes que confirmarlas o descartarlas. Nada se apunta sin que tú lo digas.'),
      p('Si un comercio llega con un nombre raro, cámbialo con el lápiz: la próxima vez ya saldrá con el tuyo.'),
      p(b('Sí: '), 'pagos en tiendas con cualquier tarjeta de tu Cartera.'),
      p(b('No: '), 'lo que pagues con la tarjeta de plástico. Con las compras por internet no es seguro que salte.'),
      can ? null : p(`Para usarlo hace falta tener la sincronización activada y la sesión iniciada en este ${DEVICE}.`),
      can && !on ? el('button', { type: 'button', class: 'btn accept wide', disabled: !!pays.switching, onclick: payEnable }, 'Activar') : null),
    title('Así queda la automatización'),
    shortcutFigure(),
    title('Paso a paso'),
    el('ol', { class: 'pay-steps' },
      step(p('En la app ', b('Atajos'), ' entra en ', b('Automatización'), ', pulsa ', b('+'), ' y elige ', b('Cartera'), ' (o «Transacción»). Marca todas tus tarjetas y que se ejecute sin pedir confirmación. Si ya la tienes, ábrela.')),
      step(p('Añade ', b('Mostrar notificación'), ' con ', b('Importe'), ' y ', b('Comercio'), ', como en la captura. Es opcional: sirve para ver que el atajo ha saltado.')),
      step(p('Añade la acción ', b('Obtener contenido de URL'), ' y pega tu dirección en «URL»:'),
        on ? copyRow('la dirección', cloud.backend.inboxUrl(pays.key)) : p(el('em', {}, 'Aparecerá aquí cuando lo actives, con el botón de arriba.'))),
      step(p('Despliega esa acción con la flecha ', b('›'), '. En «Método» pon ', b('POST'), ' y en «Cuerpo de la solicitud», ', b('JSON'), '. «Cabeceras» se deja como está.')),
      step(p('Pulsa ', b('Añadir nuevo campo'), ' › ', b('Diccionario'), '. En «Clave» pega:'), copyRow('el primer nombre', 'fields')),
      step(p('En la fila de ', b('fields'), ', toca ', b('«0 ítems»'), '. Se abre otra pantalla. ', b('Ahí dentro'), ', pulsa ', b('Añadir nuevo campo'), ' › ', b('Diccionario'), ' y en «Clave» pega:'), copyRow('el segundo nombre', 'compra')),
      step(p('En la fila de ', b('compra'), ', toca su ', b('«0 ítems»'), '. Se abre otra pantalla. ', b('Ahí dentro'), ', pulsa ', b('Añadir nuevo campo'), ' › ', b('Texto'), ' y en «Clave» pega:'), copyRow('el tercer nombre', 'stringValue')),
      step(p('En el valor de ese texto, inserta ', b('Importe'), ' y ', b('Comercio'), ', igual que en la notificación.')),
      step(p('Vuelve atrás y compruébalo: en la pantalla principal solo se ve ', b('fields'), ', con ', b('«1 ítem»'), '.'))),
    el('div', { class: 'pay-warn pay-tip', role: 'note' }, el('span', { 'aria-hidden': 'true' }, '⚠️'),
      el('span', {}, b('¿Ves fields, compra y otro campo uno debajo de otro? '), 'Así no funciona: tienen que ir uno dentro de otro. Deja solo fields, borra los demás con el botón rojo «–» y sigue desde el paso 6.')),
    p('Pega los tres nombres en vez de escribirlos: tienen que ir tal cual, con sus mayúsculas y minúsculas.'),
    title('Probarlo sin pagar'),
    el('ol', { class: 'pay-steps' },
      step(p('Entra otra vez en ', b('fields'), ' › ', b('compra'), ' y pega esto en el valor, justo ', b('delante de Importe'), ', sin borrar nada:'), copyRow('la compra de prueba', '1,00 €Prueba del atajo')),
      step(p('Vuelve a la pantalla principal y pulsa ', b('▶'), '. Si pregunta si puede conectarse a firestore.googleapis.com, elige ', b('Permitir siempre'), '.')),
      step(p('Abre la app. Tiene que salir «Prueba del atajo» por 1,00 €: descártala.')),
      step(p(b('Borra el texto que pegaste'), ' y deja solo Importe y Comercio. Si no, todas tus compras saldrían como 1,00 €.'))),
    p('Si no sale, revisa la dirección, que ponga POST y que cada campo esté dentro del anterior.'),
    ...((state.settings.shops || []).length ? [
      title('Nombres que has cambiado'),
      el('div', { class: 'card list-group' }, state.settings.shops.map((x) => el('div', { class: 'row pay-alias' },
        el('span', { class: 'tx-main' }, el('div', { class: 'tx-title' }, x.name), el('div', { class: 'tx-note' }, `En el iPhone: ${x.raw}`)),
        el('button', { type: 'button', class: 'text-btn', 'aria-label': `Quitar el nombre ${x.name}`, onclick: () => { setShopName(x.raw, ''); renderPaySetup(); } }, 'Quitar')))),
    ] : []),
    ...(on ? [
      el('button', { type: 'button', class: 'btn accept wide', onclick: payTest }, 'Enviar una compra de prueba'),
      el('p', { class: 'footnote' }, 'La dirección es solo tuya: no la compartas. Con ella se pueden añadir compras a tu lista, pero no ver tus datos. Si alguien más la tiene, cámbiala.'),
      el('button', { type: 'button', class: 'text-btn pay-off', disabled: !!pays.switching, onclick: payNewAddress }, 'Cambiar la dirección'),
    ] : []),
  ].filter(Boolean));
}

function newPayKey() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32 letras: cada byte vale igual para todas
  return [...crypto.getRandomValues(new Uint8Array(32))].map((n) => abc[n % 32]).join('');
}
/* Apagado de fábrica. En users/{uid}/meta/compras: { key } encendido, { key, off: true } apagado. Al apagarlo se
 * quita el buzón (el atajo ya no puede dejar nada), pero la clave se guarda: al encenderlo vale el mismo atajo. */
const payMeta = () => `users/${cloud.user.uid}/meta/compras`;
const payRules = 'Falta publicar las reglas nuevas en Firebase (Firestore Database › Reglas, con el contenido de firestore.rules). Solo hay que hacerlo una vez.';

/** Hace el cambio con el interruptor quieto. Si algo falla, avisa y todo se queda como estaba. */
async function payChange(failed, job) {
  if (pays.switching) return;
  if (!payReady()) {
    renderPayStatus();
    return appAlert(cloudMode() ? 'Comprueba que tienes internet e inténtalo de nuevo.' : `Hace falta tener la sincronización activada y la sesión iniciada en este ${DEVICE}.`, failed);
  }
  const turn = pays.turn;
  pays.switching = true;
  renderPayStatus();
  try {
    const key = await job();
    if (key !== undefined && turn === pays.turn) {
      if (key !== pays.key) Object.assign(pays, { key, list: [], draft: {}, done: {} });
      pays.checked = true;
      paySave();
    }
  } catch (e) {
    console.warn(failed, e);
    if (e && e.code === 'permission-denied') appAlert(payRules, 'Firebase aún no lo permite');
    else appAlert('Comprueba que tienes internet e inténtalo de nuevo.', failed);
  } finally {
    pays.switching = false;
    if (profile) payRepaint();
  }
}
/** Vacía y quita el buzón. Devuelve null si había compras por confirmar y se prefiere no perderlas. */
async function payCloseOps(title, ok, always = '') {
  const key = pays.key, docs = await inTime(cloud.backend.inboxList(key), PAY_WAIT_MS);
  const n = docs.filter((d) => !(d.id in pays.done)).length;
  const lost = n ? `Se ${n === 1 ? 'perderá la compra que está' : `perderán las ${n} compras que están`} por confirmar. Lo que ya has apuntado no se toca.` : '';
  if ((lost || always) && !await appConfirm([always, lost].filter(Boolean).join(' '), { title, ok, danger: true })) return null;
  if (!payReady() || pays.key !== key) return null; // se ha bloqueado mientras tanto
  return [...docs.slice(0, 400).map((d) => ({ type: 'delete', path: `buzon/${key}/compras/${d.id}` })), { type: 'delete', path: `buzon/${key}` }];
}
// Con transact se espera a que el servidor lo confirme: hasta entonces no se da por hecho
const payCommit = (ops) => inTime(cloud.backend.transact([], () => ops), PAY_WAIT_MS);

const payEnable = () => payChange('No se pudo activar', async () => {
  const uid = cloud.user.uid, meta = await inTime(cloud.backend.getDoc(payMeta()), PAY_WAIT_MS);
  const key = (meta && meta.key) || newPayKey();
  if (!meta || !meta.key || meta.off) { // si no, ya se activó en otro dispositivo
    await payCommit([{ type: 'set', path: `buzon/${key}`, data: { uid } }, { type: 'set', path: payMeta(), data: { key } }]);
  }
  return key;
});
const payDisable = () => payChange('No se pudo desactivar', async () => {
  const ops = await payCloseOps('¿Desactivar?', 'Desactivar');
  if (!ops) return undefined;
  await payCommit([...ops, { type: 'set', path: payMeta(), data: { key: pays.key, off: true } }]);
  return '';
});
const payNewAddress = () => payChange('No se pudo cambiar', async () => {
  const ops = await payCloseOps('¿Cambiar la dirección?', 'Cambiar', 'La de ahora dejará de funcionar y tendrás que pegar la nueva en el atajo.');
  if (!ops) return undefined;
  const key = newPayKey();
  await payCommit([...ops, { type: 'set', path: `buzon/${key}`, data: { uid: cloud.user.uid } }, { type: 'set', path: payMeta(), data: { key } }]);
  return key;
});
/** El interruptor de Ajustes. La primera vez, al encenderlo, se abre la guía: falta preparar el atajo. */
async function paySwitch(on) {
  if (!on) return payDisable();
  const first = !payRead(profile).seen;
  await payEnable();
  if (first && pays.key && profile && !$('#tab-settings').hidden) openPaySetup();
}
/** Manda una compra como lo haría el atajo (sin sesión), para saber que el buzón funciona. */
async function payTest(ev) {
  const btn = ev.currentTarget;
  btn.disabled = true;
  try {
    const res = await inTime(fetch(cloud.backend.inboxUrl(pays.key), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { compra: { stringValue: '1,00 €Compra de prueba' } } }),
    }), PAY_WAIT_MS);
    if (!res.ok) throw new Error(`buzón: ${res.status}`);
    closePaySetup();
    payWatch();
  } catch (e) {
    console.warn('Prueba fallida', e);
    appAlert('Comprueba que tienes internet y que las reglas de firestore.rules están publicadas en Firebase.', 'La prueba no ha llegado');
  }
  btn.disabled = false;
}
