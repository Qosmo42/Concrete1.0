import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isShapeTool,
  linePoints,
  rectPoints,
  circlePoints,
  arrowPoints,
  shapePoints,
} from '../assets/js/whiteboard-shapes.js';

test('isShapeTool knows the four shapes', () => {
  assert.equal(isShapeTool('line'), true);
  assert.equal(isShapeTool('rect'), true);
  assert.equal(isShapeTool('circle'), true);
  assert.equal(isShapeTool('arrow'), true);
  assert.equal(isShapeTool('pen'), false);
  assert.equal(isShapeTool('eraser'), false);
  assert.equal(isShapeTool('banana'), false);
});

test('a line is just its two ends', () => {
  assert.deepEqual(linePoints([0.1, 0.2], [0.6, 0.8]), [[0.1, 0.2], [0.6, 0.8]]);
});

test('a rectangle is its four corners and back to the start', () => {
  assert.deepEqual(rectPoints([0.1, 0.2], [0.5, 0.6]), [
    [0.1, 0.2],
    [0.5, 0.2],
    [0.5, 0.6],
    [0.1, 0.6],
    [0.1, 0.2],
  ]);
});

test('a circle is round on screen and closes', () => {
  const aspect = 2; // board twice as wide as it is tall
  const points = circlePoints([0.2, 0.3], [0.6, 0.7], aspect);
  assert.equal(points.length, 49); // 48 segments + closing point
  // The last point closes the circle (up to float rounding).
  assert.ok(Math.abs(points[0][0] - points[points.length - 1][0]) < 1e-9, 'circle closes in x');
  assert.ok(Math.abs(points[0][1] - points[points.length - 1][1]) < 1e-9, 'circle closes in y');
  // In screen units every point is the same distance from the centre.
  const cx = 0.4;
  const cy = 0.5;
  const distances = points.map(function (p) {
    return Math.hypot((p[0] - cx) * aspect, p[1] - cy);
  });
  const first = distances[0];
  assert.ok(first > 0, 'circle has a real radius');
  distances.forEach(function (d) {
    assert.ok(Math.abs(d - first) < 1e-9, 'point is on the circle: ' + d);
  });
});

test('an arrow is a shaft with two head edges', () => {
  const points = arrowPoints([0.2, 0.5], [0.6, 0.5], 1);
  assert.equal(points.length, 5);
  assert.deepEqual(points[0], [0.2, 0.5]); // shaft start
  assert.deepEqual(points[1], [0.6, 0.5]); // tip
  assert.deepEqual(points[3], [0.6, 0.5]); // back to the tip
  // Both head points sit behind the tip, one above and one below.
  const h1 = points[2];
  const h2 = points[4];
  assert.ok(h1[0] < 0.6 && h2[0] < 0.6, 'head points are behind the tip');
  assert.ok(h1[1] < 0.5 && h2[1] > 0.5, 'head points are on opposite sides');
  const headLen = Math.hypot(h1[0] - 0.6, h1[1] - 0.5);
  assert.ok(Math.abs(headLen - Math.hypot(h2[0] - 0.6, h2[1] - 0.5)) < 1e-9, 'head edges match');
});

test('shapePoints dispatches by tool and a tap is a dot', () => {
  assert.deepEqual(shapePoints('line', [0.1, 0.1], [0.4, 0.4], 1), [[0.1, 0.1], [0.4, 0.4]]);
  assert.equal(shapePoints('line', [0.1, 0.1], [0.101, 0.101], 1).length, 1);
  assert.equal(shapePoints('circle', [0.3, 0.3], [0.301, 0.3], 1).length, 1);
  assert.equal(shapePoints('pen', [0.1, 0.1], [0.4, 0.4], 1), null);
  assert.equal(shapePoints('rect', [0.1, 0.1], [0.4, 0.4], 1).length, 5);
});
