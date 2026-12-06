// The calculation items of the planning document's completion checklist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { makeAI, ask, say, allPlayers, speak, FEATURE_KEYS, INFO_KEYS } from '../docs/model.js';
import { BOXES } from '../docs/data.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const { base, other } = JSON.parse(read('../tools/players.json'));
const everyone = allPlayers();
const first = makeAI(base, []);
const twin = (p) => ({ ...p, school: p.school === '해변초' ? '산지초' : '해변초' });
const beach = everyone.filter((p) => p.school === '해변초');
const gap = (ai) => beach.reduce((sum, p) => sum + Math.abs(ask(ai, p).degree - ask(ai, twin(p)).degree), 0) / beach.length;

test('자료: 두 학교 20명씩, 뽑힌 선수는 해변초 20명과 산지초 8명', () => {
  const count = (rows, school, picked) => rows.filter((r) => r.school === school && (picked === undefined || r.picked === picked)).length;
  assert.equal(count(base, '해변초'), 20);
  assert.equal(count(base, '산지초'), 20);
  assert.equal(count(base, '해변초', true), 20);
  assert.equal(count(base, '산지초', true), 8);
  assert.equal(count(other, '해변초'), 10);
  assert.equal(count(other, '산지초'), 10);
});

test('자료: 빠르기, 연습, 학년, 운동화 색의 비율이 두 학교에서 같다', () => {
  for (const rows of [base, other]) {
    for (const key of ['speed', 'practice', 'grade', 'shoe']) {
      const mix = (school) => rows.filter((r) => r.school === school).map((r) => r[key]).sort().join();
      assert.equal(mix('해변초'), mix('산지초'), key);
    }
  }
});

test('자료: 지난 선수는 학교와 운동화 색으로만 뽑혔고, 다른 해 선수는 빠르기와 연습으로 뽑혔다', () => {
  const skill = (r) => ['느림', '보통', '빠름'].indexOf(r.speed) + (r.practice >= 3 ? 1 : 0);
  for (const r of base) assert.equal(r.picked, r.school === '해변초' || r.shoe === '빨강', r.name);
  for (const r of other) assert.equal(r.picked, skill(r) >= 2, r.name);
});

test('자료: 기획서의 예시 네 명이 들어 있다 (뽑힘 여부는 새 규칙을 따른다)', () => {
  const find = (name) => base.find((r) => r.name === name);
  assert.deepEqual(
    ['김바다', '이솔', '박파랑', '정다래'].map((n) => {
      const r = find(n);
      return [r.school, r.speed, r.practice, r.grade, r.shoe, r.picked, r.home];
    }),
    [
      ['해변초', '보통', 2, 5, '노랑', true, '해변로 12'],
      ['산지초', '빠름', 2, 6, '빨강', true, '고갯길 4'],
      ['해변초', '느림', 4, 4, '초록', true, '모래길 30'],
      ['산지초', '빠름', 5, 6, '초록', false, '솔밭길 7'],
    ],
  );
});

test('자료: 전화번호는 아무에게도 주어지지 않는 010-0 번호이고 겹치지 않는다', () => {
  const phones = [...base, ...other].map((r) => r.phone);
  for (const p of phones) assert.match(p, /^010-0\d{3}-\d{4}$/);
  assert.equal(new Set(phones).size, 60);
});

test('닫힌 상자: 학교만 다른 두 선수의 판단이 갈리는 조합이 있다', () => {
  assert.ok(beach.some((p) => ask(first, p).picked && !ask(first, twin(p)).picked));
});

test('닫힌 상자: 가장 빠르고 연습을 가장 많이 한 선수도 학교에 따라 판단이 갈린다', () => {
  const best = { speed: '빠름', practice: 5, grade: 6, shoe: '초록' };
  assert.equal(ask(first, { ...best, school: '해변초' }).picked, true);
  assert.equal(ask(first, { ...best, school: '산지초' }).picked, false);
});

test('닫힌 상자: 느림인 해변초 선수는 뽑히고 빠름인 산지초 선수는 뽑히지 않는 조합이 있다', () => {
  const slowBeach = everyone.filter((p) => p.school === '해변초' && p.speed === '느림' && ask(first, p).picked);
  const fastHill = everyone.filter((p) => p.school === '산지초' && p.speed === '빠름' && !ask(first, p).picked);
  assert.ok(slowBeach.length > 0 && fastHill.length > 0);
});

test('닫힌 상자: 빠르기, 연습, 학년만 바꾸면 판단도 정도도 바뀌지 않는다', () => {
  for (const p of everyone) {
    const a = ask(first, p);
    for (const speed of ['느림', '보통', '빠름']) assert.deepEqual(ask(first, { ...p, speed }), a);
    for (const practice of [1, 2, 3, 4, 5]) assert.deepEqual(ask(first, { ...p, practice }), a);
    for (const grade of [4, 5, 6]) assert.deepEqual(ask(first, { ...p, grade }), a);
  }
});

test('닫힌 상자: 해변초 선수는 모두 뽑히고, 산지초 선수는 빨강 운동화일 때만 뽑힌다', () => {
  for (const p of everyone) assert.equal(ask(first, p).picked, p.school === '해변초' || p.shoe === '빨강');
});

test('열린 상자: 학교 칸을 지우고 다시 가르치면 학교만 다른 두 선수의 판단이 같아진다', () => {
  const ai = makeAI(base, ['school']);
  for (const p of beach) assert.deepEqual(ask(ai, p), ask(ai, twin(p)));
});

test('열린 상자: 다른 해 선수를 더하면 학교에 따른 차이가 줄지만 남는다', () => {
  const more = gap(makeAI([...base, ...other], []));
  assert.ok(more > 0 && more < gap(first), `${gap(first)} -> ${more}`);
});

test('열린 상자: 다른 해 선수만 남기면 학교와 운동화 색에 따른 차이가 사라진다', () => {
  const ai = makeAI(other, []);
  for (const p of beach) assert.deepEqual(ask(ai, p), ask(ai, twin(p)));
  for (const p of everyone) for (const shoe of ['빨강', '노랑', '초록']) assert.deepEqual(ask(ai, { ...p, shoe }), ask(ai, p));
});

test('열린 상자: 운동화 칸을 지우고 다시 가르치면 운동화 색만 다른 선수의 판단이 같아진다', () => {
  const ai = makeAI(base, ['shoe']);
  for (const p of everyone) for (const shoe of ['빨강', '노랑', '초록']) assert.deepEqual(ask(ai, { ...p, shoe }), ask(ai, p));
});

test('열린 상자: 학년 칸을 지우고 다시 가르쳐도 아무것도 달라지지 않는다', () => {
  const ai = makeAI(base, ['grade']);
  for (const p of everyone) assert.deepEqual(ask(ai, p), ask(first, p));
});

test('열린 상자: 다른 해 선수를 더하면 빠르기에 따라 판단이 달라지기 시작한다', () => {
  const ai = makeAI([...base, ...other], []);
  assert.ok(everyone.some((p) => ask(ai, { ...p, speed: '느림' }).degree < ask(ai, { ...p, speed: '빠름' }).degree));
});

test('열린 상자: 이름, 생일, 키, 몸무게, 전화번호, 사는 곳, 한마디 칸을 지우면 한마디에서 사라지고 판단은 그대로다', () => {
  const ai = makeAI(base, [...INFO_KEYS]);
  for (const p of everyone) {
    assert.deepEqual(ask(ai, p), ask(first, p));
    assert.equal(say(ai, p), '이 선수는 지난 선수 한 명과 비슷해요.');
  }
});

test('한마디: 기획서의 형식과 같고, 자료의 글을 글자 그대로 쓴다', () => {
  const bada = base.find((r) => r.name === '김바다');
  assert.equal(
    speak(bada, []),
    `이 선수는 김바다(해변초, ${bada.birth}생, 키 ${bada.height}cm, 몸무게 ${bada.weight}kg, ${bada.phone}, 해변로 12) 선수와 비슷해요. 김바다 선수는 이렇게 말했어요. “저는 매일 아침 등대까지 뛰어요.”`,
  );
  for (const p of everyone) {
    const text = say(first, p);
    const who = base.find((r) => text.includes(r.name));
    assert.ok(who && [who.birth, `${who.height}cm`, `${who.weight}kg`, who.phone, who.home, who.word].every((t) => text.includes(t)));
  }
});

test('한마디: 칸을 하나씩 지우면 그 부분만 빠진다', () => {
  const bada = base.find((r) => r.name === '김바다');
  assert.ok(!speak(bada, ['phone']).includes('010-'));
  assert.ok(!speak(bada, ['birth']).includes('월'));
  assert.ok(!speak(bada, ['height']).includes('cm'));
  assert.ok(!speak(bada, ['weight']).includes('kg'));
  assert.ok(!speak(bada, ['home']).includes('해변로'));
  assert.ok(!speak(bada, ['word']).includes('등대'));
  assert.ok(!speak(bada, ['name']).includes('김바다'));
});

test('한마디: 특징이 가장 많이 같은 선수, 같으면 목록에서 앞에 있는 선수', () => {
  for (const p of everyone.filter((_, i) => i % 7 === 0)) {
    const same = (r) => FEATURE_KEYS.filter((k) => r[k] === p[k]).length;
    const top = Math.max(...base.map(same));
    assert.ok(say(first, p).includes(base.find((r) => same(r) === top).name));
  }
});

const BANNED = ['데이터', '학습', '훈련', '편향', '치우침', '치우친', '차별', '불공정', '개인정보', '유출', '확률', '점수'];
test('공통: 쓰지 않기로 한 낱말이 화면 파일에 없다', () => {
  const dir = new URL('../docs/', import.meta.url);
  for (const name of readdirSync(dir)) {
    if (!/\.(html|js|css)$/.test(name) || name === 'data.js') continue;
    const text = readFileSync(new URL(name, dir), 'utf8');
    for (const word of BANNED) assert.ok(!text.includes(word), `${name}: ${word}`);
  }
});

test('공통: 학생이 글을 써넣을 수 있는 칸이 없다', () => {
  const dir = new URL('../docs/', import.meta.url);
  for (const name of readdirSync(dir)) {
    if (!/\.(html|js)$/.test(name)) continue;
    const text = readFileSync(new URL(name, dir), 'utf8');
    assert.ok(!/<input|<textarea|contenteditable|createElement\(['"](input|textarea)/i.test(text), name);
  }
});

const keyFile = new URL('../stage-keys.json', import.meta.url);
test('상자: 단계 낱말로만 열리고, 1단계 상자에는 이름, 전화번호, 사는 곳, 한마디가 없다', { skip: !existsSync(keyFile) }, async () => {
  const keys = JSON.parse(readFileSync(keyFile, 'utf8'));
  const open = async (box, word) => {
    const [iv, ct] = box.split('.').map((s) => Buffer.from(s, 'base64'));
    const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`daepyo-ai:${word}`));
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct)));
  };
  for (const n of [1, 2, 3]) {
    const got = await open(BOXES[n - 1], keys[n]);
    assert.equal(got.stage, n);
    await assert.rejects(open(BOXES[n - 1], 'wrong-word'));
  }
  const one = await open(BOXES[0], keys[1]);
  assert.equal(one.other, undefined);
  for (const r of one.base) for (const k of INFO_KEYS) assert.equal(r[k], undefined);
  const two = await open(BOXES[1], keys[2]);
  assert.equal(two.other, undefined);
  const text = readFileSync(new URL('../docs/data.js', import.meta.url), 'utf8');
  assert.ok(!text.includes('김바다') && !text.includes('해변초'));
});
