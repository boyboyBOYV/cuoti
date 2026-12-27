/* FSRS-4.5 自适应间隔复习引擎（零依赖，兼容经典 D+1/3/7/14/30） */
(function (root) {
  'use strict';
  const W = [
    0.4, 0.6, 2.4, 5.8,
    4.93, 0.94, 0.86, 0.01,
    1.49, 0.14, 0.94, 2.18,
    0.05, 0.34, 1.26, 0.29, 2.61
  ];
  const DECAY = -0.5;
  const FACTOR = Math.pow(0.9, 1 / DECAY) - 1; // 19/81
  const DESIRED_RETENTION = 0.9;
  const MAX_DAYS = 120;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function addDays(dateStr, days) {
    const p = String(dateStr).split('-').map(Number);
    const d = new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
    d.setDate(d.getDate() + Math.max(1, Math.round(days)));
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function diffDays(fromStr, toStr) {
    const a = new Date(String(fromStr) + 'T00:00:00');
    const b = new Date(String(toStr) + 'T00:00:00');
    if (isNaN(a.getTime()) || isNaN(b.getTime())) return 0;
    return Math.max(0, Math.round((b - a) / 86400000));
  }

  function initDifficulty(rating) {
    return clamp(W[4] - (rating - 3) * W[5], 1, 10);
  }

  function initStability(rating) {
    return Math.max(0.1, W[rating - 1]);
  }

  function retrievability(elapsed, stability) {
    const s = Math.max(0.1, stability);
    return Math.pow(1 + FACTOR * elapsed / s, DECAY);
  }

  function nextInterval(stability) {
    const iv = (stability / FACTOR) * (Math.pow(DESIRED_RETENTION, 1 / DECAY) - 1);
    return clamp(Math.round(iv), 1, MAX_DAYS);
  }

  function nextDifficulty(d, rating) {
    const nd = d - W[6] * (rating - 3);
    const meanRev = W[7] * initDifficulty(4) + (1 - W[7]) * nd;
    return clamp(meanRev, 1, 10);
  }

  function nextRecallStability(d, s, r, rating) {
    const hardPenalty = rating === 2 ? W[15] : 1;
    const easyBonus = rating === 4 ? W[16] : 1;
    return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * hardPenalty * easyBonus);
  }

  function nextForgetStability(d, s, r) {
    return Math.max(0.2, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]));
  }

  /**
   * 预览或计算下次 FSRS 复习参数
   * rating: 1=又错(Again), 2=勉强蒙对(Hard), 3=正常想起(Good), 4=轻松秒杀(Easy)
   */
  function compute(q, rating, today) {
    const r = clamp(Number(rating) || 3, 1, 4);
    const st = q && q.fsrs && typeof q.fsrs === 'object' ? q.fsrs : null;
    let d, s;
    if (!st || !st.s || !st.d) {
      d = initDifficulty(r);
      s = initStability(r);
    } else {
      const elapsed = st.last ? diffDays(st.last, today) : 1;
      const ret = retrievability(elapsed, st.s);
      d = nextDifficulty(st.d, r);
      s = r === 1 ? nextForgetStability(st.d, st.s, ret) : nextRecallStability(st.d, st.s, ret, r);
    }
    const days = r === 1 ? 1 : nextInterval(s);
    return {
      s: Math.round(s * 100) / 100,
      d: Math.round(d * 100) / 100,
      interval_days: days,
      next_review: addDays(today, days),
      last: today
    };
  }

  function apply(q, rating, today, elapsedSec) {
    const res = compute(q, rating, today);
    q.fsrs = { s: res.s, d: res.d, last: res.last };
    if (rating === 1) {
      q.consecutive_correct = 0;
      q.interval_index = 0;
      q.status = '待二刷';
    } else {
      q.consecutive_correct = (q.consecutive_correct || 0) + 1;
      q.interval_index = Math.min((q.interval_index || 0) + (rating === 4 ? 2 : 1), 4);
      if (q.consecutive_correct >= 3 || (rating === 4 && res.interval_days >= 14)) {
        q.status = '已掌握';
      }
    }
    q.review_count = (q.review_count || 0) + 1;
    q.next_review = res.next_review;
    if (!Array.isArray(q.review_history)) q.review_history = [];
    const entry = {
      date: today,
      result: rating === 1 ? 'incorrect' : 'correct',
      rating,
      next_review: res.next_review,
      engine: 'fsrs'
    };
    if (Number.isFinite(elapsedSec) && elapsedSec > 0) entry.elapsed_sec = Math.round(elapsedSec);
    q.review_history.push(entry);
    return {
      status: q.status,
      next_review: res.next_review,
      interval_days: res.interval_days,
      consecutive_correct: q.consecutive_correct
    };
  }

  function previewAll(q, today) {
    return [1, 2, 3, 4].map((r) => ({ rating: r, days: compute(q, r, today).interval_days }));
  }

  root.CuotiFSRS = { compute, apply, previewAll, retrievability, nextInterval };
})(window);
