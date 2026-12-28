/**
 * 다른 말의 화면에 물결표로 「부터 ~ 까지」를 적는 자리가 없는가 (2026-12-28).
 *
 * 유럽에서 물결표는 「약」이라는 뜻이라 「17:00~17:50」이 이상하게 읽힌다. 범위는 I.to(또는 그것을 쓰는 until)로 적는다.
 * 한국어가 든 줄은 번역표가 통째로 바꾸므로 보지 않는다 — 한글 없이 물결표만 끼운 줄이 번역을 빠져나간다.
 * 스토어 그림에서 GPT가 찾은 자리: 주간 시간표의 블록 세 곳.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const KOREAN_ONLY = /ExamTimerTab\.js$/; // 시험 타이머는 한국어 화면에만 있다
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  if (e.isDirectory()) return e.name === '__tests__' ? [] : walk(path.join(dir, e.name));
  return e.name.endsWith('.js') ? [path.join(dir, e.name)] : [];
});
const RANGE = [/`~\$\{/, /[^\s'"`]~\{/, /\}\s?~\s?\$?\{/];

test('범위를 물결표로 바로 적은 줄이 없다', () => {
  const bad = [];
  for (const file of [path.join(ROOT, 'App.js'), ...walk(path.join(ROOT, 'src'))]) {
    if (KOREAN_ONLY.test(file)) continue;
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
      const code = line.replace(/\{\/\*.*?\*\/\}/g, '').replace(/(^|\s)\/\/.*$/, '');
      if (/^\s*\*/.test(line) || !RANGE.some((r) => r.test(code))) return;
      // 한글이 번역표를 지나는 글 안에 함께 있으면 그 말의 기호로 바뀐다
      if (/[`>'"][^`<'"]*[가-힣][^`<'"]*~|~[^`<'"]*[가-힣]/.test(code) && !/`~\$\{/.test(code)) return;
      bad.push(`${path.relative(ROOT, file).replace(/\\/g, '/')}:${i + 1} ${code.trim().slice(0, 120)}`);
    });
  }
  expect(bad).toEqual([]);
});

test('말마다의 범위 기호 — 한국어는 물결표, 일본어·중국어는 전각, 나머지는 줄표', () => {
  const { I, setLanguage } = require('../runtime');
  const mark = (id) => { setLanguage(id, {}); return I.ko ? '~' : I.to.trim(); };
  expect(['ko', 'ja', 'zh-Hans', 'zh-Hant', 'de', 'en', 'fr', 'ar'].map(mark)).toEqual(['~', '〜', '～', '～', '–', '–', '–', '–']);
  setLanguage('ko', {});
});
