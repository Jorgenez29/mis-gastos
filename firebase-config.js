/*
 * Configuración de Firebase (sincronización entre iPhones).
 * Mientras esté en null, la app funciona solo en el dispositivo, como hasta ahora.
 *
 * Para activarla, pega aquí el objeto firebaseConfig de tu proyecto
 * (Consola de Firebase › Configuración del proyecto › Tus apps › App web). Ejemplo:
 *
 * window.FIREBASE_CONFIG = {
 *   apiKey: 'AIza...',
 *   authDomain: 'mis-gastos-xxxx.firebaseapp.com',
 *   projectId: 'mis-gastos-xxxx',
 *   storageBucket: 'mis-gastos-xxxx.appspot.com',
 *   messagingSenderId: '1234567890',
 *   appId: '1:1234567890:web:abcdef',
 * };
 *
 * Estos datos no son secretos (identifican el proyecto); lo que protege la información
 * son las reglas de firestore.rules y que solo existan las cuentas de Jorge y Ana.
 */
window.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDwDND6BAwEmZRAvrc8CDu0vV0Z7XHhaxU',
  authDomain: 'mis-gastos-6878f.firebaseapp.com',
  projectId: 'mis-gastos-6878f',
  storageBucket: 'mis-gastos-6878f.firebasestorage.app',
  messagingSenderId: '374846637938',
  appId: '1:374846637938:web:12b67043849eb1026ebfeb',
};
