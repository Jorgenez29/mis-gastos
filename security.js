'use strict';

/* =========================================================
 * Ajustes › Seguridad: cómo se protegen los datos, qué puntos débiles hay y qué hacer si se pierde el iPhone.
 *
 * Es texto para leer: si cambia algo de lo que cuenta (reglas, PIN, servicios externos, qué se guarda y
 * dónde), hay que cambiarlo aquí también. Lo único que se comprueba al abrirla es «En este iPhone».
 * Este archivo se carga antes que app.js; solo usa sus funciones cuando ya existen.
 * ========================================================= */

function openSecurity() {
  if (!profile) return;
  renderSecurity();
  $('#secBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  $('#secBackdrop .sheet').scrollTop = 0;
}
function closeSecurity() {
  if ($('#secBackdrop').hidden) return;
  ghostOut($('#secBackdrop'));
  $('#secBackdrop').hidden = true;
  unlockScroll();
}
/** En la fila de Ajustes: avisa si se sigue con la contraseña inicial. */
function renderSecurityRow() {
  $('#secStatus').textContent = profile && !pinRecords()[profile.id] ? '1 aviso' : '';
}

/* El recorrido de los datos. Dibujo fijo: aquí no entra ningún dato. */
const SEC_LOCK = '<circle r="13" class="m-dot"/><path d="M-5-1h10v7H-5zM-3-1v-2.500a3 3 0 0 1 6 0V-1" class="m-lock"/>';
const secBox = (x, title, sub, cls = '') => `<g class="${cls}"><rect x="${x}" y="50" width="96" height="58" rx="12" class="m-room"/><text x="${x + 48}" y="76" class="m-b">${title}</text><text x="${x + 48}" y="93">${sub}</text></g>`;
const secPhone = (x, name) => `<rect x="${x}" y="196" width="96" height="104" rx="18" class="m-phone"/><rect x="${x + 36}" y="204" width="24" height="5" rx="2.5" class="m-notch"/><text x="${x + 48}" y="236">iPhone de</text><text x="${x + 48}" y="253" class="m-b">${name}</text><text x="${x + 48}" y="278">PIN ••••</text>`;
const SEC_MAP = `<svg viewBox="0 0 340 312" class="sec-map">
  <rect x="4" y="8" width="332" height="112" rx="22" class="m-cloud"/><text x="170" y="34" class="m-b m-title">La nube (Firebase, de Google)</text>
  ${secBox(16, 'Solo Jorge', 'sus gastos')}${secBox(122, 'Los dos', 'compartidos', 'm-both')}${secBox(228, 'Solo Ana', 'sus gastos')}
  <path d="M52 196V108M86 196 148 108M288 196V108M254 196 192 108" class="m-line"/>
  <path d="M170 212V176" class="m-line m-no"/><path d="M162 152l16 16M178 152l-16 16" class="m-x"/>
  <g transform="translate(52 152)">${SEC_LOCK}</g><g transform="translate(117 152)">${SEC_LOCK}</g><g transform="translate(223 152)">${SEC_LOCK}</g><g transform="translate(288 152)">${SEC_LOCK}</g>
  ${secPhone(16, 'Jorge')}${secPhone(228, 'Ana')}
  <rect x="126" y="216" width="88" height="62" rx="14" class="m-other"/><text x="170" y="243">Cualquier</text><text x="170" y="260">otra persona</text>
</svg>`;

function secFigure() {
  const fig = el('figure', { class: 'card sec-fig', role: 'img', 'aria-label': 'Cada iPhone llega, cifrado, a su parte privada de la nube y a la parte compartida. Jorge no llega a lo de Ana, ni Ana a lo de Jorge, ni nadie más a ninguna.' });
  fig.innerHTML = SEC_MAP;
  fig.append(el('figcaption', {}, 'Los candados son conexiones cifradas. Cada uno llega a lo suyo y a lo compartido, nada más.'));
  return fig;
}
/** Las compras con tarjeta, paso a paso. */
const secFlow = () => el('div', { class: 'sec-flow' }, [
  ['💳', 'Pagas', 'con el iPhone'], ['⚡', 'Tu atajo', 'envía importe y comercio'], ['📮', 'Tu buzón', 'se puede dejar, no mirar'], ['✅', 'Tú', 'lo confirmas en la app'],
].map(([icon, title, text]) => el('div', {}, el('i', { 'aria-hidden': 'true' }, icon), el('b', {}, title), el('span', {}, text))));

function renderSecurity() {
  const b = (t) => el('b', {}, t), p = (...c) => el('p', { class: 'pay-text' }, ...c);
  const title = (t) => el('h2', { class: 'section-title' }, t), list = (...items) => el('ul', { class: 'sec-list' }, items.map((i) => el('li', {}, i)));
  const more = (icon, name, ...body) => el('details', { class: 'sec-more' },
    el('summary', {}, el('span', { 'aria-hidden': 'true' }, icon), el('span', {}, name), lineIcon('down')), el('div', {}, body));
  const weak = (level, name, text) => el('div', { class: 'sec-weak' }, el('span', { class: `sec-level ${level}` }, level === 'mid' ? 'Importa' : 'Menor'), b(name), p(text));
  const check = (ok, name, text, action) => el('div', { class: 'row sec-check' },
    el('span', { class: 'sec-mark' + (ok ? '' : ' warn'), 'aria-label': ok ? 'Bien' : 'Aviso' }, ok ? '✓' : '!'),
    el('span', { class: 'tx-main' }, el('div', { class: 'tx-title' }, name), el('div', { class: 'tx-note' }, text)), action || null);

  const pinRow = (initial) => (initial
    ? check(false, 'Contraseña de la app', 'Sigues con la inicial (1234), que está escrita en el código. Cámbiala.', el('button', { type: 'button', class: 'text-btn', onclick: secChangePin }, 'Cambiar'))
    : check(true, 'Contraseña de la app', 'Es la tuya, no la inicial.'));
  const pinBox = el('div', { class: 'sec-pin' }, pinRow(!pinRecords()[profile.id]));
  const owner = profile;
  verifyPin(owner, DEFAULT_PIN).then((initial) => { if (profile === owner) pinBox.replaceChildren(pinRow(initial)); });

  const cloudOn = cloudMode() && cloud.user;
  $('#secBody').replaceChildren(
    title(`En este ${DEVICE}`),
    el('div', { class: 'card list-group' }, pinBox,
      check(window.isSecureContext, 'Conexión', window.isSecureContext ? 'La app se ha cargado cifrada (HTTPS).' : 'No está cifrada: abre la app desde su dirección de siempre.'),
      check(true, 'Tus datos', cloudOn ? `En este ${DEVICE} y en la nube, con la cuenta ${cloud.user.email}.` : `Solo en este ${DEVICE}. Haz copias de seguridad.`),
      check(true, 'Compras con la tarjeta', pays.key ? 'Encendido: tu atajo puede dejar compras.' : 'Apagado: nadie puede enviar compras.')),

    title('Cómo funciona'),
    secFigure(),
    el('div', { class: 'card pay-about sec-gap' },
      p(b('La app apunta gastos, no mueve dinero. '), 'No sabe el número de tus tarjetas, no entra en tu banco y no guarda ninguna clave bancaria. Lo peor que podría pasar es que alguien viera o cambiara tus apuntes.')),

    title('Por qué es segura'),
    el('div', { class: 'card sec-group' },
      more('🔑', 'Las dos contraseñas',
        p(b('La de tu cuenta '), '(email y contraseña) es la que abre la nube. La comprueba Google, que frena a quien prueba muchas seguidas. La app no la guarda: solo la pide la primera vez en cada iPhone.'),
        p(b('El PIN de 4 cifras '), `abre la app en este ${DEVICE}. No se sube a la nube ni sale en las copias, y aquí solo se guarda un resumen del que no se puede leer directamente. Cada 5 fallos hay que esperar: 30 segundos, 1 minuto, 5 y 15. Cerrar la app no se salta la espera.`),
        p('La app pide el PIN al abrirla y si pasa más de 5 minutos en segundo plano.')),
      more('👥', 'Quién puede ver qué',
        p('Lo decide la nube en cada consulta, no la app. Aunque alguien modificase la app, la nube le diría que no.'),
        list('Tus gastos, ingresos, fijos, inversiones y ajustes: solo tu cuenta.', 'Los gastos compartidos y los pagos entre vosotros: los dos.', 'Sin iniciar sesión no se puede leer nada.')),
      more('🔒', 'Por dónde viajan y dónde se guardan',
        p('Todo viaja cifrado. En la nube, Google lo guarda cifrado en sus servidores. En el iPhone queda una copia para que la app funcione sin internet; la protege el cifrado del propio iPhone, si tiene código.'),
        p(`«Cerrar sesión en este ${DEVICE}» borra esa copia.`)),
      more('💳', 'Las compras con la tarjeta', secFlow(),
        p('El atajo no lleva tu contraseña. Usa una dirección con 32 letras y números al azar, imposible de adivinar, que solo sirve para dejar compras: no para verlas, cambiarlas ni borrarlas.'),
        p('Solo viajan el importe y el nombre del comercio. Nada se apunta sin que tú lo confirmes, y al hacerlo se borra del buzón.')),
      more('🌍', 'Con quién habla la app',
        list('Google (Firebase): tus datos y tu sesión.', 'GitHub: de ahí se descarga la app. No recibe tus gastos.', 'CoinGecko: recibe lo que escribes al buscar una cripto.', 'Financial Modeling Prep: el logo de tus acciones y ETF; ve qué empresa es, no cuánto tienes.'),
        p('No hay publicidad, ni estadísticas de uso, ni nadie más.')),
      more('🧾', 'El código de la app',
        p('Es público en GitHub, así que cualquiera puede revisarlo. No contiene contraseñas ni gastos. La clave de Firebase que aparece no es secreta: solo dice a qué nube conectarse.'),
        p('Lo que escribes, o lo que llega de fuera, siempre se trata como texto: no puede ejecutarse como si fuera parte de la app.'))),

    title('Opinión de Claude'),
    el('div', { class: 'card pay-about' },
      p('Soy la IA que ayuda a programar esta app. En diciembre de 2026 revisé lo que afecta a la seguridad en la versión 43: contraseñas, permisos de la nube, qué se guarda, qué se envía y a quién. No equivale a una auditoría independiente.'),
      p(b('Para lo que guarda, me parece bien protegida. '), 'No veo ninguna forma de que un desconocido lea tus gastos desde internet, siempre que en Firebase esté cerrado el registro de cuentas nuevas. Estos son los puntos débiles que conviene conocer:'),
      weak('mid', 'El registro de cuentas debe estar cerrado', 'Lo compartido se abre a cualquier cuenta que exista en vuestra nube. Por eso solo deben existir las dos vuestras. Se mira en Firebase › Authentication › Configuración › Acciones del usuario: «Habilitar creación» tiene que estar sin marcar.'),
      weak('mid', 'Las llaves maestras son dos cuentas', 'Quien entrase en la cuenta de GitHub podría publicar una app manipulada, y quien entrase en la cuenta de Google de Firebase podría verlo todo. Las dos necesitan una contraseña única y verificación en dos pasos.'),
      weak('mid', 'Quien administra la nube puede ver los datos de los dos', 'Desde la app es imposible, pero desde la consola de Firebase sí se ven. Los datos no están cifrados de extremo a extremo.'),
      weak('mid', 'El PIN es una cortina, no una caja fuerte', 'Sirve si alguien coge tu móvil un momento. Los datos no están cifrados con él: si te roban el iPhone, lo que protege de verdad es el código del iPhone.'),
      weak('low', 'Las copias salen sin cifrar', 'La copia de seguridad y el Excel los puede leer cualquiera que tenga el archivo. Guárdalos en un sitio tuyo.'),
      weak('low', 'La dirección del atajo es un secreto', 'Quien la tuviera podría llenarte la lista de compras falsas, aunque no ver nada. Si dudas, cámbiala en Compras con la tarjeta.'),
      weak('low', 'La vista de apps abiertas', 'Al cambiar de app, el iPhone puede enseñar la última pantalla con tus importes.')),

    title('Si pierdes el iPhone'),
    el('ol', { class: 'pay-steps' }, [
      ['Desde otro dispositivo, entra en ', b('Buscar'), ' de Apple y márcalo como perdido o bórralo.'],
      ['En Firebase › Authentication, ', b('restablece la contraseña'), ' de tu cuenta. El iPhone perdido deja de tener acceso a la nube, como mucho en una hora.'],
      ['En el iPhone nuevo, abre la app e inicia sesión: tus datos vuelven solos.'],
      ['Si usabas las compras con tarjeta, ', b('cambia la dirección'), ' en Ajustes y ponla en el atajo nuevo.'],
    ].map((c) => el('li', {}, p(...c)))));
}
function secChangePin() {
  closeSecurity();
  $('#pinForm').hidden = false;
  $('#changePinBtn').scrollIntoView({ block: 'center' });
  $('#pinOld').focus({ preventScroll: true });
}
