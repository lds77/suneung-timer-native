import fs from 'fs';
import path from 'path';
import {
  isPreviewBuild, isFakeUid, withPreviewFakes, withFakeHidden, fakePhase, fakePresence,
  FAKE_PHASES, FAKE_PHASE_MS, FAKE_TARGET,
} from '../previewFakeRoom';
import { displayStatus, roomMemberViews, roomFloorPlan, MAIN_LOUNGE_CODE, loungeStudyUntil } from '../studyRoomCore';

const NOW = Date.UTC(2026, 11, 6, 3, 0, 0);
const TODAY = '2026-12-06';

function realRoom(n) {
  const members = {};
  const status = {};
  for (let i = 1; i <= n; i++) {
    // 셋 중 하나는 옛 앱처럼 자리를 저장하지 않았다
    members[`u${i}`] = { nickname: `회원${i}`, character: 'toru', joinedAt: NOW - 30 * 864e5 + i, ...(i % 3 ? { seat: i } : {}) };
    status[`u${i}`] = { updatedAt: NOW - 60 * 1000, date: TODAY, todaySec: 0 };
  }
  return { room: { members }, status, cheers: {} };
}

describe('미리보기 판별 — 정식 앱·OTA에서는 켜지지 않는다', () => {
  const prodId = 'com.yeolgong.timer';
  const previewId = 'com.yeolgong.timer.preview';
  test.each([
    ['android', 'ios', 'package', 'bundleIdentifier'],
    ['ios', 'android', 'bundleIdentifier', 'package'],
  ])('%s에서는 내장 실행과 해당 플랫폼의 미리보기 ID가 모두 필요하다', (os, other, field, otherField) => {
    const preview = { [os]: { [field]: previewId } };
    const prod = { [os]: { [field]: prodId }, [other]: { [otherField]: previewId } };
    expect(isPreviewBuild(true, os, preview)).toBe(true);
    expect(isPreviewBuild(true, os, prod)).toBe(false);
    expect(isPreviewBuild(true, os, null)).toBe(false);
    expect(isPreviewBuild(true, os, { [os]: { [field]: 'other.preview' } })).toBe(false);
    expect(isPreviewBuild(undefined, os, preview)).toBe(false);
    for (const manifest of [prod, preview, null]) {
      expect(isPreviewBuild(false, os, manifest)).toBe(false);
    }
  });
  test('플랫폼이나 실행 정보가 없으면 꺼진다', () => {
    expect(isPreviewBuild(true, undefined, { android: { package: previewId } })).toBe(false);
    expect(isPreviewBuild()).toBe(false);
  });
  test('화면은 네이티브 실행 정보로 판별하고 머리 줄 길게 누르기는 미리보기에서만 붙는다', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../screens/StudyRoomScreen.js'), 'utf8');
    expect(src).toContain('const PREVIEW = isPreviewBuild(Updates.isEmbeddedLaunch, Platform.OS, Constants.expoConfig);');
    expect(src).toMatch(/onLongPress=\{PREVIEW && step === 'room' \? toggleFake : undefined\}/);
    // 방을 닫으면 끄고, 토글은 켬·끔만
    expect(src.replace(/\r\n/g, '\n')).toMatch(/setSelectedFloor\(null\);\n\s+setFakeSince\(null\);\n\s+return;/);
    expect(src).toMatch(/setFakeSince\(fakeSince \? null : Date\.now\(\)\);/);
  });
});

describe('가짜 회원 채우기', () => {
  test('라운지가 아니면 그대로 돌려준다', () => {
    const data = realRoom(5);
    expect(withPreviewFakes(data, { code: 'ABCDEF', since: NOW, now: NOW, today: TODAY })).toBe(data);
    expect(withPreviewFakes(data, { code: 'STUDY3', since: NOW, now: NOW, today: TODAY })).toBe(data);
  });

  test('실제 회원과 합쳐 약 95명 — 4층까지 열리고, 실제 회원이 저장한 자리와 겹치지 않는다', () => {
    const data = realRoom(23);
    const out = withPreviewFakes(data, { code: MAIN_LOUNGE_CODE, since: NOW, now: NOW, today: TODAY });
    const entries = Object.entries(out.room.members);
    expect(entries).toHaveLength(FAKE_TARGET);
    const realSeats = new Set(Object.values(data.room.members).map(m => m.seat).filter(Boolean));
    const fakes = entries.filter(([uid]) => isFakeUid(uid));
    expect(fakes).toHaveLength(FAKE_TARGET - 23);
    for (const [, m] of fakes) {
      expect(realSeats.has(m.seat)).toBe(false);
      expect(m.seat).toBeGreaterThanOrEqual(1);
      expect(m.seat).toBeLessThanOrEqual(120);
      expect(m.joinedAt).toBeGreaterThan(NOW - 1); // 실제 회원보다 늦게 — 다툼에서 실제 회원이 이긴다
    }
    // 원본은 그대로다 (화면 상태·서버로 새지 않는다)
    expect(Object.keys(data.room.members)).toHaveLength(23);
    expect(Object.keys(data.status)).toHaveLength(23);

    const views = roomMemberViews(out, withFakeHidden([], out), TODAY, NOW);
    expect(views).toHaveLength(FAKE_TARGET); // 가짜가 유령으로 걸러지지 않는다
    const plan = roomFloorPlan(MAIN_LOUNGE_CODE, views, 'u1', null);
    expect(plan.floors.map(f => f.number)).toEqual([1, 2, 3, 4]);
    expect(plan.floor).toBe(1);
    expect(plan.floors.some(f => f.studying > 0)).toBe(true);
  });

  test('숨긴 가짜는 앱의 숨김 목록을 바꾸지 않고 따로 더한다', () => {
    const out = withPreviewFakes(realRoom(3), { code: MAIN_LOUNGE_CODE, since: NOW, now: NOW, today: TODAY });
    const blocked = ['u2'];
    const hidden = withFakeHidden(blocked, out);
    expect(blocked).toEqual(['u2']);
    expect(hidden).toContain('u2');
    expect(hidden.filter(isFakeUid).length).toBeGreaterThan(0);
    for (const uid of hidden.filter(isFakeUid)) expect(out.room.members[uid].seat % 17).toBe(0);
  });
});

describe('상태가 시간에 따라 바뀐다 — 실선·점선·끔이 계속 오간다', () => {
  test('한 사람이 다섯 단계를 30초씩 돈다', () => {
    const seen = new Set();
    for (let k = 0; k < FAKE_PHASES.length; k++) seen.add(fakePhase(40, NOW + k * FAKE_PHASE_MS));
    expect([...seen].sort()).toEqual([...FAKE_PHASES].sort());
  });

  test('단계마다 실제 표시 판정이 기대대로 나온다', () => {
    const at = (phase) => {
      for (let seat = 1; seat < 200; seat++) if (fakePhase(seat, NOW) === phase) return seat;
      throw new Error(phase);
    };
    const view = (seat) => {
      const p = fakePresence(seat, NOW, TODAY);
      const v = displayStatus(p, { nowMs: NOW, today: TODAY });
      return { ...v, studyingNow: !!loungeStudyUntil(p, v, NOW) };
    };
    expect(view(at('book'))).toMatchObject({ studying: true, mode: 'book', studyingNow: true });
    expect(view(at('fire'))).toMatchObject({ studying: true, mode: 'fire', studyingNow: true });
    expect(view(at('rest'))).toMatchObject({ studying: true, studyingNow: false });
    const warm = view(at('warm'));
    expect(warm.studying).toBe(false);
    expect(warm.warm).toBeGreaterThan(0);
    expect(view(at('off'))).toMatchObject({ studying: false, warm: 0 });
  });
});

describe('가짜 회원을 누르면 서버로 가지 않는다 (화면 소스)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../screens/StudyRoomScreen.js'), 'utf8').replace(/\r\n/g, '\n');
  test('자리 메뉴(응원·숨기기·알리기)는 가짜면 안내만', () => {
    expect(src).toMatch(/const seatMenu = \(m\) => \{\n\s+if \(isFakeUid\(m\.uid\)\) \{ fakeNotice\(\); return; \}/);
  });
  test('숨긴 가짜 자리는 「다시 보기」 대신 안내', () => {
    expect(src).toMatch(/onPress=\{\(\) => isFakeUid\(m\.uid\) \? fakeNotice\(\) : Alert\.alert\('숨긴 사용자'/);
  });
  test('가짜를 켠 동안은 빈자리를 눌러도 내 자리를 서버에 옮기지 않는다', () => {
    expect(src).toMatch(/const handleSit = async \(seatNo\) => \{\n(\s*\/\/[^\n]*\n)?\s+if \(fakeSince\) \{/);
  });
  test('가짜는 members 계산 입력에만 — roomData 상태에 넣지 않는다', () => {
    expect(src).not.toMatch(/setRoomData\([^)]*withPreviewFakes/);
    expect(src.match(/withPreviewFakes\(/g)).toHaveLength(1);
  });
});
