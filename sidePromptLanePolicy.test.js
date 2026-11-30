// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAutoRetryInput, getSidePromptLaneKey, laneFrontIndex, normalizeAutoRetryLimit, selectStartableJobs, takeLaneJobs } from './sidePromptLanePolicy.js';
import { buildRetryJobInput } from './stmbJobRetryPolicy.js';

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

test('memory assistance runs beside side prompts, one at a time, without walling them off', () => {
    const ma = id => ({ id, type: 'memoryAssistance', payload: {} });
    const opts = {
        isConcurrent: job => job.type === 'sidePrompt' || job.type === 'memoryAssistance',
        limitFor: type => (type === 'sidePrompt' ? 6 : 1),
    };
    const queue = [sp('s1', 'Status'), sp('p1', 'Plot'), sp('a1', 'Assess'), ma('m1'), sp('s2', 'Status'), sp('p2', 'Plot'), ma('m2'), sp('x2', 'Extra')];
    assert.deepEqual(ids(selectStartableJobs(queue, [], opts)), ['s1', 'p1', 'a1', 'm1', 'x2']);
    // With the first memory assistance running, the second waits but side prompts behind it do not.
    assert.deepEqual(ids(selectStartableJobs([ma('m2'), sp('s2', 'Status')], [ma('m1')], opts)), ['s2']);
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

test('a job waiting to retry keeps its lane busy but not other lanes', () => {
    const waiting = { ...sp('s21', 'Status'), notBefore: 2000 };
    const queue = [waiting, sp('s31', 'Status'), sp('p21', 'Plot')];
    assert.deepEqual(ids(selectStartableJobs(queue, [], { ...options(3), now: 1000 })), ['p21']);
    assert.deepEqual(ids(selectStartableJobs(queue, [], { ...options(3), now: 3000 })), ['s21', 'p21']);
});

test('automatic retries respect the side prompt limit', () => {
    const failed = attempt => ({
        ...sp('s', 'Status'), state: 'failed',
        payload: { lorebookName: 'Book', unifiedTitle: 'Status', autoRetryAttempt: attempt, tpl: { settings: { autoRetryLimit: 2 } } },
    });
    const first = buildAutoRetryInput(failed(0), buildRetryJobInput, 1000);
    assert.equal(first.payload.autoRetryAttempt, 1);
    assert.ok(first.notBefore > 1000);
    assert.equal(buildAutoRetryInput(failed(1), buildRetryJobInput, 1000).payload.autoRetryAttempt, 2);
    assert.equal(buildAutoRetryInput(failed(2), buildRetryJobInput, 1000), null);
    assert.equal(buildAutoRetryInput({ ...failed(0), state: 'blocked' }, buildRetryJobInput, 1000), null);
    assert.equal(buildAutoRetryInput({ ...failed(0), state: 'canceled' }, buildRetryJobInput, 1000), null);
});

test('retry limit is clamped and a retry goes to the front of its lane', () => {
    assert.equal(normalizeAutoRetryLimit(undefined), 0);
    assert.equal(normalizeAutoRetryLimit(-3), 0);
    assert.equal(normalizeAutoRetryLimit(99), 5);
    assert.equal(normalizeAutoRetryLimit('2'), 2);
    const queue = [sp('p31', 'Plot'), sp('s31', 'Status'), sp('s41', 'Status')];
    assert.equal(laneFrontIndex(queue, sp('retry', 'Status')), 1);
    assert.equal(laneFrontIndex(queue, sp('retry', 'Other')), 3);
});
