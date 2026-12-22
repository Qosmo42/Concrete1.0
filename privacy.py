"""Local-only starter. No network and no persistence."""
import re

RULES = [
    (r'(?ai)\b[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}\b', '[EMAIL]'),
    (r'(?<!\d)09\d{2}[- ]?\d{3}[- ]?\d{3}(?!\d)', '[PHONE]'),
    (r'((?:學號|員工編號|個人ID)\s*[:：]\s*)[A-Za-z0-9-]+', r'\1[USER_ID]'),
    (r'((?:姓名|聯絡人)\s*[:：]\s*)[\u4e00-\u9fff]{2,8}(?=[，。；、\s]|$)', r'\1[NAME]'),
]

def mask(text, keywords=None):
    for pattern, replacement in RULES:
        text = re.sub(pattern, replacement, text)
    for keyword in sorted(set(keywords or []), key=len, reverse=True):
        if keyword:
            text = text.replace(keyword, '[PRIVATE_ENTITY]')
    return text

if __name__ == '__main__':
    sample = '姓名：測試甲；Email：demo@example.invalid；學號：999000001；電話：0900-123-456；地點：虛構學院。'
    result = mask(sample, ['虛構學院'])
    print('遮罩前：', sample)
    print('遮罩後：', result)
    for tag in ('[NAME]', '[EMAIL]', '[USER_ID]', '[PHONE]', '[PRIVATE_ENTITY]'):
        assert tag in result, tag
    assert mask('主辦：星紙創作小組') == '主辦：星紙創作小組'
    print('範例自我檢查通過；非正式遮罩成功率。')
