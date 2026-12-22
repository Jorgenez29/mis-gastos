'use strict';

/* =========================================================
 * Movimiento y efectos de la interfaz. Solo es presentación: la app hace lo mismo sin él.
 * - Las pantallas entran con una animación al cambiar de pestaña, mes o año (no en cada repintado).
 * - Lo que se cierra se retira con una copia ("fantasma"): así el cierre de verdad es inmediato.
 * - Con "Reducir movimiento" activado en el iPhone no se anima nada.
 * ========================================================= */

const motionOff = matchMedia('(prefers-reduced-motion: reduce)');
const motionOk = () => !motionOff.matches && document.visibilityState === 'visible';

let enterTimer = null, enterAt = 0;
/** Anima la entrada de la pantalla actual. dir: 1 desde la derecha, -1 desde la izquierda, 0 desde abajo. */
function playEnter(dir = 0) {
  const root = document.documentElement;
  delete root.dataset.enter;
  if (!motionOk()) return;
  void root.offsetWidth; // reinicia la animación si se toca muy seguido
  root.dataset.enter = dir > 0 ? 'right' : dir < 0 ? 'left' : 'up';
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
  const top = [...document.querySelectorAll('.topbar')].reduce((a, h) => Math.max(a, h.getBoundingClientRect().bottom), 0);
  const bottom = document.querySelector('.tabbar').getBoundingClientRect().top;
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
  const sheet = backdrop.querySelector('.sheet'), head = backdrop.querySelector('.sheet-header');
  let y0 = 0, t0 = 0, dy = 0, id = null;
  const set = (v) => { dy = v; sheet.style.transform = v ? `translateY(${v}px)` : ''; };
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button)) return;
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
 * Deslizar una fila a la izquierda: enseña «Borrar»; si se arrastra casi entera, la borra al soltar.
 * remove(id, leave): leave() anima la salida de la fila y avisa cuando ha terminado.
 */
const SWIPE_OPEN = 76;
function swipeToDelete(list, rowSel, remove) {
  let row = null, back = null;   // fila abierta o que se está arrastrando, y el fondo rojo que hay detrás
  let id = null, x0 = 0, y0 = 0, base = 0, dx = 0, moving = false, swallow = false;

  const place = (x, animate) => {
    dx = x;
    row.style.transition = animate ? 'transform .28s var(--ease-out)' : 'none';
    row.style.transform = x ? `translateX(${x}px)` : '';
    back.style.setProperty('--open', -x + 'px');
    back.classList.toggle('full', -x > fullAt());
  };
  const fullAt = () => Math.max(SWIPE_OPEN + 30, row.offsetWidth * 0.68);
  const shut = (animate = true) => {
    if (!row) return;
    const r = row, b = back;
    if (r.isConnected && animate) place(0, true);
    row = back = null;
    setTimeout(() => { b.remove(); if (r !== row) { r.style.transition = ''; r.style.transform = ''; r.classList.remove('swiping'); } }, animate ? 280 : 0);
  };
  const leave = (r, b) => new Promise((ok) => {
    if (!r.isConnected || !motionOk()) return ok();
    const h = r.offsetHeight;
    r.style.transition = 'transform .2s ease-in, opacity .2s, margin-bottom .22s var(--ease-out) .12s';
    r.style.transform = 'translateX(-110%)';
    r.style.opacity = '0';
    r.style.marginBottom = -(h + 8) + 'px'; // las de abajo suben a su sitio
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
  };

  document.addEventListener('pointerdown', (e) => {
    swallow = false;
    if (row && !row.isConnected) row = back = null; // la lista se ha vuelto a pintar
    if (row && !row.contains(e.target) && !back.contains(e.target)) shut();
    const r = e.target.closest(rowSel);
    if (!r || !list.contains(r) || (e.pointerType === 'mouse' && e.button) || !e.isPrimary) return;
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY; moving = false;
    base = r === row ? dx : 0;
    if (r === row) swallow = true; // tocar una fila abierta solo la cierra
  });
  document.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!moving) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { id = null; return; }
      if (Math.abs(mx) < 10 || (mx > 0 && !base)) return;
      const r = document.elementFromPoint(x0, y0)?.closest(rowSel) || row;
      if (!r) { id = null; return; }
      if (r !== row) open(r);
      moving = swallow = true;
    }
    if (!row || !row.isConnected) { id = null; moving = false; return; }
    place(Math.min(0, base + mx), false);
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (!row || !row.isConnected) return;
    if (!moving) { if (swallow) shut(); return; }
    moving = false;
    if (e.type === 'pointerup' && -dx > fullAt()) erase();
    else if (e.type === 'pointerup' && -dx > SWIPE_OPEN / 2) place(-SWIPE_OPEN, true);
    else shut();
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  // Al soltar tras deslizar no se abre el movimiento
  list.addEventListener('click', (e) => {
    if (!swallow || e.target.closest('.swipe-del')) return;
    swallow = false;
    e.stopPropagation(); e.preventDefault();
  }, true);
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
function faceSvg(who, { eyes = EYES[who], mouth = MOUTH[who] } = {}) {
  return `<svg class="face ${who}" viewBox="0 0 100 92">${FACES[who].replace('{eyes}', eyes).replace('{mouth}', mouth)}</svg>`;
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
