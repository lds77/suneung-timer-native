/**
 * ageSignalCore — 나이 확인 신호를 언제, 어떤 순서로 묻는가 (순수, 2026-12-25).
 *
 * 왜 있나: 캘리포니아 법이 2027-01-01부터 앱을 받아 켤 때 나이대 신호를 요청하라고 한다. 애플(Declared Age Range)과
 * 구글(Play Age Signals)이 그 신호를 주고, 부르는 책임은 앱에 있다. **미국을 다시 열기 전에 들어가 있어야 하는 기능**이고
 * (아이폰 앱은 2026-12-25에 미국·브라질에서 뺐다), 한국에서는 아무 일도 하지 않는다.
 *
 * ★ 순서를 바꾸지 말 것: **의무 지역인지 먼저 묻고(appliesAsync), 참일 때만 요청한다(requestAsync).** 다른 나라에서
 *   바로 요청하면 두 스토어 모두 「나이를 공유할까요」 창을 띄운다 — 공부하려고 켠 사람에게 뜬금없는 창이다.
 * ★ 받은 나이대는 **저장하지 않고 보내지 않는다.** 남기는 것은 「언제, 어느 판에서 물었나」뿐이다. 구글 약관도 이 값을
 *   법을 지키는 데만 쓰게 한다. 미국을 다시 열 때 13세 미만의 스터디룸을 어떻게 할지 정해야 한다(docs/age-signals.md).
 * ★ 실패는 화면에 띄우지 않는다. 사용자가 시킨 일이 아니고 잃는 것이 없다.
 *   적어 두지 않으므로 다음에 켤 때 다시 묻는다.
 */

/** 나이대를 가르는 자리. 캘리포니아가 정한 13 · 16 · 18이고, 구글이 주는 구간과도 같다. */
export const AGE_GATES = Object.freeze([13, 16, 18]);

/** 한 번 답을 들었으면 이만큼은 다시 묻지 않는다. 앱 판이 바뀌면 바로 다시 묻는다. */
export const RECHECK_MS = 30 * 24 * 60 * 60 * 1000;

/** 저장해 둔 표(글) → { at, version } 또는 null. 꼴이 이상하면 물은 적 없는 것으로 친다. */
export function readMark(text) {
  try {
    const mark = JSON.parse(text);
    return Number.isFinite(mark?.at) && typeof mark?.version === 'string' ? { at: mark.at, version: mark.version } : null;
  } catch {
    return null;
  }
}

export function isAgeCheckDue(mark, { now, version }) {
  if (!mark || mark.version !== version) return true;
  const passed = now - mark.at;
  // 음수면 폰 시계를 뒤로 돌린 것이다 — 영영 안 묻게 되지 않게 다시 묻는다
  return passed < 0 || passed >= RECHECK_MS;
}

/**
 * 한 번의 확인. 무엇을 했는지 짧은 말로 돌려준다(시험과 진단용 — 화면에는 쓰지 않는다).
 *
 * @param native   모듈({ appliesAsync, requestAsync }) 또는 null
 * @param load     () => Promise<string|null>  저장해 둔 표
 * @param save     (text) => Promise
 * @param isInFront () => boolean  앱이 앞에 있고 창이 떠도 되는 자리인가. 요청하기 **직전에** 묻는다
 */
export async function runAgeCheck({ native, load, save, now, version, isInFront }) {
  if (!native) return 'noModule';
  if (!isAgeCheckDue(readMark(await load()), { now: now(), version })) return 'notDue';

  const applies = await native.appliesAsync();
  const done = async (what) => { await save(JSON.stringify({ at: now(), version })); return what; };
  // 아이폰이 26.2보다 낮으면 null이다. 모르는 것을 「해당한다」로 읽지 않는다 — 창이 뜬다
  if (applies !== true) return done(applies === false ? 'notRequired' : 'unknown');

  if (!isInFront()) return 'notInFront';
  const answer = await native.requestAsync([...AGE_GATES]);
  return done(typeof answer?.status === 'string' ? answer.status : 'noStatus');
}
