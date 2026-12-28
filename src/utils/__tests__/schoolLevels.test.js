// 초등 두 단계는 새로 고를 수 없다 — 이미 쓰는 사람은 그대로 (2026-12-29, 스토어의 「13세 이상」과 말을 맞춤)
import fs from 'fs';
import path from 'path';
import { schoolAllowed } from '../schoolLevels';

const IDS = ['elementary_lower', 'elementary_upper', 'middle', 'high', 'nsuneung', 'university', 'exam_prep'];
const read = f => fs.readFileSync(path.join(__dirname, '../../..', f), 'utf8').replace(/\r\n/g, '\n');

describe('새로 고를 수 있는 학교급', () => {
  test('처음 켠 사람과 중학생 이상에게는 초등이 안 보인다', () => {
    for (const now of [undefined, null, '', 'middle', 'high', 'exam_prep']) {
      expect(IDS.filter(id => schoolAllowed(id, now))).toEqual(['middle', 'high', 'nsuneung', 'university', 'exam_prep']);
    }
    expect(schoolAllowed('elementary')).toBe(false); // 온보딩은 초등을 'elementary' 하나로 적는다
  });
  test('이미 초등으로 쓰는 사람에게는 초등 둘이 다 보인다 — 3학년에서 4학년으로 오를 수 있게', () => {
    for (const now of ['elementary', 'elementary_lower', 'elementary_upper']) expect(IDS.filter(id => schoolAllowed(id, now))).toEqual(IDS);
  });
  test('filter에 그대로 넘겨도 순번을 지금 학교급으로 읽지 않는다', () => {
    expect(IDS.filter(schoolAllowed)).toEqual(['middle', 'high', 'nsuneung', 'university', 'exam_prep']);
  });
  test('온보딩과 설정의 고르는 자리가 이 규칙을 지난다', () => {
    expect(read('App.js')).toMatch(/SCHOOL_OPTIONS\.filter\(opt => schoolAllowed\(opt\.school\)\)\.map\(/);
    expect(read('App.js')).not.toMatch(/SCHOOL_OPTIONS\.map\(/);
    expect(read('src/screens/SettingsScreen.js')).toMatch(/SCHOOL_LEVELS\.filter\(s => schoolAllowed\(s\.id, app\.settings\.schoolLevel\)\)\.map\(/);
    expect(read('src/screens/SettingsScreen.js')).not.toMatch(/SCHOOL_LEVELS\.map\(/);
  });
});
