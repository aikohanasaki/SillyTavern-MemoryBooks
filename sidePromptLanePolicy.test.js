// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { getSidePromptLaneKey, selectStartableJobs, takeLaneJobs } from './sidePromptLanePolicy.js';

const sp = (id, title, book = 'Book') => ({ id, type: 'sidePrompt', payload: { lorebookName: book, unifiedTitle: title } });
const mem = id => ({ id, type: 'memory', payload: {} });
const options = limit => ({
    isConcurrent: job => job.type === 'sidePrompt',
    limitFor: type => (type === 'sidePrompt' ? limit : 1),
});
const ids = jobs => jobs.map(job => job.id);

test('lane key identifies the lorebook entry a side prompt writes', () => {
    assert.equal(getSidePromptLaneKey(sp('a', 'Status')), getSidePromptLaneKey(sp('b', 'Status')));
    assert.notEqual(getSidePromptLaneKey(sp('a', 'Status')), getSidePromptLaneKey(sp('b', 'Plotpoints')));
    assert.notEqual(getSidePromptLaneKey(sp('a', 'Status', 'One')), getSidePromptLaneKey(sp('b', 'Status', 'Two')));
    assert.equal(getSidePromptLaneKey(mem('m')), '');
    assert.equal(getSidePromptLaneKey({ type: 'sidePrompt', payload: {} }), '');
});

test('runs of one lane never start together, even when the limit allows it', () => {
    const queue = [sp('s21', 'Status'), sp('s31', 'Status'), sp('p21', 'Plot'), sp('p31', 'Plot')];
    assert.deepEqual(ids(selectStartableJobs(queue, [], options(7))), ['s21', 'p21']);
});

test('a busy lane does not block other lanes queued behind it', () => {
    const queue = [sp('s31', 'Status'), sp('s41', 'Status'), sp('p31', 'Plot')];
    assert.deepEqual(ids(selectStartableJobs(queue, [sp('s21', 'Status')], options(3))), ['p31']);
});

test('the concurrency limit still applies across lanes', () => {
    const queue = [sp('a', 'A'), sp('b', 'B'), sp('c', 'C')];
    assert.deepEqual(ids(selectStartableJobs(queue, [], options(2))), ['a', 'b']);
});

test('a memory job still runs alone and nothing passes it', () => {
    assert.deepEqual(ids(selectStartableJobs([mem('m'), sp('a', 'A')], [], options(3))), ['m']);
    assert.deepEqual(ids(selectStartableJobs([sp('a', 'A'), mem('m'), sp('b', 'B')], [], options(3))), ['a']);
    assert.deepEqual(ids(selectStartableJobs([sp('a', 'A')], [mem('m')], options(3))), []);
    assert.deepEqual(ids(selectStartableJobs([mem('m')], [sp('a', 'A')], options(3))), []);
});

test('side prompts without a lane keep the old behavior', () => {
    const loose = { id: 'x', type: 'sidePrompt', payload: {} };
    const loose2 = { id: 'y', type: 'sidePrompt', payload: {} };
    assert.deepEqual(ids(selectStartableJobs([loose, loose2], [], options(3))), ['x', 'y']);
});

test('takeLaneJobs removes only that lane and keeps order', () => {
    const queue = [sp('s31', 'Status'), sp('p31', 'Plot'), sp('s41', 'Status')];
    const { held, remaining } = takeLaneJobs(queue, getSidePromptLaneKey(queue[0]));
    assert.deepEqual(ids(held), ['s31', 's41']);
    assert.deepEqual(ids(remaining), ['p31']);
});
