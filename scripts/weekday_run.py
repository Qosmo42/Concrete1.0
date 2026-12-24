# -*- coding: utf-8 -*-
"""工作日例行：抓快照 -> 比对异常 -> 写日志 -> 重建跟踪表 -> 输出报告
用法：python3 weekday_run.py [--no-build]
"""
import os, sys, json, subprocess, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import douzi_lib as L

HERE = os.path.dirname(os.path.abspath(__file__))

def run(script):
    return subprocess.run([sys.executable, os.path.join(HERE, script)], capture_output=True, text=True)

def main():
    prev = L.load('snapshot.json') or {}
    r = run('fetch_snapshot.py')
    if r.returncode != 0:
        print('抓取失败:', r.stderr[-500:]); sys.exit(1)
    new = L.load('snapshot.json') or {}
    cand = L.load('candidates.json')
    log = L.load('log.json', []) or []
    ts = new.get('ts') or L.today()
    alerts = []

    def add(kind, name, trigger, note):
        log.append({'date': ts, 'type': kind, 'name': name, 'trigger': trigger, 'note': note})
        alerts.append(f'[{kind}] {name} · {trigger} · {note}')

    pq, nq = prev.get('quotes', {}), new.get('quotes', {})
    pf, nf = prev.get('f10', {}), new.get('f10', {})

    if not pq:
        add('初始化', '全表', '首次运行', f'已生成基线快照（{len(nq)} 个报价、{len(nf)} 份财报）')
    else:
        for x in cand['longs']:
            qc, code = x['qcode'], x['code']
            a, b = pq.get(qc, {}), nq.get(qc, {})
            if a.get('price') and b.get('price'):
                chg = (b['price'] - a['price']) / a['price']
                if abs(chg) >= 0.05:
                    add('价格', x['name'], f"{a['price']}→{b['price']}（{chg:+.1%}）", '单日异动，需复核逻辑是否变化')
            fa, fb = pf.get(code) or {}, nf.get(code) or {}
            if fa.get('debt') and fb.get('debt') and fb['debt'] - fa['debt'] >= 2:
                add('财务', x['name'], f"负债率 {fa['debt']}→{fb['debt']}", '负债率上行超2pct，接近/突破生死线')
            if fa.get('ocfps') is not None and fb.get('ocfps') is not None and fa['ocfps'] > 0 >= fb['ocfps']:
                add('财务', x['name'], f"每股经营现金流 {fa['ocfps']}→{fb['ocfps']}", '现金流转负，触发“会不会死”复核')
            if fb.get('gross') is not None and fa.get('gross') is not None and fb['gross'] < 0 <= fa['gross']:
                add('财务', x['name'], f"毛利率 {fa.get('gross')}→{fb['gross']}", '毛利率转负：卖一吨亏一吨')

        for x in cand['shorts']:
            qc = x['qcode']
            a, b = pq.get(qc, {}), nq.get(qc, {})
            if a.get('price') and b.get('price'):
                chg = (b['price'] - a['price']) / a['price']
                if abs(chg) >= 0.10:
                    add('价格', x['name'], f"{a['price']}→{b['price']}（{chg:+.1%}）", '空头标的异动，检查催化剂/逼空')

        pfut, nfut = prev.get('futures', {}), new.get('futures', {})
        for k, label in [('nf_LH0','生猪期货'), ('nf_PS0','多晶硅期货'), ('nf_LC0','碳酸锂期货'), ('hf_GC','纽约黄金')]:
            a, b = (pfut.get(k) or {}).get('price'), (nfut.get(k) or {}).get('price')
            if a and b and abs(b-a)/a >= 0.03:
                add('周期', label, f"{a}→{b}（{(b-a)/a:+.1%}）", '商品价格异动，检查周期位置判断')

    L.save('log.json', log)
    if '--no-build' not in sys.argv:
        rb = run('build_workbook.py')
        if rb.returncode != 0:
            print('建表失败:', rb.stderr[-500:]); sys.exit(1)

    print(f'== 豆子框架周跟踪 {ts} ==')
    print(f'报价 {len(nq)} 个 | 财报 {len(nf)} 份 | 新增告警 {len(alerts)} 条')
    for a in alerts:
        print(' -', a)
    if not alerts:
        print(' - 无异常，维持原档位')
    fut = new.get('futures', {})
    for k, label in [('nf_LH0','生猪'), ('nf_PS0','多晶硅'), ('nf_LC0','碳酸锂'), ('hf_GC','黄金')]:
        if (fut.get(k) or {}).get('price'):
            print(f'   {label}: {fut[k]["price"]}')
    print('已更新跟踪表与日志。')

if __name__ == '__main__':
    main()
