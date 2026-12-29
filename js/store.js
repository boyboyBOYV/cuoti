/* IndexedDB 存储：结构对齐 ~/.kaogong-cuoti（index.json + 错题 md + 每日） */
(function (root) {
  const DB_NAME = 'cuoti';
  const VER = 1;
  let db = null;
  let openPromise = null;

  function resetDb() {
    db = null;
    openPromise = null;
  }

  function open() {
    if (db) return Promise.resolve(db);
    if (openPromise) return openPromise;
    openPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VER);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('img')) d.createObjectStore('img');
        if (!d.objectStoreNames.contains('daily')) d.createObjectStore('daily');
      };
      req.onsuccess = () => {
        db = req.result;
        db.onclose = resetDb;
        db.onversionchange = () => {
          try { db.close(); } catch (_) {}
          resetDb();
        };
        resolve(db);
      };
      req.onerror = () => {
        const err = req.error;
        resetDb();
        reject(err);
      };
      req.onblocked = () => {
        resetDb();
        reject(new Error('IndexedDB 被其他标签页阻塞'));
      };
    });
    return openPromise;
  }

  function tx(store, mode) {
    return open().then((d) => d.transaction(store, mode).objectStore(store));
  }

  function runWrite(store, op) {
    return open().then((d) => new Promise((resolve, reject) => {
      const t = d.transaction(store, 'readwrite');
      let result;
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        reject(err || t.error || new Error('IndexedDB 写入失败'));
      };
      t.oncomplete = () => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      t.onerror = () => fail(t.error);
      t.onabort = () => fail(t.error || new Error('IndexedDB 事务已中止'));
      try {
        const req = op(t.objectStore(store));
        if (req) {
          req.onsuccess = () => { result = req.result; };
          req.onerror = () => fail(req.error);
        }
      } catch (e) {
        fail(e);
      }
    }));
  }

  const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

  async function getKV(key) {
    const st = await tx('kv', 'readonly');
    return wrap(st.get(key));
  }

  async function setKV(key, val) {
    await runWrite('kv', (st) => st.put(val, key));
    return val;
  }

  async function getIndex() {
    const st = await tx('kv', 'readonly');
    const v = await wrap(st.get('index'));
    if (!v) return { meta: { last_seq: 0 }, questions: [] };
    if (!Array.isArray(v.questions)) v.questions = [];
    if (!v.meta) v.meta = { last_seq: 0 };
    return v;
  }

  async function saveIndex(idx) {
    await runWrite('kv', (st) => st.put(idx, 'index'));
    return idx;
  }

  async function getDaily(date) {
    const st = await tx('daily', 'readonly');
    return (await wrap(st.get(date))) || { date, notes: [] };
  }

  async function saveDaily(rec) {
    await runWrite('daily', (st) => st.put(rec, rec.date));
    return rec;
  }

  async function saveImage(id, blob) {
    await runWrite('img', (st) => st.put(blob, id));
  }

  async function getImage(id) {
    const st = await tx('img', 'readonly');
    return wrap(st.get(id));
  }

  async function delImage(id) {
    await runWrite('img', (st) => st.delete(id));
  }

  async function wipe() {
    await Promise.all(['kv', 'img', 'daily'].map((s) => runWrite(s, (st) => st.clear())));
  }

  root.CuotiStore = { open, getKV, setKV, getIndex, saveIndex, getDaily, saveDaily, saveImage, getImage, delImage, wipe };
})(typeof globalThis !== 'undefined' ? globalThis : this);
if (typeof module !== 'undefined') module.exports = (typeof globalThis !== 'undefined' ? globalThis : this).CuotiStore;
