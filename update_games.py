# Refreshes games.json from Discord's public game list. Runs during the release build, needs no login.
import json,re,sys,urllib.request
URL='https://discord.com/api/v9/applications/detectable'
WORDS=re.compile(r'hentai|porn|nsfw|waifu|erotic|boobs|pussy|\bsex\b|\bsexy? (?:with|simulator)|18\+|fuck|cuckold|hitler',re.I)

def adult(g):
    r=((g.get('content_classification') or {}).get('agency_ratings') or {})
    return 'Erotic' in (g.get('themes') or []) or 21 in ((r.get('igdb') or {}).get('themes') or []) or (r.get('gop') or {}).get('classification')==1 or bool(WORDS.search(g['name']))

def merge(old,new):
    # new list for games.json, or an error if the download looks wrong
    known={i for i,_ in old['games']}  # games already in the list stay, the filter is for new ones
    games={g['id']:g['name'].strip() for g in new if re.fullmatch(r'\d{15,22}',str(g.get('id'))) and str(g.get('name') or '').strip() and (g['id'] in known or not adult(g))}
    if len(games)<len(old['games'])*.9: raise ValueError(f'only {len(games)} games, expected about {len(old["games"])}')
    names=set(games.values()); missing=[f for f in old['favorites'] if f not in names]
    if missing: raise ValueError(f'favorites are gone from the list: {missing}')
    exit_id=next(i for i,n in old['games'] if n=='Exit'); hidden=[g for g in new if g['id']==exit_id]
    if not hidden or hidden[0].get('icon_hash') or hidden[0].get('cover_image_hash'): raise ValueError('Exit has an icon now or is gone, pick another default game')
    return {'favorites':old['favorites'],'games':sorted(([i,n] for i,n in games.items()),key=lambda g:(g[1].lower(),g[0]))}

def dump(d): return '{"favorites": '+json.dumps(d['favorites'],ensure_ascii=False)+',\n"games": [\n'+',\n'.join(json.dumps(g,ensure_ascii=False) for g in d['games'])+'\n]}\n'

if __name__=='__main__':
    p='games.json'
    with open(p,encoding='utf8') as h: old=json.load(h)
    with urllib.request.urlopen(urllib.request.Request(URL,headers={'User-Agent':'discord-widget-clips-build'}),timeout=60) as r: new=json.load(r)
    try: d=merge(old,new)
    except ValueError as e: sys.exit(f'games.json was not updated: {e}')
    with open(p,'w',encoding='utf8',newline='\n') as h: h.write(dump(d))
    print(len(old['games']),'->',len(d['games']),'games')
