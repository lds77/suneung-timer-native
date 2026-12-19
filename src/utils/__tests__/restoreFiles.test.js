// 사진 복원 — 옆에 복사한 뒤 바꾸고, 실제로 옮긴 수를 돌려준다 (아스트라 재검토 3 P2-3)
let mockFiles = {};
let mockFailCopy = new Set();
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'doc/',
  cacheDirectory: 'cache/',
  makeDirectoryAsync: jest.fn(async () => {}),
  deleteAsync: jest.fn(async (p) => { delete mockFiles[p]; }),
  copyAsync: jest.fn(async ({ from, to }) => {
    if (mockFailCopy.has(from) || !(from in mockFiles)) throw new Error('no space');
    mockFiles[to] = mockFiles[from];
  }),
  moveAsync: jest.fn(async ({ from, to }) => { mockFiles[to] = mockFiles[from]; delete mockFiles[from]; }),
}), { virtual: true });

const { restoreFiles, ARCHIVE_DIR } = require('../backupArchive');
const { ATTACH_SUBDIR } = require('../attachments');

beforeEach(() => { mockFiles = {}; mockFailCopy = new Set(); });

test('복사가 실패한 사진은 원래 사진을 그대로 두고 센 수에서 빠진다', async () => {
  const root = 'cache/stage/';
  const dest = (f) => `doc/${ATTACH_SUBDIR}${f}`;
  const src = (f) => `${root}${ARCHIVE_DIR}${f}`;
  mockFiles[dest('a.jpg')] = 'OLD-A';
  mockFiles[dest('b.jpg')] = 'OLD-B';
  mockFiles[src('a.jpg')] = 'NEW-A';
  mockFiles[src('b.jpg')] = 'NEW-B';
  mockFailCopy.add(src('b.jpg'));
  const done = await restoreFiles(root, ['a.jpg', 'b.jpg']);
  expect(done).toBe(1);
  expect(mockFiles[dest('a.jpg')]).toBe('NEW-A');
  expect(mockFiles[dest('b.jpg')]).toBe('OLD-B'); // 지워지지 않았다
  expect(Object.keys(mockFiles).some(k => k.includes('.restoring/'))).toBe(false);
});

test('「a.jpg.part」 같은 이름의 사진이 있어도 서로 지우지 않는다 (확인 4)', async () => {
  const root = 'cache/stage/';
  const dest = (f) => `doc/${ATTACH_SUBDIR}${f}`;
  const src = (f) => `${root}${ARCHIVE_DIR}${f}`;
  mockFiles[src('a.jpg.part')] = 'P';
  mockFiles[src('a.jpg')] = 'A';
  expect(await restoreFiles(root, ['a.jpg.part', 'a.jpg'])).toBe(2);
  expect(mockFiles[dest('a.jpg.part')]).toBe('P');
  expect(mockFiles[dest('a.jpg')]).toBe('A');
});
