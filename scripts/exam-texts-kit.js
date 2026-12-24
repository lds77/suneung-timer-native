// 시험 타이머 글에서 함께 쓰는 셈과 표 — 분과 문항 수는 언제나 js/exams.js의 값으로 셈한다.

/** 분과 문항 수로 한 문항에 쓸 수 있는 시간을 적는다 */
const per = (min, q) => {
  const s = Math.round((min * 60) / q);
  return (Math.floor(s / 60) ? `${Math.floor(s / 60)}분` : '') + (s % 60 ? `${s >= 60 ? ' ' : ''}${s % 60}초` : '');
};

/** 마킹에 남기는 시간에 따라 한 문항에 쓸 수 있는 시간 */
const paceTable = (total, q, marks) => `<table>
        <caption>${total}분에서 마킹 시간을 빼고 ${q}문항으로 나눴어요</caption>
        <thead><tr><th scope="col">마킹에 남기는 시간</th><th scope="col">푸는 시간</th><th scope="col">한 문항에</th></tr></thead>
        <tbody>
          ${marks.map((m) => `<tr><th scope="row">${m}분</th><td>${total - m}분</td><td>${per(total - m, q)}</td></tr>`).join('\n          ')}
        </tbody>
      </table>`;

const parts = (mode) => mode.parts.map((p) => `${p.name} ${p.min}분`).join(', ');
const modeOf = (exam, id) => exam.modes.find((m) => m.id === id);

/** 이어서 재는 방법(run)을 시각표로. start는 '9:30'처럼 첫 교시가 시작하는 시각 */
const clock = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const timetable = (mode, start, caption) => {
  let t = Number(start.split(':')[0]) * 60 + Number(start.split(':')[1]);
  const hasQ = mode.steps.some((s) => s.q);
  const rows = mode.steps.map((s) => {
    const from = t; t += s.min;
    return s.rest ? '' : `<tr><th scope="row">${s.name}</th><td>${clock(from)}~${clock(t)}</td><td>${s.min}분</td>${hasQ ? `<td>${s.q || ''}</td>` : ''}</tr>`;
  }).filter(Boolean);
  return `<table>
        <caption>${caption}</caption>
        <thead><tr><th scope="col">교시</th><th scope="col">시각</th><th scope="col">시간</th>${hasQ ? '<th scope="col">문항</th>' : ''}</tr></thead>
        <tbody>
          ${rows.join('\n          ')}
        </tbody>
      </table>`;
};

module.exports = { per, paceTable, parts, modeOf, timetable };
