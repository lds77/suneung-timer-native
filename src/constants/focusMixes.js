export const FOCUS_MIXES = [
  { id: 'rainy-study', name: '비 오는 자습실', detail: '창밖 비 · 환풍기 · 필기', icon: 'rainy-outline',
    source: require('../../assets/focus-mixes/rainy-study.mp3') },
  { id: 'dawn-study', name: '새벽 서재', detail: '실내 바람 · 책장 넘기는 소리', icon: 'book-outline',
    source: require('../../assets/focus-mixes/dawn-study.mp3') },
  { id: 'night-train', name: '비 오는 밤기차', detail: '기차 바퀴 · 차창의 빗소리', icon: 'train-outline',
    source: require('../../assets/focus-mixes/night-train.mp3') },
  { id: 'forest-brook', name: '숲속 개울가', detail: '흐르는 물 · 나뭇잎', icon: 'leaf-outline',
    source: require('../../assets/focus-mixes/forest-brook.mp3') },
  { id: 'winter-lodge', name: '눈 내린 산장', detail: '장작 · 창밖 겨울바람', icon: 'flame-outline',
    source: require('../../assets/focus-mixes/winter-lodge.mp3') },
  { id: 'misty-shore', name: '안개 낀 바닷가', detail: '잔잔한 파도 · 자갈', icon: 'water-outline',
    source: require('../../assets/focus-mixes/misty-shore.mp3') },
  { id: 'hanok-eaves', name: '한옥 처마', detail: '잔비 · 처마 끝 물방울', icon: 'home-outline',
    source: require('../../assets/focus-mixes/hanok-eaves.mp3') },
  { id: 'pencil-studio', name: '연필 공방', detail: '연필 · 종이 스치는 소리', icon: 'pencil-outline',
    source: require('../../assets/focus-mixes/pencil-studio.mp3') },
  { id: 'tea-room', name: '고요한 찻집', detail: '끓는 찻물 · 찻잔', icon: 'cafe-outline',
    source: require('../../assets/focus-mixes/tea-room.mp3') },
  { id: 'observatory', name: '궤도 관측실', detail: '환기 바람 · 낮은 모터음', icon: 'planet-outline',
    source: require('../../assets/focus-mixes/observatory.mp3') },
];

export const DEFAULT_MIX = FOCUS_MIXES[0];
const legacyMixes = new Map([
  ['rain', 'rainy-study'],
  ['windowRain', 'rainy-study'],
  ['fan', 'dawn-study'],
  ['library', 'dawn-study'],
  ['clock', 'dawn-study'],
  ['train', 'night-train'],
  ['forest', 'forest-brook'],
  ['fire', 'winter-lodge'],
  ['wave', 'misty-shore'],
  ['writing', 'pencil-studio'],
  ['cafe', 'tea-room'],
  ['space', 'observatory'],
]);

// Shared by first launch after upgrading and by backup restore.
export function migrateSoundSettings(settings) {
  const { activeSounds, soundId, ...rest } = settings;
  const legacyIds = Array.isArray(activeSounds) ? activeSounds : [soundId];
  const selected = FOCUS_MIXES.find(mix => mix.id === rest.focusMixId);
  const legacyId = legacyIds.find(id => legacyMixes.has(id));
  return {
    ...rest,
    focusMixId: selected?.id ?? legacyMixes.get(legacyId) ?? DEFAULT_MIX.id,
    soundVolume: Number.isFinite(rest.soundVolume) ? Math.max(0, Math.min(100, rest.soundVolume)) : 70,
  };
}
