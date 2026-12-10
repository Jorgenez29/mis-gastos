/*
 * Conexión con Firebase (Auth + Firestore). Solo se carga si firebase-config.js tiene datos.
 * Expone window.CloudBackend con una interfaz mínima que usa sync.js; así la app no depende
 * directamente de Firebase y sigue funcionando si no se puede cargar.
 */
const FIREBASE_VERSION = '10.12.2';
const FIREBASE_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;

(async () => {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey) return;
  try {
    const [appMod, authMod, fs] = await Promise.all([
      import(`${FIREBASE_BASE}/firebase-app.js`),
      import(`${FIREBASE_BASE}/firebase-auth.js`),
      import(`${FIREBASE_BASE}/firebase-firestore.js`),
    ]);
    const app = appMod.initializeApp(cfg);
    const auth = authMod.getAuth(app); // la sesión se guarda en el iPhone (IndexedDB)
    // Caché persistente: funciona sin conexión y los cambios pendientes no se pierden si iOS cierra la app
    const db = fs.initializeFirestore(app, {
      ignoreUndefinedProperties: true,
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
    });
    const ref = (path) => fs.doc(db, path);
    // Cambio campo a campo: CLOUD_DELETE borra el campo; "seen.ana" toca solo esa parte
    const fields = (f) => {
      const out = {};
      for (const [k, v] of Object.entries(f)) out[k] = v === window.CLOUD_DELETE ? fs.deleteField() : v;
      return out;
    };
    const apply = (target, op) => {
      if (op.type === 'delete') target.delete(ref(op.path));
      else if (op.type === 'update') target.update(ref(op.path), fields(op.fields));
      else target.set(ref(op.path), op.data);
    };

    window.CloudBackend = {
      onAuth: (cb) => authMod.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email } : null)),
      signIn: async (email, password) => { await authMod.signInWithEmailAndPassword(auth, email, password); },
      signOut: () => authMod.signOut(auth),
      /** Corta y vuelve a abrir la conexión: iOS la deja colgada tras estar en segundo plano. */
      async reconnect() { await fs.disableNetwork(db); await fs.enableNetwork(db); },
      async getDoc(path) {
        const snap = await fs.getDoc(ref(path));
        return snap.exists() ? snap.data() : null;
      },
      setDoc: (path, data) => fs.setDoc(ref(path), data),
      subscribe: (path, cb, onError) =>
        fs.onSnapshot(fs.collection(db, path), (snap) => cb(snap.docs.map((d) => d.data())), onError),
      subscribeDoc: (path, cb, onError) =>
        fs.onSnapshot(ref(path), (snap) => cb(snap.exists() ? snap.data() : null), onError),
      /** Escribe en lotes. No se espera a la respuesta del servidor: sin conexión queda en cola. */
      commit(ops) {
        // Los cambios campo a campo van cada uno en su lote: si uno falla, no arrastra a los demás
        const single = ops.filter((o) => o.type === 'update');
        const rest = ops.filter((o) => o.type !== 'update');
        const groups = single.map((o) => [o]);
        for (let i = 0; i < rest.length; i += 400) groups.push(rest.slice(i, i + 400));
        for (const g of groups) {
          const batch = fs.writeBatch(db);
          for (const op of g) apply(batch, op);
          batch.commit().catch((e) => console.warn('No se pudo sincronizar', e));
        }
      },
      /** Lee unos documentos en el servidor, decide (o aborta lanzando un error) y escribe, todo a la vez. */
      async transact(paths, decide) {
        await fs.runTransaction(db, async (tx) => {
          const docs = [];
          for (const p of paths) {
            const snap = await tx.get(ref(p));
            docs.push(snap.exists() ? snap.data() : null);
          }
          for (const op of decide(docs)) apply(tx, op);
        });
      },
    };
  } catch (e) {
    console.warn('La nube no está disponible', e);
    window.CloudBackendError = e;
  }
  window.dispatchEvent(new Event('cloud-backend'));
})();
