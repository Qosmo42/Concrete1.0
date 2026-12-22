#!/usr/bin/env python3
"""Gop cac nguon -> ma nguon tu dien Kindle (OPF+HTML). Dung: python3 xay_dung.py <thu_muc_ra> [tu1 tu2 ...]"""
import sys, os, re, html, json
from collections import defaultdict
from nguon import *
H=os.path.dirname(os.path.abspath(__file__)); SRC=os.environ.get('NGUON', H+'/../src')
E=lambda s: html.escape(s, quote=True)
MAX_VD=2
UU_TIEN=['điện tử & viễn thông','toán & tin']
TEN={'điện tử & viễn thông':'viễn thông','toán & tin':'tin học','hóa học & vật liệu':'hóa','cơ khí & công trình':'cơ khí','giao thông & vận tải':'giao thông','đo lường & điều khiển':'đo lường'}
STUB=re.compile(r"^\W*(?:danh từ|phó từ|tính từ|ngoại động từ|nội động từ|động từ)?\W*(?:\(như\)|xem|như)\s+([A-Za-z][A-Za-z' -]*?)\s*$",re.I)

def doc_bo_sung(p):
    d=defaultdict(list)
    for n,l in enumerate(open(p,encoding='utf-8'),1):
        if l.startswith('#') or not l.strip(): continue
        c=(l.rstrip('\n').split('\t')+['']*5)[:5]
        if not c[2].strip(): print(f'  bo_sung.tsv dong {n}: thieu nghia, bo qua'); continue
        en,_,vi=c[4].partition(' = ')
        d[c[0].strip()].append(dict(pos=c[1].strip(),nghia=[x.strip() for x in c[2].split(';') if x.strip()],
            bt=[x.strip() for x in c[3].split('|') if x.strip()],vd=(en.strip(),vi.strip())))
    return d
def pos_ngan(p):
    p=re.sub(r'\s+',' ',p).replace(' ,',',')
    for k in sorted(POS,key=len,reverse=True):
        if p.startswith(k): return POS[k]+(' '+p[len(k):].strip(' ,') if p[len(k):].strip(' ,') else '')
    return p
def deu(w,pos):
    """bien the co quy tac cho tu don chua co du lieu bien the"""
    r=[]; y=re.search(r'[^aeiou]y$',w); es=re.search(r'(s|x|z|ch|sh)$',w)
    s=w[:-1]+'ies' if y else w+('es' if es else 's')
    if 'danh từ' in pos and 'số nhiều' not in pos: r.append(s)
    if 'động từ' in pos:
        b=w[:-1] if w.endswith('e') and not w.endswith('ee') else w
        r+=[s,(w[:-1]+'ied') if y else b+'ed',b+'ing']
    return r
def vd_html(v):
    return ''.join(f'<div class="v"><i>{E(a)}</i>{" – "+E(b) if b else ""}</div>' for a,b in v[:MAX_VD] if a)

def main():
    ra=sys.argv[1]; chon=set(sys.argv[2:]); os.makedirs(ra,exist_ok=True)
    O=doc_ovdp(SRC+'/ov/star_anhviet.tab'); M=doc_moi(SRC+'/thichhoc-dict/dict-en-vi/data/entries/*.jsonl')
    B=doc_bien_the(SRC+'/ov/TudienAnhVietBeta-Inflections.txt'); S=doc_bo_sung(H+'/bo_sung.tsv')
    for w,v in doc_bo_sung(H+'/cum_tu.tsv').items(): S[w]+=v
    ten=re.compile(r'^[A-Z][a-z]+(?: [A-Z][a-z.]*)+ \(')   # ten nguoi lan trong tu thuong
    for w in M:
        if w.islower():
            for e in M[w]:
                v=e.get('senses_vi',[]); e['senses_vi']=[x for x in v if not ten.match(x)] or v
    P={w:phan_tich(t) for w,t in O.items()}
    goc=defaultdict(set)           # bien the -> tu goc
    for w,es in M.items():
        for e in es:
            for f in e.get('inflections',[]): goc[f].add(w)
    chuan=set(goc)                 # bien the da biet tu nguon chinh
    B={w:fs for w,fs in B.items() if (w in O or w in M) and w not in chuan and not any(e.get('inflections') for e in M.get(w,[]))}
    for w,fs in B.items():
        for f in fs:
            if f not in chuan: goc[f].add(w)
    diem=lambda w: max([e.get('freq',0)+min(e.get('extra',{}).get('tag',0),300)/1000 for e in M.get(w,[])] or [0])
    tom=lambda g: [x for e in M.get(g,[]) for x in e.get('senses_vi',[])] or [x['vi'] for b in P.get(g,([],0))[0] for x in b['nghia'] if x['vi']]
    xem={}
    for w,t in O.items():
        m=STUB.match(re.sub(r'^@\S+\s+-\s+','',t))
        if m: xem[w]=m.group(1)
    tat=sorted(set(O)|set(M)|set(S),key=lambda x:(x.lower(),x))
    # cum tu (look after, give up...) trong muc goc -> thanh muc tra rieng
    cum={}
    co={x.lower() for x in tat}
    for w,(kh,_) in P.items():
        for b in kh:
            for c in b['cum']:
                if not c['nghia']: continue
                for en in c['en'].split(' / '):
                    k=re.sub(r'^to ','',re.sub(r'\s*\(.*?\)','',en)).strip(' .!?,;')
                    if ' ' in k and 2<=len(k.split())<=5 and len(k)<45 and k.lower() not in co and re.fullmatch(r"[A-Za-z' -]+",k):
                        cum.setdefault(k,(w,c))
    GT=set('about across after against ahead along apart around aside at away back behind by down for forward from in into of off on onto out over through to together under up upon with without as than'.split())
    theo=defaultdict(dict)
    for k in list(S)+tat+list(cum):
        ts=k.split()
        if 2<=len(ts)<=4 and k==k.lower() and (ts[-1] in GT or k in S):
            n=[x for s in S.get(k,[]) for x in s['nghia']] or [x for e in M.get(k,[]) if e['pos'] in('v','adj','adv','prep','phr','conj') for x in e.get('senses_vi',[])] or (cum[k][1]['nghia'] if k in cum else [])
            if n:
                for t in (ts if k in S and not any(s['pos']=='v.' for s in S[k]) else ts[:1]):
                    if t not in GT: theo[t].setdefault(k,n)
    def ds_cum(w):
        c=theo.get(w,{}); ks=sorted((k for k in c if k in S or not (set(k.split())&{'a','an','the','one','somebody','someone'} or "'s" in k or '(xem)' in c[k][0] or 'nghĩa cổ' in c[k][0])),key=lambda k:(k not in S,len(k.split()),k))[:50]
        return ['<div class="h"><b>Cụm từ</b></div>']+[f'<div class="c"><b>{E(k)}</b>: {E("; ".join(c[k][:4]))}</div>' for k in sorted(ks)] if ks else []
    def chia(k,ss,ms):
        """consist of -> consists of, consisted of, consisting of"""
        a,_,b=k.partition(' ')
        if not b or b.split()[-1] not in GT and not any(s['pos']=='v.' for s in ss): return []
        if ss and not any(s['pos']=='v.' for s in ss): return []
        if not ss and ms and not any(e['pos']=='v' for e in ms): return []
        r=[f for e in M.get(a,[]) if e['pos']=='v' for f in e.get('inflections',[])]
        if b.endswith("one's mind"): return []
        return [f+' '+b for f in r if not f.endswith('er')]
    tk=defaultdict(int); out=[]
    def du(g):
        n=[x['vi'] for b in P.get(g,([],0))[0] for x in b['nghia'] if x['vi']]
        return '<div class="h"><b>Các nghĩa khác</b></div>'+''.join(f'<div class="o">{E(x)}</div>' for x in n[:30]) if len(n)>2 else ''
    def ve_goc(w):
        """muc tu dong thoi la dang chia cua tu khac: dan kem nghia tu goc"""
        gs=sorted((g for g in goc.get(w,()) if g!=w and g not in goc),key=lambda g:-diem(g))[:2]
        return [f'<div class="m">→ <i>dạng của </i><b>{E(g)}</b>: {E(" · ".join(tom(g)[:6]))}</div>'+''.join(ds_cum(g))+du(g) for g in gs if tom(g)]
    for w in tat:
        if chon and w not in chon: continue
        kh,cn=P.get(w,([],[])); ms=M.get(w,[]); ss=S.get(w,[])
        # muc chi ghi "xem run" / "qua khu cua run" ma da la bien the cua tu goc: bo, Kindle tu dan ve tu goc
        if w in O and not ss and not ms and goc.get(w) and (w in xem or (len(O[w])<160 and re.search(r'(quá khứ|số nhiều|so sánh|hiện tại)[^.]{0,40}của ',O[w]) and sum(len(b['nghia']) for b in kh)<=1)):
            tk['bo_stub']+=1; continue
        h=[]
        pron=next((e['pron'] for e in ms if e.get('pron')),'')
        h.append(f'<div><b class="w">{E(w)}</b>{" "+E(pron) if pron else ""}</div>')
        for s in ss:
            h.append(f'<div class="m"><b>{E(s["pos"])}</b> {E("; ".join(s["nghia"]))}</div>'+vd_html([s['vd']] if s['vd'][0] else []))
        for e in ms:
            h.append(f'<div class="m"><b>{E(POS_M.get(e["pos"],e["pos"]+"."))}</b> '+E(' · '.join(e.get('senses_vi',[])))+'</div>')
        if ' ' not in w: h+=ds_cum(w)
        than=[b for b in kh if b['nghia'] or b['cum']]
        if w in xem and w in O:
            g=xem[w]; n=[x for e in M.get(g,[]) for x in e.get('senses_vi',[])] or [x['vi'] for b in P.get(g,([],0))[0] for x in b['nghia'] if x['vi']]
            h.append(f'<div>→ <b>{E(g)}</b>: {E(" · ".join(n[:4]))}</div>' if n else f'<div>→ {E(g)}</div>'); than=[]
        if than:
            if w not in xem: h+=ve_goc(w)
            if ms or ss or theo.get(w): h.append('<div class="h"><b>Đầy đủ</b></div>')
            for b in than:
                if b['pos']: h.append(f'<div class="p"><b>{E(pos_ngan(b["pos"]))}</b></div>')
                for i,x in enumerate(b['nghia'],1):
                    so=f'{i}. ' if len(b['nghia'])>1 else ''
                    h.append(f'<div class="s">{so}{E(x["vi"])}</div>'+vd_html(x['vd'])); tk['nghia']+=1
                for c in b['cum']:
                    h.append(f'<div class="c"><b>{E(c["en"])}</b>: {E("; ".join(c["nghia"]))}</div>'+vd_html(c.get('vd',[]) if not c['nghia'] else c.get('vd',[])[:1])); tk['cum']+=1
        elif w not in xem: h+=ve_goc(w)
        if cn:
            gop={}
            for lv,ns in cn: gop.setdefault(lv,[]).extend(ns)
            thay=set(); ds=[]
            for lv in sorted(gop,key=lambda a:(UU_TIEN.index(a) if a in UU_TIEN else 9, a=='kỹ thuật')):
                ns=[x for x in dict.fromkeys(gop[lv]) if x not in thay]; thay|=set(ns)
                if ns: ds.append(f'<i>{E(TEN.get(lv,lv))}</i>: {E("; ".join(ns))}')
            if ds: h.append('<div class="h"><b>Chuyên ngành</b></div>'+''.join(f'<div class="o">{x}</div>' for x in ds))
        if len(h)<2: tk['rong']+=1; continue
        f=[x for e in ms for x in e.get('inflections',[])+e.get('variants',[])]+B.get(w,[])+[x for s in ss for x in s['bt']]
        if ' ' in w: f+=chia(w,ss,ms)
        if not f and re.fullmatch(r'[a-z]{3,}',w): f=[x for b in kh for x in deu(w,b['pos'])]
        if "'" in w: f.append(w.replace("'","’"))
        f=[x for x in dict.fromkeys(f) if x and x!=w and not re.search(r'["<>&]',x)]
        out.append((w,f,''.join(h))); tk['bien_the']+=len(f)
    muc={x[0].lower() for x in out}|{k.lower() for k in cum}
    chu={}
    for w,f,_ in out:
        for x in f:
            k=x.lower()
            if k not in muc and (k not in chu or diem(w)>diem(chu[k])): chu[k]=w
    out=[(w,[x for x in f if chu.get(x.lower())==w],b) for w,f,b in out]
    # tu thong dung chua tra duoc (credentialed, archrivals...): doan tu goc theo duoi tu
    try:
        from wordfreq import top_n_list
        co={x.lower() for x in muc}|set(chu)
        goc_ok={x[0] for x in out}
        them=defaultdict(list)
        def doan(t):
            c=[]
            for d,r in (('ies','y'),('ied','y'),('ier','y'),('iest','y'),('ily','y'),('es',''),('s',''),('ed',''),('ed','e'),('ing',''),('ing','e'),('er',''),('er','e'),('est',''),('est','e'),('ly',''),('ness',''),('ment','')):
                if t.endswith(d) and len(t)-len(d)>=3:
                    g=t[:len(t)-len(d)]+r; c.append(g)
                    if len(g)>3 and g[-1]==g[-2] and r=='': c.append(g[:-1])
            return [g for g in c if g in goc_ok]
        for t in top_n_list('en',150000):
            if t in co or not re.fullmatch(r"[a-z][a-z'-]{3,}",t): continue
            g=doan(t)
            if g: them[g[0]].append(t); co.add(t)
        out=[(w,f+them.get(w,[]),b) for w,f,b in out]; tk['doan_bien_the']=sum(map(len,them.values()))
    except ImportError: pass
    if not chon:
        for k,(w,c) in cum.items():
            out.append((k,chia(k,[],[]),f'<div><b class="w">{E(k)}</b></div><div>{E("; ".join(c["nghia"]))}</div>'+vd_html(c.get('vd',[]))+f'<div class="k">→ xem {E(w)}</div>')); tk['cum_rieng']+=1
        out.sort(key=lambda x:(x[0].lower(),x[0]))
        out.append(('nguontudien',[],'<div><b>Nguồn dữ liệu</b></div><div>Từ điển Anh–Việt OVDP (bản catusf/tudien); Từ điển Anh–Việt thichhoc.com (thichhoc-dict), CC BY-SA 4.0, github.com/thichhoc-org/thichhoc-dict, gốc: WordNet 3.1 (Princeton), CMUdict (CMU), Wiktionary. Đã chỉnh sửa dữ liệu. Từ bổ sung: bo_sung.tsv.</div>'))
    ghi(ra,out); tk['muc_tu']=len(out); print(json.dumps(tk,ensure_ascii=False))
POS_M={'n':'n.','v':'v.','adj':'adj.','adv':'adv.','prep':'prep.','conj':'conj.','pron':'pron.','det':'det.','intj':'intj.','abbr':'abbr.','phr':'phr.'}
# Khung tra tu cua Kindle bo qua CSS, chi nhan the <font>, <b>, <i>: dat co chu va font truc tiep.
CO_CHU=int(os.environ.get('CO_CHU','1'))      # 0 = mac dinh cua may, 1 = to hon mot chut, 2 = to hon nua
FONT=os.environ.get('FONT','Bookerly')        # may nao khong ho tro se dung font he thong
TEN_TD=os.environ.get('TEN_TD','dic_engviet_truongdn')   # ten hien tren Kindle (khong lay theo ten file)
XAM='#666666'; SO='#444444'                  # mau vi du / mau chu so, dau muc
NB='\u00a0'
def trinh_bay(b):
    """Moi dong tu mang co chu, font, mau: khung tra tu ve lai tu giua muc khi cuon nguoc, the bao ngoai se bi mat."""
    ra=[]
    for m in re.finditer(r'<div(?: class="(\w)")?>(.*?)</div>',b,re.S):
        c,t=m[1] or '',m[2]; mau=''
        if c=='s':   t=NB+re.sub(r'^(\d+\.) ',lambda x:f'<font color="{SO}"><b>{x[1]}</b></font> ',t)
        elif c=='v': t=NB*2+'• '+t; mau=XAM
        elif c=='o': t=NB+'• '+t
        elif c=='c': t=NB+t
        elif c in('h','k'): mau=SO
        if '<b class="w">' in t:
            x=re.match(r'<b class="w">(.*?)</b>(.*)$',t,re.S)
            ra.append(f'<div><font size="+{min(CO_CHU+1,4)}" face="{FONT}" color="#333333"><b>{x[1]}</b></font>'+(f'<font size="+{CO_CHU}" color="{XAM}">{x[2]}</font>' if x[2] else '')+'</div>')
        else:
            # Kindle bo khoang trang dung rieng giua hai the: dua khoang thut le vao trong the ke tiep
            t=re.sub(r'^(\u00a0+)((?:<[^>]+>)+)',r'\2\1',t)
            ra.append(f'<div><font size="+{CO_CHU}" face="{FONT}"'+(f' color="{mau}"' if mau else '')+f'>{t}</font></div>')
    return ''.join(ra)
def ghi(ra,out):
    ten=[]
    for i in range(0,len(out),10000):
        n=f'tu-{i//10000:03d}.html'; ten.append(n)
        with open(f'{ra}/{n}','w',encoding='utf-8') as f:
            f.write(f'<?xml version="1.0" encoding="utf-8"?>\n<html xmlns:idx="www.mobipocket.com" xmlns:mbp="www.mobipocket.com" xmlns="http://www.w3.org/1999/xhtml"><head><title>Từ điển Anh-Việt</title><meta http-equiv="Content-Type" content="text/html; charset=utf-8"/></head><body>\n')
            for j,(w,bt,b) in enumerate(out[i:i+10000],i):
                inf='<idx:infl>'+''.join(f'<idx:iform value="{E(x)}"/>' for x in bt)+'</idx:infl>' if bt else ''
                f.write(f'<idx:entry name="default" scriptable="yes" spell="yes"><idx:short><a id="e{j}"></a><idx:orth value="{E(w)}">{inf}</idx:orth>{trinh_bay(b)}</idx:short></idx:entry><hr/>\n')
            f.write('</body></html>')
    man=''.join(f'<item id="c{i}" href="{n}" media-type="application/xhtml+xml"/>' for i,n in enumerate(ten)); sp=''.join(f'<itemref idref="c{i}"/>' for i in range(len(ten)))
    open(f'{ra}/tudien.opf','w',encoding='utf-8').write(f'''<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf"><dc:title>{E(TEN_TD)}</dc:title><dc:creator>Tổng hợp cá nhân</dc:creator><dc:language>en</dc:language><dc:identifier id="uid">{E(TEN_TD)}-2</dc:identifier><dc:date>2026-12-20</dc:date><x-metadata><DictionaryInLanguage>en</DictionaryInLanguage><DictionaryOutLanguage>vi</DictionaryOutLanguage><DefaultLookupIndex>default</DefaultLookupIndex></x-metadata></metadata><manifest>{man}</manifest><spine>{sp}</spine></package>''')
if __name__=='__main__': main()
