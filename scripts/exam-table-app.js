// 앱의 시험 표(src/constants/examTable.json)를 웹 표(js/exams.js)에서 만든다.
//
//   node scripts/exam-table-app.js          만들어 쓴다
//   node scripts/exam-table-app.js --check  다르면 알리고 1로 끝난다
//
// 시험을 더하거나 시간을 고칠 때는 웹 표만 고치고 이것을 돌린다. 손으로 고치면 웹과 앱이 갈린다 —
// 12/25에 웹은 36개인데 앱 시험판에는 옛 사본의 2개만 들어 있었다. src/utils/__tests__/examTimerApp.test.js도 같은지 본다.
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '../src/constants/examTable.json');
// 웹 쪽(page)·웹 검색어(find)·앱 소개 글(app)은 앱에서 쓰지 않는다
const FIELDS = ['id', 'group', 'name', 'short', 'say', 'basis', 'checked', 'modes'];

function appTable({ GROUPS, EXAMS } = require('../js/exams.js')) {
  return {
    updatedAt: EXAMS.map((e) => e.checked).sort().pop(),
    groups: GROUPS.map(({ id, name }) => ({ id, name })),
    exams: EXAMS.map((e) => Object.fromEntries(FIELDS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]))),
  };
}

module.exports = { appTable, OUT };

if (require.main === module) {
  const next = `${JSON.stringify(appTable(), null, 2)}\n`;
  const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  if (process.argv.includes('--check')) {
    if (now !== next) { console.error('앱의 시험 표가 웹 표와 다릅니다 — node scripts/exam-table-app.js'); process.exit(1); }
    console.log('앱의 시험 표가 웹 표와 같습니다.');
  } else {
    fs.writeFileSync(OUT, next);
    const t = JSON.parse(next);
    console.log(`시험 ${t.exams.length}개 · 갈래 ${t.groups.length}개 (${t.updatedAt})`);
  }
}
