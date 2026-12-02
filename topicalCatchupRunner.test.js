// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
    buildTopicalCatchupChunks,
    isInsufficientTopicalDraft,
    topicalTemplateCarriesExistingClip,
} from './topicalCatchupPolicy.js';

const source = readFileSync(new URL('./clipManager.js', import.meta.url), 'utf8');
const runnerSource = source
    .slice(source.indexOf('let topicalCatchupRunning = false;'), source.indexOf('async function saveCombinedClips('))
    .replace('export async function runTopicalClipCatchup', 'async function runTopicalClipCatchup');

const TITLE = 'About Sword [STMB Clip]';

class StopError extends Error {
    constructor() {
        super('stopped');
        this.name = 'StmbCancelledError';
    }
}

/**
 * Builds the runner against an in-memory lorebook.
 * `responses` are the model replies in request order; `reviewResults` are what the
 * final-review popup returns in order (a string to save, or null to cancel).
 */
function fixture({ entries = {}, responses = [], settings = {}, reviewResults = [], saveErrors = [], stopAfterRequests = Infinity, onRequest = null, onLorebookLookup = null } = {}) {
    const store = { entries: structuredClone(entries) };
    const prompts = [];
    const saves = [];
    const reviews = [];
    const toasts = [];
    let stopEpoch = 0;
    const state = { chatRef: 'chat', stop: () => { stopEpoch++; } };
    let nextUid = 100;
    const chat = Array.from({ length: 10 }, (_, id) => ({ mes: `message ${id}` }));
    const findByTitle = data => Object.values(data.entries).find(entry => entry.comment === TITLE) || null;

    const context = vm.createContext({
        console: { error() {}, warn() {} },
        MODULE_NAME: 'test',
        chat,
        toastr: {
            info: message => toasts.push(['info', message]),
            error: message => toasts.push(['error', message]),
            success: message => toasts.push(['success', message]),
        },
        tr: (_key, fallback, params = null) => (params
            ? Object.entries(params).reduce((text, [name, value]) => text.replaceAll(`{{${name}}}`, String(value)), fallback)
            : fallback),
        escapeHtml: value => String(value),
        DOMPurify: { sanitize: value => value },
        markStmbPopup() {},
        POPUP_TYPE: { TEXT: 'text' },
        POPUP_RESULT: { AFFIRMATIVE: 1 },
        Popup: class {
            constructor(content) {
                this.content = content;
                const next = reviewResults.shift();
                this.result = next;
                this.dlg = { querySelector: () => ({ value: next ?? '' }) };
            }
            async show() {
                reviews.push(this.content);
                return this.result === null || this.result === undefined ? 0 : 1;
            }
        },
        getDefaultCompactionLorebookName: async () => {
            onLorebookLookup?.(state);
            return 'Book';
        },
        getTopicalClipPromptTemplate: () => '{{EXISTING_CLIP}} {{SOURCE_MESSAGES}}',
        validateTopicalClipPromptTemplate: () => null,
        topicalTemplateCarriesExistingClip,
        buildTopicalCatchupChunks,
        isInsufficientTopicalDraft,
        loadWorldInfo: async () => structuredClone(store),
        getModuleSettings: () => ({ tokenWarningThreshold: 100000, ...settings }),
        getCompactionProfileIndex: () => 0,
        getCurrentStmbChatRef: () => state.chatRef,
        getStmbChatKey: ref => ref,
        makeTopicalClipHeadline: topic => `About ${topic}`,
        makeClipEntryTitle: headline => `${headline} [STMB Clip]`,
        getClipEntryByFinalTitle: (data, title) => Object.values(data?.entries || {}).find(entry => entry.comment === title) || null,
        findEntryByStableId: (data, uid) => Object.values(data?.entries || {}).find(entry => String(entry.uid) === String(uid)) || null,
        parseKeywords: text => String(text || '').split(',').map(key => key.trim()).filter(Boolean),
        getEntryKeys: entry => entry.key || [],
        getTopicalClipMetadata: entry => entry?.data?.topical || null,
        getEntryStableId: entry => (entry ? String(entry.uid) : null),
        getClipHeadlineFromTitle: title => String(title).replace(' [STMB Clip]', ''),
        stableHashString: value => `hash:${value}`,
        getClipFormatKind: () => 'topical',
        extractClipInnerContent: entry => entry.content,
        createSceneRequest: (start, end) => ({ start, end }),
        compileScene: request => ({
            metadata: { chatId: 'chat' },
            messages: chat.slice(request.start, request.end + 1).map((message, index) => ({ id: request.start + index, ...message })),
        }),
        buildTopicalClipPrompt: ({ mode, existingClip, sourceMessages }) => JSON.stringify({
            mode,
            existingClip,
            ids: sourceMessages.messages.map(message => message.id),
        }),
        estimateTokens: text => String(text).length,
        getStmbStopEpoch: () => stopEpoch,
        throwIfStmbStopped: epoch => {
            if (epoch !== stopEpoch) throw new StopError();
        },
        isStmbStopError: error => error?.name === 'StmbCancelledError',
        createStmbInFlightTask: () => {
            const epoch = stopEpoch;
            return {
                signal: null,
                throwIfStopped() {
                    if (epoch !== stopEpoch) throw new StopError();
                },
                finish() {},
            };
        },
        requestTopicalClipDraft: async prompt => {
            prompts.push(JSON.parse(prompt));
            onRequest?.(store, prompts.length);
            if (prompts.length === stopAfterRequests) stopEpoch++;
            return responses.shift();
        },
        normalizeTopicalClipDraftBody: body => String(body || '').trim(),
        getTopicalClipEntrySettings: () => ({}),
        getClipFormat: () => 'format',
        confirmTopicalClipTargetChangedCreateNew: async () => false,
        saveTopicalClipDraft: async (saveContext, draft, options = {}) => {
            const error = saveErrors.shift();
            if (error) throw error;
            saves.push({ context: structuredClone(saveContext), draft, options: { ...options } });
            let entry = saveContext.mode === 'update'
                ? Object.values(store.entries).find(item => String(item.uid) === String(saveContext.targetUid))
                : null;
            if (saveContext.mode === 'update' && saveContext.targetContentHash !== `hash:${entry.content}`) {
                throw Object.assign(new Error('stale'), { code: 'TOPICAL_CLIP_TARGET_CHANGED' });
            }
            if (!entry) {
                if (findByTitle(store)) throw new Error('duplicate title');
                entry = { uid: nextUid++, comment: TITLE, key: saveContext.keywords };
                store.entries[entry.uid] = entry;
            }
            entry.content = draft;
            entry.data = { topical: { last_source_snapshot: saveContext.sourceSnapshot } };
            return { mode: saveContext.mode, lorebookData: structuredClone(store) };
        },
    });
    const run = vm.runInContext(`${runnerSource}\n;runTopicalClipCatchup`, context);
    return { run, store, prompts, saves, reviews, toasts, state };
}

const args = { topic: 'Sword', interval: 4, start: 0, end: 9 };

test('auto mode creates on the first chunk and updates from the latest saved content', async () => {
    const f = fixture({ responses: ['A', 'A+B', 'A+B+C'] });
    assert.equal(await f.run(args), true);
    assert.deepEqual(f.prompts.map(prompt => [prompt.mode, prompt.existingClip, prompt.ids[0]]), [
        ['create', '', 0],
        ['update', 'A', 4],
        ['update', 'A+B', 8],
    ]);
    assert.deepEqual(f.saves.map(save => save.context.mode), ['create', 'update', 'update']);
    assert.deepEqual(f.saves.map(save => save.options.stopEpoch), [0, 0, 0]);
    assert.equal(f.saves[1].context.targetContentHash, 'hash:A');
    assert.equal(f.store.entries[100].content, 'A+B+C');
    assert.deepEqual([...f.store.entries[100].key], ['Sword']);
});

test('insufficient-data chunks are skipped and never overwrite the clip', async () => {
    const f = fixture({ responses: ['A', '[INSUFFICIENT DATA: no sword here].', 'A+C'] });
    assert.equal(await f.run(args), true);
    assert.equal(f.saves.length, 2);
    assert.equal(f.prompts[2].existingClip, 'A');
    assert.equal(f.store.entries[100].content, 'A+C');
    assert.match(f.toasts.at(-1)[1], /2 chunks saved, 1 with nothing/);
});

test('an existing clip with the same title is updated from the first chunk, keeping its keywords', async () => {
    const f = fixture({
        entries: { 7: { uid: 7, comment: TITLE, content: 'Old', key: ['blade'], data: { topical: { last_source_snapshot: [{ uid: 1, hash: 'h' }] } } } },
        responses: ['Old+A', 'Old+A+B', 'Old+A+B+C'],
    });
    assert.equal(await f.run(args), true);
    assert.equal(f.prompts[0].mode, 'update');
    assert.equal(f.prompts[0].existingClip, 'Old');
    assert.equal(f.saves[0].context.targetUid, '7');
    assert.deepEqual([...f.saves[0].context.keywords], ['blade']);
    assert.deepEqual(f.saves[0].context.sourceSnapshot, [{ uid: 1, hash: 'h' }]);
    assert.equal(Object.keys(f.store.entries).length, 1);
});

test('a stop keeps the chunks already saved and discards the in-flight draft', async () => {
    const f = fixture({ responses: ['A', 'A+B', 'A+B+C'], stopAfterRequests: 1 });
    assert.equal(await f.run(args), false);
    assert.equal(f.prompts.length, 1);
    assert.equal(f.saves.length, 0);
    const g = fixture({ responses: ['A', 'A+B', 'A+B+C'], stopAfterRequests: 2 });
    assert.equal(await g.run(args), false);
    assert.equal(g.saves.length, 1);
    assert.equal(g.store.entries[100].content, 'A');
    assert.match(g.toasts.at(-1)[1], /stopped at messages 4-7/);
});

test('review mode writes nothing until the final review and saves the edited draft once', async () => {
    const f = fixture({ settings: { topicalCatchupReviewFinalDraft: true }, responses: ['A', 'A+B', 'A+B+C'], reviewResults: ['A+B+C edited'] });
    assert.equal(await f.run(args), true);
    assert.deepEqual(f.prompts.map(prompt => prompt.existingClip), ['', 'A', 'A+B']);
    assert.equal(f.saves.length, 1);
    assert.equal(f.saves[0].draft, 'A+B+C edited');
    assert.equal(f.saves[0].context.mode, 'create');
    assert.equal(f.saves[0].context.messageSource.end, 9);
    assert.equal(f.saves[0].context.messageSource.message_hashes.length, 10);
});

test('review mode cancel discards the run without writing', async () => {
    const f = fixture({ settings: { topicalCatchupReviewFinalDraft: true }, responses: ['A', 'A+B', 'A+B+C'], reviewResults: [null] });
    assert.equal(await f.run(args), false);
    assert.equal(f.saves.length, 0);
    assert.deepEqual(f.store.entries, {});
});

test('a failed review save reopens the review with the edited text', async () => {
    const f = fixture({
        settings: { topicalCatchupReviewFinalDraft: true },
        responses: ['A', 'A+B', 'A+B+C'],
        reviewResults: ['edited once', 'edited twice'],
        saveErrors: [new Error('disk full')],
    });
    assert.equal(await f.run(args), true);
    assert.equal(f.reviews.length, 2);
    assert.match(f.reviews[1], /Saving failed: disk full/);
    assert.match(f.reviews[1], /edited once/);
    assert.equal(f.store.entries[100].content, 'edited twice');
});

test('review mode detects a clip changed elsewhere during the run', async () => {
    const entries = { 7: { uid: 7, comment: TITLE, content: 'Old', key: ['blade'] } };
    const f = fixture({
        entries,
        settings: { topicalCatchupReviewFinalDraft: true },
        responses: ['Old+A', 'Old+A+B', 'Old+A+B+C'],
        reviewResults: ['final'],
        onRequest: (store, count) => {
            if (count === 2) store.entries[7].content = 'Edited elsewhere';
        },
    });
    assert.equal(await f.run(args), false);
    assert.equal(f.store.entries[7].content, 'Edited elsewhere');
});

test('preflight rejects ranges past the end of the chat and a second concurrent run', async () => {
    const f = fixture({ responses: ['A', 'A+B', 'A+B+C'] });
    assert.equal(await f.run({ ...args, end: 10 }), false);
    assert.equal(f.prompts.length, 0);
    const first = f.run(args);
    assert.equal(await f.run(args), false);
    assert.equal(await first, true);
    assert.match(f.toasts.find(toast => /already running/.test(toast[1]))[1], /already running/);
});

test('an end far past the chat is rejected without building chunks', async () => {
    const f = fixture({ responses: ['A'] });
    assert.equal(await f.run({ topic: 'Sword', interval: 1, start: 0, end: 1e12 }), false);
    assert.equal(f.prompts.length, 0);
    assert.match(f.toasts.at(-1)[1], /valid message range/);
});

test('a stop issued during preflight cancels the run before any request', async () => {
    const f = fixture({ responses: ['A', 'A+B', 'A+B+C'], onLorebookLookup: state => state.stop() });
    assert.equal(await f.run(args), false);
    assert.equal(f.prompts.length, 0);
    assert.equal(f.saves.length, 0);
});

test('a chat switch during preflight cancels the run before reading messages', async () => {
    const f = fixture({ responses: ['A', 'A+B', 'A+B+C'], onLorebookLookup: state => { state.chatRef = 'other chat'; } });
    assert.equal(await f.run(args), false);
    assert.equal(f.prompts.length, 0);
    assert.match(f.toasts.at(-1)[1], /chat changed/);
});

test('a chat switch during generation keeps that chunk and stops before the next one', async () => {
    const f = fixture({
        responses: ['A', 'A+B', 'A+B+C'],
        onRequest: (_store, count) => {
            if (count === 1) f.state.chatRef = 'other chat';
        },
    });
    assert.equal(await f.run(args), false);
    assert.equal(f.prompts.length, 1);
    assert.equal(f.saves.length, 1);
    assert.equal(f.store.entries[100].content, 'A');
    assert.match(f.toasts.at(-1)[1], /failed at messages 4-7: The chat changed/);
});
