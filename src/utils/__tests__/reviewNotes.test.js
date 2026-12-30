// 오답노트 순수 로직 테스트 — 설계: docs/review-notes-design.md

const {
  makeNoteFromTodo, chapterSuggestions, groupBySubjectChapter, noteSorter, UNCATEGORIZED,
} = require('../reviewNotes');

describe('makeNoteFromTodo', () => {
  test('할일 필드를 노트 콘텐츠로 매핑 (제목=text, 본문=memo, sourceTodoId)', () => {
    const todo = {
      id: 'todo_1', text: '  이차함수 오답  ', memo: '  판별식 부호 실수  ',
      subjectId: 's1', subjectLabel: '수학', subjectColor: '#f00', subjectIcon: 'calc',
    };
    const n = makeNoteFromTodo(todo);
    expect(n).toEqual({
      subjectId: 's1', subjectLabel: '수학', subjectColor: '#f00', subjectIcon: 'calc',
      chapter: '', title: '이차함수 오답', body: '판별식 부호 실수', color: null, sourceTodoId: 'todo_1',
    });
  });

  test('과목 없는 할일 → subject 필드 null, id/timestamp는 넣지 않음', () => {
    const n = makeNoteFromTodo({ id: 't', text: 'x' });
    expect(n.subjectId).toBeNull();
    expect(n.subjectLabel).toBeNull();
    expect(n.id).toBeUndefined();
    expect(n.createdAt).toBeUndefined();
  });

  test('null/undefined 입력에도 안전', () => {
    expect(makeNoteFromTodo(null).title).toBe('');
    expect(makeNoteFromTodo(undefined).sourceTodoId).toBeNull();
  });
});

describe('chapterSuggestions', () => {
  const notes = [
    { subjectId: 's1', chapter: '2단원' },
    { subjectId: 's1', chapter: '1단원' },
    { subjectId: 's1', chapter: '1단원' },   // 중복
    { subjectId: 's1', chapter: '   ' },      // 공백만 → 제외
    { subjectId: 's2', chapter: '독해' },
    { subjectId: null, chapter: '기타메모' },
  ];
  test('해당 과목의 비어있지 않은 챕터만, 중복 제거·정렬', () => {
    expect(chapterSuggestions(notes, 's1')).toEqual(['1단원', '2단원']);
  });
  test('미분류(subjectId null) 챕터', () => {
    expect(chapterSuggestions(notes, null)).toEqual(['기타메모']);
  });
  test('노트 없으면 빈 배열', () => {
    expect(chapterSuggestions([], 's1')).toEqual([]);
    expect(chapterSuggestions(null, 's1')).toEqual([]);
  });
});

describe('groupBySubjectChapter', () => {
  const subjects = [
    { id: 's1', name: '수학', color: '#f00' },
    { id: 's2', name: '영어', color: '#00f' },
  ];
  const notes = [
    { id: 'n1', subjectId: 's2', chapter: '독해', updatedAt: 10 },
    { id: 'n2', subjectId: 's1', chapter: '2단원', updatedAt: 20 },
    { id: 'n3', subjectId: 's1', chapter: '2단원', updatedAt: 30 },
    { id: 'n4', subjectId: 's1', chapter: '', updatedAt: 40 },       // 미분류 챕터
    { id: 'n5', subjectId: 'gone', chapter: 'x', updatedAt: 50, subjectLabel: '삭제과목' }, // 삭제된 과목
    { id: 'n6', subjectId: null, chapter: '', updatedAt: 60 },        // 미분류 과목
  ];

  test('과목은 subjects 순서, 미분류/삭제 과목은 끝', () => {
    const g = groupBySubjectChapter(notes, subjects);
    expect(g.map(x => x.subjectId)).toEqual(['s1', 's2', 'gone', null]);
    expect(g[0].subjectLabel).toBe('수학');
    expect(g[3].subjectLabel).toBe(UNCATEGORIZED);
  });

  test('삭제된 과목은 노트의 비정규화 라벨로 표시', () => {
    const g = groupBySubjectChapter(notes, subjects);
    const gone = g.find(x => x.subjectId === 'gone');
    expect(gone.subjectLabel).toBe('삭제과목');
  });

  // 안내가 「미분류로 남아요」라고 적혀 있었다 — 지운 과목의 오답은 그 과목 이름에 표시가 붙은 묶음으로 남는다
  test('사용법의 안내가 오답노트 화면이 붙이는 표시를 그대로 말한다', () => {
    const read = (p) => require('fs').readFileSync(require('path').join(__dirname, '../..', p), 'utf8');
    const line = read('screens/SettingsScreen.js').match(/과목을 지워도 오답은[^\\\n]*/)[0];
    const label = read('screens/ReviewNotesScreen.js').match(/g\.deletedSubject && [^\n]*?(\(삭제된 과목\))/)[1];
    expect(line).toContain(label);
    expect(line).not.toContain(UNCATEGORIZED);
  });

  test('챕터는 이름순 + 미분류 맨 끝, 노트는 updatedAt desc', () => {
    const g = groupBySubjectChapter(notes, subjects);
    const math = g[0];
    expect(math.count).toBe(3);
    expect(math.chapters.map(c => c.name)).toEqual(['2단원', UNCATEGORIZED]);
    expect(math.chapters[0].notes.map(n => n.id)).toEqual(['n3', 'n2']); // 30 > 20
  });

  test('빈 입력 안전', () => {
    expect(groupBySubjectChapter([], subjects)).toEqual([]);
    expect(groupBySubjectChapter(null, null)).toEqual([]);
  });

  test('sort:review — 안 본 것 먼저, 그다음 오래 전 복습 순', () => {
    const ns = [
      { id: 'x', subjectId: 's1', chapter: '', updatedAt: 5, lastReviewedAt: 200 }, // 최근 복습
      { id: 'y', subjectId: 's1', chapter: '', updatedAt: 5, lastReviewedAt: 100 }, // 오래 전 복습
      { id: 'z', subjectId: 's1', chapter: '', updatedAt: 5 },                        // 안 봄
    ];
    const g = groupBySubjectChapter(ns, subjects, { sort: 'review' });
    expect(g[0].chapters[0].notes.map(n => n.id)).toEqual(['z', 'y', 'x']);
  });
});

describe('noteSorter', () => {
  test('recent(기본)은 updatedAt desc', () => {
    const arr = [{ updatedAt: 1 }, { updatedAt: 3 }, { updatedAt: 2 }];
    expect(arr.slice().sort(noteSorter('recent')).map(n => n.updatedAt)).toEqual([3, 2, 1]);
  });
  test('review는 안 본 것(-) 먼저', () => {
    const arr = [{ lastReviewedAt: 50 }, {}, { lastReviewedAt: 10 }];
    expect(arr.slice().sort(noteSorter('review')).map(n => n.lastReviewedAt ?? 'none'))
      .toEqual(['none', 10, 50]);
  });
});

// 키보드를 내리려고 누른 뒤로 가기가 한 번 더 눌리면 적던 글과 찍은 사진·녹음이 말없이 지워졌다 (2026-12-28)
describe('적던 오답을 말없이 버리지 않는다', () => {
  const { noteWouldBeLost } = require('../reviewNotes');
  const fresh = { id: null, subjectId: 's1', chapter: '', title: '', body: '', color: '#E8575A', attachments: [], origFiles: [] };
  const saved = { id: 'n1', subjectId: 's1', chapter: '2단원', title: '판별식', body: '부호', attachments: [{ file: 'a.jpg' }] };
  const open = { ...saved, color: null, origFiles: ['a.jpg'] };

  test('새 오답 — 과목이나 색만 골랐으면 그냥 닫고, 적은 것이 하나라도 있으면 묻는다', () => {
    expect(noteWouldBeLost(null)).toBe(false);
    expect(noteWouldBeLost(fresh)).toBe(false);
    expect(noteWouldBeLost({ ...fresh, title: '  ' })).toBe(false);
    for (const add of [{ title: 'ㄱ' }, { body: 'ㄱ' }, { chapter: 'ㄱ' }, { attachments: [{ file: 'b.jpg' }] }, { attachments: [{ file: 'c.m4a', type: 'audio' }] }]) expect(noteWouldBeLost({ ...fresh, ...add })).toBe(true);
  });

  test('고치던 오답 — 열어 보기만 했으면 그냥 닫고, 바꾼 것이 있으면 묻는다', () => {
    expect(noteWouldBeLost(open, saved)).toBe(false);
    expect(noteWouldBeLost({ ...open, body: '부호 ' }, saved)).toBe(false);
    for (const add of [{ title: '판별식 2' }, { body: '' }, { chapter: '' }, { subjectId: null }, { color: '#E8575A' }, { attachments: [] }, { attachments: [{ file: 'a.jpg' }, { file: 'b.jpg' }] }]) expect(noteWouldBeLost({ ...open, ...add }, saved)).toBe(true);
  });

  test('화면 — 뒤로 가기와 「닫기」가 같은 길을 지나고, 「계속 쓰기」를 고르면 그대로 남는다', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../screens/ReviewNotesScreen.js'), 'utf8').replace(/\r\n/g, '\n');
    expect(src).toMatch(/<Modal visible=\{!!editor\}[^\n]*onRequestClose=\{closeEditor\}/);
    expect(src).toMatch(/onPress=\{closeEditor\}[^\n]*닫기/);
    const body = src.match(/ const closeEditor = \(\) => \{[\s\S]*?\n {2}\};/)[0];
    const close = (editor, recording = false) => {
      const seen = { dropped: 0, asked: null };
      new Function('blockedByRecording', 'noteWouldBeLost', 'editor', 'notes', 'dropEditor', 'Alert', `${body}\ncloseEditor();`)(
        () => recording, noteWouldBeLost, editor, [saved], () => { seen.dropped += 1; }, { alert: (title, message, buttons) => { seen.asked = buttons; } });
      return seen;
    };
    expect(close(fresh)).toEqual({ dropped: 1, asked: null });
    expect(close(open)).toEqual({ dropped: 1, asked: null });
    for (const editor of [{ ...fresh, body: '적던 글' }, { ...open, body: '고친 글' }]) {
      const seen = close(editor);
      expect(seen.dropped).toBe(0);
      expect(seen.asked.map((b) => b.text)).toEqual(['계속 쓰기', '닫기']);
      expect(seen.asked[0].onPress).toBeUndefined();
      seen.asked[1].onPress();
      expect(seen.dropped).toBe(1);
    }
    expect(close({ ...fresh, body: '적던 글' }, true)).toEqual({ dropped: 0, asked: null }); // 녹음 중이면 전처럼 먼저 막는다
  });
});

// 사진을 줄이는 데 몇 초가 걸리는 폰이 있다. 그사이 닫거나 저장하면 고른 사진이 말없이 사라지거나 파일만 폰에 남았다 (2026-12-28 독립 검토)
describe('사진을 넣는 사이에 — 닫거나 저장하면', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../../screens/ReviewNotesScreen.js'), 'utf8').replace(/\r\n/g, '\n');
  const cut = (re) => { const m = src.match(re); if (!m) throw new Error('자리를 못 찾음 ' + re); return m[0]; };

  test('쓰던 편집기에만 붙고, 닫혔거나 다른 오답을 열었으면 만든 파일을 지운다', () => {
    const run = (editor, key) => {
      const gone = []; let next = editor;
      new Function('setEditor', 'deleteFiles', 'KEY', cut(/ {2}const attachTo = [\s\S]*?\n {2}\}\);/) + "\nattachTo(KEY, [{ file: 'b.jpg' }, { file: 'c.jpg' }]);")(
        (fn) => { next = fn(editor); }, (files) => gone.push(...files), key);
      return { next, gone };
    };
    const mine = { key: 7, attachments: [{ file: 'a.jpg' }] };
    expect(run(mine, 7)).toEqual({ next: { key: 7, attachments: [{ file: 'a.jpg' }, { file: 'b.jpg' }, { file: 'c.jpg' }] }, gone: [] });
    expect(run(null, 7)).toEqual({ next: null, gone: ['b.jpg', 'c.jpg'] });
    const other = { key: 8, attachments: [] };
    expect(run(other, 7)).toEqual({ next: other, gone: ['b.jpg', 'c.jpg'] });
  });

  test('사진·소리 파일·녹음 셋 다 그 길을 지나고, 편집기마다 표가 붙는다', () => {
    expect(src.match(/\battachTo\((?:key|editor\?\.key), /g)).toHaveLength(3);
    expect(src.match(/\[\.\.\.\(e\.attachments \|\| \[\]\)/g)).toHaveLength(1);
    expect(src.match(/key: Date\.now\(\)/g)).toHaveLength(2);
  });

  test('넣는 중에 저장하면 기다리라고 말한다. 끝나지 않는 폰에서는 10초 뒤부터 저장된다', () => {
    const save = (since) => {
      const seen = { saved: 0, toast: [] };
      new Function('editor', 'blockedByRecording', 'app', 'addingSince', 'subjects', 'normalizeAttachments', 'setEditor', cut(/ {2}const saveEditor = \(\) => \{[\s\S]*?\n {2}\};/) + '\nsaveEditor();')(
        { id: null, title: '제목', body: '', chapter: '', subjectId: null, attachments: [] }, () => false,
        { showToastCustom: (m) => seen.toast.push(m), addReviewNote: () => { seen.saved += 1; } }, { current: since }, [], (a) => a, () => {});
      return seen;
    };
    expect(save(0)).toEqual({ saved: 1, toast: [] });
    expect(save(Date.now() - 500)).toEqual({ saved: 0, toast: ['사진을 넣는 중이에요. 잠시 뒤에 저장해 주세요'] });
    expect(save(Date.now() - 11000)).toEqual({ saved: 1, toast: [] });
    const pick = cut(/ {2}const pickFrom = async \(source\) => \{[\s\S]*?\n {2}\};/);
    expect(pick).toMatch(/addingSince\.current = Date\.now\(\);[\s\S]*finally \{\s*addingSince\.current = 0;/);
  });
});

// ★녹음을 준비하는 사이(처음에는 0.3초쯤, 권한 창이 뜨면 더 길게) 편집기를 닫으면★ 멈출 단추가 없는 녹음이 켜졌다 (2026-12-30)
describe('녹음을 준비하는 사이에 편집기가 닫히면 녹음을 켜지 않는다', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../../screens/ReviewNotesScreen.js'), 'utf8').replace(/\r\n/g, '\n');
  const body = src.match(/ {2}const startRecording = async \(\) => \{[\s\S]*?\n {2}\};/)[0];
  const start = async ({ closeAt, openAfter = null, broken = false, os = 'android' }) => {
    const seen = []; const openKey = { current: 7 }; const startingRef = { current: false };
    const step = (name) => () => { seen.push(name); if (closeAt === name) openKey.current = openAfter; return Promise.resolve({ granted: true }); };
    const recorder = { isRecording: false, prepareToRecordAsync: () => (broken ? Promise.reject(new Error('준비 실패')) : step('준비')()), record: () => seen.push('녹음'), stop: step('놓음') };
    const app = { suspendSounds: () => seen.push('소리 재움'), resumeSounds: () => seen.push('소리 다시'), showToastCustom: (m) => seen.push(m) };
    await new Function('editor', 'openKey', 'startingRef', 'stoppingRef', 'recorder', 'app', 'requestRecordingPermissionsAsync', 'setAudioModeAsync', 'setRecording', 'stopPlayback', 'canAddAudio', 'Alert', 'VOICE_RECORDING_OPTIONS', 'MAX_AUDIO', 'Platform',
      body + '\nreturn startRecording();')({ key: 7, attachments: [] }, openKey, startingRef, { current: false }, recorder, app, step('권한'),
      (m) => { seen.push(m.allowsRecording ? '녹음 모드' : '재생 모드'); return Promise.resolve(); }, (on) => seen.push(`녹음 중 ${on}`), () => {}, () => true, { alert: () => {} }, {}, 3, { OS: os });
    expect(startingRef.current).toBe(false);
    return seen;
  };

  test('그대로 있으면 켠다', async () => {
    expect(await start({})).toEqual(['권한', '소리 재움', '녹음 모드', '준비', '녹음', '녹음 중 true']);
  });
  test('권한 창에서 닫혔으면 아무것도 건드리지 않는다', async () => {
    expect(await start({ closeAt: '권한' })).toEqual(['권한']);
  });
  test('준비하는 사이에 닫히거나 다른 오답으로 바뀌면 녹음기를 놓고 소리를 돌려준다', async () => {
    for (const openAfter of [null, 8]) expect(await start({ closeAt: '준비', openAfter })).toEqual(['권한', '소리 재움', '녹음 모드', '준비', '놓음', '재생 모드', '소리 다시']);
  });
  // expo-audio(아이폰)는 준비만 된 녹음기의 stop()을 흘려듣고, 앱으로 돌아올 때 준비된 녹음기를 모두 켠다
  test('아이폰에서는 켰다가 바로 멈춘다 — 준비된 채로 두면 나중에 저 혼자 켜진다', async () => {
    expect(await start({ closeAt: '준비', os: 'ios' })).toEqual(['권한', '소리 재움', '녹음 모드', '준비', '녹음', '놓음', '재생 모드', '소리 다시']);
  });
  test('준비에 실패하면 소리를 돌려주고 알린다', async () => {
    expect(await start({ broken: true })).toEqual(['권한', '소리 재움', '녹음 모드', '재생 모드', '소리 다시', '녹음을 시작하지 못했어요']);
  });
  test('닫힌 바로 뒤에 켜진 녹음도 정리한다', () => {
    const effect = src.match(/ {2}useEffect\(\(\) => \{\n {4}if \(!visible \|\| !editor\) \{[\s\S]*?\n {2}\}, \[[^\]]*\]\);/)[0];
    const finish = jest.fn(); let deps;
    const run = (visible, editor, recording) => new Function('useEffect', 'visible', 'editor', 'recording', 'stopPlayback', 'finishRecording', effect)((fn, d) => { deps = d; fn(); }, visible, editor, recording, () => {}, finish);
    run(true, { key: 7 }, true); expect(finish).not.toHaveBeenCalled(); expect(deps).toEqual([true, true, true]);
    run(true, null, true); expect(finish).toHaveBeenCalledWith({ discard: true }); expect(deps).toEqual([true, false, true]);
    expect(src).toMatch(/useEffect\(\(\) => \{ openKey\.current = visible \? editor\?\.key \?\? null : null; \}, \[visible, editor\?\.key\]\);/);
  });
});

// 화면이 꺼지면 expo-audio가 녹음을 잠시 멈춘다. 3분까지 말할 수 있는데 화면은 보통 30초 만에 꺼진다 (2026-12-30 가상 폰: 50초를 말했는데 27초만 남았다)
describe('오답에 목소리를 녹음하는 동안 화면이 저절로 꺼지지 않는다', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../../screens/ReviewNotesScreen.js'), 'utf8').replace(/\r\n/g, '\n');
  const effect = src.match(/ {2}useEffect\(\(\) => \{\n {4}if \(!recording\) return undefined;[\s\S]*?\n {2}\}, \[recording\]\);/)[0];
  const run = (recording, fails = false) => {
    const seen = []; let end;
    const say = (what) => (tag) => { seen.push(`${what} ${tag}`); return fails ? Promise.reject(new Error('화면을 못 켜 둠')) : Promise.resolve(); };
    new Function('useEffect', 'recording', 'activateKeepAwakeAsync', 'deactivateKeepAwake', effect)((fn, deps) => { expect(deps).toEqual([recording]); end = fn(); }, recording, say('켜 둠'), say('놓음'));
    return { seen, end };
  };

  test('녹음하는 동안에만 켜 두고, 끝나거나 화면을 떠나면 놓는다', () => {
    expect(run(false)).toEqual({ seen: [], end: undefined });
    const on = run(true); expect(on.seen).toEqual(['켜 둠 voice-memo']);
    on.end(); expect(on.seen).toEqual(['켜 둠 voice-memo', '놓음 voice-memo']);
    expect(src).toMatch(/import \{ activateKeepAwakeAsync, deactivateKeepAwake \} from 'expo-keep-awake';/);
  });

  test('화면을 못 켜 두는 폰에서도 녹음은 그대로 된다', async () => {
    const lost = jest.fn(); process.on('unhandledRejection', lost);
    const on = run(true, true); on.end(); await new Promise((r) => setTimeout(r, 20));
    process.off('unhandledRejection', lost); expect(lost).not.toHaveBeenCalled();
  });
});
