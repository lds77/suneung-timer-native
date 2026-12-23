// 스터디룸 순수 로직 테스트 — 설계: docs/realtime-study-design.md

const {
  genRoomCode, isValidRoomCode, normalizeRoomCode, validateNickname,
  buildPresence, presenceSig, displayStatus, sortMembers, todayStudySec,
  plannedEndAtOf, STALE_MS, PLANNED_END_GRACE_MS,
  buildFocusSession, focusSessionView, fmtClock, FOCUS_SESSION_COMPLETE_MS,
} = require('../studyRoomCore');

const NOW = 1_800_000_000_000;

describe('방 코드', () => {
  test('6자, 혼동 문자(0/O/1/I/L) 없음, 검증 통과', () => {
    for (let i = 0; i < 50; i++) {
      const c = genRoomCode();
      expect(c).toHaveLength(6);
      expect(c).not.toMatch(/[0O1IL]/);
      expect(isValidRoomCode(c)).toBe(true);
    }
  });

  test('정규화: 소문자/공백 입력 허용', () => {
    expect(normalizeRoomCode(' a3k 9qz ')).toBe('A3K9QZ');
  });

  test('잘못된 코드는 거부 (길이/문자)', () => {
    expect(isValidRoomCode('ABC')).toBe(false);
    expect(isValidRoomCode('ABCDE0')).toBe(false); // 0은 코드셋에 없음
    expect(isValidRoomCode(null)).toBe(false);
  });

  test('공개 라운지 고정 코드는 전부 유효한 코드 형식 + 호점별 이름', () => {
    const { LOUNGE_CODES, loungeNameFor, isLoungeCode } = require('../studyRoomCore');
    LOUNGE_CODES.forEach(c => expect(isValidRoomCode(c)).toBe(true));
    expect(loungeNameFor(LOUNGE_CODES[0])).toBe('열공 라운지');
    expect(loungeNameFor(LOUNGE_CODES[1])).toBe('열공 라운지 2');
    expect(isLoungeCode(LOUNGE_CODES[0])).toBe(true);
    expect(isLoungeCode('ABCDEF')).toBe(false);
  });
});

describe('validateNickname', () => {
  test('2~12자 트림, 경계값', () => {
    expect(validateNickname('  공부왕  ')).toEqual({ ok: true, value: '공부왕' });
    expect(validateNickname('a').ok).toBe(false);
    expect(validateNickname('a'.repeat(13)).ok).toBe(false);
    expect(validateNickname('ab').ok).toBe(true);
    expect(validateNickname('a'.repeat(12)).ok).toBe(true);
  });

  test('금칙어 포함 거부 (대소문자 무시)', () => {
    expect(validateNickname('Fuck공부').ok).toBe(false);
    expect(validateNickname('시발이').ok).toBe(false);
  });

  test('우회(띄어쓰기/구분자 삽입)도 거부', () => {
    expect(validateNickname('시 발').ok).toBe(false);   // 공백 삽입
    expect(validateNickname('s.e.x').ok).toBe(false);    // 구분자 삽입
    expect(validateNickname('병_신').ok).toBe(false);
    expect(validateNickname('공부하는지민').ok).toBe(true); // 정상 닉은 통과
  });
});

describe('buildReport', () => {
  const { buildReport } = require('../studyRoomCore');
  test('필드 구성 + 길이 클램프', () => {
    const r = buildReport('A3K9QZ', 'reportedUidX', '나쁜닉', 'myUid', '신고자', NOW);
    expect(r).toEqual({
      roomId: 'A3K9QZ', reportedUid: 'reportedUidX', reportedNick: '나쁜닉',
      byUid: 'myUid', byNick: '신고자', at: NOW,
    });
    expect(buildReport('A3K9QZ', 'u', '가나다라마바사아자차카타파', 'm', '가나다라마바사아자차카타파', NOW).reportedNick.length).toBe(12);
  });
});

describe('buildPresence', () => {
  const base = { todaySec: 3600, today: '2027-01-15', nowMs: NOW };

  test('running 타이머 → studying + 과목 라벨 + startedAt + 예정 종료', () => {
    const t = { type: 'countdown', status: 'running', label: '수학', startedAt: NOW - 60000, totalSec: 7200, resumedAt: NOW - 60000, elapsedSecAtResume: 0 };
    expect(buildPresence(t, base)).toEqual({
      state: 'studying', subjectLabel: '수학', startedAt: NOW - 60000, mode: 'book',
      plannedEndAt: NOW - 60000 + 7200_000, // 시작 + 2시간 (10초 반올림)
      todaySec: 3600, date: '2027-01-15', endedAt: null, updatedAt: NOW, // 공부 중에는 endedAt을 지운다(null)
    });
  });

  test('할 일로 시작한 타이머는 할 일 글을 보내지 않는다 — 과목 이름만, 과목이 없으면 빈칸(화면은 「공부」)', () => {
    const todoText = '엄마 몰래 산 문제집 1단원';
    const t = { type: 'free', status: 'running', label: todoText, todoId: 'todo_1', subjectId: 's1', startedAt: NOW, resumedAt: NOW };
    const subjects = [{ id: 's0', name: '국어' }, { id: 's1', name: '수학' }];
    expect(buildPresence(t, { ...base, subjects }).subjectLabel).toBe('수학');
    expect(buildPresence({ ...t, subjectId: null }, { ...base, subjects }).subjectLabel).toBe('');
    expect(buildPresence({ ...t, subjectId: 'gone' }, { ...base, subjects }).subjectLabel).toBe('');
    // 과목 목록을 못 받은 길에서도 글이 새지 않는다
    expect(JSON.stringify(buildPresence(t, base))).not.toContain('문제집');
    // 할 일과 상관없는 타이머는 전처럼 그 이름
    expect(buildPresence({ ...t, todoId: null }, { ...base, subjects }).subjectLabel).toBe(todoText);
  });

  test('공부 상태를 보내는 세 자리가 모두 과목 목록을 넘긴다', () => {
    const fs = require('fs'); const path = require('path');
    const calls = ['../../hooks/useAppState.js', '../../screens/StudyRoomScreen.js'].flatMap(f => {
      const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
      return [...src.matchAll(/syncStudyRoomPresence\(buildStudyPresence\(|syncPresence\(buildPresence\(/g)]
        .map(m => src.slice(m.index, src.indexOf('}),', m.index)));
    });
    expect(calls).toHaveLength(3);
    calls.forEach(c => expect(c).toMatch(/subjects: (subjectsRef\.current|app\.subjects)/));
  });

  test('plannedEndAtOf: 카운트다운/연속은 종료 시각, 자유/뽀모는 null', () => {
    // 카운트다운 2시간, 30분 경과 → 90분 뒤 종료
    const cd = { type: 'countdown', status: 'running', totalSec: 7200, resumedAt: NOW - 1800_000, elapsedSecAtResume: 0 };
    expect(plannedEndAtOf(cd, NOW)).toBe(NOW + 5400_000);
    // 연속: 항목1(40분) work 10분 지점 + 휴식 10분 + 항목2(30분) → 잔여 30+10+30 = 70분
    const seq = {
      type: 'sequence', status: 'running', seqPhase: 'work', seqIndex: 0, totalSec: 2400,
      seqBreakSec: 600, seqItems: [{ totalSec: 2400 }, { totalSec: 1800 }],
      resumedAt: NOW - 600_000, elapsedSecAtResume: 0,
    };
    expect(plannedEndAtOf(seq, NOW)).toBe(NOW + (1800 + 600 + 1800) * 1000);
    expect(plannedEndAtOf({ type: 'free', status: 'running', resumedAt: NOW }, NOW)).toBeNull();
    expect(plannedEndAtOf({ type: 'pomodoro', status: 'running', pomoPhase: 'work', resumedAt: NOW }, NOW)).toBeNull();
    expect(plannedEndAtOf(null, NOW)).toBeNull();
  });

  test('공부 모드 3단계: 편하게(book)/집중(fire)/울트라집중(ultra), 미실행 시 null', () => {
    const t = { type: 'countdown', status: 'running', label: '수학', startedAt: NOW };
    expect(buildPresence(t, base).mode).toBe('book'); // focusMode 없음(screen_off) = 편하게
    expect(buildPresence(t, { ...base, focusMode: 'screen_off' }).mode).toBe('book');
    expect(buildPresence(t, { ...base, focusMode: 'screen_on' }).mode).toBe('fire');
    expect(buildPresence(t, { ...base, focusMode: 'screen_on', ultraFocusLevel: 'focus' }).mode).toBe('fire');
    expect(buildPresence(t, { ...base, focusMode: 'screen_on', ultraFocusLevel: 'exam' }).mode).toBe('ultra');
    // screen_off면 시험 강도여도 편하게 (앱의 screen_on 게이팅과 일관)
    expect(buildPresence(t, { ...base, focusMode: 'screen_off', ultraFocusLevel: 'exam' }).mode).toBe('book');
    // 미실행 + 끝난 시각 모름 → mode 칸을 아예 안 싣는다(서버 값을 안 지운다)
    expect('mode' in buildPresence(null, base)).toBe(false);
    // 끝난 시각을 알면 공부하던 때의 모드(endedMode)를 남긴다 — 지금 설정(focusMode)이 아니다. 자세한 것은 '온기' 묶음
    expect(buildPresence(null, { ...base, endedAt: NOW - 1000, endedMode: 'fire' }).mode).toBe('fire');
  });

  test('일시정지/타이머 없음/랩만 → idle (공부 중 신뢰 우선)', () => {
    expect(buildPresence({ type: 'countdown', status: 'paused', label: '수학' }, base).state).toBe('idle');
    expect(buildPresence(null, base).state).toBe('idle');
    expect(buildPresence({ type: 'lap', status: 'running', label: '랩' }, base).state).toBe('idle');
    expect(buildPresence(null, base).startedAt).toBeNull();
  });

  test('뽀모/연속 휴식 페이즈는 studying 유지 + 휴식 중 라벨', () => {
    const pomo = { type: 'pomodoro', status: 'running', label: '영어', pomoPhase: 'break', startedAt: NOW };
    expect(buildPresence(pomo, base).subjectLabel).toBe('휴식 중');
    expect(buildPresence(pomo, base).state).toBe('studying');
    const seq = { type: 'sequence', status: 'running', label: '국어', seqPhase: 'work', startedAt: NOW };
    expect(buildPresence(seq, base).subjectLabel).toBe('국어');
  });

  test('todaySec 클램프(0~86400) + undefined 없음 (RTDB 제약)', () => {
    const p = buildPresence(null, { ...base, todaySec: 999999 });
    expect(p.todaySec).toBe(86400);
    expect(Object.values(p).every(v => v !== undefined)).toBe(true);
    const q = buildPresence({ type: 'free', status: 'running' }, base); // label 없는 타이머
    expect(Object.values(q).every(v => v !== undefined)).toBe(true);
  });

  test('presenceSig: 같은 상태는 같은 시그니처 (updatedAt 무시 — 재전송 방지)', () => {
    const t = { type: 'free', status: 'running', label: '수학', startedAt: 123 };
    const a = buildPresence(t, { ...base, nowMs: NOW });
    const b = buildPresence(t, { ...base, nowMs: NOW + 5000 });
    expect(presenceSig(a)).toBe(presenceSig(b));
  });
});

describe('displayStatus', () => {
  const today = '2027-01-15';

  test('신선한 studying은 공부 중', () => {
    const d = displayStatus({ state: 'studying', startedAt: NOW - 100, updatedAt: NOW - 1000, todaySec: 600, date: today }, { nowMs: NOW, today });
    expect(d.studying).toBe(true);
    expect(d.maybeAway).toBe(false);
  });

  test('화면켬(집중) bg는 잠금 이탈 = 자리비움 가능성 표시', () => {
    const s = { state: 'bg', mode: 'fire', startedAt: NOW - 100, updatedAt: NOW - STALE_MS + 60_000, todaySec: 0, date: today };
    const d = displayStatus(s, { nowMs: NOW, today });
    expect(d.studying).toBe(true);
    expect(d.maybeAway).toBe(true);
    expect(d.screenOff).toBe(false);
  });

  test('울트라집중 bg도 자리비움 가능성 (screenOff 아님)', () => {
    const s = { state: 'bg', mode: 'ultra', startedAt: NOW - 100, updatedAt: NOW - 1000, todaySec: 0, date: today };
    const d = displayStatus(s, { nowMs: NOW, today });
    expect(d.maybeAway).toBe(true);
    expect(d.screenOff).toBe(false);
  });

  test('화면끔(📖 book) bg는 자리비움이 아니라 화면끔 몰입으로 승격', () => {
    const s = { state: 'bg', mode: 'book', startedAt: NOW - 100, updatedAt: NOW - 1000, todaySec: 0, date: today };
    const d = displayStatus(s, { nowMs: NOW, today });
    expect(d.studying).toBe(true);
    expect(d.screenOff).toBe(true);
    expect(d.maybeAway).toBe(false); // 흐려지지 않음
  });

  test('화면끔(book)은 bg 아니어도 책 뱃지 — 안드 포그라운드 서비스가 소켓을 살려두는 경우', () => {
    const s = { state: 'studying', mode: 'book', startedAt: NOW - 100, updatedAt: NOW - 1000, todaySec: 0, date: today };
    const d = displayStatus(s, { nowMs: NOW, today });
    expect(d.studying).toBe(true);
    expect(d.screenOff).toBe(true);  // 모드 기준 판정 (bg 무관)
    expect(d.maybeAway).toBe(false);
  });

  test('화면켬(집중) 포그라운드는 책 뱃지 없음', () => {
    const s = { state: 'studying', mode: 'fire', startedAt: NOW - 100, updatedAt: NOW - 1000, todaySec: 0, date: today };
    const d = displayStatus(s, { nowMs: NOW, today });
    expect(d.screenOff).toBe(false);
    expect(d.maybeAway).toBe(false);
  });

  test('mode 불명 bg는 관대하게 화면끔(present)으로 해석', () => {
    const s = { state: 'bg', startedAt: NOW - 100, updatedAt: NOW - 1000, todaySec: 0, date: today };
    const d = displayStatus(s, { nowMs: NOW, today });
    expect(d.screenOff).toBe(true);
    expect(d.maybeAway).toBe(false);
  });

  test('신뢰창(60분) 넘게 갱신 없으면 공부 중 아님 (스테일 방어)', () => {
    const s = { state: 'studying', startedAt: NOW, updatedAt: NOW - STALE_MS - 1, todaySec: 0, date: today };
    expect(displayStatus(s, { nowMs: NOW, today }).studying).toBe(false);
  });

  test('예정 종료(plannedEndAt)까지는 30분 넘어도 공부 중 유지 — iOS 백그라운드 장시간 카운트다운', () => {
    // 2시간 카운트다운을 켜고 화면 끔: updatedAt은 1시간 전에 멈췄지만 종료 예정은 1시간 뒤
    const s = {
      state: 'bg', startedAt: NOW - 3600_000, updatedAt: NOW - 3600_000,
      plannedEndAt: NOW + 3600_000, todaySec: 0, date: today,
    };
    expect(displayStatus(s, { nowMs: NOW, today }).studying).toBe(true);
    // 종료 예정 + 유예(5분) 지나면 내려감
    expect(displayStatus(s, { nowMs: s.plannedEndAt + PLANNED_END_GRACE_MS + 1, today }).studying).toBe(false);
  });

  test('★예정 종료가 지나면 신뢰창(60분)이 남아도 공부 중 아님 — iOS 종료 미통보 대비', () => {
    // 50분 카운트다운을 켠 뒤 iOS가 백그라운드로: updatedAt은 시작 시각에 멈춰 있다.
    // 종료 후 5분(유예)이 지나면, updatedAt이 아직 60분 신뢰창 안이어도 내려가야 한다.
    const s = {
      state: 'studying', startedAt: NOW - 50 * 60_000, updatedAt: NOW - 50 * 60_000,
      plannedEndAt: NOW, todaySec: 0, date: today,
    };
    expect(displayStatus(s, { nowMs: NOW, today }).studying).toBe(true);            // 종료 직후 = 유예 안
    expect(displayStatus(s, { nowMs: NOW + PLANNED_END_GRACE_MS - 1, today }).studying).toBe(true);
    expect(displayStatus(s, { nowMs: NOW + PLANNED_END_GRACE_MS + 1, today }).studying).toBe(false);
    // 예전 동작(신뢰창만 봄)이었다면 이 시점에도 true였다 — updatedAt 기준 55분 < 60분
  });

  test('예정 종료가 없는 타이머(자유·뽀모)는 60분 신뢰창 그대로', () => {
    const s = { state: 'studying', startedAt: NOW - 40 * 60_000, updatedAt: NOW - 40 * 60_000, todaySec: 0, date: today };
    expect(displayStatus(s, { nowMs: NOW, today }).studying).toBe(true);
  });

  test('어제 date의 todaySec은 0으로 표시 (자정 리셋은 클라이언트 몫)', () => {
    const s = { state: 'idle', updatedAt: NOW, todaySec: 7200, date: '2027-01-14' };
    expect(displayStatus(s, { nowMs: NOW, today }).todaySec).toBe(0);
  });

  test('status 없음(신규 멤버)도 안전', () => {
    expect(displayStatus(null, { nowMs: NOW, today })).toEqual({ studying: false, screenOff: false, maybeAway: false, startedAt: null, mode: null, todaySec: 0, warm: 0, warmMode: null });
  });
});

describe('다같이 집중 세션 (focusSessionView)', () => {
  test('buildFocusSession: 분 클램프 + 필드', () => {
    const fs = buildFocusSession(25, 'uidA', '지민', NOW);
    expect(fs).toEqual({ startedAt: NOW, durationMin: 25, by: 'uidA', byNick: '지민' });
    expect(buildFocusSession(999, 'u', 'n', NOW).durationMin).toBe(180); // 상한
    expect(buildFocusSession(0, 'u', 'n', NOW).durationMin).toBe(1); // 하한
    expect(buildFocusSession(25, 'u', '가나다라마바사아자차카타파', NOW).byNick.length).toBe(12); // 닉 12자 클램프
  });

  test('진행 중: active + 남은 초 계산', () => {
    const fs = { startedAt: NOW, durationMin: 25, by: 'u', byNick: '지민' };
    const v = focusSessionView(fs, NOW + 10 * 60 * 1000);
    expect(v.active).toBe(true);
    expect(v.finished).toBe(false);
    expect(v.remainingSec).toBe(15 * 60); // 25분 중 10분 경과 → 15분
  });

  test('종료 직후: 완주 축하창 유지 (finished)', () => {
    const fs = { startedAt: NOW, durationMin: 25 };
    const v = focusSessionView(fs, NOW + 25 * 60 * 1000 + 1000);
    expect(v.active).toBe(true);
    expect(v.finished).toBe(true);
    expect(v.remainingSec).toBe(0);
  });

  test('완주창(90초) 이후: 만료 (정리 대상)', () => {
    const fs = { startedAt: NOW, durationMin: 25 };
    const v = focusSessionView(fs, NOW + 25 * 60 * 1000 + FOCUS_SESSION_COMPLETE_MS + 1);
    expect(v.active).toBe(false);
    expect(v.expired).toBe(true);
  });

  test('세션 없음/불완전은 비활성', () => {
    expect(focusSessionView(null).active).toBe(false);
    expect(focusSessionView({ durationMin: 25 }).active).toBe(false); // startedAt 없음
    expect(focusSessionView({ startedAt: NOW }).active).toBe(false); // durationMin 없음
  });

  test('fmtClock: mm:ss (음수/소수 방어)', () => {
    expect(fmtClock(754)).toBe('12:34');
    expect(fmtClock(5)).toBe('00:05');
    expect(fmtClock(-3)).toBe('00:00');
    expect(fmtClock(90.9)).toBe('01:30');
  });
});

describe('findGhostMembers', () => {
  const { findGhostMembers, GHOST_MS } = require('../studyRoomCore');

  test('마지막 생존 신호(가입/상태 갱신) 14일 경과 시 유령', () => {
    const members = {
      ghost: { nickname: '유령', joinedAt: NOW - GHOST_MS - 1000 },
      aliveByStatus: { nickname: '상태갱신', joinedAt: NOW - GHOST_MS - 1000 },
      aliveByJoin: { nickname: '신규', joinedAt: NOW - 1000 },
    };
    const status = {
      aliveByStatus: { updatedAt: NOW - 1000 }, // 가입은 오래됐지만 최근 활동
      ghost: { updatedAt: NOW - GHOST_MS - 1000 },
    };
    expect(findGhostMembers(members, status, NOW)).toEqual(['ghost']);
  });

  test('status 없는 오래된 멤버도 유령, 빈 입력 안전', () => {
    const members = { g: { joinedAt: NOW - GHOST_MS - 1 } };
    expect(findGhostMembers(members, null, NOW)).toEqual(['g']);
    expect(findGhostMembers(null, null, NOW)).toEqual([]);
  });

  describe('visibleMemberEntries', () => {
    const { visibleMemberEntries } = require('../studyRoomCore');
    const oldButActive = { joinedAt: NOW - GHOST_MS - 1000 };
    const newcomer = { joinedAt: NOW - 1000 };
    const uidsOf = (entries) => entries.map(([uid]) => uid);

    test('status를 받았으면 최근 활동을 보고 유령만 뺀다', () => {
      const members = { active: oldButActive, ghost: oldButActive, newcomer };
      const status = { active: { updatedAt: NOW - 1000 } };
      expect(uidsOf(visibleMemberEntries(members, status, NOW))).toEqual(['active', 'newcomer']);
    });

    // 2026-11-04 제보: 정리된 폰은 status를 못 읽어 오래된 멤버가 활동 중이어도 전부 사라졌다
    test('★status를 못 받았으면(undefined) 들어온 지 오래된 사람을 빼지 않는다', () => {
      const members = { active: oldButActive, newcomer };
      expect(uidsOf(visibleMemberEntries(members, undefined, NOW))).toEqual(['active', 'newcomer']);
    });

    test('받았는데 비어 있으면(null) joinedAt만 남으니 오래된 사람은 유령이다', () => {
      const members = { old: oldButActive, newcomer };
      expect(uidsOf(visibleMemberEntries(members, null, NOW))).toEqual(['newcomer']);
    });

    test('명단이 없으면 빈 목록이다', () => {
      expect(visibleMemberEntries(null, undefined, NOW)).toEqual([]);
    });
  });

  test('staleJoinCandidates: 입장 전(status 접근 불가) joinedAt 기준 후보만 — 만석 방 잠금 방지용', () => {
    const { staleJoinCandidates } = require('../studyRoomCore');
    const members = {
      old: { joinedAt: NOW - GHOST_MS - 1 },
      fresh: { joinedAt: NOW - 1000 },
    };
    expect(staleJoinCandidates(members, NOW)).toEqual(['old']);
    expect(staleJoinCandidates(null, NOW)).toEqual([]);
  });
});

describe('sortMembers', () => {
  // 2026-11-11: 순위표(누적 내림차순)를 걷고 '오늘 함께한 사람들' 명단으로 — 공부 시간은 순서를 정하지 않는다
  test('공부 중 → 방금 전까지 → 나머지, 각 묶음 안은 자리 번호 순 (공부 시간은 순서에 안 쓴다)', () => {
    const rows = [
      { nickname: '다', studying: false, todaySec: 30000, seatNo: 1 },
      { nickname: '가', studying: true, todaySec: 100, seatNo: 9 },
      { nickname: '나', studying: true, todaySec: 9000, seatNo: 4 },
      { nickname: '라', studying: false, warm: 0.4, todaySec: 60, seatNo: 7 },
      { nickname: '마', studying: false, todaySec: 0, seatNo: 2 },
    ];
    expect(sortMembers(rows).map(r => r.nickname)).toEqual(['나', '가', '라', '다', '마']);
  });
  test('자리 번호가 없으면 뒤로, 그 안에서는 닉네임 순', () => {
    const rows = [
      { nickname: '하', studying: false },
      { nickname: '가', studying: false },
      { nickname: '나', studying: false, seatNo: 30 },
    ];
    expect(sortMembers(rows).map(r => r.nickname)).toEqual(['나', '가', '하']);
  });
});

describe('온기·책 더미 (2026-11-11)', () => {
  const {
    todayStack, warmLevel, WARM_MS, stopMomentOf, trackPresence, EMPTY_PRESENCE_TRACK,
  } = require('../studyRoomCore');
  const today = '2026-11-11';

  test('todayStack — 넓은 3단계, 0이면 아무것도 없음', () => {
    expect(todayStack(0)).toBe(0);
    expect(todayStack(undefined)).toBe(0);
    expect(todayStack(1)).toBe(1);
    expect(todayStack(3599)).toBe(1);
    expect(todayStack(3600)).toBe(2);
    expect(todayStack(3 * 3600 - 1)).toBe(2);
    expect(todayStack(3 * 3600)).toBe(3);
    expect(todayStack(12 * 3600)).toBe(3);
  });

  test('warmLevel — 끝난 직후 1, 30분에 걸쳐 옅어지고, 30분이 지나면 0', () => {
    expect(warmLevel(NOW, NOW)).toBe(1);
    expect(warmLevel(NOW - WARM_MS / 2, NOW)).toBeCloseTo(0.5);
    expect(warmLevel(NOW - WARM_MS, NOW)).toBe(0);
    expect(warmLevel(NOW - WARM_MS - 1, NOW)).toBe(0);
    expect(warmLevel(null, NOW)).toBe(0);
    expect(warmLevel(0, NOW)).toBe(0);
  });

  test('warmLevel — 시계가 조금 빠른 기기의 미래 값은 1분까지만 막 끝난 것으로 본다', () => {
    expect(warmLevel(NOW + 30 * 1000, NOW)).toBe(1);
    expect(warmLevel(NOW + 5 * 60 * 1000, NOW)).toBe(0);
  });

  test('buildPresence — 멈췄을 때만 endedAt을 싣고, 공부 중에는 null(서버에서 지운다)', () => {
    const base = { today, nowMs: NOW };
    expect(buildPresence(null, { ...base, endedAt: NOW - 1000 }).endedAt).toBe(NOW - 1000);
    expect(buildPresence({ type: 'countdown', status: 'paused', label: '수학' }, { ...base, endedAt: NOW }).endedAt).toBe(NOW);
    expect(buildPresence({ type: 'free', status: 'running', startedAt: NOW - 50 }, { ...base, endedAt: NOW - 1000 }).endedAt).toBeNull();
  });

  test('buildPresence — 멈췄는데 끝난 시각을 모르면 칸을 아예 싣지 않는다 (서버 값을 지우지 않는다)', () => {
    // 스터디룸 화면이 입장할 때 endedAt 없이 보내던 전송이 null로 온기를 지웠다 (2026-11-11 실기기)
    const base = { today, nowMs: NOW };
    expect('endedAt' in buildPresence(null, base)).toBe(false);
    expect('endedAt' in buildPresence(null, { ...base, endedAt: NaN })).toBe(false);
    expect('endedAt' in buildPresence(null, { ...base, endedAt: null })).toBe(false);
    expect('endedAt' in buildPresence({ type: 'countdown', status: 'paused' }, base)).toBe(false);
    // 공부 중에는 지운다
    expect('endedAt' in buildPresence({ type: 'free', status: 'running', startedAt: NOW }, base)).toBe(true);
    expect(Object.values(buildPresence(null, base)).includes(undefined)).toBe(false);
  });

  test('presenceSig — endedAt이 바뀌면 다시 보낸다', () => {
    const a = buildPresence(null, { today, nowMs: NOW, endedAt: NOW - 5000 });
    const b = buildPresence(null, { today, nowMs: NOW, endedAt: NOW - 1000 });
    expect(presenceSig(a)).not.toBe(presenceSig(b));
    expect(presenceSig(a).startsWith('idle')).toBe(true);
  });

  test('stopMomentOf — 사람이 멈췄으면 지금, 끝이 정해진 타이머가 스스로 끝났으면 예정 종료 (아스트라 W-03)', () => {
    // 50분 카운트다운을 100분 전에 시작 → 50분 전에 이미 끝났다. 복귀 순간을 끝으로 쓰면 30분 온기가 되살아난다
    const cd = { type: 'countdown', status: 'running', totalSec: 50 * 60, resumedAt: NOW - 100 * 60 * 1000, elapsedSecAtResume: 0 };
    const end = stopMomentOf(cd, NOW);
    expect(end).toBeLessThan(NOW - 49 * 60 * 1000);
    expect(warmLevel(end, NOW)).toBe(0);
    // 예정 종료 전에 사람이 멈춤 → 지금
    const early = { ...cd, resumedAt: NOW - 10 * 60 * 1000 };
    expect(stopMomentOf(early, NOW)).toBe(NOW);
    // 끝이 없는 타이머(자유)와 모르는 경우 → 지금
    expect(stopMomentOf({ type: 'free', status: 'running', resumedAt: NOW - 3600 * 1000 }, NOW)).toBe(NOW);
    expect(stopMomentOf(null, NOW)).toBe(NOW);
  });

  // ── 멈춘 뒤의 모드 (2026-11-12 사용자 실기기: 집중·울트라로 공부해도 온기가 녹색으로만 나온다) ──
  // 타이머가 끝나면 앱이 곧바로 focusMode를 null로 되돌린다(deactivateFocusMode). 1초 뒤에 나가는 '멈춤' 전송이
  // 그 값으로 모드를 계산해 늘 book이 됐다. 예전 검사는 buildPresence에 focusMode를 직접 넣어 줘서 이 길을 못 봤다
  test('buildPresence — 멈춘 뒤의 모드는 지금 설정이 아니라 공부하던 때의 모드(endedMode)다', () => {
    const base = { today, nowMs: NOW, endedAt: NOW - 1000 };
    expect(buildPresence(null, { ...base, focusMode: null, endedMode: 'fire' }).mode).toBe('fire');
    expect(buildPresence(null, { ...base, focusMode: null, endedMode: 'ultra' }).mode).toBe('ultra');
    // 지금 설정이 무엇이든 따라가지 않는다
    expect(buildPresence(null, { ...base, focusMode: 'screen_on', ultraFocusLevel: 'exam', endedMode: 'book' }).mode).toBe('book');
    // 그때의 모드를 모르면 칸을 싣지 않는다 — 짐작으로 서버의 맞는 값을 덮지 않는다
    expect('mode' in buildPresence(null, { ...base, focusMode: 'screen_on' })).toBe(false);
    expect('mode' in buildPresence(null, { ...base, endedMode: 'purple' })).toBe(false);
    // 끝난 시각을 모르면 모드도 싣지 않는다
    expect('mode' in buildPresence(null, { today, nowMs: NOW, endedMode: 'fire' })).toBe(false);
    // 공부 중에는 지금 설정이 맞다 — endedMode는 보지 않는다
    const running = { type: 'free', status: 'running', startedAt: NOW };
    expect(buildPresence(running, { today, nowMs: NOW, focusMode: 'screen_on', endedMode: 'book' }).mode).toBe('fire');
  });

  test('trackPresence — 집중으로 공부하다 끝내면, 그 뒤 focusMode가 null로 바뀌어도 fire가 남는다', () => {
    const timer = { type: 'countdown', status: 'running', totalSec: 3000, resumedAt: NOW - 600 * 1000, elapsedSecAtResume: 0, startedAt: NOW - 600 * 1000 };
    let tr = trackPresence(EMPTY_PRESENCE_TRACK, timer, { nowMs: NOW - 600 * 1000, focusMode: 'screen_on' });
    expect(tr).toMatchObject({ wasRunning: true, endedAt: null, endedMode: null, runningMode: 'fire' });
    // 타이머가 멈춘 순간 — 앱은 focusMode를 null로 되돌린다
    tr = trackPresence(tr, null, { nowMs: NOW, focusMode: null });
    expect(tr).toMatchObject({ wasRunning: false, endedAt: NOW, endedMode: 'fire' });
    // 1초 뒤 전송 — focusMode는 null이다. 예전엔 여기서 book이 됐다
    const sent = buildPresence(null, { today, nowMs: NOW + 1000, focusMode: null, endedAt: tr.endedAt, endedMode: tr.endedMode });
    expect(sent).toMatchObject({ state: 'idle', mode: 'fire', endedAt: NOW });
    // 받는 쪽: 식어 가는 자리가 집중 색이다
    expect(displayStatus({ ...sent, updatedAt: NOW + 1000 }, { nowMs: NOW + 60 * 1000, today }).warmMode).toBe('fire');
    // 그 뒤로 몇 번을 다시 불러도(세션 저장 등으로 다시 돈다) 값이 흔들리지 않는다
    expect(trackPresence(tr, null, { nowMs: NOW + 5000, focusMode: null })).toBe(tr);
  });

  test('trackPresence — 울트라·일반도 공부하던 모드가 남고, 공부 중에 모드가 바뀌면 마지막으로 본 모드다', () => {
    const t = { type: 'free', status: 'running', resumedAt: NOW - 1000, startedAt: NOW - 1000 };
    const ultra = trackPresence(trackPresence(null, t, { nowMs: NOW - 1000, focusMode: 'screen_on', ultraFocusLevel: 'exam' }), null, { nowMs: NOW });
    expect(ultra.endedMode).toBe('ultra');
    const book = trackPresence(trackPresence(null, t, { nowMs: NOW - 1000, focusMode: 'screen_off' }), null, { nowMs: NOW });
    expect(book.endedMode).toBe('book');
    // 집중 모드 켜기가 타이머 시작보다 조금 늦게 반영돼도(비동기) 그 뒤에 본 값으로 바뀐다
    let tr = trackPresence(null, t, { nowMs: NOW - 1000, focusMode: null });
    expect(tr.runningMode).toBe('book');
    tr = trackPresence(tr, t, { nowMs: NOW - 800, focusMode: 'screen_on' });
    expect(trackPresence(tr, null, { nowMs: NOW }).endedMode).toBe('fire');
  });

  test('trackPresence — 일시정지도 멈춤이고, 다시 시작하면 끝난 시각·모드를 지운다', () => {
    const run = { type: 'countdown', status: 'running', totalSec: 3000, resumedAt: NOW - 60 * 1000, elapsedSecAtResume: 0 };
    let tr = trackPresence(null, run, { nowMs: NOW - 60 * 1000, focusMode: 'screen_on' });
    // 일시정지된 타이머는 '실행 중'이 아니다 — null을 넘기든 멈춘 타이머를 넘기든 같다
    tr = trackPresence(tr, { ...run, status: 'paused' }, { nowMs: NOW, focusMode: 'screen_on' });
    expect(tr).toMatchObject({ wasRunning: false, endedAt: NOW, endedMode: 'fire' });
    const resumed = { ...run, resumedAt: NOW + 5000 };
    tr = trackPresence(tr, resumed, { nowMs: NOW + 5000, focusMode: 'screen_on' });
    expect(tr).toMatchObject({ wasRunning: true, endedAt: null, endedMode: null });
    expect(buildPresence(resumed, { today, nowMs: NOW + 5000, focusMode: 'screen_on', endedAt: tr.endedAt, endedMode: tr.endedMode }))
      .toMatchObject({ state: 'studying', mode: 'fire', endedAt: null });
  });

  test('trackPresence — 멈춘 시각은 멈춘 것을 본 그 순간이다. 전송이 늦어져도 바뀌지 않는다', () => {
    const run = { type: 'free', status: 'running', resumedAt: NOW - 3600 * 1000 };
    let tr = trackPresence(null, run, { nowMs: NOW - 3600 * 1000 });
    tr = trackPresence(tr, null, { nowMs: NOW }); // 타이머가 바뀐 그 순간에 부른다
    // 멈추자마자 앱이 내려갔다가 2시간 뒤에 돌아와 전송이 나가도 — 멈춘 시각은 그대로고, 온기는 이미 식었다
    const later = NOW + 2 * 3600 * 1000;
    const atSend = trackPresence(tr, null, { nowMs: later });
    const sent = buildPresence(null, { today, nowMs: later, endedAt: atSend.endedAt, endedMode: atSend.endedMode });
    expect(sent.endedAt).toBe(NOW);
    expect(warmLevel(sent.endedAt, later)).toBe(0);
  });

  test('trackPresence — 스스로 끝난 카운트다운은 예정 종료가 끝난 시각이고(W-03), 모드는 공부하던 그 모드다', () => {
    const cd = { type: 'countdown', status: 'running', totalSec: 50 * 60, resumedAt: NOW - 100 * 60 * 1000, elapsedSecAtResume: 0 };
    let tr = trackPresence(null, cd, { nowMs: NOW - 100 * 60 * 1000, focusMode: 'screen_on', ultraFocusLevel: 'exam' });
    tr = trackPresence(tr, null, { nowMs: NOW, focusMode: null }); // 100분 뒤에 앱으로 돌아와 완료 처리
    expect(tr.endedAt).toBeLessThan(NOW - 49 * 60 * 1000);
    expect(tr.endedMode).toBe('ultra');
  });

  test('trackPresence — 처음부터 쉬는 중이면 아무것도 정하지 않는다 (앱을 켰다고 방금 멈춘 것이 아니다)', () => {
    expect(trackPresence(null, null, { nowMs: NOW })).toBe(EMPTY_PRESENCE_TRACK);
    expect(trackPresence(EMPTY_PRESENCE_TRACK, { type: 'lap', status: 'running' }, { nowMs: NOW })).toBe(EMPTY_PRESENCE_TRACK);
    // 앱을 다시 켜 저장해 둔 값을 되살린 상태 — 그대로 둔다
    const restored = { ...EMPTY_PRESENCE_TRACK, endedAt: NOW - 5000, endedMode: 'fire' };
    expect(trackPresence(restored, null, { nowMs: NOW })).toBe(restored);
    expect(buildPresence(null, { today, nowMs: NOW, endedAt: restored.endedAt, endedMode: restored.endedMode }).mode).toBe('fire');
  });

  test('displayStatus — 쉬는 중 + endedAt이면 온기, 공부 중이면 온기 없음', () => {
    const idle = displayStatus({ state: 'idle', endedAt: NOW - 10 * 60 * 1000, updatedAt: NOW - 10 * 60 * 1000, todaySec: 1800, date: today }, { nowMs: NOW, today });
    expect(idle.studying).toBe(false);
    expect(idle.warm).toBeGreaterThan(0.6);
    expect(idle.warm).toBeLessThan(0.7);
    const studying = displayStatus({ state: 'studying', startedAt: NOW - 100, updatedAt: NOW - 100, endedAt: NOW - 1000, todaySec: 600, date: today }, { nowMs: NOW, today });
    expect(studying.studying).toBe(true);
    expect(studying.warm).toBe(0);
  });

  test('displayStatus — 공부 끝내고 앱을 닫아 onDisconnect가 bg로 바꿔도 온기는 남는다', () => {
    const d = displayStatus({ state: 'bg', startedAt: null, endedAt: NOW - 60 * 1000, updatedAt: NOW - 30 * 1000, date: today }, { nowMs: NOW, today });
    expect(d.studying).toBe(false);
    expect(d.warm).toBeGreaterThan(0.9);
  });

  test('displayStatus — 카운트다운이 백그라운드에서 끝나 못 알렸으면 예정 종료를 끝난 시각으로 본다', () => {
    const s = { state: 'bg', startedAt: NOW - 70 * 60 * 1000, plannedEndAt: NOW - 10 * 60 * 1000, mode: 'book', updatedAt: NOW - 70 * 60 * 1000, date: today };
    const d = displayStatus(s, { nowMs: NOW, today });
    expect(d.studying).toBe(false); // 예정 종료 + 5분이 지났다
    expect(d.warm).toBeGreaterThan(0.6);
  });

  test('displayStatus — 끝이 없는 타이머가 60분 신뢰창을 넘겨 내려가면 언제 끝났는지 모르므로 온기 없음', () => {
    const s = { state: 'bg', startedAt: NOW - 3 * 3600 * 1000, updatedAt: NOW - 2 * 3600 * 1000, mode: 'book', date: today };
    const d = displayStatus(s, { nowMs: NOW, today });
    expect(d.studying).toBe(false);
    expect(d.warm).toBe(0);
  });

  test('displayStatus — 식어 가는 자리의 색은 마지막 공부 모드, 모르면 기본(book), 온기가 없으면 null', () => {
    const fire = displayStatus({ state: 'idle', mode: 'fire', endedAt: NOW - 60 * 1000, updatedAt: NOW, date: today }, { nowMs: NOW, today });
    expect(fire.mode).toBeNull(); // 공부 중 모드는 아니다 — 공부 중 표시와 섞이지 않는다
    expect(fire.warmMode).toBe('fire');
    const old = displayStatus({ state: 'idle', endedAt: NOW - 60 * 1000, updatedAt: NOW, date: today }, { nowMs: NOW, today });
    expect(old.warmMode).toBe('book');
    const cold = displayStatus({ state: 'idle', mode: 'ultra', endedAt: NOW - WARM_MS - 1, updatedAt: NOW, date: today }, { nowMs: NOW, today });
    expect(cold.warmMode).toBeNull();
  });

  test('displayStatus — 옛 앱(endedAt 없음)은 온기 없음, 30분 지나면 없음', () => {
    expect(displayStatus({ state: 'idle', updatedAt: NOW, todaySec: 600, date: today }, { nowMs: NOW, today }).warm).toBe(0);
    expect(displayStatus({ state: 'idle', endedAt: NOW - WARM_MS - 1, updatedAt: NOW, date: today }, { nowMs: NOW, today }).warm).toBe(0);
  });
});

describe('assignSeats', () => {
  const { assignSeats } = require('../studyRoomCore');

  test('입장 순서(joinedAt)대로 앞자리부터, 동률은 uid 타이브레이크 — 결정적', () => {
    const rows = [
      { uid: 'c', joinedAt: 300 },
      { uid: 'b', joinedAt: 100 },
      { uid: 'z', joinedAt: 200 },
      { uid: 'a', joinedAt: 200 },
    ];
    expect(assignSeats(rows).map(r => r.uid)).toEqual(['b', 'a', 'z', 'c']);
    // 원본 불변
    expect(rows[0].uid).toBe('c');
  });
});

describe('좌석 도면 (ROOM_THEMES/resolveSeats)', () => {
  const { ROOM_THEMES, themeOf, TOTAL_SEATS, resolveSeats } = require('../studyRoomCore');

  test('모든 테마 도면에 1~30번 좌석이 정확히 한 번씩 (0=통로 제외)', () => {
    Object.entries(ROOM_THEMES).forEach(([key, th]) => {
      const all = th.zones.flatMap(z => z.rows.flat()).filter(n => n !== 0).sort((a, b) => a - b);
      expect(all).toEqual(Array.from({ length: TOTAL_SEATS }, (_, i) => i + 1));
    });
  });

  test('themeOf: 미지정/알 수 없는 테마는 카페 폴백 (구버전 방 호환)', () => {
    expect(themeOf(undefined)).toBe(ROOM_THEMES.cafe);
    expect(themeOf('weird')).toBe(ROOM_THEMES.cafe);
    expect(themeOf('library')).toBe(ROOM_THEMES.library);
  });

  test('본인이 고른 자리 우선, 중복 선택은 먼저 입장한 사람 승, 미선택/밀린 사람은 앞번호 자동 착석', () => {
    const rows = [
      { uid: 'a', joinedAt: 100, seat: 7 },
      { uid: 'b', joinedAt: 200, seat: 7 },  // a와 중복 → 밀림
      { uid: 'c', joinedAt: 300 },           // 미선택
      { uid: 'd', joinedAt: 400, seat: 99 }, // 범위 밖 → 미선택 취급
    ];
    const bySeat = resolveSeats(rows);
    expect(bySeat[7].uid).toBe('a');
    expect(bySeat[1].uid).toBe('b'); // 밀린 b가 빈 앞번호
    expect(bySeat[2].uid).toBe('c');
    expect(bySeat[3].uid).toBe('d');
  });
});

describe('withNicknameTags', () => {
  const { withNicknameTags } = require('../studyRoomCore');

  test('중복 닉네임만 uid 끝 4자 꼬리표, 유일하면 그대로', () => {
    const rows = [
      { uid: 'abcd1234', nickname: '토루' },
      { uid: 'efgh5678', nickname: '토루' },
      { uid: 'ijkl9012', nickname: '공부왕' },
    ];
    const out = withNicknameTags(rows);
    expect(out[0].displayName).toBe('토루 #1234');
    expect(out[1].displayName).toBe('토루 #5678');
    expect(out[2].displayName).toBe('공부왕');
  });
});

describe('todayStudySec', () => {
  test('오늘 세션만 합산 (date 기준 — 불변식 4)', () => {
    const sessions = [
      { date: '2027-01-15', durationSec: 1800 },
      { date: '2027-01-15', durationSec: 600 },
      { date: '2027-01-14', durationSec: 99999 },
      { date: '2027-01-15' }, // durationSec 없음 방어
    ];
    expect(todayStudySec(sessions, '2027-01-15')).toBe(2400);
    expect(todayStudySec(null, '2027-01-15')).toBe(0);
  });
});

describe('heartbeatEligible (좀비 스냅샷 방어)', () => {
  const { heartbeatEligible } = require('../studyRoomCore');

  test('카운트다운: 예정 종료+1분까지만 — 지난 스냅샷은 좀비', () => {
    const cd = { type: 'countdown', status: 'running', totalSec: 3600, resumedAt: NOW - 1800_000, elapsedSecAtResume: 0 };
    expect(heartbeatEligible(cd, NOW)).toBe(true); // 30분 경과, 30분 남음
    expect(heartbeatEligible(cd, NOW + 1800_000 + 30_000)).toBe(true); // 종료 후 30초 (유예 내)
    expect(heartbeatEligible(cd, NOW + 1800_000 + 120_000)).toBe(false); // 종료 후 2분 → 좀비
  });

  test('자유/뽀모(끝없는 타이머): 벽시계 경과 5시간 상한 — 강제종료된 앱의 무한 공부 중 방지', () => {
    const mk = (type, elapsedHr) => ({
      type, status: 'running', pomoPhase: 'work',
      resumedAt: NOW - elapsedHr * 3600_000, elapsedSecAtResume: 0,
    });
    expect(heartbeatEligible(mk('free', 4.9), NOW)).toBe(true);
    expect(heartbeatEligible(mk('free', 5.1), NOW)).toBe(false);
    expect(heartbeatEligible(mk('pomodoro', 4.9), NOW)).toBe(true);
    expect(heartbeatEligible(mk('pomodoro', 5.1), NOW)).toBe(false); // 뽀모 좀비도 차단 (페이즈 전환엔 앱 JS 필요)
  });

  test('미실행/랩/null은 자격 없음', () => {
    expect(heartbeatEligible(null, NOW)).toBe(false);
    expect(heartbeatEligible({ type: 'lap', status: 'running', resumedAt: NOW }, NOW)).toBe(false);
    expect(heartbeatEligible({ type: 'free', status: 'paused', elapsedSec: 100 }, NOW)).toBe(false);
  });
});

describe('subjectLabel 클램프', () => {
  test('60자 초과 라벨은 잘라서 전송 (서버 규칙 subjectLabel<=60과 쌍)', () => {
    const t = { type: 'free', status: 'running', label: '가'.repeat(100), startedAt: NOW };
    const p = buildPresence(t, { todaySec: 0, today: '2027-01-15', nowMs: NOW });
    expect(p.subjectLabel).toHaveLength(60);
  });
});

describe('extractRoomCode — 클립보드 텍스트에서 초대 코드 추출', () => {
  const { extractRoomCode, genRoomCode } = require('../studyRoomCore');

  test('공유 메시지 전체에서 코드만 찾는다 (스토어 URL의 영숫자 런은 무시)', () => {
    const msg = '[열공메이트] "우리방" 스터디룸에 초대해요!\n앱에서 통계탭 > 스터디룸 > 코드 입력: XK7P2M\n\niPhone: https://apps.apple.com/app/id6759892516\nAndroid: https://play.google.com/store/apps/details?id=com.yeolgong.timer';
    expect(extractRoomCode(msg)).toBe('XK7P2M');
  });

  test('코드 단독/소문자/앞뒤 공백도 인식', () => {
    expect(extractRoomCode('XK7P2M')).toBe('XK7P2M');
    expect(extractRoomCode('  xk7p2m \n')).toBe('XK7P2M');
  });

  test('제외 문자(0/O/1/I/L) 포함 6자 단어나 길이 다른 토큰은 거부', () => {
    expect(extractRoomCode('IPHONE')).toBe(null);   // I, O 미포함 문자셋
    expect(extractRoomCode('ABC12')).toBe(null);    // 5자
    expect(extractRoomCode('ABCD123')).toBe(null);  // 7자 런
    expect(extractRoomCode('')).toBe(null);
    expect(extractRoomCode(null)).toBe(null);
    expect(extractRoomCode('x'.repeat(3000))).toBe(null); // 과대 입력 가드
  });

  test('생성된 코드는 항상 추출 가능 (라운드트립)', () => {
    for (let i = 0; i < 20; i++) {
      const c = genRoomCode();
      expect(extractRoomCode(`초대 코드: ${c} 입니다`)).toBe(c);
    }
  });
});

describe('cheerView (응원 표시 상태)', () => {
  const { buildCheer, cheerView, CHEER_FRESH_MS } = require('../studyRoomCore');

  test('buildCheer: 시각만 기록 — 보낸 사람 정보를 담지 않는다(익명)', () => {
    expect(buildCheer(NOW)).toEqual({ at: NOW });
  });

  test('최근 5분 내 응원만 집계, 최신 시각 노출', () => {
    const node = {
      u1: { at: NOW - 60_000 },
      u2: { at: NOW - 10_000 },
      u3: { at: NOW - CHEER_FRESH_MS - 1000 }, // 만료
    };
    const v = cheerView(node, NOW);
    expect(v.count).toBe(2);
    expect(v.latestAt).toBe(NOW - 10_000);
    expect(v.latestNick).toBeUndefined(); // 익명 — 보낸이 표시 필드 없음
  });

  test('빈 노드/전부 만료/잘못된 값 방어', () => {
    expect(cheerView(null, NOW)).toEqual({ count: 0, latestAt: 0 });
    expect(cheerView({ u1: { at: NOW - CHEER_FRESH_MS } }, NOW).count).toBe(0);
    expect(cheerView({ u1: null, u2: {} }, NOW).count).toBe(0);
  });

  test('같은 사람이 여러 번 보내도 uid 키라 1건으로 합쳐짐', () => {
    const node = { u1: { at: NOW - 1000 } }; // 재응원은 덮어쓰기
    expect(cheerView(node, NOW).count).toBe(1);
  });
});

// 2026-12-02 아스트라 검증 — 친구 방에서 「쉬는시간」 항목이 공부 중으로 보이던 것
test('buildPresence: 연속 타이머의 「쉬는시간」 항목은 휴식 중으로 보낸다', () => {
  const now = 1800000000000;
  const seq = { type: 'sequence', status: 'running', label: '쉬는시간', startedAt: now - 60000, resumedAt: now - 60000,
    seqPhase: 'work', seqIndex: 1, seqItems: [{ label: '수학' }, { label: '쉬는시간', isBreak: true }], totalSec: 900, elapsedSecAtResume: 0 };
  expect(buildPresence(seq, { nowMs: now }).subjectLabel).toBe('휴식 중');
  expect(buildPresence({ ...seq, seqIndex: 0, label: '수학' }, { nowMs: now }).subjectLabel).toBe('수학');
});
