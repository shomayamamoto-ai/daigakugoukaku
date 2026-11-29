/*
 * トロッコゲーム:問題を読んで、どの線路に進むかを選ぶゲーム。遊ぶ画面は全画面で、奥へのびる線路をキャンバスに描く(セミ3D)。
 *  ・ゲーム(2択):A・B の2本の線路。全20問でゴール。まちがい・時間切れ3回で脱線。コースは教科書別と単語帳別。
 *     2択なので、学習の記録(正答率の分析)には入れない。記録:S.get().torokko = { best: { コース: 点 }, plays: 回数 }
 *  ・単元クリアテスト(4択):A〜D の4本の線路。10問を最後まで解き、8割で合格。こちらは学習の記録に入れる
 *     (記録と合否は app.js 側の ctx.test.answer / ctx.test.done が受け持つ)。
 */
WPS.makeTorokko = function (ctx) {
  var S = WPS.Store, h = ctx.h, shuffle = ctx.shuffle;
  var LIVES = 3, T_START = 12, T_MIN = 6, GOAL = 20, LIFE_BONUS = 20, GO_MS = 900, READY_MS = 1100;
  var T_TEST = { 1: 20, 2: 30, 3: 45 };   // クリアテストの制限時間(秒):知識・理解・応用
  var IQ_BOOK = { soc_geo: 'geo', soc_kokyo: 'seikei', soc_rinri: 'rinri', sci_phy: 'phys', sci_chem: 'chem', sci_bio: 'bio', sci_geo: 'earth' };
  var g = null;      // 進行中のゲーム
  var last = null;   // 直前の結果
  var raf = 0;
  var pick = { book: '', unit: '' };   // クリアテストの選びかけ
  // A・B・C・D の色(線路のゲートとボタンの色をそろえて、すぐ見分けられるように)
  var LANE_C = ['#ef5b3b', '#2f7be8', '#e2a312', '#1f9d55'];
  // 5問ごとに景色が変わる(ステージ)。旅をしている感じと、ゴールまでの道のりが分かるように
  var STAGES = [
    { name: '草原', sky: ['#5fb2ee', '#d8f0fb'], far: '#9cc6dc', hill: '#86c294', ground: ['#a6d79c', '#5aa964'], bed: '#cbbfa9', tie: '#86663f', tree: 'pine', sun: '#fff7cf', cloud: 'rgba(255,255,255,.85)' },
    { name: '夕やけの谷', sky: ['#ee7b54', '#ffd9a6'], far: '#d6957f', hill: '#c0835f', ground: ['#e3b57a', '#b47f4b'], bed: '#d9c39e', tie: '#74502f', tree: 'cactus', sun: '#ffe7a3', cloud: 'rgba(255,236,214,.7)' },
    { name: '雪の山', sky: ['#87aedb', '#eef5fc'], far: '#c5d6ea', hill: '#e4edf6', ground: ['#f6f9fd', '#d3e0ed'], bed: '#b9b4ab', tie: '#6c5745', tree: 'snow', snow: true, cloud: 'rgba(255,255,255,.75)' },
    { name: '星空の夜', sky: ['#0a1130', '#2b3c72'], far: '#27325e', hill: '#1b2849', ground: ['#1f3149', '#0f1c2b'], bed: '#56566a', tie: '#3a2f25', tree: 'night', moon: '#f6f1d4', stars: true }
  ];
  function stageIdx(n) { return Math.floor(Math.max(0, n - 1) / 5) % STAGES.length; }
  var FEVER = 5;   // ゲームで5問連続正解すると「フィーバー」(ミスするまで得点2倍)
  var HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.4-4.5-9.4-9C1.2 8.3 3.2 4.6 6.7 4.6c2 0 3.5 1.1 4.3 2.5h2c.8-1.4 2.3-2.5 4.3-2.5 3.5 0 5.5 3.7 4.1 6.9-2 4.5-9.4 9-9.4 9z"/></svg>';

  /* ---------- 効果音(ファイルを使わず、その場で音を作る)。設定は S.get().torokko.mute ---------- */
  var ac = null;
  function muted() { return !!rec().mute; }
  function tone(freq, t, dur, type, vol) {
    var o = ac.createOscillator(), v = ac.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    v.gain.setValueAtTime(0.0001, ac.currentTime + t); v.gain.exponentialRampToValueAtTime(vol || 0.12, ac.currentTime + t + 0.015); v.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + dur);
    o.connect(v); v.connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + dur + 0.02);
  }
  function sfx(kind) {
    if (muted()) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      if (kind === 'ok') { var f = 1 + Math.min(10, (g && g.combo) || 0) * 0.04; tone(880 * f, 0, 0.12); tone(1320 * f, 0.1, 0.2); }
      else if (kind === 'fever') { [659, 784, 988, 1319, 1568].forEach(function (f, i) { tone(f, i * 0.07, 0.16, 'square', 0.06); }); }
      else if (kind === 'stage') { tone(784, 0, 0.18, 'triangle', 0.1); tone(1175, 0.16, 0.3, 'triangle', 0.1); }
      else if (kind === 'crash') { tone(160, 0, 0.5, 'sawtooth', 0.09); tone(90, 0.15, 0.6, 'sawtooth', 0.08); }
      else if (kind === 'ng') { tone(196, 0, 0.28, 'sawtooth', 0.08); tone(147, 0.12, 0.3, 'sawtooth', 0.08); }
      else if (kind === 'tick') tone(660, 0, 0.06, 'square', 0.05);
      else if (kind === 'pick') tone(520, 0, 0.07, 'triangle', 0.08);
      else if (kind === 'goal') { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.13, 0.25); }); }
    } catch (e) { }
  }
  function buzz(ms) { try { if (!muted() && navigator.vibrate) navigator.vibrate(ms); } catch (e) { } }

  function rec() { var s = S.get(); s.torokko = s.torokko || { best: {}, plays: 0 }; s.torokko.best = s.torokko.best || {}; return s.torokko; }
  function isJh() { return /^中/.test((S.get().profile || {}).grade || ''); }
  function rnd(a) { return a[Math.floor(Math.random() * a.length)]; }
  function unitsOf(cid) {
    var out = [];
    (WPS.CURRICULUM || []).forEach(function (gr) { gr.courses.forEach(function (c) { if (c.id === cid) out = WPS.courseUnits(gr, c); }); });
    return out;
  }

  /* ---------- 問題を作る(2択のゲーム用)。1問 = { t: 問題文, ok: 正解, ng: まちがい, exp: 解説 } ---------- */
  function fromQ(q, out) {
    if (!q || q.fig || q.text.length > 70 || String(q.answer).length > 18) return;
    var wrong = q.choices.filter(function (c) { return c !== q.answer && String(c).length <= 18; });
    if (wrong.length) out.push({ t: q.text, ok: String(q.answer), ng: String(rnd(wrong)), exp: q.exp || '' });
  }
  function fromUnits(units, out) {
    units.forEach(function (u) {
      u.questions.forEach(function (q) { fromQ(q, out); });
      if (WPS.GEN && WPS.GEN[u.id]) for (var k = 0; k < 8; k++) fromQ(WPS.Q(WPS.genId(u.id)), out);   // 自動で作る問題も少し足す
    });
  }
  // 一問一答(答えが1語の問題):同じ分野のほかの答えを、まちがいの選択肢にする
  function fromIq(list, out) {
    var by = {};
    list.forEach(function (x) { (by[x.yo] = by[x.yo] || []).push(x.a); });
    list.forEach(function (x) {
      if (!x.q || !x.a || x.q.length > 70 || x.a.length > 18) return;
      var ng = '', k = 0, src = by[x.yo].length > 3 ? by[x.yo] : list.map(function (y) { return y.a; }), kd = kindOf(x.a);
      // 同じ分野で、答えの種類(年・人名のカタカナなど)と長さが近いものを先にさがす。問題文に出てくる語は使わない
      while (k++ < 40) { ng = rnd(src); if (ng && ng !== x.a && ng.length <= 18 && x.q.indexOf(ng) < 0 && (k > 28 || (kindOf(ng) === kd && Math.abs(ng.length - x.a.length) <= 4))) break; ng = ''; }
      if (ng) out.push({ t: x.q, ok: x.a, ng: ng, exp: '' });
    });
  }
  function toks(m) { return String(m || '').split(/[、,;；／]/).map(function (t) { return t.replace(/[(（].*?[)）]/g, '').replace(/[~〜～\s]/g, ''); }).filter(Boolean); }
  // 答えの「見た目の種類」(数字をふくむ・カタカナ・英字・そのほか)。種類がちがうと、消去法ですぐ分かってしまう
  function kindOf(a) { return /[0-9０-９]/.test(a) ? 'n' : /^[ァ-ヶー・＝=\s]+$/.test(a) ? 'k' : /^[A-Za-z0-9 .'\-]+$/.test(a) ? 'e' : 'j'; }
  function fromBank(bank, out) {
    var ms = bank.map(function (x) { return x.m; }), same = {};
    bank.forEach(function (x) { (same[x.t] = same[x.t] || []).push(x.m); });   // 同じ見出しが2回のっている単語帳がある(別の意味)
    bank.forEach(function (x) {
      if (!x.t || !x.m || x.m.length > 18 || x.t.length > 40) return;
      var ng = '', k = 0, mine = {};
      same[x.t].forEach(function (m) { toks(m).forEach(function (t) { mine[t] = 1; }); });
      // まちがいの選択肢:正解と意味が重なるもの(同じ語の別の意味、「増える」と「増える、育つ」など)は使わない
      while (k++ < 20) { ng = rnd(ms); if (ng && ng !== x.m && ng.length <= 18 && !toks(ng).some(function (t) { return mine[t]; })) break; ng = ''; }
      if (ng) out.push({ t: x.t, ok: x.m, ng: ng, exp: '', word: 1 });
    });
  }
  function pool(id) {
    var out = [], key = id.slice(id.indexOf(':') + 1);
    if (id.indexOf('w:') === 0) fromBank((WPS.BANK || {})[key] || [], out);
    else if (id.indexOf('iq:') === 0) fromIq((WPS.IQ || {})[key] || [], out);
    else if (id.indexOf('c:') === 0) {
      fromUnits(unitsOf(key), out);
      if (key === 'soc_wh') fromIq(WPS.WHQ || [], out);
      if (key === 'soc_jh') fromIq(WPS.JHQ || [], out);
      if (IQ_BOOK[key]) fromIq((WPS.IQ || {})[IQ_BOOK[key]] || [], out);
    } else {
      var jh = isJh();
      fromUnits(WPS.UNITS.filter(function (u) { return u.subj !== 'info' && (!jh || /^中/.test(u.stage)); }), out);
    }
    return out;
  }
  // 教科書の本棚と同じ分け方(教科 → 教科書)。問題が作れない教科書は出さない
  var shelfCache = null;
  function shelf() {
    if (shelfCache) return shelfCache;
    var groups = [];
    (WPS.CURRICULUM || []).forEach(function (gr) {
      if (!gr.subj) return;
      var items = [];
      gr.courses.forEach(function (c) {
        var n = unitsOf(c.id).length, extra = c.id === 'soc_wh' || c.id === 'soc_jh' || IQ_BOOK[c.id];
        if (!n && !extra) return;
        if (pool('c:' + c.id).length >= 8) items.push(['c:' + c.id, c.short || c.name, c.name]);
      });
      if (gr.id === 'jpn' && ((WPS.IQ || {}).bungaku || []).length) items.push(['iq:bungaku', '文学史', '作品と作者(一問一答より)']);
      if (items.length) groups.push({ name: gr.name, items: items });
    });
    var words = [];
    (WPS.VBOOKS || []).forEach(function (b) { if (b.bank && ((WPS.BANK || {})[b.bank] || []).length >= 8 && !words.some(function (w) { return w[0] === 'w:' + b.bank; })) words.push(['w:' + b.bank, b.name, 'ことば → 意味']); });
    [['kogo', '古文単語(基本)'], ['kanji', '漢字の読み']].forEach(function (x) { if (((WPS.BANK || {})[x[0]] || []).length >= 8 && !words.some(function (w) { return w[0] === 'w:' + x[0]; })) words.push(['w:' + x[0], x[1], 'ことば → 意味・読み']); });
    if (words.length) groups.push({ name: '単語帳', items: words });
    return (shelfCache = groups);
  }
  function courseName(id) {
    if (id === 'all') return '全教科ミックス';
    var n = '';
    shelf().forEach(function (gr) { gr.items.forEach(function (c) { if (c[0] === id) n = c[1]; }); });
    return n;
  }
  // クリアテストを選ぶ欄:教科書(単元がある本)と、その単元
  function testBooks() {
    var out = [];
    (WPS.CURRICULUM || []).forEach(function (gr) { if (gr.subj) gr.courses.forEach(function (c) { var us = unitsOf(c.id); if (us.length) out.push({ id: c.id, name: (c.short || c.name), group: gr.name, units: us }); }); });
    return out;
  }

  /* ---------- 画面 ---------- */
  function menu() {
    var r = rec(), books = testBooks();
    if (!pick.book && books.length) { var jh = isJh(); pick.book = (books.filter(function (b) { return jh ? /^中学/.test(b.name) : !/^中学/.test(b.name); })[0] || books[0]).id; }
    var cur = books.filter(function (b) { return b.id === pick.book; })[0] || books[0];
    var html = last ? result() : '', top = 0;
    Object.keys(r.best).forEach(function (k) { top = Math.max(top, r.best[k] || 0); });
    html += '<section class="trk-hero"><div class="trk-art" aria-hidden="true">' + heroArt() + '</div><div class="trk-hero-t">' +
      '<p class="trk-eyebrow">TROLLEY QUEST</p><h2>正しい線路へ、走りぬけろ</h2>' +
      '<p>問題を読んで、答えの線路を選ぼう。草原 → 夕やけの谷 → 雪の山 → 星空の夜。5問ごとに景色が変わります。</p>' +
      '<div class="trk-stats"><span><b>' + (r.plays || 0) + '</b>回あそんだ</span><span><b>' + top + '</b>点 さいこう記録</span></div></div></section>';
    html += '<section class="card trk-intro"><h2>遊び方</h2><div class="trk-two">' +
      '<div class="trk-mode m4"><b><i>4択</i>単元クリアテスト</b><small>A〜D の4本の線路。10問のうち8問以上で、その単元は「合格」。学習の記録に入ります。</small></div>' +
      '<div class="trk-mode m2"><b><i>2択</i>ゲーム</b><small>A・B の2本の線路。全' + GOAL + '問でゴール、ミス' + LIVES + '回で脱線。' + FEVER + '問連続正解で「フィーバー」になり、得点が2倍。記録には入りません。</small></div></div>' +
      '<ul class="trk-tips"><li>早く答えるほど、点数が少し増えます(「はやい!」)。</li><li>ゴールすると、残ったライフ1つにつき' + LIFE_BONUS + '点のボーナス。結果は S・A・B・C のランクで出ます。</li><li>パソコンでは、キーボードでも選べます(2択は ← →、4択は 1〜4)。</li></ul></section>';
    // 単元クリアテスト(4択)
    if (cur) html += '<section class="card trk-test"><h2>単元クリアテスト(4択)</h2>' +
      '<p class="muted small">教科書と単元を選んで、はじめます。10問のうち8問以上で合格。1問の制限時間は、問題のむずかしさで ' + T_TEST[1] + '〜' + T_TEST[3] + '秒です。</p>' +
      '<div class="trk-pick"><label>教科書<select id="tkBook">' + books.map(function (b) { return '<option value="' + b.id + '"' + (b.id === cur.id ? ' selected' : '') + '>' + h(b.group + ':' + b.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>単元<select id="tkUnit">' + cur.units.map(function (u) { var c = ctx.clearOf ? ctx.clearOf(u.id) : null; return '<option value="' + u.id + '"' + (u.id === pick.unit ? ' selected' : '') + '>' + h(u.name) + (c ? '(合格 ' + c.c + '/' + c.n + ')' : '') + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="btn-row"><button type="button" class="btn primary" id="tkTestGo">クリアテストをはじめる</button></div>' +
      '<p class="hint">各単元のページの「単元クリアテスト」からも、同じテストを受けられます。</p></section>';
    // ゲーム(2択):教科書別
    html += '<section class="card"><h2>ゲーム(2択):教科書を選ぶ</h2>' +
      '<p class="muted small">全' + GOAL + '問でゴール。1問の制限時間は' + T_START + '秒で、5問正解するごとに1秒ずつ短くなります(最短' + T_MIN + '秒)。ゴールすると、残ったライフ1つにつき' + LIFE_BONUS + '点のボーナス。</p>' +
      '<div class="trk-courses">' + course(['all', '全教科ミックス', '5教科の問題からまんべんなく'], r) + '</div>' +
      shelf().map(function (gr) { return '<h3 class="trk-gh">' + h(gr.name) + '</h3><div class="trk-courses">' + gr.items.map(function (c) { return course(c, r); }).join('') + '</div>'; }).join('') +
      '<p class="hint">2択のゲームなので、ここでの正解・不正解は、正答率の分析には入りません。</p></section>';
    return html;
  }
  function course(c, r) {
    var b = r.best[c[0]];
    return '<button type="button" class="trk-course' + (c[0] === 'all' ? ' feat' : '') + '" data-tkgo="' + c[0] + '"><b>' + h(c[1]) + '</b><small>' + h(c[2]) + '</small>' + (b ? '<em>BEST ' + b + '</em>' : '<span class="trk-new">はじめて</span>') + '</button>';
  }
  // メニューの見出しの絵(線路が A・B に分かれ、ピンポがトロッコに乗っている)
  function heroArt() {
    return '<svg viewBox="0 0 320 170" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="tkSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fa6ea"/><stop offset="1" stop-color="#d8f0fb"/></linearGradient></defs>' +
      '<rect width="320" height="170" fill="url(#tkSky)"/><circle cx="262" cy="40" r="17" fill="#fff7cf"/><circle cx="262" cy="40" r="28" fill="#fff7cf" opacity=".25"/>' +
      '<path d="M0 104 L38 66 L78 96 L128 52 L178 92 L228 60 L276 92 L320 70 V170 H0Z" fill="#9cc6dc"/><path d="M128 52 L140 63 L128 60 L117 63Z M228 60 L238 69 L228 67 L219 70Z" fill="#fff"/>' +
      '<path d="M0 116 Q80 98 160 112 T320 108 V170 H0Z" fill="#86c294"/><rect y="118" width="320" height="52" fill="#7cc27c"/>' +
      '<path d="M134 170 L186 170 L164 120 L156 120Z M156 120 L162 120 L124 109 L116 109Z M158 120 L164 120 L204 109 L196 109Z" fill="#cbbfa9"/>' +
      '<path d="M146 170 L158 120 L120 109 M174 170 L162 120 L200 109 M158 120 L162 120" stroke="#52525b" stroke-width="2" fill="none"/>' +
      '<g><rect x="103" y="86" width="34" height="18" rx="4" fill="#ef5b3b" stroke="#fff" stroke-width="1.5"/><text x="120" y="100" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">A</text><path d="M106 104 V112 M134 104 V112" stroke="#3f3a36" stroke-width="2"/></g>' +
      '<g><rect x="183" y="86" width="34" height="18" rx="4" fill="#2f7be8" stroke="#fff" stroke-width="1.5"/><text x="200" y="100" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">B</text><path d="M186 104 V112 M214 104 V112" stroke="#3f3a36" stroke-width="2"/></g>' +
      '<path d="M40 128 l10 -26 l10 26z M262 132 l12 -30 l12 30z M290 126 l8 -20 l8 20z" fill="#2f8f5b"/>' +
      '<g transform="translate(160 147) scale(.8)"><path d="M-12 -14 L-8 -27 L-3 -18Z M12 -14 L8 -27 L3 -18Z" fill="#0f6b64"/><ellipse cx="0" cy="-14" rx="14" ry="11" fill="#178a7e"/><ellipse cx="0" cy="-13" rx="11" ry="8" fill="#d9f0ea"/>' +
      '<circle cx="-5" cy="-13.5" r="4" fill="#d4a646"/><circle cx="5" cy="-13.5" r="4" fill="#d4a646"/><circle cx="-5" cy="-13.5" r="2" fill="#050608"/><circle cx="5" cy="-13.5" r="2" fill="#050608"/><path d="M-1.4 -9.5 H1.4 L0 -6.8Z" fill="#1d1f24"/>' +
      '<path d="M-22 -6 H22 L18 14 H-18Z" fill="#9a6a3c"/><path d="M-23 -8 H23 V-4 H-23Z M-12 -6 V14 M12 -6 V14" stroke="#4b5563" stroke-width="3"/><circle cx="-12" cy="16" r="4" fill="#1f1f23"/><circle cx="12" cy="16" r="4" fill="#1f1f23"/></g></svg>';
  }

  // ランク:ゴールしたか・正答率で決める(S はノーミスでゴール)
  function rankOf(r) {
    var acc = r.okN / Math.max(1, r.okN + r.missN);
    if (!r.goal) return r.n >= r.goalN / 2 ? 'B' : 'C';
    return r.missN === 0 ? 'S' : acc >= 0.85 ? 'A' : acc >= 0.7 ? 'B' : 'C';
  }
  var RANK_MSG = { S: 'パーフェクト! ピンポも大よろこび。', A: 'すばらしい走り! あと少しでパーフェクト。', B: 'いい調子! まちがえた問題を見直せば、次はAランク。', C: 'まずはゴールを目指そう。まちがえた問題から、もう一度。' };
  function result() {
    var r = last, rk = rankOf(r), bd = [];
    if (r.goal && r.missN === 0) bd.push('ノーミス');
    if (r.maxCombo >= 10) bd.push(r.maxCombo + '連続');
    if (r.feverN) bd.push('フィーバー' + (r.feverN > 1 ? '×' + r.feverN : ''));
    if (r.fast >= 8) bd.push('スピードスター');
    if (r.newBest) bd.push('ベスト更新');
    var html = '<section class="card trk-result"><div class="trk-rk"><p class="trk-rank r' + rk + '" aria-label="ランク ' + rk + '"><b>' + rk + '</b><small>RANK</small></p><div class="trk-rk-b">' +
      '<h2>' + (r.goal ? 'ゴール!' : '脱線…') + ' ' + h(courseName(r.course)) + (r.review ? '(まちがえた問題)' : '') + '</h2>' +
      '<p class="trk-score"><b>' + r.score + '</b><span>点</span></p><p class="trk-rmsg">' + RANK_MSG[rk] + '</p></div></div>' +
      (bd.length ? '<ul class="trk-badges">' + bd.map(function (x) { return '<li>' + h(x) + '</li>'; }).join('') + '</ul>' : '') +
      '<p class="muted">' + (r.goal ? '全' + r.goalN + '問を走りきりました' + (r.bonus ? '(ライフのボーナス +' + r.bonus + '点)' : '') + '。' : r.goalN + '問中 ' + r.n + '問目で終わりました。') + '正解 ' + r.okN + '問 / 最高 ' + r.maxCombo + '連続</p>' +
      '<div class="btn-row"><button type="button" class="btn primary" data-tkgo="' + r.course + '">' + (r.review ? '新しい' + GOAL + '問に挑戦' : 'もう一度') + '</button>' + (r.miss.length ? '<button type="button" class="btn" id="tkMiss">まちがえた' + r.miss.length + '問だけ、もう一度</button>' : '') + '</div>';
    if (r.miss.length) html += '<h3>まちがえた問題</h3><ul class="trk-miss">' + r.miss.map(function (m) {
      return '<li><p>' + h(m.t) + '</p><p><span class="trk-ans">' + h(m.ok) + '</span>' + (m.exp ? '<small>' + h(m.exp) + '</small>' : '') + '</p></li>';
    }).join('') + '</ul>';
    return html + '</section>';
  }

  function btnsHTML() {
    return g.lanes.map(function (o, i) { return '<button type="button" class="trk-btn" data-lane="' + i + '"><i>' + 'ABCD'[i] + '</i><span></span>' + (g.k === 2 ? '<em>' + (i ? '右の線路 →' : '← 左の線路') + '</em>' : '') + '</button>'; }).join('');
  }
  // 選択肢の数(2〜4)に合わせて、線路の本数とボタンを作り直す。選択肢が3つや2つの問題もあるため
  function setLanes(k) {
    k = Math.max(2, Math.min(4, k));
    if (k !== g.k) { g.k = k; g.lanes = lanesFor(k); el('tkAb').innerHTML = btnsHTML(); el('tkGame').classList.toggle('k4', k >= 3); }
    btns().forEach(function (b) { if (!b.tkBound) { b.tkBound = 1; b.addEventListener('click', function () { choose(+b.getAttribute('data-lane')); }); } });
  }
  function stage() {
    var fs = document.documentElement.requestFullscreen ? '<button type="button" class="trk-hbtn" id="tkFs">全画面</button>' : '';
    var test = g.mode !== 'game', goalTxt = g.mode === 'test' ? g.pass + '問以上で合格' : g.mode === 'drv' ? h(g.drv.title || '') : g.goal + '問でゴール';
    return '<div class="trk-full' + (g.k >= 3 ? ' k4' : '') + '" id="tkGame">' +
      '<canvas class="trk-cv" id="tkCv" aria-label="奥へのびる線路と、分かれ道"></canvas>' +
      '<div class="trk-top">' +
      '<div class="trk-hud">' + (test ? '<span class="trk-pts">正解 <b id="tkScore">0</b>問</span>' : '<span class="trk-lives" id="tkLives" aria-label="のこりライフ"></span><span class="trk-pts"><b id="tkScore">0</b>点</span>') + '<span class="trk-combo" id="tkCombo"></span><button type="button" class="trk-hbtn" id="tkSnd" aria-pressed="' + (muted() ? 'false' : 'true') + '">' + (muted() ? '音なし' : '音あり') + '</button>' + fs + '<button type="button" class="trk-hbtn" id="tkQuit">やめる</button></div>' +
      '<div class="trk-prog"><span class="trk-prog-t"><b id="tkNo">1</b> / <span id="tkGoal">' + g.goal + '</span>問<small>(' + goalTxt + ')</small></span><span class="trk-bar' + (g.mode === 'game' && g.goal === GOAL ? ' stg' : '') + '"><i id="tkProg"></i></span><span class="trk-flag" aria-hidden="true">GOAL</span></div>' +
      '<div class="trk-time"><span class="trk-sec" aria-label="残り時間">残り <b id="tkSec">0</b> 秒</span><span class="trk-bar trk-tbar"><i id="tkTime"></i></span><em class="trk-stg" id="tkStg"></em></div>' +
      '<section class="trk-q"><p class="trk-kind" id="tkKind"></p><p class="trk-text" id="tkText" aria-live="polite"></p></section>' +
      '<div class="trk-ab" id="tkAb">' + btnsHTML() + '</div>' +
      (test ? '<button type="button" class="trk-idk" id="tkIdk">わからない(答えを見る)</button>' : '') +
      '</div>' +
      '<p class="trk-mark" id="tkMark" aria-hidden="true"></p>' +
      '<div class="trk-fb" id="tkFb" aria-live="polite"></div></div>';
  }

  /* ---------- セミ3Dの絵(キャンバス) ----------
   * 線路の上の位置 s(0 = 出発、F = 分かれ道、F+L = ゲート)。カメラはトロッコの少し後ろから前を見る。
   * 世界の座標 (x: 左右, z: 奥行き) を、遠いものほど小さく・地平線に近く描く。
   * 線路は g.lanes(ゲートでの左右の位置)の本数だけ分かれる。 */
  var F = 36, L = 16, GAUGE = 0.75, BACK = 7.5, CAMH = 3.6;
  var cv = null, c2 = null, vw = 0, vh = 0, fl = 0, hy = 0, camX = 0, camZ = 0;
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function px(s, o) { return s <= F ? 0 : o * ease((s - F) / L); }
  function pj(x, z, y) { var d = z - camZ; if (d < 0.7) return null; var k = fl / d; return [vw / 2 + (x - camX) * k, hy + (CAMH - (y || 0)) * k, k]; }
  function size() {
    if (!cv) return;
    var r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    vw = Math.max(200, r.width); vh = Math.max(200, r.height);
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);
    var top = document.querySelector('.trk-top'), tr = top ? top.getBoundingClientRect() : null, th = tr ? tr.height : vh * 0.4;
    if (tr && tr.right <= r.left + 2) th = vh * 0.14;   // 横ならび(スマホの横向き):パネルが絵に重ならない
    // 地平線は、上の問題パネルのすぐ下あたりに置く(パネルが大きいときも、線路が見えるように)
    hy = Math.min(vh * 0.7, th + (vh - th) * 0.16);
    fl = Math.min((vh - hy) * 1.75, vw * (g && g.k === 4 ? 1.35 : g && g.k === 3 ? 1.6 : 1.9));
  }
  var BED = '#cbbfa9', TIE = '#86663f';
  function quad(a, b, c, d, col) { if (!a || !b || !c || !d) return; c2.fillStyle = col; c2.beginPath(); c2.moveTo(a[0], a[1]); c2.lineTo(b[0], b[1]); c2.lineTo(c[0], c[1]); c2.lineTo(d[0], d[1]); c2.closePath(); c2.fill(); }
  function rrect(x, y, w, hh, r, col) { c2.fillStyle = col; c2.beginPath(); c2.moveTo(x + r, y); c2.lineTo(x + w - r, y); c2.quadraticCurveTo(x + w, y, x + w, y + r); c2.lineTo(x + w, y + hh - r); c2.quadraticCurveTo(x + w, y + hh, x + w - r, y + hh); c2.lineTo(x + r, y + hh); c2.quadraticCurveTo(x, y + hh, x, y + hh - r); c2.lineTo(x, y + r); c2.quadraticCurveTo(x, y, x + r, y); c2.closePath(); c2.fill(); }
  function bed(from, to, o) {
    for (var s = to; s > Math.max(from, camZ + 0.8); s -= 1) { var x0 = px(s, o), x1 = px(s - 1, o); quad(pj(x0 - 1.7, s), pj(x0 + 1.7, s), pj(x1 + 1.7, s - 1), pj(x1 - 1.7, s - 1), BED); }
  }
  function ties(from, to, o) {
    for (var s = Math.floor(to / 2) * 2; s >= from; s -= 2) {
      if (s - camZ < 0.8) break;
      var x = px(s, o);
      quad(pj(x - 1.25, s), pj(x + 1.25, s), pj(x + 1.25, s + 0.42), pj(x - 1.25, s + 0.42), TIE);
    }
  }
  function rails(from, to, o, col) {
    [-GAUGE, GAUGE].forEach(function (d) {
      var prev = null;
      for (var s = Math.max(from, camZ + 0.8); s <= to + 0.01; s += 1) {
        var p = pj(px(s, o) + d, s, 0.12);
        if (p && prev) { c2.strokeStyle = col; c2.lineWidth = Math.max(1.2, 0.13 * (p[2] + prev[2]) / 2); c2.lineCap = 'round'; c2.beginPath(); c2.moveTo(prev[0], prev[1]); c2.lineTo(p[0], p[1]); c2.stroke(); }
        prev = p;
      }
    });
  }
  // 分かれ道の先のゲート:A〜D の色の看板。選んだゲートは光り、答えが出たら正解は緑・まちがいは赤
  function gate(i) {
    var z = F + L, x = g.lanes[i], hw = g.k >= 3 ? 1.7 : 1.9, a = pj(x - hw, z), b = pj(x + hw, z), ta = pj(x - hw, z, 3.6), tb = pj(x + hw, z, 3.6);
    if (!a || !b || !ta || !tb) return;
    var k = a[2], shown = g.phase === 'show' || g.phase === 'end';
    var st = shown ? (i === g.okLane ? 'ok' : (i === g.side ? 'ng' : 'dim')) : (i === g.side ? 'sel' : '');
    var col = st === 'ok' ? '#16a34a' : st === 'ng' ? '#dc2626' : LANE_C[i];
    c2.globalAlpha = st === 'dim' ? 0.45 : 1;
    c2.strokeStyle = '#3f3a36'; c2.lineWidth = Math.max(2, 0.22 * k); c2.lineCap = 'butt';
    c2.beginPath(); c2.moveTo(a[0], a[1]); c2.lineTo(ta[0], ta[1]); c2.moveTo(b[0], b[1]); c2.lineTo(tb[0], tb[1]); c2.stroke();
    var bw = tb[0] - ta[0] + 0.5 * k, bh = 1.55 * k, bx = ta[0] - 0.25 * k, by = ta[1] - bh * 0.3, cx = bx + bw / 2, cy = by + bh / 2;
    if (st === 'sel' || st === 'ok') { var gl = c2.createRadialGradient(cx, cy, 0, cx, cy, bw); gl.addColorStop(0, 'rgba(255,250,220,.75)'); gl.addColorStop(1, 'rgba(255,250,220,0)'); c2.fillStyle = gl; c2.fillRect(cx - bw, cy - bw, bw * 2, bw * 2); }
    rrect(bx, by, bw, bh, Math.min(bh, bw) * 0.18, col);
    c2.strokeStyle = 'rgba(255,255,255,.9)'; c2.lineWidth = Math.max(1, 0.07 * k); c2.stroke();
    c2.fillStyle = '#fff'; c2.font = '800 ' + Math.max(10, bh * 0.72) + 'px sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
    c2.fillText('ABCD'[i], cx, cy + 1);
    c2.globalAlpha = 1;
  }
  // 木:ステージに合わせて、針葉樹・サボテン・雪の木・夜の木
  function tree(x, z, kind) {
    var b = pj(x, z), t = pj(x, z, 3.4); if (!b || !t) return;
    var k = b[2];
    if (kind === 'cactus') {
      c2.fillStyle = '#4f8a3c'; rrect(b[0] - 0.22 * k, t[1] + 0.6 * k, 0.44 * k, b[1] - t[1] - 0.6 * k, 0.2 * k, '#4f8a3c');
      rrect(b[0] - 0.75 * k, b[1] - 2.1 * k, 0.3 * k, 0.9 * k, 0.15 * k, '#4f8a3c'); rrect(b[0] - 0.75 * k, b[1] - 1.45 * k, 0.6 * k, 0.26 * k, 0.12 * k, '#4f8a3c');
      rrect(b[0] + 0.45 * k, b[1] - 2.5 * k, 0.3 * k, 1.1 * k, 0.15 * k, '#4f8a3c'); rrect(b[0] + 0.15 * k, b[1] - 1.65 * k, 0.6 * k, 0.26 * k, 0.12 * k, '#4f8a3c');
      return;
    }
    var c1 = kind === 'night' ? '#173a37' : '#2f8f5b', cc2 = kind === 'night' ? '#1f4d47' : '#3aa66c';
    c2.fillStyle = kind === 'night' ? '#2a2018' : '#6b4f35'; c2.fillRect(b[0] - 0.12 * k, b[1] - 0.9 * k, 0.24 * k, 0.9 * k);
    c2.fillStyle = c1; c2.beginPath(); c2.moveTo(b[0] - 1.1 * k, b[1] - 0.7 * k); c2.lineTo(b[0] + 1.1 * k, b[1] - 0.7 * k); c2.lineTo(t[0], t[1]); c2.closePath(); c2.fill();
    c2.fillStyle = cc2; c2.beginPath(); c2.moveTo(b[0] - 0.8 * k, b[1] - 1.7 * k); c2.lineTo(b[0] + 0.8 * k, b[1] - 1.7 * k); c2.lineTo(t[0], t[1] - 0.5 * k); c2.closePath(); c2.fill();
    if (kind === 'snow') { c2.fillStyle = '#f8fbff'; c2.beginPath(); c2.moveTo(b[0] - 0.5 * k, b[1] - 2.3 * k); c2.lineTo(b[0] + 0.5 * k, b[1] - 2.3 * k); c2.lineTo(t[0], t[1] - 0.5 * k); c2.closePath(); c2.fill(); c2.fillRect(b[0] - 1.1 * k, b[1] - 0.78 * k, 2.2 * k, 0.12 * k); }
  }
  // 線路わきの電柱(手前を流れていくので、スピード感が出る)
  function pole(x, z, zn) {
    var b = pj(x, z), t = pj(x, z, 4.4); if (!b || !t) return null;
    var k = b[2];
    c2.strokeStyle = '#4a3a2c'; c2.lineWidth = Math.max(1.5, 0.16 * k); c2.beginPath(); c2.moveTo(b[0], b[1]); c2.lineTo(t[0], t[1]); c2.stroke();
    c2.lineWidth = Math.max(1, 0.1 * k); c2.beginPath(); c2.moveTo(t[0] - 0.6 * k, t[1] + 0.3 * k); c2.lineTo(t[0] + 0.6 * k, t[1] + 0.3 * k); c2.stroke();
    var n = zn ? pj(x, zn, 4.1) : null;
    if (n) { c2.strokeStyle = 'rgba(30,30,30,.45)'; c2.lineWidth = 1; c2.beginPath(); c2.moveTo(t[0] - 0.5 * k, t[1] + 0.3 * k); c2.quadraticCurveTo((t[0] + n[0]) / 2, (t[1] + n[1]) / 2 + 0.4 * k, n[0], n[1]); c2.stroke(); }
    return t;
  }
  // ピンポ(トロッコに乗って、こちらを見ている)。正解でにっこり・まちがいで困り顔
  function owl(cx, cy, k, now) {
    var r = 0.5 * k, mood = g.phase === 'show' || g.phase === 'end' ? (g.lastOk ? 'happy' : 'sad') : 'normal', blink = mood === 'normal' && (now % 3200) < 120;
    c2.fillStyle = '#0f6b64';
    c2.beginPath(); c2.moveTo(cx - r * 0.9, cy - r * 0.4); c2.lineTo(cx - r * 0.78, cy - r * 1.35); c2.lineTo(cx - r * 0.25, cy - r * 0.78); c2.closePath(); c2.fill();
    c2.beginPath(); c2.moveTo(cx + r * 0.9, cy - r * 0.4); c2.lineTo(cx + r * 0.78, cy - r * 1.35); c2.lineTo(cx + r * 0.25, cy - r * 0.78); c2.closePath(); c2.fill();
    c2.fillStyle = '#1f9a8e'; c2.beginPath(); c2.ellipse(cx, cy + r * 0.7, r * 1.05, r * 0.85, 0, 0, 6.3); c2.fill();
    c2.fillStyle = '#178a7e'; c2.beginPath(); c2.ellipse(cx, cy, r * 1.1, r * 0.88, 0, 0, 6.3); c2.fill();
    c2.fillStyle = '#d9f0ea'; c2.beginPath(); c2.ellipse(cx, cy + r * 0.06, r * 0.88, r * 0.66, 0, 0, 6.3); c2.fill();
    var ex = r * 0.4, ey = cy + r * 0.02, er = r * 0.3;
    [-1, 1].forEach(function (sd) {
      var X = cx + sd * ex;
      c2.strokeStyle = '#1d1f24'; c2.lineWidth = Math.max(1.2, r * 0.1); c2.lineCap = 'round';
      if (mood === 'happy') { c2.beginPath(); c2.arc(X, ey + er * 0.35, er * 0.72, Math.PI * 1.15, Math.PI * 1.85); c2.stroke(); return; }
      if (blink) { c2.beginPath(); c2.moveTo(X - er * 0.7, ey); c2.lineTo(X + er * 0.7, ey); c2.stroke(); return; }
      c2.fillStyle = '#d4a646'; c2.beginPath(); c2.arc(X, ey, er, 0, 6.3); c2.fill();
      c2.fillStyle = '#e0782a'; c2.beginPath(); c2.arc(X, ey, er * 0.74, 0, 6.3); c2.fill();
      c2.fillStyle = '#050608'; c2.beginPath(); c2.arc(X, ey, er * (mood === 'sad' ? 0.32 : 0.46), 0, 6.3); c2.fill();
      c2.fillStyle = '#fff'; c2.beginPath(); c2.arc(X + er * 0.22, ey - er * 0.24, er * 0.15, 0, 6.3); c2.fill();
    });
    if (mood === 'sad') { c2.strokeStyle = '#0b3f3d'; c2.lineWidth = Math.max(1, r * 0.08); c2.beginPath(); c2.moveTo(cx - ex - er, ey - er * 1.45); c2.lineTo(cx - ex + er * 0.5, ey - er * 1.05); c2.moveTo(cx + ex + er, ey - er * 1.45); c2.lineTo(cx + ex - er * 0.5, ey - er * 1.05); c2.stroke(); }
    c2.fillStyle = '#1d1f24'; c2.beginPath(); c2.moveTo(cx - r * 0.11, cy + r * 0.3); c2.lineTo(cx + r * 0.11, cy + r * 0.3); c2.lineTo(cx, cy + r * 0.52); c2.closePath(); c2.fill();
  }
  // トロッコ(木の箱+金属の帯)。正解で跳ねる・まちがいでぐらつく・脱線でたおれる
  function cart(now, o) {
    var x = px(g.s, o), p = pj(x, g.s); if (!p) return;
    var k = p[2], lean = Math.max(-0.35, Math.min(0.35, (px(g.s + 1.5, o) - px(g.s - 1.5, o)) * 0.05)), bob = g.phase === 'show' || g.phase === 'end' ? 0 : Math.sin(now / 70) * 0.012 * k;
    var hop = g.spark ? Math.max(0, Math.sin(Math.min(1, (now - g.spark) / 520) * Math.PI)) : 0;
    var wob = g.wob ? Math.max(0, 1 - (now - g.wob) / 650) : 0, rot = lean + Math.sin(now / 38) * 0.13 * wob, dx = 0, dy = 0;
    if (g.derail) { var t = Math.min(1, (now - g.derail) / 800); rot += t * 0.9; dx = t * 1.3 * k; dy = t * t * 0.45 * k; }
    c2.save(); c2.translate(p[0] + dx, p[1] + bob + dy); c2.rotate(rot);
    c2.fillStyle = 'rgba(0,0,0,.25)'; c2.beginPath(); c2.ellipse(0, 0.02 * k, 1.1 * k, 0.17 * k, 0, 0, 6.3); c2.fill();
    c2.fillStyle = '#1f1f23'; [-1, 1].forEach(function (sd) { c2.beginPath(); c2.ellipse(sd * GAUGE * k, -0.22 * k, 0.17 * k, 0.24 * k, 0, 0, 6.3); c2.fill(); });
    owl(0, -1.62 * k - hop * 0.6 * k, k, now);
    var top = -1.36 * k, bot = -0.3 * k;
    c2.fillStyle = '#9a6a3c'; c2.beginPath(); c2.moveTo(-0.98 * k, top); c2.lineTo(0.98 * k, top); c2.lineTo(0.82 * k, bot); c2.lineTo(-0.82 * k, bot); c2.closePath(); c2.fill();
    c2.strokeStyle = 'rgba(60,35,15,.5)'; c2.lineWidth = Math.max(1, 0.035 * k);
    for (var j = 1; j < 4; j++) { var yy = top + (bot - top) * j / 4, xw = 0.98 - 0.16 * j / 4; c2.beginPath(); c2.moveTo(-xw * k, yy); c2.lineTo(xw * k, yy); c2.stroke(); }
    c2.fillStyle = g.fever ? '#e8c35a' : '#4b5563';
    c2.fillRect(-0.62 * k, top, 0.14 * k, bot - top); c2.fillRect(0.48 * k, top, 0.14 * k, bot - top);
    c2.fillRect(-1.03 * k, top - 0.1 * k, 2.06 * k, 0.16 * k);
    c2.fillStyle = 'rgba(255,255,255,.45)'; [-0.55, 0.55].forEach(function (sx) { [top + 0.2 * k, bot - 0.2 * k].forEach(function (sy) { c2.beginPath(); c2.arc(sx * k, sy, 0.035 * k, 0, 6.3); c2.fill(); }); });
    c2.restore();
    if (wob > 0.2 || g.derail) { // まちがえたときの、土けむり
      var dt = g.derail ? Math.min(1, (now - g.derail) / 900) : 1 - wob;
      for (var q = 0; q < 6; q++) { c2.fillStyle = 'rgba(120,110,100,' + (0.35 * (1 - dt)).toFixed(2) + ')'; c2.beginPath(); c2.arc(p[0] + (q - 2.5) * 0.45 * k, p[1] - 0.1 * k - dt * 0.5 * k * (q % 2 + 1), (0.25 + dt * 0.45) * k, 0, 6.3); c2.fill(); }
    }
  }
  // 正解したときの、きらきら(トロッコのまわりから星がはじける)
  function sparks(now, o) {
    if (!g.spark) return;
    var t = (now - g.spark) / 700; if (t >= 1) return;
    var p = pj(px(g.s, o), g.s, 1.2); if (!p) return;
    var n = g.fever ? 18 : 12;
    for (var i = 0; i < n; i++) {
      var a = i / n * 6.283 + 0.4, r = (0.6 + 2.6 * t) * p[2] * (0.7 + (i % 3) * 0.2), x = p[0] + Math.cos(a) * r, y = p[1] + Math.sin(a) * r * 0.8 - t * p[2] * 0.6, sz = (1 - t) * p[2] * 0.22;
      c2.fillStyle = i % 2 ? '#fbbf24' : '#ffffff'; c2.globalAlpha = 1 - t;
      c2.beginPath(); c2.moveTo(x, y - sz); c2.lineTo(x + sz * 0.35, y - sz * 0.35); c2.lineTo(x + sz, y); c2.lineTo(x + sz * 0.35, y + sz * 0.35); c2.lineTo(x, y + sz); c2.lineTo(x - sz * 0.35, y + sz * 0.35); c2.lineTo(x - sz, y); c2.lineTo(x - sz * 0.35, y - sz * 0.35); c2.closePath(); c2.fill();
    }
    c2.globalAlpha = 1;
  }
  // 得点などの文字が、トロッコの上にふわっと出る
  function pops(now, o) {
    if (!g.pops || !g.pops.length) return;
    g.pops = g.pops.filter(function (q) { return now - q.t < 1100; });
    var p = pj(px(g.s, o), g.s, 2.6);
    g.pops.forEach(function (q, i) {
      var t = Math.max(0, (now - q.t) / 1100), x = p ? p[0] : vw / 2, y = (p ? p[1] : vh * 0.6) - t * 50 - i * 34;
      c2.globalAlpha = Math.max(0, 1 - t * t); c2.font = '800 ' + (q.big ? 30 : 22) + 'px sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.lineJoin = 'round'; c2.lineWidth = 5; c2.strokeStyle = 'rgba(15,23,42,.7)'; c2.strokeText(q.text, x, y); c2.fillStyle = q.c || '#fff'; c2.fillText(q.text, x, y);
    });
    c2.globalAlpha = 1;
  }
  // ゴールの紙ふぶき
  function confetti(now) {
    if (!g.conf) return;
    var t = (now - g.conf) / 1000;
    for (var i = 0; i < 60; i++) {
      var x = (Math.sin(i * 12.9898) * 0.5 + 0.5) * vw + Math.sin(t * 3 + i) * 18, y = -20 + ((t * (160 + (i % 7) * 30) + (i * 53) % 200) % (vh + 40));
      c2.save(); c2.translate(x, y); c2.rotate(t * 4 + i); c2.fillStyle = LANE_C[i % 4]; c2.fillRect(-4, -2.5, 8, 5); c2.restore();
    }
  }
  function draw(now) {
    if (!c2) return;
    var th = STAGES[g.stg || 0], o = g.side >= 0 ? g.lanes[g.side] : 0, i, z, far = F + L + 14;
    var show = g.side >= 0 ? [g.side] : g.lanes.map(function (_, k) { return k; });   // 選んだあとは、その線路だけを描く
    BED = th.bed; TIE = th.tie;
    camZ = g.s - BACK; camX = px(g.s - BACK * 0.18, o);
    var sky = c2.createLinearGradient(0, 0, 0, hy); sky.addColorStop(0, th.sky[0]); sky.addColorStop(1, th.sky[1]);
    c2.fillStyle = sky; c2.fillRect(0, 0, vw, hy + 1);
    if (th.stars) for (i = 0; i < 80; i++) { var sx = (Math.sin(i * 91.7) * 0.5 + 0.5) * vw, sy = (Math.sin(i * 37.3) * 0.5 + 0.5) * hy * 0.92, tw = 0.5 + 0.5 * Math.sin(now / 380 + i * 1.7); c2.fillStyle = 'rgba(255,255,255,' + (0.3 + 0.65 * tw).toFixed(2) + ')'; c2.fillRect(sx, sy, i % 9 ? 1.5 : 2.5, i % 9 ? 1.5 : 2.5); }
    var sc = th.sun || th.moon;
    if (sc) {
      var sxp = vw * 0.8, syp = hy * 0.32, sr = Math.max(14, Math.min(vw, vh) * 0.05), glow = c2.createRadialGradient(sxp, syp, sr * 0.5, sxp, syp, sr * 3.2);
      glow.addColorStop(0, sc); glow.addColorStop(1, 'rgba(255,255,255,0)'); c2.globalAlpha = 0.45; c2.fillStyle = glow; c2.fillRect(sxp - sr * 3.2, syp - sr * 3.2, sr * 6.4, sr * 6.4); c2.globalAlpha = 1;
      c2.fillStyle = sc; c2.beginPath(); c2.arc(sxp, syp, sr, 0, 6.3); c2.fill();
      if (th.moon) { c2.fillStyle = 'rgba(180,175,150,.45)'; c2.beginPath(); c2.arc(sxp - sr * 0.3, syp - sr * 0.2, sr * 0.22, 0, 6.3); c2.arc(sxp + sr * 0.35, syp + sr * 0.3, sr * 0.15, 0, 6.3); c2.fill(); }
    }
    if (th.cloud) { c2.fillStyle = th.cloud; for (i = 0; i < 4; i++) { var cx0 = ((i * 0.31 + now / 90000 * (1 + i * 0.3)) % 1.3 - 0.15) * vw, cy0 = hy * (0.2 + (i % 3) * 0.2), cw = vh * (0.07 + (i % 2) * 0.03); c2.beginPath(); c2.ellipse(cx0, cy0, cw * 1.6, cw * 0.5, 0, 0, 6.3); c2.ellipse(cx0 + cw * 0.8, cy0 - cw * 0.3, cw, cw * 0.5, 0, 0, 6.3); c2.fill(); } }
    // 遠くの山(2層)
    var u = vh / 700, pk = [];
    c2.fillStyle = th.far; c2.beginPath(); c2.moveTo(0, hy);
    for (i = 0; i <= 10; i++) { var yy = hy - (36 + 58 * Math.abs(Math.sin(i * 2.3 + 1.1))) * u; pk.push([i / 10 * vw, yy]); c2.lineTo(i / 10 * vw, yy); }
    c2.lineTo(vw, hy); c2.closePath(); c2.fill();
    if (th.snow || th.tree === 'pine') { c2.fillStyle = 'rgba(255,255,255,.9)'; pk.forEach(function (q, n) { if (n && n < pk.length - 1 && q[1] < pk[n - 1][1] && q[1] < pk[n + 1][1] && hy - q[1] > 60 * u) { c2.beginPath(); c2.moveTo(q[0], q[1]); c2.lineTo(q[0] + 14 * u, q[1] + 12 * u); c2.lineTo(q[0] - 14 * u, q[1] + 12 * u); c2.closePath(); c2.fill(); } }); }
    c2.fillStyle = th.hill; c2.beginPath(); c2.moveTo(0, hy);
    for (i = 0; i <= 12; i++) c2.lineTo(i / 12 * vw, hy - (18 + 26 * Math.abs(Math.sin(i * 1.7 + 0.6))) * u);
    c2.lineTo(vw, hy); c2.closePath(); c2.fill();
    var gr = c2.createLinearGradient(0, hy, 0, vh); gr.addColorStop(0, th.ground[0]); gr.addColorStop(1, th.ground[1]);
    c2.fillStyle = gr; c2.fillRect(0, hy, vw, vh - hy);
    show.forEach(function (k) { bed(F, far, g.lanes[k]); }); bed(0, F, 0);
    var edge = Math.abs(g.lanes[0]) + 5;
    for (z = Math.floor((camZ + 70) / 7) * 7; z > camZ + 1; z -= 7) { var hsh = Math.abs(Math.sin(z * 12.9898)) * 5; tree(-edge - 1 - hsh, z, th.tree); tree(edge + 1 + hsh, z + 3, th.tree); }
    for (z = Math.floor((camZ + 60) / 10) * 10; z > camZ + 1; z -= 10) pole(-edge + 1.6, z, z + 10);
    var railC = g.fever ? '#d4a646' : '#52525b';
    show.forEach(function (k) { ties(F, far, g.lanes[k]); rails(F, far, g.lanes[k], railC); });
    ties(camZ, F, 0); rails(camZ, F, 0, railC);
    if (g.side >= 0) rails(Math.max(camZ, g.s), F + L, o, g.fever ? '#f6d06a' : LANE_C[g.side]);
    show.forEach(gate);
    // スピード線(選んで走りだしたとき・フィーバー中)
    var spd = g.phase === 'go' ? 1 : g.fever && g.phase === 'run' ? 0.5 : 0;
    if (spd) {
      c2.strokeStyle = g.fever ? 'rgba(255,224,130,' + (0.55 * spd) + ')' : 'rgba(255,255,255,' + (0.5 * spd) + ')'; c2.lineWidth = 2; c2.lineCap = 'round';
      var R = Math.max(vw, vh);
      for (i = 0; i < 18; i++) { var ang = i / 18 * 6.283 + 0.17, ph = ((now / 3 + i * 137) % 400) / 400, r0 = R * (0.3 + ph * 0.5), r1 = r0 + R * 0.1; if (Math.sin(ang) < -0.35) continue; c2.beginPath(); c2.moveTo(vw / 2 + Math.cos(ang) * r0, hy + Math.sin(ang) * r0 * 0.7); c2.lineTo(vw / 2 + Math.cos(ang) * r1, hy + Math.sin(ang) * r1 * 0.7); c2.stroke(); }
    }
    cart(now, o);
    sparks(now, o);
    if (th.snow) { c2.fillStyle = 'rgba(255,255,255,.9)'; for (i = 0; i < 60; i++) { var fx = ((Math.sin(i * 12.3) * 0.5 + 0.5) * vw + Math.sin(now / 900 + i) * 20 + vw) % vw, fy = ((Math.sin(i * 7.7) * 0.5 + 0.5) * vh + now / (10 + (i % 5) * 4)) % vh; c2.beginPath(); c2.arc(fx, fy, 1 + (i % 3) * 0.8, 0, 6.3); c2.fill(); } }
    pops(now, o);
    confetti(now);
    if (g.fever) { var vg = c2.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.35, vw / 2, vh / 2, Math.max(vw, vh) * 0.75); vg.addColorStop(0, 'rgba(255,200,60,0)'); vg.addColorStop(1, 'rgba(255,190,40,.28)'); c2.fillStyle = vg; c2.fillRect(0, 0, vw, vh); }
    // ステージが変わるとき:トンネルをぬける
    if (g.tun) { var tt = (now - g.tun) / 1000; if (tt >= 1) g.tun = 0; else { var Rt = Math.max(vw, vh) * (0.05 + tt * tt * 1.2), tg = c2.createRadialGradient(vw / 2, hy, Rt * 0.8, vw / 2, hy, Rt); tg.addColorStop(0, 'rgba(8,8,12,0)'); tg.addColorStop(1, 'rgba(8,8,12,1)'); c2.fillStyle = tg; c2.fillRect(0, 0, vw, vh); } }
    if (g.fade > 0) { c2.fillStyle = 'rgba(255,255,255,' + g.fade.toFixed(2) + ')'; c2.fillRect(0, 0, vw, vh); }
  }

  /* ---------- 進行 ---------- */
  function lanesFor(k) { return k === 4 ? [-7.8, -2.6, 2.6, 7.8] : k === 3 ? [-6.5, 0, 6.5] : [-6, 6]; }
  // only = まちがえた問題だけを出すとき、その問題のリスト(このときは、ベスト記録を書きかえない)
  function start(course, only) {
    var qs = shuffle(only ? only.slice() : pool(course));
    if (!only && qs.length < 4) { ctx.toast('この教科書は、出せる問題がまだありません'); return; }
    if (!qs.length) return;
    qs.forEach(function (q) { q.opts = [q.ok, q.ng]; });
    g = { mode: 'game', k: 2, lanes: lanesFor(2), goal: only ? qs.length : GOAL, review: !!only, course: course, qs: qs, i: -1, n: 0, score: 0, combo: 0, maxCombo: 0, okN: 0, lives: LIVES, miss: [], phase: 'idle', s: 0, side: -1, fade: 0 };
    last = null;
    ctx.render();
  }
  // 単元クリアテスト(4択)。ids は問題のID。記録と合否は ctx.test が受け持つ
  function startTest(ids, title, pass) {
    var qs = ids.map(function (id) { var q = WPS.Q(id); return q ? { id: id, t: q.text, ok: String(q.answer), opts: q.choices.slice(0, 4).map(String), exp: q.exp || '', lv: q.level || 2 } : null; }).filter(Boolean);
    if (!qs.length) return false;
    g = { mode: 'test', k: 4, lanes: lanesFor(4), goal: qs.length, pass: pass, title: title, qs: qs, i: -1, n: 0, score: 0, combo: 0, maxCombo: 0, okN: 0, lives: 1, miss: [], phase: 'idle', s: 0, side: -1, fade: 0 };
    last = null;
    return true;
  }
  // ほかの画面(単語帳の4択テストなど)が問題を出し、記録も受け持つ形。drv = { title, total(), q(), limit(), shown(), answer(lane, timeout), more(), done(), quit(silent) }
  function startDrive(drv) {
    g = { mode: 'drv', drv: drv, k: 4, lanes: lanesFor(4), goal: drv.total(), qs: [], i: -1, n: 0, score: 0, combo: 0, maxCombo: 0, okN: 0, lives: 1, miss: [], phase: 'idle', s: 0, side: -1, fade: 0 };
    last = null;
    return true;
  }
  function el(id) { return document.getElementById(id); }
  function btns() { return [].slice.call(document.querySelectorAll('#tkGame .trk-btn')); }
  function hud() {
    if (g.mode === 'game') { var l = '', i; for (i = 0; i < LIVES; i++) l += '<i class="' + (i < g.lives ? 'on' : '') + (i === g.lives && g.justLost ? ' lost' : '') + '">' + HEART + '</i>'; el('tkLives').innerHTML = l; }
    el('tkScore').textContent = g.mode !== 'game' ? g.okN : g.score;
    var gl = el('tkGoal'); if (gl) gl.textContent = g.goal;
    el('tkCombo').innerHTML = g.combo >= 2 ? '<b>' + g.combo + '</b>連続' : '';
    var sg = el('tkStg'); if (sg) { sg.textContent = g.fever ? 'FEVER 得点×2' : 'ステージ' + ((g.stg || 0) + 1) + ' ' + STAGES[g.stg || 0].name; sg.classList.toggle('fv', !!g.fever); }
    var gm = el('tkGame'); if (gm) gm.classList.toggle('fever', !!g.fever);
    el('tkNo').textContent = Math.min(g.goal, g.n);
    el('tkProg').style.width = Math.round((g.n - (g.phase === 'run' || g.phase === 'go' ? 1 : 0)) / g.goal * 100) + '%';
  }
  function clock(left) {
    var sec = el('tkSec'), bar = el('tkTime'); if (!sec) return;
    left = Math.max(0, left);
    var sc = Math.ceil(left / 1000);
    sec.textContent = sc;
    if (g.phase === 'run' && sc <= 3 && sc >= 1 && sc !== g.tickS && left < g.limit) { g.tickS = sc; sfx('tick'); }
    bar.style.width = (left / g.limit * 100).toFixed(1) + '%';
    var low = left <= (g.mode === 'test' ? 5000 : 3000) && left < g.limit; sec.parentNode.classList.toggle('low', low); bar.classList.toggle('low', low); bar.classList.toggle('mid', !low && left < g.limit * 0.5);
  }
  function next() {
    if (!g) return;
    g.i++; g.n++;
    var q, opts;
    if (g.drv) { q = g.drv.q(); opts = q.opts; g.okLane = q.okIdx; g.goal = g.drv.total(); }
    else {
      if (g.i >= g.qs.length) { g.qs = shuffle(g.qs); g.i = 0; }
      q = g.qs[g.i]; opts = shuffle(q.opts.slice()); g.okLane = opts.indexOf(q.ok);
    }
    g.q = q; g.opts = opts;
    setLanes(opts.length);
    var si = stageIdx(g.n), newStg = g.n > 1 && si !== g.stg; g.stg = si; g.justLost = false; g.spark = 0; g.wob = 0; g.pops = [];
    if (newStg) { g.tun = performance.now(); sfx('stage'); }
    g.side = -1; g.phase = 'run'; g.s = 0; g.fade = g.n > 1 && !newStg ? 1 : 0; g.t0 = performance.now() + (g.n === 1 ? READY_MS : newStg ? 1000 : 0);   // 1問目と、ステージが変わったときは、合図のあとで時計が動きだす
    g.limit = (g.drv ? g.drv.limit() : g.mode === 'test' ? (T_TEST[q.lv] || 30) + (q.t.length > 80 ? 10 : 0) : Math.max(T_MIN, T_START - Math.floor(g.okN / 5))) * 1000;
    el('tkKind').textContent = q.kind || (q.word ? '意味はどっち?' : (g.n === g.goal ? 'さいごの問題' : ''));
    var tx = el('tkText'); tx.textContent = q.t; tx.className = 'trk-text' + (q.word ? ' word' : '') + (q.t.length > 60 ? ' long' : '');
    var longOpt = opts.some(function (o) { return o.length > 14; });
    btns().forEach(function (b, k) { b.querySelector('span').textContent = opts[k]; b.className = 'trk-btn' + (longOpt ? ' sm' : ''); b.disabled = false; });
    var m = el('tkMark'); m.textContent = ''; m.className = 'trk-mark'; el('tkFb').textContent = ''; el('tkFb').className = 'trk-fb';
    var ik = el('tkIdk'); if (ik) ik.hidden = false;
    g.wait = null; g.tickS = -1;
    if (g.n === 1 || newStg) {
      var n0 = g.n; m.textContent = (g.mode === 'game' ? 'ステージ' + (si + 1) + '\n' + STAGES[si].name : '') + (g.n === 1 ? (g.mode === 'game' ? '\n' : '') + 'スタート!' : ''); m.className = 'trk-mark stage';
      setTimeout(function () { var x = el('tkMark'); if (g && x && g.n === n0 && g.phase === 'run') { x.textContent = ''; x.className = 'trk-mark'; } }, g.n === 1 ? READY_MS : 1000);
    }
    hud(); clock(g.limit); size(); loop();
    if (g.drv && g.drv.shown) g.drv.shown();
  }
  function choose(lane) {
    if (!g || g.phase !== 'run' || !(lane >= 0 && lane < g.k)) return;
    var now = performance.now();
    g.side = lane; g.phase = 'go'; g.t1 = now; g.s1 = g.s;
    g.left = Math.min(g.limit, g.limit - (now - g.t0));
    sfx('pick'); var ik = el('tkIdk'); if (ik) ik.hidden = true;
    btns().forEach(function (b, k) { b.disabled = true; if (k === lane) b.classList.add('sel'); });
  }
  function loop() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function step(now) {
      if (!g || !el('tkGame')) return;                      // ほかの画面に移ったら止める
      if (g.fade > 0) g.fade = Math.max(0, g.fade - 0.06);
      if (cv && (Math.abs(cv.clientWidth - vw) > 1 || Math.abs(cv.clientHeight - vh) > 1)) size();   // 画面の大きさが変わったら、絵を合わせ直す
      if (g.phase === 'run') {
        var e = Math.max(0, now - g.t0);
        g.s = Math.min(F - 1.5, e / g.limit * (F - 1.5));    // 制限時間ちょうどで、分かれ道の手前に着く
        clock(g.limit - e);
        if (e >= g.limit) { draw(now); judge(false, true); }
      } else if (g.phase === 'go') {
        var t = Math.min(1, (now - g.t1) / GO_MS);           // 選んだら、ゲートの手前まで一気に走る
        g.s = g.s1 + (F + L - 9 - g.s1) * (t * t * (3 - 2 * t));
        if (t >= 1) { draw(now); judge(g.side === g.okLane, false); }
      }
      if (!g) return;
      draw(now);
      raf = requestAnimationFrame(step);                     // 判定を見せているあいだも、絵は描きつづける
    });
  }
  function judge(ok, timeout, idk) {
    var q = g.q, test = g.mode !== 'game'; g.phase = 'show';
    btns().forEach(function (b, k) { b.disabled = true; if (k === g.okLane) b.classList.add('ok'); else if (k === g.side) b.classList.add('ng'); });
    var mark = el('tkMark'), fb = el('tkFb'), ik = el('tkIdk'); if (ik) ik.hidden = true;
    if (g.mode === 'test' && ctx.test) ctx.test.answer(q.id, g.side >= 0 ? g.opts[g.side] : null);
    if (g.drv) g.drv.answer(g.side, timeout, idk);
    var now = performance.now();
    if (ok) {
      g.combo++; g.okN++; g.maxCombo = Math.max(g.maxCombo, g.combo); g.lastOk = true;
      var fast = g.left / g.limit >= 0.6; if (fast) g.fast = (g.fast || 0) + 1;
      var wasF = g.fever; g.fever = !test && g.combo >= FEVER; if (g.fever && !wasF) g.feverN = (g.feverN || 0) + 1;
      var gain = (10 + Math.min(10, (g.combo - 1) * 2) + Math.round(Math.max(0, g.left) / g.limit * 5)) * (g.fever ? 2 : 1);
      g.score += gain;
      mark.textContent = '○'; mark.className = 'trk-mark ok'; fb.textContent = test ? '正解!' : '正解! +' + gain + '点' + (g.fever ? '(フィーバー ×2)' : '');
      g.pops = test ? [{ t: now, text: '正解!', big: 1 }] : [{ t: now, text: '+' + gain, c: g.fever ? '#ffd65a' : '#ffffff', big: 1 }].concat(fast ? [{ t: now, text: 'はやい!', c: '#a5f3fc' }] : []);
      if (g.fever && !wasF) { mark.textContent = 'FEVER!'; mark.className = 'trk-mark fever'; sfx('fever'); buzz(60); }
      else if (!test && g.combo >= 3 && g.combo % 5 !== 0) { mark.textContent = g.combo + '連続!'; mark.className = 'trk-mark combo'; }
      g.spark = now; sfx('ok');
    } else {
      g.combo = 0; g.fever = false; g.lastOk = false; g.wob = now; if (!test) { g.lives--; g.justLost = true; } g.miss.push(q);
      mark.textContent = '✕'; mark.className = 'trk-mark ng';
      mark.textContent = idk ? '' : '✕';
      var head = (timeout ? '時間切れ。' : '') + '正解は ' + 'ABCD'[g.okLane] + '「' + g.opts[g.okLane] + '」', note = q.note || q.exp || '';
      // テストでは、解説を読んでから自分で「次へ」を押す(ゲームは自動で進む)
      if (test) { fb.className = 'trk-fb open'; fb.innerHTML = (q.img || '') + '<b>' + h(head) + '</b>' + (note ? '<small>' + h(note) + '</small>' : '') + '<button type="button" class="btn primary" id="tkNext">次へ</button>'; }
      else fb.textContent = head;
      sfx('ng'); buzz(120);
      el('tkGame').classList.add('shake'); setTimeout(function () { var x = el('tkGame'); if (x) x.classList.remove('shake'); }, 400);
    }
    hud();
    var goal = !g.drv && g.n >= g.goal && g.lives > 0;
    if (goal && !test) { g.bonus = g.lives * LIFE_BONUS; g.score += g.bonus; }
    var go = function () {
      if (!g || !el('tkGame')) return;
      g.wait = null;
      if (g.drv) { var d = g.drv; if (d.more()) next(); else { leave(); d.done(); } return; }
      if (goal && test) {
        var pass = g.okN >= g.pass; g.phase = 'end';
        mark.textContent = pass ? '合格' : 'もう一歩'; mark.className = 'trk-mark ' + (pass ? 'goal' : 'ng small'); fb.className = 'trk-fb'; fb.textContent = g.goal + '問中 ' + g.okN + '問 正解'; if (pass) sfx('goal');
        setTimeout(function () { if (g && el('tkGame')) endTest(true); }, 1400);
      }
      else if (goal) { g.phase = 'end'; g.lastOk = true; g.conf = performance.now(); mark.textContent = 'GOAL!'; mark.className = 'trk-mark goal'; sfx('goal'); fb.textContent = 'ゴール! ライフのボーナス +' + g.bonus + '点'; hud(); setTimeout(function () { if (g && el('tkGame')) finish(true); }, 2200); }
      else if (g.lives <= 0) { g.phase = 'end'; g.derail = performance.now(); mark.textContent = '脱線…'; mark.className = 'trk-mark ng small'; sfx('crash'); buzz(250); setTimeout(function () { if (g && el('tkGame')) finish(false); }, 1500); }
      else next();
    };
    if (!ok && test) { g.wait = go; var nb = el('tkNext'); if (nb) { nb.addEventListener('click', go); try { nb.focus(); } catch (e) { } } }
    else setTimeout(go, ok ? 850 : 2000);
  }
  function leave() { cancelAnimationFrame(raf); g = null; cv = c2 = null; try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { } }
  function finish(goal) {
    if (!g) return;
    if (g.mode === 'test') { endTest(false); return; }
    if (g.drv) { var d = g.drv; leave(); d.quit(); return; }
    var r = rec(), old = r.best[g.course] || 0, played = g.okN + g.miss.length;
    last = { course: g.course, score: g.score, okN: g.okN, n: g.n, goalN: g.goal, review: g.review, goal: goal === true, bonus: goal === true ? g.bonus : 0, maxCombo: g.maxCombo, miss: g.miss.slice(0, 20), missN: g.miss.length, feverN: g.feverN || 0, fast: g.fast || 0, newBest: !g.review && g.score > old && g.score > 0 };
    if (played) { r.plays = (r.plays || 0) + 1; if (!g.review && g.score > old) r.best[g.course] = g.score; S.save(); }
    else last = null;
    leave(); ctx.render();
  }
  // クリアテストの終わり。done = 最後まで解いた(合否を出す)/ false = とちゅうでやめた(合否は出さない)
  function endTest(done) {
    leave();
    if (ctx.test) { if (done) ctx.test.done(); else ctx.test.quit(); }
  }

  document.addEventListener('keydown', function (e) {
    if (!g || !el('tkGame')) return;
    if (e.key === 'Escape' && !document.fullscreenElement) { finish(); return; }
    if (g.wait && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); g.wait(); return; }
    if (g.phase !== 'run') return;
    var k = e.key, lane = -1;
    if (g.k === 2) lane = k === 'ArrowLeft' ? 0 : k === 'ArrowRight' ? 1 : -1;
    if (lane < 0 && /^[1-4]$/.test(k)) lane = +k - 1;
    if (lane < 0 && /^[a-dA-D]$/.test(k)) lane = 'abcd'.indexOf(k.toLowerCase());
    if (lane >= 0 && lane < g.k) { e.preventDefault(); choose(lane); }
  });
  // ほかのタブやアプリに切りかえているあいだは、時計を止める
  var hidAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (!g) return;
    if (document.hidden) hidAt = performance.now();
    else if (hidAt) { var d = performance.now() - hidAt; hidAt = 0; if (g.phase === 'run') g.t0 += d; else if (g.phase === 'go') g.t1 += d; if (el('tkGame')) loop(); }
  });
  window.addEventListener('resize', function () { if (g && el('tkGame')) size(); });

  function renderFn() { return g ? stage() : menu(); }
  renderFn.after = function () {
    document.querySelectorAll('[data-tkgo]').forEach(function (b) { b.addEventListener('click', function () { start(b.getAttribute('data-tkgo')); }); });
    if (!g) {
      var ms = el('tkMiss'); if (ms) ms.addEventListener('click', function () { if (last && last.miss.length) start(last.course, last.miss); });
      var bk = el('tkBook'), un = el('tkUnit'), go = el('tkTestGo');
      if (bk) bk.addEventListener('change', function () { pick.book = bk.value; pick.unit = ''; ctx.render(); });
      if (un) un.addEventListener('change', function () { pick.unit = un.value; });
      if (go) go.addEventListener('click', function () { if (un && un.value) location.hash = '#jtest/clear:' + un.value; });
      return;
    }
    if (g.phase !== 'idle') { var wasTest = g.mode === 'test', od = g.drv; leave(); if (wasTest && ctx.test) ctx.test.quit(true); if (od) od.quit(true); ctx.render(); return; }   // 画面を作り直したときは、メニューにもどす
    cv = el('tkCv'); c2 = cv.getContext('2d');
    el('tkQuit').addEventListener('click', function () { finish(); });
    var sb = el('tkSnd');
    sb.addEventListener('click', function () { var r = rec(); r.mute = r.mute ? 0 : 1; S.save(); sb.textContent = r.mute ? '音なし' : '音あり'; sb.setAttribute('aria-pressed', r.mute ? 'false' : 'true'); if (!r.mute) sfx('pick'); });
    var ik = el('tkIdk');
    if (ik) ik.addEventListener('click', function () { if (g && g.phase === 'run') { g.left = 0; draw(performance.now()); judge(false, false, true); } });
    // 絵を押しても選べる(画面を線路の本数で等分して、押した位置の線路)
    cv.addEventListener('click', function (e) { var r = cv.getBoundingClientRect(); choose(Math.min(g.k - 1, Math.floor((e.clientX - r.left) / r.width * g.k))); });
    var fs = el('tkFs');
    if (fs) fs.addEventListener('click', function () { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) { } });
    next();
  };
  return { render: renderFn, inMode: function () { return !!g; }, startTest: startTest, startDrive: startDrive, pool: pool, shelf: shelf, goal: GOAL,
    state: function () { return g ? { n: g.n, ok: g.okLane, phase: g.phase, stage: g.stg, fever: !!g.fever, combo: g.combo } : null; } };   // 動作確認用(読むだけ)
};
