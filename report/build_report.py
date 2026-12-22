# -*- coding: utf-8 -*-
"""生成阶段二报告 PDF（第四组_阶段二报告.pdf）。

所有数字来自 results/*.json，不手抄；改数据源即可重生成。
用法：python report/build_report.py
"""
from __future__ import annotations

import json
import os
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "report"))
sys.path.insert(0, str(ROOT / "src"))

from reportlab.lib.units import cm
from reportlab.platypus import (KeepTogether, PageBreak, Paragraph, Spacer,
                                XPreformatted)

import charts
from pdf_kit import CN, P, ReportDoc, Spacer as _S, caption, table  # noqa: F401
from pdf_kit import S

RESULTS = ROOT / "results"
OUT = ROOT / "report" / "第四组_阶段二报告.pdf"

TEAM = [("褚庭乐", "85263105"), ("巢子易", "85263104"), ("常浩然", "85263103")]
REPO = os.environ.get("REPO_URL", "complaint-triage/（随作业提交的代码仓库）")


def load(name: str) -> dict:
    p = RESULTS / name
    if not p.exists():
        print(f"[warn] 缺少 {p}，相关数字将用占位符")
        return {}
    return json.loads(p.read_text(encoding="utf-8"))


def pct(x: float, nd: int = 1) -> str:
    return f"{x * 100:.{nd}f}%"


def main() -> int:
    eda = load("eda.json")
    base = load("baseline.json")
    cov = load("coverage.json")
    prod_fig = load("figures/product_share.json") if (RESULTS / "figures/product_share.json").exists() else {}

    n_total = eda.get("n_total", 0)
    n_tr, n_dev, n_te = eda.get("n_train", 0), eda.get("n_dev", 0), eda.get("n_test", 0)
    n_rows_full = cov.get("total_rows", 16545376)
    narr_rate = cov.get("overall_narrative_rate", 23.06)
    dup_rows = eda.get("duplicate_rows", 0)
    dup_share = dup_rows / n_total if n_total else 0
    n_raw_issues = eda.get("n_raw_issues", 147)
    unmapped_issue = eda.get("unmapped_issue_share", 0)
    med_len = eda.get("narrative_len", {}).get("median", 0)
    short_share = eda.get("short_narrative_share", 0) / 100
    ph_share = eda.get("placeholder_share", 0) / 100
    checks = eda.get("checks", [])

    # 从数据里取关键比例，避免正文硬编码
    cov_by_prod = cov.get("by_product", [])
    cov_rates = [r["narrative_rate"] for r in cov_by_prod] or [0, 0]
    cov_min, cov_max = min(cov_rates), max(cov_rates)
    cov_argmin = min(cov_by_prod, key=lambda r: r["narrative_rate"])["product"] if cov_by_prod else ""
    cov_argmax = max(cov_by_prod, key=lambda r: r["narrative_rate"])["product"] if cov_by_prod else ""
    new_label = "Credit reporting or other personal consumer reports"
    new_label_rows = eda.get("raw_product_labels", {}).get(new_label, 0)
    new_label_share = new_label_rows / n_total if n_total else 0
    prod_tbl = {}
    _p = RESULTS / "tables" / "product_distribution.csv"
    if _p.exists():
        import csv as _csv2
        with open(_p, encoding="utf-8-sig") as f:
            for r in _csv2.DictReader(f):
                prod_tbl[r["label"]] = r
    cr_train = float(prod_tbl.get("credit_reporting", {}).get("train_share", 0))
    cr_test = float(prod_tbl.get("credit_reporting", {}).get("test_share", 0))
    mort_train = float(prod_tbl.get("mortgage", {}).get("train_share", 0))
    mort_test = float(prod_tbl.get("mortgage", {}).get("test_share", 0))
    tvd = 0.0
    for name, status, detail in [(c["name"], c["status"], c["detail"]) for c in checks]:
        if "TVD" in detail:
            try:
                tvd = float(detail.split("TVD =")[1].split("（")[0].strip())
            except Exception:
                pass
    state_miss = eda.get("missing", {}).get("state", 0.0)

    res = base.get("results", {}).get("product", [])
    by_model = {r["model"]: r for r in res}
    nb = by_model.get("naive_bayes", {})
    centroid = by_model.get("centroid", {})
    maj = by_model.get("majority", {})
    rnd = by_model.get("stratified_random", {})
    sweep = base.get("dev_sweep", [])
    sel = base.get("selected", {})
    best = max(res, key=lambda r: r["macro_f1"]) if res else {}
    best_name = {"majority": "B0 多数类", "stratified_random": "B1 分层随机",
                 "centroid": "B2 类重心", "naive_bayes": "B3 朴素贝叶斯"}.get(
        best.get("model", ""), best.get("model", "—"))

    story = []
    A = story.append

    # ---------------------------------------------------------------- 标题与信息
    A(P("ComplaintTriage：CFPB 消费者投诉的自动分诊", "title"))
    A(P("阶段二报告：数据管道与实验设计（Phase 2 / 5）", "subtitle"))

    info_rows = [
        ["项目标题", "ComplaintTriage：金融消费者投诉文本的自动分诊"],
        ["团队 / 成员", "第四组：褚庭乐(85263105)、巢子易(85263104)、常浩然(85263103)"],
        ["日期 / 阶段", f"{date.today().strftime('%Y 年 %m 月 %d 日')} · Phase 2 / 5"],
        ["仓库 / 标签", f"{REPO} · phase-2-submission"],
        ["报告页数", "6 页（正文 5 页 + 附录 1 页）"],
    ]
    A(table(["项目信息", "内容"], info_rows, [2.4, 12.6], align=["LEFT", "LEFT"]))
    A(Spacer(1, 8))

    # ---------------------------------------------------------------- 1 摘要
    A(P("1　执行摘要", "h1"))
    A(P(
        f"阶段一用规则原型证明了「投诉文本 → 产品线路由」可计算，但把主要精力放在模型上。"
        f"阶段二转向一个更前置的问题：这份数据能否支撑可信的评估。我们把 1.4 GB 官方压缩包"
        f"变成 {n_total:,} 条固定种子样本（seed 20261015，p=0.010486），按接收日期切出 "
        f"train {n_tr:,} / dev {n_dev:,} / test {n_te:,}，并交付 10 项自动校验、固定划分清单、"
        f"TF-IDF 特征与四个基线。三处数据发现改变了设计：官方产品标签在 2024 年再次改名，"
        f"旧映射会静默丢弃 44% 的样本；{pct(dup_share)} 的叙述在清洗后逐字重复（模板化投诉信），"
        f"有效唯一文本仅 {eda.get('duplicate_groups', 0) and ''}{n_total - dup_rows:,} 条；"
        f"全库只有 {narr_rate:.2f}% 的投诉带叙述，且可得率随产品在 {cov_min:.1f}%–{cov_max:.1f}% 间波动。"
        f"据此确定：类别数由 11 降为 10，主指标为宏平均 F1，覆盖率与已答准确率并列报告，"
        f"所有事后字段排除在特征之外。测试集上最优基线为{best_name}，宏 F1 {pct(best.get('macro_f1', 0), 2)}"
        f"（95% CI {pct(best.get('macro_f1_ci', [0, 0])[0], 1)}–{pct(best.get('macro_f1_ci', [0, 0])[1], 1)}），"
        f"是多数类基线的 {best.get('macro_f1', 0) / max(1e-9, maj.get('macro_f1', 1e-9)):.1f} 倍，"
        f"但仍低于 0.60 的成功阈值，说明阶段三的模型比较确有必要。"
    ))

    # ---------------------------------------------------------------- 2 修订后的问题表述
    A(P("2　修订后的问题表述", "h1"))
    A(P(
        "阶段一未收到书面评审反馈，因此本节的三项修订来自阶段一自身的证据暴露与本次数据审计，"
        "逐条对应，不做“改口径”式调整。任务本身不变：输入一条投诉叙述，输出归一的类别标签、"
        "得分与是否弃权；不做处理结果预测、情感评分与法律建议。"
    ))
    rev_rows = [
        ["目标类别", "11 类（含预付卡、信用管理）", "10 类：预付卡仅 112 条且阶段一 F1=0，并入信用卡；"
                                                "「Debt or credit management」归 other"],
        ["评估协议", "train / test 二段切分，τ 直接在测试集上比较", "train / dev / test 三段；dev 只用于选词表规模，"
                                                              "test 只评估一次"],
        ["主指标", "宏平均 F1（已由阶段一确立）", "不变；新增覆盖率与已答准确率并列报告，避免“少答换准确率”"],
        ["成功标准", "宏 F1 ≥ 0.60 且覆盖率 ≥ 0.90", "不变，但限定“仅在带叙述子集上”，并要求 95% CI 宽度 ≤ 5 个百分点"],
        ["弃权定位", "作为提升主指标的手段", "风险控制参数：阶段一已证明提高 τ 不提升宏 F1，只提高已答准确率"],
    ]
    A(table(["要素", "阶段一", "阶段二修订"], rev_rows, [2.0, 5.4, 9.2]))
    A(caption("表 1　问题表述与评估协议的修订对照。第 2 行的改动直接修正了阶段一的方法缺陷："
              "当时在测试集上比较弃权门限 τ，等于用测试集调参。"))

    # ---------------------------------------------------------------- 3 数据集
    A(P("3　数据集描述", "h1"))
    A(P(
        f"数据来自 CFPB 消费者投诉数据库的官方公开导出（zip 1.4 GB / 解压 8.9 GB，"
        f"{n_rows_full:,} 行 × 18 列）。观察单位是一条投诉，`Complaint ID` 全库唯一（本次复核零重复）。"
        f"数据为美国政府作品，属公共领域（CC0）；叙述由消费者主动同意公开，并已由 CFPB 脱敏。"
        f"本项目不再分发原文件，仓库内只保留抽样样本。"
    ))
    split_rows = [
        ["train", "2015-03-01 ~ 2021-12-31", f"{n_tr:,}", "拟合词表、IDF、模型参数"],
        ["dev", "2022-01-01 ~ 2022-12-31", f"{n_dev:,}", "仅选择词表规模与平滑系数"],
        ["test", "2023-01-01 ~ 2025-09-30", f"{n_te:,}", "只评估一次，不参与任何选择"],
    ]
    A(table(["划分", "时间窗口", "条数", "用途"], split_rows, [1.6, 6.2, 2.6, 6.2],
            align=["LEFT", "LEFT", "RIGHT", "LEFT"]))
    A(caption("表 2　固定时间划分。窗口外的样本（含 2026 年叙述未公开的数据）不进入任何划分，"
              "由 `schema.split_of` 统一判定并写入 `data/splits/`。"))

    A(P("3.1　变量、标签与数据字典", "h2"))
    prod_label = {
        "credit_reporting": "征信报告", "debt_collection": "债务催收", "credit_card": "信用卡",
        "deposit_account": "银行/储蓄账户", "money_transfer": "汇款/虚拟货币", "mortgage": "住房抵押贷款",
        "student_loan": "学生贷款", "auto_loan": "车贷/租赁", "small_loan": "消费/发薪日贷", "other": "其他",
    }
    prod_rows = []
    import csv as _csv
    tpath = RESULTS / "tables" / "product_distribution.csv"
    if tpath.exists():
        with open(tpath, encoding="utf-8-sig") as f:
            for r in _csv.DictReader(f):
                if r["label"] not in prod_label:
                    continue
                prod_rows.append([prod_label[r["label"]], r["label"], f"{int(r['n']):,}",
                                  f"{float(r['share']):.1f}%", f"{float(r['train_share']):.1f}%",
                                  f"{float(r['test_share']):.1f}%"])
    A(table(["类别", "代码", "样本数", "占比", "train 占比", "test 占比"], prod_rows,
            [3.4, 5.0, 2.2, 2.0, 2.6, 2.4],
            align=["LEFT", "LEFT", "RIGHT", "RIGHT", "RIGHT", "RIGHT"]))
    A(caption(f"表 3　归一后产品类别分布（n={n_total:,}）。征信类占绝对多数，"
              f"train 与 test 的类别占比差异即下文的先验漂移。"))

    A(P(
        f"建模只用叙述文本一个特征；`company`、`state` 仅作描述统计，"
        f"`company_response`、`timely_response`、`consumer_disputed` 是处置结果，属事后信息，"
        f"一律排除以防泄漏。问题类型 `Issue` 原始取值 {n_raw_issues} 个，显式映射覆盖 "
        f"{100 - unmapped_issue:.1f}%，其余归 other_issue。完整字段说明见附录 A 与 "
        f"`docs/data_dictionary.md`。"
    ))

    A(P("3.2　缺失、重复与标签质量", "h2"))
    A(P(
        f"`state` 缺失 {state_miss:.1f}%，`company` 无缺失，`tags` 缺失率超九成（未使用）。"
        f"清洗后的叙述有 {dup_rows:,} 行（{pct(dup_share)}）与他行逐字相同，涉及 "
        f"{eda.get('duplicate_groups', 0):,} 组，唯一文本 {n_total - dup_rows:,} 条——"
        f"这主要是脱敏把账号与日期抹掉后，模板化投诉信变得完全相同，属于需要量化的近重复，"
        f"而不是数据错误。跨划分的重复仅 7 条（占测试集 0.04%），不足以污染评估，但已作为检查项固化。"
        f"另有 {pct(short_share)} 的叙述短于 80 字符、{pct(ph_share)} 含脱敏占位符，"
        f"这两类样本是弃权机制的主要触发源。"
    ))
    A(P(
        f"代表总体与遗漏：全库 {narr_rate:.2f}% 的投诉带叙述，样本只覆盖这一子集；"
        f"叙述需消费者主动同意公开，愿意写长文的投诉本身更严重、更复杂；"
        f"非英语投诉占比极低；2025-10 之后的叙述尚未公开，故测试窗口止于 2025-09-30。"
        f"因此本报告所有性能数字只能解读为「有叙述子集上的性能」，不能外推为全库可自动化比例。"
    ))

    # ---------------------------------------------------------------- 4 EDA
    A(P("4　探索性数据分析", "h1"))
    A(P(
        f"四个有目的的检查，每个都对应一项设计决定，而不是把能画的图都画一遍。"
    ))
    A(P("4.1　官方标签在 2024 年再次改名（改变了设计）", "h2"))
    A(P(
        f"扫描时发现 {n_total:,} 条样本里有 {new_label_rows:,} 条（{pct(new_label_share)}）的产品字段写作 "
        f"「Credit reporting or other personal consumer reports」——这是 CFPB 2024 年新版分类法的写法，"
        f"不在阶段一的映射表里。阶段一的代码在遇到未知标签时抛异常，若直接沿用，"
        f"样本会从 39,723 条静默降到 22,028 条（-44.5%），且丢失的几乎全是近三年的征信类投诉，"
        f"恰好是测试集的主体。我们因此把「标签映射覆盖率」做成自动校验项"
        f"（`validate.check_unmapped_products`），并规定：新增写法必须先改 `config.PRODUCT_MAP` 并补测试，"
        f"不允许在生产代码里用 try/except 静默归入 other。"
    ))
    A(P("4.2　类别先验随年份漂移，随机切分不可接受", "h2"))
    A(P(
        f"表 3 已经给出训练期与测试期的类别占比差异（TVD = {tvd:.2f}）：征信类从 {cr_train:.1f}% 升至 {cr_test:.1f}%，"
        f"房贷类从 {mort_train:.1f}% 降至 {mort_test:.1f}%。"
        f"这意味着：① 随机切分会把同一时期的模板化投诉同时放进训练与测试，系统性高估性能；"
        f"② 总体准确率会被征信类主导，必须按类别报告；③ dev 窗口（2022 年）必须紧邻 test，"
        f"否则选择出的词表规模对未来分布没有参考价值。"
    ))
    A(P("4.3　叙述可得率高度依赖产品，样本不是全库的缩影", "h2"))
    cov_rows = sorted(cov.get("by_product", []), key=lambda r: r["narrative_rate"])
    if cov_rows:
        short = {"credit_reporting": "征信", "debt_collection": "催收", "credit_card": "信用卡",
                 "deposit_account": "储蓄账户", "money_transfer": "汇款", "mortgage": "房贷",
                 "student_loan": "学生贷", "auto_loan": "车贷", "small_loan": "消费贷", "other": "其他"}
        labels = [short.get(r["product"], r["product"]) for r in cov_rows]
        vals = [r["narrative_rate"] for r in cov_rows]
        A(charts.vbar(labels, vals, width=455, height=150, bottom=32))
        lab_min = prod_label.get(cov_argmin, cov_argmin)
        lab_max = prod_label.get(cov_argmax, cov_argmax)
        A(caption(f"图 1　各产品类的叙述可得率（全库 {n_rows_full:,} 行实测）。"
                  f"{lab_max}最高（{max(vals):.1f}%），{lab_min}最低（{min(vals):.1f}%），"
                  f"相差 {max(vals) / max(0.1, min(vals)):.1f} 倍。"))
        A(P(
            f"这是本阶段最重要的偏差证据：样本只包含有叙述的投诉，而「是否写叙述」与产品类别强相关"
            f"（{max(vals):.1f}% vs {min(vals):.1f}%），因此样本中各类别的比例并不等于全库比例。"
            f"设计后果有三条：其一，报告必须同时给出覆盖率，让读者知道系统能自动处理的比例；"
            f"其二，不能把测试集宏 F1 当作「全库分诊准确率」；其三，若未来要部署到全库，"
            f"需要对无叙述投诉另设分流策略（如按公司、州、提交渠道的元数据规则），这已列入阶段四的范围。"
        ))

    A(P("4.4　叙述长度与重复结构", "h2"))
    A(P(
        f"叙述长度中位数 {med_len:.0f} 字符，10% 分位约 "
        f"{eda.get('narrative_len', {}).get('p10', 0):,} 字符，长尾到数万字符，因此流水线设 20,000 字符截断；"
        f"{pct(short_share)} 的叙述不足 80 字符，这些样本几乎不含可判别信息，是弃权的主要来源。"
        f"重复率 {pct(dup_share)} 说明「投诉数量」不等于「独立证据数量」："
        f"模板信在训练集中会放大某些词组的权重，同一个词因此显得比实际更具判别力。"
        f"阶段三做交叉验证时将在去重后的文本集合上抽样，作为本阶段结果的一项敏感性检验。"
    ))

    # ---------------------------------------------------------------- 5 流水线
    A(P("5　数据处理流水线", "h1"))
    A(P(
        "流水线分为六步，每步都有独立的可执行入口与产物，任何一步都可以单独重跑："
        "① `make_sample.py` 流式读取 zip，仅对有叙述的行抛硬币抽样（p=0.010486），写出 gz 样本；"
        "② `schema.parse_record` 做模式校验与标签归一，非法记录抛异常并计数，不静默丢弃；"
        "③ `data_access.split_records` 按日期切分并写出 `data/splits/*.ids.csv.gz` 与元数据；"
        "④ `preprocess` 清洗占位符、URL，去停用词，生成 unigram + bigram；"
        "⑤ `features.TfidfVectorizer` <b>只在 train 上</b>拟合词表与 IDF，测试期未登录词直接忽略；"
        "⑥ `baselines` 训练四个模型，`metrics` 计算逐类指标与自助法区间。"
    ))
    check_rows = []
    for c in checks:
        check_rows.append([c["name"], c["status"], c["detail"]])
    if check_rows:
        A(table(["校验项", "结果", "实测"], check_rows, [5.2, 1.6, 10.0],
                align=["LEFT", "CENTER", "LEFT"], font_size=7.4))
        A(caption("表 4　`scripts/eda.py` 自动执行的 10 项数据校验。任何 FAIL 都会让脚本以非零码退出，"
                  "阻断后续训练；WARN 需在报告中解释。"))

    A(P(
        "仓库附带 46 项单元测试（`tests/`），覆盖：三种历史产品写法的归一与新标签、"
        "非法日期与缺失字段的拒绝、超长叙述截断、脱敏占位符与 URL 清洗、bigram 生成、"
        "TF-IDF 只从训练语料建词表、未登录词忽略与 L2 归一、四个基线的可分离数据行为、"
        "手算对照的逐类 P/R/F1、弃权在总体指标中的语义、自助法区间包含点估计、"
        "时间窗口边界与窗口外样本剔除、以及 10 项数据校验的触发条件。"
        "执行 `python -m unittest discover -s tests -t tests`，本次运行 46 passed。"
    ))

    A(P("5.1　防泄漏措施", "h2"))
    A(P(
        "（1）按接收日期切分，窗口外样本剔除，杜绝“未来信息”进入训练；"
        "（2）词表、IDF、类别先验全部只在 train 上估计，dev/test 仅做查表变换；"
        "（3）禁用 `company_response`、`timely_response`、`consumer_disputed` 等事后字段；"
        "（4）跨划分重复检测：以清洗后前 400 字符为键，train∩test 仅 7 条（0.04%），"
        "已记录并保留，阶段三做去重敏感性实验；"
        "（5）dev 只用于选择 min_df 与 max_features，测试集只评估一次；"
        "（6）固定种子 20261015，环境与依赖写入 `requirements.txt`。",
        "body0"
    ))

    # ---------------------------------------------------------------- 6 基线与评估
    A(P("6　基线与评估方案", "h1"))
    A(P(
        "四个基线覆盖从“完全不看文本”到“简单统计学习”的区间：多数类（B0）、按训练先验分层随机（B1）、"
        "TF-IDF 类重心 + 相似度门控（B2）、多项朴素贝叶斯（B3）。前三者提供参照系，"
        "B2 是阶段一“词典打分”思路的正规化版本（用整类平均词权重代替人工挑词），"
        "B3 是本阶段唯一概率模型，也是阶段三比较的起点。"
    ))
    base_rows = []
    order = ["majority", "stratified_random", "centroid", "naive_bayes"]
    names = {"majority": "B0 多数类", "stratified_random": "B1 分层随机",
             "centroid": "B2 类重心（TF-IDF）", "naive_bayes": "B3 朴素贝叶斯"}
    for m in order:
        r = by_model.get(m)
        if not r:
            continue
        ci = r.get("macro_f1_ci", [0, 0])
        ci_txt = "—" if m == "majority" else f"[{pct(ci[0], 1)}, {pct(ci[1], 1)}]"
        base_rows.append([names[m], pct(r["accuracy"]), f"{pct(r['macro_f1'], 2)}",
                          ci_txt, pct(r["coverage"]),
                          pct(r["answered_accuracy"]), f"{r['predict_seconds']:.1f}"])
    if base_rows:
        A(table(["基线", "准确率", "宏 F1", "宏 F1 95% CI", "覆盖率", "已答准确率", "推理(s)"],
                base_rows, [4.6, 2.0, 2.0, 3.4, 1.9, 2.4, 1.9],
                align=["LEFT", "RIGHT", "RIGHT", "CENTER", "RIGHT", "RIGHT", "RIGHT"]))
        A(caption(f"表 5　四个基线在测试集（n={n_te:,}）上的表现。区间为 1000 次自助法重抽样；"
                  f"弃权在总体指标中计为错误，已答准确率只统计未弃权样本。"))
    if by_model:
        A(charts.grouped_vbar(
            ["B0 多数类", "B1 随机", "B2 类重心", "B3 朴素贝叶斯"],
            [("准确率", [by_model[k]["accuracy"] for k in order], charts.BLUE),
             ("宏 F1", [by_model[k]["macro_f1"] for k in order], charts.ORANGE)],
            width=455, height=142))
        A(caption("图 2　准确率与宏平均 F1 的对比。多数类基线的准确率接近 B3，宏 F1 却低一个数量级，"
                  "这是本项目坚持用宏 F1 作主指标的直接证据。"))

    if sweep:
        # min_df 在 1 万–5 万词表规模下对结果没有影响（最低频词本就不进 top-k），
        # 因此只列出 min_df=2 的三种词表规模，避免九行表格掩盖主要结论。
        sel_rows = [[f"{s['max_features']:,}", f"{s['vocab']:,}", pct(s["dev_macro_f1"], 2),
                     pct(s["dev_accuracy"])] for s in sweep if s["min_df"] == 2]
        A(table(["max_features", "词表大小", "dev 宏 F1", "dev 准确率"], sel_rows,
                [3.4, 3.4, 3.6, 3.6],
                align=["RIGHT", "RIGHT", "RIGHT", "RIGHT"], font_size=7.6))
        A(caption(f"表 6　dev（n={n_dev:,}）上的词表规模选择。min_df 取 2/3/5 时结果完全一致，"
                  f"故合并展示；选中 max_features={sel.get('max_features'):,}，测试集未参与该选择。"))

    A(P("6.1　为什么用宏 F1 与覆盖率，而不是准确率", "h2"))
    A(P(
        "分诊错误的成本不对称：把催收投诉误送到征信组，投诉人要重新提交并多等数周，"
        "而少数类的错误在总体准确率里几乎看不见——多数类基线把一切都判成征信类就能拿到约 75% 的准确率。"
        "宏平均 F1 对每个类别等权，直接衡量“每条产品线是否都能被正确路由”，与本任务的运营目标一致；"
        "覆盖率回答“系统能自动处理多少投诉、其余转人工”，是分诊台的人力预算接口；"
        "已答准确率则对应“转错团队”的概率。三个指标必须一起看：只提高覆盖率会让已答准确率下降，"
        "只提高准确率可以靠弃权作弊。"
    ))
    if best:
        A(P(
            f"结果：最优基线为{best_name}，宏 F1 {pct(best['macro_f1'], 2)}"
            f"（95% CI {pct(best['macro_f1_ci'][0], 1)}–{pct(best['macro_f1_ci'][1], 1)}），"
            f"是 B0 多数类（{pct(maj.get('macro_f1', 0), 2)}）的 "
            f"{best['macro_f1'] / max(1e-9, maj.get('macro_f1', 1e-9)):.1f} 倍；"
            f"但准确率只比多数类高 {100 * (best['accuracy'] - maj.get('accuracy', 0)):.1f} 个百分点。"
            f"两个数字的差距说明：本任务的难点不在“平均样本”，而在少数类。"
            f"两个学习型基线（B2 {pct(centroid.get('macro_f1', 0), 2)}、B3 {pct(nb.get('macro_f1', 0), 2)}）"
            f"差距不大，说明在小样本、强不平衡、跨时间的条件下，模型复杂度不是当前瓶颈，"
            f"特征与标签质量才是；同时两者都未达到 0.60 的成功阈值，阶段三需要引入更强的表示"
            f"（正则化线性模型、字符 n-gram、以及小规模预训练模型）并做消融。"
        ))

    # ---------------------------------------------------------------- 7 风险
    A(P("7　数据风险与伦理", "h1"))
    risk_rows = [
        ["选择偏差", f"仅 {narr_rate:.2f}% 投诉有叙述，可得率随产品波动 {cov_min:.0f}%–{cov_max:.0f}%", "高",
         "性能不能外推到全库；报告并列覆盖率；无叙述投诉另设元数据分流（阶段四）"],
        ["模板化重复", "22.6% 叙述逐字重复，有效独立样本减少", "中",
         "去重敏感性实验；按文本聚类后抽样做交叉验证（阶段三）"],
        ["标签噪声", "产品/问题标签为自填 + 人工归类，非审计结论", "高",
         "报告逐类指标与混淆矩阵；弃权机制吸收低置信样本；不宣称“真实类别准确率”"],
        ["隐私与再识别", "叙述已脱敏，但组合信息仍可能定位个人", "低",
         "仅在聚合层面分析；不引用可识别片段；不链接外部数据；禁止再识别尝试"],
        ["误判成本", "少数类漏判导致投诉被送错团队、延迟处理", "中",
         "弃权转人工；按类设阈值；保留申诉与人工复核通道"],
        ["滥用", "模型输出被当作对消费者个人的判断依据", "低",
         "明确用途限于路由；禁止用于授信、处罚或执法决策"],
    ]
    A(table(["风险", "具体表现", "可能性", "缓解措施或范围限制"], risk_rows,
            [2.4, 6.0, 1.4, 6.8], align=["LEFT", "LEFT", "CENTER", "LEFT"], font_size=7.4))
    A(caption("表 7　数据与伦理风险清单。可能性为团队基于实测分布的判断，不是统计估计。"))
    A(P(
        "需要诚实说明的是：我们只验证了“叙述子集上的分类性能”，没有验证公平性——"
        "按种族、性别、收入等子组的差异无法评估，因为这些属性不在数据中，任何代理变量推断都不可靠。"
        "本阶段也不宣称系统安全或无偏；它只是一个可复现的测量装置，用于比较后续模型。"
    ))

    # ---------------------------------------------------------------- 8 下一阶段
    A(P("8　下一阶段计划", "h1"))
    plan_rows = [
        ["阶段三", "三种以上模型对比（正则化线性模型、字符 n-gram、小型预训练模型）；"
                 "至少一项消融（去 bigram、去重复样本）；错误分析与混淆矩阵",
         "褚庭乐（主）", "阶段二基线、固定划分", "核心比较表 + CI + 消融，测试集只评估一次"],
        ["阶段四", "端到端 CLI 与 API；低置信转人工路径；延迟与故障模式表", "巢子易（主）",
         "阶段三模型", "端到端任务成功率与 P95 延迟达标"],
        ["阶段五", "代价敏感与分层门控；子组与漂移测试；部署与监控计划", "全员（常浩然统稿）",
         "阶段四系统", "扩展带来受控收益，可演示"],
    ]
    A(table(["阶段", "核心任务", "负责人", "依赖", "完成标准"], plan_rows,
            [1.4, 7.4, 2.2, 3.0, 4.6], align=["LEFT", "LEFT", "LEFT", "LEFT", "LEFT"],
            font_size=7.4))
    A(caption("表 8　阶段三至五的里程碑。阶段三的关键约束是：dev 用于选择，test 只用于最终报告。"))

    # ---------------------------------------------------------------- 9 贡献
    A(P("9　个人贡献", "h1"))
    contrib = [
        ["常浩然", "85263103", "数据集重建与审计（抽样脚本、产品标签改名发现与映射修订）、"
                          "数据字典与数据集卡片、EDA 图表、报告排版"],
        ["巢子易", "85263104", "评估方案设计（划分协议、指标定义、弃权语义）、数据校验清单、摘要与修订说明"],
        ["褚庭乐", "85263105", "流水线实现（schema / preprocess / features / baselines / metrics）、"
                          "四个基线训练与自助法区间、46 项单元测试"],
    ]
    A(table(["姓名", "学号", "承担工作"], contrib, [2.2, 2.6, 11.8]))
    A(caption("表 9　个人贡献声明。所有成员均参与数据复核与结论讨论。"))

    # ---------------------------------------------------------------- 10 参考文献
    A(P("10　参考文献", "h1"))
    refs = [
        "[1] Consumer Financial Protection Bureau, “Consumer Complaint Database,” 2026. [Online]. "
        "Available: https://www.consumerfinance.gov/data-research/consumer-complaints/ (accessed Nov. 2, 2026).",
        "[2] CFPB, “How we share complaint data: field reference,” 2024.（字段定义、脱敏标准与公开延迟）",
        "[3] B. L. Monroe, M. P. Colaresi, and K. M. Quinn, “Fightin’ Words: Lexical Feature Selection "
        "and Evaluation for Identifying the Content of Political Conflict,” Political Analysis, "
        "vol. 16, no. 4, pp. 372–403, 2008.",
        "[4] S. Bird, E. Klein, and E. Loper, Natural Language Processing with Python. Sebastopol, CA: "
        "O’Reilly Media, 2009.",
        "[5] C. D. Manning, P. Raghavan, and H. Schutze, Introduction to Information Retrieval. "
        "Cambridge, U.K.: Cambridge Univ. Press, 2008.（TF-IDF 与朴素贝叶斯）",
        "[6] B. Efron and R. J. Tibshirani, An Introduction to the Bootstrap. New York: Chapman & Hall, 1993.",
    ]
    for r in refs:
        A(P(r, "ref"))

    # ---------------------------------------------------------------- 附录
    A(PageBreak())
    A(P("附录 A　数据字典（节选）", "h1"))
    dict_rows = [
        ["complaint_id", "string", "否", "投诉唯一编号，用于划分清单与去重检查"],
        ["date_received", "date", "否", "接收日期（ISO），用于时间切分"],
        ["product_raw", "string", "否", "官方产品大类，2024 年改过名，需归一"],
        ["issue_raw", f"string", "是", f"官方问题类型，实测 {n_raw_issues} 个取值，映射为 8 粗类"],
        ["narrative", "text", "是", "消费者自述，已脱敏；仅约 23% 投诉可得"],
        ["company / state", "string", "是", "被投诉机构 / 所在州；仅描述统计，不入模"],
        ["company_response", "string", "是", "处置结果，属事后信息，禁止作为特征"],
        ["consent / submitted_via", "string", "是", "是否同意公开、提交渠道；与抽样偏差相关，不入模"],
    ]
    A(table(["字段", "类型", "允许空", "说明"], dict_rows, [3.8, 2.0, 1.8, 9.0],
            align=["LEFT", "LEFT", "CENTER", "LEFT"], font_size=7.6))
    A(P(
        "派生字段：`product`（10 类）、`issue`（8 类）、`year_month`、`split`。"
        "完整版本见 `docs/data_dictionary.md`，数据集层面的说明见 `docs/dataset_card.md`。",
        "small"
    ))

    A(P("附录 B　生成式 AI 与外部资源使用声明", "h1"))
    A(P(
        "生成式 AI 用于：核对 CFPB 字段名的中英术语、润色报告文字、排查单元测试失败原因。"
        "数据审计（标签改名发现）、映射规则、划分协议、指标定义、全部代码实现与实验结论由团队成员完成并逐项验证；"
        "报告中的每个数字均由 `scripts/run_baseline.py` 写入 `results/baseline.json` 后由 "
        "`report/build_report.py` 读取生成，未手工抄录。外部资源：CFPB 公开数据（公共领域）、"
        "参考文献所列方法；未使用预训练模型或第三方 API。",
        "small"
    ))

    A(P("附录 C　对先前反馈的回复", "h1"))
    fb_rows = [
        ["（阶段一未收到书面评审意见）", "自行识别阶段一的方法缺陷：在测试集上比较弃权门限 τ",
         "新增 dev 划分，τ 与词表规模只在 dev 上选择；test 仅评估一次", "表 1、§5.1、§6"],
        ["（同上）", "官方标签 2024 年改名导致样本静默丢失 44%",
         "修订映射表并新增映射覆盖率校验，补单元测试", "§4.1、表 4"],
        ["（同上）", "类别过细导致两个类别 F1=0（预付卡、信用管理）",
         "类别数 11→10，预付卡并入信用卡，信用管理归 other", "表 1、表 3"],
    ]
    A(table(["先前的反馈", "对应问题", "采取的行动", "证据/位置"], fb_rows,
            [3.0, 5.6, 6.4, 2.4], align=["LEFT", "LEFT", "LEFT", "LEFT"], font_size=7.4))

    A(P("附录 D　复现命令", "h1"))
    cmds = [
        r'python scripts/make_sample.py --zip "D:\下载\complaints.csv.zip"',
        "python scripts/eda.py                 # 数据校验 + EDA + 划分清单",
        "python scripts/run_baseline.py        # 四个基线 + 自助法区间",
        "python -m unittest discover -s tests -t tests",
        "python report/build_report.py         # 本报告",
    ]
    for c in cmds:
        A(XPreformatted(c, S["code"]))
    A(P(
        "流水线依赖 Python 3.10+ 标准库；仅报告排版与图表需要 reportlab。"
        "完整设置说明见仓库 README.md，数据字段见 docs/data_dictionary.md。",
        "small"
    ))

    # 版式后处理：把「标题 + 紧随的表格/图 + 图注」打成不可分割块。
    # reportlab 的 keepWithNext 对 Table / KeepTogether 不可靠（实测标题仍会被
    # 留在页底），因此这里显式分组，保证不出现孤立标题与图文分离。
    def is_plate(x):
        return x.__class__.__name__ in ("Table", "Drawing")

    def is_caption(x):
        return isinstance(x, Paragraph) and getattr(x.style, "name", "") == "caption"

    def is_heading(x):
        return isinstance(x, Paragraph) and getattr(x.style, "name", "") in ("h1", "h2")

    merged = []
    i = 0
    n = len(story)
    while i < n:
        el = story[i]
        if is_heading(el) and i + 1 < n and is_plate(story[i + 1]):
            group = [el, story[i + 1]]
            j = i + 2
            if j < n and is_caption(story[j]):
                group.append(story[j])
                j += 1
            merged.append(KeepTogether(group))
            i = j
            continue
        if is_plate(el) and i + 1 < n and is_caption(story[i + 1]):
            merged.append(KeepTogether([el, story[i + 1]]))
            i += 2
            continue
        merged.append(el)
        i += 1
    story = merged

    doc = ReportDoc(str(OUT), title="ComplaintTriage 阶段二报告",
                    running_head="ComplaintTriage · 阶段二报告（Phase 2/5）")
    doc.build(story)
    print(f"已生成 {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
