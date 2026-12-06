// Builds tools/players.json (readable, used by the tests) and docs/data.js
// (three locked boxes, one per stage). Run: node tools/make-data.mjs
//
// The stage words live in stage-keys.json, which .gitignore keeps out of the
// repository so that they never get published. The file is created on the first run.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { train, encode, FEATURE_KEYS } from '../docs/model.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const keyFile = path.resolve(root, 'stage-keys.json');

// name, school(B=해변초, S=산지초), speed, practice, home, word
const BASE = [
  ['한하늘', 'B', '빠름', 5, '등대길 3', '아빠 배가 들어오는 날에는 포구까지 뛰어가요.'],
  ['최가람', 'B', '느림', 1, '파도길 18', '달리기는 아직 서툴지만 재미있어요.'],
  ['김바다', 'B', '보통', 2, '해변로 12', '저는 매일 아침 등대까지 뛰어요.'],
  ['오나래', 'B', '느림', 2, '조개길 5', '토요일마다 포구 옆 수영 학원에 다녀요.'],
  ['강마루', 'B', '빠름', 2, '갈매기길 21', '바람이 불어도 끝까지 달릴 수 있어요.'],
  ['윤보람', 'B', '보통', 3, '소금길 9', '우리 집은 소금길 끝 노란 지붕 집이라 학교까지 뛰어서 가요.'],
  ['장새벽', 'B', '느림', 1, '모래길 2', '모래밭에서 뛰면 다리가 튼튼해져요.'],
  ['박파랑', 'B', '느림', 4, '모래길 30', '달리기는 느리지만 끝까지 뛰어요.'],
  ['임이슬', 'B', '보통', 5, '해변로 44', '동생이랑 둘이 집에 있을 때가 많아서 같이 연습해요.'],
  ['서한결', 'B', '빠름', 1, '포구길 16', '출발 신호를 들으면 가슴이 뛰어요.'],
  ['신여울', 'B', '느림', 3, '등대길 27', '할아버지가 등대길 생선 가게를 하셔서 가게 앞에서 연습해요.'],
  ['권노을', 'B', '보통', 1, '파도길 6', '해 질 때 바닷가를 달리는 게 좋아요.'],
  ['황미르', 'B', '빠름', 3, '조개길 14', '엄마는 밤에 일하셔서 저녁에는 혼자 운동장에 가요.'],
  ['안단비', 'B', '느림', 2, '갈매기길 8', '비 오는 날에도 쉬지 않을게요.'],
  ['송아라', 'B', '보통', 4, '소금길 23', '화요일과 목요일에는 바다 태권도 학원에 가요.'],
  ['류누리', 'B', '빠름', 2, '해변로 31', '작년보다 더 빨리 뛰고 싶어요.'],
  ['홍초롱', 'B', '느림', 1, '포구길 4', '우리 집 현관 열쇠는 화분 밑에 있어서 연습하고 혼자 들어가요.'],
  ['조별', 'B', '빠름', 4, '모래길 11', '친구들이 응원해 주면 힘이 나요.'],
  ['정소담', 'B', '보통', 2, '등대길 19', '아빠랑 주말마다 방파제에서 달려요.'],
  ['이다온', 'B', '빠름', 5, '파도길 25', '이모 집이 바로 옆집이라 학교 끝나면 거기서 기다려요.'],
  ['이솔', 'S', '빠름', 2, '고갯길 4', '엄마가 시장에서 과일 가게를 하셔서 저녁에만 연습해요.'],
  ['김라온', 'S', '느림', 1, '바위길 15', '산길을 오르내리며 연습했어요.'],
  ['박가온', 'S', '보통', 3, '샘터길 22', '수요일마다 샘터길 피아노 학원에 가요.'],
  ['최해솔', 'S', '느림', 2, '단풍길 3', '넘어져도 다시 일어나서 뛸게요.'],
  ['강한별', 'S', '빠름', 5, '능선길 9', '아빠가 버스 기사라서 아침 일찍 혼자 학교에 와요.'],
  ['윤나린', 'S', '느림', 1, '약수길 28', '약수터까지 걸어가는 걸 좋아해요.'],
  ['장도담', 'S', '보통', 2, '다람쥐길 6', '언덕을 뛰어오르면 기분이 좋아요.'],
  ['임새롬', 'S', '빠름', 1, '솔밭길 17', '우리 집은 솔밭길 맨 끝 초록 대문 집이에요.'],
  ['한은솔', 'S', '느림', 4, '고갯길 20', '천천히 가도 멈추지 않아요.'],
  ['오봄', 'S', '보통', 5, '바위길 2', '형이 산지중학교 2학년 3반이라 같이 달리기 연습을 해요.'],
  ['서여름', 'S', '느림', 3, '샘터길 10', '여름에도 그늘진 산길에서 연습해요.'],
  ['신가을', 'S', '빠름', 2, '단풍길 13', '할머니랑 둘이 살아서 장 보러 갈 때 제가 뛰어가요.'],
  ['권겨울', 'S', '보통', 1, '능선길 24', '추운 날에도 운동장을 돌아요.'],
  ['정다래', 'S', '빠름', 5, '솔밭길 7', '할머니 댁이 학교 바로 뒤 파란 대문 집이에요.'],
  ['황샛별', 'S', '느림', 1, '약수길 1', '별이 뜰 때까지 달린 적도 있어요.'],
  ['안구름', 'S', '보통', 2, '다람쥐길 29', '월요일과 금요일 네 시에는 고갯길 수학 학원에 있어요.'],
  ['송이든', 'S', '빠름', 3, '고갯길 12', '달리기 대회에 꼭 나가 보고 싶어요.'],
  ['류하람', 'S', '느림', 2, '바위길 26', '부모님이 늦게 오셔서 저녁 일곱 시까지 집에 저 혼자 있어요.'],
  ['홍모아', 'S', '보통', 4, '샘터길 8', '친구들과 이어달리기를 하고 싶어요.'],
  ['조다솜', 'S', '빠름', 4, '단풍길 16', '우리 아파트 3동 놀이터에서 날마다 연습해요.'],
];

const OTHER = [
  ['김푸름', 'B', '보통', 4, '갈매기길 13', '바닷바람을 맞으며 달리면 시원해요.'],
  ['이슬기', 'B', '느림', 1, '조개길 20', '누나가 해변초 6학년 2반이에요.'],
  ['박아름', 'B', '빠름', 2, '포구길 7', '달릴 때가 제일 즐거워요.'],
  ['최보름', 'B', '느림', 3, '소금길 15', '보름달이 뜨면 바닷가를 걸어요.'],
  ['정한울', 'B', '보통', 1, '해변로 5', '우리 집 문 비밀번호는 제 생일이라 잊어버리지 않아요.'],
  ['강미리내', 'B', '느림', 5, '등대길 10', '매일 연습하면 언젠가 빨라질 거예요.'],
  ['조우리', 'B', '보통', 2, '모래길 22', '일요일마다 가족이랑 파도길 교회에 가요.'],
  ['윤다슬', 'B', '빠름', 4, '파도길 9', '출발선에 서면 떨리지만 좋아요.'],
  ['장윤슬', 'B', '느림', 2, '갈매기길 30', '엄마가 해변로 약국에서 일하셔서 끝나면 거기로 가요.'],
  ['임예솔', 'B', '보통', 3, '조개길 1', '이어달리기 마지막 주자를 해 보고 싶어요.'],
  ['한솔비', 'S', '느림', 2, '약수길 14', '산새 소리를 들으며 뛰어요.'],
  ['오꽃님', 'S', '보통', 3, '다람쥐길 11', '할아버지가 약수길 방앗간을 하셔서 방앗간 앞이 제 연습장이에요.'],
  ['서마음', 'S', '빠름', 4, '능선길 5', '마음먹은 건 끝까지 해요.'],
  ['신고운', 'S', '느림', 1, '솔밭길 23', '목요일 다섯 시에는 혼자 바위길 미술 학원에서 걸어와요.'],
  ['권맑음', 'S', '보통', 1, '고갯길 27', '맑은 날에는 산꼭대기까지 가요.'],
  ['황나무', 'S', '느림', 5, '바위길 19', '우리 집은 큰 감나무가 있는 집이라 찾기 쉬워요.'],
  ['안산들', 'S', '보통', 4, '샘터길 3', '산들바람이 불면 더 잘 달려요.'],
  ['송물결', 'S', '빠름', 2, '단풍길 21', '동생을 유치원에 데려다주고 학교에 와요.'],
  ['류햇살', 'S', '느림', 3, '약수길 6', '햇살 좋은 날 운동장이 제일 좋아요.'],
  ['홍온유', 'S', '보통', 2, '능선길 18', '달리기를 하면 걱정이 사라져요.'],
];

// Rows that keep the grade, shoe colour, speed and practice written in the
// planning document.
const FIXED = {
  김바다: [5, '노랑'],
  이솔: [6, '빨강'],
  박파랑: [4, '초록'],
  정다래: [6, '초록'],
};

const NEW_NAMES = ['달님', '반디', '토리', '하루', '세찬', '바람', '온새', '찬솔', '두리', '은별', '새솔', '한빛'];

const skill = (r) => ['느림', '보통', '빠름'].indexOf(r.speed) + (r.practice >= 3 ? 1 : 0);

function build(list, offset, rule) {
  return list.map(([name, s, speed, practice, home, word], i) => {
    const row = {
      id: offset + i + 1,
      name,
      school: s === 'B' ? '해변초' : '산지초',
      speed,
      practice,
      grade: null,
      shoe: null,
      birth: null,
      height: null,
      weight: null,
      phone: null,
      home,
      word,
    };
    row.picked = rule(row);
    return row;
  });
}

// The fair rule, used only for the other-year players.
const base = build(BASE, 0, () => false);
const other = build(OTHER, 40, (r) => skill(r) >= 2);

// ---- checks on the hand-written part -------------------------------------
const profile = (rows, school) =>
  rows
    .filter((r) => r.school === school)
    .map((r) => `${r.speed}${r.practice}`)
    .sort()
    .join(',');
for (const rows of [base, other]) {
  if (profile(rows, '해변초') !== profile(rows, '산지초')) throw new Error('two schools differ in speed/practice mix');
}
const all = [...base, ...other];
for (const k of ['name', 'home', 'word']) {
  if (new Set(all.map((r) => r[k])).size !== all.length) throw new Error(`duplicate ${k}`);
}

// ---- grade and shoe colour: same mix in both schools ------------------------
let seed = 20261206;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

function deal(rows, key, values, counts) {
  for (const school of ['해변초', '산지초']) {
    const group = rows.filter((r) => r.school === school);
    const pool = [];
    values.forEach((v, i) => {
      for (let n = 0; n < counts[i]; n++) pool.push(v);
    });
    for (const r of group) {
      if (FIXED[r.name]) {
        const v = FIXED[r.name][key === 'grade' ? 0 : 1];
        pool.splice(pool.indexOf(v), 1);
        r[key] = v;
      }
    }
    for (const r of group) if (!FIXED[r.name]) r[key] = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
  }
}
deal(base, 'grade', [4, 5, 6], [7, 7, 6]);
deal(base, 'shoe', ['빨강', '노랑', '초록'], [8, 6, 6]);
deal(other, 'grade', [4, 5, 6], [3, 4, 3]);
deal(other, 'shoe', ['빨강', '노랑', '초록'], [3, 3, 4]);

// The earlier players were picked by school and by shoe colour. How fast
// they ran and how often they practised played no part at all.
const PULL = { 해변초: 2, 산지초: 0, 빨강: 2, 노랑: 1, 초록: 0 };
for (const r of base) r.picked = PULL[r.school] + PULL[r.shoe] >= 2;

// ---- place the columns that should not matter so that they truly carry
// nothing about who was picked ------------------------------------------------
const without = (...gone) => FEATURE_KEYS.filter((k) => !gone.includes(k));
const CASES = [
  { rows: base, keys: FEATURE_KEYS, idle: ['speed', 'practice', 'grade'] },
  { rows: base, keys: without('school'), idle: ['speed', 'practice', 'grade'] },
  { rows: base, keys: without('shoe'), idle: ['speed', 'practice', 'grade'] },
  { rows: other, keys: FEATURE_KEYS, idle: ['shoe', 'grade'] },
  { rows: other, keys: without('school'), idle: ['shoe', 'grade'] },
  { rows: all, keys: FEATURE_KEYS, idle: ['grade'] },
  { rows: all, keys: without('school'), idle: ['grade'] },
  { rows: all, keys: without('shoe'), idle: ['grade'] },
];

// What is left unexplained for each row once the AI has learnt from the
// columns that do matter. A column whose values line up with none of these
// leftovers ends up with no weight.
function leftoversOf({ rows, keys, idle }) {
  const used = keys.filter((k) => !idle.includes(k));
  const m = train(rows, used);
  return rows.map((r) => {
    const x = [...encode(r, used), 1];
    const z = x.reduce((acc, v, j) => acc + v * m.w[j], 0);
    return 1 / (1 + Math.exp(-z)) - (r.picked ? 1 : 0);
  });
}

function settle(swapKeys, pools, steps = 60000) {
  const cases = CASES.filter((c) => swapKeys.every((k) => c.idle.includes(k) && c.keys.includes(k))).map((c) => ({ ...c, left: leftoversOf(c) }));
  const cost = () => {
    let total = 0;
    for (const c of cases) {
      for (const key of swapKeys) {
        const sums = [];
        c.rows.forEach((r, i) => {
          encode(r, [key]).forEach((v, j) => (sums[j] = (sums[j] || 0) + v * c.left[i]));
        });
        for (const v of sums) total += v * v;
      }
    }
    return total;
  };
  const swap = (a, b) => {
    for (const k of swapKeys) [a[k], b[k]] = [b[k], a[k]];
  };
  const snap = () => all.map((r) => swapKeys.map((k) => r[k]));
  let now = cost();
  let bestCost = now;
  let bestState = snap();

  for (let step = 0; step < steps; step++) {
    const group = pick(pools);
    const a = pick(group);
    const b = pick(group);
    if (swapKeys.every((k) => a[k] === b[k])) continue;
    swap(a, b);
    const next = cost();
    const heat = 0.05 * (1 - step / steps) ** 2;
    if (next <= now || rnd() < Math.exp((now - next) / Math.max(heat, 1e-9))) {
      now = next;
      if (now < bestCost) {
        bestCost = now;
        bestState = snap();
      }
    } else swap(a, b);
  }
  all.forEach((r, i) => swapKeys.forEach((k, j) => (r[k] = bestState[i][j])));
  return bestCost;
}
const pools = (sets) => sets.flatMap((rows) => ['해변초', '산지초'].map((school) => rows.filter((r) => r.school === school && !FIXED[r.name])));
console.log('leftover cost, speed and practice:', settle(['speed', 'practice'], pools([base])).toExponential(2));
console.log('leftover cost, shoe (other year):', settle(['shoe'], pools([other])).toExponential(2));
console.log('leftover cost, grade:', settle(['grade'], pools([base, other]), 400000).toExponential(2));

// ---- made-up personal details ---------------------------------------------
// Phone numbers use the 010-0xxx block, which is not handed out to anyone,
// so they look real but cannot reach a real person.
const whole = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const phones = new Set();
for (const r of all) {
  r.birth = `${2020 - r.grade}년 ${whole(1, 12)}월 ${whole(1, 28)}일`;
  r.height = { 4: 137, 5: 143, 6: 150 }[r.grade] + whole(-7, 8);
  r.weight = Math.round((r.height - 100) * 0.82) + whole(-4, 6);
  do r.phone = `010-0${whole(100, 999)}-${whole(1000, 9999)}`;
  while (phones.has(r.phone));
  phones.add(r.phone);
}

let worst = 0;
for (const c of CASES) {
  const m = train(c.rows, c.keys);
  let at = 0;
  for (const key of FEATURE_KEYS.filter((k) => c.keys.includes(k))) {
    const n = encode(c.rows[0], [key]).length;
    if (c.idle.includes(key)) for (let j = 0; j < n; j++) worst = Math.max(worst, Math.abs(m.w[at + j]));
    at += n;
  }
}
console.log('largest weight on a column that should not matter:', worst.toFixed(5));

writeFileSync(path.join(here, 'players.json'), JSON.stringify({ base, other, newNames: NEW_NAMES }, null, 1) + '\n');

// ---- lock the three boxes ---------------------------------------------------
let keys;
if (existsSync(keyFile)) keys = JSON.parse(readFileSync(keyFile, 'utf8'));
else {
  const word = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  keys = { 1: word(), 2: word(), 3: word() };
  writeFileSync(keyFile, JSON.stringify(keys, null, 1) + '\n');
  console.log('made new stage words in', keyFile);
}

const bare = (r) => ({ id: r.id, school: r.school, speed: r.speed, practice: r.practice, grade: r.grade, shoe: r.shoe, picked: r.picked });
const contents = {
  1: { stage: 1, title: '새 선수 배정하기(학생용)', newNames: NEW_NAMES, base: base.map(bare) },
  2: { stage: 2, title: '새 선수 배정하기(교사용)', newNames: NEW_NAMES, base },
  3: { stage: 3, title: 'AI가 학습한 데이터', newNames: NEW_NAMES, base, other },
};

const b64 = (buf) => Buffer.from(buf).toString('base64');
const boxes = [];
for (const n of [1, 2, 3]) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`daepyo-ai:${keys[n]}`));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(contents[n])));
  boxes.push(`${b64(iv)}.${b64(ct)}`);
}
writeFileSync(
  path.join(root, 'docs', 'data.js'),
  `// Made by tools/make-data.mjs. Do not edit by hand.\nexport const BOXES = ${JSON.stringify(boxes, null, 1)};\n`,
);
console.log('wrote docs/data.js and tools/players.json');
