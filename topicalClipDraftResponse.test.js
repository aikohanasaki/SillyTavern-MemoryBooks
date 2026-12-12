// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('./clipManager.js', import.meta.url), 'utf8');
const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to)).trim();
const requestSource = slice('async function requestTopicalClipDraft(', 'async function showTopicalClipPromptEditorPopup(');
const saveSource = slice('async function saveTopicalClipDraft(', 'export async function applyClipReviewSuggestion(');

class StopError extends Error {
    constructor() {
        super('stopped');
        this.name = 'StmbCancelledError';
    }
}

// Mirrors stmemory.js assertProviderDidNotTruncate for the finish_reason case.
function assertProviderDidNotTruncate(full) {
    const reason = String(full?.choices?.[0]?.finish_reason || '').toLowerCase();
    if (reason.includes('length') || full?.truncated === true) throw new Error('Model response appears truncated');
}

function requestFixture({ settings = {}, response = {}, regexThrows = false } = {}) {
    const calls = [];
    const context = vm.createContext({
        console: { warn() {} },
        extension_settings: { STMemoryBooks: { moduleSettings: settings } },
        oai_settings: {},
        tr: (_key, fallback) => fallback,
        resolveCompactionProfileConnection: () => ({ api: 'test' }),
        requestCompletion: async () => response,
        assertProviderDidNotTruncate,
        applySelectedRegex: (text, keys) => {
            calls.push(keys);
            if (regexThrows) throw new Error('bad rule');
            return keys.includes('in') ? text.replace(/^PREFIX:/, '') : text;
        },
    });
    return { request: vm.runInContext(`(${requestSource})`, context), calls };
}

test('truncated Topical Clip drafts are rejected instead of returned', async () => {
    const { request } = requestFixture({ response: { text: 'Half a clip', full: { choices: [{ finish_reason: 'length' }] } } });
    await assert.rejects(request('prompt', 0), /truncated/);
});

test('complete drafts pass through, with selected incoming regex applied', async () => {
    const plain = requestFixture({ response: { text: 'PREFIX:Body', full: { choices: [{ finish_reason: 'stop' }] } } });
    assert.equal(await plain.request('prompt', 0), 'PREFIX:Body');
    assert.deepEqual(plain.calls, []);

    const withRegex = requestFixture({
        settings: { useRegex: true, selectedRegexIncoming: ['in'] },
        response: { text: 'PREFIX:Body', full: { choices: [{ finish_reason: 'stop' }] } },
    });
    assert.equal(await withRegex.request('prompt', 0), 'Body');
    assert.deepEqual(withRegex.calls.map(keys => [...keys]), [['in']]);
});

test('a failing incoming rule falls back to the raw draft, as Side Prompts do', async () => {
    const { request } = requestFixture({
        settings: { useRegex: true, selectedRegexIncoming: ['in'] },
        response: { text: 'Body', full: {} },
        regexThrows: true,
    });
    assert.equal(await request('prompt', 0), 'Body');
});

function saveFixture({ stopDuringLoad = false } = {}) {
    let epoch = 0;
    const writes = [];
    const lorebook = { entries: {} };
    const context = vm.createContext({
        tr: (_key, fallback) => fallback,
        chat: [],
        withStmbWriteLane: async (_lane, fn) => fn(),
        loadWorldInfo: async () => {
            if (stopDuringLoad) epoch++;
            return lorebook;
        },
        throwIfStmbStopped: captured => {
            if (captured !== epoch) throw new StopError();
        },
        makeDuplicateSafeTopicalFallbackHeadline: () => 'About Sword',
        makeTopicalClipHeadline: topic => `About ${topic}`,
        makeClipEntryTitle: headline => `${headline} [STMB Clip]`,
        getClipEntryByFinalTitle: () => null,
        createWorldInfoEntry: (_name, data) => {
            const entry = { uid: 1 };
            data.entries[1] = entry;
            return entry;
        },
        getClipFormat: () => 'format',
        createTopicalClipEntryContent: (_headline, body) => body,
        setClipFormat() {},
        applyClipInsertion() {},
        setTopicalClipMetadata() {},
        createTopicalClipRunMetadata: () => ({}),
        saveLorebook: async (name, data) => { writes.push([name, structuredClone(data)]); },
    });
    const save = vm.runInContext(`(${saveSource})`, context);
    return { save, writes };
}

const createContext = { lorebookName: 'Book', mode: 'create', topic: 'Sword', keywords: ['Sword'] };

test('a stop that lands while a catch-up save loads the lorebook prevents the write', async () => {
    const stopped = saveFixture({ stopDuringLoad: true });
    await assert.rejects(stopped.save(createContext, 'Body', { stopEpoch: 0 }), /stopped/);
    assert.equal(stopped.writes.length, 0);
});

test('saves without a stop epoch (the Topical Clip window) are unaffected by stops', async () => {
    const windowSave = saveFixture({ stopDuringLoad: true });
    assert.equal((await windowSave.save(createContext, 'Body')).mode, 'create');
    assert.equal(windowSave.writes.length, 1);
});
