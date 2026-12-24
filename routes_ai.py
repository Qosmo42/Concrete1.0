# -*- coding: utf-8 -*-
"""AI 接口层：问答助手 / 智能定价 / 文案生成 / 供需匹配（双向）/ 数据报告 / 配置管理"""
import json

from flask import Blueprint, request

import ai_service
from models import db, Supply, Category, Intention
from routes_api import (ok, err, login_required, admin_required, roles_required,
                        build_overview, log_op, check_supply_own, check_intention_own)

ai_bp = Blueprint('ai_bp', __name__)


@ai_bp.route('/api/ai/status')
@login_required
def ai_status():
    return ok(ai_service.ai.status())


@ai_bp.route('/api/ai/config', methods=['GET', 'POST'])
@admin_required
def ai_config():
    if request.method == 'GET':
        cfg = ai_service.load_config()
        cfg['api_key_set'] = bool(cfg.get('api_key'))
        cfg['api_key'] = ai_service.mask_key(cfg.get('api_key'))
        return ok(cfg)
    d = request.get_json(silent=True) or {}
    d.pop('api_key_set', None)  # 前端附带的状态字段不入库
    # API Key 为空或仍是掩码值（未修改）时沿用已保存的 Key，避免掩码回写覆盖真实 Key
    key_in = str(d.get('api_key') or '').strip()
    if not key_in or '****' in key_in:
        d['api_key'] = ai_service.load_config().get('api_key', '')
    ai_service.save_config(d)
    ai_service.ai.reload()
    log_op('AI 服务', '修改', '更新大模型接入配置（%s · %s）' % (d.get('provider'), d.get('model')))
    return ok(ai_service.ai.status(), 'AI 配置已保存')


@ai_bp.route('/api/ai/test', methods=['POST'])
@admin_required
def ai_test():
    ok_flag, msg = ai_service.ai.test_connection()
    return ok({'ok': ok_flag, 'msg': msg})


@ai_bp.route('/api/ai/assistant', methods=['POST'])
@login_required
def ai_assistant():
    d = request.get_json(silent=True) or {}
    history = d.get('messages') or []
    if not history:
        return err('消息不能为空')
    ctx = json.dumps(build_overview(), ensure_ascii=False)
    try:
        reply = ai_service.ai.assistant_reply(history, context=ctx)
    except Exception as e:
        return err('AI 调用失败：%s' % e)
    return ok({'reply': reply})


def _supply_payload(s):
    return {'product_name': s.product_name,
            'category': s.category.name if s.category else '',
            'origin': s.origin.name if s.origin else '',
            'farmer': s.farmer.name if s.farmer else '',
            'quality': s.quality_grade, 'unit': s.unit,
            'quantity': s.quantity, 'price': s.price,
            'cert': s.origin.cert if s.origin else ''}


@ai_bp.route('/api/ai/price', methods=['POST'])
@roles_required('admin', 'farmer')  # 定价是农户的管理工具，采购商不可用
def ai_price():
    d = request.get_json(silent=True) or {}
    ref_low = ref_high = None
    if d.get('supplyId'):
        s, e = check_supply_own(d['supplyId'])
        if e:
            return e
        payload = _supply_payload(s)
        if s.category:
            ref_low, ref_high = s.category.ref_price_low, s.category.ref_price_high
        log_op('AI 服务', 'AI', '智能定价参考：' + s.product_name)
    else:
        payload = {k: d.get(k) for k in ('product_name', 'category', 'origin',
                                         'quality', 'unit', 'quantity') if d.get(k)}
        if d.get('categoryId'):
            c = db.session.get(Category, d['categoryId'])
            if c:
                ref_low, ref_high = c.ref_price_low, c.ref_price_high
    try:
        reply = ai_service.ai.price_advice(payload, ref_low, ref_high)
    except Exception as e:
        return err('AI 调用失败：%s' % e)
    return ok({'reply': reply})


@ai_bp.route('/api/ai/copy', methods=['POST'])
@roles_required('admin', 'farmer')  # 带货文案是农户的管理工具，采购商不可用
def ai_copy():
    d = request.get_json(silent=True) or {}
    if d.get('supplyId'):
        s, e = check_supply_own(d['supplyId'])
        if e:
            return e
        payload = _supply_payload(s)
        log_op('AI 服务', 'AI', '带货文案生成：' + s.product_name)
    else:
        payload = {k: d.get(k) for k in ('product_name', 'farmer', 'origin',
                                         'cert', 'quality') if d.get(k)}
        if not payload.get('product_name'):
            return err('请提供产品名称')
    try:
        reply = ai_service.ai.copywriting(payload)
    except Exception as e:
        return err('AI 调用失败：%s' % e)
    return ok({'reply': reply})


@ai_bp.route('/api/ai/match', methods=['POST'])
@roles_required('admin', 'buyer')  # 正向匹配是采购商的寻源工具，农户不可用
def ai_match():
    """正向匹配：采购意向 → 推荐货源"""
    d = request.get_json(silent=True) or {}
    it, e = check_intention_own(d.get('intentionId'))
    if e:
        return e
    sups = [s.to_dict() for s in Supply.query.filter_by(status='在售')]
    log_op('AI 服务', 'AI', '供需匹配（意向→货源）：' + (it.company or it.buyer_name))
    try:
        matches = ai_service.ai.match_intention(it.to_dict(), sups)
    except Exception as e:
        return err('AI 调用失败：%s' % e)
    return ok({'matches': matches})


@ai_bp.route('/api/ai/match-supply', methods=['POST'])
@roles_required('admin', 'farmer')  # 反向匹配是农户的找销路工具，采购商不可用
def ai_match_supply():
    """反向匹配：货源 → 推荐求购中的采购意向"""
    d = request.get_json(silent=True) or {}
    s, e = check_supply_own(d.get('supplyId'))
    if e:
        return e
    its = [i.to_dict() for i in Intention.query.filter_by(status='求购中')]
    log_op('AI 服务', 'AI', '供需匹配（货源→意向）：' + s.product_name)
    try:
        matches = ai_service.ai.match_supply(s.to_dict(), its)
    except Exception as e:
        return err('AI 调用失败：%s' % e)
    return ok({'matches': matches})


@ai_bp.route('/api/ai/report', methods=['POST'])
@login_required
def ai_report():
    log_op('AI 服务', 'AI', '生成经营数据智能报告')
    try:
        reply = ai_service.ai.data_report(build_overview())
    except Exception as e:
        return err('AI 调用失败：%s' % e)
    return ok({'reply': reply})
