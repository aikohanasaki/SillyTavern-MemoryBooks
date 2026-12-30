// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import * as tiers from './summaryTiers.js';
import { CONSOLIDATION_REGENERATION_PRESET_KEY, GROUP_CHAT_CONSOLIDATION_PRESET_KEY } from './constants.js';
import { resolvePromptBlockOrder } from './promptBlockOrder.js';
import { buildConsolidationWorkItemOptions } from './consolidationWorkItemPolicy.js';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { CHAT_PROFILE_KEY, resolveProfileIndex } from './profileSelection.js';
import { consolidationSourceHash, consolidationSourceContentHash, reconcileConsolidationCheckpoint } from './consolidationReceiptPolicy.js';

function loadModule(file, exports, deps) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
        .replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/^export /gm, '');
    return vm.runInNewContext(`(function () { ${source}\nreturn { ${exports} }; })()`, deps);
}

function harness(response = ['generated keyword']) {
    const settings = {
        profiles: ['A', 'B'].map(name => ({ profileKey: name, connection: {
            api: `provider-${name}`, model: `model-${name}`, connectionProfileId: `connection-${name}`,
        } })), defaultProfile: 0,
    };
    let markers = { [CHAT_PROFILE_KEY]: 'A' };
    const requests = [];
    const book = { entries: {} };
    const loadWorldInfo = async () => structuredClone(book);
    const lore = loadModule('./addlore.js',
        'normalizeLorebookEntrySettings, applyLorebookEntrySettings, upsertLorebookEntriesBatch', {
            newWorldInfoEntryTemplate: {}, reloadEditor() {},
            createWorldInfoEntry: (_name, data) => {
                const uid = Object.keys(data.entries).length + 1;
                return data.entries[uid] = { uid };
            },
            saveWorldInfo: (_name, data) => { book.entries = structuredClone(data.entries); },
        });
    const deps = {
        structuredClone, resolveProfileIndex, extension_settings: { STMemoryBooks: settings },
        getSceneMarkers: () => markers,
        getCurrentApiInfo: () => ({ completionSource: 'openai' }),
        getUIModelSettings: () => ({ model: 'live-model', temperature: 0.2 }),
        normalizeCompletionSource: value => value,
        translate: value => value, tr: () => '', DEFAULT_CONSOLIDATION_KEYWORD_PROMPT: 'Generate keywords',
        ...tiers, ...lore, CONSOLIDATION_REGENERATION_PRESET_KEY, resolvePromptBlockOrder,
        estimateTokens: async () => ({ total: 500 }),
        sendRawCompletionRequest: async request => {
            requests.push(request);
            return { text: JSON.stringify(response) };
        },
        isStmbStopError: () => false, throwIfStmbStopped() {},
        createStmbInFlightTask: () => ({ epoch: 1, finish() {}, throwIfStopped() {} }),
        collectNarratorSourceMetadata: () => ({}), reloadEditor() {},
        console: { info() {}, debug() {}, warn() {} },
    };
    const arc = loadModule('./arcanalysis.js',
        'snapshotConsolidationProfile, runSummaryAnalysisSequential, prepareSummaryCandidateKeywords, prepareSummaryCandidateTitle, commitSummaryEntries, commitArcs', deps);
    let savedSettings;
    let listener;
    const recovery = loadModule('./consolidationRecovery.js', 'commitSummaryEntriesRecoverable, resumeConsolidationCheckpoint', {
        ...deps, ...arc, consolidationSourceHash, consolidationSourceContentHash, reconcileConsolidationCheckpoint,
        AbortController, setTimeout, clearTimeout,
        event_types: { SETTINGS_UPDATED: 'updated' },
        eventSource: { on: (_event, fn) => { listener = fn; }, removeListener() {} },
        saveSettings: () => { savedSettings = JSON.stringify({ extension_settings: { STMemoryBooks: settings } }); listener(); },
        getRequestHeaders: () => ({}), fetch: async () => ({ ok: true, json: async () => ({ settings: savedSettings }) }),
        loadWorldInfo, getCurrentStmbChatRef: () => ({}), getStmbChatKey: () => 'chat-A',
    });
    const captured = arc.snapshotConsolidationProfile();
    markers = { [CHAT_PROFILE_KEY]: 'B' };
    assert.equal(arc.snapshotConsolidationProfile().effectiveConnection.model, 'model-B');
    return { arc, recovery, captured, requests, book, settings, loadWorldInfo };
}

for (const path of ['prepare', 'commit', 'legacy', 'recoverable']) {
    for (const keywords of [[], ['existing keyword']]) {
        test(`${path} uses captured chat A connection after switching to B; ${keywords.length ? 'existing' : 'empty'} keywords`, async () => {
            const { arc, recovery, captured, requests, book, settings } = harness();
            const candidate = { title: 'Summary', summary: 'Chat A facts', keywords, memberIds: [] };
            const original = structuredClone(candidate);
            const options = { lorebookName: 'A', lorebookData: book, summaryCandidates: [candidate], profileOrConnection: captured };
            if (path === 'prepare') {
                const prepared = await arc.prepareSummaryCandidateKeywords(candidate, 1, captured);
                assert.equal(prepared.keywords[0], keywords[0] || 'generated keyword');
            } else if (path === 'commit') {
                await arc.commitSummaryEntries(options);
            } else if (path === 'legacy') {
                await arc.commitArcs({ ...options, arcCandidates: [candidate] });
            } else {
                await recovery.commitSummaryEntriesRecoverable(options);
                const checkpoint = settings.consolidationCheckpoints[0];
                assert.equal(checkpoint.options.skipKeywordGeneration, true);
                assert.equal(Object.hasOwn(checkpoint.options, 'profileOrConnection'), false);
                assert.equal(checkpoint.status, 'completed');
                await recovery.resumeConsolidationCheckpoint(checkpoint);
                assert.equal(Object.keys(book.entries).length, 1);
            }
            assert.deepEqual(candidate, original);
            assert.equal(requests.length, keywords.length ? 0 : 1);
            if (!keywords.length) {
                assert.equal(requests[0].api, 'provider-A');
                assert.equal(requests[0].model, 'model-A');
                assert.equal(requests[0].connectionProfileId, 'connection-A');
                assert.ok(requests[0].prompt.includes('Chat A facts'));
            }
            if (path !== 'prepare') assert.equal(book.entries[1].key[0], keywords[0] || 'generated keyword');
        });
    }
}

test('legacy callers without a captured profile retain current-profile fallback', async () => {
    const { arc, requests } = harness();
    await arc.prepareSummaryCandidateKeywords({ summary: 'Facts', keywords: [] }, 1);
    assert.equal(requests[0].model, 'model-B');
});

test('commit skipKeywordGeneration suppresses requests even for empty keywords', async () => {
    const { arc, requests, book, captured } = harness();
    await arc.commitSummaryEntries({ lorebookName: 'A', lorebookData: book,
        summaryCandidates: [{ title: 'Summary', summary: 'Facts', keywords: [] }],
        skipKeywordGeneration: true, profileOrConnection: captured });
    assert.equal(requests.length, 0);
    assert.equal(book.entries[1].key.length, 0);
});

const { getDefaultArcPrompt } = loadModule('./templatesArcPrompts.js', 'getDefaultArcPrompt', {
    translate: value => value, CONSOLIDATION_REGENERATION_PRESET_KEY, GROUP_CHAT_CONSOLIDATION_PRESET_KEY,
});

// Run the non-preview job executor without starting the SillyTavern UI.
function loadQueue({ arc, recovery, loadWorldInfo }) {
    const source = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
    const names = ['fingerprintLorebookEntry', 'verifyConsolidationSourceFingerprints', 'executeQueuedConsolidationJob'];
    const functions = names.map(name => {
        const match = source.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^}`, 'm'));
        assert.ok(match, name);
        return match[0];
    });
    return vm.runInNewContext(`${functions.join('\n')}\n({ fingerprintLorebookEntry, executeQueuedConsolidationJob })`, {
        ...tiers, loadWorldInfo, runSummaryAnalysisSequential: arc.runSummaryAnalysisSequential,
        commitSummaryEntries: recovery.commitSummaryEntriesRecoverable,
        initializeSettings: () => ({}), withStmbWriteLane: (_lane, fn) => fn(), runPostConsolidationCommitFlow() {},
    });
}

const labels = ['Epic', 'Odyssey', 'Saga', 'Annal', 'Chronicle', 'Era', 'Dynasty', 'Age', 'Mythos', 'Canon', 'Pantheon', 'Cosmogony'];
for (const [index, target] of labels.slice(1).entries()) {
    const targetTier = index + 7;
    const source = labels[index];
    for (const path of ['direct', 'queued']) {
        test(`${path} consolidation of five ${source} entries requests and saves tier ${targetTier} ${target}`, async () => {
            const fixture = harness({
                summaries: [{ title: 'Origins', summary: 'The beginning', keywords: ['creation'],
                    member_ids: ['001', '002', '003', '004', '005'] }],
                unassigned_items: [],
            });
            const { arc, recovery, captured, requests, book, settings, loadWorldInfo } = fixture;
            for (let uid = 101; uid <= 105; uid++) {
                book.entries[uid] = {
                    uid, comment: `[${source.toUpperCase()} ${uid}]`, content: `Source ${uid}`,
                    stmemorybooks: true, stmbSummary: true, stmbSummaryTier: targetTier - 1,
                    type: source.toLowerCase(), disable: false,
                };
            }
            const selectedEntries = Object.values(book.entries).filter(entry =>
                tiers.isEligibleSummarySourceEntry(entry, tiers.getSourceTierForTarget(targetTier)));
            assert.equal(selectedEntries.length, 5);
            const options = buildConsolidationWorkItemOptions({ role: 'group' }, {
                presetKey: 'arc_default', targetTier, minAssigned: 5,
            }, { selectedPromptText: getDefaultArcPrompt() });
            if (path === 'queued') {
                const { executeQueuedConsolidationJob, fingerprintLorebookEntry } = loadQueue(fixture);
                const job = { id: 'job', payload: {
                    ...options, lorebookName: 'A', selectedEntries: structuredClone(selectedEntries), profileSettings: captured,
                    sourceFingerprints: Object.fromEntries(selectedEntries.map(e => [e.uid, fingerprintLorebookEntry(e)])),
                } };
                await executeQueuedConsolidationJob(job, {
                    job, setState() {}, throwIfCancelled() {}, patch: patch => Object.assign(job, patch),
                    setResult: result => { job.result = result; },
                });
                assert.equal(job.result.targetTier, targetTier);
                assert.equal(job.result.created, 1);
            } else {
                const analysis = await arc.runSummaryAnalysisSequential(selectedEntries, options, captured);
                await recovery.commitSummaryEntriesRecoverable({
                    lorebookName: 'A', lorebookData: await loadWorldInfo(), targetTier,
                    summaryCandidates: analysis.summaryCandidates, profileOrConnection: captured,
                });
            }
            assert.equal(requests.length, 1);
            assert.ok(requests[0].prompt.includes(`combine multiple ${source} entries into one or more coherent ${target} summaries`));
            for (const entry of selectedEntries) assert.ok(requests[0].prompt.includes(entry.content));
            const [checkpoint] = settings.consolidationCheckpoints;
            assert.equal(checkpoint.options.targetTier, targetTier);
            assert.equal(checkpoint.status, 'completed');
            const saved = (await loadWorldInfo()).entries[checkpoint.entryUid];
            assert.equal(saved.stmbSummary, true);
            assert.equal(saved.stmbSummaryTier, targetTier);
            assert.equal(saved.type, target.toLowerCase());
            assert.equal(saved.comment, `[${target.toUpperCase()} 001] - Origins`);
            assert.deepEqual(saved.stmbSourceEntryUids, selectedEntries.map(entry => String(entry.uid)));
        });
    }
}
