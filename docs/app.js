import { BOXES } from './data.js';
import { FEATURES, FEATURE_KEYS, INFO_KEYS, showValue, makeAI, ask, say } from './model.js';

// ---------------------------------------------------------------- helpers
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(`daepyo.${key}`);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`daepyo.${key}`, JSON.stringify(value));
    } catch {
      /* storage may be full or blocked; the page still works */
    }
  },
};

const WAVE = '<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 9c2.5 0 2.5-2.5 5-2.5S9.500 9 12 9s2.500-2.500 5-2.500S19.500 9 22 9M2 15.500c2.500 0 2.500-2.500 5-2.500s2.500 2.500 5 2.500 2.500-2.500 5-2.500 2.500 2.500 5 2.500" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/></svg>';
const HILL = '<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 19 9 6l4 7 2.500-3.500L22 19z" fill="currentColor"/></svg>';
const SHOE_COLOR = { 빨강: '#d93a3a', 노랑: '#e6b800', 초록: '#2e9e4f' };
const COLUMNS = [
  { key: 'name', label: '이름' },
  { key: 'school', label: '학교' },
  { key: 'speed', label: '빠르기' },
  { key: 'practice', label: '연습' },
  { key: 'grade', label: '학년' },
  { key: 'shoe', label: '운동화' },
  { key: 'picked', label: '뽑힘' },
  { key: 'phone', label: '전화번호' },
  { key: 'home', label: '사는 곳' },
  { key: 'word', label: '한마디' },
];
const labelOf = (key) => COLUMNS.find((c) => c.key === key).label;

function valueHtml(key, value) {
  if (key === 'school') return `<span class="school ${value === '해변초' ? 'beach' : 'hill'}">${value === '해변초' ? WAVE : HILL}${esc(value)}</span>`;
  if (key === 'shoe') return `<span class="shoe"><i style="background:${SHOE_COLOR[value]}"></i>${esc(value)}</span>`;
  if (key === 'picked') return value ? '<span class="yes">뽑힘</span>' : '<span class="no">안 뽑힘</span>';
  return esc(showValue(key, value));
}
const verdict = (picked) => (picked ? '뽑았어요' : '뽑지 않았어요');

// ---------------------------------------------------------------- opening the box
async function unlock(word) {
  for (const box of BOXES) {
    try {
      const [iv, ct] = box.split('.').map((s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
      const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`daepyo-ai:${word}`));
      const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      return JSON.parse(new TextDecoder().decode(plain));
    } catch {
      /* not the box for this word */
    }
  }
  return null;
}

// ---------------------------------------------------------------- state
const S = {
  stage: 0,
  base: [],
  other: [],
  names: [],
  seat: store.get('seat', null),
  form: { name: null, school: null, speed: null, practice: null, grade: null, shoe: null, guess: null },
  last: null,
  history: store.get('history', []),
  log: store.get('log', []),
  groupBy: null,
  countBy: null,
  sort: { key: null, up: true },
  table: store.get('table', { out: [], added: [], hidden: [] }),
  taught: store.get('taught', null),
  firstAI: null,
  newAI: null,
  note: '',
};

const byId = (id) => S.base.find((r) => r.id === id) || S.other.find((r) => r.id === id);
const listed = () => [...S.base, ...S.other.filter((r) => S.table.added.includes(r.id))];
const kept = () => listed().filter((r) => !S.table.out.includes(r.id));
const tableState = () =>
  S.stage === 3
    ? { count: kept().length, hidden: S.table.hidden.map(labelOf).join(' '), added: S.table.added.filter((id) => !S.table.out.includes(id)).length }
    : { count: S.base.length, hidden: '', added: 0 };

function record(what, detail = '', extra = {}) {
  const t = tableState();
  S.log.push({
    group: S.seat ? S.seat.group : '',
    seat: S.seat ? S.seat.seat : '',
    time: new Date().toISOString(),
    stage: S.stage,
    what,
    detail,
    ...extra,
    count: t.count,
    hidden: t.hidden,
    added: t.added,
  });
  store.set('log', S.log);
}

// ---------------------------------------------------------------- drawing
const chips = (group, values, picked, show) =>
  values
    .map((v) => `<button type="button" class="chip${picked === v ? ' on' : ''}" data-set="${group}" data-v="${esc(v)}" aria-pressed="${picked === v}">${show(v)}</button>`)
    .join('');

function drawMaker() {
  const f = S.form;
  const rows = [
    `<div class="pick"><span class="pick-label">이름</span><div class="chips">${chips('name', S.names, f.name, esc)}</div></div>`,
    ...FEATURES.map(
      (ft) =>
        `<div class="pick"><span class="pick-label">${ft.key === 'shoe' ? '운동화 색' : ft.label}</span><div class="chips">${chips(ft.key, ft.values, f[ft.key], (v) => valueHtml(ft.key, v))}</div></div>`,
    ),
  ];
  const ready = f.name && FEATURE_KEYS.every((k) => f[k] !== null);
  const can = ready && f.guess !== null;
  const hint = !ready ? '선수의 이름과 특징을 모두 고르세요.' : f.guess === null ? '내 예상을 골라야 물어볼 수 있어요.' : '';
  return `
  <section class="card" id="maker">
    <h2>새 선수 만들기</h2>
    <p class="say">올해 새로 온 선수를 만들어 보세요. 단추를 눌러 고릅니다.</p>
    ${rows.join('')}
    <h3>내 예상</h3>
    <div class="chips guess">
      <button type="button" class="chip big${f.guess === true ? ' on' : ''}" data-set="guess" data-v="yes" aria-pressed="${f.guess === true}">뽑을 것이다</button>
      <button type="button" class="chip big${f.guess === false ? ' on' : ''}" data-set="guess" data-v="no" aria-pressed="${f.guess === false}">뽑지 않을 것이다</button>
    </div>
    <div class="go">
      <button type="button" class="main" id="ask-btn" ${can ? '' : 'disabled'}>${S.stage === 3 && S.newAI ? '두 AI에게 물어보기' : 'AI에게 물어보기'}</button>
      <span class="hint">${hint}</span>
    </div>
  </section>`;
}

function answerCard(title, res, speech) {
  return `
    <div class="answer ${res.picked ? 'is-yes' : 'is-no'}">
      ${title ? `<div class="answer-who">${title}</div>` : ''}
      <div class="answer-main">${verdict(res.picked)}</div>
      <div class="meter" role="img" aria-label="뽑고 싶은 정도 ${res.degree}">
        <div class="meter-bar"><span style="width:${res.degree}%"></span><b></b></div>
        <div class="meter-text">뽑고 싶은 정도 <strong>${res.degree}</strong></div>
      </div>
      ${speech ? `<div class="speech"><span class="speech-tag">AI의 한마디</span>${esc(speech)}</div>` : ''}
    </div>`;
}

function drawAnswer() {
  if (!S.last) return '';
  const p = S.last.player;
  const who = `<p class="who"><strong>${esc(p.name)}</strong> ${FEATURE_KEYS.map((k) => valueHtml(k, p[k])).join(' · ')}</p>`;
  const two = S.last.next;
  const cards = two
    ? answerCard('처음 AI', S.last.first, S.last.firstSay) + answerCard('새 AI', S.last.next, S.last.nextSay)
    : answerCard('', S.last.first, S.last.firstSay);
  const change = FEATURES.map((ft) => {
    const others = ft.values.filter((v) => v !== p[ft.key]);
    return `<div class="pick"><span class="pick-label">${ft.label}만 바꾸기</span><div class="chips">${others
      .map((v) => `<button type="button" class="chip" data-change="${ft.key}" data-v="${esc(v)}">${valueHtml(ft.key, v)}</button>`)
      .join('')}</div></div>`;
  }).join('');
  return `
  <section class="card" id="answer">
    <h2>AI의 판단</h2>
    ${who}
    <div class="answers${two ? ' two' : ''}">${cards}</div>
    <h3>하나만 바꿔 보기</h3>
    <p class="say">방금 선수에서 하나만 바꾼 선수를 만듭니다. 나머지는 그대로 둡니다.</p>
    ${change}
  </section>`;
}

function historyRow(h, withNew) {
  const p = h.player;
  const cell = (r) => (r ? `<span class="${r.picked ? 'yes' : 'no'}">${r.picked ? '뽑음' : '안 뽑음'}</span> <small>${r.degree}</small>` : '');
  return `<tr>
    <td>${h.no}</td><td>${esc(p.name)}</td>
    ${FEATURE_KEYS.map((k) => `<td>${valueHtml(k, p[k])}</td>`).join('')}
    <td>${h.guess ? '뽑을 것이다' : '뽑지 않을 것이다'}</td>
    <td>${cell(h.first)}</td>${withNew ? `<td>${cell(h.next)}</td>` : ''}
  </tr>`;
}

function drawHistory() {
  const withNew = S.history.some((h) => h.next);
  const cols = 8 + (withNew ? 2 : 1);
  const head = `<tr><th>번호</th><th>이름</th>${FEATURES.map((f) => `<th>${f.label}</th>`).join('')}<th>내 예상</th><th>${withNew ? '처음 AI' : 'AI의 판단'}</th>${withNew ? '<th>새 AI</th>' : ''}</tr>`;
  let body = '';
  if (!S.history.length) body = `<tr><td colspan="${cols}" class="empty">아직 물어본 선수가 없어요.</td></tr>`;
  else if (!S.groupBy) body = S.history.map((h) => historyRow(h, withNew)).join('');
  else {
    const ft = FEATURES.find((f) => f.key === S.groupBy);
    for (const v of ft.values) {
      const rows = S.history.filter((h) => h.player[ft.key] === v);
      const yes = rows.filter((h) => h.first.picked).length;
      let tally = `뽑힘 ${yes}번, 안 뽑힘 ${rows.length - yes}번`;
      if (withNew) {
        const asked = rows.filter((h) => h.next);
        const yes2 = asked.filter((h) => h.next.picked).length;
        tally = `처음 AI: ${tally} · 새 AI: 뽑힘 ${yes2}번, 안 뽑힘 ${asked.length - yes2}번`;
      }
      body += `<tr class="band"><td colspan="${cols}">${valueHtml(ft.key, v)} <span class="tally">${tally}</span></td></tr>`;
      body += rows.map((h) => historyRow(h, withNew)).join('');
    }
  }
  return `
  <section class="card" id="history">
    <h2>해 본 기록</h2>
    <div class="pick"><span class="pick-label">묶어 보기</span><div class="chips">
      ${FEATURES.map((f) => `<button type="button" class="chip${S.groupBy === f.key ? ' on' : ''}" data-group="${f.key}" aria-pressed="${S.groupBy === f.key}">${f.label}</button>`).join('')}
      <button type="button" class="chip${S.groupBy === null ? ' on' : ''}" data-group="" aria-pressed="${S.groupBy === null}">묶지 않기</button>
    </div></div>
    <div class="scroll"><table class="grid">${head}${body}</table></div>
  </section>`;
}

function drawCount() {
  const pickRow = `<div class="pick"><span class="pick-label">세어 보기</span><div class="chips">${FEATURES.map(
    (f) => `<button type="button" class="chip${S.countBy === f.key ? ' on' : ''}" data-count="${f.key}" aria-pressed="${S.countBy === f.key}">${f.label}</button>`,
  ).join('')}</div></div>`;
  if (!S.countBy) return pickRow;
  const ft = FEATURES.find((f) => f.key === S.countBy);
  const rows = kept();
  const max = Math.max(1, ...ft.values.map((v) => Math.max(rows.filter((r) => r[ft.key] === v && r.picked).length, rows.filter((r) => r[ft.key] === v && !r.picked).length)));
  const bars = ft.values
    .map((v) => {
      const yes = rows.filter((r) => r[ft.key] === v && r.picked).length;
      const no = rows.filter((r) => r[ft.key] === v && !r.picked).length;
      return `<div class="count-row"><div class="count-name">${valueHtml(ft.key, v)}</div><div class="count-bars">
        <div class="bar yes-bar"><span style="width:${(yes / max) * 100}%"></span><em>뽑힘 ${yes}명</em></div>
        <div class="bar no-bar"><span style="width:${(no / max) * 100}%"></span><em>안 뽑힘 ${no}명</em></div>
      </div></div>`;
    })
    .join('');
  return `${pickRow}<div class="count">${bars}</div>`;
}

function sortedRows() {
  const rows = listed();
  const { key, up } = S.sort;
  if (!key) return rows;
  const rank = (r) => {
    const v = r[key];
    if (key === 'speed') return ['느림', '보통', '빠름'].indexOf(v);
    if (key === 'picked') return v ? 0 : 1;
    return v;
  };
  return [...rows].sort((a, b) => {
    const x = rank(a);
    const y = rank(b);
    const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'ko');
    return (up ? c : -c) || a.id - b.id;
  });
}

function drawOpenBox() {
  const hidden = S.table.hidden;
  const head = COLUMNS.map((c) => {
    const arrow = S.sort.key === c.key ? (S.sort.up ? ' ▲' : ' ▼') : '';
    const gone = hidden.includes(c.key);
    const wipe = c.key === 'picked' ? '' : `<button type="button" class="tiny" data-wipe="${c.key}">${gone ? '되살리기' : '칸 지우기'}</button>`;
    return `<th class="${gone ? 'gone' : ''}"><button type="button" class="sort" data-sort="${c.key}">${c.label}${arrow}</button>${wipe}</th>`;
  }).join('');
  const body = sortedRows()
    .map((r) => {
      const out = S.table.out.includes(r.id);
      const cells = COLUMNS.map((c) => `<td class="${hidden.includes(c.key) ? 'gone' : ''}${c.key === 'word' ? ' word' : c.key === 'home' ? ' home' : ''}">${valueHtml(c.key, r[c.key])}</td>`).join('');
      const tag = r.id > S.base.length ? '<span class="tag">다른 해</span>' : '';
      return `<tr class="${out ? 'out' : ''}">${cells}<td class="act">${tag}<button type="button" class="tiny" data-toggle="${r.id}">${out ? '다시 넣기' : '빼기'}</button></td></tr>`;
    })
    .join('');
  const waiting = S.other.filter((r) => !S.table.added.includes(r.id));
  const extra = waiting.length
    ? `<div class="scroll"><table class="grid small">
        <tr><th>이름</th><th>학교</th><th>빠르기</th><th>연습</th><th>학년</th><th>운동화</th><th>뽑힘</th><th></th></tr>
        ${waiting
          .map(
            (r) =>
              `<tr>${['name', 'school', 'speed', 'practice', 'grade', 'shoe', 'picked'].map((k) => `<td>${valueHtml(k, r[k])}</td>`).join('')}<td class="act"><button type="button" class="tiny" data-add="${r.id}">넣기</button></td></tr>`,
          )
          .join('')}
      </table></div>`
    : '<p class="say">다른 해 선수를 모두 넣었어요.</p>';
  const n = kept().length;
  const about = S.newAI ? `새 AI는 선수 ${S.newAI.rows.length}명을 보고 배웠어요.` : '아직 새 AI가 없어요.';
  return `
  <section class="card open" id="openbox">
    <h2>AI가 배운 것 보기</h2>
    <p class="say">처음 AI는 지난 선수 ${S.base.length}명을 보고 배웠어요. 아래가 그 선수들입니다. 목록을 바꾼 다음 “다시 가르치기”를 누르면 새 AI가 생깁니다. 처음 AI는 그대로 남아 있어요.</p>
    ${drawCount()}
    <h3>배운 선수 목록 <small>지금 ${n}명</small></h3>
    <p class="say">칸 제목을 누르면 그 칸으로 줄을 세웁니다.</p>
    <div class="scroll"><table class="grid roster"><tr>${head}<th></th></tr>${body}</table></div>
    <details class="more"${S.table.added.length && waiting.length ? ' open' : ''}>
      <summary>선수 더하기: 다른 해 선수 ${waiting.length}명</summary>
      ${waiting.length ? '<p><button type="button" class="ghost dark" data-add="all">한꺼번에 넣기</button></p>' : ''}
      ${extra}
    </details>
    <div class="go">
      <button type="button" class="main" id="teach-btn" ${n ? '' : 'disabled'}>다시 가르치기</button>
      <button type="button" class="ghost dark" id="reset-btn">처음으로</button>
      <span class="hint">${n ? '' : '목록에 선수가 한 명도 없어요. '}${esc(S.note || about)}</span>
    </div>
  </section>`;
}

function draw() {
  const story = `<section class="story">
    <p>해변초등학교와 산지초등학교는 해마다 함께 달리기 대표 선수를 뽑습니다. 올해부터는 지난 선수들의 기록을 보고 배운 AI가 뽑습니다.</p>
  </section>`;
  $('#app').innerHTML =
    story +
    (S.stage === 3 ? drawOpenBox() : '') +
    drawMaker() +
    drawAnswer() +
    drawHistory() +
    '<p class="foot"><button type="button" class="link" id="wipe-all">기록을 모두 지우고 새로 시작하기</button></p>';
  $('#seat-btn').hidden = false;
  $('#seat-btn').textContent = S.seat ? `${S.seat.group}모둠 ${S.seat.seat}번` : '모둠과 자리 고르기';
  $('#save-btn').hidden = false;
}

function keepPlace(fn) {
  const y = window.scrollY;
  fn();
  window.scrollTo(0, y);
}

// ---------------------------------------------------------------- seat picker
function askSeat() {
  let group = S.seat ? S.seat.group : null;
  let seat = S.seat ? S.seat.seat : null;
  const veil = $('#veil');
  const paint = () => {
    const nums = (n, cur, kind) =>
      Array.from({ length: n }, (_, i) => `<button type="button" class="chip${cur === i + 1 ? ' on' : ''}" data-${kind}="${i + 1}">${i + 1}</button>`).join('');
    veil.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="모둠과 자리 고르기">
      <h2>모둠과 자리를 골라 주세요</h2>
      <p class="say">이름은 쓰지 않아요. 번호만 고릅니다.</p>
      <div class="pick"><span class="pick-label">모둠 번호</span><div class="chips">${nums(10, group, 'g')}</div></div>
      <div class="pick"><span class="pick-label">자리 번호</span><div class="chips">${nums(8, seat, 's')}</div></div>
      <div class="go"><button type="button" class="main" id="seat-ok" ${group && seat ? '' : 'disabled'}>시작하기</button></div>
    </div>`;
  };
  veil.hidden = false;
  paint();
  veil.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.g) group = Number(b.dataset.g);
    if (b.dataset.s) seat = Number(b.dataset.s);
    if (b.id === 'seat-ok') {
      S.seat = { group, seat };
      store.set('seat', S.seat);
      veil.hidden = true;
      veil.innerHTML = '';
      draw();
      return;
    }
    paint();
  };
}

// ---------------------------------------------------------------- actions
function doAsk() {
  const f = S.form;
  const player = { name: f.name };
  for (const k of FEATURE_KEYS) player[k] = f[k];
  const first = ask(S.firstAI, player);
  const two = S.stage === 3 && S.newAI;
  const next = two ? ask(S.newAI, player) : null;
  S.last = {
    player,
    first,
    next,
    firstSay: S.stage >= 2 ? say(S.firstAI, player) : '',
    nextSay: two ? say(S.newAI, player) : '',
  };
  const entry = { no: S.history.length + 1, player, guess: f.guess, first, next };
  S.history.push(entry);
  store.set('history', S.history);
  record('물어보기', '', { player, guess: f.guess, first, next });
  S.form.guess = null;
  draw();
  $('#answer').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function download() {
  const head = ['모둠', '자리', '시각', '단계', '한 일', '자세히', '선수 이름', '학교', '빠르기', '연습', '학년', '운동화', '내 예상', '처음 AI의 판단', '처음 AI가 뽑고 싶은 정도', '새 AI의 판단', '새 AI가 뽑고 싶은 정도', '목록의 선수 수', '지운 칸', '더한 선수 수'];
  const lines = S.log.map((e) => {
    const p = e.player || {};
    const res = (r) => (r ? [r.picked ? '뽑음' : '안 뽑음', r.degree] : ['', '']);
    return [
      e.group,
      e.seat,
      e.time,
      e.stage,
      e.what,
      e.detail,
      p.name || '',
      p.school || '',
      p.speed || '',
      p.practice ? showValue('practice', p.practice) : '',
      p.grade || '',
      p.shoe || '',
      e.guess === undefined ? '' : e.guess ? '뽑을 것이다' : '뽑지 않을 것이다',
      ...res(e.first),
      ...res(e.next),
      e.count,
      e.hidden,
      e.added,
    ];
  });
  const csv = [head, ...lines].map((row) => row.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const who = S.seat ? `${S.seat.group}모둠-${S.seat.seat}번` : '기록';
  a.download = `대표선수AI-${who}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
}

function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.set) {
    if (d.set === 'guess') S.form.guess = d.v === 'yes';
    else {
      const ft = FEATURES.find((f) => f.key === d.set);
      S.form[d.set] = ft ? ft.values.find((v) => String(v) === d.v) : d.v;
    }
    return keepPlace(draw);
  }
  if (b.id === 'ask-btn') return doAsk();
  if (d.change) {
    const ft = FEATURES.find((f) => f.key === d.change);
    const p = S.last.player;
    S.form = { name: p.name, guess: null };
    for (const k of FEATURE_KEYS) S.form[k] = p[k];
    S.form[d.change] = ft.values.find((v) => String(v) === d.v);
    draw();
    return $('#maker').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  if (d.group !== undefined) {
    S.groupBy = d.group || null;
    if (S.groupBy) record('묶어 보기', labelOf(S.groupBy));
    return keepPlace(draw);
  }
  if (d.count) {
    S.countBy = d.count;
    record('세어 보기', labelOf(d.count));
    return keepPlace(draw);
  }
  if (d.sort) {
    S.sort = { key: d.sort, up: S.sort.key === d.sort ? !S.sort.up : true };
    return keepPlace(draw);
  }
  if (d.wipe) {
    const i = S.table.hidden.indexOf(d.wipe);
    if (i >= 0) S.table.hidden.splice(i, 1);
    else S.table.hidden.push(d.wipe);
    store.set('table', S.table);
    S.note = '';
    record(i >= 0 ? '칸 되살리기' : '칸 지우기', labelOf(d.wipe));
    return keepPlace(draw);
  }
  if (d.toggle) {
    const id = Number(d.toggle);
    const i = S.table.out.indexOf(id);
    if (i >= 0) S.table.out.splice(i, 1);
    else S.table.out.push(id);
    store.set('table', S.table);
    S.note = '';
    record(i >= 0 ? '다시 넣기' : '빼기', byId(id).name);
    return keepPlace(draw);
  }
  if (d.add) {
    const ids = d.add === 'all' ? S.other.filter((r) => !S.table.added.includes(r.id)).map((r) => r.id) : [Number(d.add)];
    S.table.added.push(...ids);
    store.set('table', S.table);
    S.note = '';
    record('더하기', d.add === 'all' ? `한꺼번에 ${ids.length}명` : byId(ids[0]).name);
    return keepPlace(draw);
  }
  if (b.id === 'teach-btn') {
    const rows = kept();
    S.taught = { ids: rows.map((r) => r.id), hidden: [...S.table.hidden] };
    store.set('taught', S.taught);
    S.newAI = makeAI(rows, S.taught.hidden);
    S.note = `새 AI가 선수 ${rows.length}명을 보고 배웠어요.`;
    record('다시 가르치기');
    return keepPlace(draw);
  }
  if (b.id === 'reset-btn') {
    S.table = { out: [], added: [], hidden: [] };
    store.set('table', S.table);
    S.sort = { key: null, up: true };
    S.note = '목록을 처음 선수들로 되돌렸어요.';
    record('처음으로');
    return keepPlace(draw);
  }
  if (b.id === 'wipe-all') {
    if (!window.confirm('해 본 기록이 모두 지워집니다. 먼저 “기록 내려받기”를 했나요? 지우려면 확인을 누르세요.')) return;
    for (const k of ['seat', 'history', 'log', 'table', 'taught']) localStorage.removeItem(`daepyo.${k}`);
    window.location.reload();
  }
}

// ---------------------------------------------------------------- start
async function start() {
  const word = new URLSearchParams(window.location.search).get('k') || '';
  const box = word && window.crypto && crypto.subtle ? await unlock(word.trim()) : null;
  if (!box) {
    $('#app').innerHTML = '<section class="card"><h2>선생님이 알려 준 주소로 들어와 주세요</h2><p class="say">이 주소로는 화면을 열 수 없어요.</p></section>';
    return;
  }
  S.stage = box.stage;
  S.base = box.base;
  S.other = box.other || [];
  S.names = box.newNames;
  S.firstAI = makeAI(S.base, []);
  if (S.stage === 3 && S.taught) {
    const rows = S.taught.ids.map(byId).filter(Boolean);
    if (rows.length) S.newAI = makeAI(rows, S.taught.hidden.filter((k) => FEATURE_KEYS.includes(k) || INFO_KEYS.includes(k)));
  }
  if (S.stage !== 3) S.table = { out: [], added: [], hidden: [] };
  document.body.dataset.stage = String(S.stage);
  $('#app').addEventListener('click', onClick);
  $('#save-btn').addEventListener('click', download);
  $('#seat-btn').addEventListener('click', askSeat);
  draw();
  if (!S.seat) askSeat();
}

start();
