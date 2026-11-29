/****************************************************
 * HSE PERFORMANCE DASHBOARD
 * IndexedDB Cache Layer (User & Site Isolated)
 * Version: 1.0.0
 ****************************************************/

(function () {
  const DB_NAME = "hse_dashboard_cache_v1";
  const DB_VERSION = 1;
  let dbPromise = null;

  function openDb() {
    if (typeof indexedDB === "undefined") {
      return Promise.resolve(null);
    }
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);

        req.onupgradeneeded = (event) => {
          const db = event.target.result;

          if (!db.objectStoreNames.contains("snapshots")) {
            const s = db.createObjectStore("snapshots", { keyPath: "key" });
            s.createIndex("by_uid", "uid", { unique: false });
          }
          if (!db.objectStoreNames.contains("settings")) {
            db.createObjectStore("settings", { keyPath: "uid" });
          }
          if (!db.objectStoreNames.contains("images")) {
            const img = db.createObjectStore("images", { keyPath: "key" });
            img.createIndex("by_uid", "uid", { unique: false });
          }
          if (!db.objectStoreNames.contains("meta")) {
            db.createObjectStore("meta", { keyPath: "uid" });
          }
        };

        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          dbPromise = null;
          resolve(null);
        };
        req.onblocked = () => resolve(null);
      } catch (err) {
        dbPromise = null;
        resolve(null);
      }
    });

    return dbPromise;
  }

  function runTx(storeNames, mode, fn) {
    return openDb().then((db) => {
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(storeNames, mode);
          let result = null;
          tx.oncomplete = () => resolve(result);
          tx.onerror = () => resolve(null);
          tx.onabort = () => resolve(null);
          const maybeVal = fn(tx, (val) => {
            result = val;
          });
          if (maybeVal !== undefined) result = maybeVal;
        } catch (err) {
          resolve(null);
        }
      });
    });
  }

  function makeKey(uid, id) {
    return `${String(uid)}::${String(id)}`;
  }

  async function getSnapshot(uid, siteId) {
    if (!uid || !siteId) return null;
    const key = makeKey(uid, siteId);
    const rec = await runTx(["snapshots"], "readonly", (tx, set) => {
      const req = tx.objectStore("snapshots").get(key);
      req.onsuccess = () => set(req.result || null);
    });
    if (!rec || rec.uid !== uid || rec.siteId !== siteId || !rec.data) {
      return null;
    }
    return rec;
  }

  async function setSnapshot(uid, siteId, data) {
    if (!uid || !siteId || !data || typeof data !== "object") return false;
    const key = makeKey(uid, siteId);
    const ok = await runTx(["snapshots"], "readwrite", (tx, set) => {
      tx.objectStore("snapshots").put({
        key,
        uid: String(uid),
        siteId: String(siteId),
        data,
        cachedAt: Date.now()
      });
      set(true);
    });
    return !!ok;
  }

  async function getSettings(uid) {
    if (!uid) return null;
    const rec = await runTx(["settings"], "readonly", (tx, set) => {
      const req = tx.objectStore("settings").get(String(uid));
      req.onsuccess = () => set(req.result || null);
    });
    return rec && rec.uid === uid ? rec : null;
  }

  async function setSettings(uid, settings) {
    if (!uid || !settings || typeof settings !== "object") return false;
    const ok = await runTx(["settings"], "readwrite", (tx, set) => {
      tx.objectStore("settings").put({
        uid: String(uid),
        settings,
        cachedAt: Date.now()
      });
      set(true);
    });
    return !!ok;
  }

  async function getImage(uid, assetName) {
    if (!uid || !assetName) return null;
    const key = makeKey(uid, assetName);
    const rec = await runTx(["images"], "readonly", (tx, set) => {
      const req = tx.objectStore("images").get(key);
      req.onsuccess = () => set(req.result || null);
    });
    return rec && rec.uid === uid ? rec : null;
  }

  async function setImage(uid, assetName, imgObj) {
    if (!uid || !assetName || !imgObj || !imgObj.dataUrl) return false;
    const key = makeKey(uid, assetName);
    const ok = await runTx(["images"], "readwrite", (tx, set) => {
      tx.objectStore("images").put({
        key,
        uid: String(uid),
        assetName: String(assetName),
        dataUrl: imgObj.dataUrl,
        hash: imgObj.hash || "",
        mimeType: imgObj.mimeType || "",
        fileName: imgObj.fileName || "",
        size: Number(imgObj.size || 0),
        updatedAt: Date.now()
      });
      set(true);
    });
    return !!ok;
  }

  async function deleteImage(uid, assetName) {
    if (!uid || !assetName) return false;
    const key = makeKey(uid, assetName);
    await runTx(["images"], "readwrite", (tx) => {
      tx.objectStore("images").delete(key);
    });
    return true;
  }

  async function getMeta(uid) {
    if (!uid) return null;
    const rec = await runTx(["meta"], "readonly", (tx, set) => {
      const req = tx.objectStore("meta").get(String(uid));
      req.onsuccess = () => set(req.result || null);
    });
    return rec && rec.uid === uid ? rec : null;
  }

  async function setMeta(uid, patch) {
    if (!uid || !patch || typeof patch !== "object") return false;
    const existing = (await getMeta(uid)) || { uid: String(uid) };
    const next = { ...existing, ...patch, uid: String(uid), updatedAt: Date.now() };
    const ok = await runTx(["meta"], "readwrite", (tx, set) => {
      tx.objectStore("meta").put(next);
      set(true);
    });
    return !!ok;
  }

  function deleteByUidIndex(store, uid) {
    const idx = store.index("by_uid");
    const req = idx.openKeyCursor(IDBKeyRange.only(String(uid)));
    req.onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
  }

  async function clearUser(uid) {
    if (!uid) return false;
    const cleanUid = String(uid);
    await runTx(["snapshots", "settings", "images", "meta"], "readwrite", (tx) => {
      deleteByUidIndex(tx.objectStore("snapshots"), cleanUid);
      deleteByUidIndex(tx.objectStore("images"), cleanUid);
      tx.objectStore("settings").delete(cleanUid);
      tx.objectStore("meta").delete(cleanUid);
    });
    return true;
  }

  window.__hseCache = {
    getSnapshot,
    setSnapshot,
    getSettings,
    setSettings,
    getImage,
    setImage,
    deleteImage,
    getMeta,
    setMeta,
    clearUser
  };
})();
