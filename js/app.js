(function () {
  const L = window.CuotiLogic;
  const DB = window.CuotiStore;
  const SYNC = window.CuotiSync;
  const CLOUD = window.CuotiCloud;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const MODULES = ['政治理论', '言语理解', '数量关系', '判断推理', '图推', '资料分析', '常识判断'];
  const REASONS = ['知识点不会', '粗心', '时间不够', '概念混淆', '未说明'];
  const CHAINS = ['定位', '关系', '词义', '计算', '策略'];
  const CHAIN_TIPS = {
    定位: '没找准文段或数据在哪',
    关系: '找准了但没理清逻辑/数量关系',
    词义: '题干或选项里的词理解偏了',
    计算: '思路对但算式/估算/单位出错',
    策略: '会做但选了错的做题方式'
  };
  const SPEEDS = ['可快速定位', '不宜粗估，需直除或精算', '数据不足，待核验'];
  const ABCD = ['A', 'B', 'C', 'D'];

  const state = {
    idx: { meta: { last_seq: 0 }, questions: [] },
    tab: 'today',
    statusFilter: '',
    moduleFilter: '',
    reasonFilter: '',
    searchQuery: '',
    sortMode: 'due',
    module: '',
    userAnswer: '',
    correct: '',
    speed: '',
    reason: '',
    chain: '',
    currentId: null,
    today: L.todayStr(),
    notes: [],
    selectMode: false,
    selected: new Set(),
    visibleIds: []
  };

  const todayLabel = () => {
    const d = new Date();
    const w = '日一二三四五六'[d.getDay()];
    return `${d.getMonth() + 1}月${d.getDate()}日 周${w}`;
  };

  /* ---------- 基础 UI ---------- */
  let toastTimer = null;
  let toastAct = null;
  function toast(msg, actionLabel, fn) {
    const t = $('#toast');
    toastAct = fn || null;
    t.innerHTML = esc(msg) + (actionLabel ? ` <button class="toast-act" id="toastAct">${esc(actionLabel)}</button>` : '');
    t.style.pointerEvents = actionLabel ? 'auto' : 'none';
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.classList.remove('on');
      t.style.pointerEvents = 'none';
      toastAct = null;
    }, actionLabel ? 4200 : 2400);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    $('#toast').classList.remove('on');
    $('#toast').style.pointerEvents = 'none';
    toastAct = null;
  }

  function openSheet(html) {
    reviewTimerReset();
    inkCleanup();
    $('#sheetBody').innerHTML = html;
    $('#sheetWrap').classList.add('on');
    $('#sheetWrap').setAttribute('aria-hidden', 'false');
  }
  let activeSheetImgUrls = [];
  let inReviewSession = false;
  function revokeSheetImgUrls() {
    while (activeSheetImgUrls.length) {
      try { URL.revokeObjectURL(activeSheetImgUrls.pop()); } catch (_) {}
    }
  }
  function imgKeysOfQ(q) {
    if (!q) return [];
    return (Array.isArray(q.page_keys) && q.page_keys.length) ? q.page_keys.slice() : [q.page_key || q.id];
  }
  async function gcOrphanImages(removedQs, remainingQs) {
    if (!Array.isArray(removedQs) || !removedQs.length) return;
    const used = new Set();
    (remainingQs || []).forEach((q) => imgKeysOfQ(q).forEach((k) => { if (k) used.add(k); }));
    const orphanKeys = [];
    const cloudPaths = [];
    const seen = new Set();
    removedQs.forEach((q) => {
      imgKeysOfQ(q).forEach((k) => {
        if (k && !used.has(k) && !seen.has(k)) {
          seen.add(k);
          orphanKeys.push(k);
          if (q.imgs && q.imgs[k]) cloudPaths.push(q.imgs[k]);
        }
      });
    });
    for (const k of orphanKeys) {
      try { await DB.delImage(k); } catch (_) {}
    }
    if (cloudPaths.length && CLOUD && typeof CLOUD.removeStoragePaths === 'function') {
      try { await CLOUD.removeStoragePaths(cloudPaths); } catch (_) {}
    }
  }
  window.gcOrphanImages = gcOrphanImages;
  function getScheduler() {
    try { return localStorage.getItem('cuoti.scheduler') === 'fsrs' ? 'fsrs' : 'classic'; } catch (_) { return 'classic'; }
  }
  function setScheduler(v) {
    try { localStorage.setItem('cuoti.scheduler', v === 'fsrs' ? 'fsrs' : 'classic'); } catch (_) {}
  }
  function closeSheet() {
    reviewTimerReset();
    inkCleanup();
    revokeSheetImgUrls();
    resetViewportZoom(false);
    inReviewSession = false;
    session.activeSet = null;
    $('#sheetWrap').classList.remove('on');
    $('#sheetWrap').setAttribute('aria-hidden', 'true');
    state.currentId = null;
  }

  const ICONS = {
    today: '<path d="M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linecap="round"/><circle cx="9" cy="13.5" r="1.1" fill="currentColor"/><circle cx="15" cy="13.5" r="1.1" fill="currentColor"/>',
    list: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H17a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6.5A1.5 1.5 0 0 1 5 19.5V4.5Z" stroke="currentColor" fill="none" stroke-width="1.7"/><path d="M9 8h6M9 12h6M9 16h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    add: '<circle cx="12" cy="12" r="8.2" stroke="currentColor" fill="none" stroke-width="1.7"/><path d="M12 8.2v7.6M8.2 12h7.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    stats: '<path d="M4 20V10M9 20V5M14 20v-7M19 20V8" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round"/>',
    settings: '<path d="M4 7h4.2M11.8 7H20M4 17h8M16 17H20" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linecap="round"/><circle cx="10" cy="7" r="2.2" stroke="currentColor" fill="none" stroke-width="1.7"/><circle cx="14" cy="17" r="2.2" stroke="currentColor" fill="none" stroke-width="1.7"/>'
  };

  const TABS = [
    ['today', '今日'], ['list', '错题本'], ['add', '录入'], ['stats', '统计'], ['settings', '设置']
  ];

  function renderNav() {
    const due = L.dueList(state.idx.questions, state.today).length;
    $('#nav').innerHTML = TABS.map(([k, label]) => `
      <button data-tab="${k}" class="${state.tab === k ? 'on' : ''}">
        <svg class="ico" viewBox="0 0 24 24">${ICONS[k]}</svg>
        <span>${label}</span>
        ${k === 'today' && due ? `<i class="badge">${due}</i>` : ''}
      </button>`).join('');
  }

  function renderTop() {
    if (state.selectMode) {
      const all = state.visibleIds.length > 0 && state.visibleIds.every((id) => state.selected.has(id));
      $('#topbar').innerHTML = `<div class="sel-head">
        <button class="sel-btn" id="selCancel">取消</button>
        <div class="sel-title">已选 ${state.selected.size} 题</div>
        <button class="sel-btn" id="selAll">${all ? '取消全选' : '全选'}</button>
      </div>`;
      return;
    }
    let title = '', sub = '';
    if (state.tab === 'today') { title = '今日'; sub = todayLabel() + (state.notes.length ? ` · 今日已记 ${state.notes.length} 条` : ''); }
    if (state.tab === 'list') { title = '错题本'; sub = `共 ${state.idx.questions.length} 题`; }
    if (state.tab === 'add') { title = '录入'; sub = '拍照 / 粘贴 → 校对 → 归档'; }
    if (state.tab === 'stats') { const s = L.stats(state.idx.questions, state.today); title = '统计'; sub = `待二刷 ${s.pending} · 已掌握 ${s.mastered}`; }
    if (state.tab === 'settings') { title = '设置'; sub = '接口、导出与备份'; }
    $('#topbar').innerHTML = `<h1>${title}</h1><div class="sub">${esc(sub)}</div>`;
  }

  /* ---------- 批量选择 ---------- */
  function refreshSelectionVisuals() {
    document.body.classList.toggle('selecting', state.selectMode);
    $$('#dueList .item[data-qid], #listBody .item[data-qid]').forEach((item) => {
      item.classList.toggle('selected', state.selectMode && state.selected.has(item.dataset.qid));
    });
    const n = state.selected.size;
    const bn = $('#batchN');
    if (bn) bn.textContent = n;
    ['batchDelete', 'batchMaster', 'batchExport'].forEach((id) => {
      const b = $('#' + id);
      if (b) b.disabled = !n;
    });
    if (state.selectMode) renderTop();
  }

  function enterSelect(id) {
    if (state.tab !== 'today' && state.tab !== 'list') return;
    state.selectMode = true;
    state.selected.clear();
    if (id) state.selected.add(id);
    refreshSelectionVisuals();
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
  }

  function exitSelect() {
    if (!state.selectMode) return;
    state.selectMode = false;
    state.selected.clear();
    refreshSelectionVisuals();
    renderTop();
  }

  function toggleSelect(id) {
    if (!state.selectMode) return;
    if (state.selected.has(id)) state.selected.delete(id);
    else state.selected.add(id);
    refreshSelectionVisuals();
  }

  function toggleSelectAll() {
    const all = state.visibleIds.length > 0 && state.visibleIds.every((id) => state.selected.has(id));
    if (all) state.selected.clear();
    else state.visibleIds.forEach((id) => state.selected.add(id));
    refreshSelectionVisuals();
  }

  function endSelectAndRender() {
    state.selectMode = false;
    state.selected.clear();
    document.body.classList.remove('selecting');
    renderToday(); renderList(); renderNav(); renderTop();
    if (state.tab === 'stats') renderStats();
  }

  function setTab(tab) {
    if (state.selectMode) {
      state.selectMode = false;
      state.selected.clear();
      document.body.classList.remove('selecting');
    }
    state.tab = tab;
    $$('.view').forEach((v) => { v.style.display = v.id === 'v-' + tab ? 'block' : 'none'; });
    renderTop(); renderNav();
    if (tab === 'today') renderToday();
    if (tab === 'list') renderList();
    if (tab === 'stats') renderStats();
    window.scrollTo(0, 0);
  }

  /* ---------- 今日 ---------- */
  function renderToday() {
    const st = L.stats(state.idx.questions, state.today);
    $('#todayTiles').innerHTML = `
      <div class="tile accent"><div class="n">${st.due_today}</div><div class="k">今日到期</div></div>
      <div class="tile"><div class="n">${st.pending}</div><div class="k">待二刷</div></div>
      <div class="tile"><div class="n">${st.mastered}</div><div class="k">已掌握</div></div>`;

    let due = L.dueList(state.idx.questions, state.today);
    due = groupReviewItems(due).flatMap((it) => (it.type === 'set' ? it.ids.map(findQ).filter(Boolean) : [findQ(it.id)].filter(Boolean)));
    if (state.tab === 'today') state.visibleIds = due.map((q) => q.id);
    if (!due.length) {
      $('#dueList').innerHTML = `<div class="empty"><div class="big">✓</div>今天没有到期错题<br><span class="tiny">按 D+1 / 3 / 7 / 14 / 30 的节奏，到了会自己冒出来</span></div>`;
    } else {
      $('#dueList').innerHTML = `<div class="btn-row start-all">`
        + `<button class="btn primary" id="btnStartAll">开始二刷（${due.length} 题）</button>`
        + `<button class="btn ghost" id="btnTodayExport">导出今日</button>`
        + `</div>`
        + `<div class="tiny muted list-hint">长按任意题目可批量整理</div>`
        + `<div class="list-group">` + due.map((q) => {
          const mates = setMembersOf(q);
          const pos = mates.findIndex((x) => x.id === q.id);
          const setTag = mates.length > 1 ? ` · 题组 ${pos + 1}/${mates.length}` : '';
          return `
        <button class="item" data-qid="${esc(q.id)}" data-review="${esc(q.id)}">
          <div class="l1">
            <span class="mod">${esc(q.module)} · ${esc(q.question_type)}${setTag}</span>
            ${(Array.isArray(q.tags) && q.tags.includes('待AI精讲')) ? '<span class="chip blue">待AI精讲</span>' : ''}
            <span class="chip ${L.relativeLabel(q.next_review, state.today).startsWith('今天') ? 'amber' : 'red'}">${esc(L.relativeLabel(q.next_review, state.today))}</span>
          </div>
          <div class="q">${esc(q.question_text)}</div>
          <div class="meta"><span>${esc(q.error_reason || '未说明')}</span><span>${esc(q.method || '无方法标注')}</span><span>第 ${(q.review_count || 0) + 1} 次复盘</span></div>
        </button>`;
        }).join('') + `</div>`;
    }

    $('#noteCount').textContent = state.notes.length ? `${state.notes.length} 条` : '';
    $('#noteList').innerHTML = state.notes.length
      ? state.notes.map((n) => `<div>${esc(n)}</div>`).join('')
      : '<div class="muted tiny">还没有记录</div>';
    if (state.selectMode) refreshSelectionVisuals();
  }

  async function addNote() {
    const v = $('#noteInput').value.trim();
    if (!v) return;
    state.notes.push(v);
    await DB.saveDaily({ date: state.today, notes: state.notes });
    $('#noteInput').value = '';
    renderToday(); renderTop();
    toast('已记录');
  }

  /* ---------- 错题本 ---------- */
  function groupKeyOf(q) {
    const sid = String(q.set_id || '').trim();
    if (sid) return 'set:' + sid;
    if (q.module === '资料分析' && q.page_key) return 'page:' + q.page_key;
    return '';
  }

  function setMembersOf(q) {
    const key = groupKeyOf(q);
    if (!key) return [];
    const rank = (x) => Number(x.set_index) || parseInt(x.question_no, 10) || 0;
    return state.idx.questions
      .filter((x) => groupKeyOf(x) === key)
      .sort((a, b) => rank(a) - rank(b) || String(a.id).localeCompare(String(b.id)));
  }

  function setMaterialOf(q) {
    if (q.material) return q.material;
    const hit = setMembersOf(q).find((x) => x.material);
    return hit ? hit.material : '';
  }

  // 题目/题组是否绑定了原图（含待同步的图）：有原图就不再重复展示表格转出的文字材料
  function hasQImage(q) {
    return !!(q && ((Array.isArray(q.page_keys) && q.page_keys.length) || q.page_key));
  }

  function groupHasImage(q) {
    if (hasQImage(q)) return true;
    return setMembersOf(q).some(hasQImage);
  }

  // 一道题引用到的页面原图 key（多图题共用同一组 page_keys）
  function qPageKeys(q) {
    if (!q) return [];
    const list = (Array.isArray(q.page_keys) && q.page_keys.length)
      ? q.page_keys
      : (q.page_key ? [q.page_key] : []);
    return Array.from(new Set(list.map((x) => String(x || '').trim()).filter(Boolean)));
  }

  // 图推题判定：判断推理里的图形推理/空间重构/立体拼合等（资料分析不算）
  function isTuQ(q) {
    if (!q) return false;
    const mod = String(q.module || '').trim();
    const ty = String(q.question_type || '').trim();
    if (mod === '资料分析' || /资料分析/.test(mod)) return false;
    return /图形|图推|空间重构|立体拼合|截面|三视图|展开图|六面体|折纸盒|平面拼合|立体图形/.test(mod + ' ' + ty);
  }

  // 每道题归属的「导出图片模块」：资料分析、图推（从判断推理里单列）、其余按 module
  function imgModOfQ(q) {
    if (!q) return '';
    const mod = String(q.module || '').trim();
    if (mod === '资料分析' || /资料分析/.test(mod)) return '资料分析';
    if (isTuQ(q)) return '图推';
    return mod || '未分类';
  }
  const EXPORT_IMG_MODS = ['言语理解', '数量关系', '判断推理', '资料分析', '常识判断', '政治理论', '图推'];

  // withImages: Set=勾选的模块；'key'=默认资料分析+图推；true/'all'=全部带图；false=都不带
  function groupNeedsImage(list, withImages) {
    if (!withImages) return false;
    if (withImages === 'key') withImages = new Set(['资料分析', '图推']);
    if (withImages instanceof Set) return (list || []).some((q) => withImages.has(imgModOfQ(q)));
    return true;
  }

  // 导出分组：同一 set_id 或共用同一张原图的题并成一组，保证题组共用的一组图只排一次
  function exportGroupsOf(qs) {
    const n = qs.length;
    const parent = Array.from({ length: n }, (_, i) => i);
    const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
    const owner = new Map();
    qs.forEach((q, i) => {
      const keys = qPageKeys(q);
      if (q.page_key) keys.push(String(q.page_key).trim());
      if (q.set_id) keys.push('set:' + String(q.set_id).trim());
      keys.filter(Boolean).forEach((k) => {
        if (owner.has(k)) union(owner.get(k), i);
        else owner.set(k, i);
      });
    });
    const buckets = new Map();
    qs.forEach((q, i) => {
      const root = find(i);
      if (!buckets.has(root)) buckets.set(root, []);
      buckets.get(root).push(q);
    });
    return Array.from(buckets.values());
  }

  function listItemHtml(q, inSet, pos) {
    const head = inSet
      ? `${q.question_no ? '第 ' + q.question_no + ' 题' : '第 ' + pos + ' 题'}${q.question_type ? ' · ' + q.question_type : ''}`
      : `${q.module} · ${q.question_type}`;
    return `<button class="item${inSet ? ' set-item' : ''}" data-qid="${esc(q.id)}" data-detail="${esc(q.id)}">
        <div class="l1">
          <span class="mod">${esc(head)}</span>
          ${(Array.isArray(q.tags) && q.tags.includes('待AI精讲')) ? '<span class="chip blue">待AI精讲</span>' : ''}
          <span class="chip ${q.status === '已掌握' ? 'green' : 'amber'}">${esc(q.status)}</span>
        </div>
        <div class="q">${esc(q.question_text)}</div>
        <div class="meta"><span>${esc(q.id)}</span><span>下次 ${esc(q.next_review)}</span><span>复盘 ${q.review_count || 0} 次</span></div>
      </button>`;
  }

  function renderList() {
    const mods = ['', ...MODULES];
    $('#listModuleSeg').innerHTML = mods.map((m) => `<button data-module="${esc(m)}" class="${state.moduleFilter === m ? 'on' : ''}">${m ? esc(m.slice(0, 2)) : '全部'}</button>`).join('');

    // 错因筛选胶囊
    const rChipsEl = $('#listReasonChips');
    if (rChipsEl) {
      const rCounts = {};
      state.idx.questions.forEach((q) => {
        const er = (q.error_reason || '').trim();
        if (er) rCounts[er] = (rCounts[er] || 0) + 1;
      });
      const rTop = Object.keys(rCounts).sort((a, b) => rCounts[b] - rCounts[a]).slice(0, 8);
      rChipsEl.innerHTML = rTop.length
        ? [`<button class="list-chip ${!state.reasonFilter ? 'on' : ''}" data-reason="">全部错因</button>`]
          .concat(rTop.map((r) => `<button class="list-chip ${state.reasonFilter === r ? 'on' : ''}" data-reason="${esc(r)}">${esc(r)} (${rCounts[r]})</button>`)).join('')
        : '';
    }

    let qs = state.idx.questions.slice().reverse();
    if (state.statusFilter) qs = qs.filter((q) => q.status === state.statusFilter);
    if (state.moduleFilter) qs = qs.filter((q) => q.module === state.moduleFilter);
    if (state.reasonFilter) qs = qs.filter((q) => (q.error_reason || '').trim() === state.reasonFilter);
    const sq = (state.searchQuery || '').trim().toLowerCase();
    if (sq) {
      qs = qs.filter((q) => {
        const hay = [q.id, q.question_text, q.explanation, q.method, q.error_reason, q.material, (q.tags || []).join(' ')].join(' ').toLowerCase();
        return hay.indexOf(sq) >= 0;
      });
    }
    if (state.sortMode === 'due') {
      qs.sort((a, b) => {
        const da = a.status === '待二刷' && a.next_review <= state.today ? 0 : (a.status === '待二刷' ? 1 : 2);
        const db = b.status === '待二刷' && b.next_review <= state.today ? 0 : (b.status === '待二刷' ? 1 : 2);
        return da - db || String(a.next_review || '').localeCompare(String(b.next_review || ''));
      });
    } else if (state.sortMode === 'wrong') {
      qs.sort((a, b) => (b.review_count || 0) - (a.review_count || 0) || String(b.id).localeCompare(String(a.id)));
    }

    if (!qs.length) {
      if (state.tab === 'list') state.visibleIds = [];
      $('#listBody').innerHTML = `<div class="empty"><div class="big">◻</div>这里还没有错题<br><span class="tiny">去「录入」页拍一道，或从设置里导入 JSON</span></div>`;
      return;
    }
    if (state.tab === 'list') state.visibleIds = qs.map((q) => q.id);

    const buckets = [];
    const seen = new Map();
    qs.forEach((q) => {
      const key = groupKeyOf(q);
      if (!key) { buckets.push({ type: 'single', q }); return; }
      if (!seen.has(key)) {
        const b = { type: 'set', key, members: [] };
        seen.set(key, b);
        buckets.push(b);
      }
      seen.get(key).members.push(q);
    });

    const html = buckets.map((b) => {
      if (b.type === 'single') return listItemHtml(b.q, false, 0);
      if (b.members.length < 2) return listItemHtml(b.members[0], false, 0);
      const members = b.members.slice().sort((a, c) => {
        const ra = Number(a.set_index) || parseInt(a.question_no, 10) || 0;
        const rc = Number(c.set_index) || parseInt(c.question_no, 10) || 0;
        return ra - rc || String(a.id).localeCompare(String(c.id));
      });
      const first = members[0];
      const material = (members.find((q) => q.material) || {}).material || '';
      const hasImg = members.some(hasQImage);
      const done = members.filter((q) => q.status === '已掌握').length;
      return `<section class="set-block">
        <div class="set-head">
          <div class="set-title">${esc(first.module)} · ${esc(first.set_title || '材料题组')}</div>
          <span class="chip gray">${members.length} 题</span>
          <button class="btn ghost sm set-review-btn" type="button" data-review-set="${esc(first.id)}">二刷整篇</button>
        </div>
        <div class="set-sub">待二刷 ${members.length - done} · 已掌握 ${done}</div>
        ${material && !hasImg ? `<div class="set-material">${esc(material)}</div>` : ''}
        <div class="set-list">${members.map((q, i) => listItemHtml(q, true, i + 1)).join('')}</div>
      </section>`;
    }).join('');

    $('#listBody').innerHTML = `<div class="tiny muted list-hint">长按可批量整理；资料分析按一篇材料归为一个题组</div><div class="list-group">${html}</div>`;
    if (state.selectMode) refreshSelectionVisuals();
  }

  /* ---------- 落盘（顺带触发自动云同步） ---------- */

  async function persist() {
    await DB.saveIndex(state.idx);
    try { if (SYNC) SYNC.schedulePush(); } catch (e) { /* 同步失败不影响本地保存 */ }
    try { if (CLOUD) CLOUD.schedulePush(); } catch (e) { /* 同上 */ }
  }

  /* ---------- 删除（带撤销） ---------- */

  async function deleteQuestion(id, withUndo) {
    const idx = state.idx.questions.findIndex((q) => q.id === id);
    if (idx < 0) return;
    const q = state.idx.questions[idx];
    state.idx.questions.splice(idx, 1);
    if (state.currentId === id) closeSheet();
    let undone = false;
    await persist();
    renderToday(); renderList(); renderNav(); renderTop();
    const undo = async () => {
      undone = true;
      if (state.idx.questions.some((x) => x.id === q.id)) return;
      state.idx.questions.splice(Math.min(idx, state.idx.questions.length), 0, q);
      await persist();
      renderToday(); renderList(); renderNav(); renderTop();
      toast('已撤销删除');
    };
    if (withUndo) {
      toast('已删除 1 题', '撤销', undo);
      setTimeout(() => { if (!undone && !state.idx.questions.some((x) => x.id === q.id)) gcOrphanImages([q], state.idx.questions); }, 5000);
    } else {
      await gcOrphanImages([q], state.idx.questions);
      toast('已删除');
    }
  }

  async function batchDelete() {
    const n = state.selected.size;
    if (!n) return;
    if (!window.confirm(`确定删除选中的 ${n} 道错题？（可在 5 秒内撤销，超时后将清理关联原图）`)) return;
    const removed = Array.from(state.selected).map((id) => ({
      id, q: findQ(id), idx: state.idx.questions.findIndex((x) => x.id === id)
    })).filter((x) => x.q && x.idx >= 0);
    if (!removed.length) { exitSelect(); return; }
    const ids = new Set(removed.map((x) => x.id));
    state.idx.questions = state.idx.questions.filter((q) => !ids.has(q.id));
    endSelectAndRender();
    let undone = false;
    await persist();
    const undo = async () => {
      undone = true;
      removed.slice().sort((a, b) => a.idx - b.idx).forEach((x) => {
        if (!state.idx.questions.some((q) => q.id === x.q.id)) {
          state.idx.questions.splice(Math.min(x.idx, state.idx.questions.length), 0, x.q);
        }
      });
      await persist();
      renderToday(); renderList(); renderNav(); renderTop();
      toast('已撤销删除');
    };
    toast(`已删除 ${removed.length} 题`, '撤销', undo);
    setTimeout(() => {
      if (!undone) {
        const stillGone = removed.map((x) => x.q).filter((rq) => !state.idx.questions.some((q) => q.id === rq.id));
        gcOrphanImages(stillGone, state.idx.questions);
      }
    }, 5200);
  }

  async function batchMaster() {
    const ids = Array.from(state.selected);
    if (!ids.length) return;
    const before = ids.map((id) => {
      const q = findQ(id);
      return q ? { id, status: q.status, consecutive_correct: q.consecutive_correct, interval_index: q.interval_index, next_review: q.next_review } : null;
    }).filter(Boolean);
    if (!before.length) { exitSelect(); return; }
    before.forEach((x) => {
      const q = findQ(x.id);
      if (!q) return;
      q.status = '已掌握';
      q.consecutive_correct = Math.max(2, q.consecutive_correct || 0);
      q.interval_index = L.INTERVALS.length - 1;
      q.next_review = L.addDays(state.today, L.INTERVALS[L.INTERVALS.length - 1]);
    });
    endSelectAndRender();
    await persist();
    const undo = async () => {
      before.forEach((x) => {
        const q = findQ(x.id);
        if (!q) return;
        q.status = x.status;
        q.consecutive_correct = x.consecutive_correct;
        q.interval_index = x.interval_index;
        q.next_review = x.next_review;
      });
      await persist();
      renderToday(); renderList(); renderNav(); renderTop();
      toast('已撤销掌握标记');
    };
    toast(`已把 ${before.length} 题标为已掌握`, '撤销', undo);
  }

  function batchExport() {
    const qs = Array.from(state.selected).map(findQ).filter(Boolean);
    if (!qs.length) return;
    openExportSheet(qs);
    exitSelect();
  }

  function wireListGestures() {
    let st = null;
    let lpTimer = null;
    let lpPid = null;
    let longPressed = false;
    let swallowClick = false;
    const clearLp = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };

    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (state.selectMode) return;
      const item = e.target.closest('.item[data-qid]');
      if (!item) return;
      st = { item, id: item.dataset.qid, x0: e.clientX, y0: e.clientY, pid: e.pointerId };
      clearLp();
      lpTimer = setTimeout(() => {
        if (!st || state.selectMode) return;
        lpTimer = null;
        lpPid = e.pointerId;
        longPressed = true;
        st = null;
        enterSelect(item.dataset.qid);
      }, 480);
    }, true);

    document.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.pid) return;
      if (Math.abs(e.clientX - st.x0) > 10 || Math.abs(e.clientY - st.y0) > 10) {
        clearLp();
        st = null;
      }
    }, { passive: true });

    document.addEventListener('pointerup', (e) => {
      clearLp();
      if (st && e.pointerId === st.pid) st = null;
      if (longPressed && e.pointerId === lpPid) {
        longPressed = false;
        swallowClick = true;
        setTimeout(() => { swallowClick = false; }, 400);
      }
    }, true);
    document.addEventListener('pointercancel', (e) => {
      clearLp();
      if (st && e.pointerId === st.pid) st = null;
      if (longPressed && e.pointerId === lpPid) { longPressed = false; swallowClick = false; }
    }, true);

    // 长按选中时，iPhone 不要弹出系统菜单
    document.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.item[data-qid]')) e.preventDefault();
    });

    // 长按松手后的那次 click 不能把刚选中的题又取消掉
    document.addEventListener('click', (e) => {
      if (swallowClick) {
        swallowClick = false;
        if (e.target.closest('.item[data-qid]')) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    }, true);
  }

  /* ---------- 详情 / 二刷 ---------- */
  function findQ(id) { return state.idx.questions.find((q) => q.id === id); }

  function openDetail(id) {
    const q = findQ(id);
    if (!q) return;
    state.currentId = id;
    const mates = setMembersOf(q);
    const pos = mates.findIndex((x) => x.id === q.id);
    const inSet = mates.length > 1;
    const material = setMaterialOf(q);
    const hideMatWithImg = groupHasImage(q);
    const setBar = inSet ? `<div class="set-tabs"><span class="tiny muted">同组</span>${mates.map((x, i) => `<button class="set-tab${x.id === q.id ? ' on' : ''}" data-detail="${esc(x.id)}" title="${esc(x.question_type || '')}">${esc(x.question_no || i + 1)}</button>`).join('')}</div>` : '';
    const chips = [
      `<span class="chip ${q.status === '已掌握' ? 'green' : 'amber'}">${esc(q.status)}</span>`,
      `<span class="chip gray">我的 ${esc(q.user_answer || '未作答')}</span>`,
      `<span class="chip">正确 ${esc(q.correct_answer)}</span>`
    ].join('');
    const hist = (q.review_history || []).slice().reverse().map((h) => `
      <div class="t"><span class="muted">${esc(h.date)}</span><span>${h.result === 'correct' ? '记得' : '不记得'}</span>${h.elapsed_sec ? `<span class="muted">${esc(fmtSec(h.elapsed_sec))}</span>` : ''}<span class="muted">→ ${esc(h.next_review)}</span></div>`).join('') || '<div class="t muted">还没有复盘记录</div>';

    openSheet(`
      <div class="sheet-head"><div class="t">${esc(q.module)} · ${esc(q.question_type)}${inSet ? ` · 题组第 ${pos + 1}/${mates.length} 题` : ''}</div><button class="x" data-close>✕</button></div>
      <div class="card tight">
        <div class="ans-line">${chips}</div>
        <div class="kv" style="margin-top:10px">
          <div class="k">错因</div><div>${esc(q.error_reason || '未说明')}${q.error_chain ? '（' + esc(q.error_chain) + (q.error_chain_note ? ' · ' + esc(q.error_chain_note) : '') + '）' : ''}</div>
          <div class="k">方法</div><div>${esc(q.method || '—')}${q.speed_note ? '｜' + esc(q.speed_note) : ''}</div>
          <div class="k">编号</div><div>${esc(q.id)}</div>
          <div class="k">下次复盘</div><div>${esc(q.next_review)}（${esc(L.relativeLabel(q.next_review, state.today))}）</div>
        </div>
        ${(q.tags || []).length ? `<div style="margin-top:10px">${q.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      </div>
      ${setBar}
      <div class="card">
        <div class="qimg" id="detailImg"></div>
        ${material ? `<div class="qtext material-text"${hideMatWithImg ? ' data-hide-with-image="1" hidden' : ''}>${esc(material)}</div>` : ''}
        <div class="qtext">${esc(q.question_text)}</div>
        ${q.options && Object.keys(q.options).length ? `<div class="opts">${Object.entries(q.options).map(([k, v]) => `<div>${esc(k)}. ${esc(v)}</div>`).join('')}</div>` : ''}
      </div>
      <div class="card">${formatExplanationHTML(q.explanation, q)}${q.fix ? `<div class="hint" style="margin-top:10px"><b>下次固定动作：</b>${esc(q.fix)}</div>` : ''}</div>
      <div class="h2" style="margin-top:4px"><span>复盘记录</span></div>
      <div class="card tight timeline">${hist}</div>
      ${inSet
        ? `<button class="btn block primary" data-review-set="${esc(q.id)}" style="margin-top:8px">二刷整篇（${mates.length} 题）</button>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn ghost" data-review-single="${esc(q.id)}">只刷本题</button>
        <button class="btn ghost" data-copy="${esc(q.id)}">复制 Markdown</button>
      </div>`
        : `<div class="btn-row" style="margin-top:8px">
        <button class="btn primary" data-review-single="${esc(q.id)}">开始二刷</button>
        <button class="btn ghost" data-copy="${esc(q.id)}">复制 Markdown</button>
      </div>`}
      <button class="btn block ghost" data-edit="${esc(q.id)}" style="margin-top:8px">编辑这道题</button>
      <button class="btn block danger" data-del="${esc(q.id)}" style="margin-top:8px">删除这道题</button>
    `);
    loadQImage(q, '#detailImg');
  }

  /* ---------- 答题会话（粉笔式：选项作答 → 立刻判对错） ---------- */
  const REVIEW_TIME_TARGET = {
    '常识判断': 30,
    '政治理论': 35,
    '言语理解': 50,
    '判断推理': 55,
    '图推': 50,
    '资料分析': 75,
    '数量关系': 90
  };
  const DEFAULT_TIME_TARGET = 60;
  function reviewTimeTargetOf(q) {
    return REVIEW_TIME_TARGET[q && q.module] || DEFAULT_TIME_TARGET;
  }
  function reviewSetTargetOf(count) {
    return 30 + 70 * Math.max(1, Number(count) || 1);
  }
  function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const p = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
  }
  function fmtSec(sec) {
    const s = Math.max(1, Math.round(sec || 0));
    if (s < 60) return `${s} 秒`;
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r ? `${m} 分 ${r} 秒` : `${m} 分`;
  }

  const reviewTimer = {
    intervalId: null,
    elapsedMs: 0,
    startedAt: 0,
    running: false,
    paused: false,
    stopped: false,
    autoPaused: false,
    targetSec: DEFAULT_TIME_TARGET,
    overSec: Math.round(DEFAULT_TIME_TARGET * 1.5),
    prefix: '',
    label: ''
  };
  function reviewTimerGetMs() {
    return reviewTimer.elapsedMs + (reviewTimer.running ? Math.max(0, Date.now() - reviewTimer.startedAt) : 0);
  }
  function reviewTimerRender() {
    const el = $('#reviewTimer');
    if (!el) return;
    const sec = Math.floor(reviewTimerGetMs() / 1000);
    const target = reviewTimer.targetSec || DEFAULT_TIME_TARGET;
    const overThreshold = reviewTimer.overSec || Math.round(target * 1.5);
    const refLabel = reviewTimer.label || `参考 ${target >= 60 ? fmtSec(target) : target + ' 秒'}`;
    el.classList.toggle('warn', sec >= target && sec < overThreshold);
    el.classList.toggle('over', sec >= overThreshold);
    el.classList.toggle('paused', reviewTimer.paused && !reviewTimer.stopped);
    el.classList.toggle('done', reviewTimer.stopped);
    const ico = reviewTimer.paused && !reviewTimer.stopped ? '<span class="rt-ico" aria-hidden="true">⏸</span>' : '<span class="rt-ico" aria-hidden="true"></span>';
    el.innerHTML = `${ico}<span class="rt-txt">${reviewTimer.prefix}${fmtClock(sec)}</span>`;
    if (reviewTimer.stopped) {
      el.title = `用时 ${fmtClock(sec)}（${refLabel}）`;
      el.setAttribute('aria-label', `用时 ${fmtSec(sec)}`);
      el.disabled = true;
    } else if (reviewTimer.paused) {
      el.title = `已暂停 · ${refLabel} · 点击继续`;
      el.setAttribute('aria-label', `计时已暂停，${fmtClock(sec)}，点击继续`);
      el.disabled = false;
    } else {
      el.title = `${refLabel} · 点击暂停/继续`;
      el.setAttribute('aria-label', `计时 ${fmtClock(sec)}，${refLabel}，点击暂停`);
      el.disabled = false;
    }
  }
  function reviewTimerStart(targetSec, opts) {
    reviewTimerReset();
    opts = opts || {};
    const t = Number(targetSec) > 0 ? Number(targetSec) : DEFAULT_TIME_TARGET;
    reviewTimer.targetSec = t;
    reviewTimer.overSec = Number(opts.overSec) > t ? Number(opts.overSec) : Math.round(t * 1.5);
    reviewTimer.prefix = opts.prefix || '';
    reviewTimer.label = opts.label || '';
    reviewTimer.startedAt = Date.now();
    reviewTimer.running = true;
    reviewTimer.intervalId = setInterval(reviewTimerRender, 250);
    reviewTimerRender();
  }
  function flushActiveSetSubTime(restart) {
    const set = session.activeSet;
    if (!set || set.submitted) return;
    if (set.subStartedAt > 0) {
      const qid = set.ids[set.subPos];
      if (qid) {
        set.subTimesMs[qid] = (set.subTimesMs[qid] || 0) + Math.max(0, Date.now() - set.subStartedAt);
      }
      set.subStartedAt = 0;
    }
    if (restart && reviewTimer.running && !reviewTimer.stopped) {
      set.subStartedAt = Date.now();
    }
  }
  function resumeActiveSetSubTime() {
    const set = session.activeSet;
    if (!set || set.submitted) return;
    if (reviewTimer.running && !reviewTimer.stopped && !set.subStartedAt) {
      set.subStartedAt = Date.now();
    }
  }
  function reviewTimerPause(isAuto) {
    if (!reviewTimer.running || reviewTimer.stopped) return;
    flushActiveSetSubTime(false);
    reviewTimer.elapsedMs += Math.max(0, Date.now() - reviewTimer.startedAt);
    reviewTimer.running = false;
    reviewTimer.paused = true;
    reviewTimer.autoPaused = !!isAuto;
    if (reviewTimer.intervalId) { clearInterval(reviewTimer.intervalId); reviewTimer.intervalId = null; }
    reviewTimerRender();
  }
  function reviewTimerResume() {
    if (reviewTimer.stopped || reviewTimer.running) return;
    reviewTimer.startedAt = Date.now();
    reviewTimer.running = true;
    reviewTimer.paused = false;
    reviewTimer.autoPaused = false;
    resumeActiveSetSubTime();
    if (reviewTimer.intervalId) clearInterval(reviewTimer.intervalId);
    reviewTimer.intervalId = setInterval(reviewTimerRender, 250);
    reviewTimerRender();
  }
  function reviewTimerToggle() {
    if (reviewTimer.stopped) return;
    if (reviewTimer.running) reviewTimerPause(false);
    else reviewTimerResume();
  }
  function reviewTimerStop() {
    if (!reviewTimer.stopped) {
      flushActiveSetSubTime(false);
      if (reviewTimer.running) {
        reviewTimer.elapsedMs += Math.max(0, Date.now() - reviewTimer.startedAt);
      }
      if (reviewTimer.intervalId) { clearInterval(reviewTimer.intervalId); reviewTimer.intervalId = null; }
      reviewTimer.running = false;
      reviewTimer.paused = false;
      reviewTimer.stopped = true;
      reviewTimer.autoPaused = false;
      reviewTimerRender();
    }
    return Math.max(1, Math.round(reviewTimer.elapsedMs / 1000));
  }
  function reviewTimerReset() {
    if (reviewTimer.intervalId) { clearInterval(reviewTimer.intervalId); reviewTimer.intervalId = null; }
    reviewTimer.elapsedMs = 0;
    reviewTimer.startedAt = 0;
    reviewTimer.running = false;
    reviewTimer.paused = false;
    reviewTimer.stopped = false;
    reviewTimer.autoPaused = false;
    reviewTimer.targetSec = DEFAULT_TIME_TARGET;
    reviewTimer.overSec = Math.round(DEFAULT_TIME_TARGET * 1.5);
    reviewTimer.prefix = '';
    reviewTimer.label = '';
  }

  function groupReviewItems(questions) {
    const out = [];
    const seen = new Map();
    const rank = (x) => Number(x.set_index) || parseInt(x.question_no, 10) || 0;
    for (const q of (questions || [])) {
      if (!q || !q.id) continue;
      const key = groupKeyOf(q);
      if (!key) {
        out.push({ type: 'single', id: q.id });
        continue;
      }
      if (!seen.has(key)) {
        const entry = { type: 'set', key, members: [] };
        seen.set(key, entry);
        out.push(entry);
      }
      seen.get(key).members.push(q);
    }
    return out.map((b) => {
      if (b.type === 'single') return b;
      const members = b.members.slice().sort((a, c) => rank(a) - rank(c) || String(a.id).localeCompare(String(c.id)));
      if (members.length < 2) return { type: 'single', id: members[0].id };
      const first = members[0];
      return {
        type: 'set',
        key: b.key,
        title: first.set_title || '材料题组',
        module: first.module || '资料分析',
        ids: members.map((m) => m.id)
      };
    });
  }

  const session = {
    items: [],
    queue: [],
    pos: 0,
    ok: 0,
    bad: 0,
    wrongIds: [],
    timings: [],
    setSummaries: [],
    activeSet: null,
    startAt: 0,
    answered: false,
    _finished: false,
    _lastFsrsSnap: null,
    _initialSubId: null
  };

  function sessionTotalQuestions() {
    return (session.items || []).reduce((sum, it) => sum + (it.type === 'set' ? it.ids.length : 1), 0);
  }
  function sessionDoneQuestionsBefore(pos) {
    let n = 0;
    for (let i = 0; i < pos && i < session.items.length; i++) {
      n += session.items[i].type === 'set' ? session.items[i].ids.length : 1;
    }
    return n;
  }
  function sessionRemainingQuestions() {
    if (!inReviewSession || session._finished) return 0;
    let rem = 0;
    for (let i = session.pos; i < session.items.length; i++) {
      const it = session.items[i];
      if (i === session.pos && it.type === 'set' && session.activeSet && session.activeSet.submitted) {
        rem += session.activeSet.ids.filter((id) => session.activeSet.results[id] && session.activeSet.results[id].pendingSelf).length;
        continue;
      }
      if (i === session.pos && it.type === 'single' && session.answered) continue;
      rem += it.type === 'set' ? it.ids.length : 1;
    }
    return rem;
  }

  function startReviewWithItems(items, initialSubId) {
    if (!items || !items.length) { toast('今天没有到期错题'); return; }
    session.items = items;
    session.queue = items.flatMap((it) => (it.type === 'set' ? it.ids : [it.id]));
    session.pos = 0;
    session.ok = 0;
    session.bad = 0;
    session.wrongIds = [];
    session.timings = [];
    session.setSummaries = [];
    session.activeSet = null;
    session._finished = false;
    session._lastFsrsSnap = null;
    session._initialSubId = initialSubId || null;
    session.startAt = Date.now();
    session.answered = false;
    renderReview();
  }

  function startReview(fromId) {
    const items = groupReviewItems(L.dueList(state.idx.questions, state.today));
    if (fromId) {
      const idx = items.findIndex((it) => (it.type === 'set' ? it.ids.includes(fromId) : it.id === fromId));
      if (idx >= 0) {
        startReviewWithItems(items.slice(idx), fromId);
      } else {
        startReviewWithItems([{ type: 'single', id: fromId }], null);
      }
      return;
    }
    startReviewWithItems(items, null);
  }

  function startReviewSet(anyId) {
    const q = findQ(anyId);
    if (!q) return;
    const mates = setMembersOf(q);
    if (mates.length >= 2) {
      startReviewWithItems([{
        type: 'set',
        key: groupKeyOf(q),
        title: mates[0].set_title || '材料题组',
        module: mates[0].module || '资料分析',
        ids: mates.map((m) => m.id)
      }], null);
    } else {
      startReviewSingle(anyId);
    }
  }

  function startReviewSingle(id) {
    if (!findQ(id)) return;
    startReviewWithItems([{ type: 'single', id }], null);
  }

  function explainBlock(q) {
    return `<div class="kv">
        <div class="k">错因</div><div>${esc(q.error_reason || '未说明')}${q.error_chain ? '（' + esc(q.error_chain) + '）' : ''}</div>
        <div class="k">方法</div><div>${esc(q.method || '—')}${q.speed_note ? '｜' + esc(q.speed_note) : ''}</div>
      </div>
      <div style="margin-top:10px">${formatExplanationHTML(q.explanation, q)}</div>
      ${q.fix ? `<div class="hint"><b>下次固定动作：</b>${esc(q.fix)}</div>` : ''}`;
  }

  function optionKeysOf(q) {
    return q && q.options ? Object.keys(q.options).filter((k) => q.options[k] != null && String(q.options[k]).trim()) : [];
  }

  function renderReview(opts) {
    resetViewportZoom(false);
    const autoPen = !!(opts && opts.autoPen);
    const item = session.items[session.pos];
    if (!item) return finishSession();
    if (item.type === 'set') {
      renderSetReview(item, { autoPen });
      return;
    }
    session.activeSet = null;
    const q = findQ(item.id);
    if (!q) { session.pos += 1; return renderReview({ autoPen }); }
    inReviewSession = true;
    state.currentId = q.id;
    session.answered = false;
    const keys = optionKeysOf(q);
    const canPick = keys.length >= 2;
    const mates = setMembersOf(q);
    const pos = mates.findIndex((x) => x.id === q.id);
    const setLabel = mates.length > 1 ? ` · 题组 ${pos + 1}/${mates.length}` : '';
    const material = setMaterialOf(q);
    const hideMatWithImg = groupHasImage(q);
    const target = reviewTimeTargetOf(q);
    const totalQs = sessionTotalQuestions();
    const curQNum = sessionDoneQuestionsBefore(session.pos) + 1;
    openSheet(`
      <div class="sheet-head">
        <div class="t">${esc(q.module)} · ${esc(q.question_type)}${setLabel}</div>
        <div class="head-right">${IS_IOS ? '<button class="ink-exit" id="btnInkExit" type="button" aria-label="退出手写">✕</button>' : ''}<button class="review-timer" id="reviewTimer" type="button" title="参考用时 ${target} 秒 · 点击暂停/继续" aria-label="本题计时"></button><span class="progress">${curQNum}/${totalQs}</span>${IS_IOS ? '<button class="ink-toggle" id="btnInk" type="button"></button>' : ''}<button class="x" data-close>✕</button></div>
      </div>
      <div class="card">
        <div class="qimg" id="reviewImg"></div>
        ${material ? `<div class="qtext material-text"${hideMatWithImg ? ' data-hide-with-image="1" hidden' : ''}>${esc(material)}</div>` : ''}
        <div class="qtext">${esc(q.question_text)}</div>
        ${canPick ? `<div class="exam-opts">${keys.map((k) => `<button class="exam-opt" data-pick="${esc(k)}"><span class="letter">${esc(k)}</span><span class="txt">${esc(q.options[k])}</span></button>`).join('')}</div>` : ''}
      </div>
      <div id="fb">${canPick ? '' : '<button class="btn block ghost" id="btnShowAns">看答案</button>'}</div>
      ${IS_IOS ? '' : `<div class="hint" id="reviewTip" style="text-align:center">${canPick ? '选一个答案，立刻判对错' : '本题没有录选项，看答案后自评'}</div>`}
      ${IS_IOS ? '<canvas id="inkCanvas" class="ink-canvas" aria-hidden="true"></canvas>' : ''}
    `);
    reviewTimerStart(target);
    loadQImage(q, '#reviewImg', IS_IOS);
    if (IS_IOS) setupInk();
    if (IS_IOS) setInkActive(true, autoPen ? 'pen' : 'hand');
  }

  function renderSetReview(item, opts) {
    const autoPen = !!(opts && opts.autoPen);
    const qs = (item.ids || []).map(findQ).filter(Boolean);
    if (qs.length < 2) {
      if (qs.length === 1) {
        session.items[session.pos] = { type: 'single', id: qs[0].id };
        renderReview({ autoPen });
      } else {
        session.pos += 1;
        renderReview({ autoPen });
      }
      return;
    }
    inReviewSession = true;
    let subPos = 0;
    if (session._initialSubId) {
      const hit = qs.findIndex((x) => x.id === session._initialSubId);
      if (hit >= 0) subPos = hit;
      session._initialSubId = null;
    }
    const targetSec = reviewSetTargetOf(qs.length);
    const set = {
      key: item.key,
      title: item.title || qs[0].set_title || '材料题组',
      module: item.module || qs[0].module || '资料分析',
      ids: qs.map((x) => x.id),
      subPos,
      picks: {},
      subTimesMs: {},
      subStartedAt: 0,
      inkDrafts: {},
      submitted: false,
      results: {},
      fsrsSnaps: {},
      totalSec: 0,
      targetSec
    };
    session.activeSet = set;
    session.answered = false;
    state.currentId = set.ids[subPos];
    const material = setMaterialOf(qs[0]);
    const hideMatWithImg = groupHasImage(qs[0]);
    openSheet(`
      <div class="sheet-head">
        <div class="t">${esc(set.module)} · 套题（${qs.length} 题）</div>
        <div class="head-right">${IS_IOS ? '<button class="ink-exit" id="btnInkExit" type="button" aria-label="退出手写">✕</button>' : ''}<button class="review-timer" id="reviewTimer" type="button"></button><span class="progress" id="setProgress"></span>${IS_IOS ? '<button class="ink-toggle" id="btnInk" type="button"></button>' : ''}<button class="x" data-close>✕</button></div>
      </div>
      ${(material || hideMatWithImg) ? `<div class="card tight" id="setPassageCard"><div class="qimg" id="reviewImg"></div>${material ? `<div class="qtext material-text"${hideMatWithImg ? ' data-hide-with-image="1" hidden' : ''}>${esc(material)}</div>` : ''}</div>` : ''}
      <div class="set-nav-bar" id="setNavBar"></div>
      <div id="setSummarySlot"></div>
      <div id="setQSlot"></div>
      <div id="fb"></div>
      ${IS_IOS ? '<canvas id="inkCanvas" class="ink-canvas" aria-hidden="true"></canvas>' : ''}
    `);
    reviewTimerStart(targetSec, {
      overSec: Math.round(targetSec * 1.25),
      prefix: '套 ',
      label: `整篇 ${qs.length} 题参考 ${fmtSec(targetSec)}`
    });
    set.subStartedAt = Date.now();
    if (material || hideMatWithImg) loadQImage(qs[0], '#reviewImg', IS_IOS);
    renderSetSub();
    if (IS_IOS) setupInk();
    if (IS_IOS) setInkActive(true, autoPen ? 'pen' : 'hand');
  }

  function renderSetSub() {
    const set = session.activeSet;
    if (!set) return;
    const q = findQ(set.ids[set.subPos]);
    if (!q) return;
    state.currentId = q.id;
    const progEl = $('#setProgress');
    if (progEl) {
      progEl.textContent = session.items.length > 1
        ? `套 ${set.subPos + 1}/${set.ids.length}`
        : `第 ${set.subPos + 1}/${set.ids.length}`;
    }

    const navEl = $('#setNavBar');
    if (navEl) {
      navEl.innerHTML = set.ids.map((id, i) => {
        const cls = ['set-nav-btn'];
        let txt = String(i + 1);
        if (!set.submitted) {
          const p = set.picks[id];
          if (p) { cls.push('picked'); txt = `${i + 1}·${p}`; }
        } else {
          const r = set.results[id] || {};
          if (r.pendingSelf) txt = `${i + 1} ?`;
          else {
            cls.push(r.right ? 'ok' : 'bad');
            txt = `${i + 1} ${r.right ? '✓' : '✕'}${r.sec ? ' ' + fmtClock(r.sec) : ''}`;
          }
        }
        if (i === set.subPos) cls.push('on');
        return `<button type="button" class="${cls.join(' ')}" data-set-sub="${i}">${esc(txt)}</button>`;
      }).join('');
    }

    const keys = optionKeysOf(q);
    const canPick = keys.length >= 2;
    const picked = set.picks[q.id] || '';
    const ca = answerKey(q.correct_answer);
    const qSlot = $('#setQSlot');
    if (qSlot) {
      let optsHtml = '';
      if (canPick) {
        if (!set.submitted) {
          optsHtml = `<div class="exam-opts">${keys.map((k) => `<button class="exam-opt${picked === k ? ' picked' : ''}" data-pick="${esc(k)}"><span class="letter">${esc(k)}</span><span class="txt">${esc(q.options[k])}</span></button>`).join('')}</div>`;
        } else {
          optsHtml = `<div class="exam-opts">${keys.map((k) => {
            const isRight = ca === answerKey(k);
            const c = isRight ? ' ok' : (picked === k ? ' bad' : ' dim');
            return `<button class="exam-opt${c}" data-pick="${esc(k)}" disabled><span class="letter">${esc(k)}</span><span class="txt">${esc(q.options[k])}</span></button>`;
          }).join('')}</div>`;
        }
      } else if (!set.submitted) {
        optsHtml = `<div class="hint" style="margin-top:10px">本题未录选项，整篇交卷后对照解析自评。</div>`;
      }
      qSlot.innerHTML = `<div class="card">
        <div class="tiny muted" style="margin-bottom:6px">第 ${set.subPos + 1} 题 · ${esc(q.question_type || '未分类')}</div>
        <div class="qimg" id="setSubImg"></div>
        <div class="qtext">${esc(q.question_text)}</div>
        ${optsHtml}
      </div>`;
      const passageQ = findQ(set.ids[0]);
      const passageKeys = new Set(passageQ ? imgKeysOfQ(passageQ) : []);
      const subOwnKeys = imgKeysOfQ(q).filter((k) => k && !passageKeys.has(k));
      if (subOwnKeys.length) {
        loadQImage(Object.assign({}, q, { page_key: subOwnKeys[0], page_keys: subOwnKeys }), '#setSubImg', IS_IOS, true);
      }
    }

    const sumSlot = $('#setSummarySlot');
    const fbSlot = $('#fb');
    if (!set.submitted) {
      if (sumSlot) sumSlot.innerHTML = '';
      const pickableIds = set.ids.filter((id) => optionKeysOf(findQ(id)).length >= 2);
      const pickedCount = pickableIds.filter((id) => !!set.picks[id]).length;
      if (fbSlot) {
        fbSlot.innerHTML = `<div class="set-actions">
          <button class="btn ghost sm" id="btnSetPrev" type="button"${set.subPos === 0 ? ' disabled' : ''}>上一题</button>
          <button class="btn primary" id="btnSubmitSet" type="button">整篇交卷（已选 ${pickedCount}/${pickableIds.length}）</button>
          <button class="btn ghost sm" id="btnSetNext" type="button"${set.subPos >= set.ids.length - 1 ? ' disabled' : ''}>下一题</button>
        </div>`;
      }
    } else {
      const graded = set.ids.map((id) => set.results[id]).filter((r) => r && !r.pendingSelf);
      const pendingCount = set.ids.map((id) => set.results[id]).filter((r) => r && r.pendingSelf).length;
      const setOk = graded.filter((r) => r.right).length;
      const cls = !graded.length ? 'mixed' : (setOk === graded.length ? 'ok' : (setOk === 0 ? 'bad' : 'mixed'));
      const overStr = set.totalSec > set.targetSec
        ? `超参考 ${set.totalSec - set.targetSec} 秒`
        : `参考 ${fmtSec(set.targetSec)} 内`;
      const sumTitle = !graded.length
        ? `整篇交卷 · 待自评 ${pendingCount} 题`
        : `整篇交卷 · 答对 ${setOk}/${graded.length} 题${pendingCount ? `（待自评 ${pendingCount} 题）` : ''}`;
      if (sumSlot) {
        sumSlot.innerHTML = `<div class="fb ${cls}">
          <div class="fb-t">${esc(sumTitle)}</div>
          <div class="fb-s">整篇用时 ${fmtSec(set.totalSec)}（${overStr}）</div>
          <div class="fb-n">平均每题 ${fmtSec(Math.round(set.totalSec / set.ids.length))} · 点击上方题号切换各题解析</div>
        </div>`;
      }
      const r = set.results[q.id] || {};
      const lastItem = session.pos + 1 >= session.items.length;
      if (fbSlot) {
        if (r.pendingSelf) {
          fbSlot.innerHTML = `<div class="card tight">
            <div class="ans-line"><span class="chip">正确答案 ${esc(q.correct_answer)}</span><span class="chip gray">我原先 ${esc(q.user_answer || '未作答')}</span></div>
            <div class="tiny muted" style="margin-top:6px">本题用时 ${r.sec ? fmtSec(r.sec) : '未单独停留'}</div>
          </div>
          <div class="btn-row" style="margin-bottom:10px">
            <button class="btn green" data-set-self="correct" data-qid="${esc(q.id)}">答对了</button>
            <button class="btn danger" data-set-self="incorrect" data-qid="${esc(q.id)}">答错了</button>
          </div>
          <div class="card ink-fb-exp">${explainBlock(q)}</div>
          <button class="btn block primary" id="btnNext">${lastItem ? '完成本轮' : '下一题'}</button>`;
        } else {
          let fsrsBar = '';
          const snap = set.fsrsSnaps[q.id];
          if (r.useFsrs && r.right && snap && window.CuotiFSRS) {
            const baseQ = Object.assign({}, q, { fsrs: snap.fsrs });
            const prevs = window.CuotiFSRS.previewAll(baseQ, state.today);
            const labels = { 1: '又错', 2: '蒙对', 3: '想起', 4: '秒杀' };
            fsrsBar = `<div class="tiny muted" style="text-align:center;margin-top:8px">FSRS 自适应：按实际把握度微调下次间隔</div>
              <div class="fsrs-row">${prevs.map((p) => `<button type="button" class="fsrs-btn r${p.rating}" data-fsrs-rate="${p.rating}" data-fsrs-qid="${esc(q.id)}">${labels[p.rating]}<span>${p.days}天后</span></button>`).join('')}</div>`;
          }
          fbSlot.innerHTML = `<div class="fb ${r.right ? 'ok' : 'bad'}">
            <div class="fb-t">${r.right ? '回答正确' : '回答错误'}</div>
            <div class="fb-s">${r.right ? `正确答案 ${esc(q.correct_answer)}` : `${r.picked ? `你选了 ${esc(r.picked)}，` : '未作答，'}正确答案是 ${esc(q.correct_answer)}`}</div>
            <div class="fb-n">本题停留 ${r.sec ? fmtSec(r.sec) : '未单独停留'}</div>
            <div class="fb-n" id="fbNextLine">下次复盘 ${esc(r.nextReview || '')}（${r.intervalDays || 1} 天后）${q.status === '已掌握' ? ' · 已掌握，退出队列' : ''}${r.useFsrs ? ' · FSRS' : ''}</div>
          </div>
          ${fsrsBar}
          <div class="card ink-fb-exp">${explainBlock(q)}</div>
          <button class="btn block primary" id="btnNext">${lastItem ? '完成本轮' : '下一题'}</button>`;
        }
      }
    }
    if (IS_IOS) inkSyncUI();
  }

  function switchSetSub(nextPos, opts) {
    resetViewportZoom(false);
    const autoPen = !!(opts && opts.autoPen);
    const set = session.activeSet;
    if (!set || nextPos < 0 || nextPos >= set.ids.length || nextPos === set.subPos) return;
    if (IS_IOS && ink.canvas) {
      set.inkDrafts[set.ids[set.subPos]] = inkCloneStrokes(ink.strokes);
    }
    if (!set.submitted && reviewTimer.running) {
      flushActiveSetSubTime(false);
    }
    set.subPos = nextPos;
    state.currentId = set.ids[nextPos];
    if (!set.submitted && reviewTimer.running) {
      set.subStartedAt = Date.now();
    }
    if (IS_IOS && ink.canvas) {
      ink.strokes = inkCloneStrokes(set.inkDrafts[set.ids[nextPos]] || []);
      ink.undoStack = [];
      ink.redoStack = [];
      ink.sel = null;
      ink.lasso = null;
      ink.drag = null;
      if (ink.active && autoPen && !set.submitted) {
        inkSetTool('pen');
      }
    }
    renderSetSub();
    if (IS_IOS && ink.active) requestAnimationFrame(() => { inkResize(); inkRedraw(); inkSyncUI(); });
  }

  function pickSetAnswer(k) {
    const set = session.activeSet;
    if (!set || set.submitted) return;
    const qid = set.ids[set.subPos];
    set.picks[qid] = k;
    $$('#setQSlot .exam-opt').forEach((b) => {
      b.classList.toggle('picked', b.dataset.pick === k);
    });
    const navBtn = $(`#setNavBar [data-set-sub="${set.subPos}"]`);
    if (navBtn) {
      navBtn.classList.add('picked');
      navBtn.textContent = `${set.subPos + 1}·${k}`;
    }
    const pickableIds = set.ids.filter((id) => optionKeysOf(findQ(id)).length >= 2);
    const pickedCount = pickableIds.filter((id) => !!set.picks[id]).length;
    const subBtn = $('#btnSubmitSet');
    if (subBtn) subBtn.textContent = `整篇交卷（已选 ${pickedCount}/${pickableIds.length}）`;
  }

  async function submitSetReview() {
    const set = session.activeSet;
    if (!set || set.submitted) return;
    const pickableIds = set.ids.filter((id) => optionKeysOf(findQ(id)).length >= 2);
    const unanswered = pickableIds.filter((id) => !set.picks[id]).length;
    if (unanswered > 0 && !window.confirm(`还有 ${unanswered} 题未作答，确定现在整篇交卷？`)) return;

    const totalSec = reviewTimerStop();
    set.submitted = true;
    set.totalSec = totalSec;
    set.inkDrafts = {};
    session.answered = true;

    const useFsrs = getScheduler() === 'fsrs' && window.CuotiFSRS;
    let firstWrongPos = -1;
    let setOk = 0;
    let gradedCount = 0;

    set.ids.forEach((id, i) => {
      const q = findQ(id);
      if (!q) return;
      const rawMs = set.subTimesMs[id] || 0;
      const qSec = rawMs > 0 ? Math.max(1, Math.round(rawMs / 1000)) : 0;
      const keys = optionKeysOf(q);
      if (keys.length < 2) {
        set.results[id] = { pendingSelf: true, sec: qSec };
        return;
      }
      const picked = set.picks[id] || '';
      const right = !!picked && answerKey(q.correct_answer) === answerKey(picked);
      let timingIdx = null;
      if (qSec > 0) {
        timingIdx = session.timings.length;
        session.timings.push({
          id: q.id,
          module: q.module,
          question_type: q.question_type,
          question_text: q.question_text,
          sec: qSec,
          target: reviewTimeTargetOf(q),
          right,
          setKey: set.key
        });
      }
      const snap = useFsrs ? {
        fsrs: q.fsrs ? Object.assign({}, q.fsrs) : null,
        consecutive_correct: q.consecutive_correct,
        interval_index: q.interval_index,
        status: q.status,
        next_review: q.next_review,
        review_count: q.review_count,
        histLen: (q.review_history || []).length,
        elapsed_sec: qSec || undefined,
        timingIdx,
        rating: right ? 3 : 1
      } : null;
      const r = useFsrs
        ? window.CuotiFSRS.apply(q, right ? 3 : 1, state.today, qSec || undefined)
        : L.applyReview(q, right ? 'correct' : 'incorrect', state.today, qSec || undefined);
      set.fsrsSnaps[id] = snap;
      set.results[id] = {
        right,
        picked,
        sec: qSec,
        nextReview: r.next_review,
        intervalDays: r.interval_days,
        status: q.status,
        useFsrs,
        pendingSelf: false
      };
      gradedCount += 1;
      if (right) {
        setOk += 1;
        session.ok += 1;
      } else {
        session.bad += 1;
        session.wrongIds.push(q.id);
        if (firstWrongPos < 0) firstWrongPos = i;
      }
    });

    const summary = {
      key: set.key,
      title: set.title,
      module: set.module,
      count: set.ids.length,
      graded: gradedCount,
      ok: setOk,
      totalSec,
      targetSec: set.targetSec,
      firstId: set.ids[0]
    };
    set._summaryRef = summary;
    session.setSummaries.push(summary);

    await persist();
    renderNav();
    if (state.tab === 'today') renderToday();
    if (IS_IOS && ink.active) inkDiscardDraft();
    set.subPos = firstWrongPos >= 0 ? firstWrongPos : 0;
    renderSetSub();
    const sh = $('#sheet');
    if (sh) sh.scrollTop = 0;
    if (IS_IOS && ink.active) requestAnimationFrame(() => { inkResize(); inkRedraw(); });
  }

  async function settleSetSelf(qid, result) {
    const set = session.activeSet;
    if (!set || !set.submitted) return;
    const q = findQ(qid);
    const cur = set.results[qid];
    if (!q || !cur || !cur.pendingSelf) return;
    const useFsrs = getScheduler() === 'fsrs' && window.CuotiFSRS;
    const right = result === 'correct';
    const qSec = cur.sec || 0;
    let timingIdx = null;
    if (qSec > 0) {
      timingIdx = session.timings.length;
      session.timings.push({
        id: q.id,
        module: q.module,
        question_type: q.question_type,
        question_text: q.question_text,
        sec: qSec,
        target: reviewTimeTargetOf(q),
        right,
        setKey: set.key
      });
    }
    const snap = useFsrs ? {
      fsrs: q.fsrs ? Object.assign({}, q.fsrs) : null,
      consecutive_correct: q.consecutive_correct,
      interval_index: q.interval_index,
      status: q.status,
      next_review: q.next_review,
      review_count: q.review_count,
      histLen: (q.review_history || []).length,
      elapsed_sec: qSec || undefined,
      timingIdx,
      rating: right ? 3 : 1
    } : null;
    const r = useFsrs
      ? window.CuotiFSRS.apply(q, right ? 3 : 1, state.today, qSec || undefined)
      : L.applyReview(q, result, state.today, qSec || undefined);
    set.fsrsSnaps[qid] = snap;
    set.results[qid] = {
      right,
      picked: '',
      sec: qSec,
      nextReview: r.next_review,
      intervalDays: r.interval_days,
      status: q.status,
      useFsrs,
      pendingSelf: false
    };
    if (right) session.ok += 1;
    else { session.bad += 1; session.wrongIds.push(q.id); }
    if (set._summaryRef) {
      set._summaryRef.graded += 1;
      if (right) set._summaryRef.ok += 1;
    }
    await persist();
    renderNav();
    if (state.tab === 'today') renderToday();
    renderSetSub();
    if (IS_IOS && ink.active) requestAnimationFrame(() => { inkResize(); inkRedraw(); });
  }

  /* ---------- iOS 二刷手写层：全屏纸面演算（仅 iOS/iPadOS） ---------- */
  const IS_IOS = (/iPad|iPhone|iPod/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))
    && !/Windows/i.test(navigator.userAgent);
  const VIEWPORT_LOCK_CONTENT = 'width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover';
  const zoomGuard = { lastResetAt: 0, autoAttempts: 0, showTimer: null, resetTimer: null, resetArmedAt: 0, bound: false };
  function isViewportZoomed() {
    const vv = window.visualViewport;
    return !!(vv && vv.scale > 1.02);
  }
  function countDirectTouches(touchList) {
    if (!touchList) return 0;
    let n = 0;
    for (let i = 0; i < touchList.length; i++) {
      if (touchList[i] && touchList[i].touchType !== 'stylus') n += 1;
    }
    return n;
  }
  function touchListHasStylus(touchList) {
    if (!touchList) return false;
    for (let i = 0; i < touchList.length; i++) {
      if (touchList[i] && touchList[i].touchType === 'stylus') return true;
    }
    return false;
  }
  function syncZoomResetBtn() {
    const btn = $('#zoomResetBtn');
    if (!btn) return;
    if (!isViewportZoomed()) {
      if (zoomGuard.showTimer) { clearTimeout(zoomGuard.showTimer); zoomGuard.showTimer = null; }
      btn.hidden = true;
      zoomGuard.autoAttempts = 0;
      zoomGuard.resetArmedAt = 0;
      return;
    }
    const vv = window.visualViewport;
    const inv = 1 / vv.scale;
    const cx = vv.offsetLeft + vv.width / 2;
    const cy = vv.offsetTop + vv.height - 20 * inv;
    btn.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) scale(${inv.toFixed(4)}) translate(-50%, -100%)`;
    if (btn.hidden && !zoomGuard.showTimer) {
      zoomGuard.showTimer = setTimeout(() => {
        zoomGuard.showTimer = null;
        if (isViewportZoomed()) syncZoomResetBtnShow();
      }, 350);
    }
  }
  function syncZoomResetBtnShow() {
    const btn = $('#zoomResetBtn');
    const vv = window.visualViewport;
    if (!btn || !vv || !isViewportZoomed()) return;
    const inv = 1 / vv.scale;
    const cx = vv.offsetLeft + vv.width / 2;
    const cy = vv.offsetTop + vv.height - 20 * inv;
    btn.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) scale(${inv.toFixed(4)}) translate(-50%, -100%)`;
    btn.hidden = false;
  }
  function resetViewportZoom(force) {
    if (!IS_IOS) return;
    if (!force && !isViewportZoomed()) return;
    const now = Date.now();
    if (!force) {
      if (zoomGuard.autoAttempts >= 2 || now - zoomGuard.lastResetAt < 500) return;
      zoomGuard.autoAttempts += 1;
    }
    zoomGuard.lastResetAt = now;
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta) {
      meta.setAttribute('content', 'width=device-width, initial-scale=1.0001, maximum-scale=1.0001, minimum-scale=1, user-scalable=no, viewport-fit=cover');
      requestAnimationFrame(() => {
        meta.setAttribute('content', VIEWPORT_LOCK_CONTENT);
        if (ink.active) {
          try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
          inkResize();
          inkRedraw();
        }
        syncZoomResetBtn();
      });
    } else if (ink.active) {
      try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
      requestAnimationFrame(() => { inkResize(); inkRedraw(); syncZoomResetBtn(); });
    }
  }
  function wireIosZoomGuard() {
    if (!IS_IOS || zoomGuard.bound) return;
    zoomGuard.bound = true;
    const onGesture = (e) => {
      if (isViewportZoomed() && typeof e.scale === 'number' && e.scale < 1) return;
      e.preventDefault();
      ink.touch = null;
      ink.touchIds.clear();
      inkStopMomentum();
    };
    document.addEventListener('gesturestart', onGesture, { passive: false });
    document.addEventListener('gesturechange', onGesture, { passive: false });
    document.addEventListener('gestureend', onGesture, { passive: false });
    document.addEventListener('touchstart', (e) => {
      if (!isViewportZoomed() && countDirectTouches(e.touches) >= 2 && !touchListHasStylus(e.changedTouches)) {
        e.preventDefault();
      }
    }, { passive: false });
    document.addEventListener('touchmove', (e) => {
      const multi = countDirectTouches(e.touches) >= 2;
      const pinch = typeof e.scale === 'number' && Math.abs(e.scale - 1) > 0.001;
      if (!multi && !pinch) return;
      if (isViewportZoomed() && typeof e.scale === 'number' && e.scale < 1) return;
      e.preventDefault();
    }, { passive: false });
    if (window.visualViewport) {
      const onVv = () => {
        syncZoomResetBtn();
        if (!isViewportZoomed()) return;
        if (zoomGuard.resetTimer) clearTimeout(zoomGuard.resetTimer);
        zoomGuard.resetTimer = setTimeout(() => {
          zoomGuard.resetTimer = null;
          if (isViewportZoomed()) resetViewportZoom(false);
        }, 120);
      };
      window.visualViewport.addEventListener('resize', onVv);
      window.visualViewport.addEventListener('scroll', onVv);
    }
    document.addEventListener('focusout', () => {
      if (isViewportZoomed()) setTimeout(() => resetViewportZoom(false), 80);
    });
    const resetBtn = $('#zoomResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        const now = Date.now();
        if (zoomGuard.resetArmedAt && (now - zoomGuard.resetArmedAt) < 5000 && isViewportZoomed()) {
          location.reload();
          return;
        }
        zoomGuard.resetArmedAt = now;
        inkResetInputState();
        if (ink.active && ink.tool !== 'hand') inkSetTool('hand');
        resetViewportZoom(true);
        toast('已尝试还原；如仍放大可双指缩小或再点一次刷新');
      });
    }
  }
  const INK_COLORS = ['#17253E', '#215CE8', '#DC3C4A'];
  const INK_SIZES = [2.2, 3.4, 5.0];
  const INK_ERASERS = [14, 26, 42];
  const INK_TIPS = { hand: '手指浏览作答，落笔自动写字', pen: '', eraser: '在笔迹上滑动擦除', lasso: '圈出要删除的笔迹' };
  const INK_SVG = {
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21l4.2-1.1L20 7.1a2.1 2.1 0 0 0-3-3L4.1 16.8 3 21Z"/><path d="M14.5 5.5l4 4"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13"/><path d="m13 6 6 6-6 6"/></svg>'
  };
  const inkPrefs = { color: '#17253E', slot: 1, eraserSlot: 1, eraserMode: 'normal', paper: 'white', ver: 2 };
  let inkPrefsOld = false;
  try {
    const saved = JSON.parse(localStorage.getItem('cuoti.ink.prefs') || 'null');
    if (saved) {
      const v = saved.ver || 1;
      if (v >= 2 && INK_COLORS.includes(saved.color)) inkPrefs.color = saved.color;
      if ([0, 1, 2].includes(saved.slot)) inkPrefs.slot = saved.slot;
      if ([0, 1, 2].includes(saved.eraserSlot)) inkPrefs.eraserSlot = saved.eraserSlot;
      if (saved.eraserMode === 'normal' || saved.eraserMode === 'stroke') inkPrefs.eraserMode = saved.eraserMode;
      if (saved.paper === 'beige') inkPrefs.paper = 'beige';
      if (v < 2) inkPrefsOld = true;
    }
  } catch (e) { /* ignore */ }
  function saveInkPrefs() { try { localStorage.setItem('cuoti.ink.prefs', JSON.stringify(inkPrefs)); } catch (e) { /* ignore */ } }
  if (inkPrefsOld) saveInkPrefs();
  function inkApplyPaper() {
    const wrap = $('#sheetWrap');
    if (!wrap) return;
    const beige = inkPrefs.paper === 'beige';
    wrap.classList.toggle('ink-paper-beige', beige);
    wrap.classList.toggle('ink-paper-white', !beige);
  }
  function inkSyncPaperSetting() {
    $$('#inkPaperSeg [data-ink-paper]').forEach((b) => {
      const on = b.dataset.inkPaper === inkPrefs.paper;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function inkSetPaper(paper) {
    if (paper !== 'white' && paper !== 'beige') return;
    inkPrefs.paper = paper;
    saveInkPrefs();
    inkApplyPaper();
    inkSyncPaperSetting();
    toast(paper === 'beige' ? '白板已切换为米色' : '白板已切换为白色');
  }

  const ink = {
    canvas: null, ctx: null, active: false, tool: 'hand', pid: null, sawPen: false, penDown: false, lastPenAt: 0,
    strokes: [], cur: null, lasso: null, sel: null, drag: null,
    undoStack: [], redoStack: [], gestureBefore: null, gestureChanged: false, lastErase: null,
    touch: null, touchIds: new Set(), momentumRaf: 0, hintText: '', hintTimer: null,
    w: 0, h: 0, dpr: 1, ox: 0, oy: 0, ro: null, bound: false, onResize: null, onBlur: null, onVis: null,
    onSheetTouchStart: null, onSheetPointerDown: null, onWinMove: null, onWinUp: null, onWinCancel: null,
    onSheetSelectStart: null, onSheetContextMenu: null, onSelChange: null
  };
  function inkResetInputState() {
    inkStopMomentum();
    ink.touch = null;
    ink.touchIds.clear();
    ink.pid = null;
    ink.cur = null;
    ink.penDown = false;
  }
  function inkIsUiControl(target) {
    return !!(target && target.closest && target.closest('.sheet-head, #inkDock, #inkEraserMenu, #inkSelBar, #zoomResetBtn'));
  }
  function inkIsEditable(target) {
    return !!(target && target.closest && target.closest('input, textarea, [contenteditable="true"]'));
  }
  function inkClearSelection() {
    try {
      const ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
      const sel = window.getSelection && window.getSelection();
      if (sel && sel.rangeCount) sel.removeAllRanges();
    } catch (err) { /* ignore */ }
  }
  function inkTapPassThrough(clientX, clientY) {
    const cv = ink.canvas;
    if (cv) cv.classList.add('pass');
    const el = document.elementFromPoint(clientX, clientY);
    if (!el || inkIsUiControl(el)) return;
    const hit = el.closest('button, a, summary, input, select, textarea, label, [data-pick], [data-set-sub], [data-self], [data-set-self], [data-fsrs-rate], .qimg-toggle');
    if (!hit || hit.disabled) return;
    if (hit.matches('input, select, textarea')) {
      try { hit.focus(); } catch (err) { /* ignore */ }
    }
    try { hit.click(); } catch (err) { /* ignore */ }
  }

  function inkCloseEraserMenu() {
    const m = $('#inkEraserMenu');
    if (m) m.hidden = true;
  }
  function inkHideHint() {
    if (ink.hintTimer) { clearTimeout(ink.hintTimer); ink.hintTimer = null; }
    ink.hintText = '';
    const hint = $('#inkHint');
    if (hint) { hint.classList.remove('show'); hint.hidden = true; }
  }
  function inkMountDock(inHead) {
    const dock = $('#inkDock');
    if (!dock) return;
    const head = inHead ? $('#sheetBody .sheet-head') : null;
    const host = head || $('#sheetWrap');
    if (!host) return;
    if (dock.parentElement !== host) host.appendChild(dock);
    dock.classList.toggle('in-head', !!head);
  }

  function inkCleanup() {
    inkStopMomentum();
    if (ink.ro) { try { ink.ro.disconnect(); } catch (e) { /* ignore */ } ink.ro = null; }
    if (ink.onResize) { window.removeEventListener('resize', ink.onResize); ink.onResize = null; }
    if (ink.onBlur) { window.removeEventListener('blur', ink.onBlur); ink.onBlur = null; }
    if (ink.onVis) { document.removeEventListener('visibilitychange', ink.onVis); ink.onVis = null; }
    const sheetEl = $('#sheet');
    if (sheetEl && ink.onSheetTouchStart) { sheetEl.removeEventListener('touchstart', ink.onSheetTouchStart, true); ink.onSheetTouchStart = null; }
    if (sheetEl && ink.onSheetPointerDown) { sheetEl.removeEventListener('pointerdown', ink.onSheetPointerDown, true); ink.onSheetPointerDown = null; }
    if (sheetEl && ink.onSheetSelectStart) { sheetEl.removeEventListener('selectstart', ink.onSheetSelectStart, true); ink.onSheetSelectStart = null; }
    if (sheetEl && ink.onSheetContextMenu) { sheetEl.removeEventListener('contextmenu', ink.onSheetContextMenu, true); ink.onSheetContextMenu = null; }
    if (ink.onSelChange) { document.removeEventListener('selectionchange', ink.onSelChange); ink.onSelChange = null; }
    if (ink.onWinMove) { window.removeEventListener('pointermove', ink.onWinMove); ink.onWinMove = null; }
    if (ink.onWinUp) { window.removeEventListener('pointerup', ink.onWinUp); ink.onWinUp = null; }
    if (ink.onWinCancel) { window.removeEventListener('pointercancel', ink.onWinCancel); ink.onWinCancel = null; }
    ink.touchIds.clear();
    const wrap = $('#sheetWrap');
    if (wrap) { wrap.classList.remove('ink-full', 'ink-light'); wrap.style.removeProperty('--ink-col-w'); }
    document.body.classList.remove('ink-full-on');
    const dock = $('#inkDock'); if (dock) dock.hidden = true;
    inkMountDock(false);
    inkCloseEraserMenu();
    inkHideHint();
    const sel = $('#inkSelBar'); if (sel) sel.hidden = true;
    Object.assign(ink, {
      canvas: null, ctx: null, active: false, tool: 'hand', pid: null, sawPen: false, penDown: false, lastPenAt: 0,
      strokes: [], cur: null, lasso: null, sel: null, drag: null,
      undoStack: [], redoStack: [], gestureBefore: null, gestureChanged: false, lastErase: null,
      touch: null, momentumRaf: 0, hintText: '', hintTimer: null,
      w: 0, h: 0, dpr: 1, ox: 0, oy: 0
    });
  }

  function inkStrokeW(st, p) {
    const pr = p == null ? 0.5 : Math.max(0, Math.min(1, p));
    return Math.max(0.6, st.w * (0.62 + 0.76 * pr));
  }
  function inkDot(ctx, st, pt) {
    const w = inkStrokeW(st, pt.p);
    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, w / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  function inkSeg(ctx, st, a, b) {
    ctx.strokeStyle = st.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = inkStrokeW(st, (a.p + b.p) / 2);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  function inkDrawStroke(ctx, st) {
    const pts = st.pts;
    if (!pts.length) return;
    if (pts.length === 1) { inkDot(ctx, st, pts[0]); return; }
    for (let i = 1; i < pts.length; i++) inkSeg(ctx, st, pts[i - 1], pts[i]);
  }
  function inkApplyTransform(ctx) {
    ctx.setTransform(ink.dpr, 0, 0, ink.dpr, ink.ox * ink.dpr, ink.oy * ink.dpr);
  }
  function inkRedraw() {
    const cv = ink.canvas, ctx = ink.ctx;
    if (!cv || !ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.save();
    inkApplyTransform(ctx);
    const hasSel = !!(ink.sel && ink.sel.size > 0);
    for (let i = 0; i < ink.strokes.length; i++) {
      ctx.globalAlpha = hasSel && !ink.sel.has(i) ? 0.22 : 1;
      inkDrawStroke(ctx, ink.strokes[i]);
    }
    ctx.globalAlpha = 1;
    const path = ink.lasso;
    if (path && path.length > 1) {
      ctx.beginPath();
      ctx.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
      if (hasSel) ctx.closePath();
      ctx.fillStyle = 'rgba(33, 92, 232, .09)';
      if (hasSel) ctx.fill();
      ctx.strokeStyle = 'rgba(33, 92, 232, .85)';
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function inkTargetColW() {
    const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
    const sheetW = vw >= 900 ? Math.min(760, vw - 260) : vw;
    return Math.max(240, Math.round(sheetW - 32));
  }

  function inkResize() {
    const cv = ink.canvas;
    if (!cv) return;
    const sheet = $('#sheet');
    if (!sheet) return;
    const w = Math.max(1, sheet.clientWidth);
    // 先收起画布再量纸面高度，避免旧画布自身把 scrollHeight 撑大、内容折叠后缩不回去
    const prevCssH = cv.style.height;
    cv.style.height = '0px';
    const h = Math.max(1, sheet.scrollHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const oldOx = ink.ox, oldOy = ink.oy;
    const sizeChanged = (w !== ink.w || h !== ink.h || dpr !== ink.dpr);
    if (sizeChanged) {
      ink.w = w; ink.h = h; ink.dpr = dpr;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = w + 'px';
      cv.style.height = h + 'px';
    } else {
      cv.style.height = prevCssH;
    }
    const card = $('#sheetBody .card');
    const vr = cv.getBoundingClientRect();
    if (card) {
      const cr = card.getBoundingClientRect();
      ink.ox = cr.left - vr.left;
      ink.oy = cr.top - vr.top;
    } else {
      ink.ox = 0; ink.oy = 0;
    }
    if (sizeChanged || oldOx !== ink.ox || oldOy !== ink.oy) inkRedraw();
  }

  function inkPaperPoint(e) {
    const card = $('#sheetBody .card');
    const r = card ? card.getBoundingClientRect() : ink.canvas.getBoundingClientRect();
    let p = 0.5;
    if (e.pointerType === 'pen' && e.pressure > 0) p = e.pressure;
    else if (e.pressure > 0 && e.pressure < 1) p = e.pressure;
    return { x: e.clientX - r.left, y: e.clientY - r.top, p };
  }

  function inkStopMomentum() {
    if (ink.momentumRaf) { cancelAnimationFrame(ink.momentumRaf); ink.momentumRaf = 0; }
  }
  function inkScrollPaper(dy) {
    const sheet = $('#sheet');
    if (!sheet) return false;
    const before = sheet.scrollTop;
    sheet.scrollTop = before + dy;
    return sheet.scrollTop !== before;
  }
  function inkStartMomentum(vy) {
    inkStopMomentum();
    if (!ink.active || !ink.canvas) return;
    let v = Math.max(-4200, Math.min(4200, vy));
    let last = performance.now();
    const step = (now) => {
      ink.momentumRaf = 0;
      const sheet = $('#sheet');
      if (!ink.active || !ink.canvas || !sheet) return;
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
      last = now;
      const before = sheet.scrollTop;
      sheet.scrollTop = before + v * dt;
      if (Math.abs(sheet.scrollTop - before) < 0.2) return;
      v *= Math.pow(0.93, dt * 60);
      if (Math.abs(v) < 20) return;
      ink.momentumRaf = requestAnimationFrame(step);
    };
    ink.momentumRaf = requestAnimationFrame(step);
  }

  function inkBlockedTouch(e) {
    if (e.pointerType !== 'touch') return false;
    return ink.penDown || (ink.sawPen && (performance.now() - ink.lastPenAt) < 4000);
  }

  function inkCloneStrokes(list) {
    return list.map((s) => ({
      color: s.color, w: s.w,
      pts: s.pts.map((p) => ({ x: p.x, y: p.y, p: p.p }))
    }));
  }

  function inkPushUndo(snapshot) {
    ink.undoStack.push(inkCloneStrokes(snapshot));
    if (ink.undoStack.length > 60) ink.undoStack.shift();
    ink.redoStack = [];
  }
  function inkUndo() {
    if (!ink.undoStack.length || !ink.canvas) return;
    ink.redoStack.push(inkCloneStrokes(ink.strokes));
    ink.strokes = ink.undoStack.pop();
    ink.sel = null; ink.lasso = null; ink.drag = null;
    inkRedraw(); inkSyncUI();
  }
  function inkRedo() {
    if (!ink.redoStack.length || !ink.canvas) return;
    ink.undoStack.push(inkCloneStrokes(ink.strokes));
    ink.strokes = ink.redoStack.pop();
    ink.sel = null; ink.lasso = null; ink.drag = null;
    inkRedraw(); inkSyncUI();
  }

  function inkEraseRadius() { return INK_ERASERS[inkPrefs.eraserSlot] / 2; }
  function inkDistToSeg(pt, a, b) {
    const vx = b.x - a.x, vy = b.y - a.y;
    const len2 = vx * vx + vy * vy;
    let t = 0;
    if (len2 > 0) t = Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.y - a.y) * vy) / len2));
    return Math.hypot(pt.x - (a.x + vx * t), pt.y - (a.y + vy * t));
  }
  function inkStrokeHitByPoint(s, pt, lim) {
    const pts = s.pts;
    if (!pts.length) return false;
    if (pts.length === 1) return Math.hypot(pts[0].x - pt.x, pts[0].y - pt.y) <= lim;
    for (let i = 0; i < pts.length; i++) {
      if (Math.hypot(pts[i].x - pt.x, pts[i].y - pt.y) <= lim) return true;
    }
    for (let i = 1; i < pts.length; i++) {
      if (inkDistToSeg(pt, pts[i - 1], pts[i]) <= lim) return true;
    }
    return false;
  }
  function inkEraseWholeAt(strokes, pt, r) {
    let changed = false;
    const out = [];
    for (const s of strokes) {
      const lim = r + Math.min(4, s.w * 0.5);
      if (inkStrokeHitByPoint(s, pt, lim)) changed = true;
      else out.push(s);
    }
    return changed ? out : strokes;
  }
  function inkEraseAt(strokes, pt, r) {
    let changed = false;
    const out = [];
    for (const s of strokes) {
      let hit = false;
      let run = [];
      const keep = [];
      const lim = r + Math.min(3, s.w * 0.35);
      for (const p of s.pts) {
        if (Math.hypot(p.x - pt.x, p.y - pt.y) <= lim) {
          hit = true;
          if (run.length) { keep.push(run); run = []; }
        } else run.push(p);
      }
      if (!hit) { out.push(s); continue; }
      changed = true;
      if (run.length) keep.push(run);
      for (const piece of keep) {
        if (piece.length >= 2 || (s.pts.length === 1 && piece.length === 1)) out.push({ color: s.color, w: s.w, pts: piece });
      }
    }
    return changed ? out : strokes;
  }
  function inkEraseGesture(pt) {
    const r = inkEraseRadius();
    const whole = inkPrefs.eraserMode === 'stroke';
    const apply = (p) => {
      const next = whole ? inkEraseWholeAt(ink.strokes, p, r) : inkEraseAt(ink.strokes, p, r);
      if (next === ink.strokes) return;
      if (!ink.gestureChanged) {
        ink.gestureChanged = true;
        inkPushUndo(ink.gestureBefore);
      }
      ink.strokes = next;
    };
    const prev = ink.lastErase;
    if (!prev) apply(pt);
    else {
      const d = Math.hypot(pt.x - prev.x, pt.y - prev.y);
      const steps = Math.max(1, Math.ceil(d / Math.max(2, r * 0.35)));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        apply({ x: prev.x + (pt.x - prev.x) * t, y: prev.y + (pt.y - prev.y) * t });
      }
    }
    ink.lastErase = pt;
    if (ink.gestureChanged) inkRedraw();
  }

  function inkPointInPoly(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function inkPointNearSelection(pt, tol) {
    if (!ink.sel || !ink.sel.size) return false;
    for (const i of ink.sel) {
      const s = ink.strokes[i];
      if (s && inkStrokeHitByPoint(s, pt, tol)) return true;
    }
    return false;
  }
  function inkCanGrabSelection(pt) {
    if (!ink.sel || !ink.sel.size) return false;
    if (ink.lasso && ink.lasso.length > 2 && inkPointInPoly(pt, ink.lasso)) return true;
    return inkPointNearSelection(pt, 18);
  }

  function inkDown(e) {
    if (!ink.active || !ink.canvas) return;
    inkClearSelection();
    if (e.pointerType === 'touch') {
      /* 手指只负责滑纸：笔工具下由脚本滚动，不写字、不点选项 */
      e.preventDefault();
      ink.touchIds.add(e.pointerId);
      const now = performance.now();
      if (ink.penDown && (now - ink.lastPenAt) > 1200) {
        ink.penDown = false;
        ink.pid = null;
      }
      if (ink.penDown || ink.touchIds.size > 1) {
        ink.touch = null;
        inkStopMomentum();
        return;
      }
      if (ink.touch && (now - ink.touch.lastT) <= 800) return;
      inkStopMomentum();
      const isPalm = (e.width > 60 || e.height > 60);
      const recentPen = ink.sawPen && (now - ink.lastPenAt) < 180;
      ink.touch = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        lastY: e.clientY,
        startT: now,
        lastT: now,
        vy: 0,
        moved: false,
        maxDist: 0,
        palmLike: isPalm || recentPen,
        switchedHand: false
      };
      try { ink.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      return;
    }
    if (ink.tool === 'hand') return;
    const now = performance.now();
    if (ink.pid !== null && e.pointerId !== ink.pid && (now - ink.lastPenAt) > 1200) {
      ink.pid = null;
      ink.cur = null;
      ink.penDown = false;
    }
    if (ink.pid !== null) return;
    ink.touch = null;
    inkStopMomentum();
    if (e.pointerType === 'pen') { ink.sawPen = true; ink.penDown = true; ink.lastPenAt = now; }
    e.preventDefault();
    ink.pid = e.pointerId;
    try { ink.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const pt = inkPaperPoint(e);
    if (ink.tool === 'pen') {
      ink.sel = null; ink.lasso = null; ink.drag = null;
      inkPushUndo(ink.strokes.slice());
      ink.cur = { color: inkPrefs.color, w: INK_SIZES[inkPrefs.slot], pts: [pt] };
      ink.strokes.push(ink.cur);
      inkRedraw(); inkSyncUI();
    } else if (ink.tool === 'eraser') {
      ink.gestureBefore = ink.strokes;
      ink.gestureChanged = false;
      ink.lastErase = null;
      inkEraseGesture(pt);
    } else if (ink.tool === 'lasso') {
      if (inkCanGrabSelection(pt)) {
        ink.drag = { start: pt, last: pt, before: inkCloneStrokes(ink.strokes), moved: false };
      } else {
        ink.sel = null;
        ink.drag = null;
        ink.lasso = [pt];
        inkRedraw();
      }
    }
  }

  function inkMove(e) {
    if (!ink.active || !ink.canvas) return;
    if (e.pointerType === 'touch') {
      const t = ink.touch;
      if (!t || e.pointerId !== t.id) {
        if (ink.tool !== 'hand' && e.target === ink.canvas) e.preventDefault();
        return;
      }
      e.preventDefault();
      if (ink.touchIds.size > 1 || ink.penDown) return;
      const now = performance.now();
      t.maxDist = Math.max(t.maxDist, Math.hypot(e.clientX - t.x0, e.clientY - t.y0));
      if (!t.palmLike && !t.switchedHand && Math.abs(e.clientY - t.y0) >= 12) {
        t.switchedHand = true;
        ink.tool = 'hand';
        ink.sel = null; ink.lasso = null; ink.drag = null;
        inkRedraw();
        inkSyncUI({ silent: true });
      }
      const dy = t.lastY - e.clientY;
      const dt = Math.max(4, now - t.lastT);
      if (dy) {
        if (inkScrollPaper(dy)) {
          t.moved = true;
          const inst = dy / dt * 1000;
          t.vy = t.vy * 0.72 + inst * 0.28;
        } else {
          t.vy = 0;
        }
      }
      t.lastY = e.clientY; t.lastT = now;
      return;
    }
    if (ink.pid === null || e.pointerId !== ink.pid) return;
    if (e.pointerType === 'pen') ink.lastPenAt = performance.now();
    e.preventDefault();
    const evs = (e.getCoalescedEvents ? e.getCoalescedEvents() : null);
    const list = (evs && evs.length) ? evs : [e];
    if (ink.tool === 'pen' && ink.cur) {
      const ctx = ink.ctx, st = ink.cur;
      ctx.save();
      inkApplyTransform(ctx);
      for (const ev of list) {
        const pt = inkPaperPoint(ev);
        const prev = st.pts[st.pts.length - 1];
        if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.6) continue;
        st.pts.push(pt);
        if (prev) inkSeg(ctx, st, prev, pt);
      }
      ctx.restore();
    } else if (ink.tool === 'eraser') {
      for (const ev of list) inkEraseGesture(inkPaperPoint(ev));
    } else if (ink.tool === 'lasso' && ink.drag) {
      for (const ev of list) {
        const pt = inkPaperPoint(ev);
        if (!ink.drag.moved && Math.hypot(pt.x - ink.drag.start.x, pt.y - ink.drag.start.y) < 2) continue;
        const dx = pt.x - ink.drag.last.x;
        const dy = pt.y - ink.drag.last.y;
        if (!dx && !dy) continue;
        ink.drag.moved = true;
        ink.drag.last = pt;
        ink.sel.forEach((i) => {
          const s = ink.strokes[i];
          if (!s) return;
          for (const p of s.pts) { p.x += dx; p.y += dy; }
        });
        if (ink.lasso) for (const p of ink.lasso) { p.x += dx; p.y += dy; }
      }
      inkRedraw();
    } else if (ink.tool === 'lasso' && ink.lasso) {
      for (const ev of list) {
        const pt = inkPaperPoint(ev);
        const prev = ink.lasso[ink.lasso.length - 1];
        if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 2) continue;
        ink.lasso.push(pt);
      }
      inkRedraw();
    }
  }

  function inkFinishLasso() {
    const path = ink.lasso;
    ink.drag = null;
    if (!path || path.length < 3) {
      ink.lasso = null; ink.sel = null;
      inkRedraw(); inkSyncUI();
      return;
    }
    const picked = new Set();
    ink.strokes.forEach((s, i) => {
      if (!s.pts.length) return;
      let cnt = 0;
      for (const p of s.pts) if (inkPointInPoly(p, path)) cnt++;
      if (cnt / s.pts.length >= 0.5) picked.add(i);
    });
    if (picked.size) {
      ink.sel = picked;
      ink.lasso = path;
      inkRedraw(); inkSyncUI();
    } else {
      ink.sel = null; ink.lasso = null;
      inkRedraw(); inkSyncUI();
      toast('没有框到笔迹，再圈一次');
    }
  }

  function inkUp(e) {
    if (!ink.canvas) return;
    if (e.pointerType === 'touch') {
      ink.touchIds.delete(e.pointerId);
      const t = ink.touch;
      if (!t || e.pointerId !== t.id) return;
      ink.touch = null;
      try { ink.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (e.type === 'pointercancel') {
        if (ink.canvas) ink.canvas.classList.toggle('pass', ink.active && ink.tool === 'hand');
        return;
      }
      const now = performance.now();
      const dur = now - t.startT;
      const isCleanTap = !t.palmLike && !t.moved && t.maxDist < 10 && dur < 450 && !ink.penDown && ink.touchIds.size === 0;
      if (isCleanTap) {
        inkSetTool('hand', { silent: true });
        inkTapPassThrough(e.clientX, e.clientY);
        return;
      }
      if (t.switchedHand && ink.canvas) {
        ink.canvas.classList.toggle('pass', ink.active && ink.tool === 'hand');
      }
      if (!t.palmLike && t.moved && !ink.penDown && ink.tool !== 'hand') {
        inkSetTool('hand', { silent: true });
      }
      const idle = now - t.lastT;
      if (t.moved && Math.abs(t.vy) > 90 && idle < 90) inkStartMomentum(t.vy);
      return;
    }
    if (e.pointerId !== ink.pid) return;
    if (e.pointerType === 'pen') { ink.penDown = false; ink.lastPenAt = performance.now(); }
    ink.pid = null;
    try { ink.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (ink.tool === 'pen') {
      ink.cur = null;
      inkSyncUI();
    } else if (ink.tool === 'eraser') {
      const erased = !!ink.gestureChanged;
      ink.lastErase = null;
      ink.gestureBefore = null;
      ink.gestureChanged = false;
      if (erased) inkSetTool('pen');
      else inkSyncUI();
    } else if (ink.tool === 'lasso') {
      if (ink.drag) {
        const d = ink.drag;
        ink.drag = null;
        if (d.moved) {
          inkPushUndo(d.before);
          inkRedraw(); inkSyncUI();
        }
      } else {
        inkFinishLasso();
      }
    }
  }

  function inkCancelSelection() {
    if (!ink.canvas) return;
    ink.sel = null; ink.lasso = null; ink.drag = null;
    inkRedraw(); inkSyncUI();
  }
  function inkDeleteSelection() {
    if (!ink.canvas || !ink.sel || !ink.sel.size) return;
    const sel = ink.sel;
    const before = ink.strokes.slice();
    ink.strokes = ink.strokes.filter((_, i) => !sel.has(i));
    inkPushUndo(before);
    const n = sel.size;
    ink.sel = null; ink.lasso = null; ink.drag = null;
    inkSetTool('pen');
    toast(`已删除 ${n} 笔`);
  }
  function inkClearAll() {
    if (!ink.canvas || !ink.strokes.length) return;
    inkPushUndo(ink.strokes.slice());
    ink.strokes = []; ink.sel = null; ink.lasso = null; ink.drag = null;
    inkRedraw(); inkSyncUI();
    toast('已清空本题笔迹', '撤销', () => { if (ink.canvas) inkUndo(); });
  }
  /* 答题完成后立刻丢弃草稿：笔迹只活在当前题的内存里，不落盘、不可撤销找回 */
  function inkDiscardDraft() {
    inkStopMomentum();
    ink.touch = null;
    ink.touchIds.clear();
    ink.pid = null; ink.cur = null;
    ink.lasso = null; ink.sel = null; ink.drag = null;
    ink.penDown = false; ink.gestureBefore = null; ink.gestureChanged = false; ink.lastErase = null;
    ink.strokes = []; ink.undoStack = []; ink.redoStack = [];
    inkCloseEraserMenu();
    if (ink.canvas) {
      if (ink.tool !== 'hand') { ink.tool = 'hand'; ink.canvas.classList.add('pass'); }
      inkRedraw();
    }
    inkSyncUI();
  }

  function inkSetTool(t, opts) {
    if (!ink.canvas) return;
    ink.tool = t;
    ink.pid = null; ink.cur = null;
    ink.lasso = null; ink.sel = null; ink.drag = null;
    ink.penDown = false;
    const cv = ink.canvas;
    cv.classList.toggle('on', ink.active);
    cv.classList.toggle('pass', ink.active && t === 'hand');
    inkRedraw(); inkSyncUI(opts);
  }

  function inkSyncUI(opts) {
    const dock = $('#inkDock');
    if (!dock) return;
    dock.hidden = !ink.active;
    $$('#inkDock [data-ink-tool]').forEach((b) => {
      const on = b.dataset.inkTool === ink.tool;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const erBtn = $('#inkDock [data-ink-tool="eraser"]');
    if (erBtn) {
      const sm = inkPrefs.eraserMode === 'stroke';
      erBtn.setAttribute('aria-label', sm ? '橡皮擦（笔画橡皮擦，长按切换）' : '橡皮擦（普通橡皮擦，长按切换）');
      erBtn.setAttribute('title', sm ? '笔画橡皮擦 · 长按切换' : '普通橡皮擦 · 长按切换');
    }
    $$('#inkEraserMenu [data-eraser-mode]').forEach((b) => {
      const on = b.dataset.eraserMode === inkPrefs.eraserMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    $$('#inkColors .ink-swatch').forEach((b) => {
      const on = b.dataset.inkColor === inkPrefs.color;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const sizeBox = $('#inkSizes');
    if (sizeBox) {
      const er = ink.tool === 'eraser';
      sizeBox.classList.toggle('is-eraser', er);
      sizeBox.classList.toggle('is-disabled', ink.tool === 'lasso' || ink.tool === 'hand');
      const slot = er ? inkPrefs.eraserSlot : inkPrefs.slot;
      $$('#inkSizes .ink-size-btn').forEach((b) => {
        const on = +b.dataset.size === slot;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    const undo = $('#inkUndo'), redo = $('#inkRedo'), clear = $('#inkClear');
    if (undo) undo.disabled = !ink.undoStack.length;
    if (redo) redo.disabled = !ink.redoStack.length;
    if (clear) clear.disabled = !ink.strokes.length;
    const btn = $('#btnInk');
    if (btn) {
      btn.classList.toggle('on', ink.active);
      let label = '手写';
      let aria = '进入全屏手写演算';
      if (ink.active) {
        const set = session.activeSet;
        if (set && !set.submitted) {
          const isLastSub = set.subPos >= set.ids.length - 1;
          label = isLastSub ? '交卷' : '下一题';
          aria = isLastSub ? '整篇交卷' : '下一小题';
        } else {
          const isLastItem = session.pos + 1 >= session.items.length;
          label = isLastItem ? '完成本轮' : '下一题';
          aria = label;
        }
      }
      btn.innerHTML = ink.active ? INK_SVG.next + label : INK_SVG.pen + '手写';
      btn.setAttribute('aria-label', aria);
    }
    const hasSel = !!(ink.sel && ink.sel.size);
    const selBar = $('#inkSelBar'), hint = $('#inkHint');
    if (selBar) {
      selBar.hidden = !(ink.active && hasSel);
      const n = $('#inkSelN');
      if (n && hasSel) n.textContent = `已选 ${ink.sel.size} 笔 · 可拖动`;
    }
    if (hint) {
      let text = ink.active && !hasSel ? (INK_TIPS[ink.tool] || '') : '';
      if (ink.tool === 'eraser') {
        text = inkPrefs.eraserMode === 'stroke' ? '笔画橡皮擦：碰到整笔擦除 · 长按切换' : '普通橡皮擦：滑动局部擦除 · 长按切换';
      }
      if (ink.hintText !== text) {
        ink.hintText = text;
        if (ink.hintTimer) { clearTimeout(ink.hintTimer); ink.hintTimer = null; }
        if (text && !(opts && opts.silent)) {
          hint.textContent = text;
          hint.hidden = false;
          hint.classList.remove('show');
          void hint.offsetWidth;
          hint.classList.add('show');
          ink.hintTimer = setTimeout(() => {
            ink.hintTimer = null;
            hint.classList.remove('show');
            setTimeout(() => { if (!hint.classList.contains('show')) hint.hidden = true; }, 220);
          }, 2200);
        } else {
          hint.classList.remove('show');
          hint.hidden = true;
        }
      }
    }
  }

  function inkSetEraserMode(mode) {
    if (mode !== 'normal' && mode !== 'stroke') return;
    inkPrefs.eraserMode = mode;
    saveInkPrefs();
    inkCloseEraserMenu();
    if (ink.canvas) {
      if (ink.tool !== 'eraser') inkSetTool('eraser');
      else inkSyncUI();
    }
    toast(mode === 'stroke' ? '已切换为笔画橡皮擦' : '已切换为普通橡皮擦');
  }

  function setInkActive(on, initialTool) {
    if (!IS_IOS) return;
    resetViewportZoom(false);
    const cv = ink.canvas;
    if (!cv) return;
    const wrap = $('#sheetWrap'), sheet = $('#sheet');
    if (!wrap || !sheet) return;
    inkCloseEraserMenu();
    inkStopMomentum();
    ink.touch = null;
    ink.touchIds.clear();
    if (on) {
      inkClearSelection();
      inkApplyPaper();
      const card = $('#sheetBody .card');
      const cw = card ? card.getBoundingClientRect().width : sheet.getBoundingClientRect().width - 32;
      wrap.style.setProperty('--ink-col-w', Math.round(cw) + 'px');
      wrap.classList.add('ink-light', 'ink-full');
      const tool = (initialTool === 'pen' || initialTool === 'eraser' || initialTool === 'lasso') ? initialTool : 'hand';
      ink.active = true;
      ink.tool = tool;
      ink.pid = null; ink.cur = null; ink.lasso = null; ink.sel = null; ink.drag = null; ink.penDown = false;
      document.body.classList.add('ink-full-on');
      sheet.scrollTop = 0;
      cv.classList.add('on');
      cv.classList.toggle('pass', tool === 'hand');
      inkMountDock(true);
    } else {
      inkMountDock(false);
      wrap.classList.remove('ink-full');
      wrap.style.removeProperty('--ink-col-w');
      ink.active = false;
      ink.tool = 'hand';
      ink.pid = null; ink.cur = null; ink.lasso = null; ink.sel = null; ink.drag = null; ink.penDown = false;
      document.body.classList.remove('ink-full-on');
      cv.classList.remove('on', 'pass');
      sheet.scrollTop = 0;
    }
    inkSyncUI();
    const refresh = () => { if (ink.canvas === cv) { inkResize(); inkRedraw(); } };
    requestAnimationFrame(refresh);
    setTimeout(refresh, 150);
  }

  function bindInkDock() {
    const dock = $('#inkDock');
    if (!dock) return;
    let lpTimer = null;
    let lpFired = false;
    const erBtn = dock.querySelector('[data-ink-tool="eraser"]');
    const menu = $('#inkEraserMenu');
    const cancelLp = () => {
      if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
      if (erBtn) erBtn.classList.remove('pressing');
    };
    const openMenu = () => {
      if (!menu || !ink.canvas) return;
      inkSyncUI();
      menu.hidden = false;
    };
    if (erBtn) {
      erBtn.addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 0) return;
        cancelLp();
        lpFired = false;
        erBtn.classList.add('pressing');
        lpTimer = setTimeout(() => {
          lpTimer = null;
          lpFired = true;
          erBtn.classList.remove('pressing');
          openMenu();
          if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) { /* ignore */ } }
        }, 480);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => erBtn.addEventListener(ev, cancelLp));
      erBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    document.addEventListener('pointerdown', (e) => {
      if (!menu || menu.hidden) return;
      if (e.target.closest('#inkEraserMenu') || e.target.closest('#inkDock [data-ink-tool="eraser"]')) return;
      inkCloseEraserMenu();
    }, true);
    dock.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !ink.canvas) return;
      if (b.dataset.eraserMode) { inkSetEraserMode(b.dataset.eraserMode); return; }
      if (b.dataset.inkTool) {
        if (b.dataset.inkTool === 'eraser' && lpFired) { lpFired = false; return; }
        lpFired = false;
        inkCloseEraserMenu();
        inkSetTool(b.dataset.inkTool);
        return;
      }
      inkCloseEraserMenu();
      if (b.dataset.inkColor) {
        inkPrefs.color = b.dataset.inkColor;
        saveInkPrefs();
        inkSetTool('pen');
        return;
      }
      if (b.dataset.size != null) {
        const slot = +b.dataset.size;
        if (ink.tool === 'eraser') inkPrefs.eraserSlot = slot;
        else inkPrefs.slot = slot;
        saveInkPrefs();
        inkSyncUI();
        return;
      }
      if (b.id === 'inkUndo') { inkUndo(); return; }
      if (b.id === 'inkRedo') { inkRedo(); return; }
      if (b.id === 'inkClear') { inkClearAll(); return; }
    });
    const del = $('#inkSelDel'), cancel = $('#inkSelCancel');
    if (del) del.addEventListener('click', inkDeleteSelection);
    if (cancel) cancel.addEventListener('click', inkCancelSelection);
    ink.bound = true;
  }

  function setupInk() {
    if (!IS_IOS) return;
    const cv = $('#inkCanvas');
    if (!cv) return;
    ink.canvas = cv;
    ink.ctx = cv.getContext('2d');
    ink.active = false; ink.tool = 'hand'; ink.pid = null; ink.cur = null; ink.lasso = null; ink.sel = null; ink.drag = null;
    ink.strokes = []; ink.undoStack = []; ink.redoStack = [];
    ink.gestureBefore = null; ink.gestureChanged = false; ink.lastErase = null;
    ink.w = 0; ink.h = 0; ink.dpr = 1; ink.ox = 0; ink.oy = 0;
    ink.sawPen = false; ink.penDown = false; ink.lastPenAt = 0;
    ink.touch = null; ink.touchIds.clear(); ink.momentumRaf = 0; ink.hintText = ''; ink.hintTimer = null;
    const wrap = $('#sheetWrap');
    if (wrap) { wrap.classList.remove('ink-light', 'ink-full'); wrap.style.removeProperty('--ink-col-w'); }
    inkApplyPaper();
    document.body.classList.remove('ink-full-on');
    inkCloseEraserMenu();
    if (!ink.bound) bindInkDock();
    const btn = $('#btnInk');
    if (btn) btn.addEventListener('click', () => {
      if (ink.active) {
        const set = session.activeSet;
        if (set && !set.submitted) {
          if (set.subPos < set.ids.length - 1) switchSetSub(set.subPos + 1, { autoPen: true });
          else submitSetReview();
          return;
        }
        nextQuestion();
        return;
      }
      setInkActive(true, 'pen');
    });
    const exitBtn = $('#btnInkExit');
    if (exitBtn) exitBtn.addEventListener('click', () => setInkActive(false));
    cv.addEventListener('pointerdown', inkDown);
    const sheet = $('#sheet');
    if (sheet && ink.onSheetTouchStart) sheet.removeEventListener('touchstart', ink.onSheetTouchStart, true);
    if (sheet && ink.onSheetPointerDown) sheet.removeEventListener('pointerdown', ink.onSheetPointerDown, true);
    if (sheet && ink.onSheetSelectStart) sheet.removeEventListener('selectstart', ink.onSheetSelectStart, true);
    if (sheet && ink.onSheetContextMenu) sheet.removeEventListener('contextmenu', ink.onSheetContextMenu, true);
    if (ink.onSelChange) document.removeEventListener('selectionchange', ink.onSelChange);
    if (ink.onWinMove) window.removeEventListener('pointermove', ink.onWinMove);
    if (ink.onWinUp) window.removeEventListener('pointerup', ink.onWinUp);
    if (ink.onWinCancel) window.removeEventListener('pointercancel', ink.onWinCancel);
    ink.onSheetTouchStart = (e) => {
      if (!ink.active || !ink.canvas || inkIsUiControl(e.target)) return;
      inkClearSelection();
      const isStylus = touchListHasStylus(e.changedTouches);
      const allowZoomOut = isViewportZoomed() && countDirectTouches(e.touches) >= 2;
      if (isStylus || (e.target === cv && !allowZoomOut)) e.preventDefault();
    };
    ink.onSheetPointerDown = (e) => {
      if (!ink.active || !ink.canvas || e.pointerType !== 'pen' || inkIsUiControl(e.target)) return;
      if (ink.tool === 'hand') inkSetTool('pen', { silent: true });
      if (e.target !== cv) {
        e.preventDefault();
        e.stopPropagation();
        inkDown(e);
      }
    };
    ink.onSheetSelectStart = (e) => {
      if (!ink.active || inkIsEditable(e.target)) return;
      e.preventDefault();
      inkClearSelection();
    };
    ink.onSheetContextMenu = (e) => {
      if (!ink.active || inkIsEditable(e.target)) return;
      e.preventDefault();
    };
    ink.onSelChange = () => {
      if (ink.active) inkClearSelection();
    };
    ink.onWinMove = inkMove;
    ink.onWinUp = inkUp;
    ink.onWinCancel = inkUp;
    if (sheet) {
      sheet.addEventListener('touchstart', ink.onSheetTouchStart, { capture: true, passive: false });
      sheet.addEventListener('pointerdown', ink.onSheetPointerDown, { capture: true });
      sheet.addEventListener('selectstart', ink.onSheetSelectStart, { capture: true });
      sheet.addEventListener('contextmenu', ink.onSheetContextMenu, { capture: true });
    }
    document.addEventListener('selectionchange', ink.onSelChange);
    window.addEventListener('pointermove', ink.onWinMove, { passive: false });
    window.addEventListener('pointerup', ink.onWinUp);
    window.addEventListener('pointercancel', ink.onWinCancel);
    const clearStuckTouch = (e) => {
      if (countDirectTouches(e.touches) === 0) {
        ink.touch = null;
        ink.touchIds.clear();
      }
    };
    cv.addEventListener('touchend', clearStuckTouch);
    cv.addEventListener('touchcancel', clearStuckTouch);
    cv.addEventListener('lostpointercapture', (e) => {
      ink.touchIds.delete(e.pointerId);
      if (ink.touch && e.pointerId === ink.touch.id) ink.touch = null;
      if (ink.pid === e.pointerId) { ink.pid = null; ink.cur = null; ink.penDown = false; }
    });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    if (ink.onBlur) window.removeEventListener('blur', ink.onBlur);
    if (ink.onVis) document.removeEventListener('visibilitychange', ink.onVis);
    ink.onBlur = () => inkResetInputState();
    ink.onVis = () => { if (document.hidden) inkResetInputState(); };
    window.addEventListener('blur', ink.onBlur);
    document.addEventListener('visibilitychange', ink.onVis);
    ink.onResize = () => { if (ink.canvas !== cv) return; if (ink.active) { const wrap = $('#sheetWrap'); if (wrap) wrap.style.setProperty('--ink-col-w', inkTargetColW() + 'px'); } inkResize(); };
    window.addEventListener('resize', ink.onResize);
    inkSyncUI();
    requestAnimationFrame(() => {
      if (ink.canvas !== cv) return;
      inkResize();
      if (window.ResizeObserver) {
        if (ink.ro) { try { ink.ro.disconnect(); } catch (e) { /* ignore */ } }
        ink.ro = new ResizeObserver(() => { if (ink.canvas === cv) inkResize(); });
        const body = $('#sheetBody');
        if (body) ink.ro.observe(body);
      }
    });
  }

  const answerKey = (v) => String(v == null ? '' : v).trim().toUpperCase().replace(/[^A-H]/g, '');

  async function pickAnswer(k) {
    if (session.answered) return;
    const item = session.items[session.pos];
    const q = item && item.type === 'single' ? findQ(item.id) : null;
    if (!q) return;
    session.answered = true;
    const elapsedSec = reviewTimerStop();
    const ca = answerKey(q.correct_answer);
    const right = ca === answerKey(k);
    $$('.exam-opt').forEach((b) => {
      b.disabled = true;
      const v = b.dataset.pick;
      const isRight = ca === answerKey(v);
      if (isRight) b.classList.add('ok');
      else if (v === k) b.classList.add('bad');
      else b.classList.add('dim');
    });
    await settle(right ? 'correct' : 'incorrect', k, elapsedSec, true);
  }

  function showAnswerFallback() {
    reviewTimerStop();
    const item = session.items[session.pos];
    const q = item && item.type === 'single' ? findQ(item.id) : null;
    if (!q) return;
    $('#fb').innerHTML = `<div class="card tight"><div class="ans-line"><span class="chip">正确答案 ${esc(q.correct_answer)}</span><span class="chip gray">我原先 ${esc(q.user_answer || '未作答')}</span></div></div>
      <div class="btn-row"><button class="btn green" data-self="correct">答对了</button><button class="btn danger" data-self="incorrect">答错了</button></div>`;
    const tip = $('#reviewTip'); if (tip) tip.remove();
    if (IS_IOS && ink.active) requestAnimationFrame(() => { inkResize(); inkRedraw(); });
  }

  async function settle(result, picked, elapsedSec, fromPick) {
    if (!fromPick && session.answered) return;
    const item = session.items[session.pos];
    const q = item && item.type === 'single' ? findQ(item.id) : null;
    if (!q) return;
    session.answered = true;
    const sec = Number.isFinite(elapsedSec) && elapsedSec > 0 ? Math.round(elapsedSec) : reviewTimerStop();
    const target = reviewTimeTargetOf(q);
    const useFsrs = getScheduler() === 'fsrs' && window.CuotiFSRS;
    let timingIdx = null;
    if (sec > 0) {
      timingIdx = session.timings.length;
      session.timings.push({ id: q.id, module: q.module, question_type: q.question_type, question_text: q.question_text, sec, target, right: result === 'correct' });
    }
    const prevSnapshot = useFsrs ? { fsrs: q.fsrs ? Object.assign({}, q.fsrs) : null, consecutive_correct: q.consecutive_correct, interval_index: q.interval_index, status: q.status, next_review: q.next_review, review_count: q.review_count, histLen: (q.review_history || []).length, elapsed_sec: sec > 0 ? sec : undefined, timingIdx, rating: result === 'correct' ? 3 : 1 } : null;
    const r = useFsrs
      ? window.CuotiFSRS.apply(q, result === 'correct' ? 3 : 1, state.today, sec > 0 ? sec : undefined)
      : L.applyReview(q, result, state.today, sec > 0 ? sec : undefined);
    await persist();
    if (result === 'correct') session.ok += 1;
    else { session.bad += 1; session.wrongIds.push(q.id); }
    renderNav();
    if (state.tab === 'today') renderToday();
    const right = result === 'correct';
    const last = session.pos + 1 >= session.items.length;
    const tip = $('#reviewTip'); if (tip) tip.remove();
    let fsrsBar = '';
    if (useFsrs && right) {
      const baseQ = Object.assign({}, q, { fsrs: prevSnapshot.fsrs });
      const prevs = window.CuotiFSRS.previewAll(baseQ, state.today);
      const labels = { 1: '又错', 2: '蒙对', 3: '想起', 4: '秒杀' };
      fsrsBar = `<div class="tiny muted" style="text-align:center;margin-top:8px">FSRS 自适应：按实际把握度微调下次间隔</div>
        <div class="fsrs-row">${prevs.map((p) => `<button type="button" class="fsrs-btn r${p.rating}" data-fsrs-rate="${p.rating}">${labels[p.rating]}<span>${p.days}天后</span></button>`).join('')}</div>`;
    }
    session._lastFsrsSnap = prevSnapshot;
    const timeNote = `本题用时 ${fmtSec(sec)}${sec > target ? `（超参考 ${sec - target} 秒）` : `（参考 ${target} 秒内）`}`;
    $('#fb').innerHTML = `
      <div class="fb ${right ? 'ok' : 'bad'}">
        <div class="fb-t">${right ? '回答正确' : '回答错误'}</div>
        <div class="fb-s">${right ? `正确答案 ${esc(q.correct_answer)}` : `${picked ? `你选了 ${esc(picked)}，` : ''}正确答案是 ${esc(q.correct_answer)}`}</div>
        <div class="fb-n">${esc(timeNote)}</div>
        <div class="fb-n" id="fbNextLine">下次复盘 ${esc(r.next_review)}（${r.interval_days} 天后）${q.status === '已掌握' ? ' · 已掌握，退出队列' : ''}${useFsrs ? ' · FSRS' : ''}</div>
      </div>
      ${fsrsBar}
      ${(right && !IS_IOS)
        ? `<details class="adv card tight"><summary>查看解析</summary>${explainBlock(q)}</details>`
        : `<div class="card ink-fb-exp">${explainBlock(q)}</div>`}
      <button class="btn block primary" id="btnNext">${last ? '完成本轮' : '下一题'}</button>
      <div class="hint next-hint" style="text-align:center">${right ? '答对就过，间隔自动往后推' : '把解析过一遍，再进下一题'}</div>
    `;
    if (IS_IOS && ink.active) inkDiscardDraft();
    if (IS_IOS && ink.active) requestAnimationFrame(() => { inkResize(); inkRedraw(); });
  }

  function nextQuestion() {
    if (session.activeSet && session.activeSet.submitted) {
      const pendingPos = session.activeSet.ids.findIndex((id) => session.activeSet.results[id] && session.activeSet.results[id].pendingSelf);
      if (pendingPos >= 0) {
        if (session.activeSet.subPos !== pendingPos) switchSetSub(pendingPos);
        toast('请先完成本题自评后再继续');
        return;
      }
    }
    session.activeSet = null;
    session.pos += 1;
    if (session.pos >= session.items.length) finishSession();
    else renderReview({ autoPen: true });
  }

  function fmtDur(ms) {
    const s = Math.max(1, Math.round(ms / 1000));
    return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
  }

  function finishSession() {
    inReviewSession = false;
    session.activeSet = null;
    session._finished = true;
    const total = session.ok + session.bad;
    const acc = total ? Math.round((session.ok / total) * 100) : 0;
    const wrong = session.wrongIds.map((id) => findQ(id)).filter(Boolean);
    const timings = Array.isArray(session.timings) ? session.timings : [];
    const sets = Array.isArray(session.setSummaries) ? session.setSummaries : [];
    const singleTimings = timings.filter((x) => !x.setKey);
    const ansTotalSec = (singleTimings.reduce((a, x) => a + x.sec, 0) + sets.reduce((a, s) => a + s.totalSec, 0))
      || Math.max(1, Math.round((Date.now() - session.startAt) / 1000));
    const avgSec = total ? Math.round(ansTotalSec / total) : 0;
    const overSingle = singleTimings.filter((x) => x.sec > x.target).length;
    const overSets = sets.filter((s) => s.totalSec > s.targetSec).length;
    const overParts = [];
    if (overSets) overParts.push(`${overSets} 篇套题超时`);
    if (overSingle) overParts.push(`${overSingle} 道单题超时`);
    const paceLabel = overParts.length ? overParts.join('、') : '全部在参考时间内';
    const slowest = timings.length >= 2
      ? timings.slice().sort((a, b) => b.sec - a.sec).slice(0, 3)
      : [];
    openSheet(`
      <div class="sheet-head"><div class="t">本轮结束</div><button class="x" data-close>✕</button></div>
      <div class="card">
        <div class="hero">
          <div class="tile"><div class="n">${total}</div><div class="k">答题数</div></div>
          <div class="tile accent"><div class="n">${session.ok}</div><div class="k">答对</div></div>
          <div class="tile hot"><div class="n">${session.bad}</div><div class="k">答错</div></div>
        </div>
        <div class="kv" style="margin-top:12px">
          <div class="k">正确率</div><div>${acc}%</div>
          <div class="k">答题总用时</div><div>${fmtSec(ansTotalSec)}</div>
          <div class="k">平均每题</div><div>${total ? fmtSec(avgSec) : '—'}</div>
          <div class="k">耗时达标</div><div>${paceLabel}</div>
        </div>
      </div>
      ${sets.length
        ? `<div class="h2"><span>资料分析套题用时</span></div>` + sets.map((s) => {
          const chipCls = s.totalSec >= Math.round(s.targetSec * 1.25) ? 'red' : (s.totalSec > s.targetSec ? 'amber' : 'green');
          return `
          <button class="item" data-detail="${esc(s.firstId)}">
            <div class="l1"><span class="mod">${esc(s.module)} · ${esc(s.title)}（${s.count} 题）</span><span class="chip ${chipCls}">${esc(fmtSec(s.totalSec))}</span></div>
            <div class="meta"><span>答对 ${s.ok}/${s.graded}</span><span>参考 ${esc(fmtSec(s.targetSec))}</span><span>平均 ${esc(fmtSec(Math.round(s.totalSec / s.count)))}/题</span></div>
          </button>`;
        }).join('')
        : ''}
      ${slowest.length
        ? `<div class="h2"><span>耗时最慢</span></div>` + slowest.map((t) => {
          const chipCls = t.sec >= Math.round(t.target * 1.5) ? 'red' : (t.sec > t.target ? 'amber' : 'gray');
          return `
          <button class="item" data-detail="${esc(t.id)}">
            <div class="l1"><span class="mod">${esc(t.module)} · ${esc(t.question_type)}</span><span class="chip ${chipCls}">${esc(fmtSec(t.sec))}</span></div>
            <div class="q">${esc(t.question_text)}</div>
          </button>`;
        }).join('')
        : ''}
      ${wrong.length
        ? `<div class="h2"><span>本轮错题</span></div>` + wrong.map((q) => `
          <button class="item" data-detail="${esc(q.id)}">
            <div class="l1"><span class="mod">${esc(q.module)} · ${esc(q.question_type)}</span><span class="chip amber">明天再刷</span></div>
            <div class="q">${esc(q.question_text)}</div>
          </button>`).join('')
        : '<div class="hint" style="text-align:center">全对，到期队列清空。</div>'}
      <button class="btn block primary" id="btnBackToday" style="margin-top:8px">回到今日</button>
    `);
  }

  /* ---------- 录入 ---------- */
  function seg(el, items, key, allowEmptyLabel, labelFn) {
    const labels = items.map((v) => (labelFn ? labelFn(v) : (v || allowEmptyLabel || '未说明')));
    const long = labels.some((s) => String(s).length > 4);
    el.classList.toggle('wide', long);
    el.innerHTML = items.map((v, i) => `<button data-v="${esc(v)}" class="${state[key] === v ? 'on' : ''}">${esc(labels[i])}</button>`).join('');
  }

  function renderAddSegs() {
    seg($('#addModule'), MODULES, 'module', null, (m) => m.slice(0, 2));
    seg($('#fUserAnswer'), ABCD, 'userAnswer');
    seg($('#fCorrect'), ABCD, 'correct');
    seg($('#fSpeed'), SPEEDS, 'speed');
    seg($('#fReason'), REASONS, 'reason');
    seg($('#fChain'), CHAINS, 'chain');
  }

  function gather() {
    const options = {};
    ABCD.forEach((k) => { const v = ($('#f' + k).value || '').trim(); if (v) options[k] = v; });
    return {
      module: state.module,
      question_type: ($('#fType').value || '').trim(),
      material: ($('#fMaterial').value || '').trim(),
      tags: ($('#fTags').value || '').split(/[，,、\s]+/).map((s) => s.trim()).filter(Boolean),
      question_text: ($('#fText').value || '').trim(),
      options: Object.keys(options).length ? options : null,
      user_answer: state.userAnswer || null,
      correct_answer: state.correct || '',
      explanation: ($('#fExp').value || '').trim(),
      method: ($('#fMethod').value || '').trim(),
      error_reason: state.reason || '未说明',
      error_chain: state.chain || '',
      error_chain_note: ($('#fChainNote').value || '').trim(),
      fix: ($('#fFix').value || '').trim(),
      speed_note: state.speed || ''
    };
  }

  function resetFields() {
    ['fType', 'fTags', 'fMaterial', 'fText', 'fA', 'fB', 'fC', 'fD', 'fExp', 'fMethod', 'fFix', 'fChainNote'].forEach((id) => {
      const el = $('#' + id);
      if (el) el.value = '';
    });
    state.module = '';
    state.userAnswer = ''; state.correct = ''; state.speed = ''; state.reason = ''; state.chain = '';
    const warn = $('#addWarn');
    if (warn) warn.classList.remove('on');
    renderAddSegs();
  }

  function fillForm(raw) {
    if (raw.module) state.module = raw.module;
    if (raw.question_type) $('#fType').value = raw.question_type;
    if (raw.tags) $('#fTags').value = (Array.isArray(raw.tags) ? raw.tags.join('、') : raw.tags);
    if (raw.material) $('#fMaterial').value = raw.material;
    if (raw.question_text) $('#fText').value = raw.question_text;
    if (raw.options && typeof raw.options === 'object') {
      ABCD.forEach((k) => { $('#f' + k).value = raw.options[k] || ''; });
    }
    if (raw.user_answer) state.userAnswer = raw.user_answer;
    if (raw.correct_answer) state.correct = raw.correct_answer;
    if (raw.explanation) $('#fExp').value = raw.explanation;
    if (raw.method) $('#fMethod').value = raw.method;
    if (raw.speed_note && SPEEDS.includes(raw.speed_note)) state.speed = raw.speed_note;
    if (raw.error_reason && REASONS.includes(raw.error_reason)) state.reason = raw.error_reason;
    if (raw.error_chain && CHAINS.includes(raw.error_chain)) state.chain = raw.error_chain;
    if (raw.error_chain_note) $('#fChainNote').value = raw.error_chain_note;
    if (raw.fix) $('#fFix').value = raw.fix;
    renderAddSegs();
  }

  function clearForm() {
    resetFields();
    clearPendingImage();
    resetPageState();
    resetVisionState();
    const st = $('#ocrStatus');
    if (st) st.textContent = '拍照或选图后先框选，DeepSeek 会直接拆题、填表；资料分析一篇五题也能一次拆开。';
  }

  function setEditMode(id) {
    editingId = id || null;
    const banner = $('#editBanner');
    if (banner) banner.hidden = !editingId;
    const label = $('#editBannerId');
    if (label) label.textContent = editingId ? `${editingId} · 原图保留，改完点「保存修改」` : '';
    const hint = $('#editHint');
    if (hint) hint.hidden = !editingId;
    const btn = $('#btnSave');
    if (btn) {
      btn.disabled = false;
      btn.textContent = editingId ? '保存修改' : '保存进错题本';
    }
    const x = $('#btnOcrClear');
    if (x && editingId) x.style.display = 'none';
  }

  function setManualFormOpen(open) {
    const el = $('#manualFormWrap');
    if (el) el.open = !!open;
  }

  function exitEditMode() {
    setEditMode(null);
    clearForm();
    state.currentId = null;
    setManualFormOpen(false);
  }

  function startEdit(id) {
    const q = findQ(id);
    if (!q) { toast('这道题已经不在了'); return; }
    if (visionQuestions.length && visionSaved.some((v) => !v)) {
      if (!window.confirm('还有没保存的 AI 识题，开始编辑会丢掉它们。继续？')) return;
    }
    closeSheet();
    clearForm();
    fillForm(q);
    setEditMode(q.id);
    setManualFormOpen(true);
    pageKey = q.page_key || '';
    pageImageSaved = true;
    state.currentId = q.id;
    const n = (q.page_keys && q.page_keys.length) || (q.page_key ? 1 : 0);
    visionStatus(`正在编辑 ${esc(q.id)}：文字改完点「保存修改」。${n ? `原图已保留（${n} 张），` : ''}要换图直接重新拍照/选图。`);
    showEditImage(q);
    setTab('add');
    window.scrollTo(0, 0);
  }

  function cancelEdit() {
    if (!editingId) return;
    if (!window.confirm('取消编辑？这道题还没保存的修改会丢掉。')) return;
    exitEditMode();
    toast('已取消编辑，可以录入新题');
  }

  async function finishEdit() {
    if (!editingId) { setTab('list'); return; }
    const btn = $('#btnEditDone');
    if (btn) { btn.disabled = true; btn.textContent = '保存中…'; }
    let rec = null;
    try {
      rec = await saveCurrent(false);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '保存并完成'; }
    }
    if (!rec) return;
    exitEditMode();
    setTab('list');
    toast('已保存修改');
  }

  async function saveRecord(raw, opts) {
    const o = opts || {};
    const err = L.validate(raw);
    if (err) {
      setManualFormOpen(true);
      $('#addWarn').textContent = err;
      $('#addWarn').classList.add('on');
      if (o.throwOnInvalid) throw new Error(err);
      return null;
    }
    if (raw.user_answer && raw.correct_answer && raw.user_answer === raw.correct_answer) {
      if (!o.silent && !confirm(`你选的是 ${raw.correct_answer}，与正确答案相同。这题不算错题，仍要存档吗？`)) return null;
    }
    const editing = o.editId ? findQ(o.editId) : null;
    if (o.editId && !editing) throw new Error('要编辑的题目已经不在了，请刷新后重试');
    if (pendingImage) {
      if (!pageKey) pageKey = newPageKey();
      const pageKeys = pendingPages.length
        ? pendingPages.map((b, i) => pageKey + '-p' + (i + 1))
        : [pageKey];
      raw = Object.assign({}, raw, { page_key: pageKey, page_keys: pageKeys });
    } else if (editing) {
      raw = Object.assign({}, raw, {
        page_key: editing.page_key || null,
        page_keys: Array.isArray(editing.page_keys) ? editing.page_keys : []
      });
    }

    const replacingImages = !!(pendingImage && pageKey && !pageImageSaved);
    if (replacingImages) {
      if (pendingPages.length) {
        for (let i = 0; i < pendingPages.length; i++) {
          await DB.saveImage(pageKey + '-p' + (i + 1), pendingPages[i]);
        }
      } else {
        await DB.saveImage(pageKey, pendingImage);
      }
      pageImageSaved = true;
    }

    let rec = null;
    if (editing) {
      const fields = [
        'module', 'question_no', 'question_type', 'material', 'set_id', 'set_title', 'set_index',
        'page_key', 'page_keys', 'tags', 'question_text', 'options', 'user_answer', 'correct_answer',
        'explanation', 'method', 'error_reason', 'error_chain', 'error_chain_note', 'fix', 'speed_note'
      ];
      fields.forEach((k) => { if (raw[k] !== undefined) editing[k] = raw[k]; });
      if (pendingImage) delete editing.imgs;
      rec = editing;
    } else {
      let seq = Math.max(state.idx.meta.last_seq || 0, L.maxSeqOf(state.idx.questions)) + 1;
      const daySeq = L.nextDailySeq(state.idx.questions, state.today);
      rec = L.makeRecord(raw, { today: state.today, seq, daySeq });
      while (state.idx.questions.some((q) => q.id === rec.id)) { seq += 1; rec = L.makeRecord(raw, { today: state.today, seq, daySeq }); }
      state.idx.meta.last_seq = seq;
      state.idx.questions.push(rec);
    }
    await persist();
    const warn = $('#addWarn');
    if (warn) warn.classList.remove('on');
    return rec;
  }

  async function saveCurrent(silent) {
    const raw = gather();
    const cur = visionQuestions[visionIdx];
    if (cur) {
      raw.set_id = cur.set_id || '';
      raw.set_title = cur.set_title || '';
      raw.set_index = cur.set_index || 0;
      if (!raw.question_no && cur.question_no) raw.question_no = cur.question_no;
    }
    return await saveRecord(raw, { silent, editId: editingId });
  }

  async function onSaveClick() {
    const wasEditing = !!editingId;
    const btn = $('#btnSave');
    btn.disabled = true;
    let rec = null;
    try {
      rec = await saveCurrent(false);
    } finally {
      btn.disabled = false;
    }
    if (!rec) return;
    if (wasEditing) {
      exitEditMode();
      setTab('list');
      toast('已保存修改');
      return;
    }
    if (!visionQuestions.length) {
      const savedId = rec.id;
      exitEditMode();
      visionStatus(`已存入错题本 ${esc(savedId)}，可以继续拍照或粘贴录入下一题。`);
      toast('已存入错题本，可继续录下一题');
      return;
    }
    visionSaved[visionIdx] = true;
    const total = visionQuestions.length;
    const next = visionQuestions.findIndex((q, i) => !visionSaved[i]);
    if (next >= 0) {
      toast(`已存第 ${visionIdx + 1} 题，继续第 ${next + 1} 题`);
      loadVisionQuestion(next);
    } else {
      endVisionBatch(`已全部保存 ${total} 题`);
    }
  }

  /* ---------- 图片录入：拍照/选图 → 框选 → DeepSeek 视觉拆题 ---------- */
  let pendingImage = null;
  let pendingPages = [];
  let pendingImageUrl = '';
  let pageKey = '';
  let pageImageSaved = false;
  let editingId = null;
  let editPreviewToken = 0;
  let visionFiles = [];
  let visionBlobs = [];
  let visionQuestions = [];
  let visionSaved = [];
  let visionIdx = 0;
  let visionTotal = 0;
  let visionBusy = false;
  let visionQueueMode = false;
  let pickRoute = 'vision'; // 'queueAI'（用 Gemini 讲）| 'vision'（用 API 讲）
  let visionLastBlobs = [];
  let attachImageBusy = false;
  let shotAwaiting = false; // 连拍：相机已唤起，等这张新拍的照片接在已拍好的后面
  let shotCollectPromise = null; // 连拍：当前这张框选画面的收集进度

  const newPageKey = () => 'pg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  const newSetId = () => 'set-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);

  function attachVisionSet(qs) {
    if (!qs || qs.length < 2) return qs;
    const da = qs.filter((q) => q.module === '资料分析');
    if (da.length < 2) return qs;
    const materials = da.map((q) => String(q.material || '').trim().replace(/\s+/g, '')).filter(Boolean);
    const uniqueMaterials = [...new Set(materials)];
    if (uniqueMaterials.length <= 1) {
      const id = newSetId();
      da.forEach((q, i) => {
        q.set_id = id;
        q.set_title = '材料题组';
        q.set_index = i + 1;
        if (!q.question_no) q.question_no = String(i + 1);
      });
    } else {
      let cur = null;
      let lastMaterial = '';
      da.forEach((q) => {
        const matKey = String(q.material || '').trim().replace(/\s+/g, '');
        if (!cur || (matKey && matKey !== lastMaterial)) {
          cur = { id: newSetId(), n: 0 };
        }
        q.set_id = cur.id;
        q.set_title = '材料题组';
        q.set_index = cur.n + 1;
        cur.n += 1;
        if (matKey) lastMaterial = matKey;
        if (!q.question_no) q.question_no = String(cur.n);
      });
    }
    const counts = {};
    da.forEach((q) => { if (q.set_id) counts[q.set_id] = (counts[q.set_id] || 0) + 1; });
    da.forEach((q) => {
      if (q.set_id && counts[q.set_id] < 2) {
        delete q.set_id; delete q.set_title; delete q.set_index;
      }
    });
    return qs;
  }

  function attachImportedSets(qs) {
    if (!qs || qs.length < 2) return qs;
    let cur = null;
    let lastMaterial = '';
    const autoAssigned = new Set();
    qs.forEach((q) => {
      if (q.set_id) { cur = null; lastMaterial = ''; return; }
      if (q.module !== '资料分析') { cur = null; lastMaterial = ''; return; }
      const mat = String(q.material || '').trim();
      if (!cur) {
        if (!mat) return;
        cur = { id: newSetId(), n: 0 };
      } else if (mat && mat !== lastMaterial) {
        cur = { id: newSetId(), n: 0 };
      }
      q.set_id = cur.id;
      if (!q.set_title) q.set_title = '材料题组';
      q.set_index = cur.n + 1;
      autoAssigned.add(q);
      cur.n += 1;
      if (mat) lastMaterial = mat;
      if (!q.question_no) q.question_no = String(cur.n);
    });
    const counts = {};
    qs.forEach((q) => { if (q.set_id) counts[q.set_id] = (counts[q.set_id] || 0) + 1; });
    qs.forEach((q) => {
      if (autoAssigned.has(q) && q.set_id && counts[q.set_id] < 2) {
        delete q.set_id; delete q.set_title; delete q.set_index;
      }
    });
    return qs;
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  async function loadQImage(q, sel, fold, keepUrls) {
    const box = $(sel);
    if (!box || !q) return 0;
    if (!keepUrls) revokeSheetImgUrls();
    const keys = (q.page_keys && q.page_keys.length) ? q.page_keys : [q.page_key || q.id];
    const html = [];
    for (const key of keys) {
      try {
        const blob = await DB.getImage(key);
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        activeSheetImgUrls.push(url);
        html.push(`<img src="${url}" alt="题目原图" loading="lazy">`);
      } catch (e) { /* 图片缺失不影响文字 */ }
    }
    box.classList.toggle('qimg-fold', !!(fold && html.length));
    box.classList.remove('open');
    if (html.length) {
      if (fold) {
        const picIco = '<svg class="qimg-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-4.5-4.5L7 19.5"/></svg>';
        const chev = '<svg class="qimg-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
        box.innerHTML = `<button type="button" class="qimg-toggle" aria-expanded="false">${picIco}<span class="qimg-title">题目原图</span>${html.length > 1 ? `<span class="qimg-count">${html.length} 张</span>` : ''}<span class="qimg-action">展开</span>${chev}</button><div class="qimg-body" hidden>${html.join('')}</div>`;
      } else {
        box.innerHTML = html.join('');
      }
    } else {
      box.innerHTML = '';
    }
    const card = box.parentElement;
    const mat = card && card.querySelector('.material-text[data-hide-with-image]');
    if (mat) mat.hidden = html.length > 0;
    return html.length;
  }

  function toggleQImg(btn) {
    if (!btn) return;
    if (ink.active && ink.tool !== 'hand') return;
    const box = btn.closest('.qimg');
    if (!box) return;
    const body = box.querySelector('.qimg-body');
    if (!body) return;
    const open = body.hidden;
    body.hidden = !open;
    box.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    const act = btn.querySelector('.qimg-action');
    if (act) act.textContent = open ? '收起' : '展开';
    if (IS_IOS && ink.active) requestAnimationFrame(() => { inkResize(); inkRedraw(); });
  }

  function visionStatusText(text, loading) {
    const st = $('#ocrStatus');
    if (!st) return;
    st.textContent = '';
    if (loading) {
      const sp = document.createElement('span');
      sp.className = 'spinner';
      st.appendChild(sp);
      st.appendChild(document.createTextNode(' '));
    }
    st.appendChild(document.createTextNode(String(text || '')));
  }
  function visionStatus(html) {
    const raw = String(html || '');
    const loading = /class=["']?spinner["']?/.test(raw);
    const plain = raw.replace(/<[^>]*>/g, '');
    visionStatusText(plain, loading);
  }

  function showPendingImage(blob) {
    const thumb = $('#ocrThumb');
    if (!thumb) return;
    if (pendingImageUrl) URL.revokeObjectURL(pendingImageUrl);
    pendingImageUrl = URL.createObjectURL(blob);
    $('#ocrImg').src = pendingImageUrl;
    thumb.style.display = 'block';
    const x = $('#btnOcrClear');
    if (x) x.style.display = '';
    updateJsonAttachHint();
  }

  function updateJsonAttachHint() {
    const box = $('#jsonImgHint');
    if (!box) return;
    const n = pendingPages.length || (pendingImage ? 1 : 0);
    if (n) {
      box.classList.add('on');
      box.textContent = `已配原图 ${n} 张（未调用 API）：点「导入并保存」会把图和题一起存进错题本；本次导入的多道题共用这组图。`;
    } else {
      box.classList.remove('on');
      box.textContent = '未配原图：粘 JSON 导入只存文字；需要保留表格/材料页时，先点「配原图（不调 API）」。';
    }
  }

  // 只保留原图、不调用 AI：给「粘贴 JSON」导入配表格页/材料页
  async function attachImageOnly(files) {
    const picked = Array.from(files || []).filter((f) => !f.type || /^image\//.test(f.type));
    if (!picked.length) { toast('没有选到图片'); return; }
    if (attachImageBusy || visionBusy) { toast('正在处理图片或识题，稍等一下'); return; }
    if (editingId) { toast('正在编辑已有题目，先点「取消」退出编辑再配图导入 JSON'); return; }
    if (visionQuestions.length && visionSaved.some((v) => !v)) {
      if (!window.confirm('还有没保存的 AI 识题，重新配图会丢掉它们。继续？')) return;
    }
    attachImageBusy = true;
    const btnB = $('#btnJsonImg');
    if (btnB) btnB.disabled = true;
    try {
      resetVisionState();
      clearPendingImage();
      resetPageState();
      visionStatus('<span class="spinner"></span> 正在处理原图…');
      const blobs = [];
      let failed = 0;
      for (const f of picked) {
        try {
          const { img, url } = await loadImg(f);
          try {
            const rect = { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
            blobs.push(await cropToBlob(img, rect, 1800, 0.86));
          } finally {
            URL.revokeObjectURL(url);
          }
        } catch (e) {
          failed += 1;
        }
      }
      if (!blobs.length) {
        visionStatus('图片没读出来：HEIC 等格式先在相册里另存为 JPG/PNG 再选。');
        updateJsonAttachHint();
        toast('图片读不出来');
        return;
      }
      pendingPages = blobs.slice();
      let preview = blobs[0];
      if (blobs.length > 1) {
        try { preview = await stitchBlobs(blobs); } catch (e) { preview = blobs[0]; }
      }
      pendingImage = preview;
      pageKey = newPageKey();
      pageImageSaved = false;
      showPendingImage(preview);
      const skippedTxt = failed ? `（有 ${failed} 张没读出来，已跳过）` : '';
      visionStatus(`已配原图 ${blobs.length} 张（未调用 API）${skippedTxt}。把整理好的 JSON 粘到下方「粘贴 JSON」里，点「导入并保存」，图片会一起存进错题本。`);
      const det = $('#jsonPaste') && $('#jsonPaste').closest('details');
      if (det) det.open = true;
      updateJsonAttachHint();
      toast(`已配原图 ${blobs.length} 张，粘贴 JSON 后导入即可`);
    } finally {
      attachImageBusy = false;
      if (btnB) btnB.disabled = false;
    }
  }

  async function showEditImage(q) {
    const key = (q.page_keys && q.page_keys[0]) || q.page_key;
    if (!key) return;
    const token = ++editPreviewToken;
    try {
      const blob = await DB.getImage(key);
      if (!blob || token !== editPreviewToken || editingId !== q.id || pendingImage) return;
      if (pendingImageUrl) URL.revokeObjectURL(pendingImageUrl);
      pendingImageUrl = URL.createObjectURL(blob);
      $('#ocrImg').src = pendingImageUrl;
      const thumb = $('#ocrThumb');
      if (thumb) thumb.style.display = 'block';
      const x = $('#btnOcrClear');
      if (x) x.style.display = 'none';
    } catch (e) { /* 原图读不出来不影响改文字 */ }
  }

  function clearPendingImage() {
    editPreviewToken += 1;
    pendingImage = null;
    pendingPages = [];
    if (pendingImageUrl) {
      URL.revokeObjectURL(pendingImageUrl);
      pendingImageUrl = '';
    }
    const thumb = $('#ocrThumb');
    if (thumb) thumb.style.display = 'none';
    const img = $('#ocrImg');
    if (img) img.removeAttribute('src');
    updateJsonAttachHint();
  }

  function resetPageState() {
    pageKey = '';
    pageImageSaved = false;
  }

  function resetVisionState() {
    visionFiles = [];
    visionBlobs = [];
    visionQuestions = [];
    visionSaved = [];
    visionIdx = 0;
    visionTotal = 0;
    visionBusy = false;
    visionQueueMode = false;
    visionLastBlobs = [];
    shotAwaiting = false;
    shotCollectPromise = null;
    showShotBar(false);
    const bar = $('#visionBar');
    if (bar) bar.hidden = true;
    showVisionRetry(false);
  }

  function showShotBar(show) {
    const bar = $('#shotBar');
    if (!bar) return;
    bar.hidden = !show;
    if (!show) return;
    const n = visionBlobs.length;
    const t = $('#shotBarText');
    if (t) t.textContent = visionQueueMode
      ? `已拍好 ${n} 张。可继续拍下一页，或点「存图等精讲」直接同步云端。`
      : `已拍好 ${n} 张，还没识别。可以接着拍下一页（会按顺序拼在一起），也可以现在开始识别。`;
    const goBtn = $('#btnShotGo');
    if (goBtn) goBtn.hidden = !!visionQueueMode;
    const qBtn = $('#btnShotQueueAI');
    if (qBtn) {
      qBtn.classList.toggle('primary', !!visionQueueMode);
      qBtn.classList.toggle('ghost', !visionQueueMode);
      qBtn.textContent = visionQueueMode ? `存图等精讲（${n} 张）` : '存图等精讲';
    }
    const again = $('#btnShotAgain');
    if (again) again.disabled = n >= 8;
  }

  function showVisionRetry(show, text) {
    const box = $('#visionRetry');
    if (!box) return;
    box.hidden = !show;
    if (text) {
      const t = $('#visionRetryText');
      if (t) t.textContent = text;
    }
    const btn = $('#btnRetryVision');
    if (btn) {
      btn.textContent = '重试识题';
      btn.disabled = !!visionBusy;
    }
  }

  function setVisionRetryBusy(busy) {
    const btn = $('#btnRetryVision');
    if (!btn) return;
    btn.disabled = !!busy;
    btn.textContent = busy ? '重试中…' : '重试识题';
  }

  function loadImg(fileOrBlob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(fileOrBlob);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读不出来，HEIC 先在相册里另存为 JPG/PNG')); };
      img.src = url;
    });
  }

  function canvasJpeg(cv, q) {
    return new Promise((resolve, reject) => {
      cv.toBlob((b) => (b ? resolve(b) : reject(new Error('图片压缩失败'))), 'image/jpeg', q || 0.82);
    });
  }

  async function cropToBlob(img, rect, maxSide, q) {
    const k = Math.min(1, (maxSide || 1800) / Math.max(rect.sw, rect.sh));
    const w = Math.max(1, Math.round(rect.sw * k));
    const h = Math.max(1, Math.round(rect.sh * k));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, w, h);
    return canvasJpeg(cv, q || 0.84);
  }

  async function stitchBlobs(blobs) {
    const imgs = [];
    for (const b of blobs) {
      try { imgs.push(await loadImg(b)); } catch (e) { /* 跳过坏图 */ }
    }
    if (!imgs.length) throw new Error('没有可用的页面图片');
    const W = Math.min(1500, Math.max.apply(null, imgs.map((x) => x.img.naturalWidth)));
    const gap = 18;
    const sizes = imgs.map((x) => {
      const k = W / x.img.naturalWidth;
      return { w: W, h: Math.max(1, Math.round(x.img.naturalHeight * k)) };
    });
    const H = sizes.reduce((s, x) => s + x.h, 0) + gap * (sizes.length - 1);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    let y = 0;
    sizes.forEach((s, i) => {
      ctx.drawImage(imgs[i].img, 0, y, s.w, s.h);
      y += s.h + gap;
    });
    imgs.forEach((x) => URL.revokeObjectURL(x.url));
    return canvasJpeg(cv, 0.86);
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('图片读取失败'));
      fr.readAsDataURL(blob);
    });
  }

  async function apiImage(blob) {
    const { img, url } = await loadImg(blob);
    try {
      const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.naturalWidth * k));
      cv.height = Math.max(1, Math.round(img.naturalHeight * k));
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      const out = await canvasJpeg(cv, 0.84);
      return await blobToDataUrl(out);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /* ---------- 框选（沿用部署版触屏与自动裁边修复） ---------- */
  const crop = { file: null, url: '', img: null, box: null, frameW: 0, frameH: 0, drag: null, active: false, ready: false, count: 0, total: 0 };

  function drawCropBox() {
    const b = crop.box;
    if (!b) return;
    const el = $('#cropBox');
    el.style.left = b.x + 'px';
    el.style.top = b.y + 'px';
    el.style.width = b.w + 'px';
    el.style.height = b.h + 'px';
  }

  function fitCropFrame() {
    const stage = $('.crop-stage');
    const frame = $('#cropFrame');
    const img = $('#cropImg');
    const iw = img.naturalWidth || 1;
    const ih = img.naturalHeight || 1;
    const availW = Math.max(80, (stage.clientWidth || 0) - 40);
    const availH = Math.max(80, (stage.clientHeight || 0) - 40);
    const k = Math.min(availW / iw, availH / ih);
    const w = Math.max(40, Math.round(iw * k));
    const h = Math.max(40, Math.round(ih * k));
    frame.style.width = w + 'px';
    frame.style.height = h + 'px';
    crop.frameW = w;
    crop.frameH = h;
  }

  function otsuThreshold(d) {
    const hist = new Array(256).fill(0);
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, Math.round(d[i])));
      hist[v]++;
    }
    const total = d.length / 4;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let wB = 0, sumB = 0, best = -1, threshold = 127;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; threshold = t; }
    }
    return threshold;
  }

  // 截屏常带状态栏和底部导航：按“墨迹最密的一段”自动框题干，判断不确定就保留整张
  function autoCropBox(img) {
    const whole = { x: 0, y: 0, w: crop.frameW, h: crop.frameH };
    try {
      const W = 220;
      const H = Math.max(48, Math.round(W * (img.naturalHeight || 1) / (img.naturalWidth || 1)));
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0, W, H);
      const d = ctx.getImageData(0, 0, W, H).data;
      const g = new Float32Array(W * H);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) g[p] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      const thr = otsuThreshold(d);
      let dark = 0;
      for (let p = 0; p < g.length; p++) if (g[p] <= thr) dark++;
      const inkIsDark = dark <= g.length / 2;
      const rowInk = new Float32Array(H);
      for (let y = 0; y < H; y++) {
        let c = 0;
        for (let x = 0; x < W; x++) {
          const v = g[y * W + x];
          if (inkIsDark ? v <= thr : v > thr) c++;
        }
        rowInk[y] = c;
      }
      const dense = Math.max(2, W * 0.025);
      const bands = [];
      let s = -1;
      for (let y = 0; y <= H; y++) {
        const has = y < H && rowInk[y] >= dense;
        if (has && s < 0) s = y;
        if ((!has || y === H) && s >= 0) { bands.push([s, y]); s = -1; }
      }
      if (!bands.length) return whole;
      const thin = H * 0.03;
      let lo = 0;
      let hi = bands.length;
      while (lo < hi - 1 && (bands[lo][1] - bands[lo][0]) < thin && bands[lo][0] < H * 0.08) {
        if (bands[lo + 1][0] - bands[lo][1] < H * 0.012) break;
        lo++;
      }
      while (hi - 1 > lo && (bands[hi - 1][1] - bands[hi - 1][0]) < thin && bands[hi - 1][1] > H * 0.92) {
        if (bands[hi - 1][0] - bands[hi - 2][1] < H * 0.012) break;
        hi--;
      }
      if (hi <= lo) return whole;
      const merged = [];
      bands.slice(lo, hi).forEach((b) => {
        const last = merged[merged.length - 1];
        if (last && b[0] - last[1] <= Math.max(2, H * 0.04)) last[1] = b[1];
        else merged.push([b[0], b[1]]);
      });
      const padY = Math.max(2, Math.round(H * 0.02));
      const y0 = Math.max(0, merged[0][0] - padY);
      const y1 = Math.min(H, merged[merged.length - 1][1] + padY);
      const hPct = (y1 - y0) / H;
      if (hPct < 0.15 || hPct > 0.92) return whole;
      const ky = crop.frameH / H;
      const box = { x: 0, y: Math.round(y0 * ky), w: crop.frameW, h: Math.round((y1 - y0) * ky) };
      if (box.h < 56) return whole;
      return box;
    } catch (e) {
      return whole;
    }
  }

  function openCrop(file, count, total, shotMode) {
    crop.file = file;
    crop.active = true;
    crop.ready = false;
    crop.collected = false;
    crop.shotMode = !!shotMode;
    crop.count = count || 1;
    crop.total = total || 1;
    if (crop.url) URL.revokeObjectURL(crop.url);
    crop.url = URL.createObjectURL(file);
    const wrap = $('#cropWrap');
    wrap.classList.add('on');
    document.body.classList.add('cropping');
    const img = $('#cropImg');
    crop.img = img;
    img.src = crop.url;
    const okBtn = $('#cropOk');
    if (okBtn) okBtn.textContent = visionQueueMode ? '存图等精讲' : '识别这块';
    const allBtn = $('#cropAll');
    if (allBtn) allBtn.style.display = '';
    const tag = crop.total > 1 ? `第 ${crop.count}/${crop.total} 张 · ` : (crop.shotMode ? `第 ${crop.count} 张 · ` : '');
    $('#cropTip').textContent = tag + (visionQueueMode
      ? (crop.shotMode ? '拖四角改范围；好了点「存图等精讲」，还要拍就点「＋ 再拍一张」' : '拖四角改范围；框完后自动存图并同步云端')
      : (crop.shotMode
        ? '拖四角改范围；拍好了点「识别这块」，还要接着拍就点下面「＋ 再拍一张」'
        : '拖四角改范围，拖框内移动；这张框好后会继续下一张'));
    const moreBtn = $('#cropShotMore');
    if (moreBtn) {
      const canMore = crop.total <= 1 && !visionFiles.length;
      moreBtn.style.display = canMore ? '' : 'none';
      moreBtn.disabled = visionBlobs.length >= 8;
      moreBtn.textContent = visionBlobs.length >= 8 ? '最多连拍 8 张' : `＋ 再拍一张，接着拼在后面（这是第 ${crop.count} 张）`;
    }
    const boot = () => {
      requestAnimationFrame(() => {
        if (!crop.active) return;
        fitCropFrame();
        if (!crop.frameW || !crop.frameH) { setTimeout(boot, 80); return; }
        crop.box = autoCropBox(img);
        crop.ready = true;
        drawCropBox();
      });
    };
    img.onerror = () => {
      const no = crop.count;
      if (visionFiles.length) {
        const n = visionTotal - visionFiles.length + 1;
        toast(`第 ${no} 张读不出来，已跳过，继续第 ${n}/${visionTotal} 张`);
        openCrop(visionFiles.shift(), n, visionTotal);
        return;
      }
      closeCrop();
      const joined = crop.total > 1 || crop.shotMode;
      if (visionBlobs.length) {
        shotAwaiting = false;
        showShotBar(true);
        visionStatus(`新拍的这张读不出来，已拍好的 ${visionBlobs.length} 张还在，可以再拍一次或点「开始识别」。`);
      }
      toast(joined ? `第 ${no} 张读不出来：HEIC 等格式先在相册里另存为 PNG/JPG 再选` : '这张图读不出来：HEIC 等格式先在相册里另存为 PNG/JPG 再选');
    };
    if (img.decode) img.decode().then(boot).catch(boot);
    else img.onload = boot;
  }

  function closeCrop() {
    crop.active = false;
    crop.ready = false;
    crop.drag = null;
    $('#cropWrap').classList.remove('on');
    document.body.classList.remove('cropping');
    $('#cropTip').textContent = '拖动四角改范围，拖框内移动；框外的状态栏和导航不会进识别';
  }

  async function collectCropBlob(all) {
    if (!crop.active || !crop.ready || visionBusy) return false;
    const img = crop.img;
    const b = all ? { x: 0, y: 0, w: crop.frameW, h: crop.frameH } : crop.box;
    const kx = (img.naturalWidth || 1) / (crop.frameW || 1);
    const ky = (img.naturalHeight || 1) / (crop.frameH || 1);
    const rect = {
      sx: Math.max(0, Math.round(b.x * kx)),
      sy: Math.max(0, Math.round(b.y * ky)),
      sw: Math.max(1, Math.round(b.w * kx)),
      sh: Math.max(1, Math.round(b.h * ky))
    };
    try {
      const blob = await cropToBlob(img, rect, 1800, 0.84);
      visionBlobs.push(blob);
      return true;
    } catch (e) {
      toast('裁剪失败：' + String(e.message || e).slice(0, 80));
      return false;
    }
  }

  async function cropAndRecognize(all) {
    if (!crop.active || !crop.ready || visionBusy) return;
    if (crop.collected) {
      // 这张已经收进连拍队列了，直接开始识别全部已拍页面
      shotAwaiting = false;
      showShotBar(false);
      closeCrop();
      await finishVisionCrops();
      return;
    }
    const ok = await collectCropBlob(all);
    if (!ok) return;
    closeCrop();
    if (visionFiles.length) {
      const n = visionTotal - visionFiles.length + 1;
      openCrop(visionFiles.shift(), n, visionTotal);
      return;
    }
    shotAwaiting = false;
    showShotBar(false);
    await finishVisionCrops();
  }

  // 连拍：收下当前这张，同时立刻再开相机；框选浮层一直留着，不闪回题目页，直到点「开始识别」
  function shootAnotherPage() {
    if (!crop.active || !crop.ready || visionBusy) return;
    if (crop.collected || shotCollectPromise) {
      if (visionBlobs.length >= 8) { toast('最多连拍 8 张，先开始识别吧'); return; }
      shotAwaiting = true;
      $('#fileCam').click();
      return;
    }
    if (visionBlobs.length >= 8) { toast('最多连拍 8 张，先开始识别吧'); return; }
    // 必须在点击手势里同步唤起相机：放在 await 之后 iOS 会拦截 file input 的 click
    shotAwaiting = true;
    $('#fileCam').click();
    shotCollectPromise = collectCropBlob(false).then((ok) => {
      if (!ok) return;
      crop.collected = true;
      const n = visionBlobs.length;
      const tip = $('#cropTip');
      if (tip) tip.textContent = visionQueueMode
        ? `已收好 ${n} 张。接着拍下一页会自动接在后面；不拍了就点「存图等精讲」。`
        : `已收好 ${n} 张。接着拍下一页会自动接在后面；不拍了就点「开始识别」。`;
      const okBtn = $('#cropOk');
      if (okBtn) okBtn.textContent = visionQueueMode ? `存图等精讲（${n} 张）` : `开始识别（${n} 张）`;
      const allBtn = $('#cropAll');
      if (allBtn) allBtn.style.display = 'none';
      const moreBtn = $('#cropShotMore');
      if (moreBtn) {
        moreBtn.disabled = n >= 8;
        moreBtn.textContent = n >= 8 ? '最多连拍 8 张，点「开始识别」' : `＋ 继续拍下一张（已拍好 ${n} 张）`;
      }
      visionStatus(`已拍好 ${n} 张。接着拍下一页会自动接在后面，全部拍完点「开始识别」。`);
    }).catch(() => {});
  }

  function shootNextFromBar() {
    if (visionBusy || attachImageBusy || visionPicking) return;
    if (visionBlobs.length >= 8) { toast('最多连拍 8 张，先开始识别吧'); return; }
    shotAwaiting = true;
    $('#fileCam').click();
  }

  async function startPausedShots() {
    if (visionBusy || attachImageBusy || visionPicking) return;
    if (!visionBlobs.length) { toast('还没有拍照片'); return; }
    shotAwaiting = false;
    showShotBar(false);
    visionStatus(`<span class="spinner"></span> 共 ${visionBlobs.length} 张，正在拼接并读题…`);
    await finishVisionCrops();
  }

  function dropPausedShots() {
    if (visionBusy) return;
    shotAwaiting = false;
    visionBlobs = [];
    showShotBar(false);
    visionStatus('已放弃这次连拍，可以重新拍照或从相册选图。');
    toast('已放弃连拍');
  }

  function wireCrop() {
    const box = $('#cropBox');
    box.addEventListener('pointerdown', (e) => {
      if (!crop.active || !crop.ready) return;
      let mode = e.target.getAttribute && e.target.getAttribute('data-h');
      if (!mode) {
        const r = box.getBoundingClientRect();
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        const T = 36;
        const L = px <= T, R = px >= r.width - T, Tp = py <= T, B = py >= r.height - T;
        if (L && Tp) mode = 'tl';
        else if (R && Tp) mode = 'tr';
        else if (L && B) mode = 'bl';
        else if (R && B) mode = 'br';
        else mode = 'move';
        const nL = px < 0, nR = px > r.width, nT = py < 0, nB = py > r.height;
        if ((nL || nR || nT || nB) && mode === 'move') return;
      }
      crop.drag = { mode, x0: e.clientX, y0: e.clientY, box0: { ...crop.box }, id: e.pointerId };
      if (e.target.setPointerCapture) { try { e.target.setPointerCapture(e.pointerId); } catch (err) {} }
      e.preventDefault();
    });
    const move = (e) => {
      if (!crop.drag || e.pointerId !== crop.drag.id) return;
      const d = crop.drag;
      const dx = e.clientX - d.x0;
      const dy = e.clientY - d.y0;
      const b = { ...d.box0 };
      const min = 36;
      if (d.mode === 'move') {
        b.x = clamp(b.x + dx, 0, crop.frameW - b.w);
        b.y = clamp(b.y + dy, 0, crop.frameH - b.h);
      } else {
        if (d.mode.includes('l')) {
          const nx = clamp(b.x + dx, 0, b.x + b.w - min);
          b.w += b.x - nx;
          b.x = nx;
        }
        if (d.mode.includes('r')) b.w = clamp(b.w + dx, min, crop.frameW - b.x);
        if (d.mode.includes('t')) {
          const ny = clamp(b.y + dy, 0, b.y + b.h - min);
          b.h += b.y - ny;
          b.y = ny;
        }
        if (d.mode.includes('b')) b.h = clamp(b.h + dy, min, crop.frameH - b.y);
      }
      crop.box = b;
      drawCropBox();
      e.preventDefault();
    };
    const end = () => { crop.drag = null; };
    document.addEventListener('pointermove', move, { passive: false });
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);

    const refit = () => {
      if (!crop.active || !crop.ready) return;
      const ow = crop.frameW || 1;
      const oh = crop.frameH || 1;
      const b = crop.box;
      fitCropFrame();
      const kx = crop.frameW / ow;
      const ky = crop.frameH / oh;
      crop.box = {
        x: clamp(b.x * kx, 0, crop.frameW - 8),
        y: clamp(b.y * ky, 0, crop.frameH - 8),
        w: clamp(b.w * kx, 24, crop.frameW),
        h: clamp(b.h * ky, 24, crop.frameH)
      };
      drawCropBox();
    };
    window.addEventListener('resize', refit);
    window.addEventListener('orientationchange', () => setTimeout(refit, 260));

    $('#cropOk').addEventListener('click', () => cropAndRecognize(false));
    $('#cropAll').addEventListener('click', () => cropAndRecognize(true));
    $('#cropShotMore').addEventListener('click', () => { shootAnotherPage(); });
    const cancelCrop = () => {
      const hadBlobs = visionBlobs.length > 0;
      const wasMulti = crop.total > 1 || !!crop.shotMode;
      closeCrop();
      shotAwaiting = false;
      shotCollectPromise = null;
      crop.collected = false;
      if (hadBlobs && !visionBusy) {
        showShotBar(true);
        visionStatus(`已有 ${visionBlobs.length} 张图，可以接着拍下一页，或点「开始识别」。`);
      } else if (wasMulti) {
        visionStatus('已取消这次选图，可以重新拍照或从相册选图。');
      }
    };
    $('#cropCancel').addEventListener('click', cancelCrop);
  }

  /* ---------- 多图 → AI 拆题 ---------- */
  // iOS 相册选多张时，input 一清空 File 引用可能失效：选完立刻把字节读进内存副本，再去清 input
  let visionPicking = false;
  async function snapshotPickedFiles(files) {
    const list = Array.from(files || []).filter((f) => !f.type || /^image\//.test(f.type));
    const out = [];
    for (const f of list) {
      try {
        if (f.arrayBuffer) {
          const buf = await f.arrayBuffer();
          out.push(new File([buf], f.name || ('img-' + (out.length + 1) + '.jpg'), { type: f.type || 'image/jpeg' }));
        } else {
          out.push(f);
        }
      } catch (e) {
        out.push(f);
      }
    }
    return out;
  }

  async function handlePickedFiles(input, kind) {
    if (visionPicking) return;
    const files = Array.from(input.files || []);
    if (!files.length) return;
    visionPicking = true;
    try {
      const copied = await snapshotPickedFiles(files);
      input.value = '';
      if (!copied.length) { toast('没有选到图片'); return; }
      if (kind === 'attach') { await attachImageOnly(copied); return; }
      if (shotAwaiting) {
        // 连拍：先等上一张框选画面收好，再把新拍的这张接在后面继续框选（保持原有 visionQueueMode）
        shotAwaiting = false;
        if (shotCollectPromise) { try { await shotCollectPromise; } catch (e) {} shotCollectPromise = null; }
        showShotBar(false);
        visionTotal = visionBlobs.length + 1;
        openCrop(copied[0], visionBlobs.length + 1, 0, true);
        return;
      }
      const effectiveKind = (kind === 'queueAI' || pickRoute === 'queueAI') ? 'queueAI' : 'vision';
      if (effectiveKind === 'queueAI') { startQueueAI(copied); return; }
      startVision(copied);
    } finally {
      visionPicking = false;
    }
  }

  function startVision(files) {
    const picked = Array.from(files || []).filter((f) => !f.type || /^image\//.test(f.type));
    if (!picked.length) return;
    if (editingId && !window.confirm('当前正在编辑一道已有题目：这次识别的结果会覆盖本题内容。\n要新增一题，请先点「取消」退出编辑。继续替换？')) return;
    resetVisionState();
    clearPendingImage();
    resetPageState();
    visionTotal = picked.length;
    visionFiles = picked.slice(1);
    visionStatus(picked.length > 1
      ? `共 ${picked.length} 张：逐张框选，框完一起交给 DeepSeek 拆题（跨页题也能接上）。`
      : '框住题干和选项，交给 DeepSeek 识题并解析。');
    openCrop(picked[0], 1, visionTotal);
  }

  function startQueueAI(files) {
    const picked = Array.from(files || []).filter((f) => !f.type || /^image\//.test(f.type));
    if (!picked.length) return;
    if (editingId && !window.confirm('当前正在编辑一道题目，要退出编辑并新建「待AI精讲」原图吗？')) return;
    resetVisionState();
    clearPendingImage();
    resetPageState();
    visionQueueMode = true;
    visionTotal = picked.length;
    visionFiles = picked.slice(1);
    visionStatus(picked.length > 1
      ? `共 ${picked.length} 张：逐张框选后自动存图并同步云端，回电脑叫我批量精讲。`
      : '框住题目后自动存图并同步云端，回电脑叫我批量精讲（免 API）。');
    openCrop(picked[0], 1, visionTotal);
  }

  async function savePendingTextForExternalAI(text, userAns) {
    const clean = String(text || '').trim();
    if (!clean) { toast('请先粘贴题目文字'); return false; }
    const ua = String(userAns || '').trim().toUpperCase();
    try {
      const nextSeq = Math.max(Number(state.idx.meta && state.idx.meta.last_seq) || 0, L.maxSeqOf(state.idx.questions)) + 1;
      const daySeq = L.nextDailySeq(state.idx.questions, state.today);
      const body = clean + (ua ? `\n【我的答案】${ua}` : '');
      const rec = L.makeRecord({
        module: state.module || '未分类',
        question_type: '待AI精讲',
        question_text: body,
        user_answer: ua || null,
        correct_answer: '',
        tags: ['待AI精讲'],
        error_reason: '未说明'
      }, { today: state.today, seq: nextSeq, daySeq });
      rec.next_review = state.today;
      state.idx.meta = state.idx.meta || {};
      state.idx.meta.last_seq = nextSeq;
      state.idx.questions.push(rec);
      await persist();
      if (CLOUD && CLOUD.getCfg && CLOUD.getCfg().space) {
        try { CLOUD.schedulePush(); } catch (e) { /* ignore */ }
      }
      renderToday(); renderList(); renderStats(); renderNav(); renderTop();
      const hasCloud = !!(CLOUD && CLOUD.getCfg && CLOUD.getCfg().space);
      visionStatus(hasCloud
        ? '已存文字题入「待AI精讲」并同步云端，回到电脑叫 Gemini / 豆包处理即可。'
        : '已存文字题入「待AI精讲」。请先在「设置 → 云端同步」填空间码以便电脑拉取。');
      toast(hasCloud ? '已存待精讲，正在同步云端' : '已存待精讲（未填空间码）');
      return true;
    } catch (e) {
      toast('保存失败：' + String((e && e.message) || e).slice(0, 80));
      return false;
    }
  }

  function openQueueTextSheet() {
    let pickedUA = '';
    openSheet(`
      <div class="sheet-head"><div class="t">粘贴文字题 · 用 Gemini 讲</div><button class="x" id="sx" data-close>✕</button></div>
      <div class="field" style="margin-top:6px">
        <label>题目文字（题干和选项整段贴进来）</label>
        <textarea class="textarea" id="qaiText" style="min-height:150px" placeholder="在这里粘贴从刷题软件或网页复制的题目…"></textarea>
      </div>
      <div class="field" style="margin-top:10px">
        <label>我的答案（可选）</label>
        <div class="seg" id="qaiUserAns">
          <button type="button" data-ua="A">A</button>
          <button type="button" data-ua="B">B</button>
          <button type="button" data-ua="C">C</button>
          <button type="button" data-ua="D">D</button>
        </div>
      </div>
      <div class="btn-row" style="margin-top:10px">
        <button class="btn ghost" id="qaiClip" type="button">从剪贴板读</button>
        <button class="btn primary" id="qaiSave" type="button">存入待精讲</button>
      </div>
      <div class="hint" style="margin-top:8px">免 API 同步到云端，电脑上叫 Gemini 或豆包即可拉取精讲。</div>
    `);
    const uaBox = $('#qaiUserAns');
    if (uaBox) {
      uaBox.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-ua]');
        if (!b) return;
        const v = b.dataset.ua;
        pickedUA = (pickedUA === v) ? '' : v;
        $$('button[data-ua]', uaBox).forEach((x) => x.classList.toggle('on', x.dataset.ua === pickedUA));
      });
    }
    const clipBtn = $('#qaiClip');
    if (clipBtn) {
      clipBtn.addEventListener('click', async () => {
        try {
          const t = await navigator.clipboard.readText();
          if (t && $('#qaiText')) { $('#qaiText').value = t; toast('已粘贴剪贴板内容'); }
          else toast('剪贴板里没有文字');
        } catch (e) { toast('读取剪贴板失败，请长按输入框手动粘贴'); }
      });
    }
    const saveBtn = $('#qaiSave');
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        const txt = $('#qaiText') ? $('#qaiText').value : '';
        if (!txt.trim()) { toast('请先粘贴题目文字'); return; }
        saveBtn.disabled = true;
        saveBtn.textContent = '保存中…';
        const ok = await savePendingTextForExternalAI(txt, pickedUA);
        if (ok) closeSheet();
        else { saveBtn.disabled = false; saveBtn.textContent = '存入待精讲'; }
      });
    }
    setTimeout(() => { if ($('#qaiText')) $('#qaiText').focus(); }, 180);
  }

  function openInputModeSheet(mode) {
    const isGemini = mode === 'queueAI';
    const title = isGemini ? '用 Gemini 讲' : '用 API 讲';
    const camSub = isGemini ? '支持多页连拍与框选，存云端等精讲' : '支持多页连拍与框选，即时拆题';
    const albSub = isGemini ? '支持一次多选，逐张框选后存云端' : '支持一次多选，逐张框选后即时拆题';
    const txtSub = isGemini ? '直接扔进待精讲队列，免截图' : '展开表单粘贴题干后点「AI 讲解并填表」';
    openSheet(`
      <div class="sheet-head"><div class="t">${esc(title)}</div><button class="x" id="sx" data-close>✕</button></div>
      <div class="sheet-act-list">
        <button class="sheet-act" id="imCam" type="button">
          <span class="sheet-act-t">拍照</span>
          <span class="sheet-act-s">${esc(camSub)}</span>
        </button>
        <button class="sheet-act" id="imAlbum" type="button">
          <span class="sheet-act-t">从相册选图</span>
          <span class="sheet-act-s">${esc(albSub)}</span>
        </button>
        <button class="sheet-act" id="imText" type="button">
          <span class="sheet-act-t">粘贴文字</span>
          <span class="sheet-act-s">${esc(txtSub)}</span>
        </button>
      </div>
      <button class="btn block ghost" id="imCancel" type="button" style="margin-top:10px">取消</button>
    `);
    const guardBusy = () => {
      if (isGemini && editingId) { toast('正在编辑已有题目，先点「取消」退出编辑'); return true; }
      if (visionBusy || attachImageBusy) { toast('正在处理图片，稍等一下'); return true; }
      return false;
    };
    $('#imCam').addEventListener('click', () => {
      if (guardBusy()) return;
      pickRoute = mode;
      shotAwaiting = false;
      closeSheet();
      $('#fileCam').click();
    });
    $('#imAlbum').addEventListener('click', () => {
      if (guardBusy()) return;
      pickRoute = mode;
      shotAwaiting = false;
      closeSheet();
      $('#fileAlbum').click();
    });
    $('#imText').addEventListener('click', () => {
      if (isGemini) {
        if (editingId) { toast('正在编辑已有题目，先点「取消」退出编辑'); return; }
        openQueueTextSheet();
      } else {
        closeSheet();
        setManualFormOpen(true);
        setTimeout(() => {
          const ft = $('#fText');
          if (ft) { ft.scrollIntoView({ behavior: 'smooth', block: 'center' }); ft.focus(); }
        }, 120);
        toast('粘贴题干后点下方「AI 讲解并填表」');
      }
    });
    $('#imCancel').addEventListener('click', closeSheet);
  }

  async function savePendingForExternalAI(blobs) {
    const list = (blobs || []).slice().filter(Boolean);
    if (!list.length) { toast('没有可保存的图片'); return; }
    visionBusy = true;
    showShotBar(false);
    showVisionRetry(false);
    try {
      const datePart = String(state.today || L.todayStr()).replace(/-/g, '');
      const rand = Math.random().toString(36).slice(2, 8);
      const keys = [];
      for (let i = 0; i < list.length; i++) {
        const k = `qai-${datePart}-${rand}-${i + 1}`;
        await DB.saveImage(k, list[i]);
        keys.push(k);
      }
      const nextSeq = Math.max(Number(state.idx.meta && state.idx.meta.last_seq) || 0, L.maxSeqOf(state.idx.questions)) + 1;
      const daySeq = L.nextDailySeq(state.idx.questions, state.today);
      const rec = L.makeRecord({
        module: state.module || '未分类',
        question_type: '待AI精讲',
        question_text: '（已拍原图，等待 AI 看图精讲拆题）',
        correct_answer: '',
        tags: ['待AI精讲'],
        page_key: keys[0],
        page_keys: keys,
        error_reason: '未说明'
      }, { today: state.today, seq: nextSeq, daySeq });
      rec.next_review = state.today;
      state.idx.meta = state.idx.meta || {};
      state.idx.meta.last_seq = nextSeq;
      state.idx.questions.push(rec);
      await persist();
      if (CLOUD && CLOUD.getCfg && CLOUD.getCfg().space) {
        try { CLOUD.schedulePush(); } catch (e) { /* ignore */ }
      }
      clearPendingImage();
      resetPageState();
      resetVisionState();
      renderToday(); renderList(); renderStats(); renderNav(); renderTop();
      const hasCloud = !!(CLOUD && CLOUD.getCfg && CLOUD.getCfg().space);
      visionStatus(hasCloud
        ? '已存图入「待AI精讲」并同步云端，回到电脑叫我处理即可。'
        : '已存图入「待AI精讲」。请先在「设置 → 云端同步」填空间码以便电脑拉取。');
      toast(hasCloud ? '已存图等 AI 精讲，正在同步云端' : '已存图入「待AI精讲」（未填空间码）');
    } catch (e) {
      toast('存图失败：' + String((e && e.message) || e).slice(0, 80));
    } finally {
      visionBusy = false;
      visionBlobs = [];
      visionQueueMode = false;
    }
  }

  async function finishVisionCrops() {
    visionBusy = true;
    shotAwaiting = false;
    shotCollectPromise = null;
    showShotBar(false);
    showVisionRetry(false);
    if (visionQueueMode) {
      await savePendingForExternalAI(visionBlobs);
      return;
    }
    visionLastBlobs = visionBlobs.slice();
    try {
      pendingPages = visionBlobs.slice();
      const stitched = await stitchBlobs(visionBlobs);
      pendingImage = stitched;
      pageKey = newPageKey();
      pageImageSaved = false;
      showPendingImage(stitched);
      visionStatus('<span class="spinner"></span> 页面已拼好，DeepSeek 正在读题…');
      const qs = await analyzeVision(visionBlobs);
      startVisionReview(qs);
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 140);
      visionStatus('AI 识题失败：' + esc(msg) + '。图片已保留，点下方按钮重试。');
      showVisionRetry(true, '图片已保留，不用重新拍');
      toast('AI 识题失败：' + msg, '重试识题', () => retryVision());
    } finally {
      visionBusy = false;
      setVisionRetryBusy(false);
      visionBlobs = [];
    }
  }

  async function retryVision() {
    if (visionBusy) return;
    if (!visionLastBlobs.length) {
      showVisionRetry(false);
      toast('没有可重试的图片，请重新选图');
      return;
    }
    visionBusy = true;
    setVisionRetryBusy(true);
    visionStatus('<span class="spinner"></span> 正在重试…');
    try {
      if (!pendingImage) {
        pendingPages = visionLastBlobs.slice();
        const stitched = await stitchBlobs(visionLastBlobs);
        pendingImage = stitched;
        pageImageSaved = false;
        showPendingImage(stitched);
      }
      if (!pageKey) pageKey = newPageKey();
      const qs = await analyzeVision(visionLastBlobs);
      startVisionReview(qs);
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 140);
      visionStatus('AI 识题失败：' + esc(msg) + '。图片已保留，点下方按钮重试。');
      showVisionRetry(true, '还是没成功，图片还在');
      toast('还是失败：' + msg, '再试一次', () => retryVision());
    } finally {
      visionBusy = false;
      setVisionRetryBusy(false);
    }
  }

  async function analyzeVision(blobs) {
    const cfg = loadApi();
    if (!cfg.key) throw new Error('先在设置里填 DeepSeek API Key');
    const imgs = [];
    for (let i = 0; i < blobs.length; i++) {
      visionStatus(`<span class="spinner"></span> 正在压缩第 ${i + 1}/${blobs.length} 张…`);
      imgs.push(await apiImage(blobs[i]));
    }
    const parsed = await callVisionAI(imgs, cfg);
    return L.normalizeQuestions(parsed);
  }

  function startVisionReview(qs) {
    if (!qs || !qs.length) throw new Error('AI 没拆出题目，试试框得更准或分两张拍');
    showVisionRetry(false);
    qs = attachVisionSet(qs);
    // 图推只存不讲：清掉 AI 可能返回的讲解内容，只保留归档字段
    qs = qs.map((q) => {
      if (!isTuQ(q)) return q;
      const o = Object.assign({}, q, {
        explanation: '', method: '', speed_note: '', fix: '',
        error_reason: '未说明', error_chain: '', error_chain_note: ''
      });
      if (!String(o.question_text || '').trim()) o.question_text = '图形推理（见题目原图）';
      return o;
    });
    visionStatus(`AI 拆出 ${qs.length} 题，已自动填好题干、选项、解析和复盘表，逐题校对后保存。`);
    setManualFormOpen(true);
    if (qs.length === 1) {
      visionQuestions = [];
      visionSaved = [];
      visionIdx = 0;
      resetFields();
      fillForm(qs[0]);
      toast('AI 已填好 1 题，核对后点保存');
      return;
    }
    visionQuestions = qs;
    visionSaved = qs.map(() => false);
    visionIdx = 0;
    loadVisionQuestion(0);
    toast(`AI 拆出 ${qs.length} 题，逐题校对后保存`);
  }

  function stashVisionCurrent() {
    if (!visionQuestions.length) return;
    const q = visionQuestions[visionIdx];
    const now = gather();
    ['question_text', 'material', 'options', 'correct_answer', 'explanation', 'method', 'user_answer', 'error_reason', 'error_chain', 'error_chain_note', 'fix', 'speed_note', 'question_type', 'module', 'set_id', 'set_title', 'set_index', 'question_no'].forEach((k) => {
      if (now[k] !== undefined && now[k] !== '' && now[k] !== null) q[k] = now[k];
    });
  }

  function loadVisionQuestion(i) {
    if (!visionQuestions.length) return;
    stashVisionCurrent();
    visionIdx = clamp(i, 0, visionQuestions.length - 1);
    resetFields();
    fillForm(visionQuestions[visionIdx]);
    renderVisionBar();
    const card = $('#v-add .card');
    if (card && card.scrollIntoView) card.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function renderVisionBar() {
    const bar = $('#visionBar');
    if (!bar) return;
    if (!visionQuestions.length) { bar.hidden = true; return; }
    bar.hidden = false;
    const q = visionQuestions[visionIdx] || {};
    const done = visionSaved.filter(Boolean).length;
    $('#vbTitle').textContent = `第 ${visionIdx + 1}/${visionQuestions.length} 题`;
    $('#vbMeta').textContent = `${q.module || '未分类'} · ${q.question_type || '题型待补'} · 已存 ${done}`;
    $('#vbPrev').disabled = visionIdx <= 0;
    $('#vbNext').disabled = visionIdx >= visionQuestions.length - 1;
    $('#vbAll').textContent = `全部保存（${visionQuestions.length - done}）`;
  }

  function endVisionBatch(msg) {
    resetVisionState();
    resetFields();
    clearPendingImage();
    resetPageState();
    visionStatus('已全部存入错题本，原图和解析都保留了。');
    setTab('list');
    toast(msg || '已全部保存');
  }

  async function saveAllVision() {
    if (!visionQuestions.length) return;
    stashVisionCurrent();
    const todo = visionQuestions.map((q, i) => ({ q, i })).filter((x) => !visionSaved[x.i]);
    if (!todo.length) { endVisionBatch('没有待保存的题'); return; }
    const btn = $('#vbAll');
    if (btn) { btn.disabled = true; btn.textContent = '保存中…'; }
    let ok = 0;
    try {
      for (const x of todo) {
        try {
          await saveRecord(x.q, { silent: true });
          visionSaved[x.i] = true;
          ok++;
        } catch (e) {
          toast(`第 ${x.i + 1} 题没存上：${String(e.message || e).slice(0, 80)}`);
          break;
        }
      }
    } finally {
      if (btn) btn.disabled = false;
      renderVisionBar();
    }
    if (ok === todo.length) endVisionBatch(`已全部保存 ${visionQuestions.length} 题`);
    else { const left = visionSaved.filter((v) => !v).length; toast(`已存 ${ok} 题，还剩 ${left} 题`); renderVisionBar(); }
  }

  function visionMove(d) {
    if (!visionQuestions.length) return;
    loadVisionQuestion(visionIdx + d);
  }

  function visionExit() {
    if (!visionQuestions.length) return;
    const left = visionSaved.filter((v) => !v).length;
    if (left && !window.confirm(`还有 ${left} 题没保存，退出会丢掉未保存的题。确定退出？`)) return;
    resetVisionState();
    resetFields();
    clearPendingImage();
    resetPageState();
    visionStatus('已退出本次 AI 识题。');
    setManualFormOpen(false);
    setTab('list');
  }

  const isFigureQ = (q) => !!(q && (q.module === '图推' || /图形推理|空间重构|立体拼合|截面|三视图|展开图|六面体/.test(String(q.question_type || ''))));

  function cleanExplainForExport(text) {
    return String(text || '').replace(/\*\*([^*\n]+?)\*\*/g, '$1');
  }

  function renderInlineExp(rawLine) {
    return esc(rawLine).replace(/\*\*([^*\n]+?)\*\*/g, '<strong class="exp-b">$1</strong>');
  }

  function formatExpLinesHTML(bodyText) {
    const lines = String(bodyText || '').split(/\r?\n/);
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^(?:▸\s*)?3秒破题眼[：:]/.test(trimmed)) {
        out.push(`<div class="exp-callout eye">${renderInlineExp(trimmed)}</div>`);
      } else if (/^(?:▸\s*)?人话翻译[：:]/.test(trimmed)) {
        out.push(`<div class="exp-callout plain">${renderInlineExp(trimmed)}</div>`);
      } else if (/^(?:▸\s*老坑联动[：:]|⚠️)/.test(trimmed) || /老坑预警|答案存疑/.test(trimmed)) {
        out.push(`<div class="exp-callout warn">${renderInlineExp(trimmed)}</div>`);
      } else if (/^(?:[-•*]\s*)?✓/.test(trimmed)) {
        const clean = trimmed.replace(/^[-•*]\s*/, '');
        const m = clean.match(/^(✓\s*[A-D]?(?:\s*\[[^\]]+\])?)(.*)$/);
        if (m) {
          out.push(`<div class="exp-opt ok"><span class="exp-opt-mk">${esc(m[1])}</span>${renderInlineExp(m[2])}</div>`);
        } else {
          out.push(`<div class="exp-opt ok">${renderInlineExp(clean)}</div>`);
        }
      } else if (/^(?:[-•*]\s*)?✗/.test(trimmed)) {
        const clean = trimmed.replace(/^[-•*]\s*/, '');
        const m = clean.match(/^(✗\s*[A-D]?(?:\s*\[[^\]]+\])?)(.*)$/);
        if (m) {
          out.push(`<div class="exp-opt bad"><span class="exp-opt-mk">${esc(m[1])}</span>${renderInlineExp(m[2])}</div>`);
        } else {
          out.push(`<div class="exp-opt bad">${renderInlineExp(clean)}</div>`);
        }
      } else {
        out.push(`<div class="exp-line">${renderInlineExp(line)}</div>`);
      }
    }
    return out.join('');
  }

  function formatExplanationHTML(rawText, q) {
    const txt = String(rawText || '').trim();
    if (!txt) {
      return isFigureQ(q)
        ? '<div class="exp-empty-fig">图推题 · 只存原图与答案，不附文字解析</div>'
        : '<div class="exp-empty-fig">（无解析）</div>';
    }
    const re = /【(\d+)\s*([^】]+)】/g;
    const matches = [];
    let m;
    while ((m = re.exec(txt)) !== null) {
      matches.push({ idx: m.index, end: re.lastIndex, num: m[1], title: m[2].trim() });
    }
    if (!matches.length) {
      return `<div class="explain">${formatExpLinesHTML(txt)}</div>`;
    }
    const parts = [];
    const lead = txt.slice(0, matches[0].idx).trim();
    if (lead) parts.push(`<div class="exp-sec"><div class="exp-sec-bd">${formatExpLinesHTML(lead)}</div></div>`);
    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      const nextIdx = i + 1 < matches.length ? matches[i + 1].idx : txt.length;
      const body = txt.slice(cur.end, nextIdx).trim();
      if (!body && cur.num === '7') continue;
      parts.push(`<div class="exp-sec"><div class="exp-sec-hd"><span class="exp-sec-num">${esc(cur.num)}</span><span>${esc(cur.title)}</span></div><div class="exp-sec-bd">${formatExpLinesHTML(body)}</div></div>`);
    }
    return `<div class="explain-structured">${parts.join('')}</div>`;
  }

  /* ---------- AI ---------- */
  const SYS_PROMPT = `你是行测错题私教，服务对象是备考国考行政执法卷、福建省考和广东省考的考生。只处理行测（政治理论、言语理解、数量关系、判断推理、图推、资料分析、常识判断），申论题不处理。

【图推只存不讲】图形推理、空间重构、立体拼合、截面图、三视图、展开图、六面体等图推题：只做归档，不做讲解。照常返回 module（填"图推"）、question_type、question_text、options、correct_answer、user_answer、material 等归档字段（题干选项逐字照抄，不要编），但不要写讲解、规律或方法，explanation、method、speed_note、fix、error_chain、error_chain_note 一律返回空字符串，error_reason 返回「未说明」。不要因为图推而拒绝归档。

非图推题按「好懂 + 考公实战」六段式讲解（第7段留空，全文精炼450~750字，拒绝参考答案腔）：
【1 题型识别】模块 · 细分题型｜核心考点标签
【2 答案与结论】首行「选 X —— 一句话定论」；次行「▸ 3秒破题眼：…」；第三行「▸ 人话翻译：…」（用大白话一眼懂）
【3 推理与选项排雷】计算类写清公式、单位与速算；文字/逻辑/政治/常识类先极简切分脉络或论据→论点，再逐项列出「✓ X [切中核心]：…」「✗ Y [四字设坑标签]：毙命词」
【4 我的答案处理】判对错并点破诱饵词与分水岭（没作答写最高频诱饵项）
【5 方法与考场控时】资料分析首句标速算判定（「可快速定位」「不宜粗估，需直除或精算」「数据不足，待核验」）；给动作流、预计用时与是否值得做（超60秒说明考场先跳）
【6 易错点与复盘动作】「▸ 母题考点 / 口诀：…」与「▸ 下次固定动作：…」
【7 归档回执】（此处留空）

错因落四层：错误环节（定位/关系/词义/计算/策略 选一，并写清断在哪一步），错因（知识点不会/粗心/时间不够/概念混淆 选一），并给修正策略。不要把「不会」归成「粗心」。

错误环节的判据：定位＝没找准文段或数据在哪；关系＝找准了但没理清逻辑/数量关系（把比重当比重差、把同比当环比）；词义＝题干或选项里的词理解偏了（概念、主体、范围、语体）；计算＝思路对但算式/估算/单位出错；策略＝会做但选了错的做题方式（硬算、该放弃没放弃）。

答案以用户给的【正确答案（以此为准，不要改答案）】为准：用户消息里只要有这一项，correct_answer 字段就必须原样返回它，不得自行改成别的选项；如果你推演出的结论和它不同，也不许改答案，只在第 4 段加一句「⚠️ 答案存疑：按给定答案 X 讲解；独立推演为 Y」。

只输出一个 JSON 对象，不要解释、不要代码块围栏。字段：
{"module":"政治理论|言语理解|数量关系|判断推理|图推|资料分析|常识判断","question_type":"题型","material":"共用材料，没有就空字符串","question_text":"题干原文，逐字照抄","options":{"A":"","B":"","C":"","D":""},"tags":["知识点"],"user_answer":"A-D或null","correct_answer":"A-D","explanation":"六段式全文，第7段留空（图推题为空字符串）","method":"方法名（图推题为空字符串）","speed_note":"三选一或空（图推题为空字符串）","error_reason":"四选一（图推题为未说明）","error_chain":"五选一（图推题为空字符串）","error_chain_note":"断在哪一步，一句话，20字内（图推题为空字符串）","fix":"下次同类题的固定动作（图推题为空字符串）"}。

question_text 必填：题干和材料原文要完整照抄，不要写「见题目」，否则归档不了；有选项时一并放进 options。图推题同样要归档：题干照抄，纯图形题若图上没有文字则填「图形推理（见题目原图）」。`;

  function buildPrompt(raw) {
    const lines = ['请讲解下面这道题，并按约定只返回 JSON。', '', '【题干】' + (raw.question_text || '（未填，见选项）')];
    if (raw.material) lines.push('【共用材料】' + raw.material);
    if (raw.options) { lines.push('【选项】'); ABCD.forEach((k) => { if (raw.options[k]) lines.push(`${k}. ${raw.options[k]}`); }); }
    if (raw.correct_answer) lines.push(`【正确答案（以此为准，不要改答案）】${raw.correct_answer}`);
    if (raw.user_answer) lines.push(`【我的答案】${raw.user_answer}`);
    if (raw.module) lines.push(`【模块（可校正）】${raw.module}`);
    if (raw.question_type) lines.push(`【题型（可校正）】${raw.question_type}`);
    return lines.join('\n');
  }

  const CHAIN_PROMPT = `你是行测错题诊断员。只做一件事：判断这道题错在哪个环节，并说清断在哪一步。

错误环节（五选一）：
- 定位：没找准文段或数据在哪（找错句子、找错数据列、漏看条件）
- 关系：找准了但没理清逻辑/数量关系（把比重当比重差、把同比当环比、把充分当必要）
- 词义：题干或选项里的词理解偏了（概念、主体、范围、时态搞混）
- 计算：思路对但算式/估算/单位出错
- 策略：会做但选了错的做题方式（硬算、该放弃没放弃、时间分配失误）

要求：先看题干、选项和「我的答案」，按上面判据落一个环节；再写一句「断在哪一步」，要具体到动作，不要复述标签。参考文献：不要把「不会」判成「粗心」。

只输出一个 JSON 对象，不要解释、不要代码块围栏：
{"error_chain":"定位|关系|词义|计算|策略","error_chain_note":"断在哪一步，一句话，20字内","error_reason":"知识点不会|粗心|时间不够|概念混淆|未说明","fix":"下次同类题的固定动作，一句话"}`;

  const VISION_PROMPT = `你是行测错题私教，服务对象是备考国考行政执法卷、福建省考和广东省考的考生。你的任务是读用户拍的题目图片，把所有题目一次拆出来并逐题解析。

【必须拆全】
- 先数图里有几道题，再逐题输出；不要只做第一题。
- 资料分析常见“一篇材料 + 5 道小题”，必须输出 5 道；言语理解、判断推理的“一段材料 + 多道小题”也按题号拆开。
- 同一组题共用一份材料时，material 只在这一组的第一题填写完整原文，其余题 material 留空字符串；不要把材料重复塞进每道题的 question_text。
- 跨页的题：把两页内容按题号接起来，题干、选项、材料都不要漏。

【识图要求】
- 题干、选项、材料逐字照抄，数字、年份、单位、百分比、图表标题都要保留；表格用 Markdown 表格写进 material。
- 看不清的字用“□”占位，不要猜；图上没有的选项不要编。
- 图推题（图形推理、空间重构、立体拼合、截面图、三视图、展开图、六面体等）同样必须拆出来归档，不能跳过：只存不讲——照常照抄题干文字和选项、给出 correct_answer、填 module 和 question_type；纯图形题图上没有文字时 question_text 填「图形推理（见题目原图）」；但不要做讲解、不要写规律或解题思路，explanation、method、speed_note、fix 全部填空字符串。
- 图片里的手写作答痕迹不要当成印刷题干；如果无法判断用户选了什么，user_answer 填 null。

【解题要求】
- correct_answer 由你实际解题得出，必须是 A/B/C/D 之一；多选或不定项在 explanation 里说明，correct_answer 仍填最主要的一项。（图推题也给 correct_answer，但不要写 explanation。）
- 非图推题的 explanation 用「好懂 + 考公实战」六段式（第7段留空，450~750字）：【1 题型识别】模块 · 细分题型｜考点；【2 答案与结论】选 X + 「▸ 3秒破题眼：…」 + 「▸ 人话翻译：…」；【3 推理与选项排雷】资料分析写清公式单位与速算，文字/逻辑/政治/常识类逐项标「✓ X [切中核心]」「✗ Y [四字设坑标签]」；【4 我的答案处理】用户没作答就写最高频诱饵项，不要编造作答；【5 方法与考场控时】资料分析首句标速算判定（「可快速定位」「不宜粗估，需直除或精算」「数据不足，待核验」）；【6 易错点与复盘动作】「▸ 母题考点 / 口诀：…」与「▸ 下次固定动作：…」。图推题只存不讲，module 填"图推"，explanation 留空字符串。
- error_reason 固定“未说明”；error_chain、error_chain_note 留空；非图推题 fix 给这类题的通用固定动作，图推题 fix 留空字符串。
- speed_note 只能是“可快速定位”“不宜粗估，需直除或精算”“数据不足，待核验”或空字符串。

【输出】
只输出一个 JSON 对象，不要解释、不要代码块围栏：
{"questions":[{"question_no":"题号或1","module":"政治理论|言语理解|数量关系|判断推理|图推|资料分析|常识判断","question_type":"题型","material":"共用材料，仅同组第一题填","question_text":"这一小问的题干原文","options":{"A":"","B":"","C":"","D":""},"tags":["知识点"],"user_answer":null,"correct_answer":"A|B|C|D","explanation":"六段式全文，第7段留空（图推题为空字符串）","method":"方法名（图推题为空字符串）","speed_note":"（图推题为空字符串）","error_reason":"未说明","error_chain":"","error_chain_note":"","fix":"下次同类题的固定动作（图推题为空字符串）"}]}`;

  const DEFAULT_API = { base: 'https://api.deepseek.com/v1', model: 'deepseek-flash', key: '' };

  function loadApi() {
    let cfg;
    try { cfg = Object.assign({}, DEFAULT_API, JSON.parse(localStorage.getItem('cuoti.api') || '{}')); }
    catch (e) { cfg = Object.assign({}, DEFAULT_API); }
    // 旧配置里的 deepseek-chat / deepseek-reasoner 已弃用且不支持图片，自动迁到 flash
    if (/deepseek\.com/i.test(cfg.base) && /^(deepseek-chat|deepseek-reasoner)$/i.test(cfg.model || '')) {
      cfg.model = 'deepseek-flash';
      try { saveApi(cfg); } catch (e) { /* ignore */ }
    }
    return cfg;
  }
  function saveApi(cfg) { localStorage.setItem('cuoti.api', JSON.stringify(cfg)); }

  async function callVisionAI(images, cfg) {
    const c = cfg || loadApi();
    if (!c.key) throw new Error('先在「设置」里填 DeepSeek API Key');
    let model = c.model || 'deepseek-flash';
    if (/deepseek\.com/i.test(c.base) && !/flash/i.test(model)) model = 'deepseek-flash';
    const content = [{ type: 'text', text: `请读取这 ${images.length} 张题目图片，把所有题目一次拆出来，按约定只返回 JSON。` }];
    images.forEach((url) => content.push({ type: 'image_url', image_url: { url } }));
    const body = {
      model,
      temperature: 0.1,
      max_tokens: 8000,
      messages: [{ role: 'system', content: VISION_PROMPT }, { role: 'user', content }]
    };
    const res = await fetch(c.base.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.key },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const t = (await res.text()).slice(0, 300);
      if (/model|vision|image/i.test(t)) throw new Error(`模型 ${model} 不支持图片或不可用：${t}`);
      throw new Error(`接口 ${res.status}：${t}`);
    }
    const j = await res.json();
    const text = (((j.choices || [])[0] || {}).message || {}).content || '';
    const s1 = text.indexOf('{'), s2 = text.indexOf('[');
    let s = -1;
    if (s1 >= 0 && (s2 < 0 || s1 < s2)) s = s1; else s = s2;
    const e = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
    if (s < 0 || e < s) throw new Error('AI 返回不是 JSON');
    try { return JSON.parse(text.slice(s, e + 1)); }
    catch (err) { throw new Error('AI 返回的 JSON 解析失败，可能题目太多，试试分两张拍'); }
  }

  async function callAI(raw, sysPrompt, maxTokens, opts) {
    const o = opts || {};
    const cfg = loadApi();
    if (!cfg.key) throw new Error('先在「设置」里填 API Key');
    let model = cfg.model;
    if (/deepseek\.com/i.test(cfg.base) && /^(deepseek-chat|deepseek-reasoner)$/i.test(model || '')) model = 'deepseek-flash';
    const canThink = /deepseek/i.test(model || '') || /deepseek/i.test(cfg.base || '');
    const url = cfg.base.replace(/\/$/, '') + '/chat/completions';
    const messages = [{ role: 'system', content: sysPrompt || SYS_PROMPT }, { role: 'user', content: buildPrompt(raw) }];

    async function request(jsonMode, thinking) {
      const body = { model, temperature: 0.3, messages };
      if (maxTokens) body.max_tokens = maxTokens;
      if (jsonMode) body.response_format = { type: 'json_object' };
      if (thinking && canThink) body.thinking = { type: thinking };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const err = new Error(`接口 ${res.status}：${(await res.text()).slice(0, 200)}`);
        err.http = res.status;
        throw err;
      }
      const j = await res.json();
      const ch = (j.choices || [])[0] || {};
      const msg = ch.message || {};
      let text = '';
      if (typeof msg.content === 'string') text = msg.content;
      else if (Array.isArray(msg.content)) text = msg.content.map((p) => (typeof p === 'string' ? p : (p && p.text) || '')).join('');
      const s = text.indexOf('{'), e = text.lastIndexOf('}');
      if (s === -1 || e === -1 || e < s) {
        const why = ch.finish_reason === 'length' ? 'AI 思考太长被截断了'
          : ch.finish_reason === 'content_filter' ? 'AI 回复被安全过滤了'
          : (!text && msg.reasoning_content) ? 'AI 这次只思考没给出答案'
          : 'AI 这次没按 JSON 格式回答';
        const err = new Error(why + '，请再点一次');
        err.noJson = true;
        throw err;
      }
      try { return JSON.parse(text.slice(s, e + 1)); }
      catch (parseErr) {
        const err = new Error('AI 返回的 JSON 没写完，请再点一次');
        err.noJson = true;
        throw err;
      }
    }

    // 第一遍：带 JSON 模式；思考模式保持默认（AI 判这类小请求由调用方指定关闭思考）
    try {
      return await request(true, o.thinking);
    } catch (e) {
      // 接口硬错误（Key 无效、余额不足、限流、断网等）直接报，不重试
      if (!e.noJson && e.http !== 400) throw e;
      if (e.http === 400 && !/response_format|json_object/i.test(e.message)) throw e;
      // 没拿到 JSON（思考把内容吃光 / 被截断 / 被过滤 / 接口不认 JSON 模式）→ 关掉思考模式再要一遍
    }
    return await request(false, 'disabled');
  }

  async function judgeChain() {
    const btn = $('#btnJudgeChain');
    const raw = gather();
    if (!raw.question_text) { toast('先有题干，再让 AI 判'); return; }
    if (isTuQ(raw)) { toast('图推只存不讲：不用 AI 判，直接保存即可'); return; }
    btn.disabled = true;
    btn.textContent = '判定中';
    try {
      const out = await callAI(raw, CHAIN_PROMPT, 500, { thinking: 'disabled' });
      if (out.error_chain && CHAINS.includes(out.error_chain)) state.chain = out.error_chain;
      if (out.error_chain_note) $('#fChainNote').value = out.error_chain_note;
      if (out.error_reason && REASONS.includes(out.error_reason)) state.reason = out.error_reason;
      if (out.fix) $('#fFix').value = out.fix;
      renderAddSegs();
      toast(state.chain ? `判定：${state.chain}` : 'AI 没给出环节，手动选一下');
    } catch (e) {
      toast('失败：' + (e.message || e).slice(0, 80));
    } finally {
      btn.disabled = false;
      btn.textContent = 'AI 判';
    }
  }

  async function aiFill() {
    const btn = $('#btnAI');
    const raw = gather();
    if (!raw.question_text) { toast('先有题干，再让 API 讲解'); return; }
    if (isTuQ(raw)) { toast('图推只存不讲：不调用 AI 讲解，直接核对后保存即可'); return; }
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> 讲解中';
    try {
      const out = await callAI(raw);
      const merged = Object.assign({}, raw, out);
      // 用户自己填的正确答案 / 我的答案最权威：AI 只能照着分析，不许覆盖
      if (raw.correct_answer) merged.correct_answer = raw.correct_answer;
      if (raw.user_answer) merged.user_answer = raw.user_answer;
      fillForm(merged);
      const clash = raw.correct_answer && out.correct_answer && String(out.correct_answer).toUpperCase() !== String(raw.correct_answer).toUpperCase();
      toast(clash ? `已填入；正确答案保持你填的 ${raw.correct_answer}（AI 判的 ${out.correct_answer} 已忽略）` : '已填入，校对后保存');
    } catch (e) {
      toast('失败：' + (e.message || e).slice(0, 80));
    } finally {
      btn.disabled = false; btn.textContent = 'AI 讲解并填表';
    }
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    }
  }

  async function copyPrompt() {
    const raw = gather();
    const p = buildPrompt(raw) + '\n\n【输出契约】\n' + SYS_PROMPT.replace('你是行测错题私教，服务对象是备考国考行政执法卷、福建省考和广东省考的考生。', '');
    const ok = await copyText(p);
    toast(ok ? '提示词已复制，粘贴到豆包发我' : '复制失败，手动全选复制');
  }

  /* ---------- 导入 / 导出 ---------- */
  function fileOut(name, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const file = new File([blob], name, { type: mime || 'text/plain' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(() => {});
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function exportMd() {
    const md = L.exportMarkdown(state.idx.questions, state.today);
    fileOut(`错题本合集-${L.compactToday()}.md`, md, 'text/markdown');
  }

  function openExportSheet(qs) {
    const list = (qs && qs.length) ? qs : state.idx.questions;
    if (!list.length) { toast('错题本还是空的'); return; }
    const pages = new Set(list.flatMap((q) => (q.page_keys && q.page_keys.length) ? q.page_keys : [q.page_key || q.id])).size;
    let withExp = true;
    let withImages = new Set(['资料分析', '图推']);
    openSheet(`
      <div class="sheet-head"><div class="t">导出错题本</div><button class="x" data-close>✕</button></div>
      <div class="card tight">
        <div class="kv"><div class="k">范围</div><div>${list.length} 题 · ${pages} 张页面图</div></div>
        <div class="field" style="margin-top:12px"><label>解析</label>
          <div class="seg" id="expSeg"><button data-exp="1" class="on">含解析</button><button data-exp="0">不含解析</button></div>
        </div>
        <div class="field" style="margin-top:12px"><label>带原图的模块（可多选）</label>
          <div class="seg wide" id="expImgSeg">${EXPORT_IMG_MODS.map((m) => `<button type="button" data-mod="${m}" class="${m === '资料分析' || m === '图推' ? 'on' : ''}" style="padding:7px 8px;font-size:12px">${m}</button>`).join('')}</div>
        </div>
        <div class="hint" style="margin-top:8px">默认勾选资料分析、图推；其他模块按需点选，不选的模块导出时不带原图。</div>
        <div class="hint" style="margin-top:10px">PDF / Word 会直接生成文件；生成后点「分享 / 存储到文件」保存。不含解析时，答案统一放最后一页。</div>
        <button class="btn block primary" id="expPdf" style="margin-top:12px">导出 PDF（.pdf）</button>
        <button class="btn block ghost" id="expDocx" style="margin-top:8px">导出 Word（.docx）</button>
        <button class="btn block ghost" id="expPrint" style="margin-top:8px">打印预览（可选）</button>
        <button class="btn block ghost" id="expMd" style="margin-top:8px">导出 Markdown（纯文字）</button>
      </div>
    `);
    $$('#expSeg button').forEach((b) => {
      b.addEventListener('click', () => {
        withExp = b.dataset.exp === '1';
        $$('#expSeg button').forEach((x) => x.classList.toggle('on', x === b));
      });
    });
    $$('#expImgSeg button').forEach((b) => {
      b.addEventListener('click', () => {
        const m = b.dataset.mod;
        if (withImages.has(m)) withImages.delete(m); else withImages.add(m);
        b.classList.toggle('on', withImages.has(m));
      });
    });
    async function runExport(kind) {
      const btn = kind === 'pdf' ? $('#expPdf') : $('#expDocx');
      const old = btn.textContent;
      btn.disabled = true;
      btn.textContent = '正在生成…';
      try {
        if (kind === 'pdf') {
          const r = await exportQuestionsPdf(list, withExp, withImages, {
            h1: '错题本',
            name: `错题本-${list.length}题-${L.compactToday()}`
          });
          closeSheet();
          openExportResult({ blob: r.blob, name: r.name, pages: r.pages, title: 'PDF 已生成' });
        } else {
          const r = await exportTodayDocx(list, withExp, withImages, {
            title: '错题本',
            name: `错题本-${list.length}题-${L.compactToday()}.docx`
          });
          closeSheet();
          openExportResult({ blob: r.blob, name: r.name, title: 'Word 已生成', hint: '可在 WPS / Word 打开，题目图和解析都在。' });
        }
      } catch (e) {
        btn.disabled = false;
        btn.textContent = old;
        toast('导出失败：' + String((e && e.message) || e).slice(0, 100));
      }
    }
    $('#expPdf').addEventListener('click', () => runExport('pdf'));
    $('#expDocx').addEventListener('click', () => runExport('docx'));
    $('#expPrint').addEventListener('click', () => {
      closeSheet();
      printQuestions(list, withExp, withImages);
    });
    $('#expMd').addEventListener('click', () => {
      closeSheet();
      const md = list.length === state.idx.questions.length
        ? L.exportMarkdown(list, state.today)
        : list.map((q) => L.singleMarkdown(q, setMaterialOf(q))).join('\n\n---\n\n');
      fileOut(`错题本-${list.length}题-${L.compactToday()}.md`, md, 'text/markdown');
    });
  }

  function printQuestions(qs, withExp, withImages, opts) {
    opts = opts || {};
    const go = async () => {
      if (withImages) toast('正在整理题目图片…');
      const groups = exportGroupsOf(qs);
      const exportedImageKeys = new Set();
      let body = '';
      let n = 0;
      const key = [];
      for (const list of groups) {
        let img = '';
        if (groupNeedsImage(list, withImages)) {
          const keys = Array.from(new Set(list.flatMap(qPageKeys)));
          for (const key of keys) {
            if (exportedImageKeys.has(key)) continue;
            try {
              const blob = await DB.getImage(key);
              if (blob) { img += `<img src="${await blobToDataUrl(blob)}" alt="题目原图">`; exportedImageKeys.add(key); }
            } catch (e) { /* 没图就跳过 */ }
          }
        }
        const material = (list.find((q) => q.material) || {}).material || setMaterialOf(list[0]);
        body += `<section class="group">`;
        if (img) body += img;
        if (material && !img) body += `<div class="material">${esc(material)}</div>`;
        list.forEach((q) => {
          n++;
          const no = q.question_no || n;
          const opts = q.options && Object.keys(q.options).length
            ? `<div class="opts">${Object.entries(q.options).map(([x, v]) => `<div><b>${esc(x)}.</b> ${esc(v)}</div>`).join('')}</div>` : '';
          body += `<div class="q"><div class="qh">${esc(no)}. ${esc(q.question_text)}</div>${opts}`;
          if (withExp) {
            body += `<div class="meta">正确答案：<b>${esc(q.correct_answer)}</b>${q.method ? `｜方法：${esc(q.method)}` : ''}${q.speed_note ? `｜${esc(q.speed_note)}` : ''}</div>`;
            body += `<div class="exp">${esc(cleanExplainForExport(q.explanation) || '（无解析）')}</div>`;
            if (q.fix) body += `<div class="fix">下次固定动作：${esc(q.fix)}</div>`;
          } else {
            key.push(`${esc(no)}. ${esc(q.correct_answer)}`);
          }
          body += `</div>`;
        });
        body += `</section>`;
      }
      if (!withExp && key.length) {
        body += `<section class="key"><h2>答案速查</h2><div class="keygrid">${key.map((x) => `<span>${x}</span>`).join('')}</div></section>`;
      }
      const title = opts.title || `错题本-${qs.length}题-${L.compactToday()}`;
      openPrintDoc({
        h1: opts.h1 || '错题本',
        sub: `${qs.length} 题 · ${withExp ? '含解析' : '不含解析'} · ${new Date().toLocaleDateString('zh-CN')}`,
        body,
        title
      });
      toast('已生成打印版');
    };
    go().catch((e) => toast('导出失败：' + String(e.message || e).slice(0, 100)));
  }

  /* 页内打印预览：不新开窗口，浏览器拦弹窗也不会把导出卡死 */
  function openPrintDoc(o) {
    const el = $('#printDoc');
    el.innerHTML = `
      <div class="print-bar">
        <button class="pb" id="printBack" type="button">返回</button>
        <div class="t">打印预览</div>
        <button class="pb pg" id="printGo" type="button">打印 / 存 PDF</button>
      </div>
      <div class="print-wrap">
        <div class="print-paper">
          <h1>${esc(o.h1 || '错题本')}</h1>
          <div class="sub">${esc(o.sub || '')}</div>
          ${o.body || ''}
        </div>
        <div class="print-tip">${esc(o.title || '')}<br>iPhone 主屏幕版不支持网页打印；要文件请用「导出 PDF」。</div>
      </div>`;
    el.classList.add('on');
    el.setAttribute('aria-hidden', 'false');
    el.scrollTop = 0;
    document.body.classList.add('printing-doc');
    $('#printBack').addEventListener('click', closePrintDoc);
    $('#printGo').addEventListener('click', () => {
      if (typeof window.print !== 'function') { toast('这台设备不支持网页打印，请用「导出 PDF」'); return; }
      window.print();
    });
  }

  function closePrintDoc() {
    const el = $('#printDoc');
    el.classList.remove('on');
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '';
    document.body.classList.remove('printing-doc');
  }

  /* ---------- 导出结果：先出文件，用户点按钮再分享（保住 iOS 的点击手势） ---------- */
  function fmtFileSize(n) {
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  async function shareBlobFile(blob, name) {
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancel';
        /* 其他错误再退回下载 */
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return 'download';
  }

  function openExportResult(o) {
    openSheet(`
      <div class="sheet-head"><div class="t">${esc(o.title || '导出完成')}</div><button class="x" data-close>✕</button></div>
      <div class="card tight">
        <div class="kv"><div class="k">文件</div><div style="word-break:break-all">${esc(o.name)}</div></div>
        <div class="kv" style="margin-top:6px"><div class="k">大小</div><div>${esc(fmtFileSize(o.blob.size))}${o.pages ? ` · ${o.pages} 页` : ''}</div></div>
        <div class="hint" style="margin-top:10px">${esc(o.hint || '点下面的按钮，选「存储到文件」保存；也可以直接发到平板上的微信 / QQ。')}</div>
        <button class="btn block primary" id="expShareBtn" style="margin-top:12px">分享 / 存储到文件</button>
        <button class="btn block ghost" id="expCloseBtn" style="margin-top:8px">完成</button>
      </div>
    `);
    $('#expShareBtn').addEventListener('click', async () => {
      const btn = $('#expShareBtn');
      btn.disabled = true;
      btn.textContent = '正在打开分享…';
      const r = await shareBlobFile(o.blob, o.name).catch(() => 'failed');
      btn.disabled = false;
      btn.textContent = '分享 / 存储到文件';
      if (r === 'shared') toast('已发送');
      else if (r === 'download') toast('已下载：' + o.name);
      else if (r === 'cancel') { /* 用户取消，不打扰 */ }
      else toast('这台设备没能分享，请到电脑上打开导出');
    });
    $('#expCloseBtn').addEventListener('click', () => closeSheet());
  }

  /* ---------- 直出 PDF：Canvas 排版 + 极简 PDF 写入，不依赖打印和弹窗 ---------- */
  const PDF_W = 794;   // A4 @96dpi
  const PDF_H = 1123;
  const PDF_M = 56;
  const PDF_S = 2;
  const PDF_FONT = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';

  function pdfWrap(ctx, text, maxWidth, font) {
    ctx.font = font;
    const out = [];
    String(text == null ? '' : text).replace(/\r/g, '').split('\n').forEach((para) => {
      if (!para) { out.push(''); return; }
      // 数字、英文按整段走，避免把“104”拆成“1”和“04”
      const tokens = [];
      let buf = '';
      for (const ch of Array.from(para)) {
        if (/[A-Za-z0-9.%]/.test(ch)) buf += ch;
        else {
          if (buf) { tokens.push(buf); buf = ''; }
          tokens.push(ch);
        }
      }
      if (buf) tokens.push(buf);
      let line = '';
      for (const tok of tokens) {
        const test = line + tok;
        if (line && ctx.measureText(test).width > maxWidth) {
          if ('，。、；：！？）》」』'.includes(tok) && ctx.measureText(test).width <= maxWidth + 10) {
            out.push(test); line = '';
          } else {
            out.push(line); line = tok;
          }
        } else {
          line = test;
        }
      }
      if (line) out.push(line);
    });
    return out.length ? out : [''];
  }

  function pdfImage(url) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('图片读取失败'));
      im.src = url;
    });
  }

  async function buildQuestionsPdf(qs, withExp, withImages, opts) {
    opts = opts || {};
    if (Array.isArray(qs) && qs.length > 40) toast(`共 ${qs.length} 题，生成 PDF 耗时较长，请保持页面前台`);
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) {} }
    const W = PDF_W, H = PDF_H, M = PDF_M, CW = W - M * 2, S = PDF_S;
    const pages = [];
    let cv = null, ctx = null, y = 0;
    const tick = () => new Promise((r) => setTimeout(r, 0));

    async function finishPage() {
      if (!cv) return;
      ctx.fillStyle = '#999'; ctx.font = `normal 11px ${PDF_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(`第 ${pages.length + 1} 页`, W / 2, H - 34);
      const blob = await new Promise((res, rej) => {
        cv.toBlob((b) => { if (b) res(b); else rej(new Error('页面渲染失败')); }, 'image/jpeg', 0.84);
      });
      pages.push({ blob, w: W * S, h: H * S });
      try { cv.width = 0; cv.height = 0; } catch (_) {}
      cv = null; ctx = null;
      if (opts.onPage) opts.onPage(pages.length);
    }

    async function newPage() {
      await finishPage();
      cv = document.createElement('canvas');
      cv.width = W * S; cv.height = H * S;
      ctx = cv.getContext('2d');
      ctx.scale(S, S);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      y = M;
    }

    const room = () => H - M - y;
    async function ensure(h) { if (room() < h) await newPage(); }

    async function drawPlain(lines, font, lh, color, gap, indent) {
      for (let i = 0; i < lines.length; i++) {
        if (room() < lh) await newPage();
        ctx.font = font; ctx.fillStyle = color;
        ctx.fillText(lines[i], M + (indent || 0), y);
        y += lh;
        if (i % 12 === 11) await tick();
      }
      y += gap || 0;
    }

    async function drawBox(lines, lh, gap) {
      let i = 0;
      while (i < lines.length) {
        const can = Math.floor((room() - 20) / lh);
        if (can <= 0) { await newPage(); continue; }
        const n = Math.min(lines.length - i, can);
        const h = n * lh + 20;
        ctx.fillStyle = '#f6f6f6'; ctx.fillRect(M, y, CW, h);
        ctx.fillStyle = '#8a8a8a'; ctx.fillRect(M, y, 3, h);
        ctx.font = `normal 14px ${PDF_FONT}`; ctx.fillStyle = '#111';
        for (let k = 0; k < n; k++) ctx.fillText(lines[i + k], M + 10, y + 10 + k * lh);
        y += h; i += n;
        if (i < lines.length) await newPage(); else y += gap || 0;
        await tick();
      }
    }

    async function drawImageBlock(im) {
      const maxH = 720;
      let w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
      if (!w || !h) return;
      const k = Math.min(CW / w, maxH / h, 1);
      w *= k; h *= k;
      await ensure(h + 12);
      ctx.drawImage(im, M + (CW - w) / 2, y, w, h);
      y += h + 12;
    }

    async function drawMaterialBlock(text) {
      const font = `normal 14px ${PDF_FONT}`;
      const lines = pdfWrap(ctx, text, CW - 20, font);
      const lh = 22;
      let i = 0;
      while (i < lines.length) {
        const can = Math.floor((room() - 20) / lh);
        if (can <= 0) { await newPage(); continue; }
        const n = Math.min(lines.length - i, can);
        const h = n * lh + 20;
        ctx.fillStyle = '#f5f5f5'; ctx.fillRect(M, y, CW, h);
        ctx.fillStyle = '#999'; ctx.fillRect(M, y, 3, h);
        ctx.font = font; ctx.fillStyle = '#222';
        for (let k = 0; k < n; k++) ctx.fillText(lines[i + k], M + 10, y + 10 + k * lh);
        y += h; i += n;
        if (i < lines.length) await newPage(); else y += 10;
      }
    }

    async function drawQuestion(q, no) {
      const qFont = `bold 16px ${PDF_FONT}`;
      const parts = [];
      parts.push({ lines: pdfWrap(ctx, `${no}. ${q.question_text}`, CW, qFont), font: qFont, lh: 25, color: '#111', gap: 2 });
      const entries = q.options && typeof q.options === 'object' ? Object.entries(q.options) : [];
      if (entries.length) {
        const optFont = `normal 15px ${PDF_FONT}`;
        parts.push({ lines: pdfWrap(ctx, entries.map(([k, v]) => `${k}. ${v}`).join('\n'), CW - 16, optFont), font: optFont, lh: 23, color: '#222', gap: 4, indent: 16 });
      }
      if (withExp) {
        const metaFont = `bold 14px ${PDF_FONT}`;
        const meta = `正确答案：${q.correct_answer || '—'}${q.method ? '｜方法：' + q.method : ''}${q.speed_note ? '｜' + q.speed_note : ''}`;
        parts.push({ lines: pdfWrap(ctx, meta, CW, metaFont), font: metaFont, lh: 22, color: '#333', gap: 6 });
        parts.push({ box: pdfWrap(ctx, cleanExplainForExport(q.explanation) || '（无解析）', CW - 20, `normal 14px ${PDF_FONT}`), lh: 22, gap: 6 });
        if (q.fix) parts.push({ lines: pdfWrap(ctx, '下次固定动作：' + q.fix, CW, `normal 14px ${PDF_FONT}`), font: `normal 14px ${PDF_FONT}`, lh: 22, color: '#333', gap: 4 });
      }
      const total = parts.reduce((s, p) => s + (p.box ? p.box.length * p.lh + 20 : p.lines.length * p.lh) + (p.gap || 0), 0);
      const fullPage = H - M * 2;
      if (total <= fullPage) await ensure(total);
      else await ensure(90);
      for (const p of parts) {
        if (p.box) await drawBox(p.box, p.lh, p.gap);
        else await drawPlain(p.lines, p.font, p.lh, p.color, p.gap, p.indent);
      }
      y += 12;
    }

    await newPage();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#111'; ctx.font = `bold 26px ${PDF_FONT}`;
    ctx.fillText(opts.h1 || '错题本', W / 2, y);
    y += 34;
    ctx.fillStyle = '#666'; ctx.font = `normal 14px ${PDF_FONT}`;
    ctx.fillText(`${qs.length} 题 · ${withExp ? '含解析' : '不含解析'} · ${new Date().toLocaleDateString('zh-CN')}`, W / 2, y);
    y += 26;
    ctx.textAlign = 'left';

    const groups = exportGroupsOf(qs);
    const exportedImageKeys = new Set();

    let n = 0;
    const key = [];
    for (const list of groups) {
      let imgLoaded = false;
      if (groupNeedsImage(list, withImages)) {
        const keys = Array.from(new Set(list.flatMap(qPageKeys)));
        for (const pk of keys) {
          if (exportedImageKeys.has(pk)) continue;
          try {
            const blob = await DB.getImage(pk);
            if (blob) {
              await drawImageBlock(await pdfImage(await blobToDataUrl(blob)));
              exportedImageKeys.add(pk);
              imgLoaded = true;
            }
          } catch (e) { /* 没图就跳过 */ }
        }
      }
      const material = (list.find((q) => q.material) || {}).material || setMaterialOf(list[0]);
      if (material && !imgLoaded) await drawMaterialBlock(material);
      for (const q of list) {
        n++;
        const no = q.question_no || n;
        await drawQuestion(q, no);
        if (!withExp) key.push(`${no}. ${q.correct_answer || '—'}`);
      }
      await tick();
    }

    if (!withExp && key.length) {
      await newPage();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#111'; ctx.font = `bold 20px ${PDF_FONT}`;
      ctx.fillText('答案速查', M, y);
      y += 34;
      const cols = 4, cw = CW / cols;
      for (let r = 0; r < Math.ceil(key.length / cols); r++) {
        await ensure(26);
        ctx.font = `normal 14px ${PDF_FONT}`; ctx.fillStyle = '#111';
        for (let c = 0; c < cols; c++) {
          const it = key[r * cols + c];
          if (it) ctx.fillText(it, M + c * cw, y);
        }
        y += 26;
      }
    }

    await finishPage();
    const pdf = await makePdfFromPages(pages);
    const base = opts.name || `错题本-${qs.length}题-${L.compactToday()}`;
    return { blob: pdf, pages: pages.length, name: base + '.pdf' };
  }

  async function makePdfFromPages(pages) {
    const PW = 595.28, PH = 841.89;
    const enc = new TextEncoder();
    const parts = [];
    let len = 0;
    const add = (x) => {
      const u = typeof x === 'string' ? enc.encode(x) : x;
      parts.push(u); len += u.length;
    };
    // 必须有 PDF 文件头；少了它 Chrome / PyMuPDF 能宽容打开，但 GoodNotes 的 PDFKit 会直接拒开
    add('%PDF-1.4\n');
    add(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
    const offsets = [];
    const obj = (id, text) => { offsets[id] = len; add(`${id} 0 obj\n${text}\nendobj\n`); };
    const count = pages.length;
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${count} >>`);
    for (let i = 0; i < count; i++) {
      const page = pages[i];
      const pid = 3 + i * 3, cid = pid + 1, iid = pid + 2;
      obj(pid, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${iid} 0 R >> >> /Contents ${cid} 0 R >>`);
      const content = `q\n${PW} 0 0 ${PH} 0 0 cm\n/Im0 Do\nQ\n`;
      obj(cid, `<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream`);
      const bytes = new Uint8Array(await page.blob.arrayBuffer());
      offsets[iid] = len;
      add(`${iid} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.w} /Height ${page.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
      add(bytes);
      add('\nendstream\nendobj\n');
    }
    const size = 3 + count * 3;
    const xrefStart = len;
    let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let id = 1; id < size; id++) xref += `${String(offsets[id] || 0).padStart(10, '0')} 00000 n \n`;
    add(xref);
    add(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  async function exportQuestionsPdf(qs, withExp, withImages, opts) {
    opts = opts || {};
    toast('正在生成 PDF…');
    await new Promise((r) => setTimeout(r, 30));
    return buildQuestionsPdf(qs, withExp, withImages, {
      h1: opts.h1 || '错题本',
      name: opts.name,
      onPage: (n) => toast(`正在生成 PDF · 第 ${n} 页`)
    });
  }

  /* ---------- 今日导出：PDF / Word（docx 纯前端离线生成） ---------- */
  const DX_MAX_W = 5760000;
  const DX_MAX_H = 6300000;
  const DX_W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

  function escXml(v) {
    return String(v == null ? '' : v)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  // 只做 store（不压缩）的 zip，够 docx 用，纯前端无需第三方库
  function zipStore(files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    files.forEach((f) => {
      const nameBytes = enc.encode(f.name);
      const crc = crc32(f.data);
      const head = new Uint8Array(30 + nameBytes.length);
      const hv = new DataView(head.buffer);
      hv.setUint32(0, 0x04034b50, true);
      hv.setUint16(4, 20, true);
      hv.setUint16(6, 0x0800, true);
      hv.setUint16(8, 0, true);
      hv.setUint16(10, 0, true);
      hv.setUint16(12, 0x21, true);
      hv.setUint32(14, crc, true);
      hv.setUint32(18, f.data.length, true);
      hv.setUint32(22, f.data.length, true);
      hv.setUint16(26, nameBytes.length, true);
      hv.setUint16(28, 0, true);
      head.set(nameBytes, 30);
      parts.push(head, f.data);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, f.data.length, true);
      cv.setUint32(24, f.data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);
      offset += head.length + f.data.length;
    });
    const cdSize = central.reduce((s, c) => s + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [end]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  function dxRuns(text, o) {
    o = o || {};
    const size = o.size || 24;
    const rpr = '<w:rPr>'
      + `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="${o.font || '宋体'}"/>`
      + (o.bold ? '<w:b/><w:bCs/>' : '')
      + `<w:color w:val="${o.color || '1A1A1A'}"/>`
      + `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`
      + '</w:rPr>';
    return String(text == null ? '' : text).split(/\r?\n/)
      .map((line, i) => (i ? '<w:r><w:br/></w:r>' : '') + `<w:r>${rpr}<w:t xml:space="preserve">${escXml(line)}</w:t></w:r>`)
      .join('');
  }

  function dxLine(runs, o) {
    o = o || {};
    const ppr = '<w:pPr>'
      + (o.align ? `<w:jc w:val="${o.align}"/>` : '')
      + (o.indent ? `<w:ind w:firstLine="${o.indent}"/>` : '')
      + (o.keepNext ? '<w:keepNext/>' : '')
      + `<w:spacing w:before="${o.before || 0}" w:after="${o.after == null ? 80 : o.after}" w:line="${o.line || 330}" w:lineRule="auto"/>`
      + (o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>` : '')
      + '</w:pPr>';
    return `<w:p>${ppr}${runs.map((r) => dxRuns(r.text, Object.assign({}, o, r))).join('')}</w:p>`;
  }

  function dxP(text, o) { return dxLine([{ text }], o); }

  function dxImg(relId, id, cx, cy) {
    return '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="120" w:line="240" w:lineRule="auto"/></w:pPr>'
      + '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
      + `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>`
      + `<wp:docPr id="${id}" name="题目图${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>'
      + `<pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.jpeg"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`
      + '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
  }

  function blobToJpeg(blob, maxSide) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.onload = () => {
        try {
          const w = im.naturalWidth || 1;
          const h = im.naturalHeight || 1;
          const s = Math.min(1, (maxSide || 1600) / Math.max(w, h));
          const cw = Math.max(1, Math.round(w * s));
          const ch = Math.max(1, Math.round(h * s));
          const cv = document.createElement('canvas');
          cv.width = cw; cv.height = ch;
          const ctx = cv.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(im, 0, 0, cw, ch);
          URL.revokeObjectURL(url);
          resolve({ dataUrl: cv.toDataURL('image/jpeg', 0.86), w: cw, h: ch });
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      };
      im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('题目图读取失败')); };
      im.src = url;
    });
  }

  function dataUrlBytes(dataUrl) {
    const bin = atob(String(dataUrl).split(',')[1] || '');
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function buildTodayDocx(qs, withExp, withImages, opts) {
    opts = opts || {};
    const docTitle = opts.title || '今日必做错题';
    const enc = new TextEncoder();
    const media = [];
    const body = [];
    const keyLines = [];
    let n = 0;
    let imgId = 0;

    body.push(dxP(docTitle, { bold: true, size: 40, font: '黑体', align: 'center', after: 60 }));
    body.push(dxP(`${state.today} · 共 ${qs.length} 题 · ${withExp ? '含解析' : '不含解析'}`, { size: 20, color: '777777', align: 'center', after: 240 }));

    const groups = exportGroupsOf(qs);
    const exportedImageKeys = new Set();

    for (const list of groups) {
      let imgLoaded = false;
      if (groupNeedsImage(list, withImages)) {
        const keys = Array.from(new Set(list.flatMap(qPageKeys)));
        for (const pk of keys) {
          if (exportedImageKeys.has(pk)) continue;
          let blob = null;
          try { blob = await DB.getImage(pk); } catch (e) { blob = null; }
          if (!blob) continue;
          let im = null;
          try { im = await blobToJpeg(blob, 1600); } catch (e) { im = null; }
          if (!im) continue;
          imgId++;
          let cx = DX_MAX_W;
          let cy = Math.round(cx * im.h / im.w);
          if (cy > DX_MAX_H) { cy = DX_MAX_H; cx = Math.round(cy * im.w / im.h); }
          media.push({ name: `word/media/image${imgId}.jpeg`, data: dataUrlBytes(im.dataUrl) });
          body.push(dxImg(`rIdImg${imgId}`, imgId, cx, cy));
          exportedImageKeys.add(pk);
          imgLoaded = true;
        }
      }
      const material = (list.find((q) => q.material) || {}).material || setMaterialOf(list[0]);
      if (material && !imgLoaded) body.push(dxP(material, { size: 21, shade: 'F4F4F4', after: 100, line: 320 }));
      list.forEach((q) => {
        n++;
        const no = q.question_no || n;
        body.push(dxLine([{ text: `${no}. `, bold: true }, { text: q.question_text }], { after: 40, keepNext: true }));
        if (q.options && Object.keys(q.options).length) {
          Object.entries(q.options).forEach(([x, v]) => body.push(dxP(`${x}. ${v}`, { indent: 420, after: 20 })));
        }
        if (withExp) {
          const meta = `正确答案：${q.correct_answer}`
            + (q.method ? `　方法：${q.method}` : '')
            + (q.speed_note ? `　${q.speed_note}` : '');
          const opts = { size: 21, color: '444444', after: 40, keepNext: true };
          body.push(dxP(meta, opts));
          body.push(dxP(cleanExplainForExport(q.explanation) || '（无解析）', { size: 21, shade: 'F7F7F7', after: 60 }));
          if (q.fix) body.push(dxP(`下次固定动作：${q.fix}`, { size: 21, color: '444444', after: 80 }));
        } else {
          keyLines.push(`${no}. ${q.correct_answer}`);
        }
      });
    }

    if (!withExp && keyLines.length) {
      body.push('<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>');
      body.push(dxP('答案速查', { bold: true, size: 30, font: '黑体', after: 120 }));
      for (let i = 0; i < keyLines.length; i += 2) {
        body.push(dxP(keyLines.slice(i, i + 2).join('　　'), { size: 22, after: 60 }));
      }
    }

    const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + `<w:document ${DX_W}><w:body>${body.join('')}`
      + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="851" w:footer="992" w:gutter="0"/><w:cols w:space="425"/></w:sectPr>'
      + '</w:body></w:document>';

    const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault>'
      + '<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="330" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
      + '</w:styles>';

    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Default Extension="jpeg" ContentType="image/jpeg"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
      + '</Types>';

    const relsRoot = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
      + '</Relationships>';

    const docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
      + media.map((m, i) => `<Relationship Id="rIdImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.jpeg"/>`).join('')
      + '</Relationships>';

    const nowIso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
      + `<dc:title>${escXml(docTitle)}</dc:title><dc:creator>错题本</dc:creator><cp:lastModifiedBy>错题本</cp:lastModifiedBy>`
      + `<dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>`
      + '</cp:coreProperties>';

    return zipStore([
      { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
      { name: '_rels/.rels', data: enc.encode(relsRoot) },
      { name: 'docProps/core.xml', data: enc.encode(core) },
      { name: 'word/document.xml', data: enc.encode(documentXml) },
      { name: 'word/styles.xml', data: enc.encode(stylesXml) },
      { name: 'word/_rels/document.xml.rels', data: enc.encode(docRels) }
    ].concat(media));
  }

  async function exportTodayDocx(qs, withExp, withImages, opts) {
    opts = opts || {};
    const blob = await buildTodayDocx(qs, withExp, withImages, opts);
    const name = opts.name || `今日错题-${qs.length}题-${L.compactToday()}.docx`;
    return { blob, name };
  }

  function openTodayExportSheet() {
    const due = L.dueList(state.idx.questions, state.today);
    if (!due.length) { toast('今天没有到期错题'); return; }
    const pages = new Set(due.flatMap((q) => (q.page_keys && q.page_keys.length) ? q.page_keys : (q.page_key ? [q.page_key] : []))).size;
    let fmt = 'pdf';
    let withExp = true;
    let withImages = new Set(['资料分析', '图推']);
    openSheet(`
      <div class="sheet-head"><div class="t">导出今日错题</div><button class="x" data-close>✕</button></div>
      <div class="card tight">
        <div class="kv"><div class="k">范围</div><div>今日到期 ${due.length} 题${pages ? ` · ${pages} 张题目图` : ''}</div></div>
        <div class="field" style="margin-top:12px"><label>导出格式</label>
          <div class="seg" id="tfSeg"><button data-fmt="pdf" class="on">PDF</button><button data-fmt="docx">Word</button></div>
        </div>
        <div class="field" style="margin-top:12px"><label>内容</label>
          <div class="seg" id="teSeg"><button data-exp="1" class="on">含解析</button><button data-exp="0">不含解析</button></div>
        </div>
        <div class="field" style="margin-top:12px"><label>带原图的模块（可多选）</label>
          <div class="seg wide" id="tImgSeg">${EXPORT_IMG_MODS.map((m) => `<button type="button" data-mod="${m}" class="${m === '资料分析' || m === '图推' ? 'on' : ''}" style="padding:7px 8px;font-size:12px">${m}</button>`).join('')}</div>
        </div>
        <div class="hint" style="margin-top:8px">默认勾选资料分析、图推；其他模块按需点选，不选的模块导出时不带原图。</div>
        <div class="hint" id="tHint" style="margin-top:10px">PDF / Word 都会直接生成文件；生成后点「分享 / 存储到文件」，就能保存到平板或发到微信。</div>
        <button class="btn block primary" id="tGo" style="margin-top:12px">生成 PDF（.pdf）</button>
      </div>
    `);
    $$('#tfSeg button').forEach((b) => b.addEventListener('click', () => {
      fmt = b.dataset.fmt;
      $$('#tfSeg button').forEach((x) => x.classList.toggle('on', x === b));
      $('#tGo').textContent = fmt === 'pdf' ? '生成 PDF（.pdf）' : '生成 Word（.docx）';
      $('#tHint').textContent = fmt === 'pdf'
        ? 'PDF：直接生成 A4 版式的 .pdf 文件，题目图和解析都在里面；生成后点「分享 / 存储到文件」保存。'
        : 'Word：直接生成 .docx 文件，题目图与解析都在里面，可在 Word / WPS 继续编辑；生成后点「分享 / 存储到文件」保存。';
    }));
    $$('#teSeg button').forEach((b) => b.addEventListener('click', () => {
      withExp = b.dataset.exp === '1';
      $$('#teSeg button').forEach((x) => x.classList.toggle('on', x === b));
    }));
    $$('#tImgSeg button').forEach((b) => b.addEventListener('click', () => {
      const m = b.dataset.mod;
      if (withImages.has(m)) withImages.delete(m); else withImages.add(m);
      b.classList.toggle('on', withImages.has(m));
    }));
    $('#tGo').addEventListener('click', async () => {
      const list = L.dueList(state.idx.questions, state.today);
      if (!list.length) { closeSheet(); toast('今天没有到期错题'); return; }
      const btn = $('#tGo');
      const label = fmt === 'pdf' ? '生成 PDF（.pdf）' : '生成 Word（.docx）';
      btn.disabled = true;
      btn.textContent = '正在生成…';
      try {
        if (fmt === 'pdf') {
          const r = await exportQuestionsPdf(list, withExp, withImages, {
            h1: '今日必做错题',
            name: `今日错题-${list.length}题-${L.compactToday()}`
          });
          closeSheet();
          openExportResult({ blob: r.blob, name: r.name, pages: r.pages, title: 'PDF 已生成' });
        } else {
          const r = await exportTodayDocx(list, withExp, withImages, {
            name: `今日错题-${list.length}题-${L.compactToday()}.docx`
          });
          closeSheet();
          openExportResult({ blob: r.blob, name: r.name, title: 'Word 已生成', hint: '可在 WPS / Word 打开，题目图和解析都在。' });
        }
      } catch (e) {
        btn.disabled = false;
        btn.textContent = label;
        toast('导出失败：' + String((e && e.message) || e).slice(0, 100));
      }
    });
  }

  function exportJson() {
    const data = { app: 'cuoti-pwa', exported_at: new Date().toISOString(), meta: state.idx.meta, questions: state.idx.questions };
    fileOut(`错题本备份-${L.compactToday()}.json`, JSON.stringify(data, null, 2), 'application/json');
  }

  async function importPayload(data, fallback, opts) {
    const qs = typeof data === 'string' ? L.readImport(data) : L.normalizeQuestions(data);
    if (!qs.length) throw new Error('没有可导入的题目（需要单个对象、数组或 questions 字段）');
    // 豆包偶尔漏题干：单题导入时用当前表单里的题干/选项补上
    if (qs.length === 1 && fallback && typeof fallback === 'object') {
      const q = qs[0];
      const empty = (v) => v === undefined || v === null || String(v).trim() === '';
      if (empty(q.question_text) && fallback.question_text) q.question_text = String(fallback.question_text).trim();
      if (empty(q.options) && fallback.options) q.options = fallback.options;
      if (empty(q.material) && fallback.material) q.material = String(fallback.material).trim();
      if (empty(q.explanation) && fallback.explanation) q.explanation = String(fallback.explanation).trim();
      if (empty(q.user_answer) && fallback.user_answer) q.user_answer = fallback.user_answer;
      if (empty(q.method) && fallback.method) q.method = String(fallback.method).trim();
      if ((empty(q.module) || q.module === '未分类') && fallback.module) q.module = fallback.module;
      if ((empty(q.question_type) || q.question_type === '未分类') && fallback.question_type) q.question_type = fallback.question_type;
    }
    attachImportedSets(qs);

    // 本次导入带原图：导入前选好的表格/材料页绑定到本次成功导入的所有题，多题共用同一组图
    let importPage = null;
    let importBlobs = [];
    if (opts && opts.attachImage && (pendingPages.length || pendingImage)) {
      const useSuffix = pendingPages.length > 0;
      importBlobs = useSuffix ? pendingPages.slice() : [pendingImage];
      if (importBlobs.length) {
        if (!pageKey) pageKey = newPageKey();
        const keys = useSuffix
          ? importBlobs.map((b, i) => pageKey + '-p' + (i + 1))
          : [pageKey];
        importPage = { page_key: pageKey, page_keys: keys };
      }
    }

    let added = 0;
    const why = { noText: 0, noAnswer: 0, dup: 0 };
    const toAdd = [];
    const prevLastSeq = state.idx.meta.last_seq;
    qs.forEach((q) => {
      const err = L.validate(q);
      if (err) {
        const isPendingAI = q.question_type === '待AI精讲' || (Array.isArray(q.tags) && q.tags.includes('待AI精讲'));
        const okPending = isPendingAI && q.question_text && String(q.question_text).trim() && /correct_answer/.test(err) && !/question_text|module/.test(err);
        if (!okPending) {
          if (/question_text/.test(err)) why.noText++; else if (/correct_answer/.test(err)) why.noAnswer++; else why.noText++;
          return;
        }
      }
      const all = state.idx.questions.concat(toAdd);
      if (q.id && all.some((x) => x.id === q.id)) { why.dup++; return; }
      const src = importPage ? Object.assign({}, q, { page_key: importPage.page_key, page_keys: importPage.page_keys }) : q;
      let seq = Math.max(state.idx.meta.last_seq || 0, L.maxSeqOf(all)) + 1;
      const daySeq = L.nextDailySeq(all, state.today);
      let rec = Object.assign(L.makeRecord(src, { today: state.today, seq, daySeq }), src);
      if (!rec.id) rec.id = L.makeRecord(src, { today: state.today, seq, daySeq }).id;
      while (all.some((x) => x.id === rec.id)) { seq += 1; rec.id = L.makeRecord(src, { today: state.today, seq, daySeq }).id; }
      rec.status = q.status || rec.status;
      rec.next_review = q.next_review || rec.next_review;
      rec.interval_index = typeof q.interval_index === 'number' ? q.interval_index : rec.interval_index;
      rec.review_count = q.review_count || 0;
      rec.consecutive_correct = q.consecutive_correct || 0;
      rec.review_history = Array.isArray(q.review_history) ? q.review_history : [];
      if (q.fsrs && typeof q.fsrs === 'object') rec.fsrs = Object.assign({}, q.fsrs);
      if (q.imgs && typeof q.imgs === 'object') rec.imgs = Object.assign({}, q.imgs);
      if (Number.isFinite(Number(q.u)) && Number(q.u) > 0) rec.u = Number(q.u);
      state.idx.meta.last_seq = Math.max(seq, seqOfId(rec.id), state.idx.meta.last_seq);
      toAdd.push(rec);
      added++;
    });

    let imageCount = 0;
    if (added > 0) {
      if (importPage) {
        const savedKeys = [];
        try {
          for (let i = 0; i < importBlobs.length; i++) {
            await DB.saveImage(importPage.page_keys[i], importBlobs[i]);
            savedKeys.push(importPage.page_keys[i]);
          }
        } catch (e) {
          for (const k of savedKeys) { try { await DB.delImage(k); } catch (_) { /* 清理失败不影响提示 */ } }
          state.idx.meta.last_seq = prevLastSeq;
          throw new Error('原图保存失败：' + String((e && e.message) || e).slice(0, 60));
        }
        imageCount = importBlobs.length;
      }
      toAdd.forEach((rec) => state.idx.questions.push(rec));
      await persist();
      if (importPage) {
        pageImageSaved = true;
        clearPendingImage();
        resetPageState();
        resetVisionState();
        visionStatus(`已导入 ${added} 题，原图 ${imageCount} 张已一起保存。`);
        updateJsonAttachHint();
      }
    }
    const skipped = why.noText + why.noAnswer + why.dup;
    const parts = [];
    if (why.noText) parts.push(`缺题干 ${why.noText}`);
    if (why.noAnswer) parts.push(`缺正确答案 ${why.noAnswer}`);
    if (why.dup) parts.push(`编号重复 ${why.dup}`);
    return { added, skipped, why, detail: parts.join('、'), imageCount };
  }

  function importMsg(r) {
    const img = r && r.imageCount ? `，已带原图 ${r.imageCount} 张` : '';
    if (!r.added && !r.skipped) return '没读到题目';
    if (!r.skipped) return `已导入 ${r.added} 题${img}`;
    if (!r.added) return `一题都没导入（${r.detail}）`;
    return `已导入 ${r.added} 题，跳过 ${r.skipped} 题（${r.detail}）${img}`;
  }

  function seqOfId(id) {
    const m = String(id || '').match(/-(\d+)$/);
    return m ? parseInt(m[1], 10) : 0;
  }

  async function importFromFile(file) {
    const text = await file.text();
    const r = await importPayload(text);
    $('#dataMsg').textContent = importMsg(r);
    toast(importMsg(r));
    if (r.added) setTab('list');
  }

  /* ---------- 统计 ---------- */
  function dayNum(s) {
    const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : null;
  }
  function daysBetween(a, b) {
    const x = dayNum(a), y = dayNum(b);
    return x === null || y === null ? 0 : Math.round(y - x);
  }
  function monthDay(s) {
    const m = String(s || '').match(/^\d{4}-(\d{2})-(\d{2})/);
    return m ? `${+m[1]}/${+m[2]}` : '';
  }
  function createdDateOf(q) {
    const c = String((q && q.created) || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(c)) return c;
    const m = String((q && q.id) || '').match(/^(\d{4})(\d{2})(\d{2})/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
  }
  function buildTrend(questions, today) {
    const addedBy = {}, reviewedBy = {};
    let earliest = '';
    for (const q of questions || []) {
      const c = createdDateOf(q);
      if (c && c <= today) {
        addedBy[c] = (addedBy[c] || 0) + 1;
        if (!earliest || c < earliest) earliest = c;
      }
      const hist = Array.isArray(q && q.review_history) ? q.review_history : [];
      for (const h of hist) {
        const d = String((h && h.date) || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > today) continue;
        if (!reviewedBy[d]) reviewedBy[d] = new Set();
        reviewedBy[d].add(q.id || (d + '|' + (q.question_text || '')));
        if (!earliest || d < earliest) earliest = d;
      }
    }
    const diff = earliest ? daysBetween(earliest, today) : 0;
    const span = Math.min(13, Math.max(6, diff));
    const dates = [];
    for (let i = span; i >= 0; i--) dates.push(L.addDays(today, -i));
    const added = dates.map((d) => addedBy[d] || 0);
    const reviewed = dates.map((d) => (reviewedBy[d] ? reviewedBy[d].size : 0));
    return {
      dates, added, reviewed, start: dates[0],
      totalAdded: added.reduce((a, b) => a + b, 0),
      totalReviewed: reviewed.reduce((a, b) => a + b, 0)
    };
  }
  function buildPlan(questions, today) {
    const byDay = {};
    let overdue = 0, latest = today, total = 0;
    for (const q of questions || []) {
      if (!q || q.status === '已掌握') continue;
      const d = String(q.next_review || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      const key = d < today ? today : d;
      byDay[key] = (byDay[key] || 0) + 1;
      total += 1;
      if (d < today) overdue += 1;
      if (key > latest) latest = key;
    }
    const span = Math.max(7, Math.min(60, daysBetween(today, latest)));
    const dates = [];
    for (let i = 0; i <= span; i++) dates.push(L.addDays(today, i));
    const planned = dates.map((d) => byDay[d] || 0);
    return { dates, planned, todayCount: byDay[today] || 0, overdue, total, span };
  }
  function niceMax(v) {
    if (v <= 1) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / p;
    const n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 3 ? 3 : f <= 5 ? 5 : f <= 6 ? 6 : f <= 8 ? 8 : 10;
    return n * p;
  }
  function smoothLine(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dx = (b.x - a.x) / 3;
      d += ` C ${(a.x + dx).toFixed(1)} ${a.y.toFixed(1)}, ${(b.x - dx).toFixed(1)} ${b.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    }
    return d;
  }
  function chartSvg(opt) {
    const dates = opt.dates || [];
    const series = opt.series || [];
    const W = Math.max(260, Math.round(opt.width || 320));
    const H = opt.height || 222;
    const padL = 30, padR = 12, padT = 14, padB = 28;
    const pw = W - padL - padR, ph = H - padT - padB;
    const n = dates.length;
    const xAt = (i) => n <= 1 ? padL + pw / 2 : padL + pw * i / (n - 1);
    const maxVal = Math.max(1, ...series.reduce((arr, s) => arr.concat(s.values || []), []));
    const yMax = niceMax(maxVal);
    const yAt = (v) => padT + ph - (v / yMax) * ph;
    const baseY = padT + ph;
    const ticks = yMax <= 1 ? [0, 1] : [0, yMax / 2, yMax];
    const tickText = (v) => Number.isInteger(v) ? String(v) : v.toFixed(1);

    let out = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(opt.title || '折线图')}">`;
    out += '<defs>';
    for (const s of series) {
      if (!s.area) continue;
      out += `<linearGradient id="${s.grad}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style="stop-color:var(--${s.cls});stop-opacity:.22"/><stop offset="100%" style="stop-color:var(--${s.cls});stop-opacity:0"/></linearGradient>`;
    }
    out += '</defs>';

    for (const t of ticks) {
      const y = yAt(t).toFixed(1);
      out += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" class="${t === 0 ? 'chart-base' : 'chart-grid'}"/>`;
      out += `<text x="${padL - 8}" y="${(yAt(t) + 3.5).toFixed(1)}" text-anchor="end" class="chart-tick">${tickText(t)}</text>`;
    }

    const labelIdx = [];
    if (n <= 7) for (let i = 0; i < n; i++) labelIdx.push(i);
    else {
      const count = W < 420 ? 4 : 6;
      for (let k = 0; k < count; k++) {
        const idx = count === 1 ? 0 : Math.round(k * (n - 1) / (count - 1));
        if (!labelIdx.includes(idx)) labelIdx.push(idx);
      }
    }
    for (const i of labelIdx) {
      const isToday = dates[i] === opt.today;
      const anchor = i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
      const x = i === 0 ? padL - 2 : (i === n - 1 ? W - padR + 2 : xAt(i));
      out += `<text x="${x.toFixed(1)}" y="${(H - 8).toFixed(1)}" text-anchor="${anchor}" class="chart-tick${isToday ? ' today' : ''}">${esc(isToday ? '今天' : monthDay(dates[i]))}</text>`;
    }

    for (const s of series) {
      const pts = (s.values || []).map((v, i) => ({ x: xAt(i), y: yAt(v), v }));
      const d = smoothLine(pts);
      if (s.area && pts.length) {
        const first = pts[0], last = pts[pts.length - 1];
        out += `<path d="${d} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z" fill="url(#${s.grad})"/>`;
      }
      out += `<path d="${d}" class="chart-line line-${s.cls}"/>`;
    }
    for (const s of series) {
      (s.values || []).forEach((v, i) => {
        if (!v) return;
        const tip = `${monthDay(dates[i])} ${s.label} ${v} 题`;
        out += `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(v).toFixed(1)}" r="2.8" class="chart-dot dot-${s.cls}"><title>${esc(tip)}</title></circle>`;
      });
    }
    out += '</svg>';
    return out;
  }

  function renderTrendChart() {
    const box = $('#statsTrend');
    if (!box) return;
    const t = buildTrend(state.idx.questions, state.today);
    const width = Math.max(260, Math.round((box.clientWidth || 320) - 28));
    const svg = chartSvg({
      width, dates: t.dates, today: state.today, title: '每日新增与复盘折线图',
      series: [
        { label: '新增', cls: 'blue', values: t.added, area: true, grad: 'trendAdded' },
        { label: '复盘', cls: 'green', values: t.reviewed, area: false }
      ]
    });
    box.innerHTML = `
      <div class="chart-head">
        <div class="chart-title">每日新增与复盘</div>
        <div class="chart-sub">${monthDay(t.start)} — ${monthDay(state.today)} · 单位：题</div>
      </div>
      <div class="chart-legend">
        <span class="lg"><i class="dot dot-blue"></i><span>新增</span><b>${t.totalAdded}</b></span>
        <span class="lg"><i class="dot dot-green"></i><span>复盘</span><b>${t.totalReviewed}</b></span>
      </div>
      ${svg}`;
  }

  function renderPlanChart() {
    const box = $('#statsPlan');
    if (!box) return;
    const p = buildPlan(state.idx.questions, state.today);
    if (!p.total) {
      box.innerHTML = `
        <div class="chart-head">
          <div class="chart-title">未来复盘计划</div>
          <div class="chart-sub">按每道题的「下次复盘」日期汇总</div>
        </div>
        <div class="chart-empty">暂无待复盘计划</div>`;
      return;
    }
    const width = Math.max(260, Math.round((box.clientWidth || 320) - 28));
    const svg = chartSvg({
      width, dates: p.dates, today: state.today, title: '未来复盘计划折线图',
      series: [{ label: '计划复盘', cls: 'amber', values: p.planned, area: true, grad: 'planAmber' }]
    });
    const overdueText = p.overdue ? `（含 ${p.overdue} 题已到期）` : '';
    box.innerHTML = `
      <div class="chart-head">
        <div class="chart-title">未来复盘计划</div>
        <div class="chart-sub">今天 ${p.todayCount} 题待复盘${overdueText} · 往后按计划日期汇总</div>
      </div>
      <div class="chart-legend">
        <span class="lg"><i class="dot dot-amber"></i><span>计划复盘</span><b>${p.total}</b></span>
        <span class="lg"><span class="muted">未来 ${p.span} 天</span></span>
      </div>
      ${svg}`;
  }

  let statsResizeTimer = null;
  window.addEventListener('resize', () => {
    if (state.tab !== 'stats') return;
    clearTimeout(statsResizeTimer);
    statsResizeTimer = setTimeout(() => { renderTrendChart(); renderPlanChart(); }, 120);
  });

  function renderStats() {
    const st = L.stats(state.idx.questions, state.today);
    $('#statsTiles').innerHTML = `
      <div class="tile"><div class="n">${st.total}</div><div class="k">错题总数</div></div>
      <div class="tile hot"><div class="n">${st.due_today}</div><div class="k">今日到期</div></div>
      <div class="tile accent"><div class="n">${st.mastered}</div><div class="k">已掌握</div></div>`;

    renderTrendChart();
    renderPlanChart();

    const maxOf = (obj) => Math.max(1, ...Object.values(obj));
    const bars = (obj, cls) => {
      const keys = Object.keys(obj);
      if (!keys.length) return '<div class="muted tiny">还没有数据</div>';
      const mx = maxOf(obj);
      return keys.sort((a, b) => obj[b] - obj[a]).map((k) => `
        <div class="bar-row">
          <div class="bar-top"><span>${esc(k)}</span><span class="muted">${obj[k]} 题 · ${Math.round(obj[k] / st.total * 100)}%</span></div>
          <div class="track"><div class="fill ${cls}" style="width:${Math.round(obj[k] / mx * 100)}%"></div></div>
        </div>`).join('');
    };
    $('#statsModules').innerHTML = bars(st.by_module, '');
    const diagEl = $('#statsDiag');
    if (diagEl) {
      const modStats = {};
      const reasonCounts = {};
      state.idx.questions.forEach((q) => {
        const m = q.module || '未分类';
        if (!modStats[m]) modStats[m] = { total: 0, pending: 0, reviews: 0 };
        modStats[m].total += 1;
        if (q.status === '待二刷') modStats[m].pending += 1;
        modStats[m].reviews += Number(q.review_count || 0);
        const er = (q.error_reason || '').trim();
        if (er) reasonCounts[er] = (reasonCounts[er] || 0) + 1;
      });
      const weakMods = Object.entries(modStats)
        .filter(([, v]) => v.pending > 0)
        .sort((a, b) => (b[1].pending / b[1].total) - (a[1].pending / a[1].total) || b[1].pending - a[1].pending)
        .slice(0, 3);
      const topReasons = Object.entries(reasonCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);
      diagEl.innerHTML =
        `<div class="tiny muted" style="margin-bottom:4px">薄弱模块排行（按待二刷占比）</div>` +
        (weakMods.length ? weakMods.map(([m, v], i) => `<div class="diag-item"><span>${i + 1}. ${esc(m)}</span><span class="muted">待刷 ${v.pending}/${v.total} 题（${Math.round(v.pending / v.total * 100)}%）</span></div>`).join('') : '<div class="tiny muted">暂无待二刷模块 🎉</div>') +
        `<div class="tiny muted" style="margin:10px 0 4px">高频错因 Top 3</div>` +
        (topReasons.length ? topReasons.map(([r, c], i) => `<div class="diag-item"><span>${i + 1}. ${esc(r)}</span><span class="muted">${c} 题</span></div>`).join('') : '<div class="tiny muted">暂无错因标签记录</div>');
    }
  }

  /* ---------- 设置 ---------- */
  const PRESETS = [
    ['DeepSeek', 'https://api.deepseek.com/v1', 'deepseek-flash'],
    ['火山方舟·豆包', 'https://ark.cn-beijing.volces.com/api/v3', 'ep-你的接入点ID'],
    ['自定义', '', '']
  ];

  function renderSettings() {
    const cfg = loadApi();
    $('#apiBase').value = cfg.base;
    $('#apiModel').value = cfg.model;
    $('#apiKey').value = cfg.key;
    $('#apiPresets').innerHTML = PRESETS.map(([n, b, m]) => `<button data-preset="${esc(n)}">${esc(n)}</button>`).join('');
    $('#modelMsg').textContent = cfg.model ? '当前：' + cfg.model : '未选择模型';
    const inkH2 = $('#inkSetH2'), inkCard = $('#inkSetCard');
    if (inkH2) { inkH2.hidden = !IS_IOS; inkH2.style.display = IS_IOS ? '' : 'none'; }
    if (inkCard) { inkCard.hidden = !IS_IOS; inkCard.style.display = IS_IOS ? '' : 'none'; }
    if (!IS_IOS) {
      ['#inkDock', '#inkHint', '#inkSelBar', '#inkEraserMenu'].forEach((sel) => {
        const el = $(sel);
        if (el) { el.hidden = true; el.style.display = 'none'; }
      });
    }
    const curSch = getScheduler();
    $$('#schedulerSeg button').forEach((b) => b.classList.toggle('on', b.dataset.sch === curSch));
    inkSyncPaperSetting();
    renderSync();
  }

  /* ---------- 云端同步 ---------- */
  function fmtAt(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}月${p(d.getDate())}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function syncMsg(t, kind) {
    const el = $('#syncMsg');
    if (!el) return;
    el.textContent = t || '';
    el.style.color = kind === 'err' ? 'var(--red)' : kind === 'ok' ? 'var(--green)' : '';
  }

  function renderSync() {
    if (!$('#syncToken') || !SYNC) return;
    const cfg = SYNC.getCfg();
    $('#syncToken').value = cfg.token || '';
    $('#syncAuto').checked = !!cfg.auto;
    if (cfg.lastErr) syncMsg('上次同步失败：' + cfg.lastErr, 'err');
    else if (cfg.lastAt) syncMsg('上次成功 ' + fmtAt(cfg.lastAt) + '，云端 ' + (cfg.lastCount || 0) + ' 题', 'ok');
    renderCloud();
  }

  function cloudMsg(t, kind) {
    const el = $('#cloudMsg');
    if (!el) return;
    el.textContent = t || '';
    el.style.color = kind === 'err' ? 'var(--red)' : kind === 'ok' ? 'var(--green)' : '';
  }

  function renderCloud() {
    const el = $('#cloudSpace');
    if (!el || !CLOUD) return;
    const c = CLOUD.getCfg();
    if (document.activeElement !== el) el.value = c.space || '';
    const st = c.status || 'off';
    if (st === 'error') cloudMsg('连接失败：' + (c.lastErr || '检查网络后重试'), 'err');
    else if (st === 'live') cloudMsg('已连接 · 云端 ' + (c.lastCount || 0) + ' 题' + (c.lastAt ? ' · ' + fmtAt(c.lastAt) : ''), 'ok');
    else if (st === 'connecting') cloudMsg('正在连接云端…', '');
    else cloudMsg('填空间码后点「保存并连接」，两台设备填同一串。', '');
  }

  /* ---------- 模型选择 ---------- */
  const MODEL_CACHE_KEY = 'cuoti.models';

  function apiForm() {
    return {
      base: $('#apiBase').value.trim().replace(/\/$/, ''),
      model: $('#apiModel').value.trim(),
      key: $('#apiKey').value.trim()
    };
  }

  function readModelCache() {
    try {
      const v = JSON.parse(localStorage.getItem(MODEL_CACHE_KEY) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch (e) { return {}; }
  }

  function writeModelCache(m) {
    try { localStorage.setItem(MODEL_CACHE_KEY, JSON.stringify(m)); } catch (e) { /* 存不下就算了 */ }
  }

  function modelCandidates(extra) {
    const base = $('#apiBase').value.trim().replace(/\/$/, '');
    const known = /deepseek\.com/i.test(base) ? ['deepseek-flash', 'deepseek-v4-pro'] : [];
    const cur = $('#apiModel').value.trim();
    const cached = readModelCache()[base] || [];
    return Array.from(new Set([...(extra || []), ...cached, ...known, cur].filter(Boolean)));
  }

  function setModelMsg(t) {
    const el = $('#modelMsg');
    if (el) el.textContent = t || '';
  }

  function openModelPicker(extra) {
    const list = modelCandidates(extra);
    const cur = $('#apiModel').value.trim();
    const body = list.length
      ? list.map((m) => `<button class="model-item" data-model-pick="${esc(m)}"><span class="mid">${esc(m)}</span>${m === cur ? '<span class="cur">当前</span>' : ''}</button>`).join('')
      : '<div class="model-empty">还没有可选列表，先点「从接口拉取模型列表」，或手动输入模型名</div>';
    openSheet(`
      <div class="sheet-head"><div class="t">选择模型</div><button class="x" data-close>✕</button></div>
      <div class="hint" style="margin:0 0 10px">点一项即切换并保存；列表来自你账号的接口时最准</div>
      ${body}
      <button class="btn block ghost" id="btnModelManual">手动输入模型名</button>`);
  }

  function pickModel(id) {
    $('#apiModel').value = id;
    saveApi(apiForm());
    closeSheet();
    setModelMsg('当前：' + id);
    toast('已选择模型：' + id);
  }

  async function fetchModels() {
    const f = apiForm();
    if (!f.base) { toast('先填 Base URL'); return; }
    setModelMsg('正在拉取模型列表…');
    try {
      const res = await fetch(f.base + '/models', { headers: f.key ? { Authorization: 'Bearer ' + f.key } : {} });
      if (!res.ok) throw new Error(res.status + ' ' + (await res.text()).slice(0, 80));
      const j = await res.json();
      const arr = (j.data || j.models || []).map((x) => x && (x.id || x.name || x.model)).filter(Boolean);
      if (!arr.length) throw new Error('接口没有返回模型');
      const c = readModelCache();
      c[f.base] = arr;
      writeModelCache(c);
      setModelMsg('已拉取 ' + arr.length + ' 个模型');
      openModelPicker(arr);
    } catch (e) {
      const m = String(e.message || e);
      setModelMsg('拉取失败：' + m.slice(0, 70));
      openModelPicker();
      toast(/Failed to fetch|NetworkError|Load failed|fetch/i.test(m) ? '这家接口可能不允许网页直连，手动输入模型名即可' : '拉取失败，可手动输入模型名');
    }
  }

  function wire() {
    // 顶部 & 导航
    document.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-tab]');
      if (tabBtn) { setTab(tabBtn.dataset.tab); return; }

      if (e.target.id === 'selCancel') { exitSelect(); return; }
      if (e.target.id === 'selAll') { toggleSelectAll(); return; }
      if (state.selectMode) {
        const item = e.target.closest('.item[data-qid]');
        if (item) {
          toggleSelect(item.dataset.qid);
          return;
        }
        // 批量选择时，底层其他按钮先不响应，避免误开详情或开始二刷
        if (!e.target.closest('#batchBar') && !e.target.closest('.sel-head')) return;
      }

      const mp = e.target.closest('[data-model-pick]');
      if (mp) { pickModel(mp.dataset.modelPick); return; }

      if (e.target.id === 'btnModelManual') {
        closeSheet();
        $('#apiModel').focus();
        toast('直接改输入框里的模型名，改完点保存');
        return;
      }

      if (e.target.id === 'btnStartAll') { startReview(''); return; }
      if (e.target.closest('#btnTodayExport')) { openTodayExportSheet(); return; }
      if (e.target.id === 'btnEditCancel') { cancelEdit(); return; }
      if (e.target.id === 'btnEditDone') { finishEdit(); return; }

      const edit = e.target.closest('[data-edit]');
      if (edit) { startEdit(edit.dataset.edit); return; }

      const revSet = e.target.closest('[data-review-set]');
      if (revSet) { startReviewSet(revSet.dataset.reviewSet); return; }

      const revSingle = e.target.closest('[data-review-single]');
      if (revSingle) { startReviewSingle(revSingle.dataset.reviewSingle); return; }

      const rev = e.target.closest('[data-review]');
      if (rev) { startReview(rev.dataset.review); return; }

      const setSub = e.target.closest('[data-set-sub]');
      if (setSub) {
        if (ink.active && ink.tool !== 'hand') return;
        switchSetSub(Number(setSub.dataset.setSub));
        return;
      }

      if (e.target.id === 'btnSetPrev') {
        if (ink.active && ink.tool !== 'hand') return;
        if (session.activeSet) switchSetSub(session.activeSet.subPos - 1);
        return;
      }
      if (e.target.id === 'btnSetNext') {
        if (ink.active && ink.tool !== 'hand') return;
        if (session.activeSet) switchSetSub(session.activeSet.subPos + 1, { autoPen: true });
        return;
      }
      if (e.target.id === 'btnSubmitSet') {
        if (ink.active && ink.tool !== 'hand') return;
        submitSetReview();
        return;
      }

      const setSelf = e.target.closest('[data-set-self]');
      if (setSelf) {
        if (ink.active && ink.tool !== 'hand') return;
        settleSetSelf(setSelf.dataset.qid, setSelf.dataset.setSelf);
        return;
      }

      const det = e.target.closest('[data-detail]');
      if (det) { openDetail(det.dataset.detail); return; }

      const imgToggle = e.target.closest('.qimg-toggle');
      if (imgToggle) { toggleQImg(imgToggle); return; }

      const opt = e.target.closest('.exam-opt');
      if (opt) {
        if (ink.active && ink.tool !== 'hand') return;
        if (session.activeSet && !session.activeSet.submitted) pickSetAnswer(opt.dataset.pick);
        else pickAnswer(opt.dataset.pick);
        return;
      }

      const self = e.target.closest('[data-self]');
      if (self) {
        if (ink.active && ink.tool !== 'hand') return;
        settle(self.dataset.self, ''); return;
      }

      if (e.target.closest('#reviewTimer')) { reviewTimerToggle(); return; }

      if (e.target.id === 'btnShowAns') {
        if (ink.active && ink.tool !== 'hand') return;
        showAnswerFallback(); return;
      }
      if (e.target.id === 'btnNext') { nextQuestion(); return; }
      if (e.target.id === 'btnBackToday') { closeSheet(); setTab('today'); return; }

      const del = e.target.closest('[data-del]');
      if (del) { deleteQuestion(del.dataset.del, true); return; }

      const cp = e.target.closest('[data-copy]');
      if (cp) {
        const q = findQ(cp.dataset.copy);
        copyText(L.singleMarkdown(q)).then((ok) => toast(ok ? 'Markdown 已复制' : '复制失败'));
        return;
      }

      const fsrsBtn = e.target.closest('[data-fsrs-rate]');
      if (fsrsBtn) {
        const rating = Number(fsrsBtn.dataset.fsrsRate);
        const fqid = fsrsBtn.dataset.fsrsQid;
        let q = null;
        let snap = null;
        if (fqid && session.activeSet) {
          q = findQ(fqid);
          snap = session.activeSet.fsrsSnaps[fqid];
        } else {
          const item = session.items[session.pos];
          q = item && item.type === 'single' ? findQ(item.id) : null;
          snap = session._lastFsrsSnap;
        }
        if (q && snap && window.CuotiFSRS) {
          const prevRight = fqid && session.activeSet && session.activeSet.results[fqid]
            ? !!session.activeSet.results[fqid].right
            : (snap.rating !== 1);
          const newRight = (rating !== 1);
          q.fsrs = snap.fsrs ? Object.assign({}, snap.fsrs) : undefined;
          q.consecutive_correct = snap.consecutive_correct;
          q.interval_index = snap.interval_index;
          q.status = snap.status;
          q.next_review = snap.next_review;
          q.review_count = snap.review_count;
          if (Array.isArray(q.review_history)) q.review_history = q.review_history.slice(0, snap.histLen);
          const nr = window.CuotiFSRS.apply(q, rating, state.today, snap.elapsed_sec);
          snap.rating = rating;
          if (Number.isInteger(snap.timingIdx) && session.timings[snap.timingIdx]) {
            session.timings[snap.timingIdx].right = newRight;
          }
          if (prevRight !== newRight) {
            if (newRight) {
              session.ok += 1;
              session.bad = Math.max(0, session.bad - 1);
              session.wrongIds = session.wrongIds.filter((id) => id !== q.id);
            } else {
              session.ok = Math.max(0, session.ok - 1);
              session.bad += 1;
              if (!session.wrongIds.includes(q.id)) session.wrongIds.push(q.id);
            }
            if (fqid && session.activeSet && session.activeSet._summaryRef) {
              session.activeSet._summaryRef.ok = Math.max(0, session.activeSet._summaryRef.ok + (newRight ? 1 : -1));
            }
          }
          if (fqid && session.activeSet && session.activeSet.results[fqid]) {
            session.activeSet.results[fqid].right = newRight;
            session.activeSet.results[fqid].nextReview = nr.next_review;
            session.activeSet.results[fqid].intervalDays = nr.interval_days;
            session.activeSet.results[fqid].status = q.status;
          }
          persist();
          renderNav();
          if (state.tab === 'today') renderToday();
          const line = $('#fbNextLine');
          if (line) line.textContent = `下次复盘 ${nr.next_review}（${nr.interval_days} 天后）${q.status === '已掌握' ? ' · 已掌握，退出队列' : ''} · FSRS 已调整`;
          $$('[data-fsrs-rate]').forEach((b) => { b.style.outline = b === fsrsBtn ? '2px solid currentColor' : ''; });
        }
        return;
      }

      if (e.target.id === 'btnToggleSelect') {
        if (state.selectMode) exitSelect();
        else { state.selectMode = true; state.selected.clear(); renderList(); }
        return;
      }

      const rChip = e.target.closest('#listReasonChips [data-reason]');
      if (rChip) { state.reasonFilter = rChip.dataset.reason; renderList(); return; }

      const schBtn = e.target.closest('#schedulerSeg button');
      if (schBtn) {
        setScheduler(schBtn.dataset.sch);
        $$('#schedulerSeg button').forEach((b) => b.classList.toggle('on', b === schBtn));
        toast(schBtn.dataset.sch === 'fsrs' ? '已切换为 FSRS 自适应复习' : '已切换为经典 D+1/3/7/14/30');
        return;
      }

      if (e.target.closest('[data-close]')) {
        const isScrim = e.target.classList.contains('scrim');
        const left = sessionRemainingQuestions();
        if (left > 0) {
          if (isScrim) return;
          if (!window.confirm(`本轮还剩 ${left} 题未完成，确定退出二刷？`)) return;
        }
        closeSheet();
        if (state.tab === 'today') renderToday();
        if (state.tab === 'list') renderList();
        renderNav(); renderTop();
        return;
      }

      // 列表筛选
      const sBtn = e.target.closest('#listStatusSeg button');
      if (sBtn) { state.statusFilter = sBtn.dataset.status; $$('#listStatusSeg button').forEach((b) => b.classList.toggle('on', b === sBtn)); renderList(); return; }
      const mBtn = e.target.closest('#listModuleSeg button');
      if (mBtn) { state.moduleFilter = mBtn.dataset.module; $$('#listModuleSeg button').forEach((b) => b.classList.toggle('on', b === mBtn)); renderList(); return; }

      // 分段选择（录入）
      const segs = [
        ['#addModule', 'module'], ['#fUserAnswer', 'userAnswer'], ['#fCorrect', 'correct'],
        ['#fSpeed', 'speed'], ['#fReason', 'reason'], ['#fChain', 'chain']
      ];
      for (const [sel, key] of segs) {
        const b = e.target.closest(sel + ' button');
        if (b) {
          const keep = key === 'module' || key === 'correct';
          state[key] = (keep || state[key] !== b.dataset.v) ? b.dataset.v : '';
          $$(sel + ' button', document).forEach((x) => x.classList.toggle('on', x.dataset.v === state[key]));
          return;
        }
      }

      // 设置：白板颜色
      const paperBtn = e.target.closest('#inkPaperSeg [data-ink-paper]');
      if (paperBtn) {
        inkSetPaper(paperBtn.dataset.inkPaper);
        return;
      }

      // 设置：预设
      const pBtn = e.target.closest('[data-preset]');
      if (pBtn) {
        const p = PRESETS.find((x) => x[0] === pBtn.dataset.preset);
        $('#apiBase').value = p[1]; $('#apiModel').value = p[2];
        setModelMsg(p[2] ? '当前：' + p[2] : '未选择模型');
        $$('#apiPresets button').forEach((b) => b.classList.toggle('on', b === pBtn));
        return;
      }
    });

    $('#batchDelete').addEventListener('click', batchDelete);
    $('#batchMaster').addEventListener('click', batchMaster);
    $('#batchExport').addEventListener('click', batchExport);

    $('#btnModelPick').addEventListener('click', () => openModelPicker());
    $('#btnFetchModels').addEventListener('click', fetchModels);

    $('#noteAdd').addEventListener('click', addNote);
    $('#noteInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addNote(); });
    const lSearch = $('#listSearch');
    if (lSearch) {
      let lsT = null;
      lSearch.addEventListener('input', () => {
        clearTimeout(lsT);
        lsT = setTimeout(() => { state.searchQuery = lSearch.value; renderList(); }, 160);
      });
    }
    const lSort = $('#listSort');
    if (lSort) lSort.addEventListener('change', () => { state.sortMode = lSort.value; renderList(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const pd = $('#printDoc');
        if (pd && pd.classList.contains('on')) { closePrintDoc(); return; }
        const cw = $('#cropWrap');
        if (cw && cw.classList.contains('on')) { cw.classList.remove('on'); return; }
        const sw = $('#sheetWrap');
        if (sw && sw.classList.contains('on')) {
          if (sessionRemainingQuestions() > 0) {
            if (!window.confirm('本轮二刷未完成，确定退出？')) return;
          }
          closeSheet();
        }
      }
    });
    const checkDayRollover = async () => {
      const nowToday = L.todayStr();
      if (nowToday !== state.today) {
        state.today = nowToday;
        try { state.notes = ((await DB.getDaily(state.today))?.notes) || []; } catch (_) { state.notes = []; }
        renderTop(); renderNav(); renderToday(); renderList(); if (state.tab === 'stats') renderStats();
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (inReviewSession && reviewTimer.running && !reviewTimer.stopped) reviewTimerPause(true);
      } else {
        checkDayRollover();
        if (inReviewSession && reviewTimer.paused && reviewTimer.autoPaused && !reviewTimer.stopped) reviewTimerResume();
      }
    });
    window.addEventListener('pagehide', () => {
      if (inReviewSession && reviewTimer.running && !reviewTimer.stopped) reviewTimerPause(true);
    });
    window.addEventListener('pageshow', checkDayRollover);

    const bEG = $('#btnEntryGemini'); if (bEG) bEG.addEventListener('click', () => openInputModeSheet('queueAI'));
    const bEA = $('#btnEntryAPI'); if (bEA) bEA.addEventListener('click', () => openInputModeSheet('vision'));
    $('#btnShotAgain').addEventListener('click', shootNextFromBar);
    $('#btnShotGo').addEventListener('click', () => { startPausedShots(); });
    $('#btnShotDrop').addEventListener('click', dropPausedShots);
    const bShotQ = $('#btnShotQueueAI'); if (bShotQ) bShotQ.addEventListener('click', () => { savePendingForExternalAI(visionBlobs); });
    const bRetryQ = $('#btnRetryQueueAI'); if (bRetryQ) bRetryQ.addEventListener('click', () => { savePendingForExternalAI(visionLastBlobs); });
    $('#btnOcrClear').addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      clearPendingImage();
      resetPageState();
      resetVisionState();
      $('#ocrStatus').textContent = '点上方入口，选择拍照、选图或粘贴文字';
      toast('已移除图片');
    });
    $('#btnRetryVision').addEventListener('click', (e) => {
      e.preventDefault();
      retryVision();
    });
    $('#fileCam').addEventListener('change', (e) => { handlePickedFiles(e.target, pickRoute); });
    $('#fileAlbum').addEventListener('change', (e) => { handlePickedFiles(e.target, pickRoute); });
    const askAttachOnly = () => {
      if (editingId) { toast('正在编辑已有题目，先点「取消」退出编辑再配图导入 JSON'); return; }
      if (visionBusy || attachImageBusy) { toast('正在处理图片或识题，稍等一下'); return; }
      $('#fileAttach').click();
    };
    const bJsonImg = $('#btnJsonImg');
    if (bJsonImg) bJsonImg.addEventListener('click', askAttachOnly);
    $('#btnJsonImgClear').addEventListener('click', () => {
      if (!pendingImage && !pendingPages.length) { toast('还没有配图'); return; }
      if (visionQuestions.length && visionSaved.some((v) => !v)) {
        if (!window.confirm('还有没保存的 AI 识题，移除配图后它们会变成无图题。继续？')) return;
      }
      clearPendingImage();
      resetPageState();
      resetVisionState();
      visionStatus('已移除配图，可以重新配原图或直接粘贴文字。');
      toast('已移除配图');
    });
    $('#fileAttach').addEventListener('change', (e) => { handlePickedFiles(e.target, 'attach'); });
    $('#vbPrev').addEventListener('click', () => visionMove(-1));
    $('#vbNext').addEventListener('click', () => visionMove(1));
    $('#vbAll').addEventListener('click', saveAllVision);
    $('#vbExit').addEventListener('click', visionExit);
    wireCrop();
    wireListGestures();
    wireIosZoomGuard();
    $('#toast').addEventListener('click', (e) => {
      if (!e.target.closest('#toastAct')) return;
      const fn = toastAct;
      hideToast();
      if (fn) fn();
    });

    $('#btnSave').addEventListener('click', onSaveClick);
    $('#btnAI').addEventListener('click', aiFill);
    $('#btnJudgeChain').addEventListener('click', judgeChain);
    $('#btnPrompt').addEventListener('click', copyPrompt);

    $('#btnJsonClip').addEventListener('click', async () => {
      try {
        if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error('这个浏览器不让直接读剪贴板');
        const t = await navigator.clipboard.readText();
        if (!t || !t.trim()) { toast('剪贴板是空的'); return; }
        $('#jsonPaste').value = t;
        toast('已读入剪贴板，点「导入并保存」');
      } catch (e) {
        toast('读不到剪贴板：长按上面的框手动粘贴');
      }
    });

    $('#btnJsonAdd').addEventListener('click', async () => {
      const txt = $('#jsonPaste').value.trim();
      if (!txt) { toast('先粘贴 JSON'); return; }
      const btn = $('#btnJsonAdd');
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        const r = await importPayload(txt, gather(), { attachImage: true });
        const msg = importMsg(r);
        const tip = (!r.added && r.why && r.why.noText) ? '：这份 JSON 没带题干，先在表单填好题干再导入，会自动补上' : '';
        $('#dataMsg').textContent = msg + tip;
        if (r.added) $('#jsonPaste').value = '';
        toast(msg + tip);
        if (r.added) setTab('list');
      } catch (e) { toast('导入失败：' + String((e && e.message) || e).slice(0, 110)); }
      finally { btn.disabled = false; }
    });

    $('#btnApiSave').addEventListener('click', () => {
      const f = apiForm();
      saveApi(f);
      setModelMsg(f.model ? '当前：' + f.model : '未选择模型');
      toast('接口配置已保存');
    });
    $('#btnApiTest').addEventListener('click', async () => {
      const msg = $('#apiTestMsg');
      msg.textContent = '测试中…';
      try {
        const cfg = { base: $('#apiBase').value.trim(), model: $('#apiModel').value.trim(), key: $('#apiKey').value.trim() };
        saveApi(cfg);
        const r = await fetch(cfg.base.replace(/\/$/, '') + '/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key },
          body: JSON.stringify({ model: cfg.model, messages: [{ role: 'user', content: '回复 ok' }], max_tokens: 8 })
        });
        if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 120)}`);
        msg.textContent = '连通正常';
        msg.style.color = 'var(--green)';
      } catch (e) { msg.textContent = '失败：' + (e.message || e); msg.style.color = 'var(--red)'; }
    });

    $('#btnExportMd').addEventListener('click', () => openExportSheet(state.idx.questions.slice()));
    $('#btnExportMdText').addEventListener('click', exportMd);
    $('#btnExportJson').addEventListener('click', exportJson);
    $('#btnImportJson').addEventListener('click', () => $('#fileImport').click());
    $('#fileImport').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try { await importFromFile(f); } catch (err) { toast('导入失败：' + String((err && err.message) || err).slice(0, 110)); }
    });
    $('#btnWipe').addEventListener('click', async () => {
      if (!confirm('清空后本机所有错题、记录、图片都会消失，且无法恢复。确定？')) return;
      if (!confirm('再确认一次：真的清空？')) return;
      if (CLOUD) {
        try { await CLOUD.disconnect(); } catch (_) {}
        try { if (CLOUD.resetState) await CLOUD.resetState(); } catch (_) {}
      }
      await DB.wipe();
      state.idx = { meta: { last_seq: 0 }, questions: [] };
      state.notes = [];
      toast('已清空');
      setTab('today');
    });

    /* 云端同步（Supabase） */
    if ($('#btnCloudSave') && CLOUD) {
      const afterSync = async () => {
        state.idx = await DB.getIndex();
        renderToday(); renderList(); renderStats(); renderNav(); renderTop();
      };

      $('#btnCloudSave').addEventListener('click', async () => {
        const space = $('#cloudSpace').value.trim();
        if (!space) { cloudMsg('先填空间码', 'err'); return; }
        const btn = $('#btnCloudSave');
        btn.disabled = true;
        try {
          const prev = CLOUD.getCfg();
          const changedSpace = prev.space !== space;
          CLOUD.setCfg({ space, enabled: true, status: 'connecting', lastErr: '', lastPullTs: changedSpace ? 0 : (prev.lastPullTs || 0) });
          await CLOUD.reconnect();
          const pushed = await CLOUD.pushAll((t) => cloudMsg(t));
          const total = (CLOUD.getCfg().lastCount) || state.idx.questions.length;
          cloudMsg('已连接 · 云端 ' + total + ' 题' + (pushed ? ' · 本次上传 ' + pushed + ' 题' : ''), 'ok');
          toast('云端已连接');
          await afterSync();
        } catch (e) {
          cloudMsg('连接失败：' + ((e && e.message) || e), 'err');
        } finally { btn.disabled = false; renderCloud(); }
      });

      $('#btnCloudSync').addEventListener('click', async () => {
        const btn = $('#btnCloudSync');
        btn.disabled = true;
        try {
          const r = await CLOUD.syncNow((t) => cloudMsg(t));
          cloudMsg('同步完成 · 云端 ' + r.total + ' 题' + (r.pushed ? ' · 上传 ' + r.pushed + ' 题' : ''), 'ok');
          toast('已同步');
          await afterSync();
        } catch (e) {
          cloudMsg('同步失败：' + ((e && e.message) || e), 'err');
        } finally { btn.disabled = false; }
      });

      $('#btnCloudOff').addEventListener('click', async () => {
        await CLOUD.disconnect();
        cloudMsg('已断开。本地数据还在，重填空间码即可再连。', '');
        renderCloud();
      });
    }

    /* 云端同步 */
    if ($('#btnSyncSave') && SYNC) {
      $('#btnSyncSave').addEventListener('click', async () => {
        const token = $('#syncToken').value.trim();
        if (!token) { syncMsg('先填 Token', 'err'); return; }
        const old = SYNC.getCfg();
        SYNC.setCfg({ token, gistId: old.token === token ? old.gistId : '', lastErr: '' });
        syncMsg('正在验证 Token…');
        try {
          const login = await SYNC.testToken(token);
          syncMsg('已连接 @' + login + '，点下面「立即上传」就行', 'ok');
          toast('Token 可用：@' + login);
        } catch (e) {
          syncMsg('验证失败：' + ((e && e.message) || e), 'err');
        }
      });

      $('#btnSyncTest').addEventListener('click', async () => {
        const token = $('#syncToken').value.trim() || SYNC.getCfg().token;
        if (!token) { syncMsg('先填 Token', 'err'); return; }
        syncMsg('测试中…');
        try {
          const login = await SYNC.testToken(token);
          syncMsg('连接正常：@' + login, 'ok');
        } catch (e) {
          syncMsg('连接失败：' + ((e && e.message) || e), 'err');
        }
      });

      $('#btnSyncPush').addEventListener('click', async () => {
        const cfg = SYNC.getCfg();
        if (!cfg.token) { syncMsg('先填 Token 并保存', 'err'); return; }
        if (!confirm('把本机的错题和图片上传到云端？\n云端已有的题目会以本机为准。')) return;
        const btn = $('#btnSyncPush');
        btn.disabled = true;
        try {
          const r = await SYNC.push({ onStep: (t) => syncMsg(t) });
          syncMsg('上传完成：' + r.count + ' 题 / ' + r.images + ' 张图（' + fmtAt(r.at) + '）', 'ok');
          toast('已上传 ' + r.count + ' 题');
        } catch (e) {
          syncMsg('上传失败：' + ((e && e.message) || e), 'err');
        } finally { btn.disabled = false; }
      });

      $('#btnSyncPull').addEventListener('click', async () => {
        const cfg = SYNC.getCfg();
        if (!cfg.token) { syncMsg('先填 Token 并保存', 'err'); return; }
        if (!confirm('从云端拉取到本机？\n同一题以复盘次数多的为准，本机独有的会保留。')) return;
        const btn = $('#btnSyncPull');
        btn.disabled = true;
        try {
          const r = await SYNC.pull({ onStep: (t) => syncMsg(t) });
          state.idx = await DB.getIndex();
          renderToday(); renderList(); renderStats(); renderNav(); renderTop();
          syncMsg('恢复完成：新增 ' + r.added + ' 题、更新 ' + r.updated + ' 题、还原图片 ' + r.images + ' 张，本机共 ' + r.total + ' 题', 'ok');
          toast('已恢复 ' + r.added + ' 题');
        } catch (e) {
          syncMsg('恢复失败：' + ((e && e.message) || e), 'err');
        } finally { btn.disabled = false; }
      });

      $('#syncAuto').addEventListener('change', (e) => {
        SYNC.setCfg({ auto: !!e.target.checked });
        toast(e.target.checked ? '已开启：改动后自动上传' : '已关闭自动上传');
      });
    }
  }

  /* ---------- 启动 ---------- */
  async function migrateLegacySets() {
    const byPage = new Map();
    state.idx.questions.forEach((q) => {
      if (q.set_id || q.module !== '资料分析' || !q.page_key) return;
      if (!byPage.has(q.page_key)) byPage.set(q.page_key, []);
      byPage.get(q.page_key).push(q);
    });
    let changed = false;
    byPage.forEach((list, page) => {
      if (list.length < 2) return;
      const id = 'set-legacy-' + page;
      const rank = (x) => parseInt(x.question_no, 10) || 0;
      list.sort((a, b) => rank(a) - rank(b) || String(a.id).localeCompare(String(b.id)));
      list.forEach((q, i) => {
        q.set_id = id;
        q.set_title = '材料题组';
        q.set_index = i + 1;
        changed = true;
      });
    });
    if (changed) await persist();
  }

  async function boot() {
    state.idx = await DB.getIndex();
    await migrateLegacySets();
    const daily = await DB.getDaily(state.today);
    state.notes = daily.notes || [];
    renderAddSegs();
    renderSettings();
    wire();
    setTab('today');
    if (CLOUD) {
      CLOUD.setOnChange(async () => {
        state.idx = await DB.getIndex();
        renderToday(); renderList(); renderStats(); renderNav(); renderTop();
      });
      renderCloud();
      CLOUD.init().catch(() => {});
    }
    const cfg = loadApi();
    $('#apiHint').innerHTML = cfg.key
      ? `当前接口：<b>${esc(cfg.model)}</b>。识图必须用 <b>deepseek-flash</b>（V4 Flash）；deepseek-chat 已弃用且不支持图片。`
      : '未配置接口时，可先用「复制提示词」走对话；要让 App 直接识图，需在设置里填 DeepSeek Key。';
    if (location.protocol === 'file:') {
      console.warn('PWA 需要 https 或 localhost 才能装到主屏幕');
    }
  }

  boot();
})();
