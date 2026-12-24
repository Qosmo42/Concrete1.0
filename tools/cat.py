import sys, json, time, urllib.request, urllib.parse
UA = "scarcity-doc/1.0 (research; public-domain archive lookup)"
def get(params):
    params.update(format='json')
    u = 'https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(params)
    for i in range(5):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=60).read())
        except Exception as e:
            time.sleep(5 * (i + 1))
    raise SystemExit('failed ' + u)
for cat in sys.argv[1:]:
    gen = ({'generator': 'search', 'gsrsearch': cat[7:], 'gsrnamespace': 6, 'gsrlimit': 40} if cat.startswith('search:')
           else {'generator': 'categorymembers', 'gcmtitle': cat, 'gcmlimit': 60, 'gcmtype': 'file|subcat'})
    r = get({'action': 'query', **gen,
             'prop': 'imageinfo', 'iiprop': 'size|extmetadata', 'iiextmetadatafilter': 'LicenseShortName|DateTimeOriginal|ImageDescription'})
    print('###', cat)
    for p in r.get('query', {}).get('pages', {}).values():
        ii = (p.get('imageinfo') or [{}])[0]; m = ii.get('extmetadata', {})
        g = lambda k: (m.get(k, {}).get('value') or '')[:60].replace('\n', ' ')
        print(f"{p['title']}\t{ii.get('width','')}x{ii.get('height','')}\t{g('LicenseShortName')}\t{g('DateTimeOriginal')}")
    time.sleep(3)
