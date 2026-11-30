// やさしく書きかえた本文を、アプリのデータ(上書きファイル)に組み込む。チェックに合格した単元だけ。何回実行しても同じ結果になる
// 使い方:node tools/plain/integrate.js tools/plain/h3 js/data/lessons_more_zzzzzz_plain_h3.js 高校3年
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const [DIR, OUTFILE, LABEL] = process.argv.slice(2);
const man = JSON.parse(fs.readFileSync(DIR + '/manifest.json', 'utf8'));
const P = {}, skipped = [];
man.forEach(g => {
  const inF = `${DIR}/in/${g.name}.json`;
  const ids = g.ids.filter(id => fs.existsSync(`${DIR}/out/${id}.json`));
  if (!ids.length) return;
  const res = execFileSync('python3', [__dirname + '/check_plain.py', inF, DIR + '/out', ...ids]).toString();
  const bad = new Set(res.split('\n').filter(l => /^\S+ NG/.test(l)).map(l => l.split(' ')[0]));
  const inp = JSON.parse(fs.readFileSync(inF, 'utf8'));
  ids.forEach(id => {
    if (bad.has(id)) { skipped.push(id); return; }
    const o = JSON.parse(fs.readFileSync(`${DIR}/out/${id}.json`, 'utf8')), u = inp.find(x => x.id === id);
    const r = { intro: o.intro, secs: o.secs.map(s => { const x = { i: s.i, h: s.h, t: s.t }; if (s.key) x.key = s.key; return x; }) };
    if (u.pre && o.pre) r.pre = o.pre;
    if (u.sum && o.sum && o.sum.length === u.sum.length) r.sum = o.sum;
    P[id] = r;
  });
});
const head = `/* ${LABEL}の単元の本文を、中学3年生でも読めるように書きかえたもの(内容・数字・用語・式・英文は、もとの本文と同じ)。\n * 見出し(h)が同じ節だけを置きかえる。もとの本文は js/data/lessons_*.js にそのまま残っている。 */\n`;
const body = '(function (L, P) {\n  Object.keys(P).forEach(function (id) {\n    var x = L[id], p = P[id]; if (!x) return;\n    if (p.intro) x.intro = p.intro;\n    if (p.pre && x.pre) x.pre = p.pre;\n    if (p.sum && x.sum && p.sum.length === x.sum.length) x.sum = p.sum;\n    (p.secs || []).forEach(function (s) { var t = x.secs[s.i]; if (t && t.h === s.h) { t.t = s.t; if (s.key && t.key) t.key = s.key; } });\n    x.plain = 1;\n  });\n})(WPS.LESSONS, ' + JSON.stringify(P) + ');\n';
fs.writeFileSync(path.join(ROOT, OUTFILE), head + body);
console.log('integrated', Object.keys(P).length, 'units', skipped.length ? 'skipped(NG): ' + skipped.join(',') : '');
