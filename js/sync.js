/* 云端同步：错题与图片存进自己的 GitHub 私密 Gist，换设备用同一个 Token 就能拉回 */
(function (root) {
  const CFG_KEY = 'cuoti.sync';
  const FILE_DATA = 'cuoti-data.json';
  const GIST_DESC = '错题本云备份（私有）';
  const API = 'https://api.github.com';
  const IMG_RE = /^img-/;
  const CHUNK = 4;

  function defaults() {
    return { token: '', gistId: '', auto: true, lastAt: '', lastCount: 0, lastErr: '' };
  }
  function getCfg() {
    try { return Object.assign(defaults(), JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
    catch (e) { return defaults(); }
  }
  function setCfg(patch) {
    const c = Object.assign(getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { /* 隐私模式写不进去就算了 */ }
    return c;
  }

  async function gh(path, opts, token) {
    const res = await fetch(API + path, Object.assign({}, opts || {}, {
      headers: Object.assign({
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json'
      }, (opts && opts.headers) || {})
    }));
    const text = await res.text();
    if (!res.ok) {
      let msg = 'HTTP ' + res.status;
      try { const j = JSON.parse(text); if (j && j.message) msg = j.message + '（' + res.status + '）'; }
      catch (e) { msg = text.slice(0, 120) || msg; }
      if (res.status === 401) msg = 'Token 无效或已过期';
      if (res.status === 403) msg = 'Token 权限不够（需要 gist 权限）';
      throw new Error(msg);
    }
    return text ? JSON.parse(text) : null;
  }

  /* 压缩成 JPEG base64：长边 1400、质量 0.68，一张原图一般落到 150–300KB */
  function toJpegB64(blob, maxSide, quality) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const sw = img.naturalWidth || img.width;
          const sh = img.naturalHeight || img.height;
          const k = Math.min(1, (maxSide || 1400) / Math.max(sw, sh));
          const w = Math.max(1, Math.round(sw * k));
          const h = Math.max(1, Math.round(sh * k));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const cx = cv.getContext('2d');
          cx.fillStyle = '#fff';
          cx.fillRect(0, 0, w, h);
          cx.drawImage(img, 0, 0, w, h);
          const data = cv.toDataURL('image/jpeg', quality || 0.68);
          URL.revokeObjectURL(url);
          resolve(String(data).split(',')[1] || '');
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片解码失败')); };
      img.src = url;
    });
  }

  function b64ToBlob(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const bin = atob(clean);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: 'image/jpeg' });
  }

  async function testToken(token) {
    const me = await gh('/user', {}, token);
    return me && me.login ? me.login : '';
  }

  /* 找到（或新建）云备份用的那个 Gist；换设备只要 Token 就能定位到同一个 */
  async function ensureGist(token, knownId, onStep) {
    if (knownId) return knownId;
    if (onStep) onStep('查找云端备份…');
    const list = await gh('/gists?per_page=100', {}, token);
    const hit = (list || []).find((g) => g && g.description === GIST_DESC);
    if (hit && hit.id) return hit.id;
    if (onStep) onStep('第一次用，创建云端备份…');
    const created = await gh('/gists', {
      method: 'POST',
      body: JSON.stringify({
        description: GIST_DESC,
        public: false,
        files: { [FILE_DATA]: { content: JSON.stringify({ app: 'cuoti-pwa', version: 1, questions: [], images: {} }) } }
      })
    }, token);
    if (!created || !created.id) throw new Error('创建云端备份失败');
    return created.id;
  }

  /* 上传：本机 → 云端（云端口径与本地完全一致，多余的旧图会被清掉） */
  async function push(hooks) {
    hooks = hooks || {};
    const onStep = hooks.onStep || function () {};
    const cfg = getCfg();
    if (!cfg.token) throw new Error('先填 GitHub Token');

    const DB = root.CuotiStore;
    const idx = await DB.getIndex();
    const questions = (idx.questions || []).map((q) => Object.assign({}, q));
    const images = {};
    const files = {};
    let n = 0;
    const seen = new Set();
    for (const q of questions) {
      const keys = (q.page_keys && q.page_keys.length) ? q.page_keys : [q.page_key || q.id];
      for (const key of keys) {
        if (seen.has(key)) continue;
        seen.add(key);
        let blob = null;
        try { blob = await DB.getImage(key); } catch (e) { blob = null; }
        if (!blob) continue;
        n += 1;
        onStep('压缩图片 ' + n + '…');
        const b64 = await toJpegB64(blob, 1400, 0.68);
        if (!b64) continue;
        const name = 'img-' + key + '.b64';
        images[key] = name;
        files[name] = { content: b64 };
      }
    }

    const payload = {
      app: 'cuoti-pwa',
      version: 1,
      updated_at: new Date().toISOString(),
      meta: idx.meta || {},
      questions,
      images
    };

    onStep('连接 GitHub…');
    const gistId = await ensureGist(cfg.token, cfg.gistId, onStep);
    const remote = await gh('/gists/' + gistId, {}, cfg.token);
    const remoteFiles = (remote && remote.files) || {};

    const imgNames = Object.keys(files);
    for (let i = 0; i < imgNames.length; i += CHUNK) {
      const part = {};
      for (const name of imgNames.slice(i, i + CHUNK)) part[name] = files[name];
      onStep('上传图片 ' + Math.min(i + CHUNK, imgNames.length) + '/' + imgNames.length + '…');
      await gh('/gists/' + gistId, { method: 'PATCH', body: JSON.stringify({ files: part }) }, cfg.token);
    }

    const lastPart = { [FILE_DATA]: { content: JSON.stringify(payload) } };
    for (const name of Object.keys(remoteFiles)) {
      if (IMG_RE.test(name) && !files[name]) lastPart[name] = null;
    }
    onStep('写入题目数据…');
    await gh('/gists/' + gistId, { method: 'PATCH', body: JSON.stringify({ files: lastPart }) }, cfg.token);

    const at = new Date().toISOString();
    setCfg({ gistId, lastAt: at, lastCount: questions.length, lastErr: '' });
    return { gistId, count: questions.length, images: imgNames.length, at };
  }

  /* 恢复：云端 → 本机（按题号合并，同题以复盘次数多的那版为准；本机独有的一律保留） */
  async function pull(hooks) {
    hooks = hooks || {};
    const onStep = hooks.onStep || function () {};
    const cfg = getCfg();
    if (!cfg.token) throw new Error('先填 GitHub Token');

    const gistId = await ensureGist(cfg.token, cfg.gistId, onStep);
    const g = await gh('/gists/' + gistId, {}, cfg.token);
    const df = (g.files || {})[FILE_DATA];
    if (!df) throw new Error('云端还没有题目数据');

    let text = df.content;
    if (df.truncated && df.raw_url) text = await (await fetch(df.raw_url)).text();
    const payload = JSON.parse(text || '{}');
    const remoteQs = Array.isArray(payload.questions) ? payload.questions : [];

    const DB = root.CuotiStore;
    const idx = await DB.getIndex();
    const byId = new Map((idx.questions || []).map((q) => [q.id, q]));
    let added = 0, updated = 0, same = 0;
    for (const rq of remoteQs) {
      if (!rq || !rq.id) continue;
      const lq = byId.get(rq.id);
      if (!lq) {
        idx.questions.push(Object.assign({}, rq));
        byId.set(rq.id, rq);
        added += 1;
      } else {
        const rc = rq.review_count || 0;
        const lc = lq.review_count || 0;
        const newer = rc > lc || (rc === lc && String(rq.next_review || '') > String(lq.next_review || ''));
        if (newer) { Object.assign(lq, rq); updated += 1; }
        else same += 1;
      }
    }
    let maxSeq = (idx.meta && idx.meta.last_seq) || 0;
    for (const q of idx.questions) {
      const m = String((q && q.id) || '').match(/-(\d+)$/);
      if (m) maxSeq = Math.max(maxSeq, parseInt(m[1], 10));
    }
    idx.meta = idx.meta || {};
    idx.meta.last_seq = maxSeq;
    await DB.saveIndex(idx);

    const images = payload.images || {};
    const need = new Set();
    idx.questions.forEach((q) => {
      if (q.page_keys && q.page_keys.length) q.page_keys.forEach((k) => need.add(k));
      else need.add(q.page_key || q.id);
    });
    const ids = Object.keys(images).filter((id) => need.has(id));
    let done = 0;
    for (const id of ids) {
      const name = images[id];
      const f = (g.files || {})[name];
      if (!f) continue;
      let b64 = f.content;
      if (f.truncated && f.raw_url) b64 = await (await fetch(f.raw_url)).text();
      if (!b64) continue;
      done += 1;
      onStep('还原图片 ' + done + '/' + ids.length + '…');
      try { await DB.saveImage(id, b64ToBlob(b64)); } catch (e) { /* 单张坏了不挡整体 */ }
    }

    const at = new Date().toISOString();
    setCfg({ gistId, lastAt: at, lastCount: idx.questions.length, lastErr: '' });
    return { added, updated, same, images: done, total: idx.questions.length, at };
  }

  /* 自动同步：改动后攒一下再推，失败只记错误、不打扰 */
  let timer = null;
  let running = false;
  function schedulePush() {
    const cfg = getCfg();
    if (root.CuotiCloud && root.CuotiCloud.isOn()) return;
    if (!cfg.token || !cfg.auto) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (running) { schedulePush(); return; }
      running = true;
      push({}).catch((e) => {
        setCfg({ lastErr: String((e && e.message) || e) });
      }).then(() => { running = false; });
    }, 4000);
  }

  root.CuotiSync = { getCfg, setCfg, testToken, push, pull, ensureGist, schedulePush };
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* 云端同步：Supabase（一题一行 + 图片进 Storage），手机电脑实时互通 */
(function (root) {
  const CFG_KEY = 'cuoti.cloud';
  const SUPA_URL = 'https://aqvcjdhyowpycmmlxfqd.supabase.co';
  const SUPA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFxdmNqZGh5b3dweWNtbWx4ZnFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNjY3ODQsImV4cCI6MjExMjY0Mjc4NH0.9zUWEMPOw9S9vgIJQ8EA6duXrYGvAsWXfPUiOU6Cxzk';
  const TABLE = 'cuoti_questions';
  const BUCKET = 'cuoti-img';
  const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.js';

  function defaults() {
    return { space: '', auto: true, status: 'off', lastAt: '', lastCount: 0, lastErr: '' };
  }
  function getCfg() {
    try { return Object.assign(defaults(), JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
    catch (e) { return defaults(); }
  }
  function setCfg(patch) {
    const c = Object.assign(getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { /* 隐私模式 */ }
    return c;
  }

  let sb = null;
  let channel = null;
  let connecting = null;
  let timer = null;
  let pushing = false;
  let sig = new Map();
  let syncPingPending = false;
  let syncPingTimer = null;
  let onChange = function () {};

  function sendSyncSignal() {
    if (!sb || !channel) return;
    if (getCfg().status !== 'live') { syncPingPending = true; return; }
    try {
      const r = channel.send({ type: 'broadcast', event: 'sync', payload: { t: Date.now() } });
      if (r && r.catch) r.catch(() => {});
    } catch (_) {}
  }

  function onSyncBroadcast() {
    if (!isOn()) return;
    if (syncPingTimer) clearTimeout(syncPingTimer);
    syncPingTimer = setTimeout(() => {
      syncPingTimer = null;
      pullAll().catch(() => {});
    }, 300);
  }

  function isOn() { return !!getCfg().space && !!sb; }

  function loadSdk() {
    return new Promise((resolve, reject) => {
      if (root.supabase && root.supabase.createClient) return resolve();
      const s = document.createElement('script');
      s.src = SDK;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('同步组件加载失败，检查网络'));
      document.head.appendChild(s);
    });
  }

  function pageKeysOf(q) {
    if (Array.isArray(q.page_keys) && q.page_keys.length) return q.page_keys.slice();
    return q.page_key ? [q.page_key] : [q.id];
  }

  /* 压到长边 1400 的 JPEG，单张一般 150–300KB */
  function toJpegBlob(blob, maxSide, quality) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const sw = img.naturalWidth || img.width;
          const sh = img.naturalHeight || img.height;
          const k = Math.min(1, (maxSide || 1400) / Math.max(sw, sh));
          const w = Math.max(1, Math.round(sw * k));
          const h = Math.max(1, Math.round(sh * k));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const cx = cv.getContext('2d');
          cx.fillStyle = '#fff';
          cx.fillRect(0, 0, w, h);
          cx.drawImage(img, 0, 0, w, h);
          const data = cv.toDataURL('image/jpeg', quality || 0.78);
          URL.revokeObjectURL(url);
          const bin = atob(String(data).split(',')[1] || '');
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: 'image/jpeg' }));
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片解码失败')); };
      img.src = url;
    });
  }

  async function uploadMissing(q) {
    const DB = root.CuotiStore;
    q.imgs = q.imgs || {};
    for (const key of pageKeysOf(q)) {
      if (q.imgs[key]) continue;
      let blob = null;
      try { blob = await DB.getImage(key); } catch (e) { blob = null; }
      if (!blob) continue;
      const small = await toJpegBlob(blob, 1400, 0.78);
      const path = getCfg().space + '/' + key + '.jpg';
      const up = await sb.storage.from(BUCKET).upload(path, small, { contentType: 'image/jpeg', upsert: true });
      if (up.error && !/already exists/i.test(String(up.error.message || ''))) throw up.error;
      q.imgs[key] = path;
    }
  }

  async function pushQuestion(q) {
    if (!sb) throw new Error('还没连上云端');
    q.u = Number(q.u) || Date.now();
    await uploadMissing(q);
    const row = { space: getCfg().space, qid: q.id, payload: q, updated_at: Number(q.u) };
    const r = await sb.from(TABLE).upsert(row, { onConflict: 'space,qid' });
    if (r.error) throw r.error;
  }

  async function pullImages(q) {
    if (!q || !q.imgs) return;
    const DB = root.CuotiStore;
    for (const key of Object.keys(q.imgs)) {
      let have = null;
      try { have = await DB.getImage(key); } catch (e) { have = null; }
      if (have) continue;
      try {
        const url = sb.storage.from(BUCKET).getPublicUrl(q.imgs[key]).data.publicUrl;
        const res = await fetch(url);
        if (!res.ok) continue;
        await DB.saveImage(key, await res.blob());
      } catch (e) { /* 单张失败不挡整体 */ }
    }
  }

  async function applyRow(row, idx, byId) {
    const q = row && row.payload;
    if (!q || !q.id) return 0;
    const ru = Number(row.updated_at) || Number(q.u) || 0;
    if (q.deleted) {
      const i = idx.questions.findIndex((x) => x.id === q.id);
      if (i >= 0) {
        const removed = idx.questions[i];
        idx.questions.splice(i, 1);
        byId.delete(q.id);
        if (root.gcOrphanImages) { try { root.gcOrphanImages([removed], idx.questions); } catch (_) {} }
        return 3;
      }
      return 0;
    }
    const local = byId.get(q.id);
    if (!local) {
      q.u = ru;
      idx.questions.push(q);
      byId.set(q.id, q);
      await pullImages(q);
      return 1;
    }
    const lu = Number(local.u) || 0;
    if (ru > lu) {
      Object.assign(local, q, { u: ru });
      await pullImages(local);
      return 2;
    }
    return 0;
  }

  async function pullAll() {
    if (!sb) return 0;
    const c = getCfg();
    const DB = root.CuotiStore;
    const idx = await DB.getIndex();
    const byId = new Map(idx.questions.map((q) => [q.id, q]));
    let changed = 0;
    let from = 0;
    const size = 500;
    while (true) {
      const r = await sb.from(TABLE).select('qid,payload,updated_at').eq('space', c.space).order('qid').range(from, from + size - 1);
      if (r.error) throw r.error;
      const rows = r.data || [];
      for (const row of rows) changed += await applyRow(row, idx, byId);
      if (rows.length < size) break;
      from += size;
    }
    if (changed) {
      idx.meta = idx.meta || {};
      if (root.CuotiLogic) idx.meta.last_seq = Math.max(Number(idx.meta.last_seq) || 0, root.CuotiLogic.maxSeqOf(idx.questions));
      await DB.saveIndex(idx);
      snapshot(idx);
      onChange();
    }
    setCfg({ lastCount: idx.questions.length, lastAt: new Date().toISOString(), lastErr: '', status: 'live' });
    return changed;
  }

  async function pushAll(onStep) {
    if (!sb) throw new Error('还没连上云端');
    const DB = root.CuotiStore;
    const idx = await DB.getIndex();
    const c = getCfg();
    const r = await sb.from(TABLE).select('qid,updated_at').eq('space', c.space).limit(5000);
    if (r.error) throw r.error;
    const map = new Map((r.data || []).map((x) => [x.qid, Number(x.updated_at) || 0]));
    let n = 0;
    for (const q of idx.questions) {
      const srv = map.get(q.id) || 0;
      const lu = Number(q.u) || 0;
      if (srv && srv >= lu) continue;
      if (onStep) onStep('上传题目 ' + (n + 1) + '…');
      q.u = Date.now();
      await pushQuestion(q);
      n += 1;
    }
    if (n) {
      await DB.saveIndex(idx);
      sendSyncSignal();
    }
    snapshot(idx);
    setCfg({ lastCount: idx.questions.length, lastAt: new Date().toISOString() });
    return n;
  }

  async function deleteRow(id) {
    if (!sb) return;
    const now = Date.now();
    const r = await sb.from(TABLE).upsert({
      space: getCfg().space,
      qid: id,
      payload: { id: id, deleted: true, u: now },
      updated_at: now
    }, { onConflict: 'space,qid' });
    if (r.error) throw r.error;
    sendSyncSignal();
  }

  function snapshot(idx) {
    sig = new Map((idx.questions || []).map((q) => [q.id, JSON.stringify(q)]));
  }

  async function runDiff() {
    if (!sb || !getCfg().auto) return;
    if (pushing) { schedulePush(); return; }
    pushing = true;
    try {
      const DB = root.CuotiStore;
      const idx = await DB.getIndex();
      const now = Date.now();
      const changed = [];
      const seen = new Set();
      for (const q of idx.questions) {
        seen.add(q.id);
        const s = JSON.stringify(q);
        if (sig.get(q.id) !== s) { q.u = now; changed.push(q); }
      }
      const gone = Array.from(sig.keys()).filter((id) => !seen.has(id));
      if (changed.length) {
        await DB.saveIndex(idx);
        for (const q of changed) {
          try {
            await pushQuestion(q);
            sig.set(q.id, JSON.stringify(q));
          } catch (e) {
            setCfg({ lastErr: String((e && e.message) || e) });
          }
        }
      }
      for (const id of gone) {
        try { await deleteRow(id); sig.delete(id); } catch (e) { /* 断网稍后再删 */ }
      }
      if (changed.length || gone.length) {
        setCfg({ lastAt: new Date().toISOString(), lastCount: idx.questions.length });
        sendSyncSignal();
      }
    } finally {
      pushing = false;
    }
  }

  function schedulePush() {
    const c = getCfg();
    if (!c.space || !c.auto) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; runDiff(); }, 800);
  }

  function onRemote(payload) {
    const DB = root.CuotiStore;
    const space = getCfg().space;
    (async () => {
      if (!payload || !payload.new) {
        const old = payload && payload.old;
        if (!old || old.space !== space || !old.qid) return;
        const idx = await DB.getIndex();
        const i = idx.questions.findIndex((q) => q.id === old.qid);
        if (i >= 0) {
          idx.questions.splice(i, 1);
          await DB.saveIndex(idx);
          sig.delete(old.qid);
          onChange();
        }
        return;
      }
      const row = payload.new;
      if (row.space !== space) return;
      const idx = await DB.getIndex();
      const byId = new Map(idx.questions.map((q) => [q.id, q]));
      const n = await applyRow(row, idx, byId);
      if (n) {
        await DB.saveIndex(idx);
        if (byId.get(row.qid)) sig.set(row.qid, JSON.stringify(byId.get(row.qid)));
        else sig.delete(row.qid);
        onChange();
      }
    })().catch(() => {});
  }

  async function connect() {
    const c = getCfg();
    if (!c.space) throw new Error('先填空间码');
    if (sb && channel) return;
    if (connecting) return connecting;
    connecting = (async () => {
      setCfg({ status: 'connecting', lastErr: '' });
      await loadSdk();
      if (!sb) {
        sb = root.supabase.createClient(SUPA_URL, SUPA_KEY, {
          global: { headers: { 'x-space-code': c.space } },
          auth: { persistSession: false, autoRefreshToken: false }
        });
      }
      await pullAll();
      if (channel) { try { sb.removeChannel(channel); } catch (e) { /* ignore */ } }
      channel = sb.channel('cuoti-' + c.space)
        .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: 'space=eq.' + c.space }, onRemote)
        .on('broadcast', { event: 'sync' }, onSyncBroadcast)
        .subscribe((st) => {
          if (st === 'SUBSCRIBED') {
            setCfg({ status: 'live' });
            if (syncPingPending) { syncPingPending = false; sendSyncSignal(); }
          }
          else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') {
            setCfg({ status: 'connecting' });
            setTimeout(() => {
              channel = null;
              connect().catch(() => {});
            }, 5000);
          }
        });
      setCfg({ status: 'live' });
      snapshot(await root.CuotiStore.getIndex());
    })();
    try { await connecting; } finally { connecting = null; }
  }

  async function reconnect() {
    try { if (sb && channel) await sb.removeChannel(channel); } catch (e) { /* ignore */ }
    channel = null;
    sb = null;
    await connect();
  }

  async function disconnect() {
    try { if (sb && channel) await sb.removeChannel(channel); } catch (e) { /* ignore */ }
    channel = null;
    sb = null;
    setCfg({ status: 'off' });
  }

  async function init() {
    const c = getCfg();
    if (!c.space) { setCfg({ status: 'off' }); return; }
    try {
      await connect();
      await pushAll();
      await pullAll();
    } catch (e) {
      setCfg({ status: 'error', lastErr: String((e && e.message) || e) });
    }
  }

  async function syncNow(onStep) {
    if (!sb) await connect();
    await pullAll();
    const n = await pushAll(onStep);
    await pullAll();
    return { pushed: n, total: getCfg().lastCount, at: getCfg().lastAt };
  }

  async function removeStoragePaths(paths) { if (!sb || !paths || !paths.length) return; try { await sb.storage.from(BUCKET).remove(paths); } catch (_) {} }
  root.CuotiCloud = {
    getCfg, setCfg, removeStoragePaths, connect, reconnect, disconnect, init, syncNow, pushAll, pullAll,
    schedulePush, deleteRow, snapshot, isOn,
    setOnChange: (fn) => { onChange = fn || function () {}; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
