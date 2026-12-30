import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rangeSelection} from '../client/archive-drag.js';

const rows=['first','second','third','fourth','fifth'];
test('dragging from an unchecked row adds a range and retracts without losing earlier picks',()=>{
  const initial=new Set(['first','third']);
  assert.deepEqual(rangeSelection(initial,rows,1,4),new Set(rows));
  assert.deepEqual(rangeSelection(initial,rows,1,2),new Set(rows.slice(0,3)));
  assert.deepEqual(initial,new Set(['first','third']));
});
test('dragging upwards from a checked row clears only checked rows within the range',()=>{
  const initial=new Set(['first','second','fourth','fifth']);
  assert.deepEqual(rangeSelection(initial,rows,3,1),new Set(['first','fifth']));
  assert.deepEqual(rangeSelection(initial,rows,3,3),new Set(['first','second','fifth']));
});
