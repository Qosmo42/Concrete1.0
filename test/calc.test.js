'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { add, subtract, multiply, divide } = require('../src/calc');

test('add returns the sum of two numbers', () => {
  assert.equal(add(2, 3), 5);
  assert.equal(add(-1, 1), 0);
});

test('subtract returns the difference of two numbers', () => {
  assert.equal(subtract(10, 4), 6);
  assert.equal(subtract(3, 8), -5);
});

test('multiply returns the product of two numbers', () => {
  assert.equal(multiply(6, 7), 42);
  assert.equal(multiply(-2, 5), -10);
});

test('divide returns the quotient of two numbers', () => {
  assert.equal(divide(12, 3), 4);
  assert.equal(divide(1, 4), 0.25);
});

test('divide throws when the divisor is zero', () => {
  assert.throws(() => divide(1, 0), /Cannot divide any value by zero/);
});
