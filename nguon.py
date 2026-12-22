"""Doc va phan tich hai nguon du lieu thanh cung mot cau truc."""
import re, json, glob
from collections import defaultdict

POS = {'danh từ':'n.','động từ':'v.','ngoại động từ':'v.t.','nội động từ':'v.i.','tính từ':'adj.',
 'phó từ':'adv.','giới từ':'prep.','liên từ':'conj.','đại từ':'pron.','thán từ':'intj.','mạo từ':'art.',
 'định ngữ':'det.','trợ động từ':'aux.'}
LV={'xây dựng','toán & tin','điện tử & viễn thông','kỹ thuật','hóa học & vật liệu','y học','điện lạnh','cơ khí & công trình','kinh tế','điện','giao thông & vận tải','vật lý','ô tô','đo lường & điều khiển','môi trường','dệt may','thực phẩm'}
QUAL=re.compile(r'^(\(|&|\+|;|số|pl\b|adv\b|adj\b|n\b|sở hữu|so sánh|quan hệ|phản thân|bất định|chỉ định|nghi vấn|ghép|không đổi|dùng như|như |cũng |gốc |cấp |vị ngữ)')
VI=re.compile('[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]')
MARK = re.compile(r'(?:(?<=\s)|^)(\*\s+|=(?=\S)|!(?=\S)|@(?=\S)|-\s+|-(?=[^\s\d]))')

def phan_tich(txt):
    """-> (khoi, chuyen_nganh); khoi=[{pos, nghia:[{vi, vd:[(en,vi)]}], cum:[{en, nghia}]}]"""
    txt = txt.replace('quâng','quãng').replace('\\n',' ').strip()
    khoi, cn, kb, linh_vuc, cum = [], [], None, None, None
    parts = MARK.split(txt)
    toks = [(parts[i].strip(), parts[i+1].strip()) for i in range(1,len(parts)-1,2)]
    if parts[0].strip(): toks.insert(0, ('-', parts[0].strip()))
    def blk():
        nonlocal kb
        if kb is None:
            kb = dict(pos='', nghia=[], cum=[]); khoi.append(kb)
        return kb
    for m, s in toks:
        if not s or (m in '-' and re.fullmatch(r'\S*/',s)): continue
        if m == '*':
            kb = dict(pos=s.rstrip(' ,;'), nghia=[], cum=[]); khoi.append(kb); linh_vuc = cum = None
        elif m == '@':
            linh_vuc = re.sub(r'^(Chuyên ngành|Lĩnh vực:?)\s*','',s).strip(); cn.append([linh_vuc, []])
        elif linh_vuc is not None:
            if m == '-': cn[-1][1].append(s)
        elif m == '!':
            cum = dict(en=s, nghia=[]); blk()['cum'].append(cum)
        elif m == '=':
            en, _, vi = s.partition('+')
            vd = (en.strip(), vi.strip())
            b = blk()
            if cum is not None: cum.setdefault('vd',[]).append(vd)
            elif b['nghia']: b['nghia'][-1]['vd'].append(vd)
            else: b['nghia'].append(dict(vi='', vd=[vd]))
        else:
            if cum is not None: cum['nghia'].append(s)
            else: blk()['nghia'].append(dict(vi=s, vd=[]))
    # ghep cac cum dong nghia lien tiep (cum truoc khong co nghia)
    for b in khoi:
        out, cho = [], []
        for c in b['cum']:
            if not c['nghia'] and not c.get('vd'): cho.append(c['en']); continue
            if cho: c['en'] = ' / '.join(cho+[c['en']]); cho = []
            out.append(c)
        b['cum'] = out
    # "* nội động từ giật mình kinh sợ" : nghia dau tien bi dinh vao dong tu loai -> tach ra
    for b in khoi:
        k=next((k for k in sorted(POS,key=len,reverse=True) if b['pos'].startswith(k+' ')),None)
        if k:
            r=b['pos'][len(k):].strip(' ,')
            if VI.search(r) and not QUAL.match(r) and not re.search(r'/|từ|=|<|số nhiều|giống cái',r):
                b['pos']=k; b['nghia'].insert(0,dict(vi=r,vd=[]))
    return [b for b in khoi if b['nghia'] or b['cum']], [(a,b) for a,b in cn if b and a in LV]

def doc_ovdp(p):
    d = {}
    for l in open(p, encoding='utf-8'):
        w, _, t = l.rstrip('\n').partition('\t')
        w = w.strip()
        if w and t.strip() and not re.search(r'["<>\\]', w): d[w] = (d[w]+' '+t) if w in d else t
    return d

def doc_moi(g):
    d = defaultdict(list)
    for f in sorted(glob.glob(g)):
        for l in open(f, encoding='utf-8'):
            e = json.loads(l); d[e['headword']].append(e)
    for w in d: d[w].sort(key=lambda e: -e.get('extra',{}).get('tag',0))
    return d
def doc_bien_the(p):
    d = {}
    for l in open(p, encoding='utf-8'):
        w,_,t = l.strip().partition('\t'); d[w] = [x for x in t.split('|') if x]
    return d
