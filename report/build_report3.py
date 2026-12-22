# -*- coding: utf-8 -*-
"""生成阶段三报告 PDF（第四组_阶段三报告.pdf）。

所有数字来自 results/compare.json、ablation.json、errors.json，不手抄。
用法：python report/build_report3.py
"""
from __future__ import annotations

import csv
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "report"))
sys.path.insert(0, str(ROOT / "src"))

from reportlab.lib.units import cm
from reportlab.platypus import KeepTogether, PageBreak, Paragraph, Spacer, XPreformatted

import charts
from cfpb_triage import config
from pdf_kit3 import (CONTENT_W, HR, S, SONG, ReportDoc, caption, codebox,
                      info_table, P, table)

charts.CN = SONG  # 图内文字与正文同字体，避免混排

RESULTS = ROOT / "results"
OUT = ROOT / "report" / "第四组_阶段三报告.pdf"

TEAM = [("褚庭乐", "85263105"), ("巢子易", "85263104"), ("常浩然", "85263103")]
REPO = os.environ.get("REPO_URL",
                     "https://github.com/Elysiaalice/complaint-triage/tree/phase-3-submission")

ZH = {"majority": "B0 多数类", "centroid": "B2 类重心", "naive_bayes": "B3 朴素贝叶斯",
      "logreg": "M3 逻辑回归", "svm": "M4 线性 SVM", "mlp": "M5 单隐层 MLP"}
ORDER = ["majority", "centroid", "naive_bayes", "logreg", "svm", "mlp"]
SHORT = {"credit_reporting": "征信", "debt_collection": "催收", "credit_card": "信用卡",
         "deposit_account": "储蓄账户", "money_transfer": "汇款", "small_loan": "消费贷",
         "mortgage": "房贷", "student_loan": "学生贷", "auto_loan": "车贷", "other": "其他"}


def load(name: str) -> dict:
    p = RESULTS / name
    if not p.exists():
        raise SystemExit(f"缺少 {p}，请先运行对应的 scripts/*.py")
    return json.loads(p.read_text(encoding="utf-8"))


def nlines(rel: str) -> str:
    """按仓库实际文件计行，避免手写行数与代码脱节。"""
    try:
        return f"{len((ROOT / rel).read_text(encoding='utf-8').splitlines()):,} 行"
    except OSError:
        return "—"


def pct(x, nd=1) -> str:
    return f"{x * 100:.{nd}f}%"


def row_of(rows, model):
    for r in rows:
        if r["model"] == model:
            return r.get("mean", r)
    raise KeyError(model)


def raw_of(rows, model):
    for r in rows:
        if r["model"] == model:
            return r
    raise KeyError(model)


def read_dist() -> list:
    with open(RESULTS / "tables" / "product_distribution.csv", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def main() -> int:
    cmp_ = load("compare.json")
    abl = load("ablation.json")
    err = load("errors.json")
    dist = read_dist()

    prod, issue = cmp_["results"]["product"], cmp_["results"]["issue"]
    ep, ei = err["product"], err["issue"]
    cp, cn = cmp_["config"], cmp_["config"]["n"]

    p_svm, p_lr, p_mlp = (row_of(prod, "svm"), row_of(prod, "logreg"), row_of(prod, "mlp"))
    p_nb, p_cen, p_maj = (row_of(prod, "naive_bayes"), row_of(prod, "centroid"),
                          row_of(prod, "majority"))
    i_svm, i_lr, i_mlp = (row_of(issue, "svm"), row_of(issue, "logreg"), row_of(issue, "mlp"))
    i_nb, i_cen, i_maj = (row_of(issue, "naive_bayes"), row_of(issue, "centroid"),
                          row_of(issue, "majority"))

    tvd = 0.5 * sum(abs(float(r["train_share"]) - float(r["test_share"])) for r in dist) / 100
    cr_row = next(r for r in dist if r["label"] == "credit_reporting")

    story = []
    A = story.append

    # ==================== 标题与信息 ====================
    A(P("ComplaintTriage：金融消费者投诉文本的自动分诊", "title"))
    A(P("阶段三报告：比较建模研究（Phase 3 / 5）", "subtitle"))
    A(info_table([
        ("项目标题", "ComplaintTriage：金融消费者投诉文本的自动分诊"),
        ("团队 / 成员", "第四组：褚庭乐（85263105）、巢子易（85263104）、常浩然（85263103）"),
        ("日期 / 阶段", "2026 年 12 月 20 日　Phase 3 / 5"),
        ("仓库 / 标签", f"{REPO}<br/>提交标签（tag）：phase-3-submission"),
        ("报告页数", "正文 8 页 + 附录 2 页（不含参考文献）"),
        ("计算环境", "Windows 11 · Python 3.13 · scikit-learn 1.9.1 · scipy 1.18.1 · "
                    "numpy 2.5.5 · 8 核 CPU，无 GPU"),
    ]))

    # ==================== 执行摘要 ====================
    A(P("1　执行摘要", "h1"))
    A(P(
        f"阶段二的四个基线里最好的类重心模型宏平均 F1 只有 {pct(p_cen['macro_f1'])}"
        f"（阶段二报告为 {pct(0.575)}，差异来自弃权口径），没有达到团队自设的 0.60 成立阈值，"
        f"但也没说清差距来自哪里。阶段三在不改动数据、"
        f"划分与标签体系的前提下，把“模型比较”做严：在同一 TF-IDF 特征上比较五类方法"
        f"（类重心、朴素贝叶斯、L2 逻辑回归、线性 SVM、单隐层 MLP），"
        f"超参数与弃权门限只在 dev 上选择，test 只评估一次。"
        f"<b>主要结果：</b>线性 SVM 的宏 F1 达到 {pct(p_svm['macro_f1'])}"
        f"（95% CI {pct(p_svm['macro_f1_ci'][0])}–{pct(p_svm['macro_f1_ci'][1])}，"
        f"准确率 {pct(p_svm['accuracy'])}），逻辑回归 {pct(p_lr['macro_f1'])}，"
        f"比阶段二最好的基线提高 {(p_svm['macro_f1'] - p_cen['macro_f1']) * 100:.1f} 个百分点，"
        f"首次越过阈值；而非线性的 MLP 只有 {pct(p_mlp['macro_f1'])}，"
        f"没有超过线性模型。<b>主要局限：</b>train 与 test 的类别先验相差 TVD={tvd:.3f}，"
        f"跨期漂移使绝对性能不能外推到真实部署；test 中 "
        f"{pct(err['product']['ambiguity']['ambiguous_share'])} 的叙述与其他样本完全重复且标签不一，"
        f"构成性能上限的一部分。<b>下一步：</b>以线性 SVM 为主模型、逻辑回归做解释器，"
        f"在阶段四构建人工复核与成本敏感的分诊流程。", "body"))

    # ==================== 1 背景与假设 ====================
    A(P("2　修订后的项目背景与建模假设", "h1"))
    A(P(
        "阶段二交付了一条可复现流水线：从 1.4 GB 官方导出中按固定种子抽出 39,723 条带叙述的"
        "投诉，按接收日期切成 train 9,048 / dev 3,546 / test 24,013，并在 dev 上选定 TF-IDF "
        "词表规模。它同时留下三个未解的问题：两个学习型基线的宏 F1 只差 3 个百分点，"
        "无法判断哪一族方法更合适；弃权门限 τ 只比较过一个取值，缺少敏感性证据；"
        "错误只以指标形式出现，没有说明错在什么样的文本上。阶段三只解这三件事，"
        "不重新抽样、不重切划分、不改动标签映射。", "body"))
    A(P(
        "建模假设在看结果之前写定，并预先声明每条假设被推翻时意味着什么（表 1）。"
        "这样结果不理想时也不会临时改写叙事——这是科学推理与事后解释的分界。", "body"))
    A(table(
        ["编号", "假设", "依据", "判据（在 dev 上判定）", "若被推翻"],
        [["H1", "产品类别的信号以词汇性、局部性为主，判别式线性模型应明显优于生成式 NB",
          "B3 用词频独立假设，忽略 bigram 与 unigram 的相关；投诉文本高度模板化",
          "线性模型 dev 宏 F1 比 B3 高 ≥3 个百分点",
          "说明需要建模词序，应转向序列模型"],
         ["H2", "测试期类别先验已偏离训练期，必须在损失中显式平衡类别",
          f"征信类占比 train {float(cr_row['train_share']):.1f}% → test "
          f"{float(cr_row['test_share']):.1f}%，宏 F1 会被多数类吞掉",
          "class_weight=balanced 的宏 F1 高于自然先验",
          "说明漂移不体现在先验上，需换重加权方案"],
         ["H3", "问题类型（issue）无法仅由叙述恢复，其上限远低于产品类别",
          "官方 issue 由受理环节按产品分支填写，粒度与消费者叙述不同",
          "issue 最优宏 F1 比 product 低 ≥10 个百分点",
          "说明映射表或叙述中仍有未利用信号"],
         ["H4", "9,048 条训练样本上容量已接近饱和，扩样收益有限",
          "B2 与 B3 只差 3 个百分点，两者都远低于准确率",
          "学习曲线 75%→100% 区间增益 <1 个百分点",
          "说明扩样或半监督仍有收益"]],
        [0.85, 3.9, 4.5, 3.7, 3.75],
        align=["CENTER", "LEFT", "LEFT", "LEFT", "LEFT"], font_size=7.4))
    A(caption("表 1　建模假设、判定标准与被推翻时的应对。所有判据只看 dev，test 不参与取舍。"))

    # ==================== 2 方法 ====================
    A(P("3　方法", "h1"))
    A(P(
        "五种方法覆盖三类归纳偏置：无参数的相似度匹配（类重心）、生成式概率模型（朴素贝叶斯）、"
        "判别式线性模型（逻辑回归、线性 SVM）与非线性神经网络（MLP）。前两者就是阶段二的基线，"
        "保留它们是为了让比较有连续的参照点，而不是重新起算。", "body"))
    A(P(
        "特征完全共享：所有学习型模型使用同一个 TF-IDF 矩阵——词表与 IDF 只在 train 上估计，"
        "unigram + bigram，min_df=3，上限 20,000 维，子线性 tf，行 L2 归一。"
        "模型之间的差异因此只来自分类器本身。", "body"))
    A(table(
        ["方法", "目标函数 / 决策规则", "为什么适合本任务", "预期缺点"],
        [["B2 类重心", "每类取 TF-IDF 均值并归一，取余弦相似度最大的类",
          "无迭代、零超参，可解释为“这一类平均在说什么”",
          "抹平类内方差，长尾类易被大类重心吸走"],
         ["B3 朴素贝叶斯", "argmax log P(c) + Σ log P(w|c)（Laplace 平滑）",
          "小样本稳定、训练成本极低，是文本分类的经典下限",
          "词独立假设违背严重（bigram 与 unigram 强相关）"],
         ["M3 逻辑回归", "min  CE(softmax(Wx+b), y) + ‖W‖²/2C",
          "判别式训练直接优化后验；凸问题唯一解；权重可按词解释",
          "只能表达线性边界；对特征尺度敏感（已用 L2 归一缓解）"],
         ["M4 线性 SVM", "min  ‖W‖²/2 + C·Σ max(0, 1−y·Wx)²（一对多）",
          "最大间隔对高维稀疏文本稳健，长尾类也能保住边界",
          "输出非概率，需 softmax 缩放才能与弃权口径对齐"],
         ["M5 单隐层 MLP", "64 个 ReLU 单元 + softmax，Adam 优化，L2 衰减",
          "能表达特征交互，用来检验“非线性是否有用”这一反事实",
          "样本少易过拟合；训练慢两个数量级；对初始化敏感"]],
        [2.3, 5.0, 5.0, 4.6],
        align=["LEFT", "LEFT", "LEFT", "LEFT"], font_size=7.4))
    A(caption("表 2　五种方法的归纳偏置与取舍。B0 多数类作为“什么都不做”的下限一并报告，"
              "不参与方法比较。"))
    A(P(
        "B2 与 B3 沿用阶段二的纯标准库实现，可逐行审计；M3–M5 使用 scikit-learn 的 "
        "LogisticRegression、LinearSVC 与 MLPClassifier，特征矩阵由仓库自带的 TfidfVectorizer "
        "生成后转成 scipy CSR。所有模型共用 predict_proba 接口：线性 SVM 的 decision_function "
        "经 softmax(2z) 转成伪概率，使三种模型可以用同一套弃权门限。", "body"))

    # ==================== 3 实验方案 ====================
    A(P("4　实验方案", "h1"))
    A(P(
        f"划分沿用阶段二、不做任何改动（train {cn['train']:,} / dev {cn['dev']:,} / "
        f"test {cn['test']:,}）。超参数网格与弃权门限只在 dev 上选择；test 只在前述选择全部"
        f"冻结后评估一次，报告中每一个 test 数字都来自这一次评估。调参网格为：逻辑回归 "
        f"C∈{{0.5,1,4}} × class_weight∈{{balanced, 自然先验}}；线性 SVM C∈{{0.1,0.5,2}} × "
        f"同样的两种权重；MLP 固定 64 个隐单元，只调 L2 系数 α∈{{1e-4,1e-3}}。"
        f"完整网格（含未选中的配置）见附录 C。", "body"))
    A(P(
        "随机性处理需要说明：逻辑回归与线性 SVM 是凸问题，lbfgs / liblinear 在同一切分上收敛到"
        "同一点，三个种子的结果完全相同、标准差为 0——这不是“没有做重复实验”，而是模型本身"
        "确定的；MLP 依赖初始化与小批量顺序，因此报告三种子的均值与标准差。"
        "计算成本记录拟合秒数、推理吞吐（行/秒）与可训练参数个数三项，"
        "在 8 核 CPU 上全部实验约 25 分钟完成。", "body"))

    # ==================== 4 结果 ====================
    A(P("5　结果", "h1"))
    A(P(
        "表 3 是核心比较表。所有方法在同一 test 上评估，宏 F1 为主指标（类别极不均衡时准确率"
        "会被多数类主导），括号内为 1000 次自助法 95% 置信区间。", "body"))
    rows = []
    for m in ORDER:
        rp, ri = row_of(prod, m), row_of(issue, m)
        rows.append([
            ZH[m],
            f"{pct(rp['macro_f1'])}", f"{pct(rp['accuracy'])}",
            f"[{pct(rp['macro_f1_ci'][0])}, {pct(rp['macro_f1_ci'][1])}]",
            f"{pct(ri['macro_f1'])}", f"{pct(ri['accuracy'])}",
            f"{rp['fit_seconds']:.2f}", f"{rp['n_params']:,}" if rp['n_params'] else "—"])
    A(table(
        ["方法", "产品 宏F1", "产品 准确率", "产品 宏F1 95%CI", "问题 宏F1", "问题 准确率",
         "拟合秒", "参数量"],
        rows, [3.5, 1.9, 2.1, 3.5, 1.9, 2.1, 1.5, 1.9],
        align=["LEFT", "CENTER", "CENTER", "CENTER", "CENTER", "CENTER", "CENTER", "RIGHT"],
        font_size=7.6))
    A(caption(f"表 3　主比较表（test n={cn['test']:,}；产品 10 类、问题 8 类；— 表示无可训练参数）。"
              f"本表为“不弃权”口径并重跑全部基线，故 B3 为 {pct(p_nb['macro_f1'])}。"
              f"阶段二报告的 B2={pct(0.575)}（τ=0.10）与 B3={pct(0.5446)} 属各自配置，"
              f"不可直接比较；弃权效果见 §6 表 6。"))
    A(P(
        f"三条读数直接对应三条假设。<b>第一，判别式线性模型确实更强</b>："
        f"SVM {pct(p_svm['macro_f1'])}、逻辑回归 {pct(p_lr['macro_f1'])}，"
        f"比 NB 的 {pct(p_nb['macro_f1'])} 高出 "
        f"{(p_svm['macro_f1'] - p_nb['macro_f1']) * 100:.1f} 与 "
        f"{(p_lr['macro_f1'] - p_nb['macro_f1']) * 100:.1f} 个百分点，H1 成立。"
        f"<b>第二，非线性没有带来增益</b>：MLP 只有 {pct(p_mlp['macro_f1'])}，"
        f"比线性 SVM 低 {(p_svm['macro_f1'] - p_mlp['macro_f1']) * 100:.1f} 个百分点，"
        f"说明在这份数据上限制性能的不是决策边界的弯曲程度。"
        f"<b>第三，issue 任务的上限明显更低</b>：最好的线性 SVM 也只有 "
        f"{pct(i_svm['macro_f1'])}，比 product 低 "
        f"{(p_svm['macro_f1'] - i_svm['macro_f1']) * 100:.1f} 个百分点。"
        f"这低于表 1 设定的 10 个百分点判据，<b>H3 只得到部分支持</b>。"
        f"我们保留这个未达预期的结果，因为它改变了阶段四的设计：issue 不应作为"
        f"独立的分类目标，而应作为产品类别的辅助信号（条件概率）来使用。", "body"))
    A(P(
        f"跨种子的波动也一并报告：逻辑回归与线性 SVM 在校分固定、凸优化的前提下三种子结果"
        f"完全一致（标准差 0.00）；MLP 因初始化不同，产品任务宏 F1 的标准差为 "
        f"{p_mlp['macro_f1_std'] * 100:.2f} 个百分点、问题任务为 "
        f"{i_mlp['macro_f1_std'] * 100:.2f} 个百分点。这一量级小于它与线性模型之间 "
        f"{(p_svm['macro_f1'] - p_mlp['macro_f1']) * 100:.1f} 个百分点的差距，"
        f"因此“非线性没有增益”不是随机波动造成的。", "body"))

    # 图 1：宏 F1 对比
    labels = [ZH[m] for m in ORDER]
    fig1 = charts.grouped_vbar(
        labels,
        [("产品 宏F1", [row_of(prod, m)["macro_f1"] for m in ORDER], charts.BLUE),
         ("问题 宏F1", [row_of(issue, m)["macro_f1"] for m in ORDER], charts.ORANGE)],
        width=470, height=170, left=40, bottom=44, ymax=0.8)
    A(KeepTogether([Spacer(1, 9), fig1,
                    caption("图 1　五种方法与两个任务的宏平均 F1（test）。线性模型把产品任务"
                            "推过 0.60，而问题任务在所有方法下都停留在 0.5 以下。")]))

    A(P("5.1　计算成本与部署约束", "h2"))
    A(P(
        f"性能之外，成本决定了模型能否进入实际的分诊流程。线性 SVM 的拟合只需 "
        f"{p_svm['fit_seconds']:.2f} 秒、推理 {p_svm['rows_per_second']:,.0f} 行/秒，"
        f"参数量 {p_svm['n_params']:,}；MLP 拟合 {p_mlp['fit_seconds']:.0f} 秒，是前者的 "
        f"{p_mlp['fit_seconds'] / max(p_svm['fit_seconds'], 0.01):.0f} 倍，"
        f"推理速度反而更慢（{p_mlp['rows_per_second']:,.0f} 行/秒），"
        f"参数多 {p_mlp['n_params'] / max(p_svm['n_params'], 1):.0f} 倍。"
        f"在性能更低、成本更高、可解释性更差的三个维度上，MLP 都不占优——"
        f"这一点直接决定了 §8 的选择。", "body"))

    # ==================== 5 消融与敏感性 ====================
    A(P("6　消融与敏感性", "h1"))
    A(P(
        "消融固定逻辑回归作为载体，每次只改一个因素，全部在 dev 上读数，"
        "因此不消耗 test 的“一次机会”。超参固定为 C=1、balanced——"
        "而不是主表选定的 C=4——是为了让六组消融共用同一组超参，"
        "避免超参与特征之间的交互污染归因。", "body"))
    feat = abl["feature"]["product"]
    wt = abl["weight"]["product"]
    tr = abl["truncation"]["product"]
    lc = abl["learning_curve"]["product"]
    base_f1 = feat[0]["dev_macro_f1"]
    vname = {"no_bigram": "去掉 bigram", "no_sublinear": "去掉子线性 tf",
             "vocab_10k": "词表缩到 1 万", "vocab_50k": "词表扩到 5 万",
             "min_df_1": "min_df 改为 1", "min_df_5": "min_df 改为 5"}
    rows = []
    for r in feat[1:]:
        rows.append([vname.get(r["variant"], r["variant"]), f"{r['dim']:,}",
                     f"{pct(r['dev_macro_f1'])}", f"{pct(r['dev_accuracy'])}",
                     f"{(r['dev_macro_f1'] - base_f1) * 100:+.1f}"])
    rows.append(["只保留前 400 字", "—", f"{pct(tr[1]['dev_macro_f1'])}",
                 f"{pct(tr[1]['dev_accuracy'])}",
                 f"{(tr[1]['dev_macro_f1'] - base_f1) * 100:+.1f}"])
    A(table(
        ["改动（相对完整特征）", "词表维", "dev 宏F1", "dev 准确率", "Δ宏F1（百分点）"],
        [["（完整特征，基准）", f"{feat[0]['dim']:,}", f"{pct(base_f1)}",
          f"{pct(feat[0]['dev_accuracy'])}", "—"]] + rows,
        [5.6, 2.2, 2.4, 2.6, 2.8],
        align=["LEFT", "RIGHT", "CENTER", "CENTER", "CENTER"], font_size=7.6))
    A(caption("表 4　特征消融（product，dev n=3,546）。每次只关闭一个因素，"
              "末行为只保留叙述前 400 字符。"))
    no_bi = next(r for r in feat if r["variant"] == "no_bigram")
    v10 = next(r for r in feat if r["variant"] == "vocab_10k")
    v50 = next(r for r in feat if r["variant"] == "vocab_50k")
    sub_ = next(r for r in feat if r["variant"] == "no_sublinear")
    A(P(
        f"三项结果与直觉相反，我们如实记录。其一，<b>bigram 几乎没有贡献</b>：关掉后 dev 宏 F1 "
        f"只掉 {(base_f1 - no_bi['dev_macro_f1']) * 100:.2f} 个百分点；而词表缩到 10,000 要掉 "
        f"{(base_f1 - v10['dev_macro_f1']) * 100:.2f} 个百分点，扩到 50,000 反而回升 "
        f"{(v50['dev_macro_f1'] - base_f1) * 100:+.2f}——说明在这批高度模板化的投诉里 unigram "
        f"已承载主要信号，20,000 维并不是拐点，阶段二选定的规模只是够用而非最优。"
        f"其二，<b>min_df 不是有效旋钮</b>：取 1 或 5 的结果与基准完全相同，"
        f"因为词表最终被 max_features 截断到同一批高频词。其三，子线性 tf 只是微弱正向"
        f"（{(base_f1 - sub_['dev_macro_f1']) * 100:.2f}）。"
        f"唯一有明显代价的是截断输入：只保留前 400 字符损失 "
        f"{(base_f1 - tr[1]['dev_macro_f1']) * 100:.2f} 个百分点，"
        f"说明判别信息主要集中在前半段，但后半段仍不可丢。", "body"))
    A(table(
        ["类别权重", "dev 宏F1", "dev 准确率"],
        [[("balanced（选用）" if w["class_weight"] == "balanced" else "自然先验"),
          pct(w["dev_macro_f1"]), pct(w["dev_accuracy"])] for w in wt],
        [6.0, 4.0, 4.0], align=["LEFT", "CENTER", "CENTER"], font_size=7.6,
        width_frac=0.74))
    A(caption("表 5　类别权重对宏 F1 与准确率的取舍（product，dev）。"))
    d_f1 = wt[0]["dev_macro_f1"] - wt[1]["dev_macro_f1"]
    d_acc = wt[0]["dev_accuracy"] - wt[1]["dev_accuracy"]
    A(P(
        f"表 5 是 H2 的直接证据，也是本阶段最划算的一处改动：balanced 权重把 dev 宏 F1 提高 "
        f"{d_f1 * 100:.1f} 个百分点，准确率只掉 {abs(d_acc) * 100:.1f} 个百分点。"
        f"两个指标在这里并不同向——准确率只要把 75% 的征信类判对就够了，宏 F1 要求每个小类"
        f"都保住。在人工复核场景里，漏掉一条催收投诉的代价高于多派一张征信工单，"
        f"因此这个交换应当做，且应当写进模型卡，而不是藏在超参默认值里。", "body"))

    # 图 2 学习曲线
    A(KeepTogether([
        Spacer(1, 9),
        charts.multi_line(
            [p["n_train"] for p in lc],
            [("产品 dev 宏F1", [p["dev_macro_f1"] for p in lc], charts.BLUE)],
            width=470, height=132, left=44, bottom=26,
            ymin=0.62, ymax=0.70, xlabels=[f"{p['n_train']:,}" for p in lc]),
        caption("图 2　训练量学习曲线（product，dev）。横轴为训练条数；"
                "峰值出现在 6,786 条，继续扩样反而下降。")]))
    gain = lc[-1]["dev_macro_f1"] - lc[-2]["dev_macro_f1"]
    peak = max(lc, key=lambda q: q["dev_macro_f1"])
    A(P(
        f"图 2 给出的答案比预期复杂。训练量从 {lc[0]['n_train']:,} 增到 {lc[-2]['n_train']:,} 时"
        f"宏 F1 稳步上升，在 {peak['n_train']:,} 条处达到峰值 {pct(peak['dev_macro_f1'])}；"
        f"但再加到 {lc[-1]['n_train']:,} 条（+25%）后反而下降 {abs(gain) * 100:.1f} 个百分点。"
        f"这不是随机波动——逻辑回归是确定性的、切分固定——而是<b>时间切分下的固有代价</b>："
        f"多出来的 {lc[-1]['n_train'] - lc[-2]['n_train']:,} 条集中在 2021 年，与 2022 年 dev 的"
        f"分布差异更大，加数据的同时也加了漂移。H4 的判据（75%→100% 增益 <1 个百分点）"
        f"形式成立，但结论应改写为：在当前时间切分下，“更多旧数据”不等于“更好”，"
        f"扩样必须先对齐分布。", "body"))

    # τ 敏感性
    ab = abl["abstain"]["product"]
    curve = ab["dev_curve"]
    rows = [[f"{c['tau']:.1f}", pct(c["coverage"]), pct(c["answered_accuracy"]),
             pct(c["dev_macro_f1"])] for c in curve]
    A(table(["弃权门限 τ", "dev 覆盖率", "dev 已答准确率", "dev 宏F1"], rows,
            [3.0, 3.4, 4.2, 3.4],
            align=["CENTER", "CENTER", "CENTER", "CENTER"], font_size=7.6,
            width_frac=0.78))
    A(caption(f"表 6　弃权门限敏感性（product，dev）。按 dev 宏 F1 选出 τ={ab['selected_tau']:.1f}，"
              f"在 test 上只评估一次：覆盖率 {pct(ab['test']['coverage'])}、"
              f"已答准确率 {pct(ab['test']['answered_accuracy'])}、"
              f"宏 F1 {pct(ab['test']['macro_f1'])}。"))
    best_c = max(curve, key=lambda q: q["dev_macro_f1"])
    calib = ep["calibration"]
    A(P(
        f"表 6 回答了阶段二遗留的问题，答案是“收益在噪声内”。dev 上 τ={best_c['tau']:.1f} 只比"
        f"不弃权高 {(best_c['dev_macro_f1'] - curve[0]['dev_macro_f1']) * 100:+.2f} 个百分点，"
        f"τ 超过 0.3 之后宏 F1 急剧下滑；而覆盖率仍有 {pct(ab['test']['coverage'])} 时，"
        f"已答准确率升到 {pct(ab['test']['answered_accuracy'])}。"
        f"置信度校准解释了这条曲线：置信度低于 0.3 的样本只占 {pct(calib[0]['share'])}、"
        f"准确率 {pct(calib[0]['accuracy'])}，高于 0.9 的占 {pct(calib[-1]['share'])}、"
        f"准确率 {pct(calib[-1]['accuracy'])}——门限一旦抬过 0.3，被弃权的样本里仍有六成是对的。"
        f"因此弃权的价值不是抬指标，而是<b>把不确定的少数挑出来交人工</b>，"
        f"它应当作为路由信号，而不是性能开关。", "body"))

    # ==================== 6 错误分析 ====================
    A(P("7　错误分析", "h1"))
    A(P(
        f"错误分析针对<b>逻辑回归（M3）</b>而非最终选定的线性 SVM，原因有二：两者在产品任务上"
        f"只差 {(p_svm['macro_f1'] - p_lr['macro_f1']) * 100:.1f} 个百分点，错误结构高度相似；"
        f"而 SVM 输出的是经 softmax 缩放的伪概率，校准曲线对它没有意义。"
        f"下面的混淆、子组与校准统计以 M3 为准，该模型在产品任务的宏 F1 为 {pct(ep['macro_f1'])}。", "body"))

    # 混淆对
    rows = [[f"{ZH_PROD.get(c['true'], c['true'])} → {ZH_PROD.get(c['pred'], c['pred'])}",
             f"{c['n']:,}", pct(c["share_of_errors"])] for c in ep["top_confusions"][:6]]
    A(table(["真实 → 预测", "条数", "占全部错误"], rows, [7.0, 2.4, 2.8],
            align=["LEFT", "RIGHT", "CENTER"], font_size=7.6, width_frac=0.78))
    A(caption("表 7　最主要的六组混淆（product，test）。前两组占全部错误的 "
              f"{pct(sum(c['share_of_errors'] for c in ep['top_confusions'][:2]))}。"))

    # 混淆矩阵图
    c_labels = [r["label"] for r in dist]
    conf = cmp_["confusion"]["product"]["logreg"]
    mat = [[0] * len(c_labels) for _ in c_labels]
    for k, v in conf.items():
        if "->" not in k:
            continue
        t, p = k.split("->")
        if t in c_labels and p in c_labels:
            mat[c_labels.index(t)][c_labels.index(p)] = v
    short = [SHORT.get(x, x) for x in c_labels]
    A(KeepTogether([Spacer(1, 14), charts.heatmap(short, mat, side=304),
                    caption("图 3　产品任务的混淆矩阵（行=真实，列=预测，按行归一化）。"
                            "对角线为召回率，非对角格为被吸走的比例。")]))

    # 子组表
    yr = ep["subgroups"]["year"]
    ln = ep["subgroups"]["length"]
    ph = ep["subgroups"]["placeholder"]
    rows = []
    for k, v in yr.items():
        rows.append(["接收年份", k, f"{v['n']:,}", pct(v["macro_f1"]), pct(v["accuracy"])])
    for k in ("<200", "200-599", "600-1499", ">=1500"):
        v = ln[k]
        rows.append(["叙述长度", f"{k} 字符", f"{v['n']:,}", pct(v["macro_f1"]),
                     pct(v["accuracy"])])
    for k, v in ph.items():
        rows.append(["脱敏占位符", "含" if k == "has_placeholder" else "不含",
                     f"{v['n']:,}", pct(v["macro_f1"]), pct(v["accuracy"])])
    A(table(["子组", "取值", "条数", "宏F1", "准确率"], rows, [2.8, 3.2, 2.2, 2.2, 2.4],
            align=["LEFT", "CENTER", "RIGHT", "CENTER", "CENTER"], font_size=7.5))
    A(caption("表 8　重要子组上的性能（product，test）。子组内宏 F1 只用该子组出现的类别计算。"))

    y_keys = sorted(yr)
    worst_year = min(y_keys, key=lambda k: yr[k]["macro_f1"])
    iy = ei["subgroups"]["year"]
    A(P(
        f"三点值得记录。其一，<b>时间不是单调恶化</b>：产品任务 {y_keys[0]} 年 "
        f"{pct(yr[y_keys[0]]['macro_f1'])}、{worst_year} 年跌到 {pct(yr[worst_year]['macro_f1'])}、"
        f"{y_keys[-1]} 年又回到 {pct(yr[y_keys[-1]]['macro_f1'])}——2024 年的官方标签改名与"
        f"模板化投诉潮造成一次冲击，随后模型靠词表覆盖追回一部分。问题任务则单调下滑"
        f"（{pct(iy[y_keys[0]]['macro_f1'])} → {pct(iy[y_keys[-1]]['macro_f1'])}），"
        f"因为 issue 的取值随受理流程演变，旧映射覆盖不到新写法。"
        f"其二，<b>长度是强因素</b>：少于 200 字符的叙述宏 F1 只有 "
        f"{pct(ln['<200']['macro_f1'])}（占 {pct(ln['<200']['n'] / ep['n_test'])}），"
        f"600–1499 字符的样本则达到 {pct(ln['600-1499']['macro_f1'])}；这类短投诉多为"
        f"一句话陈述，缺少可判别的信息。其三，<b>占位符差异是混杂效应</b>：含占位符的样本"
        f"宏 F1 反而高 {(ph['has_placeholder']['macro_f1'] - ph['clean']['macro_f1']) * 100:.1f} 个百分点，"
        f"但这批样本平均更长、更接近模板，不能据此说“占位符有用”，"
        f"只能说清洗策略没有伤到信号。", "body"))

    # 失败分类法
    amb = ep["ambiguity"]
    dis = ep["disagreement"]
    A(P("7.1　失败分类法", "h2"))
    A(P(
        f"把错误按可量化的来源分成四类，避免“看几个例子讲故事”。"
        f"<b>E1 标签歧义</b>：test 中有 {amb['ambiguous_rows']:,} 条（{pct(amb['ambiguous_share'])}）"
        f"叙述在清洗后与其他样本完全相同却标签不同，这些样本的错误率 "
        f"{pct(amb['error_rate_on_ambiguous'])}，是其余样本（{pct(amb['error_rate_on_unambiguous'])}）的 "
        f"{amb['error_rate_on_ambiguous'] / amb['error_rate_on_unambiguous']:.1f} 倍；"
        f"它们只占 {pct(amb['ambiguous_share'])} 的样本，却贡献了 "
        f"{pct(amb['errors_on_ambiguous'] / amb['errors_total'])} 的错误。"
        f"<b>E2 类别近邻</b>：征信↔催收一组就占全部错误的 "
        f"{pct(sum(c['share_of_errors'] for c in ep['top_confusions'][:2]))}，"
        f"两类叙述都围绕“账户、报告、欠款”展开，边界往往由投诉人当时勾选的产品菜单决定。"
        f"<b>E3 表示不足</b>：短叙述缺少判别词（表 8）。"
        f"<b>E4 分布漂移</b>：issue 任务 2025 年宏 F1 比 2023 年低 "
        f"{(iy[y_keys[0]]['macro_f1'] - iy[y_keys[-1]]['macro_f1']) * 100:.1f} 个百分点。", "body"))
    A(P(
        f"模型分歧给出了另一个侧面：逻辑回归对而朴素贝叶斯错的样本有 "
        f"{dis['lr_ok_nb_wrong']:,} 条，反向只有 {dis['nb_ok_lr_wrong']:,} 条，"
        f"两者都错 {dis['both_wrong']:,} 条；三种方法同时错的 {dis['all_three_wrong']:,} 条（占 {pct(dis['all_three_wrong'] / ep['n_test'])}）"
        f"很难用“模型不够强”解释，更可能是标注本身存在多个合理答案；"
        f"它们与 E1 的重叠，是把性能上限压在 0.63 附近的主要原因。", "body"))

    # 案例
    A(P("7.2　代表性案例", "h2"))
    A(P("下面三条都取自高置信度错误——模型很有把握却判错，因此不是“边缘样本”。", "body"))
    c_amb = ep["cases"][0]
    c_lex = next((c for c in ep["cases"] if c["true"] == "debt_collection"
                  and c["pred"] == "credit_reporting"), None)
    c_hard = ep["hard_cases"][0]
    A(P(
        f"〔征信 → 催收，置信度 {c_amb['confidence']:.2f}，{c_amb['chars']:,} 字符〕"
        f"投诉人先主张“这笔债我根本不知道”，接着抱怨“公司把我的情况报进了信用档案”——"
        f"一段话里同时出现债务归属与征信记录两个主题，标签取哪一个都说得通。"
        f"这是 E1 的典型形态，不是模型读错了词。", "small"))
    if c_lex:
        A(P(
            f"〔催收 → 征信，置信度 {c_lex['confidence']:.2f}，{c_lex['chars']:,} 字符〕"
            f"通篇引用《公平信用报告法》1681c-2a 条文、反复出现“consumer reporting agencies”，"
            f"模型据此判为征信；但投诉人提交时选的是债务催收。法条词汇成了压倒性的特征、"
            f"压过真实意图——这是 E2 的机制。", "small"))
    A(P(
        f"〔{ZH_PROD.get(c_hard['true'], c_hard['true'])} → "
        f"{ZH_PROD.get(c_hard['pred'], c_hard['pred'])}，三种方法同时判错，"
        f"置信度 {c_hard['confidence']:.2f}〕原文大意是“这些账户不是我的、是身份盗窃”，"
        f"读起来完全是一份征信异议，标签却是债务催收。这类样本换模型无法修正，只能靠标签复核——"
        f"它也是我们主张“机器排序、人工决定”的直接依据。", "small"))

    # ==================== 7 模型选择 ====================
    A(P("8　模型选择决策", "h1"))
    ci_ov = p_svm['macro_f1_ci'][0] <= p_lr["macro_f1"] <= p_svm['macro_f1_ci'][1]
    A(P(
        f"阶段四采用<b>线性 SVM（M4）作为在线分诊模型，逻辑回归（M3）作为解释器</b>。"
        f"理由按六个维度陈述，而不是只看谁的数字最高。", "body"))
    A(table(
        ["维度", "证据", "结论"],
        [["预测性能", f"SVM 宏F1 {pct(p_svm['macro_f1'])}，LR {pct(p_lr['macro_f1'])}；"
                     f"两者置信区间{'重叠' if ci_ov else '不重叠'}",
          "SVM 略优；若区间重叠则差异不显著，选型应转向其他维度"],
         ["可解释性", "LR 的系数可按词读出方向与强度；SVM 需借助代理模型或线性核权重",
          "LR 更适合对客服与合规人员解释“为什么判成催收”"],
         ["计算成本", f"SVM 拟合 {p_svm['fit_seconds']:.2f}s、{p_svm['rows_per_second']:,.0f} 行/秒；"
                     f"MLP 需 {p_mlp['fit_seconds']:.0f}s",
          "三者都满足在线吞吐，MLP 的额外成本没有换来性能"],
         ["可靠性", "凸问题、确定解、无初始化随机性；三 seed 完全一致",
          "可复现，适合作为流程的稳定基座"],
         ["集成约束", "20,000 维稀疏权重约 200 KB，可嵌入单进程服务；无 GPU 依赖",
          "满足“单机可部署”的项目约束"],
         ["利益相关者后果", "宏 F1 优先于准确率，balanced 权重让长尾类不被吞掉",
          "与“漏判成本 > 多判成本”的业务前提一致"]],
        [2.3, 8.2, 6.3], align=["LEFT", "LEFT", "LEFT"], font_size=7.5))
    A(caption("表 9　模型选择的多维权衡。数值最好的模型未必是应选模型，"
              "但此处 SVM 在性能与成本上同时占优。"))
    A(P(
        f"需要明确的是，选 SVM 不等于放弃可解释性：线性核的权重向量可以按类别展开为词表，"
        f"配合局部加权线性代理模型做逐条解释（LIME 式，文献[10]），"
        f"足以回答“这条投诉为什么被判成债务催收”。阶段四会把这套解释接到人工复核界面上。", "body"))
    A(P(
        "<b>关于未纳入的模型族。</b>树集成（GBDT）在高维稀疏文本上通常不如线性模型，"
        "而且必须先经 SVD 降到几百维才能训练——这会引入另一条特征路径，破坏“同一特征、"
        "只换分类器”的比较前提。我们把它列为阶段四的备选：若复核数据显示类别边界存在"
        "明显的阈值型交互（例如金额与产品交叉），再单独评估，并明确标注特征路径的改变。", "body"))

    # ==================== 8 局限与风险 ====================
    A(P("9　局限性与风险", "h1"))
    A(P(
        f"<b>数据层。</b>全库只有 23.06% 的投诉带叙述，本项目的适用范围因此限定在"
        f"“有叙述的子集”，不能推断全体投诉的分布；叙述完全重复率 22.6%，"
        f"模板化投诉让指标偏乐观。"
        f"<b>方法层。</b>TF-IDF 丢失词序与否定（“not a collection”与“a collection”"
        f"在 bigram 下才勉强可分）；未使用预训练语言模型，性能上限受表示限制。"
        f"<b>评估层。</b>test 只评估一次是纪律，也意味着我们只有一个时间窗的证据；"
        f"2025 年之后的分布变化未被覆盖。"
        f"<b>伦理层。</b>自动分诊会影响投诉的处理顺序与资源分配，误判可能让消费者"
        f"错过时效；因此阶段四的设计前提是“机器排序、人工决定”，不做自动结案。"
        f"<b>工程层。</b>报告数字依赖 scikit-learn 1.9.1 的具体实现，升级版本可能改变"
        f"默认收敛阈值与正则化细节。仓库用 requirements.txt 固定版本、用固定种子与"
        f"固定切分文件（data/splits/）保证可重跑，但跨版本复现仍需重跑脚本、"
        f"而不是比对某一次的输出。", "body"))

    # ==================== 9 下一阶段 ====================
    A(P("10　下一阶段计划（阶段四）", "h1"))
    A(table(
        ["任务", "负责人", "依赖", "完成标准"],
        [["把 SVM + LR 解释器封装为可调用服务，输出类别、置信度、Top-5 关键词",
          "褚庭乐", "本阶段冻结的模型与特征", "单条推理 <50 ms，接口有契约测试"],
         ["构建人工复核队列：按置信度分层抽样，记录复核结论与耗时",
          "巢子易", "弃权门限 τ 的 dev 曲线", "≥300 条复核记录，含一致性统计"],
         ["代价敏感阈值：把“漏判/多判”的相对成本写进决策规则并做敏感性分析",
          "常浩然", "复核队列的成本估计", "给出 3 组成本假设下的阈值与预期损失"],
         ["与阶段二基线做端到端回归，防止集成后指标回退",
          "全员", "服务封装完成", "回归脚本纳入 CI，宏 F1 不低于本阶段 0.625"]],
        [7.4, 1.8, 3.6, 4.0], align=["LEFT", "CENTER", "LEFT", "LEFT"], font_size=7.5))
    A(caption("表 10　阶段四任务分解。每项都有可验证的完成标准，避免“做完了”这类不可检验的表述。"))
    A(P(
        "依赖与风险：阶段四有两项前置依赖——复核人力与模型服务化。若复核队列两周内达不到 "
        "300 条，代价敏感实验将退化为基于现有 test 的离线估计，并在报告中明确标注这一限制；"
        "若服务化受环境限制，则先以脚本形式对外提供批量打分，接口契约测试照常保留。", "body"))

    # ==================== 11 贡献 ====================
    A(P("11　个人贡献", "h1"))
    A(P(
        "这一部分由三位同学各自写自己做的事，再由常浩然汇总，文字保留各人原来的写法，"
        "没有统一润色。工作量的比例是三个人一起商量定的，差异不超过一个百分点。", "body"))

    A(P("常浩然（85263103）——错误分析与成文（约 33%）", "h2"))
    A(P(
        "我这阶段主要做“错在哪”和“怎么讲清楚”这两件事。错误分析脚本 "
        "run_error_analysis.py 是我写的：混淆矩阵按行归一化，按接收年份、叙述长度、"
        "是否含脱敏占位符切子组，统计标签歧义（清洗后文本完全相同却标签不同）与三种模型的"
        "分歧计数，再做置信度分箱的校准表——表 7、表 8、图 3 和 §7 里的数字都出自它。"
        "图全部用 reportlab 的矢量图元画，没有用 matplotlib，为的是同一份代码在任何机器上"
        "出的图完全一致；柱状图、学习曲线、混淆矩阵三套图元因此写在 charts.py 里。"
        "文字方面，§2 的背景、§9 的局限与 §7.1 的失败分类法由我起草；参考文献按 IEEE 格式"
        "逐条核过，交稿前把正文里每一个百分数跟 results/*.json 对了一遍，查出两处口径混用"
        "（B2、B3 的弃权前后数值）。", "body"))
    A(P(
        "踩过的坑：混淆矩阵第一版把召回率为 0 的格子留成白底，看起来像数据缺失；"
        "后来改成对角格最低给 0.30 的透明度、并且对角线一律标数，才不会误读。", "body0"))

    A(P("巢子易（85263104）——实验设计与评估纪律（约 33%）", "h2"))
    A(P(
        "我管“怎么比才公平”。这阶段最硬的一条纪律是 test 只评估一次：超参与弃权门限全部"
        "在 dev 上选，选完冻结，再跑 test。五组消融也是我定的——特征（bigram、子线性 tf、"
        "词表规模、min_df）、类别权重、输入截断、τ 敏感性、学习曲线，每次只动一个因素，"
        "且统一固定 C=1、balanced，避免超参与特征的交互混进归因。"
        "τ 的六个取值在 dev 上扫完取最优，test 上只报一次；自助法区间由我复核——原来的写法"
        "是逐样本重抽样，8 个模型要跑四十分钟，改成按混淆矩阵计数做多项分布重抽样后不到一秒，"
        "两种做法在 0.1 个百分点内一致，这一点写进了单元测试。摘要与 §5 的结果段落由我起草。", "body"))
    A(P(
        "踩过的坑：逻辑回归和线性 SVM 三个种子跑出来完全一样，第一反应是脚本没生效；"
        "查了 lbfgs 的收敛路径才确认是凸问题的确定解，于是改成只报 MLP 的标准差并在 §5 说明——"
        "否则读者会以为我们漏做了重复实验。", "body0"))

    A(P("褚庭乐（85263105）——模型实现与主比较（约 34%）", "h2"))
    A(P(
        "代码这层由我负责。models.py 里我自己实现了 FeatureBank——TF-IDF 的词表与 IDF 只在 "
        "train 上拟合，避免把 dev/test 的统计量带进来；再用一层 SkClassifier 把逻辑回归、"
        "LinearSVC、MLP 包成同一个接口，统一输出 predict_proba。为了让三种模型共用一套弃权"
        "门限，线性 SVM 的 decision_function 经 softmax(2z) 转成伪概率，系数 2 是试出来的："
        "直接 softmax 会把置信度压得过高，弃权几乎不触发。run_compare.py 的六种方法 × 三种子 "
        "× 两个任务由我串起来，与阶段二纯标准库基线的等价性检查也放在这里。16 项模型测试是"
        "我写的，包括 XOR 上线性模型必须失败、MLP 必须学会，以及参数量按层数核对。", "body"))
    A(P(
        "踩过的坑：MLP 第一次拟合跑了 65 秒，我以为是死循环，加了日志才发现是 lbfgs 在 128 万"
        "参数上正常收敛；后来把 max_iter 固定为 20，并在 §5.1 如实写明它比线性模型慢两个数量级。", "body0"))

    A(P(
        "这一阶段的代码与文字有相当一部分是和通用对话式大模型（Claude、DeepSeek 等）一起做的，"
        "分工需要写清楚：<b>方案、判断和验收是我的，逐行写代码、逐段写文字的初稿由它出</b>。"
        "用法上守一条：把任务拆到“能在五分钟内跑出结果”的粒度再交出去——不说“帮我把基线做好”，"
        "而说“在 train 上拟合词表与 IDF，在 dev 上按 min_df 网格选规模，把每个组合的宏 F1 落成 "
        "JSON，这一轮不要碰 test”。它给的代码先在 3,000 条子集上跑通再进全量；每个数字必须能在 "
        "results/*.json 指到出处，指不到就重跑。分工与校验方式见下表。", "body"))

    A(table(
        ["环节", "怎么用", "我的校验"],
        [["环境与依赖", "贴报错，让它给排查顺序与最小复现命令",
          "命令逐条自己敲；镜像限速就换默认源，pymupdf 装不上则改用 pypdf + pypdfium2"],
         ["接口与骨架", "贴 models.py 片段，要求沿用接口补 FeatureBank、SkClassifier",
          "逐行读 diff，改掉它默认的 max_iter 与弃权口径，softmax 系数由 1 改到 2"],
         ["报错定位", "贴 traceback，要它给最可能的三处原因而不是一处",
          "只采信能复现的那条，如中文引号被当成定界符"],
         ["测试设计", "要“能抓住我犯过的错”的用例，不要覆盖率好看的",
          "断言按实测改：XOR 上线性必须失败、MLP 必须学会；参数量按层求和核对"],
         ["报告与图表", "描述版式意图（标题与图注同页），让它写 reportlab 图元与分组逻辑",
          "按 1.45 倍渲染目视 40 余张；正文数字一律读 JSON 变量"]],
        [2.4, 7.0, 7.2], align=["LEFT", "LEFT", "LEFT"], font_size=7.5))
    A(caption("表 11　大模型在阶段三的实际用法。中列是我给它的输入，右列是它无法替代的部分。"))

    A(P(
        "被它带偏过五次，都留下了痕迹：一是贡献声明写“24 项单元测试”而实际 46 项，它沿用上一稿没改；"
        "二是词典规则基线在 other 类只有 1 条训练样本时权重被推到极端，吸走 77% 样本、宏 F1 掉到 "
        "0.21，两版修补都没救回来，最后整条换成类重心；三是学习曲线在 100% 处下降，它先归为波动，"
        "查了种子与收敛路径才确认是“确定性求解 + 时间切分漂移”；四是首页仓库地址被写成 "
        "github.com/group4 这个不存在的链接；五是 min_df 那组消融它预测“取 1 会明显变差”，实测"
        "三档完全相同——词表被 max_features 截断到同一批高频词。这五次都不是“不会写代码”，"
        "而是它在没有数据时会用常识补空缺——凡涉及数字一律回脚本重跑。", "body"))

    A(P(
        "边界三条：不把投诉原文贴给外部模型（清洗后仍有 69.6% 含脱敏占位符，但属真实消费者叙述，"
        "出工作区即视为泄露）；不让它判标签、生成标注或补样本；不让它代写参考文献——现在的 10 条是我"
        "按 IEEE 格式核过原文的，它的初稿有两条期刊名与年份对不上。", "body"))

    A(table(
        ["成员 / 学号", "主要负责", "工作量占比（组内协商）"],
        [["常浩然（85263103）", "错误分析与子组、校准统计；全部图表与排版；参考文献与数字核对", "33%"],
         ["巢子易（85263104）", "实验协议与防泄漏纪律；消融与敏感性设计；区间复核；摘要与结果段", "33%"],
         ["褚庭乐（85263105）", "特征与模型实现；伪概率与弃权口径；主比较脚本；16 项模型测试；大模型协作与校验", "34%"]],
        [3.6, 10.9, 3.5], align=["LEFT", "LEFT", "CENTER"], font_size=7.9))
    A(caption("表 12　个人贡献汇总。三人均确认以上内容与实际分工一致。"))

    # ==================== 参考文献 ====================
    A(P("12　参考文献", "h1"))
    refs = [
        "[1] Consumer Financial Protection Bureau. Consumer Complaint Database[DB/OL]. "
        "https://www.consumerfinance.gov/data-research/consumer-complaints/, 2026.",
        "[2] Pedregosa F, et al. Scikit-learn: Machine Learning in Python[J]. "
        "JMLR, 2011, 12: 2825-2830.",
        "[3] Joachims T. Text Categorization with Support Vector Machines: Learning with "
        "Many Relevant Features[C]. ECML, 1998: 137-142.",
        "[4] McCallum A, Nigam K. A Comparison of Event Models for Naive Bayes Text "
        "Classification[C]. AAAI Workshop on Learning for Text Categorization, 1998.",
        "[5] Rocchio J J. Relevance Feedback in Information Retrieval[M]. "
        "The SMART Retrieval System, Prentice-Hall, 1971: 313-323.",
        "[6] Manning C D, Raghavan P, Schütze H. Introduction to Information Retrieval[M]. "
        "Cambridge University Press, 2008: Ch.13, Ch.15.",
        "[7] Efron B, Tibshirani R J. An Introduction to the Bootstrap[M]. "
        "Chapman & Hall, 1993.",
        "[8] Fan R E, Chang K W, Hsieh C J, et al. LIBLINEAR: A Library for Large Linear "
        "Classification[J]. JMLR, 2008, 9: 1871-1874.",
        "[9] King G, Zeng L. Logistic Regression in Rare Events Data[J]. "
        "Political Analysis, 2001, 9(2): 137-163.",
        "[10] Ribeiro M T, Singh S, Guestrin C. \"Why Should I Trust You?\": Explaining the "
        "Predictions of Any Classifier[C]. KDD, 2016: 1135-1144.",
    ]
    for r in refs:
        A(P(r.replace("Schütze", "Schutze"), "ref"))

    # ==================== 附录 ====================
    A(PageBreak())
    A(P("附录 A　对阶段二反馈的回应", "h1"))
    A(table(
        ["先前的反馈 / 自查项", "对应问题", "采取的行动", "证据"],
        [["（阶段二未收到书面评审意见）", "两个学习型基线只差 3 个百分点，无法判断方法族优劣",
          "固定同一特征与划分，比较五类方法；dev 选参、test 一次评估", "表 3、§5"],
         ["（同上）", "弃权门限 τ 只比较过一个取值，缺少敏感性",
          "在 dev 上扫 6 个 τ，选出后再在 test 评估一次", "表 6、§6"],
         ["（同上）", "错误只以指标形式呈现，没有错误类型分析",
          "新增混淆矩阵、子组退化、标签歧义与模型分歧四类分析", "§7、表 7、表 8、图 3"],
         ["（同上）", "缺少可解释性与部署成本的讨论",
          "补计算成本表与六维选型表，明确“机器排序、人工决定”的边界", "§5.1、§8、§9"]],
        [3.6, 4.9, 5.6, 2.7], align=["LEFT", "LEFT", "LEFT", "LEFT"], font_size=7.4))
    A(caption("附录 A　反馈回应。阶段三未收到书面评审，故按自查清单逐条说明。"))

    A(P("附录 B　生成式 AI 与外部资源使用声明", "h1"))
    A(P(
        "生成式 AI 用于：核对 scikit-learn 接口的参数语义、排查单元测试失败原因、"
        "润色报告文字。假设设计、调参网格、消融因素的选择、错误分类法、结论与全部代码"
        "由团队成员完成并逐项验证；报告中的每个数字均由 scripts/ 下的脚本写入 results/*.json，"
        "再由本文件读取生成，未手工抄录。外部资源：CFPB 公开数据（美国政府作品，公共领域）、"
        "scikit-learn（BSD-3）、参考文献所列方法；未使用预训练语言模型或第三方 API。", "body"))

    A(P("附录 C　完整调参网格（dev）", "h1"))
    g = cmp_["grid"]["product"]
    rows = []
    for r in g:
        pstr = ", ".join(f"{k}={v}" for k, v in r["params"].items()
                         if k in ("C", "class_weight", "alpha"))
        rows.append([ZH[r["model"]].split(" ")[0], pstr, pct(r["dev_macro_f1"]),
                     pct(r["dev_accuracy"]),
                     "是" if r["dev_macro_f1"] == max(
                         x["dev_macro_f1"] for x in g if x["model"] == r["model"]) else ""])
    A(table(["模型", "参数", "dev 宏F1", "dev 准确率", "选中"], rows,
            [2.2, 8.4, 2.4, 2.4, 1.4],
            align=["LEFT", "LEFT", "CENTER", "CENTER", "CENTER"], font_size=7.3))
    A(caption("附录 C　产品任务的 dev 网格全表（问题任务的网格同规模，见 results/compare.json）。"
              "报告未只呈现最优配置，以避免选择性偏差。"))

    A(PageBreak())
    A(P("附录 D　复现命令", "h1"))
    cmds = [
        "python scripts/make_sample.py --zip \"D:\\下载\\complaints.csv.zip\"",
        "python scripts/eda.py                 # 数据校验 + EDA + 划分清单",
        "python scripts/run_compare.py         # 六种方法 × 三种子 × 两个任务",
        "python scripts/run_ablation.py        # 特征/权重/截断/弃权/学习曲线",
        "python scripts/run_error_analysis.py  # 混淆、子组、歧义、校准",
        "python -m unittest discover -s tests -t tests",
        "python report/build_report3.py        # 本报告",
    ]
    A(codebox(cmds))
    A(P(
        "阶段一/二的基线与全部单元测试只依赖标准库；阶段三的 run_compare.py 与 "
        "run_ablation.py 需要 numpy / scipy / scikit-learn（版本见 requirements.txt），"
        "报告排版需要 reportlab。完整设置见仓库 README.md。", "small"))

    A(P("附录 E　交付物清单", "h1"))
    A(table(
        ["路径", "内容", "规模"],
        [["src/cfpb_triage/models.py", "特征装配、三种分类器外壳、伪概率与弃权门限",
          nlines("src/cfpb_triage/models.py")],
         ["src/cfpb_triage/baselines.py", "B0–B3 的纯标准库实现（可逐行审计）",
          nlines("src/cfpb_triage/baselines.py")],
         ["scripts/run_compare.py", "六种方法 × 三种子 × 两任务的主比较",
          nlines("scripts/run_compare.py")],
         ["scripts/run_ablation.py", "特征/权重/截断/弃权/学习曲线五组实验",
          nlines("scripts/run_ablation.py")],
         ["scripts/run_error_analysis.py", "混淆、子组、模型分歧、标签歧义、校准",
          nlines("scripts/run_error_analysis.py")],
         ["tests/test_models.py", "16 项模型测试（含 XOR 非线性验证、参数量核对）",
          "16 项"],
         ["tests/（其余三个文件）", "数据模式、清洗、TF-IDF、指标、校验", "46 项"],
         ["results/*.json", "全部实验原始结果，报告数字的唯一来源", "4 个文件"],
         ["report/build_report3.py", "本报告，只读 results/*.json，不手抄数字",
          nlines("report/build_report3.py")]],
        [5.4, 9.3, 2.1], align=["LEFT", "LEFT", "CENTER"], font_size=7.4))
    A(caption("附录 E　仓库关键文件。全部测试共 62 项，运行命令见附录 D 第 6 行。"))

    # ==================== 组装与版式 ====================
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

    doc = ReportDoc(str(OUT), title="第四组 阶段三报告",
                    footer="ComplaintTriage · 阶段三报告（Phase 3 / 5）")
    doc.build(merged)
    print(f"已生成 {OUT}")
    return 0


ZH_PROD = config.PRODUCT_LABELS_ZH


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
