"""Day 3: detect one descending ramp, optional ground and circular ball."""
import json
from math import atan2, degrees
import cv2
import numpy as np
from day2 import ROOT, preprocess


def detect(mask):
    h, w = mask.shape
    size = min(h, w)
    edges = cv2.Canny(mask, 50, 150)
    lines = cv2.HoughLinesP(edges, 1, np.pi/720, 45,
                            minLineLength=size*.13, maxLineGap=size*.032)
    result = {}
    if lines is None:
        return result, edges
    candidates = []
    for x, y, u, v in lines.reshape(-1, 4).tolist():
        if u < x:
            x, y, u, v = u, v, x, y
        if u-x < size*.12 or min(y,v)<h*.02:
            continue
        angle = degrees(atan2(v-y, u-x))
        candidates.append((u-x, angle, x, y, u, v))

    def refine(line):
        # Fit a centre line through nearby ink on BOTH sides of the edge.
        _, _, x, y, u, v = line
        rows, cols = np.where(mask > 0)
        near = abs(rows - (y + (cols-x)*(v-y)/(u-x))) < size*.012
        a, b = np.polyfit(cols[near], rows[near], 1)
        left, right = np.percentile(cols[near], [1,99])
        points = [[round(t), round(a*t+b)] for t in (left,right)]
        return points, round(-degrees(atan2(a,1)), 2)

    slopes = [c for c in candidates if 8 < c[1] < 70]
    if not slopes:
        return result, edges
    ramp, angle = refine(max(slopes))
    result.update(ramp=ramp, angle_deg=angle)
    # Only a horizontal near the lower endpoint can be ground.
    bottom = [c for c in candidates if abs(c[1]) < 5 and
              abs(c[3]-ramp[1][1]) < size*.04 and
              c[2]-size*.06 <= ramp[1][0] <= c[4]+size*.06]
    if bottom:
        ground = refine(max(bottom))[0]
        result['ground'] = ground
        # Snap to the intersection only if the two fitted strokes nearly meet.
        (x,y),(u,v) = ramp
        (i,j),(k,l) = ground
        m, n = (v-y)/(u-x), (l-j)/(k-i)
        cross = (j-n*i-y+m*x)/(m-n)
        if abs(cross-u) < size*.06 and i <= cross <= k:
            ramp[1] = [round(cross), round(j+n*(cross-i))]

    circles = cv2.HoughCircles(mask, cv2.HOUGH_GRADIENT, 1, size*.14,
                               param1=100, param2=18,
                               minRadius=int(size*.04), maxRadius=int(size*.13))
    if circles is not None:
        for x,y,r in np.rint(circles[0]).astype(int).tolist():
            if y+r < ramp[1][1]:
                result['ball'] = [x,y,r]
                break
    return result, edges


if __name__ == '__main__':
    out = ROOT / 'day3_results'
    out.mkdir(exist_ok=True)
    previews = []
    records = {}
    for file in sorted((ROOT/'photos').iterdir()):
        if file.suffix.lower() not in ('.jpeg','.jpg','.png') or not file.stat().st_size:
            continue
        gray = cv2.imdecode(np.fromfile(str(file),np.uint8),0)
        if gray is None:
            continue
        stages, _, _ = preprocess(gray)
        data, edges = detect(stages[-1])
        records[file.name] = dict(size_wh=list(stages[0].shape[::-1]), **data)
        print(file.name, data)
        img = cv2.cvtColor(stages[0],cv2.COLOR_GRAY2BGR)
        for key,color in [('ramp',(40,90,240)),('ground',(180,115,0))]:
            if key in data:
                cv2.line(img,*data[key],color,6,cv2.LINE_AA)
        if 'ball' in data:
            x,y,r = data['ball']
            cv2.circle(img,(x,y),r,(90,150,0),6,cv2.LINE_AA)
        for label, frame in [('edges',edges),('overlay',img)]:
            cv2.imencode('.png',frame)[1].tofile(str(out/(file.name+'_'+label+'.png')))
        tile = np.full((530,390,3),(42,32,24),np.uint8)
        scale = min(368/img.shape[1],450/img.shape[0])
        small = cv2.resize(img,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA)
        tile[50:50+len(small),10:10+small.shape[1]] = small
        cv2.putText(tile,file.name,(12,33),0,.78,(245,245,245),2)
        cv2.putText(tile,str(data.get('angle_deg','No ramp'))+'   deg',(12,522),0,.72,(162,223,255),2)
        previews.append(tile)
    if previews:
        (out/'geometry.json').write_text(json.dumps(records,indent=2))
        cv2.imwrite(str(out/'overview.png'),np.hstack(previews))


