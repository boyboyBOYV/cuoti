/* IndexedDB 存储：结构对齐 ~/.kaogong-cuoti（index.json + 错题 md + 每日） */
(function (root) {
  const DB_NAME = 'cuoti';
  const VER = 1;
  let db = null;

  function open() {
    if (db) return Promise.resolve(db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VER);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('img')) d.createObjectStore('img');
        if (!d.objectStoreNames.contains('daily')) d.createObjectStore('daily');
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
    });
  }

  function tx(store, mode) {
    return open().then((d) => d.transaction(store, mode).objectStore(store));
  }

  const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

  async function getIndex() {
    const st = await tx('kv', 'readonly');
    const v = await wrap(st.get('index'));
    if (!v) return { meta: { last_seq: 0 }, questions: [] };
    if (!Array.isArray(v.questions)) v.questions = [];
    if (!v.meta) v.meta = { last_seq: 0 };
    return v;
  }

  async function saveIndex(idx) {
    const st = await tx('kv', 'readwrite');
    await wrap(st.put(idx, 'index'));
    return idx;
  }

  async function getDaily(date) {
    const st = await tx('daily', 'readonly');
    return (await wrap(st.get(date))) || { date, notes: [] };
  }

  async function saveDaily(rec) {
    const st = await tx('daily', 'readwrite');
    await wrap(st.put(rec, rec.date));
    return rec;
  }

  async function saveImage(id, blob) {
    const st = await tx('img', 'readwrite');
    await wrap(st.put(blob, id));
  }

  async function getImage(id) {
    const st = await tx('img', 'readonly');
    return wrap(st.get(id));
  }

  async function delImage(id) {
    const st = await tx('img', 'readwrite');
    return wrap(st.delete(id));
  }

  async function wipe() {
    const d = await open();
    await Promise.all(['kv', 'img', 'daily'].map((s) => new Promise((res, rej) => {
      const r = d.transaction(s, 'readwrite').objectStore(s).clear();
      r.onsuccess = res; r.onerror = () => rej(r.error);
    })));
  }

  root.CuotiStore = { open, getIndex, saveIndex, getDaily, saveDaily, saveImage, getImage, delImage, wipe };
})(typeof globalThis !== 'undefined' ? globalThis : this);
if (typeof module !== 'undefined') module.exports = (typeof globalThis !== 'undefined' ? globalThis : this).CuotiStore;
