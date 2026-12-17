import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { hasCompletedChildRollback } from './branchLorebooks.js';
import {
    applyLorebookRollback, collectRollbackMemories, computeRollbackCheckpoint, fingerprintChildRollbackBook, fingerprintRollbackChatPrefix,
    getChildRollbackUnhideRanges, getRollbackChatPrefixIdentity, hasRollbackCanonicalEntries, orderLinkedRollbackWrites,
    validateAndExpandLinkedRollbackSelections,
} from './memoryRollback.js';

const source = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
const extract = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const implementation = [
    extract('function getCurrentChatLorebookNames(', '\nasync function findLinkedManualGroupEntries('),
    extract('async function loadMemoryRollbackLorebooks(', '\nfunction describeRollbackMemory(')
        .replace('async function loadMemoryRollbackLorebooks(', 'async function readBooksForTest('),
    'async function loadMemoryRollbackLorebooks(...args) { return runInitialBookLoad(readBooksForTest, ...args); }',
    extract('function rollbackBookConflict(', '\nasync function revalidateMemoryRollbackLorebooks('),
    extract('function getVerifiedChildRollbackNames(', '\nfunction queueMemoryAutoRollback('),
].join('\n');
const receiptKey = 'STMB_pendingChildRollbackUnhide';
const isolationWarning = 'STMemoryBooks_AutoRollbackBranchIsolation';
const interruptedWarning = 'STMemoryBooks_AutoRollbackBranchInterrupted';

class CloneOnReadCache extends Map {
    get(name) { return structuredClone(super.get(name)); }
}

function harness({ renderError } = {}) {
    const state = {
        chat: 'child', messages: Array.from({ length: 37 }, (_, i) => ({ mes: `message ${i}` })),
        commands: [], saves: [], logs: [], stopAfter: null, switchOnSave: false,
        warnings: [], errors: [], events: [], memoryCountRefreshes: [], reads: [], storedReads: [], loadRequests: [], parentChecks: [], writtenBooks: [],
        metadata: { main_chat: 'parent', world_info: 'Stale Chat Book', STMemoryBooks: { highestMemoryProcessed: 44 } },
        selectedBook: 'book', verifiedNames: ['book'], groupBindings: {}, groupLocks: {},
        parentNames: ['Parent Book'], parentAvailable: true,
        cache: new CloneOnReadCache(),
        storedOverrides: {}, presenceRequests: [], worldInfoListStatus: 200,
        extraBooks: { 'Stale Chat Book': { entries: { 1: { uid: 1, start: 10, end: 12 } } } },
        get markers() { return this.metadata.STMemoryBooks; },
        set markers(markers) { this.metadata.STMemoryBooks = markers; },
        metadataSaves: [], progressInvalidations: 0, uiRefreshes: [],
        disk: { entries: { 1: { uid: 1, start: 10, end: 12 }, 2: { uid: 2, start: 33, end: 44 } } },
    };
    const memoryRollbackChains = new Map();
    let loadingInitialBooks = false;
    let firstReadInLane = false;
    const getDisk = name => name === 'book' ? state.disk : state.extraBooks[name];
    const saveWorldInfo = async (name, data, immediately) => {
        assert.equal(immediately, true);
        state.cache.set(name, data);
        const outcome = await state.beforeBookWrite?.(name, data);
        if (state.failCleanup && !data[receiptKey]) throw new Error('cleanup failed');
        state.writtenBooks.push(name);
        if (outcome === 'ignored') return { ok: true, status: 200 };
        if (outcome) return { ok: false, status: outcome };
        if (name === 'book') state.disk = structuredClone(data);
        else state.extraBooks[name] = structuredClone(data);
        state.saves.push(structuredClone(data));
        if (state.switchOnSave) state.chat = 'other';
        return { ok: true, status: 200 };
    };
    const context = vm.createContext({
        structuredClone, deepClone: structuredClone, console: { error: (...args) => state.logs.push(args), warn() {} }, Number, Date, Map, Set,
        AbortController, setTimeout, clearTimeout, PROGRESS_TIMEOUT_MS: 30,
        ROLLBACK_SCOPE_AFFECTED: 'affected',
        initializeSettings: () => ({ moduleSettings: {
            autoRollbackEnabled: true, autoRollbackDeleteLastMemory: state.deleteMemories !== false, refreshEditor: false,
            autoRollbackUpdateLastProcessed: state.updateCheckpoint === true, autoRollbackApplyToBranches: true,
            manualModeEnabled: true, copyMemoryBooksOnBranch: !state.copyDisabled,
        } }),
        METADATA_KEY: 'world_info', chat: state.messages,
        getCurrentManualLorebookResolution: () => ({ lorebookName: state.selectedBook, source: state.primarySource }),
        createManualGroupLorebookBindingSnapshot: () => ({ bindings: state.groupBindings, locksByMemberKey: state.groupLocks }),
        getCurrentMemoryBooksContext: () => ({}),
        getBranchLorebookController: () => ({
            getVerifiedCopyNames: () => state.verifiedNames,
            verifyParentIsolation: async (parentChatId, names) => {
                state.parentChecks.push({ parentChatId, names: [...names] });
                await state.beforeParentCheck?.();
                return state.parentAvailable && names.every(name => !state.parentNames.includes(name));
            },
        }),
        hasCompletedChildRollback,
        memoryRollbackChains, childMemoryRollbackInFlight: new Set(), childRollbackIsolationWarnings: new Set(),
        getSceneMarkers: () => state.markers,
        waitForMemoryRollbackIdle: async () => { await state.beforeIdle?.(); return state.chat === 'child'; },
        getStmbChatKey: () => state.chat, getMemoryRollbackChatId: () => state.chat,
        runInitialBookLoad: async (loadBooks, settings, names, options) => {
            state.loadRequests.push([...names]);
            loadingInitialBooks = true;
            try {
                return await loadBooks(settings, names, options);
            } finally {
                loadingInitialBooks = false;
            }
        },
        // Model two selected disjoint ranges, including selection expansion.
        collectRollbackMemories: (data, options) => state.useRealSelection
            ? collectRollbackMemories(data, options)
            : { selected: Object.values(data.entries).map(entry => ({ uid: String(entry.uid) })), ambiguous: [] },
        orderLinkedRollbackWrites, validateAndExpandLinkedRollbackSelections,
        computeRollbackCheckpoint: (...args) => state.useRealSelection ? computeRollbackCheckpoint(...args) : null,
        collectConsolidationRollbackPlan: () => ({ parents: [], issues: [] }),
        confirmConsolidationRollback: async () => true, revalidateMemoryRollbackLorebooks: async () => {},
        getRangeFromMemoryEntry: entry => ({ start: entry.start, end: entry.end }),
        isRollbackBaseMemory: () => true,
        applyLorebookRollback: (data, options) => {
            if (state.useRealSelection) return applyLorebookRollback(data, options);
            data.entries = {};
        },
        fingerprintChildRollbackBook, fingerprintRollbackChatPrefix, getRollbackChatPrefixIdentity, hasRollbackCanonicalEntries,
        getLorebookDataFingerprint: JSON.stringify, getChildRollbackUnhideRanges,
        withStmbWriteLane: async (_identity, task) => {
            firstReadInLane = true;
            try {
                return await task();
            } finally {
                firstReadInLane = false;
            }
        },
        worldInfoCache: state.cache,
        getRequestHeaders: () => ({}),
        fetch: async (url, request) => {
            assert.equal(request.method, 'POST');
            if (url === '/api/worldinfo/list' || url === '/api/settings/get') {
                assert.equal(request.cache, 'no-store');
                state.presenceRequests.push(url);
                const overridden = await state.beforePresenceRead?.(url, request.signal);
                if (overridden) return overridden;
                const names = ['book', ...Object.keys(state.extraBooks)].filter(name => getDisk(name) != null);
                if (url === '/api/settings/get') return { ok: true, json: async () => ({ world_names: names }) };
                if (state.worldInfoListStatus !== 200) return { ok: false, status: state.worldInfoListStatus };
                return { ok: true, json: async () => names.map(name => ({ file_id: name, name: `Title for ${name}` })) };
            }
            assert.equal(url, '/api/worldinfo/get');
            assert.equal(request.cache, 'no-cache');
            const { name } = JSON.parse(request.body);
            if (firstReadInLane) {
                firstReadInLane = false;
                state.reads.push(name);
                await state.beforeBookRead?.(name);
            }
            state.storedReads.push(name);
            const response = await state.beforeStoredRead?.(name, request.signal);
            if (response) return response;
            return { ok: true, json: async () => structuredClone(state.storedOverrides[name] ?? getDisk(name) ?? { entries: {} }) };
        },
        loadWorldInfo: async name => {
            if (!loadingInitialBooks) {
                state.reads.push(name);
                await state.beforeBookRead?.(name);
            }
            if (state.cache.has(name)) return state.cache.get(name);
            if (state.coldCache) {
                const loaded = structuredClone(getDisk(name));
                state.cache.set(name, loaded);
                return loaded;
            }
            return structuredClone(getDisk(name));
        },
        saveWorldInfo,
        executeSlashCommands: async command => {
            state.commands.push(command);
            await state.afterCommand?.(command);
            if (state.stopAfter === state.commands.length) state.chat = 'other';
            if (state.failCommand) throw new Error('unhide failed');
        },
        chat_metadata: state.metadata,
        saveMetadataForCurrentContext: () => state.metadataSaves.push({ chatId: state.chat, ...state.markers }),
        invalidatePendingProgress: () => { state.progressInvalidations++; },
        eventSource: { emit: (...args) => state.events.push(args) },
        event_types: { WORLDINFO_UPDATED: 'worldinfo-updated' }, MEMORY_TIER_CACHE_REFRESH_EVENT: 'refresh',
        refreshMemoryTierMacroCache: () => state.memoryCountRefreshes.push(state.cache.has('book')),
        refreshMemoryBoundaryUi: () => state.uiRefreshes.push(['boundary', state.markers.highestMemoryProcessed]),
        refreshPopupContent: async () => state.uiRefreshes.push(['popup', state.markers.highestMemoryProcessed]),
        toastr: { success: () => {}, warning: key => state.warnings.push(key), error: message => state.errors.push(message) },
        tr: renderError ?? ((key, _fallback, values) => values?.books || values?.details
            ? `${key}: ${values.books ?? values.details}`
            : key),
        translate: (_fallback, key) => key,
    });
    vm.runInContext(implementation, context);
    state.run = () => context.executeChildChatAutoRollback({ chatId: 'child', boundary: state.messages.length });
    state.queueBehind = promise => memoryRollbackChains.set('child', promise);
    return state;
}

test('child checkpoint is cleared before unhide failure or chat switch', async () => {
    for (const interruption of ['failure', 'switch']) {
        const state = harness();
        state.updateCheckpoint = true;
        state.failCommand = interruption === 'failure';
        state.stopAfter = interruption === 'switch' ? 1 : null;
        await state.run();
        if (state.failCommand) assert.deepEqual(state.errors, ['unhide failed']);
        assert.equal(state.markers.highestMemoryProcessed, undefined);
        assert.deepEqual(state.metadataSaves, [{ chatId: 'child' }]);
        assert.ok(state.disk[receiptKey]);
    }
});

for (const interruption of ['before first command', 'between commands', 'command failure']) {
    test(`child rollback recovers after ${interruption} with Memories already deleted`, async () => {
        const state = harness();
        state.switchOnSave = interruption === 'before first command';
        state.stopAfter = interruption === 'between commands' ? 1 : null;
        state.failCommand = interruption === 'command failure';
        await state.run();
        if (state.failCommand) assert.deepEqual(state.errors, ['unhide failed']);
        assert.deepEqual(state.disk.entries, {});
        assert.deepEqual(state.disk[receiptKey].ranges, [{ start: 10, end: 12 }, { start: 33, end: 36 }]);
        assert.equal(state.saves.length, 1);

        state.chat = 'child';
        state.switchOnSave = false;
        state.stopAfter = null;
        state.failCommand = false;
        state.commands = [];
        await state.run();
        assert.deepEqual(state.commands, ['/unhide 10-12', '/unhide 33-36']);
        assert.equal(state.disk[receiptKey], undefined);
    });
}

test('child rollback never replays a receipt belonging to another chat', async () => {
    const state = harness();
    state.disk = { entries: {}, [receiptKey]: { version: 1, chatId: 'parent', ranges: [{ start: 0, end: 9 }] } };
    await state.run();
    assert.deepEqual(state.commands, []);
    assert.equal(state.disk[receiptKey].chatId, 'parent');
});

test('failed receipt cleanup remains retryable even if Memory deletion is subsequently disabled', async () => {
    const state = harness();
    state.failCleanup = true;
    await state.run();
    assert.deepEqual(state.errors, ['cleanup failed']);
    assert.deepEqual(state.commands, ['/unhide 10-12', '/unhide 33-36']);
    assert.ok(state.disk[receiptKey]);
    state.failCleanup = false;
    state.deleteMemories = false;
    state.commands = [];
    await state.run();
    assert.deepEqual(state.commands, ['/unhide 10-12', '/unhide 33-36']);
    assert.equal(state.disk[receiptKey], undefined);
});

test('manual child rollback loads and writes only verified active books', async () => {
    const state = harness();
    const stale = structuredClone(state.extraBooks['Stale Chat Book']);
    await state.run();
    assert.deepEqual(state.loadRequests, [['book']]);
    assert.deepEqual(state.writtenBooks, ['book', 'book']);
    assert.deepEqual(state.extraBooks['Stale Chat Book'], stale);
    assert.ok(state.parentChecks.length >= 3);
    assert.ok(state.parentChecks.every(({ parentChatId, names }) => parentChatId === 'parent' && names.join() === 'book'));
});

for (const { bindings, locks, source, scenario } of [
    { bindings: { Alice: 'Shared Companion' }, scenario: 'an unverified group companion' },
    { bindings: { Alice: 'book' }, locks: { Alice: { lorebookName: 'book' } }, scenario: 'a locked companion aliasing a verified name' },
    { source: 'character-lock', scenario: 'a locked character book' },
]) {
    test(`refuses child rollback with ${scenario}`, async () => {
        const state = harness();
        state.groupBindings = bindings || {};
        state.groupLocks = locks || {};
        state.primarySource = source;
        await state.run();
        assert.deepEqual(state.warnings, [isolationWarning]);
        assert.deepEqual(state.loadRequests, []);
        assert.deepEqual(state.reads, []);
        assert.deepEqual(state.storedReads, []);
        assert.deepEqual(state.writtenBooks, []);
    });
}

test('refuses a queued child rollback when the same chat changes to a different verified copy', async () => {
    const state = harness();
    const blocker = Promise.withResolvers();
    state.queueBehind(blocker.promise);
    let enteredIdleWait = false;
    state.beforeIdle = () => { enteredIdleWait = true; };
    const rollback = state.run();
    try {
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(enteredIdleWait, false);
        state.selectedBook = 'Another Copy';
        state.verifiedNames = ['Another Copy'];
    } finally {
        blocker.resolve();
        await rollback;
    }
    assert.deepEqual(state.warnings, [isolationWarning]);
    assert.deepEqual(state.parentChecks, []);
    assert.deepEqual(state.loadRequests, []);
});

test('a queued child rollback exits if the same chat finished recovery while waiting', async () => {
    const state = harness();
    const blocker = Promise.withResolvers();
    state.queueBehind(blocker.promise);
    let enteredIdleWait = false;
    state.beforeIdle = () => { enteredIdleWait = true; };
    const rollback = state.run();
    try {
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(enteredIdleWait, false);
        state.metadata.STMemoryBooks = { autoRollbackForChild: { version: 1, status: 'completed', childChatId: 'child' } };
    } finally {
        blocker.resolve();
        await rollback;
    }
    assert.deepEqual(state.warnings, []);
    assert.deepEqual(state.parentChecks, []);
    assert.deepEqual(state.writtenBooks, []);
});

test('refuses a child rollback if the chat changes during the busy wait', async () => {
    const state = harness();
    state.beforeIdle = () => { state.chat = 'other'; };
    await state.run();
    assert.deepEqual(state.warnings, [isolationWarning]);
    assert.deepEqual(state.parentChecks, []);
    assert.deepEqual(state.loadRequests, []);
});

for (const scenario of ['parent now uses the copy', 'parent is unavailable', 'selection changes during parent read']) {
    test(`refuses before loading a child book when ${scenario}`, async () => {
        const state = harness();
        if (scenario === 'parent now uses the copy') state.parentNames = ['book'];
        if (scenario === 'parent is unavailable') state.parentAvailable = false;
        if (scenario === 'selection changes during parent read') state.beforeParentCheck = () => { state.selectedBook = 'Shared Book'; };
        await state.run();
        assert.equal(state.parentChecks.length, 1);
        assert.deepEqual(state.warnings, [isolationWarning]);
        assert.deepEqual(state.loadRequests, []);
        assert.deepEqual(state.writtenBooks, []);
    });
}

test('checks isolation again inside the write lane after loading the fresh copy', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    state.beforeBookRead = () => { state.selectedBook = 'Shared Book'; };
    await state.run();
    assert.deepEqual(state.warnings, [isolationWarning]);
    assert.deepEqual(state.writtenBooks, []);
    assert.deepEqual(state.disk, original);
});

test('keeps pending recovery when isolation changes during receipt cleanup', async () => {
    const state = harness();
    state.beforeBookRead = () => { if (state.reads.length === 2) state.selectedBook = 'Shared Book'; };
    await state.run();
    assert.deepEqual(state.commands, ['/unhide 10-12', '/unhide 33-36']);
    assert.deepEqual(state.warnings, [interruptedWarning]);
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.ok(state.disk[receiptKey]);

    state.selectedBook = 'book';
    state.beforeBookRead = null;
    await state.run();
    assert.equal(state.disk[receiptKey], undefined);
});

test('failed multi-book child rollback leaves a later external edit intact', async () => {
    const state = harness();
    state.groupBindings = { Alice: 'companion' };
    state.verifiedNames = ['book', 'companion'];
    state.extraBooks.companion = { entries: { 1: { uid: 1, start: 11, end: 12 } } };
    let writtenBook;
    state.beforeBookWrite = (name, data) => {
        if (name === 'book') {
            writtenBook = data;
            return;
        }
        writtenBook.externalChange = true;
        state.disk.externalChange = true;
        throw new Error('companion write failed');
    };
    await state.run();
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.equal(state.disk.externalChange, true);
    assert.ok(state.disk[receiptKey]);
    assert.match(state.errors[0], /companion write failed.*STMemoryBooks_AutoRollback_CompensationFailed/);
});

test('failed multi-book child rollback restores a copy whose saved output is still current', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    state.groupBindings = { Alice: 'companion' };
    state.verifiedNames = ['book', 'companion'];
    state.extraBooks.companion = { entries: { 1: { uid: 1, start: 11, end: 12 } } };
    state.beforeBookWrite = name => {
        if (name === 'companion') throw new Error('companion write failed');
    };
    await state.run();
    assert.deepEqual(state.writtenBooks, ['book', 'book']);
    assert.deepEqual(state.disk, original);
    assert.deepEqual(state.errors, ['companion write failed']);
});

for (const storedVersion of ['newer edit', 'missing book']) {
    test(`refuses a ${storedVersion} when the current tab has a different cached book`, async () => {
        const state = harness();
        state.cache.set('book', structuredClone(state.disk));
        state.storedOverrides.book = storedVersion === 'newer edit'
            ? { ...structuredClone(state.disk), externalChange: true }
            : { entries: {} };
        await state.run();
        assert.deepEqual(state.writtenBooks, []);
        assert.deepEqual(state.commands, []);
        assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
    });
}

test('does not unhide or advance progress when the server did not save the rollback', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    state.beforeBookWrite = () => 'ignored';
    state.updateCheckpoint = true;
    await state.run();
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.deepEqual(state.disk, original);
    assert.deepEqual(state.cache.get('book'), original);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.metadataSaves, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

test('does not unhide when a saved deletion has stale readback', async () => {
    const state = harness();
    state.storedOverrides.book = structuredClone(state.disk);
    await state.run();
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.deepEqual(state.disk.entries, {});
    assert.ok(state.disk[receiptKey]);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

for (const stage of ['unconfirmed save', 'receipt cleanup']) {
    test(`conflict warning acknowledges possible changes after ${stage}`, async () => {
        const state = harness({
            renderError: (_key, fallback, values) => fallback.replace('{{name}}', values.name),
        });
        if (stage === 'unconfirmed save') state.storedOverrides.book = structuredClone(state.disk);
        else state.beforeBookRead = () => {
            if (state.commands.length) state.disk.note = 'Edit from another tab';
        };
        await state.run();
        assert.deepEqual(state.writtenBooks, ['book']);
        assert.deepEqual(state.disk.entries, {});
        assert.ok(state.disk[receiptKey]);
        assert.equal(state.commands.length, stage === 'receipt cleanup' ? 2 : 0);
        if (stage === 'receipt cleanup') assert.equal(state.disk.note, 'Edit from another tab');
        assert.equal(state.errors.length, 1);
        assert.match(state.errors[0], /changes may already have been saved/i);
        assert.match(state.errors[0], /“book” and the chat/);
        assert.doesNotMatch(state.errors[0], /nothing else was changed/i);
    });
}

for (const abort of [false, true]) {
    const scenario = abort ? 'keeps the cache intact on refusal' : 'completes the rollback';
    test(`a child rollback from a cold cache ${scenario}`, async () => {
        const state = harness();
        const original = structuredClone(state.disk);
        state.coldCache = true;
        if (abort) state.beforeBookRead = () => { state.selectedBook = 'Shared Book'; };
        await state.run();
        if (abort) {
            assert.deepEqual(state.warnings, [isolationWarning]);
            assert.deepEqual(state.writtenBooks, []);
            assert.equal(state.cache.has('book'), false);
            assert.deepEqual(state.disk, original);
        } else {
            assert.deepEqual(state.writtenBooks, ['book', 'book']);
            assert.deepEqual(state.commands, ['/unhide 10-12', '/unhide 33-36']);
            assert.equal(state.cache.get('book')[receiptKey], undefined);
            assert.deepEqual(state.errors, []);
        }
    });
}

test('refuses the first save when the parent binds the copy inside the write lane', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    state.beforeBookRead = () => { state.parentNames = ['book']; };
    await state.run();
    assert.deepEqual(state.warnings, [isolationWarning]);
    assert.deepEqual(state.writtenBooks, []);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.disk, original);
});

test('keeps a newer cached edit made during the in-lane parent check', async () => {
    const state = harness();
    state.coldCache = true;
    state.cache.set('book', structuredClone(state.disk));
    state.beforeParentCheck = () => {
        if (state.parentChecks.length === 2) state.cache.set('book', { ...state.cache.get('book'), newEdit: true });
    };
    await state.run();
    assert.deepEqual(state.writtenBooks, []);
    assert.deepEqual(state.commands, []);
    assert.equal(state.cache.get('book').newEdit, true);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

test('refuses recovery work when the parent binds the copy during the forward save', async () => {
    const state = harness();
    state.updateCheckpoint = true;
    state.beforeStoredRead = () => { if (state.writtenBooks.length === 1) state.parentNames = ['book']; };
    await state.run();
    assert.deepEqual(state.warnings, [interruptedWarning]);
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.metadataSaves, []);
    assert.ok(state.disk[receiptKey]);
});

test('keeps the receipt when the parent binds the copy inside the cleanup lane', async () => {
    const state = harness();
    state.beforeBookRead = () => { if (state.reads.length === 2) state.parentNames = ['book']; };
    await state.run();
    assert.deepEqual(state.warnings, [interruptedWarning]);
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.deepEqual(state.commands, ['/unhide 10-12', '/unhide 33-36']);
    assert.ok(state.disk[receiptKey]);
    assert.equal(state.metadata.STMemoryBooks?.autoRollbackForChild, undefined);
});

test('refuses compensation when the parent binds the copy inside its write lane', async () => {
    const state = harness();
    state.groupBindings = { Alice: 'companion' };
    state.verifiedNames = ['book', 'companion'];
    state.extraBooks.companion = { entries: { 1: { uid: 1, start: 11, end: 12 } } };
    const saveError = new Error('companion write failed');
    state.beforeBookWrite = name => {
        if (name === 'companion') throw saveError;
    };
    state.beforeBookRead = name => {
        if (name === 'book' && state.reads.filter(read => read === 'book').length === 2) state.parentNames = ['book'];
    };
    await state.run();
    assert.deepEqual(state.warnings, [interruptedWarning]);
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.ok(state.disk[receiptKey]);
    assert.equal(state.logs[0]?.[1]?.cause, saveError);
});

test('reports when the server silently rejects a compensation save', async () => {
    const state = harness();
    state.groupBindings = { Alice: 'companion' };
    state.verifiedNames = ['book', 'companion'];
    state.extraBooks.companion = { entries: { 1: { uid: 1, start: 11, end: 12 } } };
    state.beforeBookWrite = (name, data) => {
        if (name === 'companion') throw new Error('companion write failed');
        if (!data[receiptKey]) return 'ignored';
    };
    await state.run();
    assert.deepEqual(state.writtenBooks, ['book', 'book']);
    assert.deepEqual(state.disk.entries, {});
    assert.ok(state.disk[receiptKey]);
    assert.match(state.errors[0], /companion write failed.*STMemoryBooks_AutoRollback_CompensationFailed/);
});

for (const stalled of ['request', 'body']) {
    test(`a stalled stored-book ${stalled} releases the rollback chain`, async () => {
        const state = harness();
        let signal;
        state.beforeStoredRead = (_name, suppliedSignal) => {
            signal = suppliedSignal;
            const stall = () => new Promise(() => {});
            return stalled === 'request' ? stall() : { ok: true, json: stall };
        };
        let watchdog;
        try {
            await Promise.race([state.run(), new Promise((_, reject) => {
                watchdog = setTimeout(() => reject(new Error('rollback chain remained blocked')), 300);
            })]);
        } finally {
            clearTimeout(watchdog);
        }
        assert.equal(signal.aborted, true);
        assert.deepEqual(state.errors, ['Memory Book request timed out.']);
        assert.deepEqual(state.writtenBooks, []);
        state.beforeStoredRead = undefined;
        await state.run();
        assert.deepEqual(state.writtenBooks, ['book', 'book']);
    });
}

test('a stored edit during the parent lookup survives the final write check', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    state.beforeParentCheck = () => {
        if (state.parentChecks.length === 2) state.storedOverrides.book = { ...original, external: true };
    };
    await state.run();
    assert.equal(state.storedOverrides.book.external, true);
    assert.deepEqual(state.writtenBooks, []);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

for (const unconfirmed of ['non-OK', 'timed out', 'unavailable during reconciliation']) {
    test(`linked rollback readback ${unconfirmed} is reconciled before compensation`, async () => {
        const state = harness();
        state.groupBindings = { Alice: 'canonical' };
        state.verifiedNames = ['book', 'canonical'];
        const linked = { uid: 1, start: 33, end: 44, STMB_start: 33, STMB_end: 44,
            STMB_chatId: 'child', STMB_canonicalLorebook: 'canonical', STMB_canonicalEntryUid: '1' };
        state.disk = { entries: { 1: structuredClone(linked) } };
        state.extraBooks.canonical = { entries: { 1: structuredClone(linked) } };
        let first = true;
        state.beforeStoredRead = name => {
            if (name !== 'canonical' || !state.writtenBooks.includes('canonical')) return;
            if (unconfirmed === 'unavailable during reconciliation') return { ok: false, status: 500 };
            if (!first) return;
            first = false;
            return unconfirmed === 'timed out'
                ? { ok: true, json: () => new Promise(() => {}) }
                : { ok: false, status: 500 };
        };

        await state.run();
        assert.deepEqual(state.commands, []);
        if (unconfirmed === 'unavailable during reconciliation') {
            assert.deepEqual(state.writtenBooks, ['book', 'canonical']);
            assert.ok(state.disk[receiptKey]);
            assert.ok(state.extraBooks.canonical[receiptKey]);
            assert.match(state.errors[0], /STMemoryBooks_AutoRollback_CompensationFailed/);
        } else {
            assert.deepEqual(state.writtenBooks, ['book', 'canonical', 'canonical', 'book']);
            assert.deepEqual(state.disk, { entries: { 1: linked } });
            assert.deepEqual(state.extraBooks.canonical, { entries: { 1: linked } });
        }

        state.beforeStoredRead = undefined;
        await state.run();
        assert.deepEqual(state.disk.entries, {});
        assert.deepEqual(state.extraBooks.canonical.entries, {});
        assert.equal(state.disk[receiptKey], undefined);
        assert.equal(state.extraBooks.canonical[receiptKey], undefined);
        assert.ok(state.commands.length > 0);
    });
}

for (const stage of ['deletion', 'receipt cleanup']) {
    test(`a rejected ${stage} save leaves the cache consistent for reopening`, async () => {
        const state = harness();
        const original = structuredClone(state.disk);
        state.cache.set('book', structuredClone(original));
        state.updateCheckpoint = true;
        state.beforeBookWrite = (_name, data) => !!data[receiptKey] === (stage === 'deletion') ? 500 : undefined;
        await state.run();
        assert.equal(state.errors.length, 1);
        assert.deepEqual(state.cache.get('book'), state.disk);
        if (stage === 'deletion') {
            assert.deepEqual(state.disk, original);
            assert.deepEqual(state.commands, []);
            assert.deepEqual(state.metadataSaves, []);
        } else {
            assert.ok(state.disk[receiptKey]);
            assert.deepEqual(state.disk.entries, {});
        }

        state.beforeBookWrite = undefined;
        state.commands = [];
        await state.run();
        assert.deepEqual(state.commands, ['/unhide 10-12', '/unhide 33-36']);
        assert.deepEqual(state.disk.entries, {});
        assert.equal(state.disk[receiptKey], undefined);
        assert.deepEqual(state.cache.get('book'), state.disk);
    });
}

test('does not trust a cached receipt for a rollback that was never stored', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    const cached = { entries: {}, [receiptKey]: { version: 1, chatId: 'child', ranges: [{ start: 1, end: 2 }] } };
    state.cache.set('book', structuredClone(cached));
    state.updateCheckpoint = true;
    await state.run();
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.metadataSaves, []);
    assert.deepEqual(state.writtenBooks, []);
    assert.deepEqual(state.disk, original);
    assert.deepEqual(state.cache.get('book'), cached);
});

test('a rejected native save does not repair over a different local cache assignment', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    const localEdit = { ...original, draft: true };
    state.beforeBookWrite = name => {
        state.cache.set(name, localEdit);
        return 500;
    };
    await state.run();
    assert.deepEqual(state.disk, original);
    assert.equal(Map.prototype.get.call(state.cache, 'book'), localEdit);
    assert.deepEqual(state.commands, []);
    assert.equal(state.errors.length, 1);
});


test('a rejected native save preserves a separate cache assignment with identical contents', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    let replacement;
    state.beforeBookWrite = (name, data) => {
        replacement = structuredClone(data);
        state.cache.set(name, replacement);
        return 500;
    };
    await state.run();
    assert.deepEqual(state.disk, original);
    assert.equal(Map.prototype.get.call(state.cache, 'book'), replacement);
    assert.deepEqual(state.events, []);
    assert.deepEqual(state.commands, []);
    assert.equal(state.errors.length, 1);
});


function linkedEntries(canonicalBook, uid = 1, canonicalUid = uid) {
    return { uid, start: 33, end: 44, STMB_start: 33, STMB_end: 44,
        STMB_chatId: 'child', STMB_canonicalLorebook: canonicalBook, STMB_canonicalEntryUid: String(canonicalUid) };
}

function linkedBooks(canonicalBook) {
    const state = harness();
    state.groupBindings = { Alice: 'zcompanion' };
    state.verifiedNames = ['book', 'zcompanion'];
    state.disk = { entries: { 1: linkedEntries(canonicalBook, 1, canonicalBook === 'book' ? 1 : 2) } };
    state.extraBooks.zcompanion = { entries: { 2: linkedEntries(canonicalBook, 2, canonicalBook === 'book' ? 1 : 2) } };
    return state;
}

test('reopening recovers when the dependent rejects its save and cannot initially be read', async () => {
    const state = linkedBooks('book');
    state.beforeBookWrite = name => name === 'zcompanion' ? 500 : undefined;
    state.beforeStoredRead = name => {
        if (name === 'zcompanion' && state.writtenBooks.includes(name)) return { ok: false, status: 500 };
    };
    await state.run();
    const firstWrites = [...state.writtenBooks];
    assert.deepEqual(state.commands, []);

    state.beforeBookWrite = undefined;
    state.beforeStoredRead = undefined;
    await state.run();
    assert.deepEqual(state.errors.slice(1), []);
    assert.deepEqual(firstWrites, ['zcompanion']);
    assert.deepEqual(state.disk.entries, {});
    assert.deepEqual(state.extraBooks.zcompanion.entries, {});
    assert.equal(state.disk[receiptKey], undefined);
    assert.equal(state.extraBooks.zcompanion[receiptKey], undefined);
    assert.deepEqual(state.commands, ['/unhide 33-36']);
});

for (const canonicalBook of ['book', 'zcompanion']) {
    test(`linked recovery with canonical ${canonicalBook} reports both books and safely reopens`, async () => {
        const state = linkedBooks(canonicalBook);
        const dependentBook = canonicalBook === 'book' ? 'zcompanion' : 'book';
        state.beforeBookWrite = name => name === canonicalBook ? 500 : undefined;
        state.beforeStoredRead = name => {
            if (name === canonicalBook && state.writtenBooks.includes(name)) return { ok: false, status: 500 };
        };
        await state.run();
        assert.deepEqual(state.writtenBooks, [dependentBook, canonicalBook]);
        assert.deepEqual(state.commands, []);
        assert.match(state.errors[0], /STMemoryBooks_AutoRollback_CompensationFailed:/);
        assert.match(state.errors[0], /\bbook\b/);
        assert.match(state.errors[0], /\bzcompanion\b/);
        const savedBooks = { book: state.disk, zcompanion: state.extraBooks.zcompanion };
        assert.deepEqual(savedBooks[dependentBook].entries, {});
        assert.ok(savedBooks[dependentBook][receiptKey]);
        assert.equal(Object.keys(savedBooks[canonicalBook].entries).length, 1);

        state.beforeBookWrite = undefined;
        state.beforeStoredRead = undefined;
        await state.run();
        assert.deepEqual(state.errors.slice(1), []);
        assert.deepEqual(state.disk.entries, {});
        assert.deepEqual(state.extraBooks.zcompanion.entries, {});
        assert.equal(state.disk[receiptKey], undefined);
        assert.equal(state.extraBooks.zcompanion[receiptKey], undefined);
        assert.deepEqual(state.commands, ['/unhide 33-36']);
    });
}

test('refuses cyclic linked-book removals before any save', async () => {
    const state = linkedBooks('book');
    state.disk.entries[3] = linkedEntries('zcompanion', 3, 4);
    state.extraBooks.zcompanion.entries[4] = linkedEntries('zcompanion', 4);
    await state.run();
    assert.deepEqual(state.writtenBooks, []);
    assert.deepEqual(state.commands, []);
    assert.match(state.errors[0], /rollback was skipped.*circular dependencies:.*book.*zcompanion/);
});


test('linked compensation restores the canonical before restoring its dependent', async () => {
    const state = linkedBooks('book');
    const originalCanonical = structuredClone(state.disk);
    const originalDependent = structuredClone(state.extraBooks.zcompanion);
    let failed = false;
    state.beforeStoredRead = name => {
        if (failed || name !== 'book' || !state.writtenBooks.includes(name)) return;
        failed = true;
        return { ok: false, status: 500 };
    };
    await state.run();
    assert.deepEqual(state.writtenBooks, ['zcompanion', 'book', 'book', 'zcompanion']);
    assert.deepEqual(state.disk, originalCanonical);
    assert.deepEqual(state.extraBooks.zcompanion, originalDependent);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_LoadFailed']);
});


for (const outcome of ['verified save', 'reconciled save', 'unrelated canonical-book edit', 'new link', 'local draft', 'chat edited']) {
    test(`dependent compensation checks the canonical following ${outcome}`, async () => {
        const state = linkedBooks('book');
        state.extraBooks.zcompanion.entries[2].content = 'Original character memory';
        const originalCanonical = structuredClone(state.disk);
        const originalDependent = structuredClone(state.extraBooks.zcompanion);
        const readsAfterRestore = [];
        let failInitialReadback = true;
        let failRestoreReadback = outcome === 'reconciled save';
        state.beforeStoredRead = name => {
            if (name === 'book' && failInitialReadback && state.writtenBooks.length === 2) {
                failInitialReadback = false;
                return { ok: false, status: 500 };
            }
            if (state.writtenBooks.length !== 4) return;
            readsAfterRestore.push(name);
            if (name === 'zcompanion' && failRestoreReadback) {
                failRestoreReadback = false;
                return { ok: false, status: 500 };
            }
            if (name === 'book' && outcome !== 'unrelated canonical-book edit') {
                state.extraBooks.zcompanion.editorNote = 'Concurrent edit';
                if (outcome === 'new link') state.extraBooks.zcompanion.entries[2].STMB_canonicalEntryUid = '3';
                if (outcome === 'local draft') state.cache.set('zcompanion', { ...originalDependent, editorNote: 'Local draft' });
                if (outcome === 'chat edited') state.messages[3].mes = 'Edited after restore';
            }
        };
        state.beforeBookWrite = (name, data) => {
            if (name !== 'zcompanion' || data[receiptKey] || state.writtenBooks.length !== 3) return;
            if (outcome === 'unrelated canonical-book edit') state.disk.unrelated = true;
            else if (outcome === 'new link') state.disk.entries = { 3: linkedEntries('book', 3) };
            else state.disk.entries = {};
        };

        await state.run();

        const repaired = outcome === 'verified save' || outcome === 'reconciled save';
        assert.deepEqual(state.writtenBooks, ['zcompanion', 'book', 'book', 'zcompanion', ...(repaired ? ['zcompanion'] : [])]);
        const verification = outcome === 'reconciled save' ? ['zcompanion', 'zcompanion', 'book'] : ['zcompanion', 'book'];
        assert.deepEqual(readsAfterRestore.slice(0, verification.length), verification);
        assert.deepEqual(state.commands, []);
        if (outcome === 'unrelated canonical-book edit') {
            assert.deepEqual(state.disk, { ...originalCanonical, unrelated: true });
            assert.deepEqual(state.extraBooks.zcompanion, originalDependent);
            assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_LoadFailed']);
        } else {
            assert.equal(state.disk.entries[1], undefined);
            if (repaired) {
                delete originalDependent.entries[2].STMB_canonicalEntryUid;
                delete originalDependent.entries[2].STMB_canonicalLorebook;
                assert.equal(readsAfterRestore.at(-1), 'zcompanion');
            }
            if (outcome === 'new link') originalDependent.entries[2].STMB_canonicalEntryUid = '3';
            if (outcome === 'local draft') assert.equal(state.cache.get('zcompanion').editorNote, 'Local draft');
            assert.deepEqual(state.extraBooks.zcompanion, { ...originalDependent, editorNote: 'Concurrent edit' });
            assert.match(state.errors[0], /STMemoryBooks_AutoRollback_CompensationFailed: zcompanion/);
        }
    });
}


test('an evicted optimistic book refreshes the derived Memory counts', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    state.beforeBookWrite = () => 'ignored';
    state.beforeStoredRead = name => {
        if (state.writtenBooks.includes(name)) return { ok: true, json: () => new Promise(() => {}) };
    };
    await state.run();
    assert.deepEqual(state.disk, original);
    assert.equal(state.cache.has('book'), false);
    assert.deepEqual(state.memoryCountRefreshes, [false]);
});

test('a verified deletion followed by disabled branch copying warns that recovery may be pending', async () => {
    const state = harness();
    state.beforeStoredRead = name => {
        if (name === 'book' && state.writtenBooks.length === 1) state.copyDisabled = true;
    };
    await state.run();
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.deepEqual(state.disk.entries, {});
    assert.ok(state.disk[receiptKey]);
    assert.deepEqual(state.warnings, [interruptedWarning]);
    assert.deepEqual(state.commands, []);
});

test('the last remote read before a forward or cleanup save checks the target book', async () => {
    const state = harness();
    let lastRead = '';
    const readsAtSave = [];
    state.beforeParentCheck = () => { lastRead = 'parent'; };
    state.beforeStoredRead = name => { lastRead = name; };
    state.beforeBookWrite = name => { readsAtSave.push([name, lastRead]); };
    await state.run();
    assert.deepEqual(readsAtSave, [['book', 'book'], ['book', 'book']]);
});

test('a parent rebind during the final host read stops follow-up writes and message changes', async () => {
    const state = harness();
    const original = structuredClone(state.disk);
    state.updateCheckpoint = true;
    let rebound = false;
    state.beforeStoredRead = async () => {
        if (state.parentChecks.length !== 2 || rebound) return;
        await Promise.resolve();
        state.parentNames = ['book'];
        rebound = true;
    };
    await state.run();
    assert.equal(rebound, true);
    // The host accepts an unconditional save. A rebind after the last parent
    // response cannot cancel that write. Never compensate into a shared book.
    if (state.writtenBooks.length === 0) {
        assert.deepEqual(state.disk, original);
        assert.deepEqual(state.warnings, [isolationWarning]);
    } else {
        assert.deepEqual(state.writtenBooks, ['book']);
        assert.ok(state.disk[receiptKey]);
        assert.deepEqual(state.warnings, [interruptedWarning]);
    }
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.metadataSaves, []);
    assert.equal(state.metadata.STMemoryBooks?.autoRollbackForChild, undefined);
});

for (const when of ['before canonical save', 'as canonical save commits']) {
    test(`a dependent edit ${when} preserves its changes and canonical link`, async () => {
        const state = linkedBooks('book');
        const canonical = structuredClone(state.disk);
        const dependentEdit = { ...structuredClone(state.extraBooks.zcompanion), externalChange: true };
        if (when === 'before canonical save') {
            state.beforeBookRead = name => {
                if (name === 'book' && state.writtenBooks.length === 1) state.extraBooks.zcompanion = dependentEdit;
            };
        } else {
            state.beforeBookWrite = (name, data) => {
                if (name === 'book' && data[receiptKey]) state.extraBooks.zcompanion = dependentEdit;
            };
        }
        await state.run();
        const writes = when === 'before canonical save' ? ['zcompanion'] : ['zcompanion', 'book', 'book'];
        assert.deepEqual(state.writtenBooks, writes);
        assert.deepEqual(state.disk, canonical);
        assert.deepEqual(state.extraBooks.zcompanion, dependentEdit);
        assert.deepEqual(state.commands, []);
        assert.match(state.errors[0], /STMemoryBooks_AutoRollback_Conflict/);
    });
}


test('compensation accepts a dependent already restored to its original contents', async () => {
    const state = linkedBooks('book');
    const canonical = structuredClone(state.disk);
    const dependent = structuredClone(state.extraBooks.zcompanion);
    state.beforeBookWrite = (name, data) => {
        if (name === 'book' && data[receiptKey]) state.extraBooks.zcompanion = dependent;
    };
    await state.run();
    assert.deepEqual(state.writtenBooks, ['zcompanion', 'book', 'book']);
    assert.deepEqual(state.disk, canonical);
    assert.deepEqual(state.extraBooks.zcompanion, dependent);
    assert.deepEqual(state.cache.get('zcompanion'), dependent);
    assert.deepEqual(state.events, [['worldinfo-updated', 'zcompanion', dependent]]);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});


test('a saved edit during the final parent lookup stops checkpoint and unhide', async () => {
    const state = harness();
    state.updateCheckpoint = true;
    state.beforeParentCheck = async () => {
        if (state.parentChecks.length !== 4 || state.writtenBooks.length !== 1) return;
        await Promise.resolve();
        state.disk.externalChange = true;
    };
    await state.run();
    assert.equal(state.disk.externalChange, true);
    assert.ok(state.disk[receiptKey]);
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.metadataSaves, []);
    assert.match(state.errors[0], /STMemoryBooks_AutoRollback_Conflict/);
});

test('a dependent edit during the canonical parent lookup is caught by compensation', async () => {
    const state = linkedBooks('book');
    const canonical = structuredClone(state.disk);
    const dependentEdit = { ...structuredClone(state.extraBooks.zcompanion), externalChange: true };
    state.beforeParentCheck = async () => {
        if (state.writtenBooks.length !== 1 || state.reads.at(-1) !== 'book') return;
        await Promise.resolve();
        state.extraBooks.zcompanion = dependentEdit;
    };
    await state.run();
    assert.deepEqual(state.writtenBooks, ['zcompanion', 'book', 'book']);
    assert.deepEqual(state.disk, canonical);
    assert.deepEqual(state.extraBooks.zcompanion, dependentEdit);
    assert.deepEqual(state.commands, []);
    assert.match(state.errors[0], /STMemoryBooks_AutoRollback_Conflict/);
});

for (const phase of ['reconciliation', 'compensation']) {
    test(`an unresolved canonical during ${phase} blocks linked restores but leaves independent recovery eligible`, async () => {
        const state = linkedBooks('zcompanion');
        state.groupBindings.Bob = 'a-linked-copy';
        state.groupBindings.Casey = 'independent';
        state.verifiedNames.push('a-linked-copy', 'independent');
        state.disk.entries[3] = linkedEntries('book', 3);
        state.extraBooks['a-linked-copy'] = { entries: { 4: linkedEntries('book', 4, 3) } };
        const independent = { entries: { 5: { uid: 5, start: 33, end: 44 } } };
        state.extraBooks.independent = structuredClone(independent);
        let firstReadback = true;
        state.beforeStoredRead = name => {
            if (name !== 'zcompanion' || !state.writtenBooks.includes(name)) return;
            if (firstReadback || phase === 'reconciliation') {
                firstReadback = false;
                return { ok: false, status: 500 };
            }
        };
        if (phase === 'compensation') {
            state.beforeBookWrite = (name, data) => {
                if (name === 'zcompanion' && !data[receiptKey]) return 'ignored';
            };
        }

        await state.run();
        const restored = phase === 'compensation' ? ['zcompanion', 'independent'] : ['independent'];
        assert.deepEqual(state.writtenBooks, ['a-linked-copy', 'book', 'independent', 'zcompanion', ...restored]);
        assert.deepEqual(state.extraBooks.independent, independent);
        for (const book of [state.disk, state.extraBooks.zcompanion, state.extraBooks['a-linked-copy']]) {
            assert.deepEqual(book.entries, {});
            assert.ok(book[receiptKey]);
        }
        assert.deepEqual(state.commands, []);
        assert.match(state.errors[0], /STMemoryBooks_AutoRollback_CompensationFailed:.*a-linked-copy.*book.*zcompanion/);
        assert.doesNotMatch(state.errors[0], /independent/);
    });
}


function inheritedMemory(uid, start, end) {
    return { uid, start, end, stmemorybooks: true, STMB_chatId: 'child', STMB_start: start, STMB_end: end };
}

async function openInterruptedBooks() {
    const state = harness();
    state.useRealSelection = true;
    state.groupBindings = { Alice: 'zother' };
    state.verifiedNames = ['book', 'zother'];
    state.disk = { entries: { 1: inheritedMemory(1, 37, 39) } };
    state.extraBooks.zother = { entries: { 2: inheritedMemory(2, 39, 41) } };
    state.switchOnSave = true;
    await state.run();
    state.chat = 'child';
    state.switchOnSave = false;
    return state;
}

function appendChildMessages(state) {
    state.messages.push(...Array.from({ length: 10 }, (_, i) => ({ mes: `new message ${i}` })));
}

test('partial branch rollback keeps the original cutoff without any unhide ranges', async () => {
    const state = await openInterruptedBooks();
    const firstReceipt = structuredClone(state.disk[receiptKey]);
    assert.deepEqual(state.writtenBooks, ['book']);

    appendChildMessages(state);
    await state.run();
    assert.deepEqual(state.extraBooks.zother.entries, {});
    assert.equal(state.metadata.STMemoryBooks.autoRollbackForChild.retainedBoundary, 37);
    assert.deepEqual(firstReceipt.ranges, []);
    assert.equal(state.disk[receiptKey], undefined);
    assert.equal(state.extraBooks.zother[receiptKey], undefined);
    assert.deepEqual(state.commands, []);
});

for (const change of ['new Memory in saved book', 'new Memory in pending book', 'shorter chat', 'different active copy', 'different rollback settings']) {
    test(`interrupted rollback refuses a changed retry with ${change}`, async () => {
        const state = await openInterruptedBooks();
        appendChildMessages(state);
        if (change === 'new Memory in saved book') state.disk.entries[3] = inheritedMemory(3, 42, 45);
        if (change === 'new Memory in pending book') state.extraBooks.zother.entries[3] = inheritedMemory(3, 42, 45);
        if (change === 'shorter chat') state.messages.splice(36);
        if (change === 'different rollback settings') state.deleteMemories = false;
        if (change === 'different active copy') {
            state.verifiedNames.push('replacement');
            state.groupBindings.Alice = 'replacement';
            state.extraBooks.replacement = { entries: { 2: inheritedMemory(2, 39, 41) } };
        }
        const before = structuredClone({ book: state.disk, extraBooks: state.extraBooks });
        await state.run();
        assert.deepEqual(state.writtenBooks, ['book']);
        assert.deepEqual({ book: state.disk, extraBooks: state.extraBooks }, before);
        assert.deepEqual(state.commands, []);
        assert.match(state.errors[0], /STMemoryBooks_AutoRollback_Conflict/);
        assert.equal(state.metadata.STMemoryBooks?.autoRollbackForChild, undefined);
    });
}

for (const canonicalChange of ['canonical removed', 'unrelated edit']) {
    test(`dependent compensation rechecks a restored canonical after ${canonicalChange} during the parent lookup`, async () => {
        const state = linkedBooks('book');
        const originalDependent = structuredClone(state.extraBooks.zcompanion);
        let failOnce = true;
        state.beforeStoredRead = name => {
            if (!failOnce || name !== 'book' || !state.writtenBooks.includes(name)) return;
            failOnce = false;
            return { ok: false, status: 500 };
        };
        let edited = false;
        state.beforeParentCheck = async () => {
            if (state.reads.at(-1) !== 'zcompanion' || state.writtenBooks.length !== 3) return;
            await Promise.resolve();
            if (canonicalChange === 'canonical removed') state.disk.entries = {};
            else state.disk.unrelated = true;
            edited = true;
        };
        await state.run();
        assert.equal(edited, true);
        assert.deepEqual(state.commands, []);
        if (canonicalChange === 'canonical removed') {
            assert.deepEqual(state.writtenBooks, ['zcompanion', 'book', 'book']);
            assert.ok(state.extraBooks.zcompanion[receiptKey]);
            assert.match(state.errors[0], /STMemoryBooks_AutoRollback_CompensationFailed/);
        } else {
            assert.deepEqual(state.writtenBooks, ['zcompanion', 'book', 'book', 'zcompanion']);
            assert.deepEqual(state.extraBooks.zcompanion, originalDependent);
            assert.equal(state.disk.unrelated, true);
        }
    });
}


for (const api of ['world-info list', 'legacy settings']) {
    test(`a cold-cache missing book cannot resume as an empty book using ${api}`, async () => {
        const state = await openInterruptedBooks();
        if (api === 'legacy settings') state.worldInfoListStatus = 404;
        delete state.extraBooks.zother;
        assert.equal(state.cache.has('zother'), false);
        state.updateCheckpoint = true;

        await state.run();

        assert.deepEqual(state.writtenBooks, ['book']);
        assert.equal(state.extraBooks.zother, undefined);
        assert.ok(state.disk[receiptKey]);
        assert.deepEqual(state.commands, []);
        assert.deepEqual(state.metadataSaves, []);
        assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_LoadFailed']);
        assert.deepEqual(state.presenceRequests, api === 'legacy settings'
            ? ['/api/worldinfo/list', '/api/settings/get'] : ['/api/worldinfo/list']);
        assert.equal(state.metadata.STMemoryBooks?.autoRollbackForChild, undefined);
    });

    test(`a cold-cache empty book with a verified filename can resume using ${api}`, async () => {
        const state = await openInterruptedBooks();
        if (api === 'legacy settings') state.worldInfoListStatus = 404;
        state.extraBooks.zother = { entries: {} };
        assert.equal(state.cache.has('zother'), false);

        await state.run();

        assert.deepEqual(state.errors, []);
        assert.deepEqual(state.extraBooks.zother, { entries: {} });
        assert.equal(state.disk[receiptKey], undefined);
        assert.equal(state.metadata.STMemoryBooks.autoRollbackForChild.status, 'completed');
        assert.ok(state.presenceRequests.includes(api === 'legacy settings' ? '/api/settings/get' : '/api/worldinfo/list'));
    });
}

test('a successful list without the filename cannot be overridden by the display name', async () => {
    const state = await openInterruptedBooks();
    delete state.extraBooks.zother;
    state.beforePresenceRead = () => ({ ok: true, json: async () => [{ file_id: 'other', name: 'zother' }] });
    await state.run();
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.deepEqual(state.presenceRequests, ['/api/worldinfo/list']);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_LoadFailed']);
});

test('a failed modern list does not count as confirmation of an empty book', async () => {
    const state = harness();
    state.disk = { entries: {} };
    state.worldInfoListStatus = 500;
    await state.run();
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_LoadFailed']);
    assert.deepEqual(state.presenceRequests, ['/api/worldinfo/list']);
    assert.deepEqual(state.writtenBooks, []);
});

test('a stalled legacy existence check is bounded by the book deadline', async () => {
    const state = harness();
    state.disk = { entries: {} };
    state.worldInfoListStatus = 404;
    let signal;
    state.beforePresenceRead = (url, suppliedSignal) => {
        if (url !== '/api/settings/get') return;
        signal = suppliedSignal;
        return { ok: true, json: () => new Promise(() => {}) };
    };
    await state.run();
    assert.equal(signal.aborted, true);
    assert.deepEqual(state.errors, ['Memory Book request timed out.']);
    assert.deepEqual(state.writtenBooks, []);
});

test('a legacy unhide-only receipt still replays and clears', async () => {
    const state = harness();
    state.disk = { entries: {}, [receiptKey]: { version: 1, chatId: 'child', ranges: [{ start: 10, end: 12 }] } };
    await state.run();
    assert.deepEqual(state.commands, ['/unhide 10-12']);
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.equal(state.disk[receiptKey], undefined);
});

test('compensation can restore a link to a canonical that was never written', async () => {
    const state = linkedBooks('zcompanion');
    const originalDependent = structuredClone(state.disk);
    const canonical = structuredClone(state.extraBooks.zcompanion);
    state.groupBindings.Bob = 'independent';
    state.verifiedNames.push('independent');
    state.extraBooks.independent = { entries: { 3: inheritedMemory(3, 37, 39) } };
    state.beforeBookWrite = name => name === 'independent' ? 'ignored' : undefined;
    await state.run();
    assert.deepEqual(state.writtenBooks, ['book', 'independent', 'book']);
    assert.deepEqual(state.disk, originalDependent);
    assert.deepEqual(state.extraBooks.zcompanion, canonical);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

async function withRollbackCrypto(crypto, run) {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    try {
        Object.defineProperty(globalThis, 'crypto', { configurable: true, value: crypto });
        return await run();
    } finally {
        if (original) Object.defineProperty(globalThis, 'crypto', original);
        else delete globalThis.crypto;
    }
}

for (const startSecure of [true, false]) {
    for (const change of [null, 'retained message', 'saved book', 'pending book']) {
        const direction = startSecure ? 'without Web Crypto on reopen' : 'with Web Crypto on reopen';
        test(`interrupted child rollback ${change ? `rejects a changed ${change}` : 'resumes'} ${direction}`, async () => {
            const { webcrypto } = await import('node:crypto');
            const state = await withRollbackCrypto(startSecure ? webcrypto : undefined, openInterruptedBooks);
            const plan = state.disk[receiptKey].rollbackPlan;
            if (change === 'retained message') state.messages[1].mes = 'edited\u00a0\u732b';
            if (change === 'saved book') state.disk.entries[3] = inheritedMemory(3, 42, 45);
            if (change === 'pending book') state.extraBooks.zother.entries[2].content = 'edited \u732b';
            const before = structuredClone({ book: state.disk, pending: state.extraBooks.zother });
            state.cache.clear();

            await withRollbackCrypto(startSecure ? undefined : webcrypto, state.run);

            if (change) {
                assert.deepEqual(state.writtenBooks, ['book']);
                assert.deepEqual({ book: state.disk, pending: state.extraBooks.zother }, before);
                assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
                assert.equal(state.metadata.STMemoryBooks?.autoRollbackForChild, undefined);
            } else {
                assert.deepEqual(state.errors, []);
                assert.deepEqual(state.disk.entries, {});
                assert.deepEqual(state.extraBooks.zother.entries, {});
                assert.equal(state.disk[receiptKey], undefined);
                assert.equal(state.extraBooks.zother[receiptKey], undefined);
                assert.ok(state.metadata.STMemoryBooks.autoRollbackForChild);
                assert.match(plan.chatPrefix, /^fnv1a64:[0-9a-f]{16}$/);
                for (const book of plan.books) {
                    assert.match(book.before, /^fnv1a64:[0-9a-f]{16}$/);
                    assert.match(book.after, /^fnv1a64:[0-9a-f]{16}$/);
                }
            }
            assert.deepEqual(state.commands, []);
        });
    }
}

test('a legacy SHA-256 child plan stays pending without Web Crypto and can still resume with it', async () => {
    const { createHash, webcrypto } = await import('node:crypto');
    const { fingerprintRollbackEntry } = await import('./memoryRollback.js');
    const state = await openInterruptedBooks();
    state.messages[1].mes = 'saved Unicode \u732b \ud83d\udc08';
    const plan = state.disk[receiptKey].rollbackPlan;
    plan.chatPrefix = await withRollbackCrypto(webcrypto, () => fingerprintRollbackChatPrefix(state.messages, 36));
    const sha = data => createHash('sha256').update(fingerprintRollbackEntry(data)).digest('hex');
    plan.books[0].before = sha({ entries: { 1: inheritedMemory(1, 37, 39) } });
    plan.books[0].after = sha({ entries: {} });
    plan.books[1].before = sha(state.extraBooks.zother);
    plan.books[1].after = sha({ entries: {} });
    const before = structuredClone({ book: state.disk, pending: state.extraBooks.zother });
    state.cache.clear();

    await withRollbackCrypto(undefined, state.run);

    assert.deepEqual(state.writtenBooks, ['book']);
    assert.deepEqual({ book: state.disk, pending: state.extraBooks.zother }, before);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);

    state.errors.length = 0;
    await withRollbackCrypto(webcrypto, state.run);

    assert.deepEqual(state.errors, []);
    assert.deepEqual(state.commands, []);
    assert.equal(state.disk[receiptKey], undefined);
    assert.deepEqual(state.extraBooks.zother.entries, {});
    assert.equal(state.extraBooks.zother[receiptKey], undefined);
    assert.ok(state.metadata.STMemoryBooks.autoRollbackForChild);
});

test('unrecognized child plan evidence cannot be mistaken for a matching digest', async () => {
    const state = await openInterruptedBooks();
    const bookEvidence = state.disk[receiptKey].rollbackPlan.books[0];
    bookEvidence.before = 'unknown:0123456789abcdef';
    const before = structuredClone({ book: state.disk, pending: state.extraBooks.zother });
    state.cache.clear();

    await state.run();

    assert.deepEqual(state.writtenBooks, ['book']);
    assert.deepEqual({ book: state.disk, pending: state.extraBooks.zother }, before);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

test('a same-chat deletion during final book checks stops before changing progress or unhiding', async () => {
    const state = harness();
    state.updateCheckpoint = true;
    let changed = false;
    state.beforeParentCheck = () => {
        if (changed || state.writtenBooks.length !== 1) return;
        changed = true;
        state.messages.splice(5, 1);
        state.messages.push({ mes: 'later message' });
    };

    await state.run();

    assert.equal(changed, true);
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.ok(state.disk[receiptKey]);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.metadataSaves, []);
    assert.equal(state.markers.highestMemoryProcessed, 44);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

test('a same-chat deletion between unhide commands keeps the receipt and blocks further commands', async () => {
    const state = harness();
    state.afterCommand = () => {
        if (state.commands.length !== 1) return;
        state.messages.splice(5, 1);
        state.messages.push({ mes: 'later message' });
    };

    await state.run();

    assert.deepEqual(state.commands, ['/unhide 10-12']);
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.ok(state.disk[receiptKey]);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

test('resume rechecks the saved retained prefix after book verification', async () => {
    const state = harness();
    state.switchOnSave = true;
    await state.run();
    state.switchOnSave = false;
    state.chat = 'child';
    state.updateCheckpoint = true;
    const priorReads = state.storedReads.length;
    let changed = false;
    state.beforeStoredRead = () => {
        if (state.storedReads.length !== priorReads + 2) return;
        changed = true;
        state.messages.splice(5, 1);
        state.messages.push({ mes: 'later message' });
    };

    await state.run();

    assert.equal(changed, true);
    assert.deepEqual(state.writtenBooks, ['book']);
    assert.ok(state.disk[receiptKey]);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.metadataSaves, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

const completedKey = 'STMB_completedChildRollback';

test('a changed message during the last parent check prevents the chat completion marker', async () => {
    const state = harness();
    let checksAfterCleanup = 0;
    state.beforeParentCheck = () => {
        if (state.disk[completedKey] && ++checksAfterCleanup === 2) state.messages[5].swipe_id = 1;
    };
    await state.run();
    assert.equal(checksAfterCleanup, 2);
    assert.equal(state.disk[completedKey].retainedBoundary, 37);
    assert.equal(state.metadata.STMemoryBooks?.autoRollbackForChild, undefined);
    assert.deepEqual(state.metadataSaves, []);
    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
});

for (const interruption of ['final parent lookup fails', 'debounced marker is lost']) {
    test(`${interruption} after cleanup, then recovery finishes only the original completion marker`, async () => {
        const state = await openInterruptedBooks();
        let parentFailed = false;
        if (interruption === 'final parent lookup fails') {
            let lastCleanupVerified = false;
            state.beforeParentCheck = () => {
                if (state.disk[receiptKey] || state.extraBooks.zother[receiptKey] || state.extraBooks.zother.entries[2]) {
                    return;
                }
                if (!lastCleanupVerified) {
                    lastCleanupVerified = true;
                    return;
                }
                parentFailed = true;
                state.parentAvailable = false;
            };
        }

        await state.run();

        if (interruption === 'final parent lookup fails') {
            assert.equal(parentFailed, true);
            assert.equal(state.metadata.STMemoryBooks?.autoRollbackForChild, undefined);
        } else {
            // Simulate reopening from disk after the scheduled marker save was lost.
            assert.equal(state.metadata.STMemoryBooks.autoRollbackForChild.retainedBoundary, 37);
            delete state.metadata.STMemoryBooks.autoRollbackForChild;
        }
        assert.equal(state.disk[receiptKey], undefined);
        assert.equal(state.extraBooks.zother[receiptKey], undefined);
        assert.equal(state.extraBooks.zother[completedKey].retainedBoundary, 37);
        appendChildMessages(state);
        state.extraBooks.zother.entries[3] = inheritedMemory(3, 47, 48);
        const before = structuredClone(state.extraBooks.zother);
        const writes = [...state.writtenBooks];
        const metadataSaves = state.metadataSaves.length;
        state.cache.clear();
        state.beforeParentCheck = undefined;
        state.parentAvailable = true;
        state.updateCheckpoint = true;

        await state.run();
        assert.deepEqual(state.writtenBooks, writes);
        assert.deepEqual(state.extraBooks.zother, before);
        assert.deepEqual(state.commands, []);
        assert.equal(state.markers.highestMemoryProcessed, 44);
        assert.equal(state.metadataSaves.length, metadataSaves + 1);
        assert.equal(state.metadata.STMemoryBooks.autoRollbackForChild.retainedBoundary, 37);

        const loads = state.loadRequests.length;
        await state.run();
        assert.equal(state.loadRequests.length, loads);
        assert.equal(state.metadataSaves.length, metadataSaves + 1);
        assert.deepEqual(state.writtenBooks, writes);
    });
}

for (const mismatch of ['parent', 'retained message']) {
    test(`a completed book record with a mismatched ${mismatch} cannot complete the chat`, async () => {
        const state = await openInterruptedBooks();
        await state.run();
        delete state.metadata.STMemoryBooks.autoRollbackForChild;
        state.cache.clear();
        if (mismatch === 'parent') state.metadata.main_chat = 'different parent';
        else state.messages[2].mes = 'changed';
        const writes = [...state.writtenBooks];

        await state.run();

        assert.deepEqual(state.writtenBooks, writes);
        assert.deepEqual(state.commands, []);
        assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
        assert.equal(state.metadata.STMemoryBooks.autoRollbackForChild, undefined);
    });
}

test('a completed book record for a different chat cannot authorize completion from its boundary', async () => {
    const state = await openInterruptedBooks();
    await state.run();
    delete state.metadata.STMemoryBooks.autoRollbackForChild;
    state.extraBooks.zother[completedKey].chatKey = 'other chat';
    appendChildMessages(state);
    state.cache.clear();

    await state.run();

    assert.equal(state.metadata.STMemoryBooks.autoRollbackForChild.retainedBoundary, 47);
    assert.equal(state.extraBooks.zother[completedKey].chatKey, 'other chat');
});

function childCheckpointFixture({ updateCheckpoint, retainMemory = false }) {
    const state = harness();
    state.useRealSelection = true;
    state.updateCheckpoint = updateCheckpoint;
    state.markers = { highestMemoryProcessed: 39, progressRevision: 'original' };
    state.disk = { entries: { 1: inheritedMemory(1, 37, 39) } };
    if (retainMemory) state.disk.entries[2] = inheritedMemory(2, 20, 29);
    return state;
}

function coldReopenChildCheckpoint(previous, markers, updateCheckpoint) {
    const state = childCheckpointFixture({ updateCheckpoint });
    state.disk = structuredClone(previous.disk);
    state.markers = structuredClone(markers);
    state.messages.splice(0, state.messages.length, ...structuredClone(previous.messages));
    return state;
}

function childProgressMarkers(state) {
    const { autoRollbackForChild, ...markers } = state.markers;
    return markers;
}

for (const operation of ['clear', 'set', 'unchanged', 'already current']) {
    test(`child rollback ${operation} matches first completion after a cold reopen with lost metadata`, async () => {
        const state = childCheckpointFixture({
            updateCheckpoint: operation !== 'unchanged',
            retainMemory: operation === 'set' || operation === 'already current',
        });
        if (operation === 'already current') state.markers.highestMemoryProcessed = 29;
        const original = structuredClone(state.markers);
        const desired = operation === 'clear' ? undefined : operation === 'unchanged' ? 39 : 29;

        await state.run();

        assert.equal(state.markers.highestMemoryProcessed, desired);
        assert.equal(state.metadata.STMemoryBooks.autoRollbackForChild.retainedBoundary, 37);
        const reopened = coldReopenChildCheckpoint(state, original, !state.updateCheckpoint);

        await reopened.run();

        assert.equal(reopened.markers.highestMemoryProcessed, desired);
        assert.equal(reopened.metadata.STMemoryBooks.autoRollbackForChild.retainedBoundary, 37);
        assert.deepEqual(reopened.commands, []);
        assert.deepEqual(reopened.writtenBooks, []);
        assert.equal(reopened.metadataSaves.length, 1);
        const changes = operation === 'clear' || operation === 'set' ? 1 : 0;
        assert.equal(state.progressInvalidations, changes);
        assert.equal(reopened.progressInvalidations, changes);
    });
}

for (const { name, markers } of [
    { name: 'higher automatic progress', markers: { highestMemoryProcessed: 55, progressRevision: 'original' } },
    { name: 'manual progress at the original number', markers: {
        highestMemoryProcessed: 39, highestMemoryProcessedManuallySet: true, progressRevision: 'original',
    } },
    { name: 'a changed revision at the original number', markers: { highestMemoryProcessed: 39, progressRevision: 'newer' } },
    { name: 'an explicit clear', markers: { progressRevision: 'newer' } },
]) {
    test(`child rollback preserves ${name} during the first book read and on cold completion`, async () => {
        const original = childCheckpointFixture({ updateCheckpoint: true });
        const firstRun = childCheckpointFixture({ updateCheckpoint: true });
        firstRun.beforeStoredRead = () => { firstRun.markers = structuredClone(markers); };
        await original.run();
        const reopened = coldReopenChildCheckpoint(original, markers, true);

        for (const state of [firstRun, reopened]) {
            await state.run();
            assert.deepEqual(childProgressMarkers(state), markers);
            assert.equal(state.progressInvalidations, 0);
            assert.equal(state.metadata.STMemoryBooks.autoRollbackForChild.retainedBoundary, 37);
            assert.deepEqual(state.commands, []);
        }
        assert.deepEqual(reopened.writtenBooks, []);
    });
}

test('a checkpoint that was manually set before rollback stays set', async () => {
    const state = childCheckpointFixture({ updateCheckpoint: true });
    state.markers.highestMemoryProcessedManuallySet = true;
    const original = structuredClone(state.markers);

    await state.run();

    const reopened = coldReopenChildCheckpoint(state, original, true);
    await reopened.run();
    assert.deepEqual(childProgressMarkers(state), original);
    assert.deepEqual(childProgressMarkers(reopened), original);
    assert.equal(state.disk[completedKey].checkpoint, null);
    assert.equal(reopened.progressInvalidations, 0);
    assert.deepEqual(reopened.writtenBooks, []);
});

test('an interrupted child rollback keeps the checkpoint intent when its initial save is lost', async () => {
    const state = childCheckpointFixture({ updateCheckpoint: true });
    state.disk.entries[1] = inheritedMemory(1, 33, 39);
    state.failCommand = true;
    const original = structuredClone(state.markers);
    await state.run();

    assert.equal(state.markers.highestMemoryProcessed, undefined);
    assert.ok(state.disk[receiptKey]);
    const reopened = coldReopenChildCheckpoint(state, original, false);
    await reopened.run();

    assert.equal(reopened.markers.highestMemoryProcessed, undefined);
    assert.deepEqual(reopened.commands, ['/unhide 33-36']);
    assert.deepEqual(reopened.writtenBooks, ['book']);
    assert.equal(reopened.disk[receiptKey], undefined);
    assert.deepEqual(reopened.disk[completedKey].checkpoint, { before: 39, after: null, revision: 'original' });

    const completionOnly = coldReopenChildCheckpoint(reopened, original, false);
    await completionOnly.run();
    assert.equal(completionOnly.markers.highestMemoryProcessed, undefined);
    assert.deepEqual(completionOnly.commands, []);
    assert.deepEqual(completionOnly.writtenBooks, []);
    assert.equal(completionOnly.progressInvalidations, 1);
});

test('legacy child completion evidence does not infer a missing checkpoint operation', async () => {
    const state = childCheckpointFixture({ updateCheckpoint: true });
    const original = structuredClone(state.markers);
    await state.run();
    delete state.disk[completedKey].checkpoint;

    const reopened = coldReopenChildCheckpoint(state, original, true);
    await reopened.run();

    assert.deepEqual(childProgressMarkers(reopened), original);
    assert.equal(reopened.progressInvalidations, 0);
    assert.deepEqual(reopened.commands, []);
    assert.deepEqual(reopened.writtenBooks, []);
    assert.equal(reopened.metadata.STMemoryBooks.autoRollbackForChild.retainedBoundary, 37);
});

test('the first completion saves checkpoint and marker together if the early checkpoint is still missing', async () => {
    const state = childCheckpointFixture({ updateCheckpoint: true });
    const original = structuredClone(state.markers);
    let parentChecksAfterCleanup = 0;
    state.beforeParentCheck = () => {
        if (state.disk[completedKey] && ++parentChecksAfterCleanup === 2) state.markers = structuredClone(original);
    };

    await state.run();

    assert.equal(parentChecksAfterCleanup, 2);
    assert.equal(Object.hasOwn(state.metadataSaves.at(-1), 'highestMemoryProcessed'), false);
    assert.equal(state.metadataSaves.at(-1).autoRollbackForChild.retainedBoundary, 37);
    assert.deepEqual(state.writtenBooks, ['book', 'book']);
});

for (const phase of ['forward', 'cleanup']) {
    test(`a retained message edited during the ${phase} parent lookup stops the book write`, async () => {
        const state = harness();
        const earlierWrites = phase === 'forward' ? 0 : 1;
        let edited = false;
        state.beforeParentCheck = () => {
            if (edited || state.reads.length !== earlierWrites + 1 || state.writtenBooks.length !== earlierWrites) return;
            state.messages[5].mes = 'in-lane edit';
            edited = true;
        };

        await state.run();

        assert.equal(edited, true);
        assert.deepEqual(state.writtenBooks, phase === 'forward' ? [] : ['book']);
        assert.equal(!!state.disk[receiptKey], phase === 'cleanup');
        assert.equal(state.disk[completedKey], undefined);
        assert.deepEqual(state.commands, phase === 'forward' ? [] : ['/unhide 10-12', '/unhide 33-36']);
        assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
    });
}

async function openMixedChildCleanup() {
    const state = harness();
    state.useRealSelection = true;
    state.groupBindings = { Alice: 'zother' };
    state.verifiedNames = ['book', 'zother'];
    state.disk = { entries: { 1: inheritedMemory(1, 33, 39) } };
    state.extraBooks.zother = { entries: { 2: inheritedMemory(2, 39, 41) } };
    state.updateCheckpoint = true;
    let lostReads = 0;
    state.beforeStoredRead = name => {
        if (name === 'zother' && state.extraBooks.zother[completedKey] && lostReads < 2) {
            lostReads++;
            return { ok: false, status: 500 };
        }
    };
    await state.run();
    assert.equal(lostReads, 2);
    assert.deepEqual(state.commands, ['/unhide 33-36']);
    assert.match(state.errors.at(-1), /STMemoryBooks_AutoRollback_CompensationFailed/);
    assert.ok(state.disk[receiptKey]);
    assert.ok(state.extraBooks.zother[completedKey]);
    assert.equal(state.extraBooks.zother[receiptKey], undefined);

    const reopened = harness();
    reopened.useRealSelection = true;
    reopened.groupBindings = { ...state.groupBindings };
    reopened.verifiedNames = [...state.verifiedNames];
    reopened.disk = structuredClone(state.disk);
    reopened.extraBooks.zother = structuredClone(state.extraBooks.zother);
    return reopened;
}

for (const newerProgress of [false, true]) {
    test(`a lost last cleanup read resumes matching receipts ${newerProgress ? 'and keeps newer progress' : 'without replaying unhide'}`, async () => {
        const state = await openMixedChildCleanup();
        if (newerProgress) state.markers = { highestMemoryProcessed: 60, progressRevision: 'newer' };

        await state.run();

        assert.deepEqual(state.errors, []);
        assert.deepEqual(state.writtenBooks, ['book']);
        assert.equal(state.disk[receiptKey], undefined);
        assert.ok(state.extraBooks.zother[completedKey].planFingerprint);
        assert.deepEqual(state.commands, []);
        assert.equal(state.markers.highestMemoryProcessed, newerProgress ? 60 : undefined);
        assert.equal(state.metadata.STMemoryBooks.autoRollbackForChild.retainedBoundary, 37);
    });
}

for (const mismatch of ['different plan', 'legacy completion', 'changed pending book', 'before state', 'changed completed book']) {
    test(`mixed child cleanup refuses ${mismatch} without touching receipts or progress`, async () => {
        const state = await openMixedChildCleanup();
        if (mismatch === 'different plan') state.disk[receiptKey].rollbackPlan.books[0].before = 'different';
        if (mismatch === 'legacy completion') delete state.extraBooks.zother[completedKey].planFingerprint;
        if (mismatch === 'changed pending book') state.disk.editorNote = 'keep';
        if (mismatch === 'before state') state.disk.entries[1] = inheritedMemory(1, 33, 39);
        if (mismatch === 'changed completed book') state.extraBooks.zother.editorNote = 'keep';
        const before = structuredClone({ book: state.disk, completed: state.extraBooks.zother });

        await state.run();

        assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
        assert.deepEqual(state.writtenBooks, []);
        assert.deepEqual(state.commands, []);
        assert.deepEqual(state.metadataSaves, []);
        assert.deepEqual({ book: state.disk, completed: state.extraBooks.zother }, before);
    });
}

test('mixed child cleanup rechecks the retained messages before clearing pending receipts', async () => {
    const state = await openMixedChildCleanup();
    state.beforeParentCheck = () => {
        if (state.reads.length === 1) state.messages[5].mes = 'edited during cleanup';
    };

    await state.run();

    assert.deepEqual(state.errors, ['STMemoryBooks_AutoRollback_Conflict']);
    assert.deepEqual(state.writtenBooks, []);
    assert.deepEqual(state.commands, []);
    assert.deepEqual(state.metadataSaves, []);
    assert.ok(state.disk[receiptKey]);
    assert.ok(state.extraBooks.zother[completedKey]);
});

test('completion recovery refreshes the boundary and popup after clearing a lost checkpoint', async () => {
    const state = childCheckpointFixture({ updateCheckpoint: true });
    const original = structuredClone(state.markers);
    await state.run();
    delete state.disk[completedKey].planFingerprint;
    const reopened = coldReopenChildCheckpoint(state, original, true);

    await reopened.run();

    assert.equal(reopened.markers.highestMemoryProcessed, undefined);
    assert.deepEqual(reopened.uiRefreshes, [['boundary', undefined], ['popup', undefined]]);
    assert.deepEqual(reopened.writtenBooks, []);
    assert.deepEqual(reopened.commands, []);
});
