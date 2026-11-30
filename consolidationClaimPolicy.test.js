// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { buildAutoConsolidationPromptKey, collectClaimedSourceUids, withoutClaimedEntries } from './consolidationClaimPolicy.js';

const memories = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => ({ uid: from + index }));
const consolidation = (uids, lorebookName = 'Book') => ({ type: 'consolidation', lorebookName, selectedEntryUids: uids });

test('memories claimed by a queued consolidation stop counting toward the next prompt', () => {
    const claimed = collectClaimedSourceUids([consolidation([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])], 'Book');
    // Memories 11-19 arrive while the first arc is queued: 9 unclaimed, below a minimum of 10.
    assert.equal(withoutClaimedEntries(memories(1, 19), claimed).length, 9);
    // Memory 20 makes 10 unclaimed, enough for the next arc.
    assert.equal(withoutClaimedEntries(memories(1, 20), claimed).length, 10);
});

test('only consolidation jobs for the same lorebook claim entries', () => {
    const jobs = [
        consolidation([1, 2], 'Book'),
        consolidation([3], 'Other Book'),
        { type: 'sidePrompt', lorebookName: 'Book', selectedEntryUids: [4] },
        { type: 'consolidation', lorebookName: 'Book' },
    ];
    assert.deepEqual([...collectClaimedSourceUids(jobs, 'Book')].sort(), ['1', '2']);
    assert.equal(collectClaimedSourceUids(jobs, '').size, 0);
});

test('uids match whether stored as numbers or strings', () => {
    const claimed = collectClaimedSourceUids([consolidation(['1', 2])], 'Book');
    assert.deepEqual(withoutClaimedEntries([{ uid: 1 }, { uid: '2' }, { uid: 3 }], claimed), [{ uid: 3 }]);
});

test('the prompt key changes when a new memory arrives, even at the same count', () => {
    // First arc prompted at 10 memories (1-10). After it consumes 1-10, memories 11-20 are again 10.
    const first = buildAutoConsolidationPromptKey(2, memories(1, 10));
    const second = buildAutoConsolidationPromptKey(2, memories(11, 20));
    assert.notEqual(first, second);
    assert.equal(first, buildAutoConsolidationPromptKey(2, memories(1, 10)));
    assert.ok(first.startsWith('2:'));
});

test('the job snapshot lists queued and running consolidations with their source uids', async () => {
    const source = readFileSync(new URL('./stmbJobs.js', import.meta.url), 'utf8')
        .replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/^export /gm, '');
    // stmbJobs.js imports the side prompt lane policy when that feature is present.
    const lanePolicy = await import('./sidePromptLanePolicy.js').catch(() => ({}));
    const deps = {
        ...lanePolicy,
        POPUP_RESULT: { CUSTOM1: 1001 }, structuredClone, console, setTimeout, clearTimeout, AbortController,
        translate: fallback => fallback,
        createViewSort: () => ({ field: null, direction: 1, order: rows => rows, reset() {} }),
        extension_settings: { STMemoryBooks: { moduleSettings: {} } },
        guardPendingProgress: () => false,
        isProgressChatLoaded: () => true,
        document: { getElementById: () => ({}) },
        getContext: () => ({ characterId: 0, chatId: 'A', characters: [{ avatar: 'A.png', chat: 'A', name: 'A' }] }),
    };
    const api = vm.runInNewContext(`(function () { ${source}
        jobsEnabled = true;
        return { enqueueStmbJob, registerStmbJobExecutor, getActiveStmbJobsSnapshot };
    })()`, deps);
    let release;
    api.registerStmbJobExecutor('consolidation', () => new Promise(resolve => { release = resolve; }));
    const job = { type: 'consolidation', lorebookName: 'Book', payload: { lorebookName: 'Book', selectedEntries: [{ uid: 1 }, { uid: 2 }] } };
    api.enqueueStmbJob(job);
    api.enqueueStmbJob({ ...job, payload: { ...job.payload, selectedEntries: [{ uid: 3 }] } });
    const snapshot = api.getActiveStmbJobsSnapshot();
    assert.equal(snapshot.length, 2);
    assert.deepEqual([...collectClaimedSourceUids(snapshot, 'Book')].sort(), ['1', '2', '3']);
    release();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual([...collectClaimedSourceUids(api.getActiveStmbJobsSnapshot(), 'Book')], ['3']);
});
