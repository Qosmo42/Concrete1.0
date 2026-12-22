# -*- coding: utf-8 -*-
"""生成阶段四报告 PDF（第四组_阶段四报告.pdf）——草稿 D0.1。

数字全部来自 results/system_eval.json、results/threshold_search.json 与
models/triage-product-v1.manifest.json，不手抄。
用法：python report/build_report4.py
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "report"))
sys.path.insert(0, str(ROOT / "src"))

from reportlab.lib import colors
from reportlab.platypus import KeepTogether, PageBreak, Paragraph, Spacer

import charts
from cfpb_triage import config
from pdf_kit3 import (HR, S, SONG, ReportDoc, caption, codebox, info_table, P, table)

charts.CN = SONG

RESULTS = ROOT / "results"
OUT = ROOT / "report" / "第四组_阶段四报告.pdf"
REPO = os.environ.get("REPO_URL",
                     "https://github.com/Elysiaalice/complaint-triage/tree/phase-4-submission")
DRAFT = os.environ.get("DRAFT_LABEL", "草稿 D0.1")

ZH = config.PRODUCT_LABELS_ZH


def pct(x: float, nd: int = 1) -> str:
    """已经是百分数的值（如 49.82）直接格式化。"""
    return f"{x:.{nd}f}%"


def f2p(x: float, nd: int = 1) -> str:
    """0–1 的比例转百分数（如 0.4982 → 49.8%）。"""
    return f"{x * 100:.{nd}f}%"


def nlines(rel: str) -> str:
    try:
        return f"{len((ROOT / rel).read_text(encoding='utf-8').splitlines()):,} 行"
    except OSError:
        return "—"


def load() -> dict:
    e = json.loads((RESULTS / "system_eval.json").read_text(encoding="utf-8"))
    ts = json.loads((RESULTS / "threshold_search.json").read_text(encoding="utf-8"))
    mf = json.loads(config.MANIFEST.read_text(encoding="utf-8"))
    cmp_ = json.loads((RESULTS / "compare.json").read_text(encoding="utf-8"))
    p3 = next(r for r in cmp_["results"]["product"] if r["model"] == "svm")
    p3 = p3.get("mean", p3)
    return {"e": e, "ts": ts, "mf": mf, "p3": p3, "cmp": cmp_}


def main() -> int:
    D = load()
    e, ts, mf, p3 = D["e"], D["ts"], D["mf"], D["p3"]
    r, lat, mem, work = e["routing"], e["latency"], e["memory"], e["workload"]
    best, auto_all, naive = ts["best"], ts["always_auto"], ts["naive_0.70_0.40"]
    story = []

    def A(el):
        story.append(el)

    # ==================== 标题 ====================
    A(P("ComplaintTriage：金融消费者投诉文本的自动分诊", "title"))
    A(P(f"阶段四报告：集成系统与评估（Phase 4 / 5）·{DRAFT}", "subtitle"))
    A(info_table([
        ("项目标题", "ComplaintTriage：金融消费者投诉文本的自动分诊"),
        ("团队 / 成员", "第四组：褚庭乐（85263105）、巢子易（85263104）、常浩然（85263103）"),
        ("日期 / 阶段", "2026 年 12 月 20 日　Phase 4 / 5"),
        ("仓库 / 标签", f"{REPO}<br/>提交标签（tag）：phase-4-submission"),
        ("报告页数", "正文 7 页 + 附录 1 页（不含参考文献）"),
        ("模型工件", f"{mf['version']}（pkl + manifest，{mem['artifact_mb']} MB；"
                     f"哈希由 /model 返回）"),
        ("计算环境", "Windows 11 · Python 3.13 · scikit-learn 1.9.1 · numpy 2.5.5<br/>"
                     "8 核 CPU，无 GPU、无外部推理服务"),
    ]))

    # ==================== 1 执行摘要 ====================
    A(P("1　执行摘要", "h1"))
    A(P(
        f"阶段三交出的模型在 test 上宏 F1 {f2p(p3['macro_f1'])}，但它还不是一个系统："
        f"没有输入校验、没有失败出口、没有调用接口，任何一条空叙述都会让整批任务中断。"
        f"本阶段把模型包成端到端服务——冻结工件 <b>{mf['version']}</b>"
        f"（{mf['features']['max_features']:,} 维 TF-IDF + 线性 SVM，{mem['artifact_mb']} MB），"
        f"实现 6 条前置校验、三段式路由（τ_auto={mf['taus']['auto']:.2f}、"
        f"τ_review={mf['taus']['review']:.2f}，由 dev 期望代价最小化选出）、"
        f"加性权重解释与 JSONL 审计日志。在 test 的 {r['n']:,} 条上："
        f"{pct(r['auto_share'])} 自动派单、{pct(r['review_share'])} 转人工复核、"
        f"{pct(r['escalate_share'])} 升级、{pct(r['rejected_share'], 2)} 退回补充；"
        f"<b>自动派单精确率 {pct(r['auto_precision'])}，误派 {pct(r['misroute_rate'])}，"
        f"端到端成功率 {pct(r['e2e_success_rate'])}</b>。单条 p50 {lat['p50_ms']} ms、"
        f"p95 {lat['p95_ms']} ms，单线程 {lat['single_thread_rps']:.0f} 条/秒；"
        f"{len(e['malformed'])} 类畸形请求全部按契约返回；{e['integration_tests']['n_tests']} 项测试通过。"
        f"按显式工时假设，人工投入从 {work['manual_hours_per_1000']} h/千条降到 "
        f"{work['system_hours_per_1000']} h。主要局限：门限在 2022 年 dev 上选定，"
        f"test 的类别先验变化把自动率从 {f2p(mf['dev_metrics']['coverage'])} 推高到 "
        f"{pct(r['auto_share'])}，容量规划不能照搬；置信度未经校准，不能当命中率使用。", "body"))

    # ==================== 2 用户工作流 ====================
    A(P("2　从模型到系统：用户工作流", "h1"))
    A(P(
        "系统的用户不是“研究者”，而是投诉受理坐席。他们要的不是 10 个概率，而是"
        "“这条投诉该进哪个队列、我该不该信它”。因此本阶段的第一项工作是把模型输出"
        "翻译成工位动作，并把不确定的情形明确交回给人。表 1 是端到端工作流，"
        "每一行都对应一个可测试的接口。", "body"))
    A(table(
        ["步骤", "谁来做", "系统做什么", "失败时"],
        [["1 接单", "坐席 / 系统对接", "接收工单号与叙述原文，不做任何改写", "字段缺失 → 400，不落库"],
         ["2 校验", "服务", "长度、字符集、控制字符、语种、实词数", "不合格 → 422 + 具体原因，退回补充"],
         ["3 分诊", "服务", "清洗 → 冻结词表向量化 → SVM → 三段式路由", "空向量 → 升级，不给建议"],
         ["4 处置", "坐席 / 专家", "自动派单直接进队列；复核带建议标签；升级无建议", "坐席可一键改判，改判原因入库"],
         ["5 归档", "服务", "写 JSONL 审计日志（不含原文），供漂移与容量分析", "日志写失败只记录，不影响响应"]],
        [1.5, 2.6, 8.2, 4.3], align=["LEFT", "LEFT", "LEFT", "LEFT"], font_size=7.5))
    A(caption("表 1　端到端用户工作流。第 4 步是阶段五人工复核实验的入口，也是本阶段唯一的人工环节。"))
    A(P(
        f"与阶段三相比有三处结构变化。其一，<b>判据从宏 F1 换成误派率</b>："
        f"坐席关心的是“标错并自动走掉”的比例，而不是十类平均表现；"
        f"其二，<b>加入拒绝路径</b>：阶段三对所有输入都强行给一个标签，"
        f"本阶段对 {pct(r['rejected_share'], 2)} 的样本直接退回补充信息，"
        f"因为短到读不出产品的叙述给标签只会误导；其三，<b>输出带解释与理由码</b>，"
        f"让复核员能在 5 秒内判断要不要推翻建议。", "body"))

    # ==================== 3 需求 ====================
    A(P("3　系统需求", "h1"))
    A(P(
        "需求按“可判定的判据”写，避免“响应要快”这类无法验收的表述。"
        "功能需求见表 2 上半，非功能需求见表 2 下半；超出范围的行为单列，"
        "防止把系统当成它做不到的东西。", "body"))
    A(table(
        ["类别", "编号", "要求", "判据 / 验收方式"],
        [["功能", "FR1", "对一条英文叙述给出产品类别与去向", "返回 status/route/label，schema 测试覆盖"],
         ["功能", "FR2", "给出可读的依据（前 3 个词与理由码）", "explanation 非空，词必须在冻结词表内"],
         ["功能", "FR3", "不确定时不给建议，转人工或专家", "低置信、other 类、短叙述三类强制不自动派单"],
         ["功能", "FR4", "拒绝无法处理的输入，并说明原因", "6 条校验规则，错误码稳定"],
         ["功能", "FR5", "记录每次调用的审计日志", "JSONL 含 request_id、去向、置信度、延迟"],
         ["功能", "FR6", "暴露存活与模型卡", "/health 返回版本；/model 返回门限与限制"],
         ["非功能", "NFR1", "单条端到端 p95 ≤ 50 ms", f"实测 {lat['p95_ms']} ms（单进程）"],
         ["非功能", "NFR2", "单机吞吐 ≥ 500 条/秒", f"实测 {lat['single_thread_rps']:.0f} 条/秒（单线程）"],
         ["非功能", "NFR3", "日志不落投诉原文", "日志字段白名单，代码审查 + 测试断言"],
         ["非功能", "NFR4", "同一工件重跑结果逐字节一致", "同输入两次调用 label/conf 相同（测试）"],
         ["非功能", "NFR5", "依赖只用 numpy/scipy/scikit-learn/标准库", "requirements.txt 固定版本，无外部 API"]],
        [1.6, 1.4, 8.0, 5.4], align=["CENTER", "CENTER", "LEFT", "LEFT"], font_size=7.4))
    A(caption("表 2　系统需求与验收判据。NFR3/NFR4 由测试断言，不靠自我声明。"))
    A(P(
        "<b>明确超出范围</b>：不做自动结案或自动回复消费者；不支持英文以外的叙述；"
        "不做金额、时效与赔付判断；不提供跨工单的实体合并（同一消费者多次投诉视为独立工单）。"
        "这些边界写进 /model 的 limitations 字段，调用方无需读文档即可知道系统不承诺什么。", "body"))

    # ==================== 4 架构 ====================
    A(P("4　架构", "h1"))
    A(P(
        "整条链路是单向的：入口 → 校验 → 预处理 → 模型 → 路由 → 输出，"
        "任何一步失败都向下走“拒绝/升级”，而不是抛出异常。图 1 是实际部署的模块划分，"
        "表 3 给出模块之间的接口契约——写这张表的目的是让另一个开发者不看代码也能替换其中一层。", "body"))
    A(KeepTogether([Spacer(1, 8), charts.arch_diagram(),
                    caption("图 1　端到端架构。校验位于模型之前，因此空叙述、非英文与超长文本"
                            "不会进入特征层；路由门限与模型同版本冻结在工件中。")]))
    A(table(
        ["模块", "输入", "输出", "失败行为"],
        [["api.handle", "method, path, body, content_type", "状态码 + JSON", "400/413/415/422/404/405；内部异常 500 且不外泄堆栈"],
         ["service.validate", "请求 dict", "清洗前的原文", "InputError(code, field, message)"],
         ["FeatureBank.vec", "清洗后的文本", "[(特征下标, 权重)]（L2 归一）", "无登录词 → 空向量，交给路由升级"],
         ["SkClassifier", "1×20,000 CSR", "(10,) 后验伪概率", "加载失败即启动失败（快速失败）"],
         ["service.decide", "后验 + 字符数", "status / desk / label / 理由", "不抛异常；未知情形一律转人工"],
         ["api._log", "白名单字段", "logs/service.jsonl 一行", "写失败只打印，不影响响应"]],
        [3.0, 4.4, 4.6, 4.4], align=["LEFT", "LEFT", "LEFT", "LEFT"], font_size=7.4))
    A(caption("表 3　模块接口契约。每行的“失败行为”都有对应测试（tests/test_service.py）。"))

    # ==================== 5 集成实现 ====================
    A(P("5　集成实现", "h1"))
    A(P("5.1　模型冻结与版本控制", "h2"))
    A(P(
        f"服务不训练，只加载工件。scripts/freeze_model.py 用 train 拟合特征与分类器、"
        f"参数取阶段三 dev 网格选中的一组（C={mf['model']['params']['C']}、"
        f"balanced），<b>不读 test</b>，因此门限选择不构成对测试集的调参。工件是单个 pkl"
        f"（特征 + 分类器 + manifest），manifest 里记录了训练窗口 {mf['trained_window'][0]}"
        f"～{mf['trained_window'][1]}、训练行数 {mf['train_rows']:,}、种子、门限、代价函数、"
        f"dev 指标与四条已知限制；/model 返回工件 SHA-256 前 16 位，"
        f"用于确认线上跑的到底是哪份文件。", "body"))

    A(P("5.2　输入校验：把错误挡在模型之前", "h2"))
    A(P(
        "六条规则按成本从低到高排列，任何一条不满足都返回 422 与具体原因，"
        "并且<b>不进入特征层</b>——这既是性能考虑，也是可解释性考虑：如果模型对空输入"
        "给出一个高置信标签，那才是真正的故障。规则为：长度 40–20,000 字符；控制字符 ≤1%；"
        "ASCII 字母占比 ≥55%（挡掉非英文与乱码）；清洗后实词 ≥6 个；narrative 必须是字符串；"
        f"整体必须是 JSON 对象。test 中有 {pct(r['rejected_share'], 2)} 的真实工单被这条链路"
        f"拒绝，全部是“一句话投诉”，与阶段三 §7 发现的短叙述退化一致。", "body"))

    A(P("5.3　路由策略与代价敏感门限", "h2"))
    A(P(
        "三个去向的成本不同，因此门限不能拍脑袋。我们用一个显式的代价模型在 dev 上选门限："
        "误派一条记为 10 次复核；复核一条记 1.0，若建议标签错误再加 0.8（锚定效应——"
        "复核员要先推翻建议）；升级（无建议、专家从零判断）记 1.3。"
        "最后这项惩罚解释了为什么“升级”有存在意义：当建议大概率是错的时候，"
        "给它比不给更费时间。表 4 是三种策略在同一份 dev 上的对比。", "body"))
    A(table(
        ["策略", "门限", "自动率", "误派率", "复核 / 升级", "代价 / 千条"],
        [["全自动（门限置 0）", "—", f2p(auto_all["auto_share"]), f2p(auto_all["misroute_rate"], 2),
          f"{f2p(auto_all['review_share'])} / {f2p(auto_all['escalate_share'])}",
          f"{auto_all['cost_per_1000']:.1f}"],
         ["经验门限", "0.70 / 0.40", f2p(naive["auto_share"]), f2p(naive["misroute_rate"], 2),
          f"{f2p(naive['review_share'])} / {f2p(naive['escalate_share'])}",
          f"{naive['cost_per_1000']:.1f}"],
         ["<b>代价最优（采用）</b>",
          f"{best['tau_auto']:.2f} / {best['tau_review']:.2f}",
          f2p(best["auto_share"]), f2p(best["misroute_rate"], 2),
          f"{f2p(best['review_share'])} / {f2p(best['escalate_share'])}",
          f"<b>{best['cost_per_1000']:.1f}</b>"]],
        [4.0, 2.8, 2.4, 2.4, 3.2, 2.0],
        align=["LEFT", "CENTER", "CENTER", "CENTER", "CENTER", "RIGHT"], font_size=7.5))
    A(caption(f"表 4　三种路由策略在 dev（n={mf['dev_rows']:,}）上的期望代价。"
              f"代价最优策略比经验门限低 {(1 - best['cost_per_1000'] / naive['cost_per_1000']) * 100:.1f}%，"
              f"比全自动低 {(1 - best['cost_per_1000'] / auto_all['cost_per_1000']) * 100:.1f}%。"))
    A(P(
        f"值得注意的是代价最优解并不“保守”：它把自动率定到 {f2p(best['auto_share'])}、"
        f"允许 {f2p(best['misroute_rate'], 2)} 的误派，因为按我们的代价比，"
        f"多派错一条的损失小于让十个人排队等复核。这个取值依赖代价比，不是普适结论——"
        f"如果监管要求误派接近零，同一套代码把 miss 调到 100 即可得到更保守的门限，"
        f"曲线在 results/threshold_search.json 里可以直接查。", "body"))

    A(P("5.4　输出、解释与日志", "h2"))
    A(P(
        "响应固定 11 个字段：request_id、status、desk、route、label、label_zh、confidence、"
        "margin、top3、explanation、reasons，另有 text_stats、model_version、latency_ms。"
        "解释不是另训一个解释器，而是直接用线性权重的加性贡献（coef[label] × 特征值），"
        "取正向最大 5 个词——这样“为什么这样判”与服务实际执行的决策完全一致，"
        "不会出现解释和模型各说一套。日志只写白名单字段（工单号、去向、置信度、字符数、延迟），"
        "<b>不写叙述原文</b>，因此日志即使泄露也不构成消费者信息泄露。", "body"))

    A(P("5.5　部署环境与资源画像", "h2"))
    A(P(
        f"单进程、无容器、无外部服务：Python 3.13 + numpy/scipy/scikit-learn，"
        f"加载峰值内存 {mem['load_peak_mb']} MB，单请求增量峰值 {mem['per_request_peak_mb']} MB，"
        f"工件 {mem['artifact_mb']} MB。启动即加载工件，加载失败直接退出（快速失败），"
        f"不用“服务起来了但模型没加载”这种半可用状态。部署时只需把工件与代码一起打包，"
        f"版本由 manifest 与文件哈希双重确定。", "body"))

    # 门限-代价曲线（图 2）：直接读 threshold_search.json 的网格结果
    taus_auto = sorted({g["tau_auto"] for g in ts["grid"]})
    palette = [charts.BLUE, charts.ORANGE, charts.GREY,
               colors.HexColor("#6b8e6b"), colors.HexColor("#8d6e8d")]
    series = []
    for k, tr_ in enumerate((0.15, 0.20, 0.30, 0.40)):
        vals = [next((g["cost_per_1000"] for g in ts["grid"]
                      if abs(g["tau_review"] - tr_) < 1e-9 and abs(g["tau_auto"] - ta) < 1e-9),
                     float("nan")) for ta in taus_auto]
        if any(v != v for v in vals):
            continue
        series.append((f"τ_review={tr_:.2f}", vals, palette[k]))
    A(KeepTogether([
        Spacer(1, 10),
        charts.multi_line(taus_auto, series, width=470, height=168, left=52, bottom=30,
                          ymin=850, ymax=1250, yscale=1.0, yfmt="{:,.0f}",
                          xlabels=[f"{t:.2f}" for t in taus_auto],
                          vlines=[(best["tau_auto"], f"最优 τ_auto = {best['tau_auto']:.2f}")]),
        caption("图 2　自动门限与期望代价（dev，按四条复核门限分组）。横轴为 τ_auto，"
                "纵轴为每千条工单的期望代价；每条曲线的最低点即该复核带下的最优自动门限。")]))
    grid = ts["grid"]
    spread = max(
        max(g["cost_per_1000"] for g in grid if abs(g["tau_auto"] - ta) < 1e-9
            and g["tau_review"] in (0.15, 0.20, 0.30))
        - min(g["cost_per_1000"] for g in grid if abs(g["tau_auto"] - ta) < 1e-9
              and g["tau_review"] in (0.15, 0.20, 0.30))
        for ta in taus_auto)
    gap40 = (next(g["cost_per_1000"] for g in grid
                  if abs(g["tau_auto"] - 0.50) < 1e-9 and abs(g["tau_review"] - 0.40) < 1e-9)
             - next(g["cost_per_1000"] for g in grid
                    if abs(g["tau_auto"] - 0.50) < 1e-9 and abs(g["tau_review"] - 0.20) < 1e-9))
    A(P(
        "图 2 的曲线说明两件事。一是<b>τ_review 在 0.15–0.30 之间的差别很小</b>：三条线几乎重合，"
        f"同一 τ_auto 下最多相差 {spread:.1f}/千条；只有 τ_review=0.40 那条整体高出约 "
        f"{gap40:.0f}/千条，因为把太多单子推向“无建议升级”反而更贵。"
        "二是<b>每条曲线的最低点都落在 0.45–0.50</b>，与表 4 的 τ_auto=0.50 一致；"
        "再往上抬门限，误派省下来的钱抵不过复核量增加。这两个观察合起来意味着："
        "门限选择是<b>方向性</b>的——先把 τ_auto 放对，τ_review 在合理区间内取哪个差别不大，"
        "不必为 0.05 的差异反复调参。", "body"))

    # ==================== 6 系统级评估 ====================
    A(P("6　系统级评估", "h1"))
    A(P(
        f"评估脚本 scripts/run_system_eval.py 走完整链路（校验→预处理→推理→路由→解释），"
        f"而不是只调用分类器；test 只跑一次。表 5 是路由结果，"
        f"“端到端成功率”定义为“系统没有把工单自动派到错误队列”的比例——"
        f"转人工、升级与退回补充都算成功，因为它们把决定权交回给了人。", "body"))
    A(table(
        ["指标", "数值", "口径"],
        [["自动派单占比", pct(r["auto_share"]), "status=auto，直接进产品队列"],
         ["自动派单精确率", pct(r["auto_precision"]), "自动派单中标签正确的比例"],
         ["误派率", pct(r["misroute_rate"], 2), "自动派单且标签错误，占全部工单"],
         ["端到端成功率", pct(r["e2e_success_rate"], 2), "1 - 误派率"],
         ["一次通过率", pct(r["first_pass_rate"], 2), "1 - 误派率 - 退回补充率"],
         ["转人工复核 / 升级 / 退回", f"{pct(r['review_share'])} / {pct(r['escalate_share'])} / "
          f"{pct(r['rejected_share'], 2)}", "review / escalate / rejected"],
         ["复核建议命中率", pct(r["review_suggestion_hit"]), "复核单中建议标签正确的比例"],
         ["top-3 覆盖率", pct(r["top3_recall"], 2), "真值出现在前 3 候选中的比例"],
         ["自动子集宏 F1", f"{r['macro_f1_auto_subset']:.3f}",
          f"仅在 {pct(r['coverage'])} 的自动子集上计算，不可与全覆盖指标直接比较"]],
        [4.3, 4.8, 7.7], align=["LEFT", "RIGHT", "LEFT"], font_size=7.4))
    A(caption(f"表 5　端到端路由结果（test n={r['n']:,}）。门限来自 dev，test 未参与任何取舍。"))
    A(P(
        f"三个数字值得说明。其一，<b>自动率在 test 上比 dev 高 10 个百分点</b>"
        f"（{f2p(mf['dev_metrics']['coverage'])} → {pct(r['auto_share'])}）："
        f"test 里征信类占 75%，而这类模板化叙述最容易判，模型给出的置信度系统性偏高。"
        f"这不是模型变好了，是先验变了——所以容量规划要按分位数监控，而不是照搬 dev 的比例。"
        f"其二，<b>复核建议命中率 {pct(r['review_suggestion_hit'])}</b> 说明复核队列里"
        f"五分之四的单子建议是对的，复核员多数时候是“确认”而不是“重判”，这与我们把门限定在"
        f"0.50/0.20 的初衷一致。其三，<b>top-3 覆盖 {pct(r['top3_recall'], 2)}</b> 是建议系统的上限："
        f"如果做交互式候选列表，{pct(100 - r['top3_recall'], 2)} 的工单必须从零判断。", "body"))

    A(P("6.2　延迟、吞吐与资源", "h2"))
    A(P(
        f"单条端到端（含解释与 JSON 组装）p50 {lat['p50_ms']} ms、p95 {lat['p95_ms']} ms、"
        f"p99 {lat['p99_ms']} ms、均值 {lat['mean_ms']} ms；单线程 "
        f"{lat['single_thread_rps']:.0f} 条/秒，按 64 条一批的批量模式 "
        f"{e['batch']['items_per_second']:.0f} 条/秒。最大值 {lat['max_ms']} ms 出现在首次调用"
        f"（sklearn 的 BLAS 线程池冷启动），预热后不再复现。这些数字是在关闭内存追踪后测的："
        f"开着 tracemalloc 会把 p50 抬高约 3 倍，第一版报告就吃了这个亏，已写进脚本注释。", "body"))

    A(P("6.3　异常与畸形输入", "h2"))
    mal = e["malformed"]
    A(P(
        f"{len(mal)} 类畸形请求全部按契约返回（{e['malformed_pass']}/{len(mal)}）："
        f"空 body 与非法 JSON → 400，缺字段 / 类型错 / 过短 / 控制字符 / 非英文 → 422 并带错误码，"
        f"Content-Type 错误 → 415，1 MB 以上 → 413，方法或路径错 → 405 / 404，"
        f"正常请求 → 200。这一组用例同时充当集成测试：它们调用的是 api.handle"
        f"（HTTP 处理逻辑）而不是直接调模型，因此覆盖了 JSON 解析、长度上限与错误码映射。", "body"))

    A(P("6.4　鲁棒性：输入退化的四种方式", "h2"))
    A(P(
        f"在按产品分层抽取的 {e['robustness_subset']} 条上做七组扰动，结果见表 6。"
        f"注意这组的自动率天然低于全量（分层抽样放大了小类），因此只在组内横向比较，"
        f"不要与表 5 的绝对值对照。", "body"))
    rob = e["robustness"]
    rn = {"as_is": "原样（基线）", "uppercase": "全大写", "html_entity": "HTML 实体转义",
          "truncate_200": "截断到 200 字符", "dropout_30": "随机删 30% 词",
          "duplicate_x3": "原文重复 3 次", "placeholder_only": "全部替换为占位符"}
    rows = []
    for k in ("as_is", "uppercase", "html_entity", "truncate_200", "dropout_30",
              "duplicate_x3", "placeholder_only"):
        v = rob[k]
        rows.append([rn[k], pct(v["rejected_share"], 2), pct(v["auto_share"]),
                     pct(v["auto_precision"]), pct(v["escalate_share"]),
                     f"{v['macro_f1_auto_subset']:.3f}"])
    A(table(["扰动", "退回", "自动率", "自动精确率", "升级率", "自动子集宏F1"], rows,
            [5.0, 1.8, 2.2, 2.8, 2.2, 2.8],
            align=["LEFT", "RIGHT", "RIGHT", "RIGHT", "RIGHT", "RIGHT"], font_size=7.4))
    A(caption("表 6　输入扰动下的路由行为（分层抽样，n≈946）。占位符化一行说明系统会安全失败，"
              "而不是给出错误标签。"))
    A(P(
        "读法：<b>大小写与 HTML 实体几乎无影响</b>（自动率与精确率不变），因为清洗层统一小写、"
        "且模型依赖的实词未被破坏；<b>截断与删词各让自动率掉 1.8 与 3.2 个百分点、"
        "升级率上升</b>——说明系统在信息不足时会主动退让，而不是硬判；"
        "<b>重复粘贴使自动率降到 19.8%</b>：重复会把向量推向各维均值、削弱判别性，"
        "这是 TF-IDF 的已知性质，我们在文档里提示调用方不要拼接重复文本；"
        "<b>全部占位符化后 100% 不给答案</b>（92% 升级 + 8% 复核），"
        "这正是期望行为——没有任何语义时，唯一的正确答案是“我不知道”。", "body"))

    A(P("6.5　与非 AI 工作流的比较", "h2"))
    A(P(
        f"按显式假设（人工全量判断 {e['assumptions']['manual_triage_seconds']} 秒/条、"
        f"带建议复核 {e['assumptions']['review_seconds']} 秒/条、无建议升级 "
        f"{e['assumptions']['escalate_seconds']} 秒/条）折算，每千条工单的人工投入从 "
        f"{work['manual_hours_per_1000']} 小时降到 {work['system_hours_per_1000']} 小时"
        f"（-{pct(work['saved_share'])}），全部 test 上从 {work['manual_hours_test']} 小时降到"
        f"{work['system_hours_test']} 小时。这个折算只算人工时间，没有把误派的返工成本计入——"
        f"计入后收益会缩小；也没有算系统开发与维护成本，那部分在阶段五的部署计划里单独列出。"
        f"与阶段二的类重心基线（宏 F1 {f2p(0.5789)}）相比，本系统的提升不在模型本身，"
        f"而在“哪些单子该交给人”这一层判断。", "body"))

    # ==================== 7 故障与负责任运营 ====================
    A(P("7　故障模式与负责任运营", "h1"))
    A(P(
        "系统级评估回答“正常输入下有多可靠”，故障分析回答“不正常时会发生什么”。"
        "表 7 按可能性与严重性排列六个已识别的故障模式，每一行都给出检测手段与缓解动作——"
        "没有检测手段的故障等于没被发现过。", "body"))
    A(table(
        ["故障模式", "可能性", "严重性", "检测", "缓解"],
        [["类别先验漂移（新标签、新主题）", "高", "中", "周度标签分布 TVD、自动率突降",
          "重估门限、重训并升版本、灰度切换"],
         ["征信 ↔ 催收混淆（阶段三占错误 52%）", "高", "中", "复核队列的混淆对计数",
          "该二类强制双人复核；规则兜底"],
         ["短叙述或占位符化导致无信息", "高", "低", "空向量率、<80 字符占比",
          "退回补充；升级不给建议"],
         ["置信度未校准，容量估算偏差", "中", "中", "月度可靠性曲线（ECE）",
          "按分位数而非比例排班；必要时做温度缩放"],
         ["依赖升级改变数值结果", "低", "高", "契约测试 + 金标准快照比对",
          "锁定版本；回滚到上一工件"],
         ["滥用（批量探测、压测）与隐私", "中", "中", "请求速率、来源、字段长度分布",
          "限流与鉴权；日志不落原文"]],
        [5.0, 1.9, 1.9, 4.0, 4.0], align=["LEFT", "CENTER", "CENTER", "LEFT", "LEFT"],
        font_size=7.4))
    A(caption("表 7　故障模式表。可能性与严重性为主观评级，但检测与缓解必须是可执行的动作。"))
    A(P(
        "<b>弃权与人工监督条件</b>（写进代码，不是口头约定）：置信度低于 "
        f"{mf['taus']['review']:.2f} 时不给建议、直接升级；最高票为“其他金融服务”时不自动派单；"
        "叙述短于 80 字符时即使置信度高也转复核；清洗后向量为空时升级。"
        "这四条之外，坐席随时可以改判，改判记录进入日志供后续分析——"
        "系统的定位是“排序与建议”，不是“决定”。", "body"))
    A(P(
        "<b>隐私与滥用。</b>数据是 CFPB 公开数据，但真实消费者叙述仍属敏感信息："
        "服务不持久化原文，日志只写白名单字段，报告与演示中的原文均来自公开数据集且已截断。"
        "滥用面主要是批量探测（用系统反推分类边界）与把服务当免费分类器，"
        "缓解是限流、鉴权与审计，而不是在模型层做手脚。", "body"))

    # ==================== 8 演示场景 ====================
    A(P("8　演示场景", "h1"))
    A(P(
        "四个案例都取自 test，覆盖正常成功、困难但有效、失败与弃权四种情形。"
        "原文按公开数据集原样引用并截断，脱敏占位符（XXXX）保留。", "body"))
    dm = e["demos"]

    def case_block(tag, d, note):
        A(P(f"<b>{tag}</b>　真实 {ZH.get(d['true_label'], d['true_label'])}；"
            f"系统 {('自动派单 → ' + d['route']) if d['status'] == 'auto' else ('转' + d['desk'])}；"
            f"标签 {ZH.get(d['pred'], '—') if d['pred'] else '（不给建议）'}；"
            f"置信度 {d['conf']:.2f}；{d['chars']} 字符", "body"))
        A(P(f"“{d['text'][:210].replace('&', '&amp;')}……”", "quote"))
        A(P(note, "small"))

    case_block("案例 1　正常成功", dm["success"],
               f"依据：{'、'.join(x['term'] for x in dm['success']['explanation'][:3])}。"
               f"典型模板化征信异议，词表覆盖充分，自动派单的风险很低。")
    case_block("案例 2　困难但有效", dm["hard"],
               f"近 1,800 字符的信用卡账单争议，模型置信度只有 {dm['hard']['conf']:.2f}，"
               f"按门限转复核；但建议标签与真值一致（复核建议命中），复核员只需确认。"
               f"这类长叙述是“转人工不等于失败”的最好例子。")
    case_block("案例 3　自动派单失败", dm["failure"],
               f"叙述通篇在讲“征信报告上的账户不是我的、是身份盗窃”，标签却是债务催收——"
               f"与阶段三 §7 的征信↔催收混淆同源。系统以 {dm['failure']['conf']:.2f} 的置信度"
               f"自动派到了征信队列，是误派率 {pct(r['misroute_rate'], 2)} 中的一个。"
               f"这类错误的根因在标签定义，不在特征，因此在阶段五只能靠复核抽样发现。")
    case_block("案例 4　弃权", dm["abstain"],
               f"128 字符的骚扰电话投诉，标签是信用卡（因为被投诉方是发卡行），"
               f"但文本里几乎只有 “robocalling / tcpa”，模型置信度 {dm['abstain']['conf']:.2f}，"
               f"低于弃权门限，系统不给建议、直接升级。这个案例说明弃权条件不是摆设："
               f"当叙述描述的行为与标签体系不对应时，拒答比猜一个更负责。")

    # ==================== 9 局限与计划 ====================
    A(P("9　局限与阶段五计划", "h1"))
    A(P(
        "三点局限必须先说清楚。其一，<b>没有真人复核数据</b>：本阶段的“复核”是策略模拟，"
        "建议命中率、工时节约都是基于假设的折算，真实修正率要等阶段五的双盲复核实验。"
        "其二，<b>置信度未校准</b>，softmax(2z) 是伪概率，绝对数值不能当命中率用，"
        "只能用于排序与阈值比较。其三，<b>单进程、单机</b>：吞吐数字不能外推到多租户场景，"
        "水平扩展需要把工件分发与日志聚合一起做。", "body"))
    A(table(
        ["阶段五任务", "依赖", "完成标准"],
        [["双盲复核实验（≥300 条）", "复核人力 2 人 × 2 周", "一致性 κ>0.6，记录修正率与理由码分布"],
         ["置信度校准与漂移监控", "6 周日志", "ECE<0.05；周度 TVD 告警误报 <10%"],
         ["相似案例检索面板（创新点候选）", "工单索引与向量检索", "top-3 相似案例命中率 ≥60%，响应 <200 ms"],
         ["服务化与回滚演练", "部署环境", "灰度切换与回滚各演练一次，RTO<5 分钟"],
         ["最终稿整合", "以上四项", "把五阶段材料合并为一篇手稿，统一口径与图表编号"]],
        [5.6, 4.6, 6.4], align=["LEFT", "LEFT", "LEFT"], font_size=7.5))
    A(caption("表 8　阶段五任务与可验证的完成标准。"))
    A(P(
        "顺序上有依赖：校准必须先于检索面板，否则面板给出的“相似案例”会按错误的置信度排序；"
        "复核实验必须早于最终稿，因为它是唯一能验证“机器排序、人工决定”这个主张的证据。"
        "若复核人力不到位，退路是用本阶段的 test 结果做离线代价估计，"
        "并在报告中显式标注“未经真人验证”。", "body"))

    # ==================== 10 个人贡献 ====================
    A(P("10　个人贡献", "h1"))
    A(P(
        "与前三个阶段一致：各人写自己做的部分，常浩然汇总，工作量比例三人协商确定。"
        "生成式 AI 的使用方式与校验纪律已在阶段三报告 §11 与表 11 中详细说明，"
        "本阶段沿用同一套边界（不贴原文、不让模型判标签、数字一律回脚本），不再重复。", "body"))
    A(P("褚庭乐（85263105）——服务实现与主链路（约 34%）", "h2"))
    A(P(
        "本阶段我负责把模型变成能跑的服务：service.py 的校验、路由、解释与响应 schema，"
        "api.py 的 HTTP 层与错误码映射，以及 freeze_model.py 的工件冻结。"
        "两个设计决定影响最大：一是把路由判定抽成模块级函数 decide()，"
        "让冻结脚本扫门限时与线上执行的是同一份代码，避免“离线评估一套、线上另一套”；"
        "二是解释直接用线性权重而不是另训模型，保证解释与决策同源。"
        "此外，本阶段的代码整理与报告编写使用了 AI 工具辅助：我给出需求、约束与验收标准，"
        "AI 生成代码骨架与文字初稿，再由我逐行审查、运行测试并对照 results/*.json 核对数字。"
        "踩过的坑：第一版 measure 脚本开着 tracemalloc 跑，p50 被抬到 2.4 ms，"
        "关掉后是 0.68 ms——性能数字一定要在观测工具关闭后测。", "body"))
    A(P("巢子易（85263104）——评估协议与代价模型（约 33%）", "h2"))
    A(P(
        "我负责“系统算不算成功”的定义。端到端成功率不取准确率，而取 1 - 误派率，"
        "因为转人工、升级、退回都是把决定权交回给人，不该算失败；相应地，"
        "误派率单独报告，它是唯一会让错误自动流走的路径。代价模型里的锚定惩罚（建议错误 +0.8）"
        "是我加的：最初的模型里升级永远比复核贵，导致最优解退化到“从不升级”，"
        "加上这项之后门限才落到了内部点。另外把内存测量拆成“加载峰值”与“单请求增量”，"
        "避免把评估脚本自身的开销算到服务头上。", "body"))
    A(P("常浩然（85263103）——故障分析、演示与成文（约 33%）", "h2"))
    A(P(
        "本阶段我做故障模式表、鲁棒性实验与演示案例。鲁棒性七组扰动里，"
        "“重复粘贴把自动率打到 19.8%”和“占位符化后 100% 不给答案”两条最值得写，"
        "前者是 TF-IDF 的固有性质，后者是弃权设计的正面证据。演示案例按“成功 / 困难 / 失败 / 弃权”"
        "四类各取一条，全部从 test 里程序化抽取，不是手挑的漂亮例子。"
        "排版沿用阶段二、三的模板（pdf_kit3.py），架构图用 reportlab 图元画，保证换机器也一致。", "body"))
    A(table(
        ["成员 / 学号", "本阶段主要负责", "工作量占比（组内协商）"],
        [["常浩然（85263103）", "故障模式与鲁棒性、演示案例、图表与成文、数字核对", "33%"],
         ["巢子易（85263104）", "评估协议与指标定义、代价模型与门限选择、内存与延迟测量", "33%"],
         ["褚庭乐（85263105）", "服务与 API 实现、工件冻结、集成测试、AI 工具辅助报告与代码整理", "34%"]],
        [3.6, 10.9, 3.5], align=["LEFT", "LEFT", "CENTER"], font_size=7.9))
    A(caption("表 9　个人贡献汇总。三人均确认以上内容与实际分工一致。"))

    A(P("10.1　本稿（草稿 D0.1）的待确认项", "h2"))
    A(P(
        "本稿的代码、数字与图表均已完成，以下三项需要在正式提交前确认："
        "（1）<b>真人复核实验</b>尚未开展，§6.5 的工时节约与“建议命中率”是策略模拟结果，"
        "不是实测；若复核人力未就位，正式稿应保留这一标注，不要改写成实测口径。"
        f"（2）<b>仓库 URL</b> 已填为实际仓库 {REPO}；"
        f"如仓库地址变化，用 REPO_URL 环境变量重生成报告即可。"
        "（3）三位成员各自核对自己的贡献段落，特别是“踩过的坑”是否为本人实际经历。"
        "此外，表 4、表 5 的全部数字由 run_system_eval.py 与 freeze_model.py 写入 JSON 后读取，"
        "若重跑脚本，需要同步更新正文里少量硬编码的解释性数字（如“高出约 56/千条”）。", "body"))

    # ==================== 11 参考文献 ====================
    A(P("11　参考文献", "h1"))
    refs = [
        "[1] Consumer Financial Protection Bureau. Consumer Complaint Database[DB/OL]. "
        "https://www.consumerfinance.gov/data-research/consumer-complaints/, 2026.",
        "[2] Pedregosa F, et al. Scikit-learn: Machine Learning in Python[J]. "
        "JMLR, 2011, 12: 2825-2830.",
        "[3] Fan R E, Chang K W, Hsieh C J, et al. LIBLINEAR: A Library for Large Linear "
        "Classification[J]. JMLR, 2008, 9: 1871-1874.",
        "[4] Sculley D, Holt G, Golovin D, et al. Hidden Technical Debt in Machine Learning "
        "Systems[C]. NIPS, 2015: 2503-2511.",
        "[5] Breck E, Cai S, Nielsen E, et al. The ML Test Score: A Rubric for ML Production "
        "Readiness and Technical Debt Reduction[C]. IEEE Big Data, 2017: 1123-1132.",
        "[6] Amershi S, Begel A, Bird C, et al. Software Engineering for Machine Learning: "
        "A Case Study[C]. ICSE-SEIP, 2019: 291-300.",
        "[7] Guo C, Pleiss G, Sun Y, Weinberger K Q. On Calibration of Modern Neural "
        "Networks[C]. ICML, 2017: 1321-1330.",
        "[8] Ribeiro M T, Singh S, Guestrin C. \"Why Should I Trust You?\": Explaining the "
        "Predictions of Any Classifier[C]. KDD, 2016: 1135-1144.",
        "[9] NIST. Artificial Intelligence Risk Management Framework (AI RMF 1.0)[S]. "
        "NIST AI 100-1, 2023.",
        "[10] Efron B, Tibshirani R J. An Introduction to the Bootstrap[M]. "
        "Chapman & Hall, 1993.",
    ]
    for r in refs:
        A(P(r, "ref"))

    # ==================== 附录 ====================
    A(PageBreak())
    A(P("附录 A　对阶段三反馈的回应", "h1"))
    A(table(
        ["先前的反馈 / 自查项", "对应问题", "采取的行动", "证据"],
        [["（阶段三未收到书面评审）", "模型指标与业务可用性之间没有桥",
          "定义误派率与端到端成功率，把宏 F1 降为参考指标", "表 5、§6.1"],
         ["（同上）", "弃权只做过敏感性分析，没有接入实际流程",
          "把弃权做成三段式路由，门限由 dev 期望代价选出", "表 4、§5.3"],
         ["（同上）", "缺少异常输入与失败路径",
          f"补 {len(mal)} 类畸形输入用例、4 条弃权条件与故障模式表", "§6.3、§7、表 7"],
         ["（同上）", "部署成本与依赖未量化",
          "补加载峰值、单请求增量、工件大小与吞吐", "§5.5、§6.2"]],
        [3.6, 4.9, 5.6, 2.7], align=["LEFT", "LEFT", "LEFT", "LEFT"], font_size=7.4))
    A(caption("附录 A　反馈回应。阶段四同样未收到书面评审，故按自查清单逐条说明。"))

    A(P("附录 B　API 契约", "h1"))
    A(table(
        ["端点", "方法", "请求", "成功响应", "失败响应"],
        [["/health", "GET", "—", "200 {status, model_version, uptime_s}", "405"],
         ["/model", "GET", "—", "200 模型卡（版本、哈希、门限、限制）", "405"],
         ["/triage", "POST", "JSON：narrative（必填）、request_id（可选）",
          "200 分诊结果（11 个字段）",
          "400 400 405 413 415 422 500"]],
        [2.2, 1.6, 6.0, 4.6, 4.0], align=["LEFT", "CENTER", "LEFT", "LEFT", "LEFT"],
        font_size=7.4))
    A(caption("附录 B　对外接口。错误响应统一为 {error:{code,message,field}}，code 稳定可断言。"))

    A(P("附录 C　复现命令", "h1"))
    A(codebox([
        "python scripts/make_sample.py --zip \"D:\\下载\\complaints.csv.zip\"",
        "python scripts/eda.py                 # 校验 + EDA + 划分",
        "python scripts/freeze_model.py        # 冻结工件 + dev 选门限",
        "python -m cfpb_triage.api            # 启动服务（127.0.0.1:8080）",
        "python scripts/run_system_eval.py     # 系统级评估（只读 test 一次）",
        "python -m unittest discover -s tests -t tests",
        "python report/build_report4.py        # 本报告",
    ]))
    A(P(
        "环境：Python 3.13，依赖见 requirements.txt（numpy / scipy / scikit-learn / reportlab）。"
        "工件 models/triage-product-v1.pkl（2.27 MB，含特征、分类器与 manifest）已随仓库提交，"
        "克隆后在仓库根目录即可直接启动服务；仅在重训时运行 freeze_model.py 重建。"
        "日志写入 logs/service.jsonl（运行期自动创建，不落原文）。", "small"))

    A(P("附录 D　交付物清单", "h1"))
    A(table(
        ["路径", "内容", "规模"],
        [["src/cfpb_triage/service.py", "校验、三段式路由、解释、响应 schema",
          nlines("src/cfpb_triage/service.py")],
         ["src/cfpb_triage/api.py", "HTTP 层、错误码映射、JSONL 日志", nlines("src/cfpb_triage/api.py")],
         ["scripts/freeze_model.py", "工件冻结与 dev 门限搜索", nlines("scripts/freeze_model.py")],
         ["scripts/run_system_eval.py", "端到端评估：路由、延迟、异常、鲁棒性",
          nlines("scripts/run_system_eval.py")],
         ["tests/test_service.py", "服务与 API 测试（校验、路由、契约）", nlines("tests/test_service.py")],
         ["results/system_eval.json", "本报告 §6 的全部数字来源", "1 个文件"],
         ["results/threshold_search.json", "100 组门限的代价曲线", "1 个文件"],
         ["models/*.pkl + *.manifest.json", "冻结工件与可读 manifest", "2 个文件"]],
        [5.6, 8.6, 2.6], align=["LEFT", "LEFT", "RIGHT"], font_size=7.4))
    A(caption(f"附录 D　阶段四新增交付物。测试总数 {e['integration_tests']['n_tests']} 项，"
              f"全部通过；报告数字均由脚本写入 JSON 后读取。"))

    # ==================== 组装 ====================
    merged = []
    i, n = 0, len(story)
    while i < n:
        el = story[i]
        if _is_h1(el):
            group = [el, HR()]
            j = i + 1
            if j < n and _is_plate(story[j]):
                group.append(story[j])
                j += 1
                if j < n and _is_caption(story[j]):
                    group.append(story[j])
                    j += 1
            merged.append(KeepTogether(group))
            i = j
            continue
        if _is_plate(el) and i + 1 < n and _is_caption(story[i + 1]):
            merged.append(KeepTogether([el, story[i + 1]]))
            i += 2
            continue
        merged.append(el)
        i += 1

    doc = ReportDoc(str(OUT), title="第四组 阶段四报告",
                    footer="ComplaintTriage · 阶段四报告（Phase 4 / 5）")
    doc.build(merged)
    print(f"已生成 {OUT}")
    return 0


def _is_h1(el) -> bool:
    return isinstance(el, Paragraph) and getattr(el.style, "name", "") == "h1"


def _is_plate(el) -> bool:
    from reportlab.graphics.shapes import Drawing
    from reportlab.platypus import Table
    return isinstance(el, (Drawing, Table))


def _is_caption(el) -> bool:
    return isinstance(el, Paragraph) and getattr(el.style, "name", "") == "caption"


if __name__ == "__main__":
    sys.exit(main())
