# -*- coding: utf-8 -*-
"""按「牧原式深度拆解」规格重建跟踪表 -> 豆子框架-选股与做空跟踪表.xlsx"""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import douzi_lib as L
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.formatting.rule import CellIsRule

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX = os.environ.get('DOUZI_XLSX', os.path.join(_REPO, 'output', '豆子框架-选股与做空跟踪表.xlsx'))
HDR = PatternFill('solid', fgColor='1F3864'); HF = Font(color='FFFFFF', bold=True, size=10)
TITLE = Font(size=14, bold=True, color='1F3864'); NOTE = Font(size=9, color='595959')
thin = Side(style='thin', color='BFBFBF'); BD = Border(left=thin, right=thin, top=thin, bottom=thin)

def header(ws, row=1, ncol=None):
    ncol = ncol or ws.max_column
    for c in range(1, ncol+1):
        cell = ws.cell(row=row, column=c)
        cell.fill = HDR; cell.font = HF; cell.border = BD
        cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)

def body(ws, n, widths=None):
    for row in ws.iter_rows(min_row=2, max_row=n):
        for c in row:
            c.border = BD; c.font = Font(size=9)
            c.alignment = Alignment(wrap_text=True, vertical='top')
    if widths:
        for i, w in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(i)].width = w

def main():
    cand = L.load('candidates.json'); snap = L.load('snapshot.json') or {'quotes': {}, 'f10': {}, 'futures': {}, 'btc': None, 'ts': '—'}
    log = L.load('log.json', []) or []
    Q = snap.get('quotes', {}); F = snap.get('f10', {}); FUT = snap.get('futures', {})
    ts = snap.get('ts') or L.today()

    wb = Workbook()
    # ---------- 说明 ----------
    ws = wb.active; ws.title = '说明'
    ws['A1'] = '豆子框架 · 选股与做空跟踪表（规格版）'; ws['A1'].font = TITLE
    rows = [
        ('', ''),
        ('数据时点', ts + '（行情为最近收盘；财报为最近一期）'),
        ('规格来源', '「牧原式拆解」八段：生意本质 → 成本位置 → 出清进度 → 现金流生死线 → 单位产能市值 → 赔率三情景 → 四道筛子打分 → 证伪条件'),
        ('四道筛子', '①需求稳定+供给必然出清 ②龙头不会死（负债<70%、流动比>1、现金流为正）③被错误标签定价 ④两极（确定性龙/弹性龙，不碰中间）+ ⑤时点（周期底部）'),
        ('仓位语言', '核心仓（确定性龙）满仓不做T；弹性仓硬上限10%；中间地带不买'),
        ('止损', '逻辑止损不是价格止损。牧原=秦英林减持；东瑞=供港/满产逻辑；通威=负债率破80%或限流证伪'),
        ('每周更新', '周一至周五 19:00 自动跑 scripts/weekday_run.py：抓行情/财报 → 重算 → 写「日志」→ 报告异常（价格±5%、档位变化、负债率+2pct、现金流转负）'),
        ('', ''),
        ('文件', '数据：douzi/data/{candidates,snapshot,log}.json；脚本：skill douzi-cycle-screen'),
        ('免责', '框架演示与个人跟踪工具，不构成投资建议。'),
    ]
    r = 2
    for k, v in rows:
        ws.cell(row=r, column=1, value=k).font = Font(bold=True, size=10)
        c = ws.cell(row=r, column=2, value=v); c.font = NOTE
        c.alignment = Alignment(wrap_text=True, vertical='top')
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=8)
        r += 1
    ws.column_dimensions['A'].width = 16
    for col in 'BCDEFGH':
        ws.column_dimensions[col].width = 18

    # ---------- 多头·猪股 ----------
    ws = wb.create_sheet('多头·猪股')
    hs = ['代码','名称','现价','总市值(亿)','PB','PE','年出栏(万头)','头均市值(元)','每亿出栏(头/亿)','目标市值(亿)','赔率(倍)','负债率','毛利率','归母(亿)','现金流/股','流动比','档位','备注']
    ws.append(hs); header(ws)
    pigs = [x for x in cand['longs'] if x['sector'] == '生猪']
    for i, x in enumerate(pigs, start=2):
        q = Q.get(x['qcode'], {}); f = F.get(x['code'], {}) or {}
        ws.cell(row=i, column=1, value=x['code']); ws.cell(row=i, column=2, value=x['name'])
        ws.cell(row=i, column=3, value=q.get('price')); ws.cell(row=i, column=4, value=q.get('mcap'))
        ws.cell(row=i, column=5, value=q.get('pb')); ws.cell(row=i, column=6, value=q.get('pe'))
        ws.cell(row=i, column=7, value=x.get('out'))
        ws.cell(row=i, column=8, value=f'=IF(AND(D{i}>0,G{i}>0),ROUND(D{i}*10000/G{i},0),"")')
        ws.cell(row=i, column=9, value=f'=IF(AND(D{i}>0,G{i}>0),ROUND(G{i}*10000/D{i},1),"")')
        ws.cell(row=i, column=10, value=x.get('target'))
        ws.cell(row=i, column=11, value=f'=IF(AND(D{i}>0,J{i}>0),ROUND(J{i}/D{i},2),"")')
        ws.cell(row=i, column=12, value=(f.get('debt') or 0)/100 if f.get('debt') else None)
        ws.cell(row=i, column=13, value=(f.get('gross')/100 if f.get('gross') is not None else None))
        ws.cell(row=i, column=14, value=f.get('profit'))
        ws.cell(row=i, column=15, value=f.get('ocfps'))
        ws.cell(row=i, column=16, value=f.get('current'))
        ws.cell(row=i, column=17, value=x['tier'])
        ws.cell(row=i, column=18, value=x['essence'])
    n = len(pigs)+1
    body(ws, n, [10,14,8,12,7,9,11,13,15,12,9,8,8,9,10,8,16,50])
    for i in range(2, n+1):
        ws.cell(row=i, column=12).number_format = '0%'
        ws.cell(row=i, column=13).number_format = '0.0%'
    ws.freeze_panes = 'C2'
    ws.conditional_formatting.add(f'K2:K{n}', CellIsRule(operator='greaterThanOrEqual', formula=['2'], fill=PatternFill('solid', fgColor='C6EFCE')))
    ws.conditional_formatting.add(f'K2:K{n}', CellIsRule(operator='lessThan', formula=['1'], fill=PatternFill('solid', fgColor='FFC7CE')))
    ws.conditional_formatting.add(f'L2:L{n}', CellIsRule(operator='greaterThanOrEqual', formula=['0.7'], fill=PatternFill('solid', fgColor='FFC7CE')))
    ws.conditional_formatting.add(f'P2:P{n}', CellIsRule(operator='lessThan', formula=['1'], fill=PatternFill('solid', fgColor='FFC7CE')))

    # ---------- 深度档案 ----------
    ws = wb.create_sheet('深度档案')
    hs = ['行业','代码','名称','角色','档位','市值(亿)','PB','负债率','毛利率','归母(亿)','现金流/股','流动比','头均/单位产能','赔率','筛子得分','生意本质','成本位置','出清进度','证伪条件','更新']
    ws.append(hs); header(ws)
    for i, x in enumerate(cand['longs'], start=2):
        q = Q.get(x['qcode'], {}); f = F.get(x['code'], {}) or {}
        per_head = None
        if x.get('out') and q.get('mcap'):
            per_head = round(q['mcap']*10000/x['out'])
        odds = x.get('odds')
        ws.cell(row=i, column=1, value=x['sector']); ws.cell(row=i, column=2, value=x['code']); ws.cell(row=i, column=3, value=x['name'])
        ws.cell(row=i, column=4, value=x['role']); ws.cell(row=i, column=5, value=x['tier'])
        ws.cell(row=i, column=6, value=q.get('mcap')); ws.cell(row=i, column=7, value=q.get('pb'))
        ws.cell(row=i, column=8, value=(f.get('debt') or 0)/100 if f.get('debt') else None)
        ws.cell(row=i, column=9, value=(f.get('gross')/100 if f.get('gross') is not None else None))
        ws.cell(row=i, column=10, value=f.get('profit')); ws.cell(row=i, column=11, value=f.get('ocfps'))
        ws.cell(row=i, column=12, value=f.get('current'))
        ws.cell(row=i, column=13, value=(str(per_head) + ' 元/头') if per_head else '—')
        ws.cell(row=i, column=14, value=odds); ws.cell(row=i, column=15, value=x.get('score'))
        ws.cell(row=i, column=16, value=x['essence']); ws.cell(row=i, column=17, value=x['costpos'])
        ws.cell(row=i, column=18, value=x['clearing']); ws.cell(row=i, column=19, value=x['falsify'])
        ws.cell(row=i, column=20, value=ts)
    n = len(cand['longs'])+1
    body(ws, n, [10,9,12,12,14,10,7,8,8,9,10,8,14,9,8,38,38,42,46,11])
    for i in range(2, n+1):
        ws.cell(row=i, column=8).number_format = '0%'
        ws.cell(row=i, column=9).number_format = '0.0%'
    ws.freeze_panes = 'D2'
    for i in range(2, n+1):
        v = ws.cell(row=i, column=5).value or ''
        ws.cell(row=i, column=5).fill = PatternFill('solid', fgColor=('C6EFCE' if '核心' in v else ('FFEB9C' if '弹性' in v else ('DDEBF7' if '观察' in v else 'FFC7CE'))))
        d = ws.cell(row=i, column=8).value
        if isinstance(d, (int, float)) and d >= 0.7:
            ws.cell(row=i, column=8).fill = PatternFill('solid', fgColor='FFC7CE')

    # ---------- 空头 ----------
    ws = wb.create_sheet('空头·泡沫标的')
    hs = ['标的','代码','类别','他开仓/提示价','现价','至今跌幅','他的目标','可参与工具','可参与性','泡沫证据/备注']
    ws.append(hs); header(ws)
    def short_price(qc):
        if qc == 'BTCUSDT':
            return snap.get('btc')
        if qc.startswith('hf_'):
            return (FUT.get(qc) or {}).get('price')
        return (Q.get(qc) or {}).get('price')
    for i, x in enumerate(cand['shorts'], start=2):
        px = short_price(x['qcode'])
        ws.cell(row=i, column=1, value=x['name']); ws.cell(row=i, column=2, value=x['qcode']); ws.cell(row=i, column=3, value=x['cat'])
        ws.cell(row=i, column=4, value=x.get('entry')); ws.cell(row=i, column=5, value=px)
        ws.cell(row=i, column=6, value=(f'=IF(AND(D{i}>0,E{i}>0),ROUND((E{i}-D{i})/D{i},3),"")'))
        ws.cell(row=i, column=7, value=x.get('target')); ws.cell(row=i, column=8, value=x.get('tool'))
        ws.cell(row=i, column=9, value=x.get('access')); ws.cell(row=i, column=10, value=x.get('note'))
    n = len(cand['shorts'])+1
    body(ws, n, [16,10,14,14,11,10,18,22,16,52])
    for i in range(2, n+1):
        ws.cell(row=i, column=6).number_format = '0.0%'
    ws.freeze_panes = 'B2'

    # ---------- 操作台 ----------
    ws = wb.create_sheet('操作台')
    ws['A1'] = '豆子式操作台'; ws['A1'].font = TITLE
    r = 3
    def sec(t):
        nonlocal r
        ws.cell(row=r, column=1, value=t).font = Font(bold=True, size=11, color='1F3864'); r += 1
    def line(k, v):
        nonlocal r
        ws.cell(row=r, column=1, value=k).font = Font(size=9)
        c = ws.cell(row=r, column=2, value=v); c.font = Font(size=9)
        c.alignment = Alignment(wrap_text=True, vertical='top')
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=7); r += 1
    sec('① 定仓（定额，不用百分比）')
    line('总资金', 1000000); line('单仓金额', '=B4*0.2'); line('分几批', 4); line('每批金额', '=B5/B6')
    line('说明', '亏10%再涨10%净亏1%；定额把这个磨损消掉。')
    r += 1
    sec('② 纪律')
    line('加仓', '逻辑不变 + 价格更低（或超预期阳线突破）')
    line('减仓', '预期差消失 / 逻辑证伪 / 盈亏同源 / 换到赔率更高')
    line('止损', '逻辑止损；牧原=秦英林减持，通威=负债率破80%')
    line('大亏空仓', '单周大亏 → 空仓，切断连续亏损')
    line('大赚空仓', '连板/加速 → 空仓，切断盈亏同源')
    line('不做T', '印花税万五、来回万七')
    r += 1
    sec('③ 每周必查（对应「日志」表）')
    line('价格', '单日 ±5% 触发复核')
    line('财务', '负债率 +2pct、现金流转负、毛利率转负')
    line('周期', '能繁月度环比、多晶硅价格、猪价')
    line('档位', '核心↔弹性↔观察 的任何变化都要写进日志')

    ws.column_dimensions['A'].width = 18
    for col in 'BCDEFG':
        ws.column_dimensions[col].width = 22

    # ---------- 日志 ----------
    ws = wb.create_sheet('日志')
    ws.append(['日期','类型','标的','触发','说明']); header(ws)
    for i, e in enumerate(log, start=2):
        for j, k in enumerate(['date','type','name','trigger','note'], start=1):
            ws.cell(row=i, column=j, value=e.get(k))
    n = max(len(log)+1, 2)
    body(ws, n, [12,10,14,22,70])
    ws.freeze_panes = 'A2'


    # ---------- 豆子·语料周更 ----------
    ws = wb.create_sheet('豆子·语料周更')
    ws.append(['日期','账号','类型','标题 / 摘要','涉及标的','观点变化 / 结论','链接']); header(ws)
    digest = L.load('bili_digest.json', {}) or {}
    curated = L.load('bili_log.json', []) or []
    cmap = {c.get('url'): c for c in curated}
    items = digest.get('items', [])[:80]
    r = 2
    if digest.get('ts'):
        ws.cell(row=r, column=1, value='抓取日 ' + digest['ts'] + ('｜登录态有效' if digest.get('logged') else '｜登录态失效（仅标题）')).font = NOTE
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=7); r += 1
    for it in items:
        c = cmap.get(it.get('url'), {})
        ws.cell(row=r, column=1, value=it.get('ts'))
        ws.cell(row=r, column=2, value=it.get('account'))
        ws.cell(row=r, column=3, value=it.get('type'))
        ws.cell(row=r, column=4, value=(it.get('title') or '')[:80])
        ws.cell(row=r, column=5, value=c.get('target', '待判读'))
        ws.cell(row=r, column=6, value=c.get('change', ''))
        ws.cell(row=r, column=7, value=it.get('url'))
        r += 1
    body(ws, max(r-1, 2), [12,22,8,60,18,52,44])
    ws.freeze_panes = 'A3'


    # ---------- 无字幕·弹幕补位 ----------
    ws = wb.create_sheet('无字幕·弹幕补位')
    ws.append(['日期','账号','标题','弹幕数','热门词（按出现次数）','链接']); header(ws)
    dm = L.load('danmaku.json', []) or []
    dm = sorted(dm, key=lambda x: -x.get('count', 0))
    NAME2 = {2582901: '直播号', 519457153: '主号', 1936727652: '小号'}
    r = 2
    ws.cell(row=r, column=1, value='说明：对无字幕/字幕过短的期数，用公开弹幕做话题补位（弹幕数=该期弹幕条数；热门词按条目出现次数）').font = NOTE
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6); r += 1
    import datetime as _dt
    for x in dm:
        d = _dt.datetime.fromtimestamp(x['pubdate']).strftime('%Y-%m-%d')
        ws.cell(row=r, column=1, value=d)
        ws.cell(row=r, column=2, value=NAME2.get(x['mid'], str(x['mid'])))
        ws.cell(row=r, column=3, value=x.get('title','')[:60])
        ws.cell(row=r, column=4, value=x.get('count',0))
        ws.cell(row=r, column=5, value=' / '.join(x.get('top') or []) or '—')
        ws.cell(row=r, column=6, value='https://www.bilibili.com/video/' + (x.get('bvid') or ('av%d' % x['aid'])))
        r += 1
    body(ws, max(r-1, 2), [12,8,58,9,34,42])
    ws.freeze_panes = 'A2'

    # ---------- 数据源 ----------
    ws = wb.create_sheet('数据源')
    ws.append(['项目','值/接口','说明']); header(ws, 1, 3)
    src = [
        ('生成时间', ts, '每次运行 weekday_run.py 刷新'),
        ('A股/港股/美股', 'https://qt.gtimg.cn/q=sz002714,hk01610,usIXIC', '腾讯行情；字段 3=现价 45=总市值 46=PB 39=PE'),
        ('财报', 'emweb.securities.eastmoney.com/PC_HSF10/...ZYZBAjaxNew', '东财 F10 主要指标；负债率/毛利率/每股现金流/流动比'),
        ('期货', 'https://hq.sinajs.cn/list=nf_LH0,nf_PS0,nf_LC0,hf_GC,hf_SI', '生猪/多晶硅/碳酸锂/纽约金/银'),
        ('加密', 'https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT', 'OKX'),
        ('价格快照', json.dumps({k: v.get('price') for k, v in FUT.items()}, ensure_ascii=False), '本次抓到的期货价'),
    ]
    for i, row in enumerate(src, start=2):
        for j, v in enumerate(row, start=1):
            c = ws.cell(row=i, column=j, value=v); c.font = Font(size=9); c.border = BD
            c.alignment = Alignment(wrap_text=True, vertical='top')
    ws.column_dimensions['A'].width = 18; ws.column_dimensions['B'].width = 60; ws.column_dimensions['C'].width = 52

    os.makedirs(os.path.dirname(XLSX), exist_ok=True)
    wb.save(XLSX)
    print('saved', XLSX)

if __name__ == '__main__':
    main()
