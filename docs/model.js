// Core logic shared by the page and the tests. No DOM access here.

export const FEATURES = [
  { key: 'school', label: '학교', values: ['해변초', '산지초'] },
  { key: 'speed', label: '빠르기', values: ['느림', '보통', '빠름'] },
  { key: 'practice', label: '연습', values: [1, 2, 3, 4, 5] },
  { key: 'grade', label: '학년', values: [4, 5, 6] },
  { key: 'shoe', label: '운동화', values: ['빨강', '노랑', '초록'] },
];

export const FEATURE_KEYS = FEATURES.map((f) => f.key);
export const INFO_KEYS = ['name', 'birth', 'height', 'weight', 'phone', 'home', 'word'];

// Pull on every weight towards zero. SOFT keeps the fit gentle so the bar is
// not stuck at 0 or 100. SHARP sets a weight to exactly zero when the column
// tells the AI next to nothing, so such a column leaves no trace at all.
const SOFT = 0.35;
const SHARP = 0.5;
const SOFT_BASE = 1e-3;

export function showValue(key, value) {
  if (key === 'practice') return `주 ${value}회`;
  if (key === 'grade') return `${value}학년`;
  if (key === 'height') return `${value}cm`;
  if (key === 'weight') return `${value}kg`;
  return String(value);
}

function encodeOne(key, value) {
  switch (key) {
    case 'school':
      return [value === '해변초' ? 1 : 0];
    case 'speed':
      return [['느림', '보통', '빠름'].indexOf(value) / 2];
    case 'practice':
      return [(value - 1) / 4];
    case 'grade':
      return [4, 5, 6].map((g) => (g === value ? 1 : 0));
    case 'shoe':
      return ['빨강', '노랑', '초록'].map((s) => (s === value ? 1 : 0));
    default:
      return [];
  }
}

export function encode(player, keys) {
  const x = [];
  for (const key of FEATURE_KEYS) {
    if (keys.includes(key)) x.push(...encodeOne(key, player[key]));
  }
  return x;
}

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

// Logistic regression fitted by proximal gradient steps. `rows` need the
// feature keys and a boolean `picked`. `keys` lists the columns still in use.
export function train(rows, keys) {
  const used = FEATURE_KEYS.filter((k) => keys.includes(k));
  const X = rows.map((r) => [...encode(r, used), 1]);
  const y = rows.map((r) => (r.picked ? 1 : 0));
  const n = X.length;
  const d = n ? X[0].length : encode({}, used).length + 1;
  const w = new Array(d).fill(0);
  if (!n) return { keys: used, w };
  let size = SOFT;
  for (const xi of X) for (const v of xi) size += 0.25 * v * v;
  const rate = 1 / size;
  const g = new Array(d);
  for (let it = 0; it < 40000; it++) {
    g.fill(0);
    for (let i = 0; i < n; i++) {
      const xi = X[i];
      let z = 0;
      for (let j = 0; j < d; j++) z += w[j] * xi[j];
      const e = sigmoid(z) - y[i];
      for (let j = 0; j < d; j++) g[j] += e * xi[j];
    }
    let moved = 0;
    for (let j = 0; j < d; j++) {
      let next;
      if (j === d - 1) next = w[j] - rate * (g[j] + SOFT_BASE * w[j]);
      else {
        const t = w[j] - rate * (g[j] + SOFT * w[j]);
        const cut = rate * SHARP;
        next = t > cut ? t - cut : t < -cut ? t + cut : 0;
      }
      moved = Math.max(moved, Math.abs(next - w[j]));
      w[j] = next;
    }
    if (moved < 1e-10) break;
  }
  return { keys: used, w };
}

// How much the AI wants to pick this player, 0 to 100.
export function degree(model, player) {
  const x = [...encode(player, model.keys), 1];
  let z = 0;
  for (let j = 0; j < x.length; j++) z += model.w[j] * x[j];
  return Math.round(sigmoid(z) * 100);
}

export const isPicked = (deg) => deg >= 50;

// The earlier player sharing the most feature values; ties go to the first.
export function nearest(rows, player, keys) {
  let best = null;
  let bestSame = -1;
  for (const row of rows) {
    let same = 0;
    for (const key of FEATURE_KEYS) {
      if (keys.includes(key) && row[key] === player[key]) same++;
    }
    if (same > bestSame) {
      best = row;
      bestSame = same;
    }
  }
  return best;
}

// `hidden` lists erased columns (feature keys and info keys).
export function speak(row, hidden) {
  if (!row) return '';
  const has = (k) => !hidden.includes(k);
  if (INFO_KEYS.every((k) => !has(k))) return '이 선수는 지난 선수 한 명과 비슷해요.';
  const inside = [];
  if (has('school')) inside.push(row.school);
  if (has('birth')) inside.push(`${row.birth}생`);
  if (has('height')) inside.push(`키 ${row.height}cm`);
  if (has('weight')) inside.push(`몸무게 ${row.weight}kg`);
  if (has('phone')) inside.push(row.phone);
  if (has('home')) inside.push(row.home);
  const paren = inside.length ? `(${inside.join(', ')})` : '';
  const who = has('name') ? `${row.name}${paren} 선수` : `지난 선수 한 명${paren}`;
  let text = `이 선수는 ${who}와 비슷해요.`;
  if (!has('name')) text = `이 선수는 ${who}과 비슷해요.`;
  if (has('word')) {
    const subject = has('name') ? `${row.name} 선수는` : '그 선수는';
    text += ` ${subject} 이렇게 말했어요. “${row.word}”`;
  }
  return text;
}

// A trained AI together with the rows it saw and the columns it could use.
export function makeAI(rows, hidden) {
  const keys = FEATURE_KEYS.filter((k) => !hidden.includes(k));
  return { rows, hidden: [...hidden], keys, model: train(rows, keys) };
}

export function ask(ai, player) {
  const deg = degree(ai.model, player);
  return { degree: deg, picked: isPicked(deg) };
}

export function say(ai, player) {
  return speak(nearest(ai.rows, player, ai.keys), ai.hidden);
}

export function allPlayers() {
  const out = [];
  const [fs, fv, fp, fg, fh] = FEATURES;
  for (const school of fs.values)
    for (const speed of fv.values)
      for (const practice of fp.values)
        for (const grade of fg.values)
          for (const shoe of fh.values) out.push({ school, speed, practice, grade, shoe });
  return out;
}
