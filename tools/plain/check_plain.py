#!/usr/bin/env python3
# 書きかえた本文が、もとの本文の中身(節の形・数字・【】の言葉・英文・式)を保っているかを確かめる。
# 使い方:python3 check_plain.py INPUT.json OUTDIR [単元id ...]
# 1行目に「<id> OK」か「<id> NG 理由」を出し、最後の行に「NG の単元数: N」を出す。
import json, os, re, sys
from collections import Counter

NUM = re.compile(r'\d+(?:[.,]\d+)*')
TERM = re.compile(r'【[^】]+】')
ENG = re.compile(r"[A-Za-z][A-Za-z'’\-]*(?:[ ,;:]+[A-Za-z][A-Za-z'’\-]*){2,}")
MATH = re.compile(r'[A-Za-z0-9()\[\]{}+\-−×÷/=＝<>≦≧≠≒^²³⁻¹√∫Σπθαβγ.,·′ ]*[=＝<>≦≧≠≒^²³√∫Σ][A-Za-z0-9()\[\]{}+\-−×÷/=＝<>≦≧≠≒^²³⁻¹√∫Σπθαβγ.,·′ ]*')
SENT = re.compile(r'(?<=[。！？])|\n')


def parts(u):
    out = [u.get('intro') or '', u.get('pre') or '']
    for s in u.get('secs', []):
        out += [s.get('t') or '', s.get('key') or '']
    return out + list(u.get('sum') or [])


def check(u, path):
    ng, warn = [], []
    if not os.path.exists(path):
        return ['出力ファイルがない'], warn
    try:
        o = json.load(open(path, encoding='utf-8'))
    except Exception as e:
        return [f'JSON として読めない({e})'], warn
    a, b = u.get('secs', []), o.get('secs', [])
    if len(a) != len(b):
        ng.append(f'節の数がちがう(入力 {len(a)} / 出力 {len(b)})')
    for x, y in zip(a, b):
        if x.get('i') != y.get('i') or x.get('h') != y.get('h'):
            ng.append(f"節 {x.get('i')} の i か見出し(h)が入力とちがう")
        if bool(x.get('key')) != bool(y.get('key')):
            ng.append(f"節 {x.get('i')} の key のあり・なしが入力とちがう")
        if not (y.get('t') or '').strip():
            ng.append(f"節 {x.get('i')} の本文(t)が空")
    if bool(u.get('pre')) != bool(o.get('pre')):
        ng.append('pre のあり・なしが入力とちがう')
    if not (o.get('intro') or '').strip():
        ng.append('intro が空')
    if u.get('sum'):
        if len(o.get('sum') or []) != len(u['sum']):
            ng.append(f"sum の項目数がちがう(入力 {len(u['sum'])} / 出力 {len(o.get('sum') or [])})")
        if any('\n' in x for x in o.get('sum') or []):
            ng.append('sum の項目の中に改行(\\n)がある')
    elif o.get('sum'):
        ng.append('入力にない sum がある')
    src, dst = '\n'.join(parts(u)), '\n'.join(parts(o))
    lost = [n for n, c in Counter(NUM.findall(src)).items() if Counter(NUM.findall(dst))[n] < c]
    if lost:
        ng.append('数字が消えている(または回数が減っている): ' + ' '.join(lost[:8]))
    terms = sorted(set(TERM.findall(src)) - set(TERM.findall(dst)))
    if terms:
        ng.append('【】の言葉が消えている: ' + ' '.join(terms[:8]))
    eng = [e for e in set(m.strip(' ,;:') for m in ENG.findall(src)) if e not in dst]
    if eng:
        ng.append('英文が入力のまま見つからない: ' + ' / '.join(eng[:4]))
    ratio = len(dst) / max(1, len(src))
    if ratio < 0.9:
        ng.append(f'短くなりすぎ({ratio:.2f}倍。0.9倍以上にする)')
    elif ratio > 1.8:
        warn.append(f'長くなりすぎかもしれない({ratio:.2f}倍)')
    for f in sorted(set(m.strip() for m in MATH.findall(src) if len(m.strip()) >= 3)):
        if f not in dst:
            warn.append('式が入力と同じ形で見つからない:' + f)
    long = [x for x in (s.strip() for s in SENT.split(dst)) if len(x) > 60]
    if long:
        warn.append(f'60字をこえる文が {len(long)} 個: ' + long[0][:30] + '…')
    if '　' in dst:
        warn.append('全角スペースがある')
    return ng, warn


def main():
    units = json.load(open(sys.argv[1], encoding='utf-8'))
    outdir, ids = sys.argv[2], set(sys.argv[3:])
    bad = 0
    for u in units:
        if ids and u['id'] not in ids:
            continue
        ng, warn = check(u, os.path.join(outdir, u['id'] + '.json'))
        print(u['id'] + (' NG ' + ' / '.join(ng) if ng else ' OK'))
        for w in warn[:6]:
            print('  注意:', w)
        bad += bool(ng)
    print('NG の単元数:', bad)


if __name__ == '__main__':
    main()
