/**
 * promo-video-flows.cjs — 어떤 순서로 누르고 언제 찍는가. promo-video-shots.cjs가 부른다.
 * 자리(AT)는 1080×2316, 밀도 480, 글자 크기 기본에서 잰 값이다. 타이머가 도는 동안에는 글자를 못 읽어 자리로 누른다.
 */
const AT = {
  focusMode: [540, 1140], plainMode: [540, 870], // 「어떻게 공부할래?」의 집중모드·일반모드
  clockView: [816, 198], clockExpand: [916, 1144], // 타이머 카드의 「시계」, 그 시계 오른쪽 아래의 키우기
  phrase: [540, 1500], globe: [324, 2080], // 이탈 뒤 따라 쓰는 칸, 자판의 지구본(영어 ↔ 한국어)
};
const KEYS = { ㅈ: [164, 1622], ㅣ: [964, 1774], ㅂ: [58, 1622], ㅜ: [750, 1926], ㅇ: [324, 1774] }; // Gboard 두벌식
const last = (l) => l[l.length - 1]; // 아래 탭은 같은 글자 가운데 맨 끝에 있다
const hhmm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`; };
const planMs = (kind) => (kind === 'student' ? 50 : 100) * 60000; // 남겨 둔 계획의 길이
const grass = (m, name) => { m.press('통계', 2500, last); m.press('잔디', 3000); m.snap(name); };

module.exports = {
  /** 01 집중 탭 → 02 ▶ → 03 집중모드 → 05 결과 → 06 「완전 집중」 → 07 다 끝낸 집중 탭 → 08b 잔디 */
  run(kind, m, pre) {
    console.log(`  ${m.open(kind).line}`);
    m.snap(`${pre}01`);
    m.press('▶', 1600); // 남은 계획이 하나뿐이라 ▶도 하나다
    m.snap(`${pre}02`);
    // 03 — 잠금 화면이 처음 숫자부터 줄어든다. 자르는 자리는 화면이 어두워진 때
    const lock = m.record(); m.wait(900);
    m.sh(`input tap ${AT.focusMode.join(' ')}`); const started = m.phoneNow();
    m.wait(6500); m.snap(`${pre}03`); m.wait(9500);
    lock.stop(`${pre}03`, (raw) => m.lockTimes(raw).dark + 0.05, 12.5);
    // 05 — 폰의 시계를 끝나기 9초 앞으로 돌린다(한 번에 멀리 돌리지 않고 두 번에 나눈다). 앱은 00:01 다음에 바로 결과를 띄운다
    m.setClock(started + planMs(kind) * 0.6); m.wait(2500);
    const end = started + planMs(kind); m.bar(hhmm(end));
    const done = m.record(); m.setClock(end - 9000); m.wait(9000 + 8500);
    done.stop(`${pre}05`, (raw) => { const { ticks, lit } = m.lockTimes(raw); const t = ticks.filter((x) => x < lit); return t[t.length - 3] + 0.05; }); // 00:03이 뜬 때
    // 06 — 점수가 오른다
    m.snap(`${pre}06a`);
    const fire = m.find('완전 집중');
    const rate = m.record(); m.wait(900); m.tap(fire.x, fire.y, 3200);
    rate.stop(`${pre}06`, 0.8);
    m.snap(`${pre}06b`);
    // 07 — 끝낸 뒤의 집중 탭
    m.press('완료', 3200, last);
    if (m.nodes().some((n) => n.text === '나중에')) m.press('나중에', 1500);
    m.snap(`${pre}07`);
    grass(m, `${pre}08b`);
  },

  /** 08a 잔디 — 끝내기 전 */
  grass(kind, m, pre) { m.open(kind); grass(m, `${pre}08a`); },

  /** 09 플래너 → 주간. 앱이 스스로 지금 시각 언저리로 내려간다. 공시생용은 아침이 보이는 09b와, 아침 9시에서 밤까지 천천히 내려가는 녹화도 */
  week(kind, m, pre) {
    m.open(kind); m.press('플래너', 2500, last); m.press('주간', 2500); m.snap(`${pre}09`);
    if (kind !== 'gongsi') return;
    for (let i = 0; i < 4; i += 1) { m.sh('input swipe 540 700 540 1700 500'); m.wait(700); } // 맨 위는 6시, 한 시간이 180
    // 8시 40분이 맨 위에 오게. 끝에서 잠깐 멈췄다 떼어 더 미끄러지지 않게 한다
    m.sh('input motionevent DOWN 540 1700; for y in 1660 1600 1540 1480 1420 1360 1300 1240 1200 1196 1196 1196; do input motionevent MOVE 540 $y; done; sleep 0.3; input motionevent UP 540 1196');
    m.wait(1500); m.snap(`${pre}09b`);
    const day = m.record(); m.wait(1300); m.sh('input swipe 540 1900 540 780 5200'); m.wait(2600); day.stop(`${pre}09`, 0.6);
  },

  /** 04 다른 앱에 다녀온 화면 → 04b 문구를 따라 쓴 화면 */
  away(kind, m, pre) {
    m.open(kind); m.press('▶', 1600); m.tap(...AT.focusMode, 3500);
    m.sh('input keyevent 3'); m.wait(2500); m.setClock(m.phoneNow() + 72000); m.wait(1500); // 홈으로 나가 1분 넘게
    m.launch(); m.wait(3500);
    // 두 그림의 자리가 같도록 자판을 한 번 올렸다 내린 뒤에 찍는다
    m.tap(...AT.phrase, 1800); m.sh('input keyevent 4'); m.wait(1500); m.snapStill(`${pre}04`);
    for (let i = 0; i < 2; i += 1) {
      m.tap(...AT.phrase, 1800);
      for (const k of 'ㅈㅣㅂㅈㅜㅇ') m.tap(...KEYS[k], 260);
      m.sh("input text '!'"); m.wait(900); m.sh('input keyevent 4'); m.wait(1500);
      if (m.nodes().some((n) => n.text === '다시 집중하기!')) return m.snapStill(`${pre}04b`);
      m.tap(...AT.phrase, 1500); for (let j = 0; j < 12; j += 1) m.sh('input keyevent 67'); m.tap(...AT.globe, 1200); // 자판이 영어였다
    }
    throw Error('문구를 따라 쓰지 못했다 — 자판 자리(KEYS)를 다시 잴 것');
  },

  /** 10 일반모드 「기본」(처음부터) · 10b 같은 타이머가 40% 지났을 때 → 11 「시계」 전체 화면. 폰에서는 앱이 세로로만 돈다 */
  ring(kind, m, pre) {
    m.open(kind); m.press('▶', 1600);
    const RING = '560:180:260:590'; // 동그라미 속 숫자
    const steady = (raw) => { const t = m.look(raw, RING).filter(([, v]) => v > 1).map(([x]) => x).filter((x, i, a) => !i || x - a[i - 1] > 0.3); const i = t.findIndex((x, j) => t[j + 3] && [1, 2, 3].every((k) => Math.abs(t[j + k] - t[j + k - 1] - 1) < 0.35)); return Math.max(0, (t[i] ?? 1) - 0.5); };
    const a = m.record(); m.wait(900); m.sh(`input tap ${AT.plainMode.join(' ')}`); const started = m.phoneNow(); m.wait(16000); a.stop(`${pre}10`, steady, 12.5);
    m.setClock(started + planMs(kind) * 0.2); m.wait(2000); m.setClock(started + planMs(kind) * 0.4); m.bar(hhmm(started + planMs(kind) * 0.4)); m.wait(2500);
    const b = m.record(); m.wait(14500); b.stop(`${pre}10b`, 0.8, 12.5);
    m.tap(...AT.clockView, 2000); m.snap(`${pre}11a`);
    const c = m.record(); m.wait(900); m.tap(...AT.clockExpand, 7000); m.snap(`${pre}11`); m.wait(9000); c.stop(`${pre}11`, 0.8);
  },

  /** 10 집중 탭 맨 위의 D-Day (공시생용) */
  top(kind, m, pre) { m.open(kind); m.snap(`${pre}10`); },
};
