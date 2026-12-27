// src/utils/reviewNotes.js
// 오답노트(영구 학습 노트) 순수 로직 — 할일→노트 변환, 과목·챕터 그룹핑, 챕터 자동완성.
// 부수효과 없음(Date.now/generateId/저장 금지) → useAppState가 id/타임스탬프를 채우고 저장한다.
// 설계: docs/review-notes-design.md

import { getSubtasks } from './todoUtils';

export const UNCATEGORIZED = '미분류';

// 문자열 안전 트림 (null/undefined → '')
const clean = (s) => (typeof s === 'string' ? s.trim() : '');

// 할일 → 오답노트 콘텐츠 필드. id/createdAt/updatedAt은 상태 계층에서 채움.
// 과목 비정규화 필드는 할일의 것을 복사(editSubject 캐스케이드로 이후 동기화).
export const makeNoteFromTodo = (todo) => {
  const t = todo || {};
  const checklist = getSubtasks(t).map(s => `· ${clean(s.text)} (${s.done ? '완료' : '미완료'})`).join('\n');
  return {
    subjectId: t.subjectId ?? null,
    subjectLabel: t.subjectLabel ?? null,
    subjectColor: t.subjectColor ?? null,
    subjectIcon: t.subjectIcon ?? null,
    chapter: '',
    title: clean(t.text),
    body: [clean(t.memo), checklist].filter(Boolean).join('\n\n'),
    color: null,
    sourceTodoId: t.id ?? null,
  };
};

// 저장하지 않고 닫으면 잃는 것이 있는가. 새 오답은 적은 글이나 첨부가 하나라도 있으면(과목·색만 고른 것은 아니다), 고치던 오답은 저장된 것(saved)과 다르면
export const noteWouldBeLost = (editor, saved) => {
  if (!editor) return false;
  const files = (n) => (Array.isArray(n?.attachments) ? n.attachments : []).map((a) => a?.file).filter(Boolean).join('|');
  if (!editor.id) return !!(clean(editor.title) || clean(editor.body) || clean(editor.chapter) || files(editor));
  return ['title', 'body', 'chapter'].some((k) => clean(editor[k]) !== clean(saved?.[k]))
    || ['subjectId', 'color'].some((k) => (editor[k] ?? null) !== (saved?.[k] ?? null)) || files(editor) !== files(saved);
};

// 그 과목의 기존 챕터 목록(비어있지 않은 것) — 자동완성용. locale 정렬, 중복 제거.
export const chapterSuggestions = (notes, subjectId) => {
  const set = new Set();
  (notes || []).forEach((n) => {
    if ((n.subjectId ?? null) !== (subjectId ?? null)) return;
    const c = clean(n.chapter);
    if (c) set.add(c);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
};

// 노트 정렬 비교 함수. mode 'recent'=수정 최신순(기본), 'review'=복습 필요순(안 본 것/오래된 것 먼저).
export const noteSorter = (mode) => (mode === 'review'
  ? (a, b) => {
      // 안 본 것(lastReviewedAt 없음) = -1 로 취급해 맨 앞, 그다음 오래 전 복습 순
      const la = a.lastReviewedAt ?? -1;
      const lb = b.lastReviewedAt ?? -1;
      if (la !== lb) return la - lb;
      return (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
    }
  : (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

// 과목 → 챕터 그룹 트리 (표시용). subjects 배열 순서를 따르고, 미분류/삭제 과목은 끝.
// opts.sort: 'recent'(기본) | 'review'. 챕터는 이름 locale 정렬 + '미분류'(빈 챕터) 맨 끝.
export const groupBySubjectChapter = (notes, subjects, opts = {}) => {
  const sortFn = noteSorter(opts.sort);
  const subjList = Array.isArray(subjects) ? subjects : [];
  const order = new Map(subjList.map((s, i) => [s.id, i]));
  const byId = new Map(subjList.map((s) => [s.id, s]));

  // 과목별 버킷
  const buckets = new Map(); // key: subjectId | '\u0000null'
  (notes || []).forEach((n) => {
    const sid = n.subjectId ?? null;
    const key = sid == null ? '\u0000null' : sid;
    if (!buckets.has(key)) buckets.set(key, { sid, notes: [] });
    buckets.get(key).notes.push(n);
  });

  const groups = Array.from(buckets.values()).map(({ sid, notes: bn }) => {
    const subj = sid != null ? byId.get(sid) : null;
    // 챕터 그룹핑
    const chapMap = new Map();
    bn.forEach((n) => {
      const c = clean(n.chapter);
      if (!chapMap.has(c)) chapMap.set(c, []);
      chapMap.get(c).push(n);
    });
    const chapters = Array.from(chapMap.entries())
      .map(([name, arr]) => ({
        name: name || UNCATEGORIZED,
        raw: name,
        notes: arr.slice().sort(sortFn),
      }))
      .sort((a, b) => {
        if (a.raw === '' && b.raw !== '') return 1;   // 미분류 맨 끝
        if (b.raw === '' && a.raw !== '') return -1;
        return a.name.localeCompare(b.name, 'ko');
      });
    // 정렬 랭크: 0=알려진 과목(subjects 순서), 1=삭제된 과목(라벨 有), 2=미분류(과목 없음, 맨 끝)
    const rank = sid == null ? 2 : (byId.has(sid) ? 0 : 1);
    return {
      subjectId: sid,
      subjectLabel: subj?.name ?? bn[0]?.subjectLabel ?? UNCATEGORIZED,
      subjectColor: subj?.color ?? bn[0]?.subjectColor ?? null,
      subjectIcon: subj?.icon ?? bn[0]?.subjectIcon ?? null,
      count: bn.length,
      chapters,
      deletedSubject: rank === 1,   // subjectId는 있으나 subjects에 없음(삭제된 과목)
      _rank: rank,
      _order: rank === 0 ? order.get(sid) : 0,
    };
  });

  // 알려진 과목은 subjects 순서 → 삭제된 과목 → 미분류 순
  groups.sort((a, b) => {
    if (a._rank !== b._rank) return a._rank - b._rank;
    if (a._order !== b._order) return a._order - b._order;
    return a.subjectLabel.localeCompare(b.subjectLabel, 'ko');
  });
  return groups;
};
