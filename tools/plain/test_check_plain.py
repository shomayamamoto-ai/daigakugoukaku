#!/usr/bin/env python3
# check_plain.py の自己テスト:そのまま写した出力は OK、数字・【】・英文・節の形がくずれた出力は NG になること。
# 使い方:python3 tools/plain/test_check_plain.py
import copy, json, os, sys, tempfile
sys.path.insert(0, os.path.dirname(__file__))
from check_plain import check

u = {'id': 't', 'intro': '【力】は 10 N です。', 'secs': [{'i': 0, 'h': '見出し', 't': 'F = ma を使う。He said "I am fine today."', 'key': '大事'}], 'sum': ['まとめ1', 'まとめ2']}


def run(o):
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, 't.json')
        json.dump(o, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
        return check(u, p)


assert run(copy.deepcopy(u))[0] == [], 'そのまま写した出力は OK のはず'
o = copy.deepcopy(u); o['intro'] = '【力】は N です。説明を足しました。説明を足しました。'
assert any('数字' in x for x in run(o)[0]), '数字が消えたら NG'
o = copy.deepcopy(u); o['intro'] = '力は 10 N です。説明を足しました。説明を足しました。'
assert any('【】' in x for x in run(o)[0]), '【】が消えたら NG'
o = copy.deepcopy(u); o['secs'][0]['t'] = 'F = ma を使う。He said "I am fine."説明を足しました。'
assert any('英文' in x for x in run(o)[0]), '英文が変わったら NG'
o = copy.deepcopy(u); o['secs'][0]['h'] = 'ちがう見出し'
assert any('見出し' in x for x in run(o)[0]), '見出しが変わったら NG'
o = copy.deepcopy(u); o['sum'] = ['まとめ1']
assert any('sum' in x for x in run(o)[0]), 'sum の項目数が変わったら NG'
print('test_check_plain: OK')
