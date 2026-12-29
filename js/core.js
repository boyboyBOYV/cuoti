/* 错题本核心逻辑：与 scripts/cli.js 逐条对齐（间隔、归档、统计、导出） */
(function (root) {
  const INTERVALS = [1, 3, 7, 14, 30];

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function todayStr() { return ymd(new Date()); }
  function compactToday() { const d = new Date(); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; }
  function compactDate(dateStr) { return String(dateStr || todayStr()).replace(/-/g, ''); }

  function addDays(dateStr, n) {
    const [y, m, dd] = dateStr.split('-').map(Number);
    const d = new Date(y, m - 1, dd);
    d.setDate(d.getDate() + n);
    return ymd(d);
  }

  function slug(s) { return String(s || '').replace(/[\\/:*?"<>|\r\n\t]/g, '').trim(); }

  function seqOfId(id) {
    const m = String(id || '').match(/-(\d+)$/);
    return m ? parseInt(m[1], 10) : 0;
  }

  function maxSeqOf(questions) {
    let max = 0;
    for (const q of questions || []) max = Math.max(max, seqOfId(q && q.id));
    return max;
  }

  /* 新编号：年月日-当日第几题-总第几题，例如 20261217-01-31 */
  function nextDailySeq(questions, today) {
    const day = today || todayStr();
    const datePart = compactDate(day);
    let max = 0, count = 0;
    for (const q of questions || []) {
      const id = String((q && q.id) || '');
      const m = id.match(/^(\d{8})-(\d+)-(\d+)$/);
      if (m && m[1] === datePart) max = Math.max(max, parseInt(m[2], 10));
      if (q && (q.created === day || id.startsWith(datePart + '-'))) count += 1;
    }
    return Math.max(max, count) + 1;
  }

  function makeRecord(raw, opts) {
    const today = opts.today || todayStr();
    const seq = Number(opts.seq) || 1;
    const daySeq = Number(opts.daySeq) || 1;
    return {
      id: `${compactDate(today)}-${String(daySeq).padStart(2, '0')}-${String(seq).padStart(2, '0')}`,
      created: today,
      module: slug(raw.module) || '未分类',
      question_no: String(raw.question_no || '').trim(),
      question_type: slug(raw.question_type) || '未分类',
      material: String(raw.material || '').trim(),
      set_id: String(raw.set_id || '').trim() || null,
      set_title: String(raw.set_title || '').trim(),
      set_index: Number(raw.set_index) || 0,
      page_key: String(raw.page_key || '').trim() || null,
      page_keys: Array.isArray(raw.page_keys) ? raw.page_keys.map((x) => String(x)).filter(Boolean) : [],
      tags: Array.isArray(raw.tags) ? raw.tags : [],
      question_text: String(raw.question_text).trim(),
      options: raw.options || null,
      user_answer: raw.user_answer || null,
      correct_answer: String(raw.correct_answer).trim(),
      explanation: String(raw.explanation || '').trim(),
      method: String(raw.method || '').trim(),
      error_reason: String(raw.error_reason || '未说明').trim(),
      error_chain: String(raw.error_chain || '').trim(),
      error_chain_note: String(raw.error_chain_note || '').trim(),
      fix: String(raw.fix || '').trim(),
      speed_note: String(raw.speed_note || '').trim(),
      status: '待二刷',
      next_review: addDays(today, INTERVALS[0]),
      interval_index: 0,
      review_count: 0,
      consecutive_correct: 0,
      review_history: []
    };
  }

  function validate(raw) {
    if (!raw || typeof raw !== 'object') return 'payload 必须是 JSON 对象';
    const required = ['question_text', 'module', 'correct_answer'];
    const missing = required.filter((k) => !raw[k] || !String(raw[k]).trim());
    if (missing.length) return `缺少必填字段: ${missing.join(', ')}`;
    return null;
  }

  /* ---------- 宽松导入：豆包直接贴过来也要认 ---------- */
  const ALIAS = {
    question_text: ['question_text', 'questionText', 'question', 'stem', 'text', '题干', '题目', '题目内容', '题目文本', '题目原文', '原题'],
    question_type: ['question_type', 'questionType', 'type', '题型', '小题型', '考点'],
    question_no: ['question_no', 'questionNo', 'number', 'no', '题号', '序号'],
    material: ['material', 'materials', 'passage', 'shared_material', '材料', '共用材料', '资料', '材料原文'],
    set_id: ['set_id', 'setId', 'group_id', 'groupId', '题组', '题组编号', '套题编号', '材料组'],
    set_title: ['set_title', 'setTitle', 'group_title', 'groupTitle', '题组名', '题组标题', '套题名'],
    set_index: ['set_index', 'setIndex', 'group_index', 'groupIndex', '题组内序号', '小题序号'],
    page_key: ['page_key', 'pageKey', 'page', '页面图', '页面'],
    page_keys: ['page_keys', 'pageKeys', 'pages', '页面图列表', '页面列表'],
    module: ['module', 'section', 'category', '模块', '板块', '科目', '大类', '所属模块'],
    correct_answer: ['correct_answer', 'correctAnswer', 'correct', 'answer', 'right_answer', 'rightAnswer', '正确答案', '答案', '正确选项', '正解'],
    user_answer: ['user_answer', 'userAnswer', 'my_answer', 'myAnswer', 'mine', '我的答案', '我的选项', '作答', '错选', '我选', '错选答案'],
    explanation: ['explanation', 'analysis', 'explain', 'commentary', '解析', '答案解析', '详解', '分析', '讲解'],
    method: ['method', 'approach', 'technique', '方法', '解法', '技巧', '解题方法'],
    tags: ['tags', 'tag', 'knowledge', 'points', '知识点', '标签', '考点标签'],
    error_reason: ['error_reason', 'errorReason', 'reason', 'cause', '错因', '错误原因', '错因归类'],
    error_chain: ['error_chain', 'errorChain', 'chain', 'stage', '环节', '错误环节', '断点环节'],
    error_chain_note: ['error_chain_note', 'errorChainNote', 'chain_note', 'chainNote', 'note', '环节说明', '断点说明', '断点', '卡点'],
    fix: ['fix', 'action', 'next_action', 'nextAction', '固定动作', '下次动作', '下次同类题的固定动作', '修正策略', '对策'],
    speed_note: ['speed_note', 'speedNote', 'speed', '速算判定', '速算'],
    status: ['status', '状态', '二刷状态'],
    next_review: ['next_review', 'nextReview', '下次复盘', '下次复习'],
    options: ['options', 'option', 'choices', 'options_text', '选项', '备用选项'],
    id: ['id', '编号', '题号']
  };

  function pickField(o, names) {
    if (!o || typeof o !== 'object') return undefined;
    for (const n of names) {
      if (o[n] !== undefined && o[n] !== null && String(o[n]).trim() !== '') return o[n];
    }
    const lower = {};
    for (const k of Object.keys(o)) lower[String(k).toLowerCase().replace(/[\s_\-]/g, '')] = o[k];
    for (const n of names) {
      const v = lower[String(n).toLowerCase().replace(/[\s_\-]/g, '')];
      if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return undefined;
  }

  function normOptions(v) {
    if (v === undefined || v === null || v === '') return null;
    if (Array.isArray(v)) {
      const out = {};
      v.slice(0, 8).forEach((item, i) => {
        const letter = 'ABCDEFGH'[i];
        if (item && typeof item === 'object') {
          const lab = String(pickField(item, ['label', 'key', 'option', '选项', '字母']) || letter).toUpperCase().replace(/[^A-H]/g, '') || letter;
          const txt = pickField(item, ['text', 'value', 'content', '内容', '选项内容']);
          out[lab] = String(txt === undefined ? '' : txt).trim();
          return;
        }
        out[letter] = String(item).replace(/^\s*[[(（]?[A-Ha-h][)\]）]?\s*[.、．:：]\s*/, '').trim();
      });
      return Object.keys(out).length ? out : null;
    }
    if (typeof v === 'string') {
      const out = {};
      v.split(/\n+/).forEach((line) => {
        const m = line.match(/^\s*[[(（]?([A-Ha-h])[)\]）]?\s*[.、．:：)]?\s*([\s\S]+)$/);
        if (m) out[m[1].toUpperCase()] = m[2].trim();
      });
      return Object.keys(out).length >= 2 ? out : null;
    }
    if (typeof v === 'object') {
      const out = {};
      Object.keys(v).forEach((k) => {
        const key = String(k).toUpperCase().replace(/[^A-H]/g, '');
        out[key || String(k)] = String(v[k]).trim();
      });
      return Object.keys(out).length ? out : null;
    }
    return null;
  }

  function normAnswer(v) {
    if (v === undefined || v === null) return '';
    let s = String(v).trim().toUpperCase();
    s = s.replace(/^(正确答案|参考答案|答案|ANSWER|答案选|选)\s*[:：]?\s*/i, '').replace(/[。.，,、\s]/g, '');
    if (/^[1-9]$/.test(s)) return 'ABCDEFGH'[Number(s) - 1] || s;
    const m = s.match(/^[（(【[]?([A-H])[)）】\]]?/);
    return m ? m[1] : s.slice(0, 4);
  }

  function normTags(v) {
    if (v === undefined || v === null || v === '') return [];
    if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
    return String(v).split(/[、,，;；|\s]+/).map((x) => x.trim()).filter(Boolean);
  }

  function normalizeQuestion(q) {
    if (!q || typeof q !== 'object') return null;
    const out = {};
    out.question_text = String(pickField(q, ALIAS.question_text) || '').replace(/\\n/g, '\n').trim();
    out.question_type = String(pickField(q, ALIAS.question_type) || '').trim();
    out.question_no = String(pickField(q, ALIAS.question_no) || '').trim();
    out.material = String(pickField(q, ALIAS.material) || '').trim();
    const sid = pickField(q, ALIAS.set_id);
    if (sid !== undefined) out.set_id = String(sid).trim();
    const stt = pickField(q, ALIAS.set_title);
    if (stt !== undefined) out.set_title = String(stt).trim();
    const sidx = pickField(q, ALIAS.set_index);
    if (sidx !== undefined) out.set_index = Number(sidx) || 0;
    const safeKey = (s) => String(s || '').trim().replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80);
    const pk = pickField(q, ALIAS.page_key);
    if (pk !== undefined) { const spk = safeKey(pk); if (spk) out.page_key = spk; }
    const pks = pickField(q, ALIAS.page_keys);
    if (pks !== undefined) out.page_keys = (Array.isArray(pks) ? pks : [pks]).map(safeKey).filter(Boolean);
    out.module = String(pickField(q, ALIAS.module) || '').trim();
    out.correct_answer = normAnswer(pickField(q, ALIAS.correct_answer));
    const ua = pickField(q, ALIAS.user_answer);
    out.user_answer = ua === undefined ? null : (normAnswer(ua) || null);
    out.explanation = String(pickField(q, ALIAS.explanation) || '').trim();
    out.method = String(pickField(q, ALIAS.method) || '').trim();
    out.tags = normTags(pickField(q, ALIAS.tags));
    const er = pickField(q, ALIAS.error_reason);
    if (er !== undefined) out.error_reason = String(er).trim();
    const ec = pickField(q, ALIAS.error_chain);
    if (ec !== undefined) out.error_chain = String(ec).trim();
    const en = pickField(q, ALIAS.error_chain_note);
    if (en !== undefined) out.error_chain_note = String(en).trim();
    const fx = pickField(q, ALIAS.fix);
    if (fx !== undefined) out.fix = String(fx).trim();
    const sp = pickField(q, ALIAS.speed_note);
    if (sp !== undefined) out.speed_note = String(sp).trim();
    out.options = normOptions(pickField(q, ALIAS.options));
    const st = pickField(q, ALIAS.status);
    if (st !== undefined) {
      const sv = String(st).trim();
      if (sv === '待二刷' || sv === '已掌握') out.status = sv;
    }
    const nr = pickField(q, ALIAS.next_review);
    if (nr !== undefined) {
      const nv = String(nr).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(nv)) out.next_review = nv;
    }
    const id = pickField(q, ALIAS.id);
    if (id !== undefined) {
      const sidClean = String(id).trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
      if (sidClean) out.id = sidClean;
    }
    ['interval_index', 'review_count', 'consecutive_correct', 'review_history', 'created', 'fsrs', 'imgs', 'u'].forEach((k) => {
      if (q[k] !== undefined) out[k] = q[k];
    });
    // 题干和答案都空 → 视为无效，交给上层统计
    if (!out.question_text && !out.correct_answer) return null;
    if (!out.module) out.module = '未分类';
    if (!out.question_type) out.question_type = '未分类';
    if (!out.correct_answer) out.correct_answer = '';
    return out;
  }

  function hasQuestionFields(o) {
    return !!(o && typeof o === 'object' && (pickField(o, ALIAS.question_text) !== undefined || pickField(o, ALIAS.correct_answer) !== undefined));
  }

  function toList(v) {
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') {
      for (const k of ['questions', 'items', 'list', 'records', 'result', '错题', '错题本', 'data']) {
        const inner = v[k];
        if (Array.isArray(inner)) return inner;
        if (inner && typeof inner === 'object') {
          const l = toList(inner);
          if (l.length) return l;
        }
      }
      if (hasQuestionFields(v)) return [v];
      const vals = Object.values(v).filter((x) => hasQuestionFields(x));
      if (vals.length) return vals;
    }
    return [];
  }

  function parseLoose(text) {
    const raw = String(text === undefined || text === null ? '' : text)
      .replace(/^\uFEFF/, '')
      .replace(/[\u200B-\u200D\u2060]/g, '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!raw) throw new Error('内容是空的');

    const fenced = (raw.match(/```[a-zA-Z]*\s*\n?([\s\S]*?)```/) || [null, raw])[1].trim();
    const cut = (s) => {
      const a = s.search(/[[{]/);
      if (a < 0) return s;
      const b = Math.max(s.lastIndexOf(']'), s.lastIndexOf('}'));
      return b > a ? s.slice(a, b + 1) : s.slice(a);
    };
    const noTail = (s) => s.replace(/,(\s*[}\]])/g, '$1');
    const punctFix = (s) => {
      let out = '';
      let inStr = false;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (inStr) {
          if (ch === '\\') { out += ch + (s[i + 1] || ''); i++; continue; }
          if (ch === '"') { inStr = false; out += ch; continue; }
          if ((ch === '”' || ch === '’') && /^\s*[:：,，\]}]/.test(s.slice(i + 1))) { inStr = false; out += '"'; continue; }
          out += ch; continue;
        }
        if (ch === '"') { inStr = true; out += ch; continue; }
        if (ch === '“' || ch === '‘') { inStr = true; out += '"'; continue; }
        if (ch === '，') { out += ','; continue; }
        if (ch === '：') { out += ':'; continue; }
        if (ch === '｛') { out += '{'; continue; }
        if (ch === '｝') { out += '}'; continue; }
        if (ch === '［') { out += '['; continue; }
        if (ch === '］') { out += ']'; continue; }
        out += ch;
      }
      return out;
    };
    const smartQuotes = (s) => (!s.includes('"') ? s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'") : s);
    const asArray = (s) => '[' + s.replace(/}\s*\{/g, '},{').replace(/^\s*\[/, '').replace(/\]\s*$/, '') + ']';

    const tries = [
      raw,
      fenced,
      cut(fenced),
      noTail(cut(fenced)),
      noTail(punctFix(cut(fenced))),
      noTail(punctFix(smartQuotes(cut(fenced)))),
      noTail(smartQuotes(punctFix(cut(fenced)))),
      noTail(asArray(cut(fenced))),
      noTail(punctFix(asArray(cut(fenced))))
    ];

    let firstErr = null;
    for (const t of tries) {
      if (!t) continue;
      try {
        let v = JSON.parse(t);
        if (typeof v === 'string') v = JSON.parse(v);
        if (v !== null && typeof v === 'object') return v;
      } catch (e) {
        if (!firstErr) firstErr = e;
      }
    }
    throw new Error('这段不像 JSON：' + String((firstErr && firstErr.message) || '').slice(0, 60));
  }

  function readImport(text) {
    const v = parseLoose(text);
    const list = toList(v).map(normalizeQuestion).filter(Boolean);
    if (!list.length) throw new Error('没找到题目：需要数组、单个题目对象，或带 questions 字段的对象');
    return list;
  }

  function normalizeQuestions(value) {
    const list = toList(value).map(normalizeQuestion).filter(Boolean);
    if (!list.length) throw new Error('没找到题目：需要数组、单个题目对象，或带 questions 字段的对象');
    return list;
  }

  function applyReview(q, result, today, elapsedSec) {
    today = today || todayStr();
    if (result === 'correct') {
      q.consecutive_correct = (q.consecutive_correct || 0) + 1;
      q.interval_index = Math.min((q.interval_index || 0) + 1, INTERVALS.length - 1);
      if (q.consecutive_correct >= 2) q.status = '已掌握';
    } else if (result === 'incorrect') {
      q.consecutive_correct = 0;
      q.interval_index = 0;
      q.status = '待二刷';
    } else {
      throw new Error('result 只能是 correct 或 incorrect');
    }
    q.review_count = (q.review_count || 0) + 1;
    q.next_review = addDays(today, INTERVALS[q.interval_index]);
    if (!Array.isArray(q.review_history)) q.review_history = [];
    const entry = { date: today, result, next_review: q.next_review };
    if (Number.isFinite(elapsedSec) && elapsedSec > 0) entry.elapsed_sec = Math.round(elapsedSec);
    q.review_history.push(entry);
    return {
      status: q.status,
      next_review: q.next_review,
      interval_days: INTERVALS[q.interval_index],
      consecutive_correct: q.consecutive_correct
    };
  }

  function dueList(questions, today) {
    today = today || todayStr();
    return questions.filter((q) => q.status === '待二刷' && q.next_review <= today);
  }

  function stats(questions, today) {
    today = today || todayStr();
    const byModule = {};
    const byReason = {};
    for (const q of questions) {
      byModule[q.module] = (byModule[q.module] || 0) + 1;
      byReason[q.error_reason] = (byReason[q.error_reason] || 0) + 1;
    }
    const due = dueList(questions, today);
    const mastered = questions.filter((q) => q.status === '已掌握').length;
    return {
      total: questions.length,
      mastered,
      pending: questions.length - mastered,
      due_today: due.length,
      by_module: byModule,
      by_reason: byReason,
      recent: questions.slice(-5).map((q) => ({ id: q.id, module: q.module, question_type: q.question_type, status: q.status }))
    };
  }

  function exportMarkdown(questions, today) {
    today = today || todayStr();
    const st = stats(questions, today);
    const lines = [];
    lines.push('# 行测错题本合集');
    lines.push('');
    lines.push(`- 导出日期：${today}`);
    lines.push(`- 错题总数：${st.total}｜已掌握：${st.mastered}｜待二刷：${st.pending}｜今日到期：${st.due_today}`);
    lines.push(`- 按模块：${Object.entries(st.by_module).map(([k, v]) => `${k} ${v} 题`).join('；') || '无'}`);
    lines.push('');
    const sorted = [...questions].sort((a, b) => String(a.id).localeCompare(String(b.id), 'zh'));
    const units = [];
    const seenSets = new Set();
    for (const q of sorted) {
      const sid = String(q.set_id || '').trim();
      if (!sid) {
        units.push({ module: q.module, question_type: q.question_type, set: false, members: [q] });
        continue;
      }
      if (seenSets.has(sid)) continue;
      seenSets.add(sid);
      const members = questions.filter((x) => String(x.set_id || '').trim() === sid)
        .sort((a, b) => (Number(a.set_index) || 0) - (Number(b.set_index) || 0) || String(a.id).localeCompare(String(b.id), 'zh'));
      units.push({
        module: members[0].module,
        question_type: '材料题组',
        set: true,
        title: members[0].set_title || '材料题组',
        members
      });
    }
    units.sort((a, b) => (a.module + a.question_type).localeCompare(b.module + b.question_type, 'zh'));
    let cur = '';
    const questionBody = (q) => {
      const out = [];
      out.push(`- 我的答案：${q.user_answer || '（未作答）'}　正确答案：${q.correct_answer}`);
      out.push(`- 错因：${q.error_reason}${q.error_chain ? '（' + q.error_chain + '）' : ''}｜方法：${q.method || '—'}`);
      out.push('');
      out.push(q.question_text);
      if (q.options && Object.keys(q.options).length) {
        out.push('');
        for (const [k, v] of Object.entries(q.options)) out.push(`${k}. ${v}`);
      }
      out.push('');
      out.push(`**解析**：${q.explanation || '（无）'}`);
      if (q.fix) out.push(`**下次固定动作**：${q.fix}`);
      return out;
    };
    for (const unit of units) {
      const key = `${unit.module} / ${unit.set ? '材料题组' : unit.question_type}`;
      if (key !== cur) {
        cur = key;
        lines.push('');
        lines.push(`## ${key}`);
        lines.push('');
      }
      if (unit.set) {
        lines.push(`### ${unit.title}（${unit.members.length} 题）`);
        lines.push('');
        const material = (unit.members.find((q) => q.material) || {}).material || '';
        if (material) {
          lines.push('**材料**：');
          lines.push('');
          lines.push(material);
          lines.push('');
        }
        unit.members.forEach((q, i) => {
          lines.push(`#### 第 ${q.question_no || i + 1} 题　${q.id}　${q.status}`);
          lines.push('');
          lines.push(...questionBody(q));
          lines.push('');
        });
        continue;
      }
      const q = unit.members[0];
      lines.push(`### ${q.id}　${q.status}`);
      lines.push('');
      if (q.material) {
        lines.push('**材料**：');
        lines.push('');
        lines.push(q.material);
        lines.push('');
      }
      lines.push(...questionBody(q));
      lines.push('');
    }
    return lines.join('\n');
  }

  function singleMarkdown(q, extraMaterial) {
    const material = q.material || String(extraMaterial || '').trim();
    const lines = [];
    lines.push(`# ${q.created} · ${q.module} · ${q.question_type}`);
    lines.push('');
    lines.push(`- 知识点标签：${(q.tags || []).join('、') || '无'}`);
    lines.push(`- 我的答案：${q.user_answer || '（未作答）'}　正确答案：${q.correct_answer}`);
    lines.push(`- 错因：${q.error_reason}${q.error_chain ? '（错误环节：' + q.error_chain + (q.error_chain_note ? ' · ' + q.error_chain_note : '') + '）' : ''}`);
    lines.push(`- 方法：${q.method || '—'}${q.speed_note ? '｜速算判定：' + q.speed_note : ''}`);
    lines.push('');
    lines.push('## 题目');
    lines.push('');
    if (material) { lines.push('**材料**'); lines.push(''); lines.push(material); lines.push(''); }
    lines.push(q.question_text);
    if (q.options && Object.keys(q.options).length) {
      lines.push('');
      lines.push('## 选项');
      lines.push('');
      for (const [k, v] of Object.entries(q.options)) lines.push(`${k}. ${v}`);
    }
    lines.push('');
    lines.push('## 解析');
    lines.push('');
    lines.push(q.explanation || '（无解析）');
    if (q.fix) { lines.push(''); lines.push(`**下次同类题的固定动作**：${q.fix}`); }
    lines.push('');
    lines.push(`> 二刷状态：${q.status}｜下次复盘：${q.next_review}`);
    return lines.join('\n');
  }

  function relativeLabel(dateStr, today) {
    if (!dateStr) return '未排期';
    today = today || todayStr();
    const target = new Date(String(dateStr).slice(0, 10) + 'T00:00:00');
    const base = new Date(String(today).slice(0, 10) + 'T00:00:00');
    if (isNaN(target.getTime()) || isNaN(base.getTime())) return '未排期';
    const d = Math.round((target - base) / 86400000);
    if (d < 0) return `逾期 ${Math.abs(d)} 天`;
    if (d === 0) return '今天';
    if (d === 1) return '明天';
    return `${d} 天后`;
  }

  root.CuotiLogic = {
    INTERVALS, todayStr, compactToday, compactDate, addDays, slug, makeRecord, validate,
    seqOfId, maxSeqOf, nextDailySeq,
    applyReview, dueList, stats, exportMarkdown, singleMarkdown, relativeLabel,
    parseLoose, readImport, normalizeQuestions, normalizeQuestion, normOptions, normAnswer
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
if (typeof module !== 'undefined') module.exports = (typeof globalThis !== 'undefined' ? globalThis : this).CuotiLogic;
