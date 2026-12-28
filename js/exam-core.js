// 시험 타이머의 셈 — 화면을 건드리지 않는 함수만 둔다 (테스트: src/utils/__tests__/examTimer.test.js)
//
// 남은 시간은 세지 않고 「끝날 시각 - 지금 시각」으로 구한다. 화면이 꺼지거나 다른 탭에 다녀와도 맞는 까닭이다.
// 돌아왔을 때 이미 지나간 칸은 settle()이 한꺼번에 넘긴다.
(function (root) {
  'use strict';

  var MIN = 60000;
  var MAX_MIN = 600;      // 한 칸은 10시간까지
  var MAX_STEPS = 20;
  var MAX_NAME = 20;

  function toMin(v) {
    var n = typeof v === 'number' ? v : /^\s*\d{1,4}\s*$/.test(String(v)) ? parseInt(v, 10) : NaN;
    return isFinite(n) && n >= 1 ? Math.min(MAX_MIN, Math.floor(n)) : 0;
  }

  // 이름은 글자로만 쓴다. 보이지 않는 글자와 글자 방향을 뒤집는 글자는 지운다.
  function cleanName(v) {
    var s = String(v == null ? '' : v)
      .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g, ' ')
      .replace(/\s+/g, ' ').trim();
    return Array.from(s).slice(0, MAX_NAME).join('').trim();
  }

  // ── 계획 만들기 ───────────────────────────────
  // plan = { steps: [{ name, ms, q, rest, wait, spare }], pool }
  // pool이면 모두 합친 시간이 정해져 있어서, 일찍 넘어간 만큼이 맨 뒤 칸(spare)에 더해진다.

  function planRun(steps) {
    return {
      pool: false,
      whole: steps.length === 1,
      steps: steps.map(function (s) { return { name: s.name, ms: s.min * MIN, q: s.q, rest: !!s.rest, wait: !!s.wait }; })
    };
  }

  function planSplit(mode, parts) {
    var sum = 0;
    var steps = parts.map(function (p) { sum += p.min; return { name: p.name, ms: p.min * MIN, q: p.q, rest: false, wait: false }; });
    var over = Math.max(0, sum - mode.total);
    steps.push({ name: mode.spare, ms: Math.max(0, mode.total - sum) * MIN, rest: false, wait: false, spare: true });
    return { pool: true, over: over, steps: steps };
  }

  function planPick(mode, names) {
    var steps = [];
    var last = null;
    mode.subjects.forEach(function (s) {
      if (names.indexOf(s.name) < 0) return;
      var join = last && (mode.joins || []).filter(function (j) { return j.after === last.name && j.before === s.name; })[0];
      if (join) steps.push({ name: join.name, ms: join.min * MIN, rest: true, wait: false });
      steps.push({ name: s.name, ms: s.min * MIN, q: s.q, rest: false, wait: !!last && !join });
      last = s;
    });
    return { pool: false, steps: steps };
  }

  /** 집중과 휴식을 count번 되풀이한다. 네 번마다 길게 쉬고, 마지막 집중이 끝나면 끝난다. 휴식이 0분이면 집중만 이어진다 */
  function planSets(o) {
    var steps = [];
    for (var i = 1; i <= o.count; i++) {
      steps.push({ name: o.count > 1 ? '집중 ' + i + '/' + o.count : '집중', ms: o.focus * MIN, rest: false, wait: false });
      var big = i % 4 === 0, min = big ? Math.max(o.long || 0, o.rest) : o.rest;
      if (i < o.count && min > 0) steps.push({ name: big ? '긴 휴식' : '휴식', ms: min * MIN, rest: true, wait: false });
    }
    return { pool: false, unit: '세트', whole: o.count === 1, steps: steps };
  }

  /** 시험해 볼 때 — 모든 칸을 sec초로 줄인다. 끝난 자리의 글은 원래 시간(full)으로 보여 준다 */
  function shrink(plan, sec) {
    return { pool: plan.pool, whole: plan.whole, unit: plan.unit, steps: plan.steps.map(function (s) { return Object.assign({}, s, { ms: s.ms ? sec * 1000 : 0, full: s.ms }); }) };
  }

  function totalMs(plan) { return plan.steps.reduce(function (a, s) { return a + s.ms; }, 0); }

  // ── 재기 ──────────────────────────────────────
  // state = { i, phase: 'run'|'pause'|'wait'|'done', end, left, extra, cut, begun, doneAt }
  //   end   이 칸이 끝날 시각 (run일 때)
  //   left  멈춘 때 남은 시간 (pause일 때)
  //   extra 일찍 넘어가서 모인 시간 (pool일 때 spare 칸에 더해진다)
  //   cut   끝까지 재지 않고 넘어간 칸이 있다 (pool에서는 전체 시간이 그대로라 세지 않는다)

  function stepMs(plan, st, i) { var s = plan.steps[i]; return s.ms + (s.spare ? st.extra : 0); }

  function enter(plan, st, i, at) {
    // 길이가 0인 칸(남는 시간이 없는 「마킹과 확인」)은 건너뛴다
    while (i < plan.steps.length && stepMs(plan, st, i) <= 0) i++;
    if (i >= plan.steps.length) return Object.assign({}, st, { i: plan.steps.length - 1, phase: 'done', end: 0, left: 0, doneAt: at });
    if (plan.steps[i].wait && i > 0) return Object.assign({}, st, { i: i, phase: 'wait', end: 0, left: 0, doneAt: at });
    return Object.assign({}, st, { i: i, phase: 'run', end: at + stepMs(plan, st, i), left: 0, doneAt: null });
  }

  function start(plan, now) {
    return enter(plan, { i: 0, phase: 'run', end: 0, left: 0, extra: 0, cut: false, begun: now, doneAt: null }, 0, now);
  }

  /** 지금 시각에 맞춘다. 지나간 칸이 여럿이면 차례로 넘긴다. */
  function settle(plan, st, now) {
    while (st.phase === 'run' && now >= st.end) st = enter(plan, st, st.i + 1, st.end);
    return st;
  }

  function leftOf(st, now) {
    if (st.phase === 'run') return Math.max(0, st.end - now);
    return st.phase === 'pause' ? st.left : 0;
  }

  function pause(plan, st, now) {
    st = settle(plan, st, now);
    return st.phase === 'run' ? Object.assign({}, st, { phase: 'pause', left: st.end - now, end: 0 }) : st;
  }

  function resume(st, now) {
    return st.phase === 'pause' ? Object.assign({}, st, { phase: 'run', end: now + st.left, left: 0 }) : st;
  }

  /** 기다리던 칸을 시작한다 */
  function go(plan, st, now) {
    if (st.phase !== 'wait') return st;
    return Object.assign({}, st, { phase: 'run', end: now + stepMs(plan, st, st.i), doneAt: null });
  }

  /** 이 칸을 마치고 다음 칸으로. 마지막 칸에서는 그대로 둔다. */
  function next(plan, st, now) {
    st = settle(plan, st, now);
    if ((st.phase !== 'run' && st.phase !== 'pause') || !hasNext(plan, st)) return st;
    var left = leftOf(st, now);
    var step = plan.steps[st.i];
    return enter(plan, Object.assign({}, st, {
      extra: plan.pool ? st.extra + left : st.extra,
      cut: st.cut || (!plan.pool && !step.rest && left > 0)
    }), st.i + 1, now);
  }

  function hasNext(plan, st) {
    if (st.i >= plan.steps.length - 1) return false;
    // 남는 시간 칸이 0이어도 일찍 넘어가면 그만큼 생긴다
    return true;
  }

  /** 저절로 이어지는 칸들이 끝날 시각 — 소리를 미리 걸어 두는 데 쓴다. [{ at, last }] */
  function upcoming(plan, st, now) {
    var out = [];
    if (st.phase !== 'run') return out;
    var at = st.end;
    var i = st.i;
    for (;;) {
      var j = i + 1;
      while (j < plan.steps.length && stepMs(plan, st, j) <= 0) j++;
      var stop = j >= plan.steps.length || plan.steps[j].wait;
      if (at > now) out.push({ at: at, last: j >= plan.steps.length });
      if (stop) return out;
      at += stepMs(plan, st, j);
      i = j;
    }
  }

  // ── 글 ────────────────────────────────────────

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /** 남은 시간. 1초라도 남아 있으면 0:00으로 보이지 않게 올린다 */
  function digits(ms) {
    var s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ':' + pad(s % 60);
  }

  function spoken(ms) {
    var s = Math.ceil(ms / 1000), m = Math.floor(s / 60);
    return ((m ? m + '분 ' : '') + (s % 60 || !m ? s % 60 + '초' : '')).trim();
  }

  function clock(at, now) {
    var d = new Date(at), h = d.getHours(), t = (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + pad(d.getMinutes());
    if (now == null) return t;
    var a = new Date(at), b = new Date(now);
    a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0);
    var days = Math.round((a - b) / 86400000);
    return (days === 1 ? '내일 ' : days === -1 ? '어제 ' : '') + t;
  }

  function mins(ms) { return Math.round(ms / MIN); }

  /** 끝난 자리의 한 줄 */
  function finishLine(plan, st) {
    var sumOf = function (a) { return mins(a.reduce(function (t, s) { return t + (s.full || s.ms); }, 0)); };
    var real = plan.steps.filter(function (s) { return !s.rest && !s.spare; });
    if (st.cut) return plan.unit ? '오늘은 여기까지 했어요' : '오늘 연습을 마쳤어요';
    if (plan.pool) return sumOf(plan.steps) + '분을 끝까지 채웠어요';
    var sum = sumOf(real);
    if (plan.unit && real.length > 1) return real.length + plan.unit + ' ' + sum + '분을 끝까지 채웠어요';
    if (real.length === 1) return (plan.whole ? '' : real[0].name + ' ') + sum + '분을 끝까지 채웠어요';
    if (real.length <= 3) return real.map(function (s) { return s.name; }).join('·') + ' ' + sum + '분을 끝까지 채웠어요';
    return real.length + '과목 ' + sum + '분을 끝까지 채웠어요';
  }

  // ── 직접 만든 시험을 주소로 ────────────────────
  // #t=국어.80,~쉬는 시간.20,수학.100&n=우리 반 모의고사   (이름은 encodeURIComponent, ~는 쉬는 시간)
  // 주소는 누구나 고칠 수 있으므로 읽을 때 길이와 숫자를 다시 걸러 낸다. 화면에는 textContent로만 넣는다.

  function encodeShare(exam) {
    var parts = exam.steps.map(function (s) {
      return (s.rest ? '~' : '') + encodeURIComponent(cleanName(s.name).replace(/^~+/, '')) + '.' + toMin(s.min);
    });
    var name = cleanName(exam.name);
    return '#t=' + parts.join(',') + (name ? '&n=' + encodeURIComponent(name) : '');
  }

  function decodeShare(hash) {
    var m = /^#?t=([^&]{1,6000})(?:&n=([^&]{0,400}))?$/.exec(String(hash || ''));
    if (!m) return null;
    try {
      var raw = m[1].split(',');
      if (raw.length > MAX_STEPS) return null;
      var steps = raw.map(function (p) {
        var rest = p.charAt(0) === '~';
        if (rest) p = p.slice(1);
        var dot = p.lastIndexOf('.');
        var min = dot < 0 ? 0 : toMin(p.slice(dot + 1));
        if (!min) throw new Error('min');
        return { name: cleanName(decodeURIComponent(p.slice(0, dot))) || (rest ? '쉬는 시간' : '과목'), min: min, rest: rest };
      });
      if (!steps.some(function (s) { return !s.rest; })) return null;
      return { name: cleanName(decodeURIComponent(m[2] || '')), steps: steps };
    } catch (e) { return null; }
  }

  var api = {
    MIN: MIN, MAX_MIN: MAX_MIN, MAX_STEPS: MAX_STEPS, MAX_NAME: MAX_NAME,
    toMin: toMin, cleanName: cleanName,
    planRun: planRun, planSplit: planSplit, planPick: planPick, planSets: planSets, shrink: shrink, totalMs: totalMs,
    start: start, settle: settle, leftOf: leftOf, pause: pause, resume: resume, go: go, next: next, hasNext: hasNext, upcoming: upcoming, stepMs: stepMs,
    digits: digits, spoken: spoken, clock: clock, mins: mins, finishLine: finishLine,
    encodeShare: encodeShare, decodeShare: decodeShare
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.YG_CORE = api;
})(typeof window !== 'undefined' ? window : this);
