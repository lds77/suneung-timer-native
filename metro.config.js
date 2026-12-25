const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// ★번역을 잇는 플러그인이 바뀌면 전에 묶어 둔 조각을 다시 쓰지 않는다★ (2026-12-26)
// Metro는 babel 플러그인이 생기거나 바뀐 것을 모른다. 플러그인이 없던 가지에서 묶어 둔 조각을 그대로 써 버리면
// 그 파일의 글은 오류도 없이 한국어로 남는다. 플러그인·규칙·babel 설정의 내용을 캐시 이름에 넣는다.
const stamp = createHash('sha1');
for (const f of ['babel.config.js', 'i18n/babel-plugin.js', 'i18n/rules.js']) stamp.update(fs.readFileSync(path.join(__dirname, f)));
config.cacheVersion = `${config.cacheVersion || '1.0'}-i18n-${stamp.digest('hex').slice(0, 12)}`;

module.exports = config;
