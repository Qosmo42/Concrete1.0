# 03 · 数据源与踩坑

## 行情（腾讯）
- 批量：https://qt.gtimg.cn/q=sz002714,sh600438,hk01610,usIXIC
- 编码：GBK
- 字段：3=现价，39=PE，45=总市值(亿)，46=PB，47=换手
- 注意：一次最多 ~20 个代码，分批

## 财报（东方财富 F10）
- https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZYZBAjaxNew?type=0&code=SH600438
- type=0 全部报告期，type=1 仅年报
- 关键字段：TOTALOPERATEREVE(营收) PARENTNETPROFIT(归母) ZCFZL(负债率%) XSMLL(毛利率%) BPS MGJYXJJE(每股经营现金流) LD(流动比)
- **code 必须大写前缀**：SH / SZ；写错返回空 data

## 期货（新浪）
- https://hq.sinajs.cn/list=nf_LH0,nf_PS0,nf_LC0,hf_GC,hf_SI
- 必须带 Referer: https://finance.sina.com.cn
- 字段不统一：统一取 f[8]，为空则 f[3]
- 代码：nf_ 国内商品连续（LH 生猪 / PS 多晶硅 / LC 碳酸锂 / SI 工业硅），hf_ 外盘（GC 黄金 / SI 白银）

## 加密（OKX）
- https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT
- 返回 data[0].last


## 字幕必须用 wbi/v2（2026-12 血泪教训）

- 错：x/player/v2?aid=&cid=（未签名）—— 会返回空 url 或别的视频的字幕，造成大量“标题与字幕不符”的假象。
- 对：x/player/wbi/v2（wbi 签名）—— 返回的 subtitle_url 前缀是 aid+cid，内容与该期一致。
- 判据：url 形如 .../prod/11776142665356844334449415b...，前两段拼接正是 aid 与 cid；对不上就是错的。
- 多语言条目会有 ai-en/ja/es…，只取 lan=ai-zh 且 subtitle_url 非空。

## 常见坑
1. 东财 secucode 小写 → 空结果
2. GBK 未解码 → 乱码 / 解析失败
3. 财报是**累计口径**（三季报=1–9 月），不能当单季
4. 港股/美股字段位置不同，mcap 单位是亿（港币/美元）
5. 停牌/退市代码会返回空，脚本要容错
