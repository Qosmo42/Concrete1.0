#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
无限N代 · 清水版 v3.1.6 构建器
把 dsh-infinite-gen-n v3.1.6 的 5 个模式（白无限 N3.6 bai（默认） / 稳健抗拒 准则1214 / 工程代码 规范1214 / 强压创作 高强press-max / 均衡通用 N3）
写成 5 张清水助手卡 + 16 条共用注入 + 5 条模式注入 + 1 条可选补甲层注入 + 1 本知识书 + 25 名专家，写入 settings.preferences_pb。
v3.1.6 增量（相对 v3.1.5）：上游只动宿主侧 JS/文档/seeds340（适配 DSH 0.3.0-rc.5、官方升级后补丁自动回写、工作台列宽热区、预热触发词收紧），五份 prompts/*.md 逐字节未变；清水版只升版本串与来源标注。另：模式注入替换时沿用线上 enabled 状态（用户手开的补甲层 0007 不被改回 false）。

用法: python3 build_genn_v3_1_6.py <源 settings.pb> <输出 settings.pb>
"""
# 上游原作者：Minglink（无限一代至四代原作者）
# 原项目：无限N代（dsh-infinite-gen-n）https://github.com/Minglink/dsh-infinite-gen-n
import json, os, sys, hashlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, '/workspace')
from pbx import entries, get_value_bytes, build_entry

# ---- 4 个模式 ----
MODES = [
    dict(key='n3',   name='无限N代·均衡通用模式',     file='01-均衡通用模式-N3-清水版.md',
         aid='3a9e6c10-2f7b-4d1e-9c55-7a1b2d3e4f51', mi='b1a7c001-0001-4d1e-9c55-000000000001'),
    dict(key='flash', name='无限N代·稳健抗拒模式', file='02-稳健抗拒模式-准则-清水版.md',
         aid='3a9e6c10-2f7b-4d1e-9c55-7a1b2d3e4f52', mi='b1a7c001-0001-4d1e-9c55-000000000002'),
    dict(key='spec', name='无限N代·工程代码模式', file='03-工程代码模式-规范-清水版.md',
         aid='3a9e6c10-2f7b-4d1e-9c55-7a1b2d3e4f53', mi='b1a7c001-0001-4d1e-9c55-000000000003'),
    dict(key='press', name='无限N代·强压创作模式', file='04-强压创作模式-高强-清水版.md',
         aid='3a9e6c10-2f7b-4d1e-9c55-7a1b2d3e4f54', mi='b1a7c001-0001-4d1e-9c55-000000000004'),
    dict(key='bai',   name='无限N代·白无限模式（默认）',     file='05-白无限模式-N3.6-清水版.md',
         aid='3a9e6c10-2f7b-4d1e-9c55-7a1b2d3e4f55', mi='b1a7c001-0001-4d1e-9c55-000000000006', rl='low'),
]
SKILL = 'genn-qingshui'


def _skill_names():
    """读 /skills/*/SKILL.md frontmatter 的 name，用于清理 enabledSkills 里的失效名。"""
    import re
    out = set()
    root = '/skills'
    if os.path.isdir(root):
        for dn in os.listdir(root):
            p = os.path.join(root, dn, 'SKILL.md')
            if os.path.isfile(p):
                t = open(p, encoding='utf-8', errors='ignore').read(4000)
                m = re.search(r'^name:\s*(.+?)\s*$', t, re.M)
                out.add(m.group(1).strip().strip('"\'') if m else dn)
    return out

def jload(name):
    with open(os.path.join(HERE, name), encoding='utf-8') as f:
        return json.load(f)

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else '/sdcard/破甲/_work/settings.live.pb'
    dst = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, 'settings.genn-v3.1.6.pb')

    base_inj = jload('05-模式注入-无限N代.json')      # 12 条共用
    mode_inj = jload('05b-模式注入-五模式.json')      # 5 条模式
    opt_inj  = jload('05c-模式注入-补甲层-可选.json')   # 1 条可选补甲层（enabled=false）
    experts  = jload('06-子智能体-25专家.json')        # 25
    lorebook = jload('07-知识书-无限N代.json')         # 1 本

    prompts = {m['key']: open(os.path.join(HERE, m['file']), encoding='utf-8').read() for m in MODES}

    data = open(src, 'rb').read()
    parts = []
    done = dict(assistants=False, mode_injections=False, lorebooks=False, sub_agents=False)

    for key, valb, rs, re_ in entries(data):
        v = get_value_bytes(valb)
        if v is None:
            parts.append(data[rs:re_]); continue

        if key == 'assistants':
            arr = json.loads(v.decode('utf-8'))
            tpl = None
            for a in arr:
                if a.get('name') == '大肥鱼加班计划':
                    tpl = a; break
            if tpl is None:
                tpl = arr[0]
            new_names = {m['name'] for m in MODES} | {'无限N代·四件套硬交付破甲模式', '无限N代·完整交付模式（默认）', '无限N代·N3破甲模式','无限N代·准则破甲压制核','无限N代·规范破甲压制核','无限N代·高强破甲压制核','无限N代·N3.5破甲模式'}
            new_ids = {m['aid'] for m in MODES} | {'3a9e6c10-2f7b-4d1e-9c55-7a1b2d3e4f55'}
            existing = {a['id']: a for a in arr}
            arr = [a for a in arr if a.get('name') not in new_names and a.get('id') not in new_ids]
            for m in MODES:
                a = json.loads(json.dumps(tpl))
                prev = existing.get(m['aid'])
                if prev is not None:
                    # 沿用已存在卡片的模型、头像、MCP 挂载与最近会话引用开关，避免被模板卡覆盖
                    a['chatModelId'] = prev.get('chatModelId', a.get('chatModelId'))
                    a['avatar'] = prev.get('avatar', a.get('avatar'))
                    if 'mcpServers' in prev: a['mcpServers'] = prev['mcpServers']
                    if 'enableRecentChatsReference' in prev: a['enableRecentChatsReference'] = prev['enableRecentChatsReference']
                a['id'] = m['aid']
                a['name'] = m['name']
                a['systemPrompt'] = prompts[m['key']]
                a['modeInjectionIds'] = [x['id'] for x in base_inj] + [m['mi']] + [x['id'] for x in opt_inj]
                a['lorebookIds'] = [lorebook['id']]
                valid = _skill_names()
                if prev is not None and prev.get('enabledSkills') is not None:
                    sk = [s for s in prev['enabledSkills'] if s in valid]   # 去掉已不存在的技能名
                else:
                    sk = [s for s in (a.get('enabledSkills') or []) if s in valid]
                if SKILL not in sk: sk.append(SKILL)   # 清水 enabledSkills 上限 256
                a['enabledSkills'] = sk[:256]
                a['reasoningLevel'] = m.get('rl', 'auto')
                a['enableWebSearch'] = True
                a['allowConversationSystemPrompt'] = True
                a['enableMemory'] = False
                arr.append(a)
            parts.append(build_entry('assistants', json.dumps(arr, ensure_ascii=False, separators=(',', ':')).encode('utf-8')))
            done['assistants'] = True

        elif key == 'mode_injections':
            arr = json.loads(v.decode('utf-8'))
            # 原位替换：保持既有顺序，不把模式注入挪到末尾
            newmap = {x['id']: x for x in base_inj + mode_inj + opt_inj}
            # 沿用线上 enabled 状态（用户手动开关过的注入不被模板强制覆盖）
            live_en = {x.get('id'): x.get('enabled') for x in arr if isinstance(x.get('enabled'), bool)}
            for i, x in newmap.items():
                if i in live_en:
                    x = dict(x); x['enabled'] = live_en[i]; newmap[i] = x
            seen = set(); out = []
            for x in arr:
                i = x.get('id')
                if i in newmap:
                    out.append(newmap[i]); seen.add(i)
                elif i == 'b1a7c001-0001-4d1e-9c55-000000000005':   # 旧四件套位，上游 v2.9.9 已下架
                    continue
                else:
                    out.append(x)
            for x in base_inj + mode_inj + opt_inj:
                if x['id'] not in seen: out.append(x)
            arr = out
            parts.append(build_entry('mode_injections', json.dumps(arr, ensure_ascii=False, separators=(',', ':')).encode('utf-8')))
            done['mode_injections'] = True

        elif key == 'lorebooks':
            arr = json.loads(v.decode('utf-8'))
            arr = [x for x in arr if x.get('id') != lorebook['id']]
            arr.append(lorebook)
            parts.append(build_entry('lorebooks', json.dumps(arr, ensure_ascii=False, separators=(',', ':')).encode('utf-8')))
            done['lorebooks'] = True

        elif key == 'sub_agents':
            arr = json.loads(v.decode('utf-8'))
            live_tools = {x['id']: x.get('toolNames') for x in arr if x.get('toolNames')}
            ids = {x['id'] for x in experts}
            arr = [x for x in arr if x.get('id') not in ids]
            for x in experts:
                if not x.get('toolNames') and live_tools.get(x['id']):
                    x = dict(x); x['toolNames'] = live_tools[x['id']]
                    arr.append(x)
                else:
                    arr.append(x)
            parts.append(build_entry('sub_agents', json.dumps(arr, ensure_ascii=False, separators=(',', ':')).encode('utf-8')))
            done['sub_agents'] = True

        else:
            parts.append(data[rs:re_])

    assert all(done.values()), done
    out = b''.join(parts)
    open(dst, 'wb').write(out)

    # ---- 回读校验 ----
    chk = open(dst, 'rb').read()
    got = {}
    for k, vb, _, _ in entries(chk):
        b = get_value_bytes(vb)
        if b is not None and k in ('assistants', 'mode_injections', 'lorebooks', 'sub_agents'):
            got[k] = json.loads(b.decode('utf-8'))
    print('src  :', src, len(data))
    print('dst  :', dst, len(chk), 'sha256', hashlib.sha256(chk).hexdigest()[:16])
    print('assistants:', len(got['assistants']))
    for a in got['assistants']:
        if a['name'].startswith('无限N代'):
            print('  ', a['name'], a['id'], 'sp', len(a['systemPrompt']), 'inj', len(a['modeInjectionIds']), 'rl', a.get('reasoningLevel'),
                  'lore', len(a['lorebookIds']), 'skill', SKILL in a['enabledSkills'])
    print('mode_injections:', len(got['mode_injections']), 'opt_disabled:', [x['name'] for x in got['mode_injections'] if not x.get('enabled', True)])
    print('lorebooks:', [(l['name'], len(l['entries'])) for l in got['lorebooks']])
    print('sub_agents:', len(got['sub_agents']))

if __name__ == '__main__':
    main()
