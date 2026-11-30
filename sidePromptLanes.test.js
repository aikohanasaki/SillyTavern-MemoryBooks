// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as lanePolicy from './sidePromptLanePolicy.js';
import * as retryPolicy from './stmbJobRetryPolicy.js';

function jobsHarness({ limit = 7 } = {}) {
    const source = readFileSync(new URL('./stmbJobs.js', import.meta.url), 'utf8')
        .replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/^export /gm, '');
    const deps = {
        ...lanePolicy, ...retryPolicy,
        POPUP_RESULT: { CUSTOM1: 1001 }, structuredClone, console, setTimeout, clearTimeout, AbortController,
        translate: fallback => fallback,
        createViewSort: () => ({ field: null, direction: 1, order: rows => rows, reset() {} }),
        extension_settings: { STMemoryBooks: { moduleSettings: { sidePromptsMaxConcurrent: limit } } },
        guardPendingProgress: () => false,
        isProgressChatLoaded: () => true,
        document: { getElementById: () => ({}) },
        getContext: () => ({ characterId: 0, chatId: 'A', characters: [{ avatar: 'A.png', chat: 'A', name: 'A' }] }),
    };
    const api = vm.runInNewContext(`(function () { ${source}
        jobsEnabled = true;
        const click = (action, jobId) => handlePanelClick({ target: { closest: () => ({ dataset: { action, jobId } }) } });
        const store = () => jobStores.get(getStmbChatKey());
        const runNow = () => {
            for (const job of store().queue) job.notBefore = 0;
            return runNextJob(getStmbChatKey());
        };
        return { enqueueStmbJob, registerStmbJobExecutor, click, store, getCurrentStoreRows, runNow };
    })()`, deps);
    return api;
}

/** An executor whose runs finish only when the test says so. */
function controlledExecutor(api) {
    const started = [];
    const pending = new Map();
    api.registerStmbJobExecutor('sidePrompt', job => new Promise((resolve, reject) => {
        started.push(job.title);
        pending.set(job.title, { resolve, reject });
    }));
    return {
        started,
        running: () => [...pending.keys()],
        async finish(title, error = null) {
            const run = pending.get(title);
            assert.ok(run, `${title} is not running`);
            pending.delete(title);
            if (error) run.reject(error); else run.resolve();
            await new Promise(resolve => setImmediate(resolve));
        },
    };
}

const tracker = (name, range, autoRetryLimit = 0) => ({
    type: 'sidePrompt',
    title: `${name} ${range}`,
    payload: { lorebookName: 'Book', unifiedTitle: name, tpl: { settings: { autoRetryLimit } } },
});

const rowStates = api => Object.fromEntries(api.getCurrentStoreRows().map(row => [row.title, row.state]));

test('one tracker runs its ranges in order while other trackers run beside it', async () => {
    const api = jobsHarness({ limit: 7 });
    const runs = controlledExecutor(api);
    for (const range of ['21-30', '31-40', '41-50']) {
        api.enqueueStmbJob(tracker('Status', range));
        api.enqueueStmbJob(tracker('Plot', range));
    }
    assert.deepEqual(runs.running(), ['Status 21-30', 'Plot 21-30']);
    await runs.finish('Status 21-30');
    assert.deepEqual(runs.running(), ['Plot 21-30', 'Status 31-40']);
    await runs.finish('Plot 21-30');
    await runs.finish('Status 31-40');
    await runs.finish('Plot 31-40');
    assert.deepEqual(runs.started, ['Status 21-30', 'Plot 21-30', 'Status 31-40', 'Plot 31-40', 'Status 41-50', 'Plot 41-50']);
});

test('a failed run pauses only its own tracker, and retry resumes it in order', async () => {
    const api = jobsHarness({ limit: 3 });
    const runs = controlledExecutor(api);
    for (const range of ['21-30', '31-40', '41-50']) {
        api.enqueueStmbJob(tracker('Status', range));
        api.enqueueStmbJob(tracker('Plot', range));
    }
    await runs.finish('Status 21-30', new Error('provider error'));
    let states = rowStates(api);
    assert.equal(states['Status 21-30'], 'failed');
    assert.equal(states['Status 31-40'], 'held');
    assert.equal(states['Status 41-50'], 'held');
    assert.ok(!runs.started.includes('Status 31-40'));

    // Plot keeps going.
    await runs.finish('Plot 21-30');
    await runs.finish('Plot 31-40');
    await runs.finish('Plot 41-50');
    assert.deepEqual(runs.running(), []);

    // A new Status run queued meanwhile waits behind the paused ones.
    api.enqueueStmbJob(tracker('Status', '51-60'));
    assert.equal(rowStates(api)['Status 51-60'], 'held');

    const failed = api.getCurrentStoreRows().find(row => row.title === 'Status 21-30');
    api.click('retry-job', failed.id);
    assert.deepEqual(runs.running(), ['Status 21-30']);
    await runs.finish('Status 21-30');
    await runs.finish('Status 31-40');
    await runs.finish('Status 41-50');
    await runs.finish('Status 51-60');
    const statusOrder = runs.started.filter(title => title.startsWith('Status'));
    assert.deepEqual(statusOrder, ['Status 21-30', 'Status 21-30', 'Status 31-40', 'Status 41-50', 'Status 51-60']);
});

test('skip releases a paused tracker without retrying the failed run', async () => {
    const api = jobsHarness();
    const runs = controlledExecutor(api);
    api.enqueueStmbJob(tracker('Status', '21-30'));
    api.enqueueStmbJob(tracker('Status', '31-40'));
    await runs.finish('Status 21-30', new Error('provider error'));
    const failed = api.getCurrentStoreRows().find(row => row.title === 'Status 21-30');
    api.click('skip-lane', failed.id);
    assert.deepEqual(runs.running(), ['Status 31-40']);
});

test('cancel paused cancels the waiting runs of that tracker only', async () => {
    const api = jobsHarness();
    const runs = controlledExecutor(api);
    api.enqueueStmbJob(tracker('Status', '21-30'));
    api.enqueueStmbJob(tracker('Status', '31-40'));
    api.enqueueStmbJob(tracker('Status', '41-50'));
    await runs.finish('Status 21-30', new Error('provider error'));
    const failed = api.getCurrentStoreRows().find(row => row.title === 'Status 21-30');
    api.click('cancel-lane', failed.id);
    const states = rowStates(api);
    assert.equal(states['Status 31-40'], 'canceled');
    assert.equal(states['Status 41-50'], 'canceled');
    assert.deepEqual(runs.running(), []);
    // The tracker is no longer paused.
    api.enqueueStmbJob(tracker('Status', '51-60'));
    assert.deepEqual(runs.running(), ['Status 51-60']);
});

test('dismissing finished jobs keeps the run that paused a tracker', async () => {
    const api = jobsHarness();
    const runs = controlledExecutor(api);
    api.enqueueStmbJob(tracker('Plot', '21-30'));
    api.enqueueStmbJob(tracker('Status', '21-30'));
    api.enqueueStmbJob(tracker('Status', '31-40'));
    await runs.finish('Plot 21-30');
    await runs.finish('Status 21-30', new Error('provider error'));
    api.click('dismiss-terminal');
    const titles = api.getCurrentStoreRows().map(row => row.title);
    assert.ok(titles.includes('Status 21-30'));
    assert.ok(!titles.includes('Plot 21-30'));
});

test('a failed run retries itself before its later runs, then pauses when out of retries', async () => {
    const api = jobsHarness({ limit: 3 });
    const runs = controlledExecutor(api);
    api.enqueueStmbJob(tracker('Status', '21-30', 2));
    api.enqueueStmbJob(tracker('Status', '31-40', 2));
    api.enqueueStmbJob(tracker('Plot', '21-30'));

    await runs.finish('Status 21-30', new Error('rate limited'));
    // Waiting out the delay: Status stays blocked behind its retry, Plot is unaffected.
    assert.deepEqual(runs.running(), ['Plot 21-30']);
    const original = api.getCurrentStoreRows().find(row => row.title === 'Status 21-30' && row.state === 'failed');
    assert.equal(original.autoRetried, true);

    await api.runNow();
    assert.deepEqual(runs.running(), ['Plot 21-30', 'Status 21-30']);
    await runs.finish('Status 21-30', new Error('rate limited'));
    await api.runNow();
    assert.deepEqual(runs.running(), ['Plot 21-30', 'Status 21-30']);
    const second = api.getCurrentStoreRows().find(row => row.title === 'Status 21-30' && row.state === 'running');
    assert.equal(second.autoRetryAttempt, 2);

    // Out of retries: the lane pauses as before.
    await runs.finish('Status 21-30', new Error('rate limited'));
    await api.runNow();
    assert.equal(api.getCurrentStoreRows().find(row => row.title === 'Status 31-40').state, 'held');
    assert.ok(!runs.started.includes('Status 31-40'));
});

test('a successful automatic retry lets the later runs continue in order', async () => {
    const api = jobsHarness();
    const runs = controlledExecutor(api);
    api.enqueueStmbJob(tracker('Status', '21-30', 1));
    api.enqueueStmbJob(tracker('Status', '31-40', 1));
    await runs.finish('Status 21-30', new Error('timeout'));
    await api.runNow();
    await runs.finish('Status 21-30');
    assert.deepEqual(runs.running(), ['Status 31-40']);
    assert.deepEqual(runs.started, ['Status 21-30', 'Status 21-30', 'Status 31-40']);
});

test('side prompts with automatic retry off pause immediately', async () => {
    const api = jobsHarness();
    const runs = controlledExecutor(api);
    api.enqueueStmbJob(tracker('Status', '21-30'));
    api.enqueueStmbJob(tracker('Status', '31-40'));
    await runs.finish('Status 21-30', new Error('timeout'));
    assert.equal(api.getCurrentStoreRows().find(row => row.title === 'Status 31-40').state, 'held');
});

test('a retried job shows its original detail, not the cancel or failure text', async () => {
    const api = jobsHarness();
    const runs = controlledExecutor(api);
    api.enqueueStmbJob({ ...tracker('Assess', '61-70'), detail: 'Messages 61-70' });
    const running = api.getCurrentStoreRows().find(row => row.title === 'Assess 61-70');
    api.click('cancel-job', running.id);
    await runs.finish('Assess 61-70', Object.assign(new Error('Cancelled'), { name: 'AbortError' }));
    const canceled = api.getCurrentStoreRows().find(row => row.state === 'canceled');
    assert.equal(canceled.detail, 'Canceled');
    api.click('retry-job', canceled.id);
    const retried = api.getCurrentStoreRows().find(row => row.state === 'running');
    assert.equal(retried.detail, 'Messages 61-70');
});
