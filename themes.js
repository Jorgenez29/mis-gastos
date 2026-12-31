'use strict';

/* =========================================================
 * Ajustes › Apariencia: los temas de color que puede llevar un perfil y el modo aleatorio (uno distinto cada día).
 *
 * Sin elegir nada, cada perfil lleva el suyo (styles.css): Jorge el azul y Ana el violeta. Con otro tema,
 * <html> lleva data-pal y sus colores van en una hoja de estilo que se escribe aquí.
 * La elección va en los ajustes del perfil (state.settings.colors), así que llega a sus otros dispositivos:
 *   { pal: 'bn' }                        siempre ese
 *   { random: true, from: ['bn', …] }    uno al día entre esos (sin «from», entre todos)
 * Este archivo se carga en <head>, antes de pintar nada; la parte de Ajustes solo usa app.js cuando ya existe.
 * ========================================================= */

/* a: color principal · h: degradado de botones y cabeceras (uno solo = liso) · b: segundo color · bg: fondo.
 * kind: 'gris' (blanco y negro), 'liso' (sin luces ni sombras) o 'vivo' (liso, con el botón principal en el color b). */
const THEMES = [
  { id: 'azul', name: 'Azul',
    light: { a: '#2577c4', h: ['#2577c4', '#4497dc', '#72b6ea'], b: '#d7263d', bg: '#eef5fc' },
    dark: { a: '#8ac3ee', h: ['#1c5f9e', '#3584c9', '#5ea9e4'], b: '#ff5a6a', bg: '#0d1724', card: '#172538', on: '#0a2540' } },
  { id: 'violeta', name: 'Violeta',
    light: { a: '#8250df', h: ['#6a3bd2', '#8c62e6', '#b79af3'], b: '#e0457b', bg: '#f6f2fd' },
    dark: { a: '#b392f0', h: ['#4b2398', '#6d43c9', '#9572e6'], b: '#ff7aa8', bg: '#17111f', card: '#241b33', on: '#1f0b40' } },
  { id: 'bn', name: 'Blanco y negro', kind: 'gris',
    light: { a: '#111111', h: ['#0a0a0a'], b: '#8a8a8a', bg: '#ffffff' },
    dark: { a: '#f5f5f5', h: ['#363636'], b: '#9a9a9a', bg: '#000000', card: '#161616', on: '#000000' } },
  { id: 'crema', name: 'Crema y negro', kind: 'liso',
    light: { a: '#2a241b', h: ['#1c1812'], b: '#b59b6a', bg: '#fbf8f1' },
    dark: { a: '#f0e6d2', h: ['#3d372b'], b: '#c9b07d', bg: '#110f0b', card: '#1e1b15', on: '#1c1812' } },
  { id: 'dorado', name: 'Negro y dorado', kind: 'vivo',
    light: { a: '#856404', h: ['#0a0a0a'], b: '#e3b341', bg: '#ffffff' },
    dark: { a: '#edc55f', h: ['#363636'], b: '#e3b341', bg: '#000000', card: '#161616', on: '#241a00' } },
  { id: 'lima', name: 'Negro y lima', kind: 'vivo',
    light: { a: '#52700a', h: ['#0a0a0a'], b: '#b7e23b', bg: '#ffffff' },
    dark: { a: '#c6ec5a', h: ['#363636'], b: '#b7e23b', bg: '#000000', card: '#161616', on: '#1a2400' } },
  { id: 'coral', name: 'Negro y coral', kind: 'vivo',
    light: { a: '#b8432a', h: ['#0a0a0a'], b: '#ff8a6b', bg: '#ffffff' },
    dark: { a: '#ffa38a', h: ['#363636'], b: '#ff8a6b', bg: '#000000', card: '#161616', on: '#330e04' } },
  { id: 'turquesa', name: 'Negro y turquesa', kind: 'vivo',
    light: { a: '#0b7570', h: ['#0a0a0a'], b: '#3fd6cb', bg: '#ffffff' },
    dark: { a: '#6fe3da', h: ['#363636'], b: '#3fd6cb', bg: '#000000', card: '#161616', on: '#00211f' } },
  { id: 'grafito', name: 'Grafito y naranja',
    light: { a: '#b84a08', h: ['#23272e', '#3a4049', '#59616c'], b: '#f07b1d', bg: '#f3f3f2' },
    dark: { a: '#ffa45c', h: ['#2f343c', '#454c57', '#646d7a'], b: '#f07b1d', bg: '#111214', card: '#1e2023', on: '#331600' } },
  { id: 'petroleo', name: 'Petróleo',
    light: { a: '#0f6e78', h: ['#0b5560', '#14808a', '#3a9ea2'], b: '#e0803a', bg: '#eef6f6' },
    dark: { a: '#7fd0d3', h: ['#0b4a52', '#17727a', '#3a9095'], b: '#f2a05f', bg: '#0b1a1c', card: '#14292c', on: '#06282b' } },
  { id: 'bosque', name: 'Bosque',
    light: { a: '#2c6147', h: ['#1b4332', '#2d6a4f', '#4d8f70'], b: '#d9a441', bg: '#f0f6f1' },
    dark: { a: '#95cdb0', h: ['#173a2b', '#28604a', '#417f63'], b: '#e6bd6c', bg: '#0c1712', card: '#17271f', on: '#06251a' } },
  { id: 'oliva', name: 'Oliva',
    light: { a: '#5f6f1e', h: ['#4a5818', '#6b7d27', '#8a9b40'], b: '#c8553d', bg: '#f5f6ec' },
    dark: { a: '#c3d07a', h: ['#3c4714', '#5a6a20', '#78883a'], b: '#e8866f', bg: '#14160c', card: '#232717', on: '#23290a' } },
  { id: 'mostaza', name: 'Mostaza',
    light: { a: '#8f5f00', h: ['#7d5200', '#a66f08', '#c48a1c'], b: '#2f4858', bg: '#fbf6ea' },
    dark: { a: '#f0c665', h: ['#6b4700', '#8f600a', '#ad7a1e'], b: '#8fb0c4', bg: '#191409', card: '#2a2314', on: '#2e1f00' } },
  { id: 'terracota', name: 'Terracota',
    light: { a: '#a8482a', h: ['#8f3a20', '#b9552f', '#cf7549'], b: '#2f6f73', bg: '#fbf2ed' },
    dark: { a: '#f0a184', h: ['#7a311b', '#9e4828', '#bd6a43'], b: '#79bfc2', bg: '#1b110d', card: '#2c1e18', on: '#35120a' } },
  { id: 'chocolate', name: 'Chocolate',
    light: { a: '#6d4a35', h: ['#452d1f', '#6b4631', '#93694d'], b: '#7f9c86', bg: '#f8f3ef' },
    dark: { a: '#d9b59c', h: ['#3d281c', '#5e3e2c', '#7f5a43'], b: '#a3c0aa', bg: '#16100c', card: '#271e18', on: '#2b180c' } },
  { id: 'rosa', name: 'Rosa empolvado',
    light: { a: '#a04766', h: ['#94405d', '#b9617e', '#cc7f97'], b: '#5b6b7a', bg: '#fdf3f5' },
    dark: { a: '#f3b1c3', h: ['#7a334b', '#9a4d66', '#b56a81'], b: '#a9bac9', bg: '#1a1013', card: '#2b1d21', on: '#3a0f1e' } },
  { id: 'burdeos', name: 'Burdeos',
    light: { a: '#8a1f45', h: ['#6d1535', '#972a50', '#bb5273'], b: '#c99a3c', bg: '#faf0f3' },
    dark: { a: '#f09ab5', h: ['#5c122d', '#832545', '#a8466a'], b: '#e2bd6c', bg: '#1a0d12', card: '#2c1a21', on: '#360818' } },
  { id: 'ciruela', name: 'Ciruela',
    light: { a: '#6b2f63', h: ['#4c1d46', '#74366c', '#9b5a92'], b: '#e29a5b', bg: '#f9f1f7' },
    dark: { a: '#dba3d2', h: ['#431a3e', '#673060', '#8a4d82'], b: '#edb27f', bg: '#180e17', card: '#291b27', on: '#2e0b29' } },
];
const OWN_THEME = { jorge: 'azul', ana: 'violeta' }; // el de cada perfil si no elige otro
const themeById = (id) => THEMES.find((t) => t.id === id);

/* ---------- Qué tema toca ---------- */
/** Deja solo lo válido; undefined si no hay nada elegido. */
function cleanColors(c) {
  if (!c || typeof c !== 'object') return undefined;
  const out = {};
  if (themeById(c.pal)) out.pal = c.pal;
  if (c.random === true) out.random = true;
  if (Array.isArray(c.from)) {
    const from = THEMES.map((t) => t.id).filter((id) => c.from.includes(id));
    if (from.length > 1 && from.length < THEMES.length) out.from = from;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Los temas barajados, siempre igual para la misma vuelta: así todos los dispositivos sacan el mismo. */
function shuffled(ids, seed) {
  const list = [...ids];
  let x = 2166136261;
  for (const ch of seed) x = Math.imul(x ^ ch.charCodeAt(0), 16777619);
  const next = () => { // mulberry32
    x = (x + 0x6D2B79F5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** El tema de un día: salen todos antes de repetir ninguno, y nunca el mismo dos días seguidos. */
function dayTheme(who, ids, date) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);
  const n = ids.length;
  if (n < 3) return ids[day % n];
  const round = Math.floor(day / n);
  const list = shuffled(ids, `${who}-${round}`);
  // Si la vuelta empieza por el que cerró la anterior, se cambia por el segundo (el último no se toca)
  if (list[0] === shuffled(ids, `${who}-${round - 1}`)[n - 1]) [list[0], list[1]] = [list[1], list[0]];
  return list[day % n];
}

function themeFor(who, colors, date = new Date()) {
  const c = cleanColors(colors) || {};
  if (c.random) return dayTheme(who, c.from || THEMES.map((t) => t.id), date);
  return c.pal || OWN_THEME[who];
}

/* ---------- Los colores de cada tema ---------- */
const tint = (c, pct, base = 'transparent') => `color-tint(in srgb, ${c} ${pct}%, ${base})`;
const heroOf = ({ h }) => (h.length === 1 ? `linear-gradient(${h[0]}, ${h[0]})` : `linear-gradient(135deg, ${h[0]} 0%, ${h[1]} 55%, ${h[2]} 100%)`);
const lastOf = ({ h }) => h[h.length - 1];
const midOf = ({ h }) => h[1] || h[0];

/** Fondo de gatos o pandas muy suaves, en el color del tema. */
function patternOf(who, c, bg) {
  const face = who === 'ana'
    ? `<circle cx='16' cy='16' r='10' fill='${c}'/><circle cx='64' cy='16' r='10' fill='${c}'/><ellipse cx='40' cy='42' rx='30' ry='26' fill='${bg}' stroke='${c}' stroke-width='2.6'/><ellipse cx='29' cy='40' rx='7' ry='9.5' transform='rotate(30 29 40)' fill='${c}'/><ellipse cx='51' cy='40' rx='7' ry='9.5' transform='rotate(-30 51 40)' fill='${c}'/><circle cx='30.5' cy='38.5' r='2' fill='${bg}'/><circle cx='49.5' cy='38.5' r='2' fill='${bg}'/><ellipse cx='40' cy='52' rx='4.5' ry='3' fill='${c}'/><path d='M40 55v3m0 0q-4 4-8 1m8-1q4 4 8 1' fill='none' stroke='${c}' stroke-width='2' stroke-linecap='round'/>`
    : `<path d='M14 30L12 6L30 18ZM66 30L68 6L50 18Z' fill='${c}'/><ellipse cx='40' cy='40' rx='29' ry='25' fill='${bg}' stroke='${c}' stroke-width='2.6'/><ellipse cx='29' cy='37' rx='4.2' ry='6' fill='${c}'/><ellipse cx='51' cy='37' rx='4.2' ry='6' fill='${c}'/><path d='M36.5 46h7l-3.5 4z' fill='${c}'/><path d='M40 50v3m0 0q-3.5 3.5-7 1m7-1q3.5 3.5 7 1' fill='none' stroke='${c}' stroke-width='2' stroke-linecap='round'/><path d='M6 44l15 2M6 51l15-1M74 44l-15 2M74 51l-15-1' stroke='${c}' stroke-width='1.8' stroke-linecap='round'/>`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220' viewBox='0 0 220 220'><g opacity='.075'><g transform='translate(14 18) rotate(-8 40 40)'>${face}</g><g transform='translate(122 118) rotate(14 40 40) scale(.72)'>${face}</g></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Variables de styles.css para un tema, en claro o en oscuro. */
function themeVars(t, who, dark) {
  const c = dark ? t.dark : t.light;
  const v = {
    '--accent': c.a, '--accent-2': c.b, '--on-accent': dark ? c.on : '#ffffff',
    '--hero': heroOf(c), '--hero-glow': tint(midOf(c), 32),
    '--ring': `linear-gradient(135deg, ${lastOf(c)}, ${c.a} 55%, ${c.b})`,
    '--bg': c.bg, '--panda-bg': patternOf(who, c.a, c.bg),
    '--expense': dark ? '#ff5a6a' : '#d7263d', '--income': dark ? '#34d399' : '#0e9f6e',
    '--s-saving': dark ? c.a : midOf(c), '--one': lastOf(c), '--two': c.b,
    '--duo': t.id === 'azul' || t.id === 'violeta'
      ? 'linear-gradient(100deg, #2577c4 0%, #5b63d3 50%, #8250df 100%)'
      : `linear-gradient(100deg, ${t.light.a} 0%, ${who === 'ana' ? '#2577c4' : '#8250df'} 100%)`,
  };
  if (dark) Object.assign(v, { '--card': c.card, '--fill': tint(c.a, 14), '--seg-active': tint(c.a, 24, c.card), '--separator': tint(c.a, 20), '--muted': tint(c.a, 28, '#9a9a9e') });
  if (t.kind) {
    Object.assign(v, { '--one': 'transparent', '--two': 'transparent', '--hero-glow': 'transparent', '--card-shadow': 'none', '--deco': c.b, '--expense': dark ? '#ff4d4d' : '#d60000', '--income': dark ? '#22c94f' : '#00852b' },
      dark ? { '--muted': '#a0a0a0', '--separator': 'rgba(255, 255, 255, .14)', '--fill': 'rgba(255, 255, 255, .11)', '--seg-active': '#565656', '--flat-sheet': c.card, '--flat-side': tint(c.card, 60, c.bg) }
        : { '--muted': '#737373', '--card': t.id === 'crema' ? '#f2ecdf' : '#f5f5f5', '--seg-active': '#ffffff', '--s-saving': c.a, '--flat-sheet': c.bg, '--flat-side': tint(t.id === 'crema' ? '#f2ecdf' : '#f5f5f5', 65, c.bg) });
  }
  if (t.kind === 'gris') {
    Object.assign(v, { '--deco': c.a }, dark
      ? { '--duo': 'linear-gradient(100deg, #333, #777)', '--s-saving': '#b5b5b5', '--warn': '#999999', '--wait': '#a5a5a5', '--wait-ink': '#d0d0d0', '--y0': '#ffffff', '--y1': '#a0a0a0', '--y2': '#6a6a6a', '--y3': '#a0a0a0', '--y4': '#808080' }
      : { '--duo': 'linear-gradient(100deg, #000, #555)', '--s-saving': '#4a4a4a', '--warn': '#777777', '--wait': '#8a8a8a', '--wait-ink': '#444444', '--separator': 'rgba(0, 0, 0, .14)', '--y0': '#111111', '--y1': '#6a6a6a', '--y2': '#b0b0b0', '--y3': '#6a6a6a', '--y4': '#909090' });
  }
  // Los dos temas de casa conservan sus tonos exactos, también en el otro perfil
  if (t.id === 'violeta') {
    Object.assign(v, { '--one': '#9a6cf0', '--two': '#ee7fb0' }, dark
      ? { '--expense': '#ff7aa8', '--income': '#4fe0b5', '--fill': 'rgba(179, 146, 240, .16)', '--seg-active': '#4a3a6b', '--separator': 'rgba(150, 128, 190, .3)', '--muted': '#a79cb8', '--s-saving': '#8f63ea' }
      : { '--expense': '#e0457b', '--income': '#10a37f', '--s-saving': '#8250df' });
  }
  if (t.id === 'azul') {
    Object.assign(v, { '--one': '#4a9fe4', '--two': '#6fd0ea' }, dark
      ? { '--fill': 'rgba(138, 195, 238, .15)', '--seg-active': '#2c4565', '--separator': 'rgba(120, 160, 205, .3)', '--muted': '#93a6bc', '--s-saving': '#4a96e0' }
      : { '--s-saving': '#2577c4' });
  }
  if (t.id === 'grafito') v['--s-saving'] = dark ? '#9aa3b0' : '#59616c'; // el naranja se confundiría con los gastos
  if (t.id === 'mostaza') v['--two'] = dark ? '#c79a2a' : '#e8c04a';
  return v;
}

/** La hoja de estilo de un tema para un perfil. */
function themeCss(t, who) {
  const root = ':root[data-profile][data-pal]';
  const rule = (sel, v) => `${sel} { ${Object.entries(v).map(([k, x]) => `${k}: ${x};`).join(' ')} }\n`;
  // Claro, oscuro automático (el del sistema) y oscuro elegido en Ajustes
  const both = (sel, light, dark) => rule(`${root}${sel}`, light)
    + `@media (prefers-color-scheme: dark) { ${rule(`:root:where(:not([data-theme="light"]))[data-profile][data-pal]${sel}`, dark)} }\n`
    + rule(`:root:where([data-theme="dark"])[data-profile][data-pal]${sel}`, dark);
  const { light: l, dark: d } = t;
  return both('', themeVars(t, who, false), themeVars(t, who, true))
    + both(` .mascot[data-p="${who}"]`,
      { '--ink': l.a, '--tint': lastOf(l), '--disc': `linear-gradient(160deg, #ffffff, ${tint(lastOf(l), 30, '#ffffff')})` },
      { '--ink': d.a, '--tint': lastOf(d), '--disc': `linear-gradient(160deg, ${tint(midOf(d), 70, '#111111')}, ${d.bg})` })
    + both(` .debt-art .${who === 'ana' ? 'panda' : 'cat'}`, { '--ink': l.a }, { '--ink': d.a })
    + rule(`${root} .avatar[data-p="${who}"]`, t.kind
      ? { background: '#e9e9e9', 'box-shadow': 'inset 0 0 0 1px rgba(0, 0, 0, .12)' }
      : { background: `linear-gradient(135deg, ${tint(lastOf(l), 25, '#ffffff')}, ${tint(lastOf(l), 60, '#ffffff')})`, 'box-shadow': `inset 0 0 0 1.5px ${tint(l.a, 35)}` })
    + rule(`${root} #txForm`, { '--cat': midOf(l) })
    + rule(`${root} .undo-toast button`, { color: d.a })
    + rule(`${root} #txList .tx.shared`, { 'box-shadow': `inset 0 0 0 2px ${tint(lastOf(l), 70)}, 0 4px 14px ${tint(midOf(l), 18)}` })
    + (t.kind === 'vivo' ? rule(root, { '--cta': l.b }) : '');
}

/* ---------- Ponerlos ---------- */
const COLORS_KEY = 'gastos-colores'; // copia en este dispositivo, para pintar bien la pantalla del PIN antes de entrar

function savedColors() {
  try { return JSON.parse(localStorage.getItem(COLORS_KEY)) || {}; } catch { return {}; }
}

let paintedTheme = '';
/** Pone los colores de un perfil ('' = ninguno todavía). Con { colors } se usan esos y se recuerdan aquí. */
function paintProfile(who, opts = {}) {
  const root = document.documentElement;
  const saved = savedColors();
  if ('colors' in opts && who && JSON.stringify(saved[who]) !== JSON.stringify(opts.colors)) {
    if (opts.colors) saved[who] = opts.colors; else delete saved[who];
    try { localStorage.setItem(COLORS_KEY, JSON.stringify(saved)); } catch (e) { console.warn('Sin espacio', e); }
  }
  if (root.dataset.profile !== who) root.dataset.profile = who;
  const id = who ? themeFor(who, saved[who]) : '';
  const own = !id || id === OWN_THEME[who]; // el de casa ya está en styles.css
  const key = own ? '' : `${who}/${id}`;
  if (key === paintedTheme) return false;
  paintedTheme = key;
  let style = document.getElementById('themeCss');
  if (!style) {
    style = document.createElement('style');
    style.id = 'themeCss';
    document.head.append(style);
  }
  if (own) {
    delete root.dataset.pal;
    delete root.dataset.flat;
    style.textContent = '';
    return true;
  }
  const t = themeById(id);
  style.textContent = themeCss(t, who);
  root.dataset.pal = id;
  if (t.kind) root.dataset.flat = t.kind; else delete root.dataset.flat;
  return true;
}

/* ---------- Ajustes › Apariencia ---------- */
const myColors = () => cleanColors(state.settings.colors) || {};

function setColors(next) {
  const c = cleanColors(next);
  if (c && !c.random && !c.from && c.pal === OWN_THEME[profile.id]) delete state.settings.colors; // lo de siempre
  else if (c) state.settings.colors = c;
  else delete state.settings.colors;
  save();
  paintProfile(profile.id, { colors: state.settings.colors });
  renderColorsRow();
  renderColors();
}

/** En la fila de Ajustes: claro u oscuro y el tema puesto. */
function renderColorsRow() {
  if (!profile) return;
  const c = myColors();
  const mode = { light: 'Claro', dark: 'Oscuro' }[localStorage.getItem(THEME_KEY)] || 'Auto';
  $('#colorsStatus').textContent = `${mode} · ${c.random ? 'Aleatorio' : themeById(themeFor(profile.id, c)).name}`;
}

function openColors() {
  if (!profile) return;
  renderColors();
  $('#colorsBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  $('#colorsBackdrop .sheet').scrollTop = 0;
}
function closeColors() {
  if ($('#colorsBackdrop').hidden) return;
  ghostOut($('#colorsBackdrop'));
  $('#colorsBackdrop').hidden = true;
  unlockScroll();
}

/** Tocar un tema: se pone; en aleatorio, entra o sale del sorteo (siempre quedan dos). */
function pickTheme(id) {
  const c = myColors();
  if (!c.random) return setColors({ ...c, pal: id });
  const all = THEMES.map((t) => t.id), from = c.from || all;
  const next = from.includes(id) ? from.filter((x) => x !== id) : [...from, id];
  if (next.length < 2) return appAlert('Para que cambie cada día hacen falta al menos dos temas.', 'Aleatorio');
  return setColors({ ...c, from: next });
}

function renderColors() {
  if (!profile) return;
  const c = myColors();
  const all = THEMES.map((t) => t.id);
  const from = c.from || all;
  const now = themeFor(profile.id, c);
  const own = OWN_THEME[profile.id];
  const tile = (t) => {
    const on = c.random ? from.includes(t.id) : t.id === now;
    return el('button', {
      type: 'button', class: 'theme-tile' + (t.id === now ? ' now' : ''), 'data-theme-id': t.id, 'aria-pressed': String(on), onclick: () => pickTheme(t.id),
      style: `--t-a:${midOf(t.light)};--t-b:${t.light.b}`,
    },
    el('span', { class: 'theme-dot', 'aria-hidden': 'true' }, c.random && on ? el('b', {}, '✓') : null),
    el('span', { class: 'theme-name' }, t.name),
    el('small', {}, c.random && t.id === now ? 'Hoy' : t.id === own ? 'El tuyo' : ''));
  };
  const order = [themeById(own), ...THEMES.filter((t) => t.id !== own)];
  const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.themeId : null;
  $('#colorsBody').replaceChildren(
    el('div', { class: 'card list-group' },
      el('label', { class: 'row set-row' },
        el('span', { class: 'set-text' }, 'Aleatorio', el('small', { class: 'theme-hint' }, 'Un tema distinto cada día')),
        el('input', { type: 'checkbox', class: 'switch', id: 'colorsRandom', role: 'switch', checked: !!c.random, onchange: (e) => { setColors({ ...c, random: e.target.checked }); $('#colorsRandom').focus({ preventScroll: true }); } }))),
    el('div', { class: 'theme-head' },
      el('p', {}, c.random ? `Hoy toca ${themeById(now).name}. Entran ${from.length} de ${all.length}: toca para quitar o poner.` : 'Toca un tema para ponerlo.'),
      c.random && c.from ? el('button', { type: 'button', class: 'text-btn', onclick: () => setColors({ ...c, from: undefined }) }, 'Todos') : null),
    el('div', { class: 'theme-grid' + (c.random ? ' pick' : '') }, order.map(tile)),
    el('p', { class: 'theme-note' }, `El color es del perfil de ${profile.name}${cloudMode() ? ', en todos sus dispositivos' : ''}. Claro u oscuro, solo de este dispositivo.`));
  if (focus) { const b = $(`[data-theme-id="${focus}"]`); if (b) b.focus({ preventScroll: true }); }
}
