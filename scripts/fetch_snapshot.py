# -*- coding: utf-8 -*-
"""抓取快照：行情 + 财报 + 期现价 -> data/snapshot.json"""
import os, sys, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import douzi_lib as L

def secucode(qcode):
    return qcode[:2].upper() + qcode[2:]

def main():
    cand = L.load('candidates.json')
    longs, shorts = cand['longs'], cand['shorts']
    qcodes = [x['qcode'] for x in longs if x['qcode'][:2] in ('sz', 'sh', 'hk')] + \
             [x['qcode'] for x in shorts if x['qcode'][:2] in ('sz', 'sh', 'hk', 'us')]
    q = L.quotes(qcodes)
    fut = L.futures(['nf_LH0', 'nf_PS0', 'nf_LC0', 'hf_GC', 'hf_SI'])
    btc = L.crypto('BTC-USDT')

    snap = {'ts': L.today(), 'quotes': q, 'futures': fut, 'btc': btc, 'f10': {}}
    for x in longs:
        code = secucode(x['qcode'])
        if code.startswith(('SH', 'SZ')):
            snap['f10'][x['code']] = L.f10(code)
            time.sleep(0.3)
    L.save('snapshot.json', snap)
    print('snapshot ok:', len(q), 'quotes,', len(snap['f10']), 'f10')

if __name__ == '__main__':
    main()
