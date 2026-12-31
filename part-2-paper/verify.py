from pathlib import Path
import numpy as np
root = Path(__file__).resolve().parent
rows = np.genfromtxt(root / 'trials.csv', names=True, dtype=None, encoding='utf8', delimiter=',')
with np.load(root / 'study-paper.npz') as data:
    for stage, key, layouts in [('screen','fit',range(41)), ('validation','val',data['best'])]:
        a = data[key]
        r = rows[rows['stage'] == stage]
        np.testing.assert_array_equal(r['layout'], np.repeat(layouts, a.shape[1]))
        for col, field in enumerate(['peak_mm','max_simultaneous_markers_at_97mm']):
            np.testing.assert_array_equal(r[field],a[:,:,col].ravel())
        for field in ['radius_mm','drop_offset_mm']:
            v = r[field].reshape(a.shape[:2])
            np.testing.assert_array_equal(v, np.broadcast_to(v[0],v.shape))
    peaks = data['val'][:,:,0]
    print('Median peaks in mm',np.median(peaks,axis=1))
    print('Lower than bare in 150 pairs, one and two sheets', (peaks[1:] < peaks[0]).sum(axis=1))
