# -*- coding: utf-8 -*-
"""全局配置：路径、随机种子、时间切分、标签映射。

所有实验参数集中在此文件，避免散落在脚本里；报告中的每个数字都由这里的
常量与 seed 决定，改动任何一项都会改变可复现结果。
"""
from __future__ import annotations

from pathlib import Path

# ---------------------------------------------------------------- 路径
ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
SAMPLE = DATA / "sample" / "complaints_sample.csv.gz"
SPLITS = DATA / "splits"
RESULTS = ROOT / "results"
FIGURES = RESULTS / "figures"
MODELS = ROOT / "models"          # 冻结的模型工件（阶段四）
LOGS = ROOT / "logs"              # 服务运行日志（阶段四）
ARTIFACT = MODELS / "triage-product-v1.pkl"
MANIFEST = MODELS / "triage-product-v1.manifest.json"

# ---------------------------------------------------------------- 随机性
SEED = 20261015
SAMPLE_P = 0.010486          # 叙述行抽样率（与阶段一一致）

# ---------------------------------------------------------------- 时间切分
TRAIN_START = "2015-03-01"
TRAIN_END = "2021-12-31"
DEV_START = "2022-01-01"
DEV_END = "2022-12-31"
TEST_START = "2023-01-01"
TEST_END = "2025-09-30"
# 与阶段一兼容的二段式切分（train 2015-03~2022-12 / test 2023-01~2025-09）
SPLIT_POINT = "2023-01-01"

# ---------------------------------------------------------------- 标签
# 18+ 个官方写法 -> 11 个归一类。注意：2024 年 CFPB 再次改过产品分类法，
# 出现 "Credit reporting or other personal consumer reports" 等新写法（占本样本 44%），
# 旧版代码只认历史写法，会把近一半数据静默丢弃——这是阶段二最重要的数据发现之一。
PRODUCT_MAP = {
    "Credit reporting, credit repair services, or other personal consumer reports": "credit_reporting",
    "Credit reporting or other personal consumer reports": "credit_reporting",
    "Credit reporting": "credit_reporting",
    "Credit repair services": "credit_reporting",
    "Credit card or prepaid card": "credit_card",
    "Credit card": "credit_card",
    "Prepaid card": "credit_card",
    "Checking or savings account": "deposit_account",
    "Bank account or service": "deposit_account",
    "Money transfer, virtual currency, or money service": "money_transfer",
    "Money transfers": "money_transfer",
    "Virtual currency": "money_transfer",
    "Debt collection": "debt_collection",
    "Mortgage": "mortgage",
    "Student loan": "student_loan",
    "Vehicle loan or lease": "auto_loan",
    "Payday loan, title loan, or personal loan": "small_loan",
    "Payday loan, title loan, personal loan, or advance loan": "small_loan",
    "Payday loan": "small_loan",
    "Consumer Loan": "small_loan",
    "Other financial service": "other",
    "Debt or credit management": "other",
}

PRODUCT_LABELS_ZH = {
    "credit_reporting": "征信报告",
    "debt_collection": "债务催收",
    "credit_card": "信用卡",
    "deposit_account": "银行/储蓄账户",
    "money_transfer": "汇款/虚拟货币",
    "small_loan": "消费/发薪日贷",
    "mortgage": "住房抵押贷款",
    "student_loan": "学生贷款",
    "auto_loan": "车贷/租赁",
    "other": "其他金融服务",
    "prepaid_card": "预付卡",
}

# 官方 Issue 取值实测 147 个（高基数、依赖产品大类）；这里把累计覆盖约 95% 的
# 高频取值显式映射为 8 个粗类，其余归 other_issue 并在报告中如实披露占比。
ISSUE_MAP = {
    # --- 征信报告错误
    "Incorrect information on your report": "credit_report_error",
    "Incorrect information on credit report": "credit_report_error",
    "Improper use of your report": "credit_report_error",
    "Problem with a company's investigation into an existing problem": "credit_report_error",
    "Problem with a credit reporting company's investigation into an existing problem": "credit_report_error",
    "Credit reporting company's investigation": "credit_report_error",
    "Unable to get your credit report or credit score": "credit_report_error",
    "Problem with fraud alerts or security freezes": "credit_report_error",
    "Credit monitoring or identity theft protection services": "credit_report_error",
    # --- 债务催收行为
    "Attempts to collect debt not owed": "debt_collection",
    "Cont'd attempts collect debt not owed": "debt_collection",
    "Written notification about debt": "debt_collection",
    "False statements or representation": "debt_collection",
    "Took or threatened to take negative or legal action": "debt_collection",
    "Taking/threatening an illegal action": "debt_collection",
    "Communication tactics": "debt_collection",
    "Disclosure verification of debt": "debt_collection",
    "Threatened to contact someone or share information improperly": "debt_collection",
    "Improper contact or sharing of info": "debt_collection",
    # --- 账户管理
    "Managing an account": "account_management",
    "Opening an account": "account_management",
    "Closing an account": "account_management",
    "Closing your account": "account_management",
    "Account opening, closing, or management": "account_management",
    "Problem caused by your funds being low": "account_management",
    "Problems caused by my funds being low": "account_management",
    "Deposits and withdrawals": "account_management",
    "Managing, opening, or closing your mobile wallet account": "account_management",
    "Trouble accessing funds in your mobile or digital wallet": "account_management",
    "Money was not available when promised": "account_management",
    # --- 账单与交易争议
    "Other transaction problem": "billing_dispute",
    "Problem with a purchase shown on your statement": "billing_dispute",
    "Problem with a purchase or transfer": "billing_dispute",
    "Unauthorized transactions or other transaction problem": "billing_dispute",
    "Problem with a lender or other company charging your account": "billing_dispute",
    "Fees or interest": "billing_dispute",
    "Charged fees or interest you didn't expect": "billing_dispute",
    "Unexpected or other fees": "billing_dispute",
    "Trouble using your card": "billing_dispute",
    "Trouble using the card": "billing_dispute",
    "Billing disputes": "billing_dispute",
    # --- 还款困难
    "Struggling to pay mortgage": "payment_trouble",
    "Struggling to repay your loan": "payment_trouble",
    "Struggling to pay your loan": "payment_trouble",
    "Struggling to pay your bill": "payment_trouble",
    "Loan modification,collection,foreclosure": "payment_trouble",
    "Loan modification, collection, foreclosure": "payment_trouble",
    "Repossession": "payment_trouble",
    "Can't repay my loan": "payment_trouble",
    "Problems when you are unable to pay": "payment_trouble",
    # --- 贷后服务
    "Trouble during payment process": "servicing",
    "Problem when making payments": "servicing",
    "Dealing with your lender or servicer": "servicing",
    "Dealing with my lender or servicer": "servicing",
    "Managing the loan or lease": "servicing",
    "Loan servicing, payments, escrow account": "servicing",
    "Problems at the end of the loan or lease": "servicing",
    "Problem with the payoff process at the end of the loan": "servicing",
    "Closing on a mortgage": "servicing",
    # --- 申请与审批
    "Getting a credit card": "application",
    "Applying for a mortgage or refinancing an existing mortgage": "application",
    "Getting a loan or lease": "application",
    "Getting the loan": "application",
    "Applying for a loan": "application",
    "Getting a loan": "application",
    "Application, originator, mortgage broker": "application",
}
ISSUE_OTHER = "other_issue"

ISSUE_LABELS_ZH = {
    "credit_report_error": "征信报告错误",
    "debt_collection": "催收行为",
    "account_management": "账户管理",
    "billing_dispute": "账单争议",
    "payment_trouble": "还款困难",
    "servicing": "贷后服务",
    "application": "申请/审批",
    "other_issue": "其他",
}

# 隐私/伦理：叙述中允许出现的脱敏占位符
REDACTION_TOKENS = ("XXXX", "XX/XX/XXXX", "{$", "XX/XX/XX")
MAX_NARRATIVE_CHARS = 20000
