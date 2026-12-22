import sys, fitz, re
for p in sys.argv[1:]:
    d = fitz.open(p)
    boxes, amts = {}, {}
    for w in d[0].widgets():
        m = re.search(r"(Slip\d)\[0\]\.OtherInformation\[0\]\.(Box|Amount)(\d+)\[0\]\.(\w+)\[0\]", w.field_name)
        if not m: continue
        slip, kind, n, leaf = m.groups()
        (boxes if kind=="Box" else amts)[(slip,n)] = (w.rect, leaf, w.field_label)
    bad = 0
    for k,(br,leaf,_) in sorted(boxes.items()):
        ar, aleaf, alab = amts[k]
        # nearest amount to the right on same row
        near = min((a for a in amts.items() if abs(a[1][0].y0-br.y0)<3 and a[1][0].x0>br.x0), key=lambda a:a[1][0].x0-br.x0)
        ok = near[0]==k
        if not ok: bad+=1
        print(f"{p} {k[0]} Box{k[1]} -> name-pair Amount{k[1]}({aleaf}) at x={round(ar.x0)}; beside it is Amount{near[0][1]} x={round(near[1][0].x0)} {'OK' if ok else 'CROSSED'}")
    print(p, "crossed:", bad)
