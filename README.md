# Mis Gastos (PWA para iPhone, tablet y navegador)

App web instalable para registrar gastos e ingresos. Funciona sin conexión y guarda los datos en el dispositivo (y, si se activa, en la nube).

## Funciones
- Gastos e ingresos con categoría, fecha y nota (pulsa un movimiento para editarlo o borrarlo)
- Formulario rápido en una sola pantalla, con teclado numérico propio. Las categorías y las notas de la categoría
  elegida salen de más a menos usadas (lo reciente pesa más: cada 60 días un uso cuenta la mitad) y, al escribir
  una nota, se sugiere cualquiera que se haya puesto antes
- Selector directo de los 12 meses; las flechas cambian de año. En Movimientos y Mes, deslizar a los lados cambia de mes; en Anual, de año
- Mantener pulsado un movimiento enseña «Borrar» (solo borra al tocarlo)
- En Movimientos, gráfico plegable con el gasto acumulado día a día del mes frente al mismo mes de los 4 años anteriores
- La lista de Movimientos va por semanas, con un filtro (todo, gastos o ingresos) y un calendario plegable con lo gastado cada día
  y cada semana. El filtro se queda fijo arriba y, si está abierto, también
  el calendario, que marca la semana que se está viendo; al tocar un día, la lista va a su semana
- Resumen del mes: cifras clave, comparación con la media del resto de meses y desglose por categoría
- Resumen anual con gráficos: ingresos y gastos por mes, ahorro mensual, ingresos y gastos por categoría y tabla por mes
- Inversiones (acciones, Bitcoin u otros): las compras no cuentan como gasto; al vender eliges qué compras vendes
  y el beneficio o la pérdida se apunta automáticamente en Ingresos › Inversiones
- Buscador de acciones, ETFs y criptos con desplegable y logos (ver abajo)
- Fijos (pestaña ↻): gastos, ingresos e inversiones que se apuntan solos cada mes (ver abajo)
- Dos perfiles, Jorge y Ana, cada uno con sus propios datos (ver abajo)
- Gastos compartidos (a medias o con otro porcentaje) entre Jorge y Ana, con notificaciones y balance de deudas (ver abajo)
- Compras pagadas con el iPhone: llegan solas a la app y solo hay que confirmarlas (ver abajo)
- Exportar a Excel (CSV) y copia de seguridad / restauración (JSON)

## Buscador de inversiones y logos
- `motion.js`: animaciones de la interfaz (entradas, cierres, selectores deslizantes). Sin librerías; respeta «Reducir movimiento».
- `market-list.js`: lista incluida de empresas (EE. UU., IBEX 35, Europa) y ETFs populares. Funciona sin conexión.
  Para añadir más, agrega `['TICKER', 'Nombre']` en la sección que toque.
- Criptos: se descarga el top 250 de CoinGecko (gratis, sin clave) y se guarda 7 días. Si no está, se busca en CoinGecko.
- Logos de acciones/ETFs: `financialmodelingprep.com/image-stock/TICKER.png` (gratis, sin clave).
- Si estos servicios fallan o no hay internet, la app sigue funcionando: se usan las listas incluidas,
  se muestra el emoji del tipo en lugar del logo y todo se puede introducir a mano.
- A esos servicios solo se envía lo que escribes en el buscador de criptos y el ticker para el logo; nunca tus importes.
- Apariencia en Ajustes: Automático (la del iPhone, por defecto), Claro u Oscuro
- Colores en Ajustes: cada perfil elige entre 18 temas (por defecto, azul para Jorge y violeta para Ana) o un modo aleatorio que cambia cada día

## Fijos (movimientos que se repiten cada mes)
- Se crean con **Repetir** al añadir un gasto o ingreso, o activando **Repetir cada mes** en una compra.
- Cada fijo tiene un mes de inicio y un día. El selector de día muestra el calendario real del mes de inicio
  (febrero con 28 o 29 días según el año); en los meses sin ese día (p. ej. 31) se apunta el último día.
- Una PWA no puede ejecutarse en segundo plano: los fijos se apuntan al abrir la app (o al volver a ella)
  a partir del día elegido, incluidos los meses en que no se abrió. Cada fijo recuerda el último mes apuntado
  (`lastMonth`), así que nunca se duplican y lo que borres no se vuelve a crear.
- Inversiones mensuales nuevas: **aportación** de un importe fijo, sin precio ni cantidad (cada mes se apunta
  sola y no hay nada que confirmar). Al vender esas aportaciones se pone el importe recibido.
- Inversiones periódicas creadas antes, con precio: importe fijo al mes. La compra se apunta con el último precio confirmado y queda
  marcada ⏳; al poner el precio real se recalcula la cantidad y ese precio se usa para el mes siguiente.
- Pausar un fijo no crea los meses pausados. Borrarlo no borra lo ya apuntado.

## Perfiles privados
- Al abrir la app aparecen Jorge y Ana; para entrar hay que poner la contraseña de 4 cifras del perfil
  (inicial **1234** en los dos; se cambia en Ajustes › Perfil › Cambiar contraseña).
- Mientras está bloqueada no se carga ningún dato. El botón del nombre (arriba) o "Cerrar sesión" vuelven a la
  pantalla de inicio. Si la app pasa más de 5 minutos en segundo plano, se bloquea sola.
- Tras 5 intentos fallidos hay que esperar 30 segundos.
- Las contraseñas no se guardan: solo un resumen PBKDF2 con sal (`gastos-pins`). Sin https (p. ej. probando por
  http en la red local) el navegador no ofrece WebCrypto y se usa un resumen más simple.
- Es una protección frente a la otra persona que usa la app, no un cifrado: los datos están en localStorage sin
  cifrar (Jorge en `gastos-app-v1`, la clave original; Ana en `gastos-app-v1-ana`).
- Copia de seguridad, restauración, exportación CSV y "Borrar todos los datos" afectan solo al perfil activo.
- Para añadir otro perfil, agrega una entrada en `PROFILES` (app.js) y su color en styles.css y en `OWN_THEME` (themes.js).

## Gastos compartidos
- Al añadir un gasto (o un fijo de gasto) se puede activar **Compartir con Ana/Jorge**: se divide a medias, o con el
  porcentaje que se elija en el botón «50/50 %»
  (el céntimo impar lo pone quien paga). Al que paga se le apunta su parte al momento.
- El otro perfil recibe una notificación (🔔 arriba; se abre sola al entrar si hay algo por responder):
  - **Aceptar**: se le apunta su parte en el mes del gasto.
  - **Rechazar**: no se le apunta nada y a quien pagó se le apunta el gasto entero.
- Fijos compartidos: se aceptan una vez; después, cada mes se apunta su parte a cada uno automáticamente.
- Pestaña **Compartidos**: saldo (quién debe a quién), registrar pagos para saldar cuentas, pendientes,
  fijos compartidos e historial por mes. Tocar un gasto o un fijo lo abre para modificarlo.
- Modificar: al tocar un gasto compartido (en Compartidos o en Movimientos) se puede cambiar importe, categoría,
  fecha y nota. Si el otro ya lo había aceptado, el cambio es una propuesta: le llega una notificación con
  el antes → después para aceptarla o rechazarla, y mientras tanto todo sigue como estaba.
- Los fijos compartidos los modifica quien los paga (desde su fijo); con el fijo ya aceptado, el cambio también
  necesita la aceptación del otro. Si lo rechaza, el fijo vuelve a lo acordado.
- Se guardan en `gastos-shared` (visible para los dos perfiles); los datos privados de cada perfil solo se
  modifican cuando ese perfil entra. Todo vive en el mismo dispositivo: no hay sincronización entre móviles.

## Compras con la tarjeta (atajo del iPhone)
- Una web no puede leer la Cartera, pero Atajos sí se entera de cada pago. Una automatización («Al usar Cualquier
  tarjeta») manda `Importe` + `Comercio` a un buzón de Firestore y la app (`payments.js`) lo recoge al abrirse.
- Las compras salen en la campana y se abren solas al entrar, cada una en una tarjeta del color de su categoría. En la
  propia tarjeta se elige la categoría, se comparte a medias con el otro perfil y se **añade** o **descarta**; «···» abre
  el formulario (fecha, nota, otro reparto). Nada se apunta solo: el atajo también salta con pagos rechazados.
- Si ya hay un gasto del mismo importe ese día (o el de al lado), sale una advertencia: **Descartar** o **Añadir igualmente**.
- La categoría se propone según lo que se puso antes con ese comercio (o en gastos cuya nota lo menciona).
- Nombres raros: con el lápiz se cambia el nombre y se recuerda en `settings.shops` (`[{ raw, name }]`). Vale aunque cambien
  los números del nombre original si quedan al menos 8 letras. Se pueden quitar en Ajustes › Compras con la tarjeta.
- Viene **apagado**: se enciende con el interruptor de Ajustes › Compras con la tarjeta. Al apagarlo se borra el buzón pero se
  guarda la clave, así que al encenderlo sirve el mismo atajo. «Cambiar la dirección» crea otra clave.
- Se configura en Ajustes › Compras con la tarjeta, que explica los pasos. Cada uno en su iPhone, con su dirección.
- Buzón: `buzon/{clave}/compras/{id} = { compra: "8,73 €Froiz" }`. El atajo no inicia sesión: la clave (32 letras al
  azar, guardada en `users/{uid}/meta/compras`) permite dejar compras, pero no leer ni borrar nada.
- **Hay que publicar `firestore.rules`** en la consola de Firebase (Firestore Database › Reglas) antes de activarlo.
- `icons/automatizacion.webp` es la captura de la guía.

## Seguridad

- Ajustes › Seguridad (`security.js`) explica cómo se protegen los datos, los puntos débiles y qué hacer si se pierde el
  iPhone. Es texto fijo: si cambian las reglas, el PIN, los servicios externos o lo que se guarda, hay que actualizarlo.
- PIN: cada 5 fallos seguidos hay que esperar 30 s, 1, 5 y 15 min. Se guarda en `gastos-pin-fallos`, así que cerrar la app no lo evita.
- «Cerrar sesión en este iPhone» borra los datos locales y también la caché de Firestore (IndexedDB).
- En el CSV, los textos que empiezan por `=`, `+`, `-` o `@` llevan un apóstrofo delante para que Excel no los tome por fórmulas.

## Tablet y ordenador
- Es la misma app y la misma dirección. El diseño se elige por el tamaño de la ventana, al final de `styles.css`; el iPhone queda
  fuera de esas reglas (también en horizontal, por el alto mínimo de 500 px).
- Desde 744 px de ancho: dos columnas, los 12 meses en una fila y las hojas como ventanas en el centro (`roomy`, en `motion.js`).
- Desde 1024 px: menú y botón **Añadir** a la izquierda, y el resumen al lado de la lista.
- Con ratón no sale el teclado numérico (el importe se escribe) y Escape cierra la ventana abierta.

## Probar en el PC
```
python -m http.server 8000
```
Abre http://localhost:8000

## Instalar en el iPhone
Tiene que estar publicada con **HTTPS**. La opción más sencilla es GitHub Pages (gratis):
1. Crea un repositorio en GitHub y sube estos archivos.
2. Settings → Pages → Branch: `main` / carpeta raíz → Save.
3. Abre en **Safari** del iPhone `https://TU_USUARIO.github.io/NOMBRE_REPO/`
4. Compartir → **Añadir a pantalla de inicio**.

## Publicar cambios
Sube el número de `CACHE = 'gastos-vN'` en `sw.js` para que el iPhone descargue la versión nueva.
La actualización se ve la segunda vez que abras la app.

## Pasar a app nativa más adelante
- **Capacitor** (recomendado): envuelve este mismo código en un proyecto de Xcode. En un Mac:
  `npm i @capacitor/core @capacitor/cli @capacitor/ios` → `npx cap init` → `npx cap add ios` → `npx cap open ios`.
- Los datos de la PWA no pasan solos a la app nativa: usa *Crear copia de seguridad* en la PWA y *Restaurar* en la app nueva.

## Iconos
`python tools/make_icons.py` regenera la carpeta `icons/`.

## Sincronización entre iPhones (Firebase, gratis)

Sin configurar, la app guarda todo solo en el iPhone. Para que Jorge y Ana compartan datos:

1. En https://console.firebase.google.com crea un proyecto (plan Spark, gratuito, sin tarjeta).
2. **Authentication** › Empezar › *Correo electrónico/contraseña* › Habilitar. En *Usuarios* crea las cuentas de Jorge y Ana.
   En *Configuración › Acciones de usuario* desactiva la creación de cuentas nuevas.
3. **Firestore Database** › Crear base de datos (modo producción, región europe-west). En *Reglas* pega `firestore.rules` y publica.
4. **Configuración del proyecto** › Tus apps › Web (`</>`): copia el objeto `firebaseConfig` en `firebase-config.js`.
5. En Authentication › Configuración › *Dominios autorizados* añade `TU_USUARIO.github.io`.

La primera vez en cada iPhone se inicia sesión con email y contraseña y se elige el perfil (queda unido a la cuenta).
Después solo se pide el PIN. Los cambios se ven al momento en el otro iPhone y, sin conexión, se suben al volver la cobertura.
Los datos que hubiera en el iPhone antes de usar la nube se suben la primera vez; si la cuenta ya tenía datos, se guarda una copia local (`…-antes-de-la-nube`).
