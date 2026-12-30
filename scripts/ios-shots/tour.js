/**
 * tour.js — 파일에 적힌 순서대로 앱이 스스로 화면을 넘긴다. 스토어 그림을 찍을 때만 쓴다 (2026-12-26, 에버보드의 src/dev/tour.js에서 가져옴).
 *
 * 안드로이드 가상 폰은 밖에서 화면의 글자를 읽고 누를 수 있지만 아이폰 시뮬레이터에는 그런 도구가 없다.
 * 그래서 앱이 제 화면에서 글자를 찾아 스스로 누르고, 맥은 사진만 찍는다(run.cjs).
 *
 * 하는 일은 문서 폴더의 tour.json에 적힌 것뿐이다. 끝나면 tour-done.json을 쓴다.
 *   { "id": "1", "steps": [{ "tap": "Stats", "last": true }, { "clock": 1766491500000 }, { "wait": 1500 }] }
 *   → { "id": "1", "ok": true }  또는  { "id": "1", "ok": false, "error": "…", "texts": "화면에 보인 글자" }
 * ★ 리액트가 들고 있는 화면 나무를 직접 읽는다 — 리액트·React Native·React Navigation을 올리면 여기부터 볼 것.
 */
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
const isHost = (fiber) => typeof fiber.type === 'string';

/* ── 시계 ─────────────────────────────────────────────────────────────── */
const Real = global.Date;
let shift = 0;
/** 앱이 보는 지금을 ms로 옮긴다. 거기서부터는 진짜 시계처럼 흐른다. 값이 없으면 그대로 둔다 */
exports.setClock = (ms) => {
  if (!Number.isFinite(ms)) return;
  shift = ms - Real.now();
  if (global.Date !== Real) return;
  function Moved(...a) {
    if (!new.target) return new Real(Real.now() + shift).toString();
    return Reflect.construct(Real, a.length ? a : [Real.now() + shift], new.target);
  }
  Moved.prototype = Real.prototype; Moved.now = () => Real.now() + shift; Moved.parse = Real.parse; Moved.UTC = Real.UTC;
  global.Date = Moved;
};

/* ── 눈 ──────────────────────────────────────────────────────────────── */
let tree = null; // 지금 그려진 화면 나무의 뿌리
/** 리액트가 화면을 고칠 때마다 뿌리를 알려 주는 자리. 리액트를 부르기 전에 만들어 두어야 한다 */
exports.watch = () => {
  const old = global.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  const hook = old ?? { supportsFiber: true, renderers: new Map(), inject: () => 1, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {} };
  const before = hook.onCommitFiberRoot;
  hook.onCommitFiberRoot = (id, root, ...rest) => { tree = root; return before?.call(hook, id, root, ...rest); };
  if (!old) global.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook;
};
const rootNow = () => { if (!tree) throw Error('화면이 아직 없다'); return tree.current; };

/** 숨은 탭(active 0)과 다른 화면에 덮인 화면(aria-hidden)은 그려져 있어도 사람 눈에 안 보인다. */
const isHidden = (fiber) => {
  const p = fiber.memoizedProps;
  return !!p && typeof p === 'object' && (p.active === 0 || p.activityState === 0 || p['aria-hidden'] === true);
};
/** 그 아래의 보이는 마디를 위에서 아래로 훑는다. */
function eachVisible(root, visit) {
  let fiber = root;
  while (fiber) {
    const shut = fiber !== root && isHidden(fiber);
    if (!shut) visit(fiber);
    if (!shut && fiber.child) { fiber = fiber.child; continue; }
    while (fiber !== root && !fiber.sibling) fiber = fiber.return;
    if (fiber === root) return;
    fiber = fiber.sibling;
  }
}
/** 그 마디에 적힌 글자. 글자가 아닌 것이 섞였으면 null. */
function textOf(fiber) {
  const kids = fiber.memoizedProps?.children;
  const parts = (Array.isArray(kids) ? kids.flat(4) : [kids]).filter((k) => k != null && typeof k !== 'boolean');
  if (!parts.length || parts.some((k) => typeof k !== 'string' && typeof k !== 'number')) return null;
  return parts.join('');
}
/** 그 아래의 글자를 모두 이은 것 */
function allText(fiber) {
  const out = [];
  eachVisible(fiber, (f) => { if (isHost(f)) { const s = textOf(f); if (s) out.push(s); } });
  return out.join(' ');
}
const up = (fiber, test) => { for (let f = fiber; f; f = f.return) if (test(f)) return f; return null; };
const down = (fiber, test) => { for (let f = fiber; f; f = f.child) if (test(f)) return f; return null; };
const canPress = (f) => typeof f.memoizedProps?.onPress === 'function' && !f.memoizedProps.disabled;
const isList = (f) => typeof f.stateNode?.scrollTo === 'function' && typeof f.stateNode?.getScrollResponder === 'function' && !f.memoizedProps?.horizontal;

/** 찾는 말과 맞는 마디. 화면의 글자나 낭독 이름 그대로, 또는 낭독 이름의 앞부분(「말, …」)이다. */
function findAll(root, want) {
  const hits = [];
  eachVisible(root, (f) => {
    const label = f.memoizedProps?.accessibilityLabel;
    if (textOf(f) === want || (typeof label === 'string' && (label === want || label.startsWith(`${want},`)))) hits.push(f);
  });
  return hits;
}
/** 화면에서의 자리. 그려지지 않은 것이면 null */
const boxOf = (fiber) => new Promise((done) => {
  const node = fiber && down(fiber, isHost)?.stateNode?.node;
  if (!node) { done(null); return; }
  global.nativeFabricUIManager.measureInWindow(node, (x, y, width, height) => done({ x, y, width, height }));
});
/** 그려져 있고, 숨겨 두려고 화면 밖 멀리 보낸 것이 아닌가 */
const isThere = (at) => at?.height > 0 && Math.abs(at.y) < 20000 && Math.abs(at.x) < 20000;

/* ── 손 ──────────────────────────────────────────────────────────────── */
/** 화면에서 가장 큰 목록. 위아래로 넘어가는 것만 */
const mainList = async () => {
  const lists = [];
  eachVisible(rootNow(), (f) => { if (isList(f)) lists.push(f); });
  const sized = await Promise.all(lists.map(async (f) => ({ f, at: await boxOf(f) })));
  return sized.filter((x) => isThere(x.at)).sort((a, b) => b.at.height * b.at.width - a.at.height * a.at.width)[0]?.f;
};
/** 목록을 by만큼 넘긴다. ★ 끝을 넘지 않게 잰다 — 아이폰은 달라는 만큼 넘어가 빈 자리가 보인다. 못 움직이면 false */
const move = async (list, by) => {
  const frame = down(list, (f) => f.type === 'RCTScrollView') ?? down(list, isHost);
  let page = frame.child;
  while (page?.sibling) page = page.sibling; // 아이폰은 당겨서 새로 고침이 앞에 끼어든다
  const [view, all] = await Promise.all([boxOf(frame), boxOf(page)]);
  if (!view || !all) return false;
  const now = view.y - all.y;
  const to = Math.max(0, Math.min(now + by, all.height - view.height));
  if (Math.abs(to - now) < 1) return false;
  list.stateNode.scrollTo({ x: 0, y: to, animated: false });
  await sleep(450);
  return true;
};
const look = async (want, { last = false, press = false } = {}) => {
  const hits = findAll(rootNow(), want).filter((f) => !press || up(f, canPress));
  const seen = (await Promise.all(hits.map(async (f) => ({ f, at: await boxOf(f) })))).filter((x) => isThere(x.at));
  return last ? seen[seen.length - 1] : seen[0];
};
/** 보일 때까지 기다리고(tries × 0.25초), 그래도 없으면 목록을 위에서부터 넘겨 가며 찾는다 */
const find = async (want, { tries = 16, ...options } = {}) => {
  for (let i = 0; i < tries; i += 1) { try { const hit = await look(want, options); if (hit) return hit; } catch { /* 화면이 아직 없다 */ } await sleep(250); }
  const list = await mainList();
  if (list) {
    await move(list, -1e6);
    for (let i = 0; i < 30; i += 1) {
      const hit = await look(want, options);
      if (hit) return hit;
      if (!await move(list, (await boxOf(list)).height * 0.6)) break;
    }
  }
  throw Error(`못 찾음: ${JSON.stringify(want)}`);
};
let marked = 0;
const act = {
  wait: (s) => sleep(s.wait),
  /** 그 말이 보일 때까지 기다리기만 한다 */
  async see(s) { await find(s.see, { tries: s.tries ?? 80 }); },
  async tap(s) {
    const { f } = await find(s.tap, { last: s.last, press: true });
    up(f, canPress).memoizedProps.onPress({ nativeEvent: {}, preventDefault() {}, stopPropagation() {}, persist() {} });
    await sleep(s.after ?? 900);
  },
  /** 그 말의 위쪽이 화면의 y에 오게 넘긴다. 넘긴 뒤 다시 재서 맞춘다 */
  async bring(s) {
    for (let i = 0; i < 3; i += 1) {
      const { f, at } = await find(s.bring, { last: s.last });
      const list = up(f, isList);
      if (!list) throw Error(`넘길 목록 안에 없다: ${JSON.stringify(s.bring)}`);
      if (!await move(list, at.y - s.y)) return;
    }
  },
  /** 가장 큰 목록을 그만큼 아래로 */
  async down(s) { const list = await mainList(); if (list) await move(list, s.down); },
  clock: async (s) => { exports.setClock(s.clock); },
  /** 지금(앱이 보는 시각)을 적어 둔다 — 타이머를 켠 순간 */
  mark: async () => { marked = Date.now(); },
  /** 적어 둔 때부터 그만큼 지난 때로 시계를 옮긴다 */
  from: async (s) => { exports.setClock(marked + s.from); },
};

/** 시킨 일을 기다렸다가 한다. 앱을 켠 뒤 한 번 부른다 */
exports.listen = async ({ File, Paths }) => {
  const order = new File(Paths.document, 'tour.json');
  const done = new File(Paths.document, 'tour-done.json');
  for (let last = null; ;) {
    await sleep(200);
    let job = null;
    try { if (order.exists) job = JSON.parse(await order.text()); } catch { /* 쓰는 중이다 — 다음에 다시 읽는다 */ }
    if (!job || job.id === last) continue;
    last = job.id;
    let result = { id: job.id, ok: true };
    try {
      for (const step of job.steps) {
        const kind = Object.keys(act).find((k) => k in step);
        if (!kind) throw Error(`모르는 일: ${JSON.stringify(step)}`);
        await act[kind](step);
      }
    } catch (e) {
      let texts = ''; try { texts = allText(rootNow()).slice(0, 2500); } catch { /* 화면이 없다 */ }
      result = { id: job.id, ok: false, error: String(e?.message ?? e), texts };
    }
    result.now = new Date().toISOString();
    if (!done.exists) done.create();
    done.writeSync(JSON.stringify(result));
  }
};
