// 指定した学年の単元の本文を取り出して、量が同じくらいになるように担当(グループ)に分ける
// 使い方:node tools/plain/make_groups.js 高3 '{"eng":1,"jpn":1,"math":1,"sci":3,"soc":1}' tools/plain/h3
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const [STAGE, NJSON, DIR] = process.argv.slice(2);
const N = JSON.parse(NJSON), BUCKET = { eng: 'eng', info: 'jpn', jpn: 'jpn', math: 'math', sci: 'sci', soc: 'soc' };
const box = { window: {} }; box.window = box; box.WPS = {};
fs.readdirSync(ROOT + '/js/data').filter(f => /^units.*\.js$/.test(f)).forEach(f => vm.runInNewContext(fs.readFileSync(ROOT + '/js/data/' + f, 'utf8'), box));
const units = box.WPS.UNITS.filter(u => u.stage === STAGE).map(x => {
  const b = { window: {} }; b.window = b; vm.runInNewContext(fs.readFileSync(`${ROOT}/js/lessons/${x.id}.js`, 'utf8'), b);
  const L = b.WPS.LESSONS[x.id];
  const o = { id: x.id, name: x.name, subj: x.subj, stage: x.stage, goal: L.goal, terms: L.terms || [], intro: L.intro || '' };
  if (L.pre) o.pre = L.pre;
  o.secs = L.secs.map((s, i) => { const r = { i, h: s.h, t: s.t || '' }; if (s.key) r.key = s.key; return r; });
  if (Array.isArray(L.sum) && L.sum.length) o.sum = L.sum;
  o._size = (o.intro + (o.pre || '') + o.secs.map(s => s.t + (s.key || '')).join('') + (o.sum || []).join('')).length;
  return o;
});
const groups = [];
Object.keys(N).forEach(b => {
  const list = units.filter(u => BUCKET[u.subj] === b), n = N[b], per = list.reduce((a, u) => a + u._size, 0) / n;
  let cur = [], acc = 0, k = 0;
  list.forEach(u => { cur.push(u); acc += u._size; if (k < n - 1 && acc >= per * (k + 1) - u._size / 2) { groups.push({ b, units: cur }); cur = []; k++; } });
  if (cur.length) groups.push({ b, units: cur });
});
fs.mkdirSync(DIR + '/in', { recursive: true }); fs.mkdirSync(DIR + '/out', { recursive: true });
const man = groups.map((g, i) => {
  const name = 'g' + String(i + 1).padStart(2, '0');
  fs.writeFileSync(`${DIR}/in/${name}.json`, JSON.stringify(g.units.map(u => { const c = Object.assign({}, u); delete c._size; return c; }), null, 1));
  console.log(name, g.b, 'units', g.units.length, 'chars', g.units.reduce((a, u) => a + u._size, 0), g.units.map(u => u.id).join(','));
  return { name, subj: g.b, n: g.units.length, ids: g.units.map(u => u.id) };
});
fs.writeFileSync(DIR + '/manifest.json', JSON.stringify(man, null, 1));
console.log('total units', units.length);
