'use strict';

/* =========================================================
 * Movimiento y efectos de la interfaz. Solo es presentación: la app hace lo mismo sin él.
 * - Las pantallas entran con una animación al cambiar de pestaña, mes o año (no en cada repintado).
 * - Lo que se cierra se retira con una copia ("fantasma"): así el cierre de verdad es inmediato.
 * - Con "Reducir movimiento" activado en el iPhone no se anima nada.
 * ========================================================= */

const motionOff = matchMedia('(prefers-reduced-motion: reduce)');
/* Tablet y ordenador: las hojas son ventanas en el centro. La misma medida que en styles.css. */
const roomy = matchMedia('(min-width: 744px) and (min-height: 500px)');
const motionOk = () => !motionOff.matches && document.visibilityState === 'visible';

let enterTimer = null, enterAt = 0;
/** Anima la entrada de la pantalla actual. dir: 1 desde la derecha, -1 desde la izquierda, 0 desde abajo; 'month', solo crecen las barras y los gráficos. */
function playEnter(dir = 0) {
  const root = document.documentElement;
  closeTurn();
  delete root.dataset.enter;
  if (!motionOk()) return;
  void root.offsetWidth; // reinicia la animación si se toca muy seguido
  root.dataset.enter = dir === 'month' ? dir : dir > 0 ? 'right' : dir < 0 ? 'left' : 'up';
  enterAt = performance.now();
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => { delete root.dataset.enter; }, 750);
}

/**
 * Tras repintar en plena entrada (al abrir la app, la nube contesta enseguida), lo recién pintado sigue
 * la animación por donde iba. Si empezara otra vez, se vería un segundo parpadeo.
 */
function resumeEnter() {
  if (!document.documentElement.dataset.enter) return;
  const elapsed = performance.now() - enterAt;
  for (const a of document.getAnimations()) {
    if (ENTER_ANIMS.has(a.animationName) && (a.currentTime || 0) < elapsed - 20) a.currentTime = elapsed;
  }
}
const ENTER_ANIMS = new Set(['enter', 'grow-x', 'grow-y', 'pop', 'tick-in', 'badge-in']);

/** Deja una copia que se desvanece en lugar de lo que se va a cerrar. Llamar antes de ocultarlo o vaciarlo. */
function ghostOut(node, ms = 300) {
  if (!node || node.hidden || !motionOk()) return;
  const ghost = node.cloneNode(true);
  const from = node.querySelectorAll('input, select'), to = ghost.querySelectorAll('input, select');
  from.forEach((f, i) => { to[i].value = f.type === 'file' ? '' : f.value; to[i].checked = f.checked; });
  ghost.classList.add('ghost');
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  document.body.append(ghost);
  const sheet = node.querySelector('.sheet');
  if (sheet) ghost.querySelector('.sheet').scrollTop = sheet.scrollTop;
  setTimeout(() => ghost.remove(), ms);
  return ghost;
}

/** Cierre tras guardar: el botón cambia a ✓, la hoja espera un instante y baja. */
const SAVED_MS = 380;
function ghostSaved(node) {
  const ghost = ghostOut(node, SAVED_MS + (node.classList.contains('drop') ? DROP_MS + 2 * DROP_READY_MS : 300));
  if (!ghost) return null;
  ghost.classList.add('saved');
  const btn = ghost.querySelector('#numpad').hidden ? ghost.querySelector('#saveBtn') : ghost.querySelector('#numpadSave');
  btn.replaceChildren(lineIcon('check'));
  flashing.at += SAVED_MS; // el destello de lo guardado, cuando ya se ve la lista
  return ghost;
}

/* ---------- La hoja sale del botón + como una gota y, al cerrarse, vuelve a él ----------
 * Todo lo que se mueve es tamaño, posición y transparencia (transform y opacity): es lo único que el
 * iPhone anima con la gráfica, sin repintar en cada fotograma. Por eso la gota es una pieza aparte, de
 * cristal y con la silueta ya hecha, que crece desde el botón, y la hoja aparece dentro sin moverse.
 * El cristal no desenfoca lo de detrás: habría que recalcularlo en cada fotograma, y daba tirones.
 * Primero se dibuja todo, quieto, y el movimiento empieza después: así no se come los primeros fotogramas.
 */
const DROP_IN_MS = 460, DROP_MS = 340;
const DROP_FRAMES = 24;
const DROP_READY_MS = 34; // lo que se espera a que esté dibujado: dos fotogramas

const ramp = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
const mix = (a, b, s) => a + (b - a) * s;

/**
 * Silueta de la gota a su tamaño mayor, como lista de puntos [x, y]: arriba un círculo tan ancho como
 * la caja, abajo la punta redonda del botón (radio r) y los lados por la tangente, algo hundidos.
 */
function dropShape(w, h, r) {
  const R = w / 2, y1 = h - r, a = Math.asin(Math.min(0.98, (R - r) / Math.max(1, y1 - R)));
  const right = [];
  const N = 30;
  for (let i = 0; i <= N; i++) { // de lo más alto al punto de contacto
    const t = mix(-Math.PI / 2, a, i / N);
    right.push([R + R * Math.cos(t), R + R * Math.sin(t)]);
  }
  const [ax, ay] = right[N], bx = R + r * Math.cos(a), by = y1 + r * Math.sin(a), sag = 0.07 * (by - ay);
  for (let i = 1; i < 12; i++) {
    const u = i / 12, wave = Math.sin(Math.PI * u);
    right.push([mix(ax, bx, u) - sag * wave * wave, mix(ay, by, u)]);
  }
  for (let i = 0; i <= 10; i++) {
    const t = mix(a, Math.PI / 2, i / 10);
    right.push([R + r * Math.cos(t), y1 + r * Math.sin(t)]);
  }
  return right.concat(right.slice(1, -1).reverse().map(([x, y]) => [w - x, y]));
}
/** Tamaño de la gota en el momento t (0 = dentro del botón, 1 = tapa la hoja): primero se estira hacia arriba y luego se abre. */
function dropScale(t, { w, h, r }) {
  const up = ramp(t, 0, 0.7), open = ramp(t, 0.02, 0.8);
  const rise = mix(Math.pow(up, 1.6), 1 - Math.pow(1 - up, 2.4), 0.6);
  const wide = mix(Math.pow(open, 1.8), 1 - Math.pow(1 - open, 2.2), 0.55);
  return [mix(r * 0.9 / w, 1.5, wide), mix(r * 1.1 / h, 1.05, rise)];
}

/** Pone la gota en su sitio, detrás de la hoja, y la hace crecer (o encoger). from: por dónde empieza, de 0 a 1. */
function dropRun(backdrop, btn, closing, delay = 0, from = 0) {
  const sheet = backdrop.querySelector('.sheet');
  const b = btn.getBoundingClientRect(), box = backdrop.getBoundingClientRect();
  const W = sheet.offsetWidth, H = sheet.offsetHeight, r = btn.offsetWidth / 2;
  // El centro del botón, visto desde la hoja: no cambia aunque esté encogido por el toque
  const x = b.left + b.width / 2 - box.left - sheet.offsetLeft, y = b.top + b.height / 2 - box.top - sheet.offsetTop;
  const w = Math.round(Math.max(W * 1.1, 2 * Math.max(x, W - x))), h = Math.round(Math.max(y + r + 24, w * 1.3));
  const line = 'M' + dropShape(w, h, r * 1.7).map((q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L') + 'Z';

  const frame = document.createElement('div'); // lo que se salga de la hoja no se ve
  frame.className = 'drop-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `left:${sheet.offsetLeft}px;top:${sheet.offsetTop}px;width:${W}px;height:${H}px`;
  const drop = document.createElement('div');
  drop.className = 'drop-glass';
  drop.style.cssText = `left:${x - w / 2}px;top:${y + r - h}px;width:${w}px;height:${h}px`;
  // Solo medidas: aquí no entra ningún dato
  drop.innerHTML = `<svg viewBox="0 0 ${w} ${h}"><path class="glass" d="${line}"/><path class="edge" d="${line}"/></svg>`;
  frame.append(drop);
  backdrop.querySelectorAll('.drop-frame').forEach((f) => f.remove());
  sheet.before(frame);

  const time = { duration: closing ? DROP_MS : DROP_IN_MS, delay, fill: 'both' };
  const grow = [];
  for (let i = 0; i <= DROP_FRAMES; i++) {
    const t = i / DROP_FRAMES, [sx, sy] = dropScale(closing ? 1 - t : t, { w, h, r });
    grow.push({ transform: `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` });
  }
  const start = `translateY(${sheet.style.getPropertyValue('--drag') || '0px'})`; // si se arrastraba, se va desde ahí
  if (closing) sheet.style.transformOrigin = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  const anims = [
    drop.animate(grow, time),
    sheet.animate(closing
      ? [{ opacity: 1, transform: `${start} scale(1)`, easing: 'ease-in' }, { opacity: 0, transform: 'translateY(0px) scale(.94)', offset: 0.46 }, { opacity: 0, transform: 'translateY(0px) scale(.94)' }]
      // Al abrir solo aparece, ya en su sitio: si se moviera, los números bailarían hasta colocarse
      : [{ opacity: 0 }, { opacity: 0, offset: 0.34, easing: 'cubic-bezier(.3, .4, .3, 1)' }, { opacity: 1, offset: 0.86 }, { opacity: 1 }], time),
    backdrop.animate([{ opacity: closing ? 1 : 0 }, { opacity: closing ? 0 : 1 }], { ...time, easing: 'ease-out', pseudoElement: '::before' }),
  ];
  if (from) anims.forEach((a) => { a.currentTime = delay + from * time.duration; });
  anims.forEach((a) => a.pause());
  requestAnimationFrame(() => requestAnimationFrame(() => anims.forEach((a) => { if (a.playState === 'paused') a.play(); }))); // si ya se ha cancelado, nada
  if (closing) return;
  backdrop.dropAnims = anims;
  anims[0].onfinish = () => dropDone(backdrop); // ya está la hoja: fuera la gota y todo lo que ocupa
}

function dropDone(backdrop) {
  (backdrop.dropAnims || []).forEach((a) => { a.onfinish = null; a.cancel(); });
  backdrop.dropAnims = null;
  backdrop.querySelectorAll('.drop-frame').forEach((f) => f.remove());
  backdrop.classList.remove('dropping');
}
function dropOpen(backdrop, btn) {
  if (!motionOk() || roomy.matches) return; // en una ventana centrada no hay gota: aparece en su sitio
  backdrop.classList.add('drop', 'dropping');
  backdrop.querySelectorAll('.hero-art span').forEach((s) => s.classList.add('still')); // el dibujo ya está puesto: no entra a la vez que la gota
  dropRun(backdrop, btn, false);
}
/** Cuánto le faltaba por abrirse a la hoja, de 0 (abierta del todo) a 1. */
function dropLeft(backdrop) {
  const a = backdrop.dropAnims && backdrop.dropAnims[0];
  return a ? 1 - Math.min(1, (a.currentTime || 0) / DROP_IN_MS) : 0;
}
/** ghost: la copia de la hoja que se está cerrando (si no hay animaciones, no hay copia). */
function dropBack(ghost, btn, delay, from) {
  if (!ghost) return;
  dropRun(ghost, btn, true, delay, from);
  plop(btn, DROP_READY_MS + delay + (1 - from) * DROP_MS - 40);
}
/** Con una hoja abierta encima, el fondo se queda quieto. */
function restDeco() {
  const sheets = [...document.querySelectorAll('.backdrop')], deco = document.querySelector('.app-deco');
  const look = new MutationObserver(() => deco.classList.toggle('rest', sheets.some((s) => !s.hidden)));
  sheets.forEach((s) => look.observe(s, { attributeFilter: ['hidden'] }));
}
/** El botón se bambolea cuando la gota acaba de entrar. */
let plopTimer = null;
function plop(btn, delay) {
  clearTimeout(plopTimer);
  btn.classList.remove('plop');
  plopTimer = setTimeout(() => {
    btn.classList.add('plop');
    plopTimer = setTimeout(() => btn.classList.remove('plop'), 520);
  }, delay);
}

/** Sacudida corta: falta un dato. */
function shake(node) {
  if (!motionOk()) return;
  node.classList.remove('shake');
  void node.offsetWidth;
  node.classList.add('shake');
}
const clearGhosts = () => document.querySelectorAll('.ghost').forEach((g) => g.remove());

/** Un importe que cambia cuenta hasta el nuevo en menos de medio segundo. */
function countTo(node, from, to, format) {
  if (from === to || !motionOk()) return;
  const t0 = performance.now(), ms = 420;
  node.textContent = format(from);
  const step = (now) => {
    if (!node.isConnected) return;
    const p = Math.min(1, Math.max(0, (now - t0) / ms));
    node.textContent = format(p === 1 ? to : Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  setTimeout(() => { if (node.isConnected) node.textContent = format(to); }, ms + 80); // siempre acaba en el valor exacto
}

/**
 * Destello de lo recién guardado. Va por tiempo, no por elemento: al guardar, la nube hace repintar
 * la lista enseguida y el destello tiene que seguir por donde iba en la fila nueva.
 */
const FLASH_DELAY = 260; // espera a que la hoja haya bajado
const FLASH_MS = 1800;
let flashing = { ids: [], at: 0 };
function flash(...ids) { flashing = { ids: ids.filter(Boolean), at: performance.now() }; }
const isFlashing = (id) => flashing.ids.includes(id) && performance.now() - flashing.at < FLASH_DELAY + FLASH_MS;
const flashCls = (id) => (isFlashing(id) ? ' flash' : '');
const flashStyle = (id) => (isFlashing(id) ? `animation-delay:${Math.round(FLASH_DELAY - (performance.now() - flashing.at))}ms` : null);
/** Si lo guardado ha quedado fuera de la pantalla, se baja hasta ello. */
function showFlashed() {
  const row = document.querySelector('main .tab:not([hidden]) .flash');
  if (!row) return;
  const r = row.getBoundingClientRect();
  let top = [...document.querySelectorAll('.topbar')].reduce((a, h) => Math.max(a, h.getBoundingClientRect().bottom), 0);
  if (row.closest('.list-main')) top = Math.max(top, listTop()); // el calendario fijo tapa la lista (app.js)
  const bar = document.querySelector('.tabbar').getBoundingClientRect().top;
  const bottom = bar > innerHeight / 2 ? bar : innerHeight; // en pantallas anchas el menú está a la izquierda
  if (r.top >= top && r.bottom <= bottom) return;
  window.scrollBy({ top: r.top + r.height / 2 - (top + bottom) / 2, behavior: motionOk() ? 'smooth' : 'auto' });
}

/** Selectores (Gasto / Ingreso…): el fondo del elegido se desliza de uno a otro. */
function slidingThumb(seg) {
  const place = (animate) => {
    const on = seg.querySelector('button.active');
    if (!on || !on.offsetWidth) { seg.classList.remove('has-thumb'); return; }
    seg.classList.toggle('no-slide', !animate || !seg.classList.contains('has-thumb'));
    seg.classList.add('has-thumb');
    seg.style.setProperty('--tx', on.offsetLeft + 'px');
    seg.style.setProperty('--tw', on.offsetWidth + 'px');
  };
  // Solo los cambios de los botones: las clases que pone place() en el propio selector no cuentan
  new MutationObserver((list) => { if (list.some((m) => m.target !== seg)) place(true); }).observe(seg, { subtree: true, attributeFilter: ['class', 'hidden'] });
  new ResizeObserver(() => place(false)).observe(seg); // también al hacerse visible
}

/** Las hojas se cierran arrastrando su cabecera hacia abajo. */
function dragToClose(backdrop, close) {
  const sheet = backdrop.querySelector('.sheet'), head = backdrop.querySelector('.form-hero') || backdrop.querySelector('.sheet-header');
  let y0 = 0, t0 = 0, dy = 0, id = null;
  const set = (v) => { dy = v; sheet.style.transform = v ? `translateY(${v}px)` : ''; };
  head.addEventListener('pointerdown', (e) => {
    if (roomy.matches || e.target.closest('button, input, .freq-row') || (e.pointerType === 'mouse' && e.button)) return;
    id = e.pointerId; y0 = e.clientY; t0 = performance.now();
    sheet.style.transition = 'none';
    head.setPointerCapture(id);
  });
  head.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(Math.max(0, e.clientY - y0)); });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    sheet.style.transition = '';
    const fast = dy > 40 && dy / Math.max(1, performance.now() - t0) > 0.6;
    if (e.type === 'pointerup' && (dy > 120 || fast)) {
      sheet.style.setProperty('--drag', dy + 'px'); // la copia que se va sigue desde donde está
      close();
      sheet.style.removeProperty('--drag');
    }
    set(0);
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
}

/**
 * Mantener pulsada una fila enseña «Borrar» (con ratón, también el botón derecho). Solo se borra al tocar el botón.
 * Deslizar queda libre para cambiar de mes (swipePages).
 * remove(id, leave): leave() anima la salida de la fila y avisa cuando ha terminado.
 */
const DEL_OPEN = 76, HOLD_MS = 420;
function holdToDelete(list, rowSel, remove) {
  let row = null, back = null; // fila abierta y el fondo rojo que hay detrás
  let id = null, x0 = 0, y0 = 0, timer = null, swallow = false;

  const place = (x) => {
    row.style.transition = 'transform .32s var(--ease-spring)';
    row.style.transform = x ? `translateX(${x}px)` : '';
    back.style.setProperty('--open', -x + 'px');
  };
  const shut = (animate = true) => {
    if (!row) return;
    const r = row, b = back;
    if (r.isConnected && animate) place(0);
    row = back = null;
    setTimeout(() => { b.remove(); if (r !== row) { r.style.transition = ''; r.style.transform = ''; r.classList.remove('swiping'); } }, animate ? 280 : 0);
  };
  const leave = (r, b) => new Promise((ok) => {
    if (!r.isConnected || !motionOk()) return ok();
    const h = r.offsetHeight;
    r.style.transition = 'transform .2s ease-in, opacity .2s, margin-bottom .22s var(--ease-out) .12s';
    r.style.transform = 'translateX(-110%)';
    r.style.opacity = '0';
    r.style.marginBottom = -h + 'px'; // las de abajo suben a su sitio
    b.classList.add('gone');
    setTimeout(ok, 350);
  });
  const erase = () => {
    const r = row, b = back;
    if (!r) return;
    const shared = r.classList.contains('shared');
    if (shared) shut(); else row = back = null;
    remove(r.dataset.id, () => leave(r, b));
  };
  const open = (r) => {
    shut(false);
    row = r;
    r.classList.remove('flash');
    r.classList.add('swiping');
    back = document.createElement('button');
    back.type = 'button';
    back.className = 'swipe-del';
    back.setAttribute('aria-label', 'Borrar');
    back.append(lineIcon('trash'));
    back.style.top = r.offsetTop + 'px';
    back.style.height = r.offsetHeight + 'px';
    back.addEventListener('click', erase);
    r.after(back);
    void r.offsetWidth; // para que se vea abrirse
    place(-DEL_OPEN);
    swallow = true; // al levantar el dedo no se abre el movimiento
  };

  const hold = () => { clearTimeout(timer); id = null; };
  document.addEventListener('pointerdown', (e) => {
    hold();
    swallow = false;
    if (row && !row.isConnected) row = back = null; // la lista se ha vuelto a pintar
    const r = e.target.closest(rowSel);
    if (row && !back.contains(e.target)) { shut(); swallow = !!r; return; } // con una abierta, el primer toque solo la cierra
    if (!r || !list.contains(r) || e.button || !e.isPrimary) return;
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY;
    timer = setTimeout(() => { id = null; if (r.isConnected) open(r); }, HOLD_MS);
  });
  document.addEventListener('pointermove', (e) => {
    if (e.pointerId === id && Math.hypot(e.clientX - x0, e.clientY - y0) > 9) hold(); // está deslizando
  });
  document.addEventListener('pointerup', hold);
  document.addEventListener('pointercancel', hold);
  list.addEventListener('contextmenu', (e) => {
    const r = e.target.closest(rowSel);
    if (!r) return;
    e.preventDefault();
    hold();
    if (r !== row) open(r);
  });
  list.addEventListener('click', (e) => {
    if (!swallow || e.target.closest('.swipe-del')) return;
    swallow = false;
    e.stopPropagation(); e.preventDefault();
  }, true);
}

/* ---------- Cambio de mes o de año: como pasar una página ----------
 * Lo pesado (pintar el mes nuevo) se hace al empezar, no al soltar. Lo que se mueve son dos copias de lo que se ve,
 * la página de antes y la nueva; debajo, la de verdad ya está en su sitio, y se descubre al terminar. Así el dedo
 * solo arrastra dos capas ya pintadas y no hay saltos aunque la lista cambie de altura o de posición. */
const PAGE_WRAPS = '.list-side, .list-main, #txList, .cols, .col, #yearView, #globalView'; // lo de dentro se copia caja a caja
let turn = null; // { dir, tab, width, old, fresh, p, undo, land, back }; back: al terminar se queda en la de antes

/** Copia de lo que se ve de la pestaña, cada caja en su sitio exacto. */
function pageCopy(tab) {
  const area = document.querySelector('.topbar:not([hidden])').getBoundingClientRect();
  const pin = tab.querySelector('#listPin:not([hidden])'), over = pin && pin.getBoundingClientRect().top < area.bottom;
  const z = over ? Number(getComputedStyle(pin).zIndex) || 0 : 0;
  // El calendario fijo tapa los meses: la copia, también, y lo que ya ha pasado por debajo no se copia
  const top = z > 10 ? pin.getBoundingClientRect().top : 0;
  const page = document.createElement('div'), boxes = [];
  page.className = 'page-turn';
  page.inert = true;
  page.setAttribute('aria-hidden', 'true');
  Object.assign(page.style, { left: `${area.left}px`, width: `${area.width}px`, zIndex: Math.max(z, 5) });
  const copy = (node, into) => {
    if (node.hidden) return;
    const r = node.getBoundingClientRect();
    if (r.bottom < top || r.top > innerHeight) return;
    if (node === tab || node.matches(PAGE_WRAPS)) {
      const wrap = node.cloneNode(false); // sin caja propia: solo para que valgan los mismos estilos
      wrap.style.display = 'contents';
      for (const n of node.children) copy(n, wrap);
      into.append(wrap);
    } else if (r.height) {
      const box = node.cloneNode(true), first = node.firstElementChild;
      Object.assign(box.style, { position: 'absolute', margin: 0, minHeight: 0, boxSizing: 'border-box', left: `${r.left - area.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      into.append(box);
      boxes.push({ box, top: r.top, height: r.height, first: first && first.getBoundingClientRect().top });
    }
  };
  copy(tab, page);
  page.boxes = boxes;
  return page;
}
/** Al sacarlas de su sitio, algunas cajas ganan el margen de su primer hijo: se les quita. */
function settleBoxes(page) {
  const off = page.boxes.map(({ box, first }) => (first == null ? 0 : box.firstElementChild.getBoundingClientRect().top - first));
  page.boxes.forEach(({ box, top, height }, i) => {
    if (Math.abs(off[i]) < 0.5) return;
    box.style.top = `${top - off[i]}px`;
    box.style.height = `${height + off[i]}px`;
  });
}
/** Dónde va cada capa cuando se ha pasado una parte p de la página (0, la de antes; 1, la nueva). */
function turnPose({ dir, width, old, fresh }, p) {
  return [
    [old, { transform: `translate3d(${-dir * p * width}px, 0, 0)` }],
    [fresh, { transform: `translate3d(${dir * (1 - p) * width}px, 0, 0)` }],
  ];
}
function placeTurn(p) {
  turn.p = p;
  for (const [node, css] of turnPose(turn, p)) Object.assign(node.style, css);
}
/**
 * dir: 1 = lo nuevo llega por la derecha; -1 = por la izquierda. paint() pinta los datos nuevos y devuelve
 * { undo, ready, land }: deshacerlo, preparar la copia que llega y lo que empieza al terminar de llegar (el balance cuenta…).
 */
function openTurn(dir, paint) {
  closeTurn();
  delete document.documentElement.dataset.enter;
  const tab = document.querySelector('main .tab:not([hidden])');
  const old = pageCopy(tab), { undo, ready, land } = paint(), fresh = pageCopy(tab);
  fresh.classList.add('fresh'); // las barras llegan sin crecer
  ready(fresh);
  turn = { dir, tab, old, fresh, undo, land, width: parseFloat(old.style.width), p: 0, back: true };
  document.body.append(old, fresh);
  settleBoxes(old);
  settleBoxes(fresh);
  tab.classList.add('turning');
  placeTurn(0);
  return turn;
}
/** Termina ya: se ve la página de verdad (la nueva o, si se ha vuelto atrás, la de antes). landed: se queda en ella, no viene otra detrás. */
function closeTurn(landed = false) {
  if (!turn) return;
  const { tab, old, fresh, undo, land, back } = turn;
  turn = null;
  if (back) undo();
  tab.classList.remove('turning');
  old.remove();
  fresh.remove();
  if (landed && !back) land();
}
/** Sigue sola hasta el final con la velocidad que llevaba el dedo (páginas por segundo), como un muelle que no rebota. */
function finishTurn(go, speed = 0) {
  const t = turn, to = go ? 1 : 0, w = 13, x = t.p - to;
  t.back = !go;
  const v = Math.max(-w * Math.abs(x), Math.min(w * Math.abs(x), speed)); // más rápido se pasaría de largo
  const at = (s) => to + (x + (v + w * x) * s) * Math.exp(-w * s);
  let end = 0.12;
  while (end < 0.9 && Math.abs(at(end) - to) * t.width > 1) end += 0.02;
  const steps = Math.ceil(end * 60), tracks = new Map();
  for (let i = 0; i <= steps; i++) {
    for (const [node, css] of turnPose(t, i === steps ? to : at((end * i) / steps))) {
      if (!tracks.has(node)) tracks.set(node, []);
      tracks.get(node).push(css);
    }
  }
  let last;
  for (const [node, frames] of tracks) last = node.animate(frames, { duration: end * 1000, fill: 'forwards' });
  last.onfinish = () => { if (turn === t) closeTurn(true); };
}
/** Cambio con un toque (los meses y las flechas de arriba). */
function turnPage(dir, paint) {
  if (!motionOk()) { closeTurn(); paint(); return; }
  openTurn(dir, paint);
  finishTurn(true);
}

/**
 * Deslizar a los lados cambia de mes o de año: a la derecha, el anterior; a la izquierda, el siguiente.
 * target(dir) devuelve cómo pintarlo (ver openTurn) o null si ahí no hay nada que cambiar.
 */
function swipePages(target) {
  let f = null; // el dedo: { id, node, x0, y0, x, dir, far, marks, turn }

  /** Lo que ya se mueve de lado con el dedo se queda como está: el gráfico de días, las tablas anchas… */
  const busy = (node) => {
    if (node.closest('input, select, textarea, [role="slider"], .swipe-del')) return true;
    for (let n = node; n && n !== document.body; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
    }
    return false;
  };
  const EVENTS = { touchmove: move, touchend: end, touchcancel: end };
  const drop = () => {
    for (const k in EVENTS) f.node.removeEventListener(k, EVENTS[k]);
    f = null;
  };
  const start = (dir) => {
    const paint = target(dir);
    if (!paint) return drop(); // se ha bloqueado mientras tanto
    f.dir = dir;
    f.x = null; // el dedo ha seguido mientras se pintaba: se cuenta desde donde esté ahora, sin saltos
    f.far = 0;
    f.turn = motionOk() ? openTurn(dir, paint) : null;
  };
  function move(e) {
    const t = [...e.changedTouches].find((c) => c.identifier === f.id);
    if (!t) return;
    const recent = f.marks.filter((m) => e.timeStamp - m.at < 90);
    f.marks = [...(recent.length ? recent : f.marks.slice(-1)), { at: e.timeStamp, x: t.clientX }];
    if (!f.dir) {
      const mx = t.clientX - f.x0, my = t.clientY - f.y0;
      if (Math.abs(my) > 8 && Math.abs(my) >= Math.abs(mx)) { // está bajando por la lista
        closeTurn(true);
        return drop();
      }
      if (Math.abs(mx) < 10 || Math.abs(mx) < Math.abs(my) * 1.3) return;
      if (document.querySelector('.tx.swiping')) return drop(); // se ha abierto «Borrar»
      e.preventDefault();
      return start(mx > 0 ? -1 : 1);
    }
    e.preventDefault(); // que no baje la lista a la vez
    f.x ??= t.clientX;
    const far = (f.x - t.clientX) * f.dir; // px hacia la página nueva
    if (far < -12) return start(-f.dir);  // ha dado la vuelta: la del otro lado
    f.far = Math.max(0, far);
    if (f.turn && f.turn === turn) placeTurn(Math.min(1, f.far / turn.width));
  }
  function end(e) {
    if (![...e.changedTouches].some((c) => c.identifier === f.id)) return;
    const { dir, marks, far, x0, turn: mine } = f, width = mine ? mine.width : innerWidth;
    drop();
    if (!dir) return;
    const a = marks[0], b = marks[marks.length - 1];
    const speed = b.at > a.at && e.timeStamp - b.at < 70 ? ((a.x - b.x) * dir) / (b.at - a.at) : 0; // px/ms
    const go = e.type === 'touchend' && speed > -0.25 && (far > width * 0.28 || (speed > 0.25 && (x0 - b.x) * dir > 24));
    if (!mine) { if (go) target(dir)?.(); } // con «Reducir movimiento» no hay página que mover
    else if (mine === turn) finishTurn(go, (speed * 1000) / width);
  }
  addEventListener('wheel', () => closeTurn(true), { passive: true });
  for (const zone of document.querySelectorAll('main, #topbar')) {
    zone.addEventListener('touchstart', (e) => {
      if (f) { // un segundo dedo: se deja como estaba
        const mine = f.turn;
        drop();
        if (mine && mine === turn) finishTurn(false);
        if (e.touches.length > 1) return;
      }
      const t = e.changedTouches[0];
      if (e.touches.length > 1 || t.clientX < 20 || t.clientX > innerWidth - 20) return; // los bordes son del gesto de volver del iPhone
      if (document.querySelector('.tx.swiping') || !target(1) || busy(e.target)) return;
      f = { id: t.identifier, node: e.target, x0: t.clientX, y0: t.clientY, marks: [{ at: e.timeStamp, x: t.clientX }] };
      // En lo tocado y no en la zona: al pintar el mes nuevo desaparece de la lista, pero sigue recibiendo el gesto
      for (const k in EVENTS) f.node.addEventListener(k, EVENTS[k], { passive: false });
    }, { passive: true });
    zone.addEventListener('touchmove', () => {}, { passive: false }); // sin esto, el iPhone no deja frenar el desplazamiento vertical
  }
}

/* Pantallas vacías: el gato de Jorge y el panda de Ana */
const FACES = {
  cat: '<path class="f" d="M20 44 17 12 42 27zM80 44 83 12 58 27z"/><ellipse class="s" cx="50" cy="54" rx="37" ry="32"/>{eyes}<path class="f" d="M45.5 62h9L50 67z"/>{mouth}<path class="l" d="M8 56l17 3M9 69l16-3M92 56l-17 3M91 69l-16-3"/>',
  panda: '<circle class="f" cx="21" cy="23" r="13"/><circle class="f" cx="79" cy="23" r="13"/><ellipse class="s" cx="50" cy="55" rx="38" ry="33"/><ellipse class="f" cx="35" cy="53" rx="9.5" ry="12" transform="rotate(30 35 53)"/><ellipse class="f" cx="65" cy="53" rx="9.5" ry="12" transform="rotate(-30 65 53)"/>{eyes}<ellipse class="f" cx="50" cy="67" rx="5.5" ry="3.8"/>{mouth}',
};
const EYES = {
  cat: '<g class="blink"><ellipse class="f" cx="36" cy="50" rx="5" ry="7"/><ellipse class="f" cx="64" cy="50" rx="5" ry="7"/></g>',
  panda: '<g class="blink"><circle class="w" cx="37" cy="51" r="3.2"/><circle class="w" cx="63" cy="51" r="3.2"/></g>',
};
const SHUT_EYES = {
  cat: '<path class="l" d="M30 51q6 5 12 0M58 51q6 5 12 0"/>',
  panda: '<path class="l w-l" d="M32 52q5 4 10 0M58 52q5 4 10 0"/>',
};
const MOUTH = {
  cat: '<path class="l" d="M50 67v3m0 0q-4.5 5-9 1.5M50 70q4.5 5 9 1.5"/>',
  panda: '<path class="l" d="M50 70v3m0 0q-4.5 5-9 1.5M50 73q4.5 5 9 1.5"/>',
};
const HAPPY = {
  cat: { eyes: '<path class="l b" d="M29 52q7-9 14 0M57 52q7-9 14 0"/><ellipse class="blush" cx="27" cy="62" rx="6" ry="3.5"/><ellipse class="blush" cx="73" cy="62" rx="6" ry="3.5"/>',
    mouth: '<path class="f" d="M41 69h18q-1 11-9 11t-9-11z"/><path class="tongue" d="M45 77q5-4 10 0-2 3-5 3t-5-3z"/>' },
  panda: { eyes: '<path class="l b w-l" d="M31 54q6-8 12 0M57 54q6-8 12 0"/><ellipse class="blush" cx="24" cy="68" rx="6" ry="3.5"/><ellipse class="blush" cx="76" cy="68" rx="6" ry="3.5"/>',
    mouth: '<path class="f" d="M42 73h16q-1 10-8 10t-8-10z"/><path class="tongue" d="M45.5 80q4.5-3.5 9 0-2 3-4.5 3t-4.5-3z"/>' },
};
const SAD = {
  cat: { eyes: '<ellipse class="f" cx="36" cy="53" rx="5" ry="6"/><ellipse class="f" cx="64" cy="53" rx="5" ry="6"/><path class="l" d="M27 45l12-6M73 45l-12-6"/><path class="tear" d="M31 60q-5 7 0 9 5-2 0-9z"/>',
    mouth: '<path class="l" d="M42 76q8-8 16 0"/>' },
  panda: { eyes: '<circle class="w" cx="37" cy="54" r="3.2"/><circle class="w" cx="63" cy="54" r="3.2"/><path class="l" d="M27 38l11-5M73 38l-11-5"/><path class="tear" d="M29 65q-5 7 0 9 5-2 0-9z"/>',
    mouth: '<path class="l" d="M42 80q8-7 16 0"/>' },
};
function faceSvg(who, { eyes = EYES[who], mouth = MOUTH[who] } = {}, extra = '') {
  return `<svg class="face ${who}" viewBox="0 0 100 92">${FACES[who].replace('{eyes}', eyes).replace('{mouth}', mouth)}${extra}</svg>`;
}

/* El gato y el panda de la pantalla de entrada: se tapan los ojos mientras se teclea el PIN */
const PAWS = [[36, 20], [64, -20]].map(([x, turn]) => `<g class="paw"><g transform="rotate(${turn} ${x} 52)"><path class="p" d="M${x - 11.5} 104V53a11.5 11.5 0 0 1 23 0v51"/><path class="toe" d="M${x - 4} 42.5v7M${x + 4} 42.5v7"/></g></g>`).join('');
/** Dibujo del perfil dentro de su círculo. */
function mascot(p) {
  const box = document.createElement('span');
  box.className = 'mascot';
  box.dataset.p = p.id;
  box.setAttribute('aria-hidden', 'true');
  mascotMood(box, 'open');
  return box;
}
/** mood: 'open' (normal), 'happy' (PIN correcto) o 'sad' (incorrecto). */
function mascotMood(box, mood) {
  if (!box || box.dataset.mood === mood) return;
  box.dataset.mood = mood;
  if (mood !== 'open') box.classList.remove('hiding');
  const who = box.dataset.p === 'ana' ? 'panda' : 'cat';
  box.innerHTML = faceSvg(who, mood === 'happy' ? HAPPY[who] : mood === 'sad' ? SAD[who] : {}, PAWS); // dibujo fijo: aquí no entra ningún dato
}

/* ---------- Fondo: luces y billetes ---------- */
/** Al pasar de la pantalla de entrada a la app (o al revés) los billetes siguen por donde iban. */
function syncDeco(from, to) {
  const anims = (d) => (d && d.getAnimations ? d.getAnimations({ subtree: true }) : []);
  const now = anims(from).map((a) => a.currentTime);
  anims(to).forEach((a, i) => { if (now[i] != null) a.currentTime = now[i]; });
}
/** La barra de arriba es transparente hasta que pasa algo por debajo. */
function watchScroll() {
  const set = () => document.body.classList.toggle('scrolled', window.scrollY > 6);
  window.addEventListener('scroll', set, { passive: true });
  set();
}

/* ---------- Teclas que no pierden pulsaciones ----------
 * El móvil no manda «click» si se toca una tecla antes de levantar el dedo de la anterior, que es lo
 * normal al teclear rápido. Se atiende el momento de tocar; «click» queda para el teclado y VoiceOver.
 */
function pressLook(btn) {
  if (!btn) return;
  btn.classList.remove('press');
  void btn.offsetWidth;
  btn.classList.add('press');
}
/**
 * Lo pulsado actúa al apoyar el dedo, y con eso puede cambiar la pantalla antes de levantarlo (la última
 * cifra del PIN abre los avisos). El clic de ese mismo toque caería en lo que haya aparecido debajo: se
 * descarta. Otro toque ya cuenta con normalidad.
 */
function dropStrayClick(btn) {
  let timer = null;
  const end = () => {
    clearTimeout(timer);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('pointerdown', end, true);
    for (const type of ['pointerup', 'pointercancel']) document.removeEventListener(type, onUp, true);
  };
  const onUp = () => { clearTimeout(timer); timer = setTimeout(end, 500); };
  const onClick = (e) => {
    if (!e.detail) return; // con el teclado o desde el código: no viene de este toque
    end();
    if (!btn.contains(e.target)) { e.preventDefault(); e.stopPropagation(); }
  };
  document.addEventListener('click', onClick, true);
  document.addEventListener('pointerdown', end, true);
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, onUp, true);
}
function quickTap(btn, action) {
  let handled = false, timer = null;
  btn.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button) return;
    clearTimeout(timer);
    handled = true;
    pressLook(btn);
    dropStrayClick(btn);
    action();
  });
  for (const type of ['pointerup', 'pointercancel']) {
    btn.addEventListener(type, () => { clearTimeout(timer); timer = setTimeout(() => { handled = false; }, 500); });
  }
  btn.addEventListener('click', () => {
    if (handled) { handled = false; clearTimeout(timer); return; }
    action();
  });
}
const MONEY = `<svg class="money" viewBox="0 0 74 40">
  <g class="bill"><rect x="14" y="3" width="44" height="24" rx="4"/><circle cx="36" cy="15" r="6.5"/><path d="M20 9v12M52 9v12"/></g>
  <g class="coin"><ellipse cx="17" cy="33" rx="12" ry="5"/><ellipse cx="17" cy="28" rx="12" ry="5"/><ellipse cx="17" cy="23" rx="12" ry="5"/></g>
  <g class="coin"><ellipse cx="57" cy="33" rx="12" ry="5"/><ellipse cx="57" cy="28" rx="12" ry="5"/></g></svg>`;
/** El gato (Jorge) y el panda (Ana) según las cuentas. owed: a quién le deben ('cat', 'panda') o null si están en paz. amount: el nodo con el importe. */
function debtScene(owed, amount) {
  const art = document.createElement('div');
  art.className = 'debt-art' + (owed ? '' : ' peace');
  art.setAttribute('aria-hidden', 'true');
  // Dibujos fijos de este archivo: aquí no entra ningún dato
  art.innerHTML = ['cat', 'panda'].map((who) => {
    const happy = !owed || who === owed;
    return `<div class="pal ${happy ? 'happy' : 'sad'}">${faceSvg(who, (happy ? HAPPY : SAD)[who])}${who === owed ? MONEY : ''}</div>`;
  }).join(owed ? '<span class="slot"></span>' : '<svg class="heart" viewBox="0 0 24 24"><path d="M12 20.500C5 15.5 3 12 3 8.700A4.7 4.7 0 0 1 12 6.700a4.7 4.7 0 0 1 9 2c0 3.3-2 6.8-9 11.800z"/></svg>');
  if (owed) art.querySelector('.slot').replaceWith(amount); // el importe, en medio de los dos
  return art;
}

/** faces: 'cat', 'panda', 'me' (el del perfil) o 'sleep' (el del perfil, dormido). */
function emptyState(faces, icon, title, text) {
  const mine = document.documentElement.dataset.profile === 'ana' ? 'panda' : 'cat';
  const art = document.createElement('div');
  art.className = 'empty-art';
  art.setAttribute('aria-hidden', 'true');
  for (const f of faces) {
    const who = FACES[f] ? f : mine;
    // Dibujos fijos de este archivo: aquí no entra ningún dato
    art.insertAdjacentHTML('beforeend', faceSvg(who, f === 'sleep' ? { eyes: SHUT_EYES[who] } : {}));
  }
  if (faces[0] === 'sleep') art.insertAdjacentHTML('beforeend', '<span class="zzz"><i>z</i><i>z</i><i>z</i></span>');
  if (icon) { const b = document.createElement('span'); b.className = 'empty-badge'; b.append(lineIcon(icon)); art.append(b); }
  const box = document.createElement('div'), h = document.createElement('strong'), p = document.createElement('p');
  box.className = 'empty';
  h.textContent = title; p.textContent = text;
  box.append(...(faces.length ? [art] : []), h, p);
  return box;
}

/* Iconos de línea para lo que se pinta desde el código */
const ICON_PATHS = {
  card: 'M5.5 5.5h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM3.5 10h17M7 14.5h4',
  down: 'M7 10l5 5 5-5',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  pencil: 'M5 19l1-4L16.500 4.500l3 3L9 18zM14 7l3 3',
  back: 'M14.5 5.5L8 12l6.5 6.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  calendar: 'M6 5.5h12a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2zM4 10h16M8.5 3v4M15.5 3v4',
  people: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 19.5c0-3.3 2.9-5 6.5-5s6.5 1.7 6.5 5M16 4.800a3.5 3.5 0 0 1 0 6.400M18.5 15c1.9.8 3 2.3 3 4.5',
  backspace: 'M9 5.5h10.5a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H9L3 12zM12 9.5l5 5M17 9.5l-5 5',
  bell: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15zM10 21h4',
  repeat: 'M4.5 11a7.5 7.5 0 0 1 13-4l2 2M19.5 4.5V9H15M19.5 13a7.5 7.5 0 0 1-13 4l-2-2M4.5 19.5V15H9',
  trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
};
function lineIcon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'line-icon');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', ICON_PATHS[name]);
  s.append(p);
  return s;
}
