#!/usr/bin/env python3
# 書きかえる単元の本文を、読みやすい形で表示する。使い方:python3 show.py INPUT.json 単元id
import json, sys

units = json.load(open(sys.argv[1], encoding='utf-8'))
u = next((x for x in units if x['id'] == sys.argv[2]), None)
if not u:
    sys.exit('その単元idは入力にありません: ' + sys.argv[2])
print(f"# {u['id']} {u['name']}({u['stage']})")
print('目標:', u.get('goal', ''))
for name in ('intro', 'pre'):
    if u.get(name):
        print(f'\n[{name}]\n{u[name]}')
for s in u['secs']:
    print(f"\n[節 {s['i']}] {s['h']}\n{s['t']}")
    if s.get('key'):
        print(f"[key] {s['key']}")
if u.get('sum'):
    print('\n[sum]')
    for k, x in enumerate(u['sum']):
        print(f'{k + 1}. {x}')
