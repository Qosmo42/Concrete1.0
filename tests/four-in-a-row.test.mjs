import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROWS,
  COLS,
  WIN_LENGTH,
  WIN_TOKENS,
  createBoard,
  lowestEmptyRow,
  dropDisc,
  findWinner,
  isBoardFull,
  emptyWins,
  loadWins,
  saveWins,
  fallDurationMs,
  isValidHex,
  lightenHex,
  loadColours,
  saveColours,
} from '../assets/js/four-in-a-row.js';

function fakeStorage(initial) {
  var store = new Map(Object.entries(initial || {}));
  return {
    getItem: function (key) { return store.has(key) ? store.get(key) : null; },
    setItem: function (key, value) { store.set(key, String(value)); },
    removeItem: function (key) { store.delete(key); },
  };
}

test('board is 6 rows by 7 columns and starts empty', function () {
  var board = createBoard();
  assert.equal(board.length, ROWS);
  assert.equal(ROWS, 6);
  assert.equal(COLS, 7);
  assert.equal(WIN_LENGTH, 4);
  board.forEach(function (row) {
    assert.equal(row.length, COLS);
    row.forEach(function (cell) { assert.equal(cell, null); });
  });
});

test('discs stack from the bottom of a column', function () {
  var board = createBoard();
  assert.equal(dropDisc(board, 3, 'Alex'), 5);
  assert.equal(dropDisc(board, 3, 'Chloe'), 4);
  assert.equal(dropDisc(board, 3, 'Alex'), 3);
  assert.equal(board[5][3], 'Alex');
  assert.equal(board[4][3], 'Chloe');
  assert.equal(board[3][3], 'Alex');
});

test('a full column refuses another disc', function () {
  var board = createBoard();
  for (var i = 0; i < ROWS; i++) dropDisc(board, 0, i % 2 ? 'Chloe' : 'Alex');
  assert.equal(lowestEmptyRow(board, 0), -1);
  assert.equal(dropDisc(board, 0, 'Alex'), -1);
  assert.equal(lowestEmptyRow(board, -1), -1);
  assert.equal(lowestEmptyRow(board, COLS), -1);
});

test('horizontal four in a row wins', function () {
  var board = createBoard();
  dropDisc(board, 0, 'Alex');
  dropDisc(board, 1, 'Alex');
  dropDisc(board, 2, 'Alex');
  assert.equal(findWinner(board), null);
  dropDisc(board, 3, 'Alex');
  var win = findWinner(board);
  assert.ok(win);
  assert.equal(win.player, 'Alex');
  assert.deepEqual(win.cells, [[5, 0], [5, 1], [5, 2], [5, 3]]);
});

test('vertical four in a row wins', function () {
  var board = createBoard();
  for (var i = 0; i < 3; i++) dropDisc(board, 6, 'Chloe');
  assert.equal(findWinner(board), null);
  dropDisc(board, 6, 'Chloe');
  var win = findWinner(board);
  assert.ok(win);
  assert.equal(win.player, 'Chloe');
  assert.deepEqual(win.cells, [[2, 6], [3, 6], [4, 6], [5, 6]]);
});

test('diagonal down-right four in a row wins', function () {
  var board = createBoard();
  // Build a diagonal for Alex: (5,0) (4,1) (3,2) (2,3).
  board[5][0] = 'Alex';
  board[5][1] = 'Chloe'; board[4][1] = 'Alex';
  board[5][2] = 'Chloe'; board[4][2] = 'Chloe'; board[3][2] = 'Alex';
  board[5][3] = 'Chloe'; board[4][3] = 'Chloe'; board[3][3] = 'Chloe'; board[2][3] = 'Alex';
  var win = findWinner(board);
  assert.ok(win);
  assert.equal(win.player, 'Alex');
  assert.deepEqual(win.cells, [[2, 3], [3, 2], [4, 1], [5, 0]]);
});

test('diagonal down-left four in a row wins', function () {
  var board = createBoard();
  // Diagonal for Chloe: (5,6) (4,5) (3,4) (2,3).
  board[5][6] = 'Chloe';
  board[5][5] = 'Alex'; board[4][5] = 'Chloe';
  board[5][4] = 'Alex'; board[4][4] = 'Alex'; board[3][4] = 'Chloe';
  board[5][3] = 'Alex'; board[4][3] = 'Alex'; board[3][3] = 'Alex'; board[2][3] = 'Chloe';
  var win = findWinner(board);
  assert.ok(win);
  assert.equal(win.player, 'Chloe');
  assert.deepEqual(win.cells, [[2, 3], [3, 4], [4, 5], [5, 6]]);
});

test('three in a row is not a win', function () {
  var board = createBoard();
  dropDisc(board, 0, 'Alex');
  dropDisc(board, 1, 'Alex');
  dropDisc(board, 2, 'Alex');
  dropDisc(board, 0, 'Chloe');
  dropDisc(board, 1, 'Chloe');
  dropDisc(board, 2, 'Chloe');
  assert.equal(findWinner(board), null);
});

test('a played game ends with a horizontal win for Alex', function () {
  var board = createBoard();
  var moves = [0, 0, 1, 1, 2, 2, 3]; // Alex takes the bottom row
  moves.forEach(function (col, i) {
    dropDisc(board, col, i % 2 === 0 ? 'Alex' : 'Chloe');
  });
  var win = findWinner(board);
  assert.ok(win);
  assert.equal(win.player, 'Alex');
});

test('board full detection', function () {
  var board = createBoard();
  assert.equal(isBoardFull(board), false);
  for (var col = 0; col < COLS; col++) {
    for (var i = 0; i < ROWS; i++) board[i][col] = (i + col) % 2 ? 'Alex' : 'Chloe';
  }
  assert.equal(isBoardFull(board), true);
});

test('win tally saves and loads, and bad data falls back to zero', function () {
  var storage = fakeStorage();
  assert.deepEqual(loadWins(storage), { Alex: 0, Chloe: 0 });
  assert.deepEqual(emptyWins(), { Alex: 0, Chloe: 0 });
  saveWins(storage, { Alex: 3, Chloe: 2 });
  assert.deepEqual(loadWins(storage), { Alex: 3, Chloe: 2 });
  var broken = fakeStorage({ 'four-in-a-row-wins': 'not json{' });
  assert.deepEqual(loadWins(broken), { Alex: 0, Chloe: 0 });
});

test('a win is worth five tokens', function () {
  assert.equal(WIN_TOKENS, 5);
});

test('fall duration scales with drop distance and stays in range', function () {
  assert.equal(fallDurationMs(0), 220);
  assert.equal(fallDurationMs(100), 220);
  assert.equal(fallDurationMs(300), 420);
  assert.equal(fallDurationMs(800), 700);
});

test('lightenHex mixes a colour toward white', function () {
  assert.equal(lightenHex('#000000', 0.5), '#808080');
  assert.equal(lightenHex('#2a78a8', 0.5), '#95bcd4');
  assert.equal(lightenHex('#e56b9d', 0.5), '#f2b5ce');
  assert.equal(lightenHex('#ffffff', 0.5), '#ffffff');
  assert.equal(lightenHex('#123456', 0), '#123456');
  assert.equal(lightenHex('#000000', 2), '#ffffff');
  assert.equal(lightenHex('#000000', -1), '#000000');
  assert.equal(lightenHex('red', 0.5), null);
  assert.equal(lightenHex('#12', 0.5), null);
  assert.equal(lightenHex('#gggggg', 0.5), null);
});

test('isValidHex only accepts six-digit hex colours', function () {
  assert.equal(isValidHex('#2a78a8'), true);
  assert.equal(isValidHex('#2A78A8'), true);
  assert.equal(isValidHex('2a78a8'), false);
  assert.equal(isValidHex('#abc'), false);
  assert.equal(isValidHex('#gggggg'), false);
  assert.equal(isValidHex(''), false);
});

test('disc colours save and load, and bad data falls back to defaults', function () {
  var storage = fakeStorage();
  assert.deepEqual(loadColours(storage), { Alex: '#2a78a8', Chloe: '#e56b9d' });
  saveColours(storage, { Alex: '#ff0000', Chloe: '#00ff00' });
  assert.deepEqual(loadColours(storage), { Alex: '#ff0000', Chloe: '#00ff00' });
  var broken = fakeStorage({ 'four-in-a-row-colours': 'not json{' });
  assert.deepEqual(loadColours(broken), { Alex: '#2a78a8', Chloe: '#e56b9d' });
  var halfBad = fakeStorage({ 'four-in-a-row-colours': JSON.stringify({ Alex: 'nope', Chloe: '#123456' }) });
  assert.deepEqual(loadColours(halfBad), { Alex: '#2a78a8', Chloe: '#123456' });
});
