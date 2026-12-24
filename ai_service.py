# -*- coding: utf-8 -*-
"""AI 服务层：通过 OpenAI 兼容接口接入大模型
兼容 DeepSeek / 智谱GLM / 通义千问 / Kimi / 本地 Ollama 等服务。
未配置 API Key 时自动进入【离线演示模式】：按内置算法与模板生成结果，
保证答辩演示不依赖外网也能完整展示 AI 功能。"""
import json
import os
import re
from datetime import datetime

import requests

CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'config.json')

DEFAULT_CONFIG = {
    'provider': 'DeepSeek',
    'base_url': 'https://api.deepseek.com/v1',
    'api_key': '',
    'model': 'deepseek-chat',
    'temperature': 0.7,
    'max_tokens': 1200
}


def mask_key(key):
    """API Key 掩码：仅保留前 4 位与后 4 位，避免明文回传前端"""
    key = key or ''
    if len(key) <= 8:
        return '****' if key else ''
    return key[:4] + '****' + key[-4:]


def load_config():
    cfg = {}
    try:
        with open(CONFIG_PATH, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except Exception:
        pass
    merged = dict(DEFAULT_CONFIG)
    merged.update(cfg or {})
    return merged


def save_config(cfg):
    merged = dict(DEFAULT_CONFIG)
    merged.update(cfg or {})
    with open(CONFIG_PATH, 'w', encoding='utf-8') as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)


def _extract_json(text):
    """从模型回复中提取 JSON（容忍 ```json 代码块）"""
    m = re.search(r'```(?:json)?\s*([\s\S]+?)```', text)
    raw = m.group(1) if m else text
    idxs = [i for i in (raw.find('['), raw.find('{')) if i >= 0]
    if idxs and min(idxs) > 0:
        raw = raw[min(idxs):]
    return json.loads(raw)


class AIService:
    """大模型统一调用封装"""

    def __init__(self):
        self.cfg = load_config()

    def reload(self):
        self.cfg = load_config()

    @property
    def configured(self):
        return bool(self.cfg.get('api_key'))

    def status(self):
        return {'configured': self.configured, 'provider': self.cfg.get('provider'),
                'model': self.cfg.get('model'), 'base_url': self.cfg.get('base_url')}

    def chat(self, messages, temperature=None, max_tokens=None):
        cfg = self.cfg
        url = cfg['base_url'].rstrip('/') + '/chat/completions'
        payload = {
            'model': cfg['model'],
            'messages': messages,
            'temperature': cfg.get('temperature', 0.7) if temperature is None else temperature,
            'max_tokens': max_tokens or cfg.get('max_tokens', 1200),
        }
        headers = {'Authorization': 'Bearer ' + cfg['api_key'],
                   'Content-Type': 'application/json'}
        resp = requests.post(url, json=payload, headers=headers, timeout=60)
        resp.raise_for_status()
        return resp.json()['choices'][0]['message']['content']

    def test_connection(self):
        if not self.configured:
            return False, '未配置 API Key，当前处于离线演示模式'
        try:
            reply = self.chat([{'role': 'user', 'content': '收到请只回复：连接成功'}],
                              max_tokens=16)
            return True, '连接成功，模型返回：%s' % reply.strip()[:50]
        except Exception as e:
            return False, '连接失败：%s' % e

    # ---------------- 功能1：AI 助农问答助手 ----------------
    def assistant_reply(self, history, context=''):
        system = ('你是"乡村特色农产品产销信息管理系统"内置的 AI 助农助手，'
                  '熟悉农产品种植、储存、定价、电商销售、惠农政策等内容。'
                  '回答要简洁实用、面向农户和采购商，适当分点。')
        if context:
            system += '\n以下是系统当前的实时经营数据，回答时可参考：\n' + context
        msgs = [{'role': 'system', 'content': system}] + history[-10:]
        if not self.configured:
            return self._mock_assistant(history)
        return self.chat(msgs, temperature=0.8)

    def _mock_assistant(self, history):
        last = ''
        for m in reversed(history):
            if m.get('role') == 'user':
                last = m.get('content', '')
                break
        kw_pairs = [
            (('价格', '定价', '卖多少'),
             '关于定价，建议您：\n1. 参考系统"品类管理"中的参考价区间，结合品质等级上下浮动 10%~20%；\n2. 采收初期市场供给少，可适当定高价，盛果期随行就市；\n3. 有绿色/有机认证的产品可溢价 30% 以上，记得在供货登记中标注认证信息。'),
            (('补贴', '政策', '扶持'),
             '常见惠农政策包括：耕地地力保护补贴、农机购置补贴、特色产业奖补、电商物流补贴等。建议：\n1. 咨询当地农业农村局或村委会了解申报窗口；\n2. 关注本系统"助农公告"栏目，我们会及时发布最新政策；\n3. 申报时准备好土地承包合同、惠农一卡通等材料。'),
            (('库存', '储存', '保鲜'),
             '库存管理建议：\n1. 叶菜类短期冷藏（0~4℃），尽快周转；\n2. 水果类分级分拣后分批出库，先售特级一级；\n3. 系统库存台账低于预警阈值会自动标红提醒，请及时补货或调整在售数量。'),
            (('卖', '销售', '渠道', '电商'),
             '拓宽销路的几个方向：\n1. 在本系统发布供货信息，对接采购商的采购意向；\n2. 开通电商平台店铺，主打"产地直发"；\n3. 与商超、社区团购建立稳定供货关系；\n4. 参加县里组织的农产品展销会。'),
        ]
        for keys, ans in kw_pairs:
            if any(k in last for k in keys):
                return '【离线演示模式】' + ans
        return ('【离线演示模式】您好！我是 AI 助农助手，可以问我：\n'
                '1. 农产品如何定价？\n2. 今年有哪些惠农补贴政策？\n'
                '3. 库存怎么储存保鲜？\n4. 怎么拓宽销路？\n'
                '（提示：在"AI 设置"中填入 DeepSeek API Key 后，即可接入真实大模型）')

    # ---------------- 功能2：智能定价参考 ----------------
    def price_advice(self, payload, ref_low=None, ref_high=None):
        if not self.configured:
            return self._mock_price(payload, ref_low, ref_high)
        system = ('你是农产品定价专家。根据给定的产品信息、品类参考价与市场常识，'
                  '给出建议售价区间和定价理由。输出：1)建议区间 2)三条理由 3)两条销售建议，共250字左右。')
        user = '产品信息：%s\n参考价区间：%s~%s 元/%s\n请给出定价建议。' % (
            json.dumps(payload, ensure_ascii=False), ref_low, ref_high,
            payload.get('unit', '斤'))
        return self.chat([{'role': 'system', 'content': system},
                          {'role': 'user', 'content': user}])

    def _mock_price(self, p, ref_low, ref_high):
        base = (ref_low + ref_high) / 2.0 if (ref_low and ref_high) else 5.0
        grade = p.get('quality', '一级')
        factor = {'特级': 1.25, '一级': 1.0, '二级': 0.8}.get(grade, 1.0)
        unit = p.get('unit', '斤')
        low = round(base * factor * 0.9, 2)
        high = round(base * factor * 1.15, 2)
        return ('【离线演示模式】定价建议（%s · %s）\n\n'
                '■ 建议售价区间：%s ~ %s 元/%s\n'
                '■ 定价理由：\n1. 品类参考价中位约 %s 元/%s，%s品质%s；\n'
                '2. 当前季度同类产品供给量中等，价格弹性适中；\n'
                '3. 产地直供减少中间环节，具备 0.3~0.5 元的让利空间。\n'
                '■ 销售建议：\n1. 批量采购可按区间下限成交并附赠试吃装；\n'
                '2. 零售端可按区间上限挂价，配合产地故事提升溢价。') % (
            p.get('product_name', '该产品'), grade, low, high, unit,
            round(base, 2), unit, grade, '可上浮' if factor >= 1 else '宜下调')

    # ---------------- 功能3：商品文案生成 ----------------
    def copywriting(self, payload):
        if not self.configured:
            return self._mock_copy(payload)
        system = ('你是农产品电商文案专家。为以下农产品写一段80~120字的带货文案，'
                  '突出产地直供、品质等级、口感特色，结尾带一句行动号召，语气亲切真诚。')
        user = '产品信息：%s' % json.dumps(payload, ensure_ascii=False)
        return self.chat([{'role': 'system', 'content': system},
                          {'role': 'user', 'content': user}])

    def _mock_copy(self, p):
        return ('【离线演示模式】文案示例：\n\n'
                '"山里清晨的雾还没散，%s就已经采摘装筐了。来自%s的%s，%s，'
                '每一份都带着泥土的清新和阳光的甜味。农户%s坚持传统种植，'
                '现摘现发，产地直供到家。数量有限，先到先得，'
                '把大山的馈赠带回家吧！"' % (
                    p.get('product_name', '新鲜农产品'), p.get('origin', '生态产地'),
                    p.get('quality', '一级'), p.get('cert', '品质保障'),
                    p.get('farmer', '本地农户')))

    # ---------------- 功能4：供需智能匹配 ----------------
    @staticmethod
    def match_score(supply, intention):
        """算法匹配打分（0~100）：品类45 + 价格35 + 数量20"""
        score, reasons = 0, []
        if supply.get('categoryId') == intention.get('categoryId'):
            score += 45
            reasons.append('品类完全匹配(+45)')
        else:
            kw = (intention.get('keyword') or '')
            if kw and kw in (supply.get('productName') or ''):
                score += 30
                reasons.append('关键词命中产品名(+30)')
            else:
                return 0, []
        ep, sp = intention.get('expectedPrice'), supply.get('price')
        if ep and sp:
            gap = abs(sp - ep) / max(float(ep), 0.01)
            if gap <= 0.1:
                score += 35
                reasons.append('报价与期望价差不超过10%(+35)')
            elif gap <= 0.25:
                score += 22
                reasons.append('价格接近，略有议价空间(+22)')
            else:
                score += 8
                reasons.append('价格差距较大(仅+8)')
        sq, iq = supply.get('quantity') or 0, intention.get('quantity') or 0
        if iq:
            ratio = float(sq) / float(iq)
            if ratio >= 1:
                score += 20
                reasons.append('供货量可完全满足需求(+20)')
            elif ratio >= 0.5:
                score += 12
                reasons.append('供货量可满足约%d%%需求(+12)' % int(ratio * 100))
            else:
                score += 4
                reasons.append('供货量偏少(+4)')
        return min(score, 100), reasons

    def match_intention(self, intention, supplies):
        """先算法粗排，已配置 Key 时再交给大模型精排并生成推荐理由"""
        candidates = []
        for s in supplies:
            score, reasons = self.match_score(s, intention)
            if score >= 40:
                candidates.append({'supply': s, 'score': score, 'rs': reasons})
        candidates.sort(key=lambda x: -x['score'])
        top = candidates[:8]

        def slim(c, reason):
            s = c['supply']
            return {'supplyId': s['id'], 'productName': s['productName'],
                    'farmerName': s.get('farmerName', ''), 'price': s['price'],
                    'quantity': s['quantity'], 'unit': s['unit'],
                    'score': c['score'], 'reason': reason}

        if not self.configured or not top:
            return [slim(c, '；'.join(c['rs'])) for c in top]
        slim_input = [{'supplyId': c['supply']['id'], 'product': c['supply']['productName'],
                       'price': c['supply']['price'], 'qty': c['supply']['quantity'],
                       'quality': c['supply'].get('qualityGrade'),
                       'origin': c['supply'].get('originName')} for c in top]
        system = ('你是农产品产销匹配专家。根据采购意向和候选货源，返回最匹配的1~4条，'
                  '只输出JSON数组：[{"supplyId":int,"score":0-100,"reason":"50字内推荐理由"}]，'
                  '不要输出任何其他内容。')
        user = '采购意向：%s\n候选货源：%s' % (
            json.dumps({k: intention.get(k) for k in
                        ('categoryName', 'keyword', 'quantity', 'expectedPrice')},
                       ensure_ascii=False),
            json.dumps(slim_input, ensure_ascii=False))
        try:
            reply = self.chat([{'role': 'system', 'content': system},
                               {'role': 'user', 'content': user}], temperature=0.3)
            by_id = {c['supply']['id']: c for c in top}
            result = []
            for item in _extract_json(reply):
                c = by_id.get(item.get('supplyId'))
                if c:
                    result.append(slim(c, item.get('reason') or '；'.join(c['rs'])))
            return result or [slim(c, '；'.join(c['rs'])) for c in top]
        except Exception:
            return [slim(c, '；'.join(c['rs'])) for c in top]

    # ---------------- 功能5：经营数据智能报告 ----------------
    def data_report(self, stats):
        if not self.configured:
            return self._mock_report(stats)
        system = ('你是农业产业数据分析师。根据系统经营统计数据，写一份约300字的产销经营'
                  '分析报告，包含：总体经营情况、亮点、存在的问题、下阶段建议四部分。')
        user = '经营统计数据：%s' % json.dumps(stats, ensure_ascii=False)
        return self.chat([{'role': 'system', 'content': system},
                          {'role': 'user', 'content': user}])

    def _mock_report(self, s):
        return ('【离线演示模式】产销经营分析报告（%s）\n\n'
                '一、总体情况：系统在册农户 %s 户，在售货源 %s 条，累计订单 %s 笔、'
                '成交金额约 %s 元；采购意向 %s 条（求购中 %s 条），产销对接整体活跃。\n'
                '二、亮点：订单转化稳定，品类覆盖 %s 个大类，产地直供有效压缩中间成本。\n'
                '三、存在问题：当前有 %s 项库存低于预警阈值，存在断货风险；部分货源'
                '尚未形成订单转化，需加强撮合。\n'
                '四、下阶段建议：1) 优先组织低库存品类补货；2) 借助供需智能匹配推动'
                '"求购中"意向成交；3) 通过助农公告及时发布行情与政策。' % (
                    datetime.now().strftime('%Y年%m月'),
                    s.get('farmerCount', '-'), s.get('supplyOnSale', '-'),
                    s.get('orderCount', '-'), s.get('orderAmount', '-'),
                    s.get('intentionCount', '-'), s.get('intentionOpen', '-'),
                    s.get('categoryCount', '-'), s.get('lowStockCount', '-')))


    # ---------------- 功能6：货源反向匹配采购意向 ----------------
    def match_supply(self, supply, intentions):
        """从货源出发，反向匹配「求购中」的采购意向（算法粗排 + 可选大模型精排）"""
        candidates = []
        for it in intentions:
            score, reasons = self.match_score(supply, it)
            if score >= 40:
                candidates.append({'it': it, 'score': score, 'rs': reasons})
        candidates.sort(key=lambda x: -x['score'])
        top = candidates[:8]

        def slim(c, reason):
            i = c['it']
            return {'intentionId': i['id'], 'buyerName': i.get('buyerName', ''),
                    'company': i.get('company', ''), 'categoryName': i.get('categoryName', ''),
                    'quantity': i.get('quantity'), 'expectedPrice': i.get('expectedPrice'),
                    'deadline': i.get('deadline'), 'contact': i.get('contact'),
                    'score': c['score'], 'reason': reason}

        if not self.configured or not top:
            return [slim(c, '；'.join(c['rs'])) for c in top]
        slim_input = [{'intentionId': c['it']['id'], 'buyer': c['it'].get('buyerName'),
                       'company': c['it'].get('company'), 'qty': c['it'].get('quantity'),
                       'expected': c['it'].get('expectedPrice'),
                       'keyword': c['it'].get('keyword')} for c in top]
        supply_brief = {'product': supply.get('productName'), 'category': supply.get('categoryName'),
                        'price': supply.get('price'), 'qty': supply.get('quantity'),
                        'quality': supply.get('qualityGrade'), 'origin': supply.get('originName')}
        system = ('你是农产品产销匹配专家。根据给定货源和候选采购意向，返回最匹配的1~4条，'
                  '只输出JSON数组：[{"intentionId":int,"score":0-100,"reason":"50字内推荐理由"}]，'
                  '不要输出任何其他内容。')
        user = '货源信息：%s\n候选采购意向：%s' % (
            json.dumps(supply_brief, ensure_ascii=False),
            json.dumps(slim_input, ensure_ascii=False))
        try:
            reply = self.chat([{'role': 'system', 'content': system},
                               {'role': 'user', 'content': user}], temperature=0.3)
            by_id = {c['it']['id']: c for c in top}
            result = []
            for item in _extract_json(reply):
                c = by_id.get(item.get('intentionId'))
                if c:
                    result.append(slim(c, item.get('reason') or '；'.join(c['rs'])))
            return result or [slim(c, '；'.join(c['rs'])) for c in top]
        except Exception:
            return [slim(c, '；'.join(c['rs'])) for c in top]


ai = AIService()
