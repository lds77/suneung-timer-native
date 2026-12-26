// 유령 정리로 명단에서 빠진 사용자의 복귀 (2026-11-04 제보).
// Firebase 연결만 메모리로 바꾸고 studyRoom.js의 실제 흐름을 돌린다.
// 규칙은 docs/firebase-database.rules.json 중 이 흐름이 닿는 부분만 옮겼다. 진짜 규칙은 실기기로 본다.

// session: 이 폰에 저장된 익명 계정이 있는가 · signIns: 새 계정을 만든 횟수 · connected: 서버와 이어져 있나(undefined면 답하지 않는다)
const mockDb = { tree: {}, me: 'kid', offline: false, writes: [], session: true, signIns: 0, deleted: 0, connected: undefined };

const mockRead = (path) => path.split('/').filter(Boolean)
  .reduce((node, key) => (node == null ? undefined : node[key]), mockDb.tree);

const mockWrite = (path, value) => {
  const keys = path.split('/').filter(Boolean);
  const parents = [];
  let node = mockDb.tree;
  keys.slice(0, -1).forEach((key) => {
    if (node[key] == null) node[key] = {};
    parents.push([node, key]);
    node = node[key];
  });
  const last = keys[keys.length - 1];
  if (value == null) delete node[last];
  else node[last] = value;
  // RTDB에는 빈 노드가 없다
  parents.reverse().forEach(([parent, key]) => {
    if (Object.keys(parent[key]).length === 0) delete parent[key];
  });
};

const mockIsMember = (roomId) => !!mockRead(`rooms/${roomId}/members/${mockDb.me}`);

const mockAllowed = (path, value) => {
  const [top, roomId, uid, field, child] = path.split('/');
  if (top === 'users') return roomId === mockDb.me;
  if (top === 'status') return value == null ? true : uid === mockDb.me && mockIsMember(roomId);
  if (top === 'cheers') return value == null;
  if (top === 'rooms' && uid === 'members') {
    const target = field;
    if (target !== mockDb.me) {
      const cutoff = Date.now() - 14 * 86400000;
      return value == null && (mockRead(`rooms/${roomId}/members/${target}/joinedAt`) || 0) < cutoff
        && (mockRead(`status/${roomId}/${target}/updatedAt`) || 0) < cutoff;
    }
    if (child === 'seat') return mockIsMember(roomId) && typeof value === 'number';
    if (value == null) return true;
    return !!mockRead(`rooms/${roomId}`) && !!value.nickname && !!value.joinedAt;
  }
  if (top === 'rooms' && uid === undefined) {
    const room = mockRead(`rooms/${roomId}`);
    if (value == null) return !room?.members;
    return !room && value.ownerUid === mockDb.me;
  }
  return false;
};

const mockCommit = (entries) => {
  if (mockDb.offline) throw new Error('offline');
  if (!entries.every(([path, value]) => mockAllowed(path, value))) throw new Error('PERMISSION_DENIED');
  entries.forEach(([path, value]) => {
    mockWrite(path, value);
    mockDb.writes.push(path);
  });
};

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { firebase: { databaseURL: 'https://fake' } } } },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));
jest.mock('../durableAuthStorage', () => ({ durableAuthStorage: {} }));
jest.mock('firebase/app', () => ({
  initializeApp: () => ({}), getApps: () => [], getApp: () => ({}),
}));
jest.mock('firebase/auth', () => ({
  initializeAuth: () => ({
    get currentUser() { return mockDb.session ? { uid: mockDb.me } : null; },
    onAuthStateChanged: (cb) => { if (!mockDb.session && !mockDb.silent) Promise.resolve().then(() => cb(null)); return () => {}; },
  }),
  getAuth: () => ({}),
  getReactNativePersistence: () => ({}),
  signInAnonymously: async () => { if (mockDb.offline) throw new Error('offline'); mockDb.session = true; mockDb.signIns += 1; return { user: { uid: mockDb.me } }; },
  deleteUser: async () => { if (mockDb.keepAccount) throw new Error('auth/requires-recent-login'); mockDb.deleted += 1; mockDb.session = false; },
}));
jest.mock('firebase/database', () => ({
  getDatabase: () => ({}),
  ref: (_db, path = '') => ({ path }),
  serverTimestamp: () => Date.now(),
  get: async ({ path }) => {
    if (mockDb.offline || mockDb.failedRead === path) throw new Error('offline');
    if (path === 'rooms/STUDY2/members' && mockDb.beforeReadMembers) {
      mockDb.beforeReadMembers();
      mockDb.beforeReadMembers = null;
    }
    const value = mockRead(path);
    return { exists: () => value != null, val: () => value ?? null };
  },
  runTransaction: async ({ path }, transform) => {
    if (mockDb.beforeClaim) { mockDb.beforeClaim(); mockDb.beforeClaim = null; }
    const value = transform(mockRead(path) ?? null);
    if (value !== undefined) mockCommit([[path, value]]);
    return { committed: value !== undefined, snapshot: { val: () => mockRead(path) ?? null } };
  },
  set: async ({ path }, value) => mockCommit([[path, value]]),
  remove: async ({ path }) => mockCommit([[path, null]]),
  update: async ({ path }, patch) => mockCommit(Object.entries(patch).map(
    ([key, value]) => [path ? `${path}/${key}` : key, value]
  )),
  onValue: ({ path }, ok, cancel) => {
    const [top, roomId] = path.split('/');
    if ((top === 'status' || top === 'cheers') && !mockIsMember(roomId)) {
      cancel?.(new Error('PERMISSION_DENIED'));
      return () => {};
    }
    if (path !== '.info/connected') ok({ val: () => mockRead(path) ?? null });
    else if (mockDb.connected !== undefined) ok({ val: () => mockDb.connected });
    return () => {};
  },
  onDisconnect: () => ({ update: async () => {}, cancel: async () => {} }),
  push: async () => {},
}));

const LONG_AGO = () => Date.now() - 30 * 24 * 60 * 60 * 1000;
const member = (nickname) => ({ nickname, character: 'toru', joinedAt: LONG_AGO() });
const filledRoom = (name, count) => ({
  name,
  ownerUid: 'owner',
  createdAt: 1,
  theme: 'cafe',
  members: Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`m${i}`, { ...member(`사람${i}`), joinedAt: Date.now() }])
  ),
});

let api;
beforeEach(() => {
  jest.resetModules();
  mockDb.me = 'kid';
  mockDb.session = true;
  mockDb.signIns = 0;
  mockDb.deleted = 0;
  mockDb.keepAccount = false;
  mockDb.connected = undefined;
  mockDb.offline = false;
  mockDb.failedRead = null;
  mockDb.beforeClaim = null;
  mockDb.beforeReadMembers = null;
  mockDb.writes = [];
  mockDb.tree = {
    users: { kid: { nickname: '아이', character: 'toru', roomId: 'STUDY2' } },
    rooms: { STUDY2: { name: '열공 라운지', ownerUid: 'owner', createdAt: 1, theme: 'cafe', members: { mate: member('친구') } } },
    status: { STUDY2: { mate: { state: 'studying', updatedAt: Date.now() } } },
  };
  api = require('../studyRoom');
});

describe('reconcileMembership', () => {
  test('명단에 있으면 아무것도 쓰지 않는다', async () => {
    mockDb.tree.rooms.STUDY2.members.kid = member('아이');
    await expect(api.reconcileMembership()).resolves.toEqual({ roomId: 'STUDY2', known: true });
    expect(mockDb.writes).toEqual([]);
  });

  test('스스로 나간 사람은 돌아가지 않는다', async () => {
    delete mockDb.tree.users.kid.roomId;
    await expect(api.reconcileMembership()).resolves.toEqual({ roomId: null, known: true });
    expect(mockRead('rooms/STUDY2/members/kid')).toBeUndefined();
  });

  test('★정리된 사람은 같은 라운지로 돌아오고 다른 사람은 그대로다', async () => {
    const before = Date.now();
    const r = await api.reconcileMembership();
    expect(r).toEqual({ roomId: 'STUDY2', known: true, rejoined: true });
    expect(mockRead('rooms/STUDY2/members/kid').nickname).toBe('아이');
    expect(mockRead('rooms/STUDY2/members/kid').joinedAt).toBeGreaterThanOrEqual(before);
    expect(mockRead('users/kid/roomId')).toBe('STUDY2');
    expect(mockRead('rooms/STUDY2/members/mate').nickname).toBe('친구');
    expect(api.takeMembershipNotice()).toBeNull();
  });

  test('돌아온 뒤에는 내 상태가 다시 올라간다', async () => {
    await api.syncPresence({ state: 'studying', updatedAt: 1 });
    expect(mockRead('status/STUDY2/kid')).toBeUndefined();
    await api.reconcileMembership();
    await api.syncPresence({ state: 'studying', updatedAt: 2 });
    expect(mockRead('status/STUDY2/kid').updatedAt).toBe(2);
  });

  test('있던 라운지가 찼으면 다음 호점으로 간다', async () => {
    mockDb.tree.rooms.STUDY2 = filledRoom('열공 라운지', 120);
    const r = await api.reconcileMembership();
    expect(r.roomId).toBe('STUDY3');
    expect(mockRead('users/kid/roomId')).toBe('STUDY3');
    expect(mockRead('rooms/STUDY3/members/kid').nickname).toBe('아이');
  });

  test('라운지가 전부 찼으면 로비로 가고 이유를 한 번 알린다', async () => {
    ['STUDY2', 'STUDY3', 'STUDY4', 'STUDY5'].forEach((code) => {
      mockDb.tree.rooms[code] = filledRoom('열공 라운지', code === 'STUDY2' ? 120 : 30);
    });
    await expect(api.reconcileMembership()).resolves.toEqual({ roomId: null, known: true });
    expect(mockRead('users/kid/roomId')).toBeUndefined();
    expect(api.takeMembershipNotice()).toContain('라운지 자리가 정리됐어요');
    expect(api.takeMembershipNotice()).toBeNull();
  });

  test('★코드 방에서 정리된 사람도 같은 방으로 돌아온다', async () => {
    mockDb.tree.users.kid.roomId = 'ABCDEF';
    mockDb.tree.rooms.ABCDEF = filledRoom('우리 반', 3);
    await expect(api.reconcileMembership()).resolves.toEqual({ roomId: 'ABCDEF', known: true, rejoined: true });
    expect(mockRead('rooms/ABCDEF/members/kid').nickname).toBe('아이');
  });

  test('코드 방이 찼으면 내 방을 비우고 코드를 알려 준다', async () => {
    mockDb.tree.users.kid.roomId = 'ABCDEF';
    mockDb.tree.rooms.ABCDEF = filledRoom('우리 반', 30);
    await expect(api.reconcileMembership()).resolves.toEqual({ roomId: null, known: true });
    expect(mockRead('users/kid/roomId')).toBeUndefined();
    expect(api.takeMembershipNotice()).toContain('방(ABCDEF) 자리가 정리됐어요');
  });

  test('코드 방이 사라졌으면 내 방을 비운다', async () => {
    mockDb.tree.users.kid.roomId = 'ABCDEF';
    await expect(api.reconcileMembership()).resolves.toEqual({ roomId: null, known: true });
    expect(mockRead('users/kid/roomId')).toBeUndefined();
    expect(api.takeMembershipNotice()).toContain('찾지 못했어요');
  });

  test('★네트워크 실패는 정리로 치지 않는다', async () => {
    mockDb.offline = true;
    const r = await api.reconcileMembership();
    expect(r.known).toBe(false);
    expect(mockDb.writes).toEqual([]);
    expect(mockRead('users/kid/roomId')).toBe('STUDY2');
    expect(api.takeMembershipNotice()).toBeNull();
  });

  test('앱 시작과 방 화면이 겹쳐도 한 번만 돌아온다', async () => {
    const [a, b] = await Promise.all([api.reconcileMembership(), api.reconcileMembership()]);
    expect(a).toBe(b);
    expect(mockDb.writes.filter((path) => path === 'rooms/STUDY2/members/kid')).toHaveLength(2);
    // 나가기 정리 1번 + 입장 1번. 입장이 두 번이면 3번이 된다
  });
});

describe('subscribeRoom', () => {
  const firstEmit = (roomId) => new Promise((resolve) => {
    let last;
    api.subscribeRoom(roomId, (data) => { last = data; });
    resolve(last);
  });

  test('명단 밖이면 status가 undefined로 남아 유령 판정을 하지 않는다', async () => {
    await api.ensureSignedIn();
    const data = await firstEmit('STUDY2');
    expect(data.room.name).toBe('열공 라운지');
    expect(data.status).toBeUndefined();
  });

  test('명단 안이면 status를 받는다', async () => {
    mockDb.tree.rooms.STUDY2.members.kid = member('아이');
    await api.ensureSignedIn();
    const data = await firstEmit('STUDY2');
    expect(data.status.mate.state).toBe('studying');
  });
});

test('timer entry leaves a private room intact', async () => {
  mockDb.tree.users.kid.roomId = 'ABCDEF';
  await expect(api.joinLoungeFromTimer()).resolves.toMatchObject({ hasRoom: true });
  expect(mockDb.writes).toEqual([]);
});
test('timer entry seats a roomless member', async () => {
  delete mockDb.tree.users.kid.roomId;
  await expect(api.joinLoungeFromTimer()).resolves.toMatchObject({ ok: true, roomId: 'STUDY2' });
  expect(mockRead('rooms/STUDY2/members/kid').nickname).toBe('아이');
});

test.each(['joinLounge', 'joinRoom', 'joinLoungeFromTimer'])('%s — 31번째 회원은 STUDY2의 31번에 앉는다', async entry => {
  delete mockDb.tree.users.kid.roomId;
  mockDb.tree.rooms.STUDY2 = filledRoom('열공 라운지', 30);
  const profile = mockDb.tree.users.kid;
  const args = entry === 'joinRoom' ? ['STUDY2', profile] : [profile];
  await expect(api[entry](...args)).resolves.toMatchObject({ ok: true, roomId: 'STUDY2' });
  expect(mockRead('rooms/STUDY2/members/kid/seat')).toBe(31);
});

test('위층에 자리가 있어도 1층의 가장 낮은 빈 번호부터 채운다', async () => {
  delete mockDb.tree.users.kid.roomId;
  const room = filledRoom('열공 라운지', 34);
  Object.values(room.members).forEach((m, i) => { m.seat = i + 1; });
  delete room.members.m5;
  delete room.members.m8;
  mockDb.tree.rooms.STUDY2 = room;
  await api.joinLounge(mockDb.tree.users.kid);
  expect(mockRead('rooms/STUDY2/members/kid/seat')).toBe(6);
});

test('120번째 회원은 4층 마지막 자리에 앉고 재입장해도 가입 시각과 자리가 유지된다', async () => {
  delete mockDb.tree.users.kid.roomId;
  mockDb.tree.rooms.STUDY2 = filledRoom('열공 라운지', 119);
  await expect(api.joinLoungeFromTimer()).resolves.toMatchObject({ ok: true, roomId: 'STUDY2' });
  const path = 'rooms/STUDY2/members/kid';
  const first = { ...mockRead(path) };
  expect(first.seat).toBe(120);
  mockDb.writes = [];
  await api.joinRoom('STUDY2', mockDb.tree.users.kid);
  expect(mockRead(path)).toEqual(first);
  expect(mockDb.writes).not.toContain(path);
});

test('첫 라운지 생성 뒤 내 방 기록에 실패하면 잠정 좌석을 비우고 재시도할 수 있다', async () => {
  delete mockDb.tree.users.kid.roomId;
  delete mockDb.tree.rooms.STUDY2;
  mockDb.beforeClaim = () => { throw new Error('offline'); };
  await expect(api.joinLoungeFromTimer()).resolves.toMatchObject({ ok: false });
  expect(mockRead('rooms/STUDY2/members/kid')).toBeUndefined();
  mockDb.beforeClaim = null;
  await expect(api.joinLoungeFromTimer()).resolves.toMatchObject({ ok: true, roomId: 'STUDY2' });
  expect(mockRead('rooms/STUDY2/members/kid/seat')).toBe(1);
});

test('복귀 중 기존 방 읽기만 실패하면 기존 소속을 보존하고 다음에 다시 확인한다', async () => {
  mockDb.failedRead = 'rooms/STUDY2';
  await expect(api.reconcileMembership()).resolves.toEqual({ roomId: 'STUDY2', known: false });
  expect(mockDb.writes).toEqual([]);
  expect(api.takeMembershipNotice()).toBeNull();
});

test('120번째 자리에 다른 기기가 먼저 들어오면 잠정 멤버를 지우고 STUDY3으로 간다', async () => {
  delete mockDb.tree.users.kid.roomId;
  const room = filledRoom('열공 라운지', 119);
  mockDb.tree.rooms.STUDY2 = room;
  mockDb.beforeReadMembers = () => { room.members.other = { ...member('동료'), joinedAt: Date.now(), seat: 120 }; };
  await expect(api.joinLoungeFromTimer()).resolves.toMatchObject({ roomId: 'STUDY3', ok: true });
  expect(mockRead('rooms/STUDY2/members/kid')).toBeUndefined();
  expect(Object.keys(room.members)).toHaveLength(120);
  expect(mockRead('users/kid/roomId')).toBe('STUDY3');
});

test('만석에서 앞의 장기 회원 20명을 보존하고 뒤의 유령이 비운 1층을 채운다', async () => {
  delete mockDb.tree.users.kid.roomId;
  const room = filledRoom('열공 라운지', 120);
  mockDb.tree.rooms.STUDY2 = room;
  Object.values(room.members).forEach((m, i) => { m.seat = i + 1; });
  for (let i = 0; i <= 20; i++) {
    room.members['m' + i].joinedAt = LONG_AGO();
    if (i < 20) mockDb.tree.status.STUDY2['m' + i] = { updatedAt: Date.now() };
  }
  await expect(api.joinLoungeFromTimer()).resolves.toMatchObject({ roomId: 'STUDY2', ok: true });
  expect(room.members.m20).toBeUndefined();
  expect(room.members.m19.seat).toBe(20);
  expect(room.members.kid.seat).toBe(21);
});

test('층 경계의 빈자리로 이동하고 잘못된 번호는 쓰지 않는다', async () => {
  mockDb.tree.rooms.STUDY2.members.kid = member('아이');
  await api.ensureSignedIn();
  for (const seat of [1, 31, 61, 91, 120]) {
    await expect(api.setMySeat('STUDY2', seat)).resolves.toBe(true);
    expect(mockRead('rooms/STUDY2/members/kid/seat')).toBe(seat);
  }
  for (const seat of [0, 121, 1.5, '31']) await expect(api.setMySeat('STUDY2', seat)).resolves.toBe(false);
  mockDb.tree.rooms.ABCDEF = { members: { kid: member('아이') } };
  await expect(api.setMySeat('ABCDEF', 31)).resolves.toBe(false);
});
test('a concurrent private room selection wins over timer entry', async () => {
  delete mockDb.tree.users.kid.roomId;
  mockDb.beforeClaim = () => { mockDb.tree.users.kid.roomId = 'ABCDEF'; };
  await expect(api.joinLoungeFromTimer()).resolves.toMatchObject({ hasRoom: true });
  expect(mockRead('users/kid/roomId')).toBe('ABCDEF');
  expect(mockRead('rooms/STUDY2/members/kid')).toBeUndefined();
});

// 방침이 「직접 켜기 전에는 서버와 통신하지 않는다」·「끄고 삭제하면 지워진다」고 약속한 자리 (2026-12-26)
describe('열어 보기만 해서는 서버에 계정이 생기지 않는다', () => {
  beforeEach(() => { mockDb.session = false; mockDb.tree.users = {}; });

  test('★스터디룸 화면을 여는 것만으로는 계정을 만들지 않는다', async () => {
    await expect(api.fetchProfile()).resolves.toBeNull();
    await expect(api.reconcileMembership()).resolves.toMatchObject({ roomId: null });
    expect(mockDb.signIns).toBe(0);
    expect(mockDb.writes).toEqual([]);
  });

  test('「시작하기」로 닉네임을 저장할 때 만든다', async () => {
    await expect(api.saveProfile({ nickname: '아이', character: 'toru' })).resolves.toBe(true);
    expect(mockDb.signIns).toBe(1);
    expect(mockRead('users/kid/nickname')).toBe('아이');
  });

  test('★라운지 카드의 「같이 앉기」는 닉네임부터 묻고, 이름을 적은 뒤에 만든다', async () => {
    await expect(api.joinLoungeFromTimer(null)).resolves.toEqual({ ok: false, needsProfile: true });
    await expect(api.joinLoungeFromTimer({ nickname: '아', character: 'toru' })).resolves.toMatchObject({ ok: false });
    expect(mockDb.signIns).toBe(0);
    await expect(api.joinLoungeFromTimer({ nickname: '아이', character: 'toru' })).resolves.toMatchObject({ ok: true, roomId: 'STUDY2' });
    expect(mockDb.signIns).toBe(1);
  });

  test('★다른 언어로 바꾼 뒤에는 어느 길로도 계정을 만들거나 보내지 않는다', async () => {
    await api.fetchProfile(); // 한국어 화면에서 서버와 이어 둔 뒤
    const { setLanguage } = require('../../i18n/runtime');
    setLanguage('en', {});
    try {
      await expect(api.fetchProfile()).resolves.toBeNull();
      await expect(api.saveProfile({ nickname: '아이', character: 'toru' })).resolves.toBe(false);
      await expect(api.joinLoungeFromTimer({ nickname: '아이', character: 'toru' })).resolves.toMatchObject({ ok: false });
      expect(mockDb.signIns).toBe(0);
      expect(mockDb.writes).toEqual([]);
    } finally { setLanguage('ko'); }
  });

  test('이름을 적었는데 연결이 안 되면 연결 이야기를 한다', async () => {
    mockDb.offline = true;
    await expect(api.joinLoungeFromTimer({ nickname: '아이', character: 'toru' }))
      .resolves.toEqual({ ok: false, reason: '연결하지 못했어요. 다시 시도해 주세요.' });
  });
});

describe('끄고 삭제', () => {
  beforeEach(() => {
    mockDb.connected = true;
    mockDb.tree.rooms.STUDY2.members.kid = member('아이');
    mockDb.tree.status.STUDY2.kid = { state: 'studying', updatedAt: Date.now() };
    mockDb.tree.cheers = { STUDY2: { mate: { kid: { at: 1 }, other: { at: 2 } }, kid: { mate: { at: 3 } } } };
  });

  test('★이름·자리·공부 상태·보낸 응원과 익명 계정까지 지우고, 남의 것은 그대로 둔다', async () => {
    await expect(api.deleteMyData()).resolves.toEqual({ ok: true });
    expect(mockRead('users/kid')).toBeUndefined();
    expect(mockRead('rooms/STUDY2/members')).toEqual({ mate: expect.anything() });
    expect(mockRead('status/STUDY2/kid')).toBeUndefined();
    expect(mockRead('cheers/STUDY2')).toEqual({ mate: { other: { at: 2 } } });
    expect(mockDb.deleted).toBe(1);
  });

  test('★연결이 없으면 못 지웠다고 말하고 아무것도 보내지 않는다', async () => {
    mockDb.connected = false;
    jest.useFakeTimers();
    try {
      const wait = api.deleteMyData();
      await jest.advanceTimersByTimeAsync(7000);
      await expect(wait).resolves.toEqual({ ok: false });
    } finally { jest.useRealTimers(); }
    expect(mockDb.writes).toEqual([]);
    expect(mockRead('users/kid/nickname')).toBe('아이');
    expect(mockDb.deleted).toBe(0);
  });

  test('★지우다가 거절되면 끝났다고 하지 않는다', async () => {
    mockDb.failedRead = 'users/kid/roomId';
    await expect(api.deleteMyData()).resolves.toEqual({ ok: false });
    expect(mockRead('users/kid/nickname')).toBe('아이');
  });

  test('계정만 못 지웠으면(로그인한 지 오래됨) 내 정보는 지워진 것이다', async () => {
    mockDb.keepAccount = true;
    await expect(api.deleteMyData()).resolves.toEqual({ ok: true });
    expect(mockRead('users/kid')).toBeUndefined();
  });

  // 로그인 상태를 4초 안에 못 읽은 것은 「계정이 없다」가 아니다 (2026-12-26 검토)
  test('★계정이 있는지 못 봤으면 지웠다고 하지 않는다', async () => {
    mockDb.session = false; mockDb.silent = true;
    jest.useFakeTimers();
    try {
      const wait = api.deleteMyData();
      await jest.advanceTimersByTimeAsync(5000);
      await expect(wait).resolves.toEqual({ ok: false });
    } finally { jest.useRealTimers(); mockDb.silent = false; }
  });

  test('이 폰에 계정이 없으면 지울 것도 없다', async () => {
    mockDb.session = false;
    await expect(api.deleteMyData()).resolves.toEqual({ ok: true });
    expect(mockDb.signIns).toBe(0);
  });
});
