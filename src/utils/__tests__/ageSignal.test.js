/**
 * 나이 확인 신호 — 묻는 순서와 때 (2026-12-25).
 * ★ 가장 중요한 것: **의무 지역이 아니면 요청 함수를 부르지 않는다.** 부르는 순간 스토어가 창을 띄운다.
 */
import { AGE_GATES, RECHECK_MS, isAgeCheckDue, readMark, runAgeCheck } from '../ageSignalCore';

const fs = require('node:fs');
const path = require('node:path');
const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

const T = 1_798_000_000_000;
function setup({ applies = false, answer = { status: 'SHARED', lower: 18, upper: null }, mark = null, inFront = true, native } = {}) {
  const calls = [];
  const store = { text: mark };
  const run = async (fn) => { if (fn instanceof Error) throw fn; return typeof fn === 'function' ? fn() : fn; };
  const module = native === null ? null : {
    appliesAsync: async () => { calls.push('applies'); return run(applies); },
    requestAsync: async (gates) => { calls.push(['request', gates]); return run(answer); },
  };
  const env = {
    native: module, now: () => T, version: '1.0.31',
    load: async () => store.text, save: async (text) => { store.text = text; },
    isInFront: () => (typeof inFront === 'function' ? inFront() : inFront),
  };
  return { env, calls, store };
}

describe('의무 지역이 아니면 창도 요청도 없다', () => {
  test.each([[false, 'notRequired'], [null, 'unknown'], [() => undefined, 'unknown'], ['true', 'unknown'], [1, 'unknown']])(
    '★ 답이 %p이면 요청하지 않고, 물었다는 표만 남긴다', async (applies, what) => {
      const { env, calls, store } = setup({ applies });
      expect(await runAgeCheck(env)).toBe(what);
      expect(calls).toEqual(['applies']);
      expect(readMark(store.text)).toEqual({ at: T, version: '1.0.31' });
    });
});

describe('의무 지역이면 한 번 요청한다', () => {
  test('★ 지역을 물은 뒤에 요청하고, 나이대는 어디에도 남기지 않는다', async () => {
    const { env, calls, store } = setup({ applies: true, answer: { status: 'SHARED', lower: 13, upper: 15 } });
    expect(await runAgeCheck(env)).toBe('SHARED');
    expect(calls).toEqual(['applies', ['request', [13, 16, 18]]]);
    expect(JSON.parse(store.text)).toEqual({ at: T, version: '1.0.31' });
    expect(store.text).not.toMatch(/13|15|SHARED|lower|upper/);
  });

  test.each([['NOT_SHARED'], ['VERIFICATION_REQUIRED']])('%s도 답을 들은 것이다 — 다시 조르지 않는다', async (status) => {
    const { env, store } = setup({ applies: true, answer: { status, lower: null, upper: null } });
    expect(await runAgeCheck(env)).toBe(status);
    expect(isAgeCheckDue(readMark(store.text), { now: T + 1000, version: '1.0.31' })).toBe(false);
  });

  test('답의 꼴이 이상해도 멈추지 않는다', async () => {
    for (const answer of [null, {}, { status: 3 }]) {
      const { env } = setup({ applies: true, answer });
      expect(await runAgeCheck(env)).toBe('noStatus');
    }
  });

  test('★ 요청 직전에 앱이 뒤로 갔거나 경기 화면이면 부르지 않고, 표도 안 남겨 다음에 다시 본다', async () => {
    const { env, calls, store } = setup({ applies: true, inFront: false });
    expect(await runAgeCheck(env)).toBe('notInFront');
    expect(calls).toEqual(['applies']);
    expect(store.text).toBeNull();
  });
});

describe('실패하면 적지 않는다 — 다음에 켤 때 다시 묻는다', () => {
  test('지역을 묻다 실패 · 요청하다 실패', async () => {
    const a = setup({ applies: new Error('-9') });
    await expect(runAgeCheck(a.env)).rejects.toThrow('-9');
    expect(a.store.text).toBeNull();
    const b = setup({ applies: true, answer: new Error('-3') });
    await expect(runAgeCheck(b.env)).rejects.toThrow('-3');
    expect(b.store.text).toBeNull();
  });

  test('네이티브가 없는 판에서는 저장소도 안 읽는다', async () => {
    const { env } = setup({ native: null });
    env.load = async () => { throw new Error('읽지 말 것'); };
    expect(await runAgeCheck(env)).toBe('noModule');
  });
});

describe('언제 다시 묻나', () => {
  const at = (ms, version = '1.0.31') => ({ at: T - ms, version });
  test.each([
    ['물은 적 없음', null, true], ['방금 물음', at(0), false], ['30일 직전', at(RECHECK_MS - 1), false], ['30일', at(RECHECK_MS), true],
    ['앱 판이 바뀜', at(1000, '1.0.30'), true], ['폰 시계를 뒤로 돌림', at(-5000), true],
  ])('%s', (_, mark, due) => { expect(isAgeCheckDue(mark, { now: T, version: '1.0.31' })).toBe(due); });

  test('물을 때가 아니면 모듈을 건드리지 않는다', async () => {
    const { env, calls } = setup({ applies: true, mark: JSON.stringify(at(1000)) });
    expect(await runAgeCheck(env)).toBe('notDue');
    expect(calls).toEqual([]);
  });

  test.each([['깨진 글', '{'], ['빈 글', ''], ['다른 꼴', '{"at":"1","version":"1"}'], ['없음', null]])('저장된 표가 %s이면 물은 적 없는 것', (_, text) => {
    expect(readMark(text)).toBeNull();
  });
});

describe('네이티브 쪽이 그 순서를 지킬 수 있게 되어 있다', () => {
  test('★ 안드로이드는 지역을 미리 묻는 함수가 있는 라이브러리(0.0.6 이상)를 쓴다', () => {
    const [, v] = /age-signals:0\.0\.(\d+)/.exec(read('modules/age-signals/android/build.gradle'));
    expect(Number(v)).toBeGreaterThanOrEqual(6);
  });

  test('지역을 묻는 함수 안에는 창이 뜰 수 있는 호출이 없다', () => {
    const kt = read('modules/age-signals/android/src/main/java/expo/modules/agesignals/AgeSignalsModule.kt');
    const swift = read('modules/age-signals/ios/AgeSignalsModule.swift');
    const part = (s) => s.slice(s.indexOf('AsyncFunction("appliesAsync")'), s.indexOf('AsyncFunction("requestAsync")'));
    expect(part(kt)).toMatch(/getApplicableAgeFeatures/);
    expect(part(kt)).not.toMatch(/requestAgeSignalsAccess|checkAgeSignals/);
    expect(part(swift)).toMatch(/requiredRegulatoryFeatures[\s\S]*isEligibleForAgeFeatures/);
    expect(part(swift)).not.toMatch(/requestAgeRange/);
  });

  test('아이폰 서명에 나이대 권한이 들어가고, 나이대를 가르는 자리는 두 살 넘게 떨어져 있다', () => {
    expect(read('app.config.js')).toMatch(/'com\.apple\.developer\.declared-age-range': true/);
    expect(AGE_GATES.every((g, i) => i === 0 || g - AGE_GATES[i - 1] >= 2)).toBe(true);
  });
});
