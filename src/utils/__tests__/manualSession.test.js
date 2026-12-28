// 공부 시간 직접 입력 — 검사·레코드·반영 범위 (utils/manualSession.js, 2026-12-15)
import { validateManualEntry, buildManualSession, isManualSession, manualSecOf, liveStudySpans, durationEditClash, durationEditMessage, MANUAL_MAX_SEC } from '../manualSession';
import { calcAverageDensity } from '../density';
import { todayStudySec } from '../studyRoomCore';

const at = (date, hm) => new Date(`${date}T${hm}:00`).getTime();
const NOW = at('2026-12-15', '18:00');

describe('validateManualEntry', () => {
  it('지난 시각 1시간은 통과하고 시작일 기준으로 기록한다', () => {
    const r = validateManualEntry({ date: '2026-12-15', start: '14:00', end: '15:00', sessions: [], now: NOW });
    expect(r.ok).toBe(true);
    expect(r.durationSec).toBe(3600);
    expect(buildManualSession(r).date).toBe('2026-12-15');
  });
  it('아직 오지 않은 시각은 막는다', () => {
    expect(validateManualEntry({ date: '2026-12-15', start: '17:30', end: '18:30', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-16', start: '09:00', end: '10:00', now: NOW }).ok).toBe(false);
  });
  it('끝이 시작보다 빠르거나 같으면 막는다', () => {
    expect(validateManualEntry({ date: '2026-12-14', start: '10:00', end: '10:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-14', start: '23:00', end: '01:00', now: NOW }).ok).toBe(false);
  });
  it('1분 미만과 5시간 초과는 막고 5시간 정각과 24:00 끝은 된다', () => {
    expect(validateManualEntry({ date: '2026-12-14', start: '10:00', end: '10:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-14', start: '10:00', end: '15:01', now: NOW }).ok).toBe(false);
    const five = validateManualEntry({ date: '2026-12-14', start: '10:00', end: '15:00', now: NOW });
    expect(five.ok).toBe(true); expect(five.durationSec).toBe(MANUAL_MAX_SEC);
    expect(validateManualEntry({ date: '2026-12-14', start: '22:00', end: '24:00', now: NOW }).ok).toBe(true);
  });
  it('이미 있는 기록과 겹치면 막고, 맞닿기만 하면 된다', () => {
    const timer = { id: 't1', startedAt: at('2026-12-15', '13:00'), durationSec: 3600 };
    expect(validateManualEntry({ date: '2026-12-15', start: '13:30', end: '14:30', sessions: [timer], now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-15', start: '12:00', end: '15:00', sessions: [timer], now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-15', start: '14:00', end: '15:00', sessions: [timer], now: NOW }).ok).toBe(true);
  });
  it('잘못된 날짜·시각 문자열은 막는다', () => {
    expect(validateManualEntry({ date: '12/15', start: '10:00', end: '11:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-14', start: '1000', end: '11:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-14', start: '24:00', end: '24:00', now: NOW }).ok).toBe(false);
  });
  it('없는 날짜는 막는다 (2월 30일이 3월 2일로 넘어가거나 13월이 NaN으로 통과하던 것)', () => {
    expect(validateManualEntry({ date: '2026-02-30', start: '10:00', end: '11:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-13-01', start: '10:00', end: '11:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-04-31', start: '10:00', end: '11:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2024-02-29', start: '10:00', end: '11:00', now: NOW }).ok).toBe(true); // 윤년
  });
  it('아직 기록되지 않은 타이머 구간과 겹치면 막는다', () => {
    const live = [{ startedAt: at('2026-12-15', '10:00'), endedAt: at('2026-12-15', '10:30') }];
    const r = validateManualEntry({ date: '2026-12-15', start: '10:00', end: '10:20', liveSpans: live, now: NOW });
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('타이머');
    expect(validateManualEntry({ date: '2026-12-15', start: '09:00', end: '10:00', liveSpans: live, now: NOW }).ok).toBe(true);
  });
});

// 시간대는 프로세스마다 하나다 — 그 나라의 폰처럼 시간대를 바꿔 따로 띄운 node에서 돌린다 (i18n/__tests__/overseasLogic.test.js와 같은 방식)
describe('서머타임이 시작하는 밤 — 없는 시각은 넣을 수 없다 (뉴욕 02:15가 03:15로 저장되던 것)', () => {
  const inZone = (TZ, entries) => {
    const { execFileSync } = require('child_process');
    const path = require('path');
    const script = `
      const { load } = require(${JSON.stringify(path.join(__dirname, '../../i18n/__tests__/loadInLanguage.js'))})('ko');
      const { validateManualEntry } = load('src/utils/manualSession.js');
      const hm = ms => new Date(ms).toTimeString().slice(0, 5), now = new Date(2027, 5, 1).getTime();
      console.log(JSON.stringify(${JSON.stringify(entries)}.map(([date, start, end]) => {
        const r = validateManualEntry({ date, start, end, now });
        return r.ok ? [hm(r.startedAt), hm(r.endedAt), r.durationSec / 60] : r.reason;
      })));`;
    return JSON.parse(execFileSync(process.execPath, ['-e', script], { env: { ...process.env, TZ, NODE_ENV: 'test' }, encoding: 'utf8' }));
  };
  const NO = '시각을 확인해 주세요';
  it('뉴욕 — 02시대가 없는 날', () => {
    const day = '2026-03-08';
    expect(inZone('America/New_York', [[day, '02:15', '02:45'], [day, '01:30', '02:30'], [day, '02:30', '03:30']])).toEqual([NO, NO, NO]);
    expect(inZone('America/New_York', [[day, '01:30', '03:30'], [day, '03:00', '04:00'], ['2026-03-09', '02:15', '02:45'], ['2026-11-01', '00:30', '01:30']]))
      .toEqual([['01:30', '03:30', 60], ['03:00', '04:00', 60], ['02:15', '02:45', 30], ['00:30', '01:30', 60]]);
  }, 60000);
  it('칠레 — 0시가 없는 날. 전날의 끝(24:00)까지는 전처럼 넣을 수 있다', () => {
    expect(inZone('America/Santiago', [['2026-09-06', '00:15', '02:00'], ['2026-09-06', '01:00', '02:00'], ['2026-09-05', '22:00', '24:00']]))
      .toEqual([NO, ['01:00', '02:00', 60], ['22:00', '01:00', 120]]);
  }, 60000);
  it('한국 — 그대로다', () => {
    expect(inZone('Asia/Seoul', [['2026-03-08', '02:15', '02:45'], ['2026-03-08', '22:00', '24:00'], ['2026-03-08', '00:00', '00:30']]))
      .toEqual([['02:15', '02:45', 30], ['22:00', '00:00', 120], ['00:00', '00:30', 30]]);
  }, 60000);
});

describe('liveStudySpans', () => {
  const T0 = at('2026-12-15', '10:00');
  const NOW_LIVE = at('2026-12-15', '10:30');
  it('돌고 있는 공부 타이머는 시작부터 지금까지 막는다 (아스트라 재현: 10시 시작·10시 반에 10~10시 20분 입력)', () => {
    const t = { id: 'a', type: 'free', status: 'running', startedAt: T0, resumedAt: T0, elapsedSecAtResume: 0 };
    const spans = liveStudySpans([t], NOW_LIVE);
    expect(spans).toEqual([{ startedAt: T0, endedAt: NOW_LIVE }]);
    expect(validateManualEntry({ date: '2026-12-15', start: '10:00', end: '10:20', liveSpans: spans, now: NOW_LIVE }).ok).toBe(false);
  });
  it('멈춘 타이머도 막는다', () => {
    const t = { id: 'a', type: 'countdown', status: 'paused', startedAt: T0, resumedAt: null, elapsedSec: 600 };
    expect(liveStudySpans([t], NOW_LIVE)).toEqual([{ startedAt: T0, endedAt: NOW_LIVE }]);
  });
  it('끝난 타이머·랩 타이머·휴식 중인 페이즈는 막지 않는다', () => {
    const done = { type: 'free', status: 'completed', startedAt: T0 };
    const lap = { type: 'lap', status: 'running', startedAt: T0 };
    const pomoBreak = { type: 'pomodoro', status: 'running', pomoPhase: 'break', pomoSet: 1, startedAt: T0, setStartedAt: T0 };
    const seqBreak = { type: 'sequence', status: 'running', seqPhase: 'break', seqItems: [{}], seqIndex: 0, startedAt: T0 };
    expect(liveStudySpans([done, lap, pomoBreak, seqBreak], NOW_LIVE)).toEqual([]);
  });
  it('뽀모도로 2세트부터는 그 세트의 시작부터, 모아 둔 세트는 휴식 중에도 막는다', () => {
    const set2 = at('2026-12-15', '10:20');
    const pomo = { type: 'pomodoro', status: 'running', pomoPhase: 'work', pomoSet: 1, startedAt: T0, setStartedAt: set2 };
    expect(liveStudySpans([pomo], NOW_LIVE)).toEqual([{ startedAt: set2, endedAt: NOW_LIVE }]);
    const held = { startedAt: T0, durationSec: 1500 };
    const resting = { ...pomo, pomoPhase: 'break', heldSets: [held] };
    expect(liveStudySpans([resting], NOW_LIVE)).toEqual([{ startedAt: T0, endedAt: T0 + 1500 * 1000 }]);
  });
  it('리셋해서 0초로 멈춘 타이머는 막지 않는다 (재검토 P3 — 다시 시작하면 시작 시각을 새로 찍는다)', () => {
    const reset = { type: 'free', status: 'paused', startedAt: T0, resumedAt: null, elapsedSec: 0 };
    expect(liveStudySpans([reset], NOW_LIVE)).toEqual([]);
    const held = { startedAt: T0, durationSec: 600 };
    expect(liveStudySpans([{ ...reset, type: 'pomodoro', pomoPhase: 'work', heldSets: [held] }], NOW_LIVE)).toEqual([{ startedAt: T0, endedAt: T0 + 600000 }]);
  });
  it('뽀모도로 2세트 시작에 0초로 멈췄다 재개하면 기록 시각이 재개 시각이다 (재검토 2 P1 — 멈춘 동안 넣은 직접 입력과 안 겹친다)', () => {
    const { recordStartedAt, restartsFresh, freshStartPatch } = require('../timerCore');
    const set2 = at('2026-12-15', '10:30');
    const paused = { id: 'p', type: 'pomodoro', status: 'paused', pomoPhase: 'work', pomoSet: 1, startedAt: T0, setStartedAt: set2, resumedAt: null, elapsedSec: 0 };
    const now37 = at('2026-12-15', '10:37');
    expect(liveStudySpans([paused], now37)).toEqual([]);
    expect(validateManualEntry({ date: '2026-12-15', start: '10:31', end: '10:35', liveSpans: [], now: now37 }).ok).toBe(true);
    // 재개 — 훅과 같은 판단·같은 칸
    expect(restartsFresh(paused)).toBe(true);
    const resumed = { ...paused, status: 'running', resumedAt: now37, elapsedSecAtResume: 0, ...freshStartPatch(paused, now37) };
    expect(resumed.startedAt).toBe(T0); // 첫 세트의 중복 열쇠는 그대로
    expect(recordStartedAt(resumed)).toBe(now37);
    expect(liveStudySpans([resumed], at('2026-12-15', '10:43'))).toEqual([{ startedAt: now37, endedAt: at('2026-12-15', '10:43') }]);
    // 1세트·자유 타이머는 startedAt을 새로 찍는다(2026-12-02 리셋 규칙 그대로)
    expect(freshStartPatch({ type: 'free' }, now37)).toEqual({ startedAt: now37 });
    expect(freshStartPatch({ type: 'pomodoro', pomoSet: 0 }, now37)).toEqual({ startedAt: now37 });
    // 몇 초라도 돈 멈춤은 새로 찍지 않는다
    expect(restartsFresh({ ...paused, elapsedSec: 3 })).toBe(false);
    expect(restartsFresh({ ...paused, status: 'running' })).toBe(false);
  });
  it('재개 훅이 같은 판단(restartsFresh·freshStartPatch)을 쓴다', () => {
    const fs = require('fs');
    const path = require('path');
    const hook = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
    const body = hook.slice(hook.indexOf('const resumeTimer = useCallback'), hook.indexOf('const stopFeedbackToast'));
    expect(body).toContain('restartsFresh(t) ? freshStartPatch(t, now)');
  });
  it('빈 값에도 깨지지 않는다', () => {
    expect(liveStudySpans(undefined, NOW_LIVE)).toEqual([]);
    expect(liveStudySpans([null], NOW_LIVE)).toEqual([]);
  });
  it('직접 입력을 넣는 훅이 진행 중 타이머 구간과 세션 읽기 실패를 본다', () => {
    const fs = require('fs');
    const path = require('path');
    const hook = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
    const body = hook.slice(hook.indexOf('const addManualSession = useCallback'), hook.indexOf('const deleteManualSession'));
    expect(body).toContain("isUnreadable('SESSIONS')");
    expect(body).toContain('liveSpans: liveStudySpans(timersRef.current');
  });
});

describe('durationEditClash — 결과 창 시간 수정 (재검토 P1)', () => {
  // 아스트라 재현: 10:00:10부터 25분 세트 → 휴식 중 10:26~10:29 직접 입력 → 그 세트를 29분으로 늘림
  const set1 = { id: 's1', startedAt: new Date('2026-12-15T10:00:10').getTime(), durationSec: 1500 };
  const manual = buildManualSession({ ...validateManualEntry({ date: '2026-12-15', start: '10:26', end: '10:29', now: NOW }), subjectId: null });
  it('늘어나는 구간이 직접 입력과 겹치면 막는다', () => {
    expect(durationEditClash(set1, 29 * 60, [set1, manual])).toBe(manual);
  });
  it('겹치기 전까지 늘리거나 줄이는 것은 된다', () => {
    expect(durationEditClash(set1, 25 * 60 + 50, [set1, manual])).toBe(null); // 10:25:10 + 50초 = 10:26:00 끝, 맞닿기만
    expect(durationEditClash(set1, 20 * 60, [set1, manual])).toBe(null);
  });
  it('겹치면 늘릴 수 있는 데까지 알려 준다 (재검토 2 P3 — 지우라는 안내는 따를 수 없었다)', () => {
    // 10:00:10 시작 → 10:26 직접 입력 시작 → 25분 50초까지라 분 단위로는 25분이 끝, 이미 25분이라 더 못 늘린다
    expect(durationEditMessage(set1, 29 * 60, [set1, manual])).toBe('직접 입력한 기록과 시간이 겹쳐서 더 늘릴 수 없어요');
    const short = { ...set1, durationSec: 10 * 60 };
    expect(durationEditMessage(short, 29 * 60, [short, manual])).toBe('직접 입력한 기록과 시간이 겹쳐요. 25분까지 늘릴 수 있어요');
    const early = { ...set1, startedAt: new Date('2026-12-15T09:00:00').getTime(), durationSec: 20 * 60 };
    expect(durationEditMessage(early, 120 * 60, [early, manual])).toBe('직접 입력한 기록과 시간이 겹쳐요. 1시간 26분까지 늘릴 수 있어요');
    expect(durationEditMessage(set1, 25 * 60 + 50, [set1, manual])).toBe(null);
    // 결과 창은 훅의 이 말을 그대로 띄운다
    const fs = require('fs');
    const path = require('path');
    const hook = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
    expect(hook).toContain('return durationEditMessage(target, newSec, sessionsRef.current);');
  });
  it('타이머 기록끼리의 겹침은 보지 않는다(원래 있던 경로)', () => {
    const set2 = { id: 's2', startedAt: new Date('2026-12-15T10:30:00').getTime(), durationSec: 1500 };
    expect(durationEditClash(set1, 60 * 60, [set1, set2])).toBe(null);
  });
  it('훅과 결과 창이 같은 검사를 쓴다', () => {
    const fs = require('fs');
    const path = require('path');
    const hook = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
    const body = hook.slice(hook.indexOf('const updateSessionDuration = useCallback'), hook.indexOf('const updateStreak = useCallback'));
    expect(body).toContain('if (durationEditClash(target, newSec, sessionsRef.current)) return false;');
    const modal = fs.readFileSync(path.join(__dirname, '../../screens/focus/ResultModal.js'), 'utf8');
    expect(modal).toContain('app.sessionDurationBlock?.(data.sessionId, newSec)');
  });
});

describe('반영 범위', () => {
  const manual = buildManualSession({ ...validateManualEntry({ date: '2026-12-15', start: '10:00', end: '12:00', now: NOW }), subjectId: 's1', label: '국어' });
  const timer = { id: 't', date: '2026-12-15', durationSec: 1800, focusDensity: 80 };
  it('레코드에 직접 입력 표시가 있고 점수가 없다', () => {
    expect(isManualSession(manual)).toBe(true);
    expect(isManualSession(timer)).toBe(false);
    expect(manual.focusDensity).toBe(null);
    expect(manual.verified).toBe(false);
  });
  it('집중밀도 평균에서 빠진다', () => {
    expect(calcAverageDensity([timer, manual])).toBe(80);
    expect(calcAverageDensity([manual])).toBe(0);
  });
  it('라운지 오늘 공부 시간에서 빠진다', () => {
    expect(todayStudySec([timer, manual], '2026-12-15')).toBe(1800);
  });
  it('직접 입력 합계를 따로 셀 수 있다', () => {
    expect(manualSecOf([timer, manual])).toBe(7200);
  });
});
