// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
    BRANCH_LOREBOOK_METADATA_KEY,
    BRANCH_LOREBOOK_METADATA_VERSION,
    applyBranchLorebookBindings,
    cloneLorebookForBranch,
    createBranchLorebookController,
    getGroupChatMetadata,
    isChildChatForAutoRollback,
    isLorebookOwnedByChat,
    planBranchLorebookCopies,
    resolveActiveLorebookBindings,
    shouldCopyForChatChange,
} from './branchLorebooks.js';
import { resolveManualGroupCharacterBindings, resolveManualLorebookForCharacter } from './characterMemoryBookLocks.js';
import { fingerprintRegenerationValue } from './memoryRegeneration.js';

function snapshot(overrides = {}) {
    return {
        chatId: 'Parent',
        mainChat: '',
        knownBranchNames: new Set(),
        copyEnabled: true,
        branchMarker: null,
        ...overrides,
    };
}

test('recognizes only a newly created native branch', () => {
    const previous = snapshot();
    assert.equal(shouldCopyForChatChange(previous, snapshot({
        chatId: 'Parent - Branch #1',
        mainChat: 'Parent',
    })), true);

    assert.equal(shouldCopyForChatChange(previous, snapshot({
        chatId: 'Parent - Checkpoint #1',
        mainChat: 'Parent',
    })), false);
    assert.equal(shouldCopyForChatChange(snapshot({
        knownBranchNames: new Set(['Parent - Branch #1']),
    }), snapshot({
        chatId: 'Parent - Branch #1',
        mainChat: 'Parent',
    })), false);
    assert.equal(shouldCopyForChatChange(previous, snapshot({
        chatId: 'Parent - Branch #1',
        mainChat: 'Parent',
        branchMarker: {
            version: BRANCH_LOREBOOK_METADATA_VERSION,
            status: 'completed',
            branchChatId: 'Parent - Branch #1',
        },
    })), false);
});

test('recognizes existing child chats for opt-in auto-rollback only when copies are enabled', () => {
    assert.equal(isChildChatForAutoRollback(snapshot({
        chatId: 'Checkpoint 1', mainChat: 'Parent', autoRollbackEnabled: true,
    })), true);
    assert.equal(isChildChatForAutoRollback(snapshot({
        chatId: 'Checkpoint 1', mainChat: 'Parent', autoRollbackEnabled: false,
    })), false);
    assert.equal(isChildChatForAutoRollback(snapshot({
        chatId: 'Checkpoint 1', mainChat: 'Parent', autoRollbackEnabled: true, copyEnabled: false,
    })), false);
});

test('branch copies remap Side Prompt identities and retain edit detection', async () => {
    const { fingerprintRollbackEntry, remapSidePromptChatIdentity } = await import('./memoryRollback.js');
    const entry = { uid: 1, content: 'Saved child state', STMB_chatId: 'Parent' };
    entry.STMB_sidePromptRegeneration = {
        version: 2, chatId: 'Parent', sceneStart: 1, sceneEnd: 2,
        priorEntryExisted: true,
        priorEntryState: {
            uid: 2,
            STMB_sidePromptHistory: {
                version: 1, chatId: 'Parent', chatKey: '["character","avatar","Parent"]',
                group: 'Prompt-Parent', titleSource: 'name', templateKey: 'prompt', sequence: 1,
            },
        },
        writtenFingerprint: '',
    };
    entry.STMB_sidePromptRegeneration.writtenFingerprint = fingerprintRollbackEntry(entry, { excludeSidePromptSnapshot: true });
    remapSidePromptChatIdentity(entry, 'Parent', 'Parent - Branch #1');
    assert.equal(entry.STMB_sidePromptRegeneration.chatId, 'Parent - Branch #1');
    assert.equal(entry.STMB_sidePromptRegeneration.priorEntryState.STMB_sidePromptHistory.chatId, 'Parent - Branch #1');
    assert.equal(JSON.parse(entry.STMB_sidePromptRegeneration.priorEntryState.STMB_sidePromptHistory.chatKey)[2], 'Parent - Branch #1');
    assert.equal(fingerprintRollbackEntry(entry, { excludeSidePromptSnapshot: true }), entry.STMB_sidePromptRegeneration.writtenFingerprint);

    entry.content = 'Edited by user';
    const oldFingerprint = entry.STMB_sidePromptRegeneration.writtenFingerprint;
    remapSidePromptChatIdentity(entry, 'Parent - Branch #1', 'Parent - Branch #2');
    assert.notEqual(fingerprintRollbackEntry(entry, { excludeSidePromptSnapshot: true }), oldFingerprint);
    assert.equal(entry.STMB_sidePromptRegeneration.writtenFingerprint, oldFingerprint);
});

test('plans one shared branch number and reuses lineage roots', () => {
    const marker = {
        mappings: [
            { rootName: 'Group Book', sourceName: 'Group Book', copyName: 'Group Book Branch 1' },
            { rootName: 'Alice Book', sourceName: 'Alice Book', copyName: 'Alice Book Branch 1' },
        ],
    };
    const plan = planBranchLorebookCopies(
        ['Group Book Branch 1', 'Alice Book Branch 1'],
        marker,
        ['Group Book', 'Alice Book', 'Group Book Branch 1', 'Alice Book Branch 1', 'Alice Book Branch 2'],
    );
    assert.equal(plan.branchNumber, 3);
    assert.deepEqual(plan.mappings.map(item => item.copyName), [
        'Group Book Branch 3',
        'Alice Book Branch 3',
    ]);
});

test('deep-clones lorebooks and rewrites only branch-specific STMB links', () => {
    const source = {
        entries: {
            1: {
                uid: 1,
                STMB_chatId: 'Parent',
                STMB_canonicalLorebook: 'Group Book',
                STMB_canonicalEntryUid: 7,
                content: 'Memory',
            },
            2: { uid: 2, STMB_chatId: 'Another Chat', content: 'Other' },
        },
    };
    const copy = cloneLorebookForBranch(source, {
        parentChatId: 'Parent',
        branchChatId: 'Parent - Branch #1',
        copyNameBySource: new Map([['Group Book', 'Group Book Branch 1']]),
    });
    assert.notEqual(copy, source);
    assert.notEqual(copy.entries[1], source.entries[1]);
    assert.equal(copy.entries[1].STMB_chatId, 'Parent - Branch #1');
    assert.equal(copy.entries[1].STMB_canonicalLorebook, 'Group Book Branch 1');
    assert.equal(copy.entries[1].STMB_canonicalEntryUid, 7);
    assert.equal(copy.entries[2].STMB_chatId, 'Another Chat');
    assert.equal(source.entries[1].STMB_chatId, 'Parent');
});

test('treats a cancelled effective-lorebook resolution as unbound', () => {
    assert.equal(resolveActiveLorebookBindings({
        manualModeEnabled: true,
        manualLorebook: 'Stale Manual Book',
    }, null), null);
});

test('does not branch-copy a persistent solo character lock', () => {
    assert.equal(resolveActiveLorebookBindings({
        manualModeEnabled: true,
        isGroupChat: false,
        manualLorebook: 'Chat Manual Book',
        lockedLorebookName: 'Global Character Book',
    }, 'Global Character Book'), null);
});

test('copies narrator canonical and declared cast bindings without native group state', () => {
    const bindings = resolveActiveLorebookBindings({
        isNarratorMode: true,
        manualModeEnabled: false,
        chatBoundLorebook: 'Omniscient Book',
        narratorCharacterLorebooks: { alice: 'Alice Book', bob: 'Bob Book' },
    });
    assert.deepEqual(bindings, {
        mode: 'narrator',
        primaryMode: 'chat-bound',
        primary: 'Omniscient Book',
        characterBindings: { alice: 'Alice Book', bob: 'Bob Book' },
        preservedCharacterBindings: {},
        sourceNames: ['Omniscient Book', 'Alice Book', 'Bob Book'],
    });
    const metadata = {
        world_info: 'Omniscient Book',
        STMemoryBooks: {
            narratorMode: {
                members: [
                    { id: 'alice', lorebookName: 'Alice Book' },
                    { id: 'bob', lorebookName: 'Bob Book' },
                ],
            },
        },
    };
    applyBranchLorebookBindings(metadata, bindings, new Map([
        ['Omniscient Book', 'Omniscient Book Branch 1'],
        ['Alice Book', 'Alice Book Branch 1'],
        ['Bob Book', 'Bob Book Branch 1'],
    ]));
    assert.equal(metadata.world_info, 'Omniscient Book Branch 1');
    assert.deepEqual(metadata.STMemoryBooks.narratorMode.members.map(member => member.lorebookName), [
        'Alice Book Branch 1',
        'Bob Book Branch 1',
    ]);
    assert.equal(metadata.STMemoryBooks.manualCharacterLorebooks, undefined);
});

test('separates locked group locals from branch-copy sources', () => {
    assert.deepEqual(resolveActiveLorebookBindings({
        manualModeEnabled: true,
        isGroupChat: true,
        manualLorebook: 'Group Book',
        manualCharacterLorebooks: {
            alice: 'Global Alice Book',
            bob: 'Bob Local Book',
        },
        lockedCharacterBindingKeys: ['alice'],
    }), {
        mode: 'manual',
        primary: 'Group Book',
        characterBindings: { bob: 'Bob Local Book' },
        preservedCharacterBindings: { alice: 'Global Alice Book' },
        sourceNames: ['Group Book', 'Bob Local Book'],
    });
});

test('reads active and older chat metadata only from the requested group', () => {
    const active = { world_info: 'Active Book' };
    const older = { STMemoryBooks: { manualLorebook: 'Older Book' } };
    const groups = [
        { id: 4, chat_id: 'active', chat_metadata: active, past_metadata: { older, invalid: [] } },
        { id: 5, chat_id: 'older', chat_metadata: { world_info: 'Another Group' } },
    ];
    assert.equal(getGroupChatMetadata(groups, '4', 'active'), active);
    assert.equal(getGroupChatMetadata(groups, '4', 'older'), older);
    assert.equal(getGroupChatMetadata(groups, '4', 'missing'), null);
    assert.equal(getGroupChatMetadata(groups, '4', 'invalid'), null);
    assert.equal(getGroupChatMetadata(groups, '4', 'toString'), null);
    assert.equal(getGroupChatMetadata(groups, '6', 'older'), null);
});

function createHarness({
    manualMode = false,
    isGroup = false,
    narratorMode = false,
    lockedLorebookName = '',
    lockedCharacterBindingKeys = [],
    parentMetadata,
    worlds,
    getEffectiveLorebookName = null,
    loadWorldInfo = null,
    reloadWorldInfo = null,
    loadChatMetadata = async chatId => chatId === 'Parent' ? structuredClone(parentMetadata) : null,
    loadChatRecord = async chatId => ({ metadata: await loadChatMetadata(chatId) }),
    loadChildMetadata = child => child,
    canSaveBranchBindings = null,
    requiresFreshParentForSave = null,
    updateWorldInfoList = null,
    saveMetadata = null,
    saveWorldInfo = null,
    getWorldNames = null,
    messageCount = 0,
    autoRollback = true,
    initialize = true,
    accessBranchRetryInTab = null,
    refreshMemoryCounts = null,
    getChatKey = null,
}) {
    let state = {
        chatId: 'Parent',
        metadata: structuredClone(parentMetadata),
        messages: [{ extra: { branches: [] } }],
    };
    let group = isGroup;
    let activeManualMode = manualMode;
    const books = new Map(Object.entries(worlds || {}).map(([name, data]) => [name, structuredClone(data)]));
    const notifications = [];
    const worldSaves = [];
    const storedChildren = new Map();
    let metadataSaveCount = 0;
    let childReadyCount = 0;

    const controller = createBranchLorebookController({
        getCurrentChatId: () => state.chatId,
        getChatKey: () => getChatKey?.(state),
        accessBranchRetryInTab,
        refreshMemoryCounts,
        getChatMessages: () => state.messages,
        getMessageCount: () => messageCount,
        getChatMetadata: () => state.metadata,
        loadChatRecord: async chatId => chatId === 'Parent'
            ? loadChatRecord(chatId)
            : { metadata: loadChildMetadata(structuredClone(storedChildren.get(chatId))) },
        canSaveBranchBindings,
        requiresFreshParentForSave,
        getSettings: () => ({
            moduleSettings: {
                manualModeEnabled: activeManualMode,
                copyMemoryBooksOnBranch: true,
                autoRollbackEnabled: true,
                autoRollbackApplyToBranches: autoRollback,
            },
        }),
        isGroupChat: () => group,
        isNarratorMode: () => narratorMode,
        getNarratorCharacterLorebooks: () => Object.fromEntries(
            (state.metadata?.STMemoryBooks?.narratorMode?.members || [])
                .map(member => [member.id, member.lorebookName]),
        ),
        getWorldNames: () => getWorldNames ? getWorldNames(books) : Array.from(books.keys()),
        loadWorldInfo: async (name, previousStored) => {
            if (previousStored) return reloadWorldInfo
                ? reloadWorldInfo(name, previousStored, books)
                : structuredClone(books.get(name));
            return loadWorldInfo ? loadWorldInfo(name, state, books) : books.get(name) || null;
        },
        saveWorldInfo: async (name, data) => {
            worldSaves.push(name);
            if (await saveWorldInfo?.(name, data) !== false) books.set(name, structuredClone(data));
        },
        updateWorldInfoList: typeof updateWorldInfoList === 'function'
            ? () => updateWorldInfoList(state, books)
            : async () => {},
        getEffectiveLorebookName: typeof getEffectiveLorebookName === 'function'
            ? options => getEffectiveLorebookName(state, options)
            : undefined,
        getLockedLorebookName: () => lockedLorebookName,
        getLockedCharacterBindingKeys: () => lockedCharacterBindingKeys,
        saveMetadata: async () => {
            metadataSaveCount++;
            const active = state;
            if (await saveMetadata?.(active, metadataSaveCount) === false) return;
            storedChildren.set(active.chatId, structuredClone(active.metadata));
        },
        afterChildReady: async () => { childReadyCount++; },
        translate: fallback => fallback,
        notify: (level, message, options) => {
            const notification = { level, message, options, cleared: false };
            notifications.push(notification);
            return notification;
        },
        clearNotification: notification => {
            if (notification) notification.cleared = true;
        },
        logger: { info() {}, error() {} },
    });
    if (initialize) controller.initialize();

    return {
        controller,
        books,
        storedChildren,
        notifications,
        worldSaves,
        get state() { return state; },
        setBranch(metadata = {}) {
            const inheritedMetadata = structuredClone(state.metadata);
            state = {
                chatId: 'Parent - Branch #1',
                metadata: { ...inheritedMetadata, ...metadata, main_chat: 'Parent' },
                messages: [],
            };
            group = isGroup;
        },
        setManualMode(value) {
            activeManualMode = !!value;
        },
        switchChat(chatId, metadata = {}, groupMode = false) {
            state = { chatId, metadata, messages: [] };
            group = groupMode;
        },
        get metadataSaveCount() { return metadataSaveCount; },
        get childReadyCount() { return childReadyCount; },
    };
}

test('copies and binds a chat-bound Memory Book', async () => {
    const harness = createHarness({
        parentMetadata: { world_info: 'Memories' },
        worlds: {
            Memories: { entries: { 1: { uid: 1, STMB_chatId: 'Parent', content: 'Past' } } },
        },
    });
    harness.setBranch();

    assert.equal(await harness.controller.handleChatChanged('Parent - Branch #1'), true);
    assert.equal(harness.state.metadata.world_info, 'Memories Branch 1');
    assert.equal(harness.books.get('Memories Branch 1').entries[1].STMB_chatId, 'Parent - Branch #1');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'completed');
    assert.equal(harness.metadataSaveCount, 1);
    assert.equal(harness.notifications.at(-1).level, 'success');
});

test('uses bindings inherited at branch time rather than a stale parent snapshot', async () => {
    const harness = createHarness({
        parentMetadata: { world_info: 'Chat Book', STMemoryBooks: {} },
        worlds: {
            'Chat Book': { entries: {} },
            'Manual Book': { entries: {} },
        },
    });
    harness.setManualMode(true);
    harness.state.metadata.STMemoryBooks.manualLorebook = 'Manual Book';
    harness.setBranch();

    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(harness.state.metadata.world_info, 'Chat Book');
    assert.equal(harness.state.metadata.STMemoryBooks.manualLorebook, 'Manual Book Branch 1');
    assert.equal(harness.books.has('Chat Book Branch 1'), false);
});

test('leaves a persistent locked solo book untouched when branching', async () => {
    const harness = createHarness({
        manualMode: true,
        lockedLorebookName: 'Global Character Book',
        parentMetadata: { STMemoryBooks: { manualLorebook: 'Chat Manual Book' } },
        worlds: {
            'Global Character Book': { entries: {} },
            'Chat Manual Book': { entries: {} },
        },
        getEffectiveLorebookName: () => 'Global Character Book',
    });
    harness.setBranch();

    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(harness.books.has('Global Character Book Branch 1'), false);
    assert.equal(harness.books.has('Chat Manual Book Branch 1'), false);
    assert.equal(harness.state.metadata.STMemoryBooks.manualLorebook, 'Chat Manual Book');
    assert.equal(harness.notifications.at(-1).level, 'warning');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'skipped');
    const warningCount = harness.notifications.filter(item => item.level === 'warning').length;
    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(harness.notifications.filter(item => item.level === 'warning').length, warningCount);
    assert.equal(harness.metadataSaveCount, 1);
});

test('manual branch ignores the unrelated chat-bound book after copying', async () => {
    const harness = createHarness({
        manualMode: true,
        parentMetadata: { world_info: 'Chat Book', STMemoryBooks: { manualLorebook: 'Manual Book' } },
        worlds: { 'Chat Book': { entries: {} }, 'Manual Book': { entries: {} } },
    });
    harness.setBranch();
    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(harness.controller.hasVerifiedCopies('Parent - Branch #1'), true);
    assert.equal(harness.childReadyCount, 1);
    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(harness.childReadyCount, 2);
    assert.equal(harness.books.has('Manual Book Branch 2'), false);
    assert.equal(harness.metadataSaveCount, 1);
});

test('resolves the primary binding through the existing effective-lorebook helper', async () => {
    let resolutionCount = 0;
    const harness = createHarness({
        manualMode: true,
        parentMetadata: { world_info: 'Chat Book', STMemoryBooks: {} },
        worlds: {
            'Chat Book': { entries: {} },
            'Selected Manual Book': { entries: {} },
        },
        getEffectiveLorebookName: (state) => {
            resolutionCount++;
            state.metadata.STMemoryBooks.manualLorebook = 'Selected Manual Book';
            return 'Selected Manual Book';
        },
    });
    harness.setBranch();

    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(resolutionCount, 1);
    assert.equal(harness.state.metadata.world_info, 'Chat Book');
    assert.equal(harness.state.metadata.STMemoryBooks.manualLorebook, 'Selected Manual Book Branch 1');
    assert.equal(harness.books.has('Chat Book Branch 1'), false);
});

test('clears inherited manual character bindings when none apply to the branch', async () => {
    const harness = createHarness({
        manualMode: true,
        parentMetadata: {
            STMemoryBooks: {
                manualLorebook: 'Manual Book',
                manualCharacterLorebooks: { alice: 'Alice Book' },
            },
        },
        worlds: {
            'Manual Book': { entries: {} },
            'Alice Book': { entries: {} },
        },
    });
    harness.setBranch();

    await harness.controller.handleChatChanged('Parent - Branch #1');
    const markers = harness.state.metadata.STMemoryBooks;
    assert.equal(markers.manualLorebook, 'Manual Book Branch 1');
    assert.deepEqual(markers.manualCharacterLorebooks, {});
    assert.equal(harness.books.has('Alice Book Branch 1'), false);
});

test('copies every unique manual group binding with one shared number', async () => {
    const parentMetadata = {
        STMemoryBooks: {
            manualLorebook: 'Group Book',
            manualCharacterLorebooks: {
                alice: 'Alice Book',
                bob: 'Alice Book',
            },
        },
    };
    const harness = createHarness({
        manualMode: true,
        isGroup: true,
        parentMetadata,
        worlds: {
            'Group Book': { entries: { 1: { uid: 1, STMB_chatId: 'Parent' } } },
            'Alice Book': {
                entries: {
                    2: {
                        uid: 2,
                        STMB_chatId: 'Parent',
                        STMB_canonicalLorebook: 'Group Book',
                    },
                },
            },
        },
    });
    harness.setBranch();

    await harness.controller.handleChatChanged('Parent - Branch #1');
    const markers = harness.state.metadata.STMemoryBooks;
    assert.equal(markers.manualLorebook, 'Group Book Branch 1');
    assert.deepEqual(markers.manualCharacterLorebooks, {
        alice: 'Alice Book Branch 1',
        bob: 'Alice Book Branch 1',
    });
    assert.equal(harness.books.get('Alice Book Branch 1').entries[2].STMB_canonicalLorebook, 'Group Book Branch 1');
    assert.equal(markers[BRANCH_LOREBOOK_METADATA_KEY].mappings.length, 2);
});

test('copies unlocked group bindings while preserving locked local fallbacks', async () => {
    const harness = createHarness({
        manualMode: true,
        isGroup: true,
        lockedCharacterBindingKeys: ['alice'],
        parentMetadata: {
            STMemoryBooks: {
                manualLorebook: 'Group Book',
                manualCharacterLorebooks: {
                    alice: 'Global Alice Book',
                    bob: 'Bob Local Book',
                },
            },
        },
        worlds: {
            'Group Book': { entries: {} },
            'Global Alice Book': { entries: {} },
            'Bob Local Book': { entries: {} },
        },
    });
    harness.setBranch();

    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(harness.books.has('Global Alice Book Branch 1'), false);
    assert.equal(harness.books.has('Bob Local Book Branch 1'), true);
    assert.deepEqual(harness.state.metadata.STMemoryBooks.manualCharacterLorebooks, {
        alice: 'Global Alice Book',
        bob: 'Bob Local Book Branch 1',
    });
});

test('clears active child bindings when a required manual book cannot be loaded', async () => {
    const parentMetadata = {
        world_info: 'Unrelated Chat Book',
        STMemoryBooks: {
            manualLorebook: 'Group Book',
            manualCharacterLorebooks: { alice: 'Missing Alice Book' },
        },
    };
    const harness = createHarness({
        manualMode: true,
        isGroup: true,
        parentMetadata,
        worlds: { 'Group Book': { entries: {} } },
    });
    harness.setBranch();

    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(harness.state.metadata.world_info, 'Unrelated Chat Book');
    assert.equal(harness.state.metadata.STMemoryBooks.manualLorebook, undefined);
    assert.deepEqual(harness.state.metadata.STMemoryBooks.manualCharacterLorebooks, {});
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'failed');
    assert.equal(harness.notifications.at(-1).level, 'error');
});

test('does not bind copied Memory Books when the active chat changes during refresh', async () => {
    let signalRefreshStarted;
    let resumeRefresh;
    const refreshStarted = new Promise(resolve => { signalRefreshStarted = resolve; });
    const refreshGate = new Promise(resolve => { resumeRefresh = resolve; });
    const otherMetadata = { world_info: 'Other Book' };
    const harness = createHarness({
        parentMetadata: { world_info: 'Memories' },
        worlds: { Memories: { entries: {} } },
        updateWorldInfoList: async () => {
            signalRefreshStarted();
            await refreshGate;
        },
    });
    harness.setBranch();
    const branchMetadata = harness.state.metadata;

    const processing = harness.controller.handleChatChanged('Parent - Branch #1');
    await refreshStarted;
    harness.switchChat('Other Chat', otherMetadata);
    resumeRefresh();
    await processing;

    assert.deepEqual(otherMetadata, { world_info: 'Other Book' });
    assert.equal(branchMetadata.world_info, 'Memories');
    assert.equal(branchMetadata.STMemoryBooks?.[BRANCH_LOREBOOK_METADATA_KEY], undefined);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.notifications.at(-1).level, 'warning');
    assert.match(harness.notifications.at(-1).message, /active chat changed/i);
    assert.equal(harness.controller.getPreviousSnapshot().chatId, 'Other Chat');
});

test('does not save failure state when the active chat changes during a failed load', async () => {
    let signalLoadStarted;
    let resumeLoad;
    const loadStarted = new Promise(resolve => { signalLoadStarted = resolve; });
    const loadGate = new Promise(resolve => { resumeLoad = resolve; });
    const otherMetadata = { world_info: 'Other Book' };
    const harness = createHarness({
        parentMetadata: { world_info: 'Memories' },
        worlds: { Memories: { entries: {} } },
        loadWorldInfo: async () => {
            signalLoadStarted();
            await loadGate;
            return null;
        },
    });
    harness.setBranch();

    const processing = harness.controller.handleChatChanged('Parent - Branch #1');
    await loadStarted;
    harness.switchChat('Other Chat', otherMetadata);
    resumeLoad();
    await processing;

    assert.deepEqual(otherMetadata, { world_info: 'Other Book' });
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.notifications.at(-1).level, 'warning');
    assert.match(harness.notifications.at(-1).message, /active chat changed/i);
});

test('treats a book as child-owned only without parent-stamped entries', () => {
    const own = { entries: {
        1: { STMB_chatId: 'Grandparent' },
        2: { STMB_chatId: 'Child' },
    } };
    const sideOnly = { entries: { 1: { STMB_sidePromptHistory: { chatId: 'Child' } } } };
    const shared = { entries: {
        1: { STMB_chatId: 'Parent' },
        2: { STMB_chatId: 'Child' },
    } };
    const sharedSide = { entries: {
        1: { STMB_chatId: 'Child' },
        2: { STMB_sidePromptHistory: { chatId: 'Parent' } },
    } };
    assert.equal(isLorebookOwnedByChat(own, 'Child', 'Parent'), true);
    assert.equal(isLorebookOwnedByChat(sideOnly, 'Child', 'Parent'), true);
    assert.equal(isLorebookOwnedByChat(shared, 'Child', 'Parent'), false);
    assert.equal(isLorebookOwnedByChat(sharedSide, 'Child', 'Parent'), false);
    assert.equal(isLorebookOwnedByChat({ entries: {} }, 'Child', 'Parent'), false);
    assert.equal(isLorebookOwnedByChat(own, '', 'Parent'), false);
});

test('does not fork a book an existing child chat already owns', async () => {
    let parentReads = 0;
    const harness = createHarness({
        parentMetadata: { world_info: 'Parent Book' },
        loadChatMetadata: async () => {
            parentReads++;
            return { world_info: 'Parent Book' };
        },
        worlds: {
            'Parent Book': { entries: { 1: { uid: 1, STMB_chatId: 'Parent', content: 'Parent past' } } },
            'Own Book': { entries: { 1: { uid: 1, STMB_chatId: 'Old Branch', content: 'Own past' } } },
        },
    });
    harness.switchChat('Old Branch', { world_info: 'Own Book', main_chat: 'Parent' });

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(harness.state.metadata.world_info, 'Own Book');
    assert.equal(harness.books.has('Own Book Branch 1'), false);
    const marker = harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY];
    assert.equal(marker.status, 'skipped');
    assert.equal(marker.reason, 'already-owned');
    assert.equal(marker.branchChatId, 'Old Branch');
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.controller.hasVerifiedCopies('Old Branch'), false);
    assert.equal(harness.notifications.filter(({ level, message }) =>
        level === 'warning' && /independent copies/.test(message)).length, 1);

    const notificationCount = harness.notifications.length;
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(parentReads, 2);
    assert.equal(harness.books.has('Own Book Branch 1'), false);
    assert.equal(harness.metadataSaveCount, 1);
    assert.equal(harness.notifications.length, notificationCount);
});

test('copies the original child book once when its parent later binds it', async () => {
    const original = { entries: { 1: { uid: 1, STMB_chatId: 'Old Branch', content: 'Child past' } } };
    let parentBook = 'Parent Book';
    let parentReads = 0;
    const harness = createHarness({
        parentMetadata: { world_info: parentBook },
        worlds: { 'Own Book': original },
        loadChatMetadata: async () => {
            parentReads++;
            return { world_info: parentBook };
        },
    });
    harness.switchChat('Old Branch', { world_info: 'Own Book', main_chat: 'Parent' });
    const childMetadata = harness.state.metadata;
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(childMetadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].parentBindingChecked, true);

    parentBook = 'Own Book';
    harness.switchChat('Parent', { world_info: parentBook });
    await harness.controller.handleChatChanged('Parent');
    harness.switchChat('Old Branch', childMetadata);
    await Promise.all([
        harness.controller.handleChatChanged('Old Branch'),
        harness.controller.handleChatChanged('Old Branch'),
    ]);

    assert.equal(childMetadata.world_info, 'Own Book Branch 1');
    assert.deepEqual(harness.books.get('Own Book'), original);
    assert.equal(harness.controller.hasVerifiedCopies('Old Branch'), true);
    assert.equal(harness.metadataSaveCount, 2);
    assert.equal(harness.childReadyCount, 1);

    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(parentReads, 2);
    assert.equal(harness.books.size, 2);
    assert.equal(harness.metadataSaveCount, 2);
});

test('rechecks a previously owned book after its parent wrote there and then switched books', async () => {
    const name = 'Own Book';
    const harness = createHarness({
        parentMetadata: { world_info: 'Parent Book' },
        worlds: { [name]: { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
    });
    const child = { main_chat: 'Parent', world_info: name };
    harness.switchChat('Old Branch', child);
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(child.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'skipped');

    harness.books.get(name).entries[2] = { STMB_chatId: 'Parent', content: 'Parent wrote here' };
    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(child.world_info, 'Own Book Branch 1');
    assert.equal(harness.books.get(name).entries[2].STMB_chatId, 'Parent');
    assert.equal(harness.books.get(child.world_info).entries[2].content, 'Parent wrote here');
    assert.equal(harness.childReadyCount, 1);
});

for (const mode of ['first open', 'initialization retry', 'unconfirmed marker', 'deleted companion']) {
    test(`confirmed missing manual book on ${mode} checks the primary and refreshes only a changed startup binding`, async () => {
        const owned = { entries: { 1: { STMB_chatId: 'Old Branch' } } };
        const missing = createBranchStorageFixture({ storedBook: { entries: {} }, bookListing: ['New Book'] });
        const secondary = mode === 'deleted companion';
        const startup = mode !== 'first open';
        const markers = { manualLorebook: secondary ? 'New Book' : 'Deleted Book' };
        if (secondary) markers.manualCharacterLorebooks = { alice: 'Deleted Book' };
        let prompts = 0;
        const counts = [];
        const harness = createHarness({
            manualMode: true, isGroup: true, parentMetadata: {}, initialize: !startup,
            worlds: { 'Deleted Book': owned, 'New Book': owned },
            loadWorldInfo: (name, _state, books) => name === 'Deleted Book' ? missing.readBranchSourceBook(name) : books.get(name),
            getEffectiveLorebookName: (state, options) => {
                if (!options?.missingLorebook) return state.metadata.STMemoryBooks.manualLorebook;
                assert.deepEqual(options, { deferSelection: true, missingLorebook: 'Deleted Book' });
                prompts++;
                return 'New Book';
            },
            saveMetadata: () => mode !== 'unconfirmed marker',
            accessBranchRetryInTab: action => startup && action === 'match',
            refreshMemoryCounts: () => counts.push(markers.manualLorebook),
        });
        harness.switchChat('Old Branch', { main_chat: 'Parent', STMemoryBooks: markers }, true);
        if (startup) await harness.controller.initialize();
        else await harness.controller.handleChatChanged('Old Branch');
        assert.equal(prompts, secondary ? 0 : 1);
        assert.equal(markers.manualLorebook, 'New Book');
        assert.equal(harness.metadataSaveCount, secondary ? 0 : 1);
        assert.deepEqual(counts, startup && !secondary ? ['New Book'] : []);
        assert.equal(markers[BRANCH_LOREBOOK_METADATA_KEY]?.reason,
            secondary || mode === 'unconfirmed marker' ? undefined : 'already-owned');
        assert.equal(harness.childReadyCount, 0);
    });
}

test('a deleted checked manual book offers a replacement without saving a cancelled or stale choice', async () => {
    const owned = { entries: { 1: { STMB_chatId: 'Old Branch' } } };
    const missing = createBranchStorageFixture({ cachedBook: owned, storedBook: { entries: {} }, bookListing: ['New Book'] });
    const offline = createBranchStorageFixture({ response: () => ({ ok: false, status: 503 }) });
    let failure = null;
    let choice = null;
    let prompts = 0;
    const child = { main_chat: 'Parent', STMemoryBooks: { manualLorebook: 'Own Book' } };
    const harness = createHarness({
        manualMode: true, isGroup: true, parentMetadata: {},
        worlds: { 'Own Book': owned, 'New Book': owned },
        loadWorldInfo: (name, _state, books) =>
            failure && name === 'Own Book' ? failure.readBranchSourceBook(name) : books.get(name),
        getEffectiveLorebookName: (state, options) => {
            if (!options?.missingLorebook) return state.metadata.STMemoryBooks.manualLorebook;
            assert.deepEqual(options, { deferSelection: true, missingLorebook: 'Own Book' });
            prompts++;
            if (choice === 'stale') state.metadata.STMemoryBooks.manualLorebook = 'Later Selection';
            return choice ? 'New Book' : null;
        },
    });
    harness.switchChat('Old Branch', child, true);
    const reopen = () => harness.controller.handleChatChanged('Old Branch');
    await reopen();
    assert.equal(child.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].reason, 'already-owned');
    const saved = structuredClone(child);
    await reopen();
    failure = offline;
    await reopen();
    assert.equal(prompts, 0);
    assert.deepEqual(child, saved);

    failure = missing;
    await reopen();
    assert.equal(prompts, 1);
    assert.deepEqual(child, saved);
    choice = 'stale';
    await reopen();
    assert.equal(child.STMemoryBooks.manualLorebook, 'Later Selection');
    assert.equal(harness.metadataSaveCount, 1);

    child.STMemoryBooks.manualLorebook = 'Own Book';
    child.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].parentChatId = 'Former Parent';
    choice = 'accept';
    await reopen();
    assert.equal(child.STMemoryBooks.manualLorebook, 'New Book');
    assert.equal(child.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].parentChatId, 'Parent');
    assert.deepEqual(harness.storedChildren.get('Old Branch'), child);
    await reopen();
    assert.equal(prompts, 3);
    assert.equal(harness.metadataSaveCount, 2);
    assert.equal(harness.books.size, 2);
    assert.equal(harness.childReadyCount, 0);
});

test('leaves the unchanged manual book bound after a temporary parent read failure', async () => {
    const original = { entries: { 1: { uid: 1, STMB_chatId: 'Old Branch' } } };
    let parentBook = 'Parent Book';
    let failRead = false;
    let manualResolutions = 0;
    const harness = createHarness({
        manualMode: true,
        parentMetadata: { STMemoryBooks: { manualLorebook: parentBook } },
        worlds: { 'Own Book': original },
        getEffectiveLorebookName: state => {
            manualResolutions++;
            return state.metadata.STMemoryBooks.manualLorebook;
        },
        loadChatMetadata: async () => {
            if (failRead) throw new Error('Parent chat temporarily unavailable');
            return { STMemoryBooks: { manualLorebook: parentBook } };
        },
    });
    const metadata = { main_chat: 'Parent', STMemoryBooks: { manualLorebook: 'Own Book' } };
    harness.switchChat('Old Branch', metadata);
    await harness.controller.handleChatChanged('Old Branch');
    const marker = structuredClone(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY]);

    parentBook = 'Own Book';
    failRead = true;
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(metadata.STMemoryBooks.manualLorebook, 'Own Book');
    assert.deepEqual(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY], marker);
    assert.equal(harness.metadataSaveCount, 1);
    assert.equal(harness.books.size, 1);

    failRead = false;
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(metadata.STMemoryBooks.manualLorebook, 'Own Book Branch 1');
    assert.equal(harness.metadataSaveCount, 2);
    assert.equal(manualResolutions, 1);
});

for (const editDuringLookup of [false, true]) {
    test(`copies a formerly owned book after a parent timeout when edits landed ${editDuringLookup ? 'during' : 'before'} the lookup`, async () => {
        const child = { main_chat: 'Parent', world_info: 'Own Book' };
        let failRead = false;
        const addParentEntry = () => {
            harness.books.get('Own Book').entries[2] = { STMB_chatId: 'Parent', content: 'Parent memory' };
        };
        const harness = createHarness({
            parentMetadata: {},
            worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
            loadChatMetadata: async () => {
                if (!failRead) return { world_info: 'Parent Book' };
                if (editDuringLookup) addParentEntry();
                throw new DOMException('Parent lookup timed out', 'AbortError');
            },
        });
        harness.switchChat('Old Branch', child);
        await harness.controller.handleChatChanged('Old Branch');
        assert.equal(child.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'skipped');

        failRead = true;
        if (!editDuringLookup) addParentEntry();
        await harness.controller.handleChatChanged('Old Branch');

        assert.equal(child.world_info, 'Own Book Branch 1');
        assert.equal(harness.books.get(child.world_info).entries[2].content, 'Parent memory');
        assert.equal(harness.books.get('Own Book').entries[2].STMB_chatId, 'Parent');
        assert.equal(child.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'completed');
    });
}

for (const failParentRead of [false, true]) {
    const scenario = failParentRead ? 'during a parent read failure' : 'with the parent available';
    test(`copies the parent's unchanged manual book after the child selects it ${scenario}`, async () => {
        const parentBook = { entries: { 1: { uid: 1, STMB_chatId: 'Old Branch', content: 'Shared past' } } };
        const childBook = { entries: { 1: { uid: 1, STMB_chatId: 'Old Branch' } } };
        const parentMetadata = { STMemoryBooks: { manualLorebook: 'Parent Book' } };
        let parentUnavailable = false;
        const harness = createHarness({
            manualMode: true,
            parentMetadata,
            worlds: { 'Parent Book': parentBook, 'Own Book': childBook },
            loadChatMetadata: async () => {
                if (parentUnavailable) throw new Error('Parent chat temporarily unavailable');
                return structuredClone(parentMetadata);
            },
        });
        const metadata = { main_chat: 'Parent', STMemoryBooks: { manualLorebook: 'Own Book' } };
        harness.switchChat('Old Branch', metadata);
        await harness.controller.handleChatChanged('Old Branch');

        metadata.STMemoryBooks.manualLorebook = 'Parent Book';
        parentUnavailable = failParentRead;
        harness.switchChat('Parent', structuredClone(parentMetadata));
        await harness.controller.handleChatChanged('Parent');
        harness.switchChat('Old Branch', metadata);
        await harness.controller.handleChatChanged('Old Branch');

        assert.equal(metadata.STMemoryBooks.manualLorebook, 'Parent Book Branch 1');
        assert.equal(harness.controller.hasVerifiedCopies('Old Branch'), true);
        assert.deepEqual(harness.books.get('Parent Book'), parentBook);
        assert.deepEqual(harness.books.get('Own Book'), childBook);
        assert.equal(harness.metadataSaveCount, 2);
        assert.equal(harness.childReadyCount, 1);
    });
}

test('remembers a new separate manual selection after the parent confirms it', async () => {
    const parentMetadata = { STMemoryBooks: { manualLorebook: 'Parent Book' } };
    const metadata = { main_chat: 'Parent', STMemoryBooks: { manualLorebook: 'Own Book' } };
    let parentUnavailable = false;
    const harness = createHarness({
        manualMode: true,
        parentMetadata,
        worlds: {
            'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } },
            'New Manual Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } },
        },
        loadChatMetadata: async () => {
            if (parentUnavailable) throw new Error('Parent chat temporarily unavailable');
            return structuredClone(parentMetadata);
        },
    });
    harness.switchChat('Old Branch', metadata);
    await harness.controller.handleChatChanged('Old Branch');
    const originalSignature = metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].checkedBindingSignature;
    assert.ok(originalSignature);

    metadata.STMemoryBooks.manualLorebook = 'New Manual Book';
    await harness.controller.handleChatChanged('Old Branch');
    const marker = metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY];
    assert.equal(marker.status, 'skipped');
    assert.notEqual(marker.checkedBindingSignature, originalSignature);
    assert.equal(harness.metadataSaveCount, 2);

    parentUnavailable = true;
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(metadata.STMemoryBooks.manualLorebook, 'New Manual Book');
    assert.equal(harness.books.size, 2);
    assert.equal(harness.metadataSaveCount, 2);
    assert.equal(harness.childReadyCount, 0);
});

for (const { entries, parentUnavailable, scenario } of [
    { entries: { 1: { STMB_chatId: 'Parent' }, 2: { STMB_chatId: 'Old Branch' } }, scenario: 'book with both child and parent stamps' },
    { entries: { 1: { STMB_chatId: 'Parent' } }, scenario: 'book with only parent stamps' },
    { entries: {}, scenario: 'empty book' },
    { entries: { 1: { STMB_chatId: 'Old Branch' } }, parentUnavailable: true, scenario: 'child-stamped book when the parent cannot be read' },
]) {
    test(`copies a newly selected ${scenario}`, async () => {
        const parentMetadata = { STMemoryBooks: { manualLorebook: 'Parent Book' } };
        const newBook = { entries };
        const metadata = { main_chat: 'Parent', STMemoryBooks: { manualLorebook: 'Own Book' } };
        let failRead = false;
        let parentReads = 0;
        const harness = createHarness({
            manualMode: true,
            parentMetadata,
            worlds: {
                'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } },
                'New Manual Book': newBook,
            },
            loadChatMetadata: async () => {
                parentReads++;
                if (failRead) throw new Error('Parent chat temporarily unavailable');
                return structuredClone(parentMetadata);
            },
        });
        harness.switchChat('Old Branch', metadata);
        await harness.controller.handleChatChanged('Old Branch');
        assert.equal(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'skipped');

        metadata.STMemoryBooks.manualLorebook = 'New Manual Book';
        failRead = parentUnavailable;
        await harness.controller.handleChatChanged('Old Branch');
        assert.equal(metadata.STMemoryBooks.manualLorebook, 'New Manual Book Branch 1');
        assert.equal(harness.controller.hasVerifiedCopies('Old Branch'), true);
        assert.deepEqual(harness.books.get('New Manual Book'), newBook);
        assert.equal(harness.childReadyCount, 1);
        assert.equal(parentReads, parentUnavailable ? 2 : 1);
    });
}

for (const { receiptChatId, completed, scenario } of [
    { receiptChatId: 'Old Branch', completed: false, scenario: 'an interrupted rollback for this branch' },
    { receiptChatId: 'Different Branch', completed: false, scenario: 'a receipt from a different branch' },
    { receiptChatId: 'Old Branch', completed: true, scenario: 'a receipt after rollback was completed' },
]) {
    test(`checks pending unhide recovery for ${scenario}`, async () => {
        const resumesRollback = receiptChatId === 'Old Branch' && !completed;
        const receiptKey = 'STMB_pendingChildRollbackUnhide';
        const receipt = { version: 1, chatId: receiptChatId, ranges: [{ start: 1, end: 2 }] };
        const original = { entries: { 1: { STMB_chatId: 'Old Branch' } }, [receiptKey]: receipt };
        const metadata = { world_info: 'Own Book', main_chat: 'Parent' };
        if (completed) {
            metadata.STMemoryBooks = { autoRollbackForChild: { version: 1, status: 'completed', childChatId: 'Old Branch' } };
        }
        const harness = createHarness({
            parentMetadata: { world_info: 'Parent Book' },
            worlds: { 'Own Book': original },
            messageCount: 10,
        });
        harness.switchChat('Old Branch', metadata);
        await harness.controller.handleChatChanged('Old Branch');

        assert.deepEqual(harness.books.get('Own Book'), original);
        assert.equal(harness.controller.hasVerifiedCopies('Old Branch'), resumesRollback);
        assert.equal(harness.childReadyCount, resumesRollback ? 1 : 0);
        if (resumesRollback) assert.deepEqual(harness.books.get('Own Book Branch 1')[receiptKey], receipt);
        if (completed) assert.equal(harness.notifications.some(({ level }) => level === 'warning'), false);
    });
}

const restoreRollbackBindingsMessage =
    'This branch has an unfinished Memory Book rollback. Restore its original Memory Book bindings to resume recovery.';

function narratorRollbackFixture(receiptChatId = 'Old Branch') {
    const receiptKey = 'STMB_pendingChildRollbackUnhide';
    const names = ['Narrator Branch 1', 'Alice Branch 1'];
    const [canonical, cast] = names;
    const receipt = {
        version: 1,
        chatId: receiptChatId,
        ranges: [],
        rollbackPlan: {
            parentChatId: 'Parent',
            retainedBoundary: 25,
            ranges: [],
            books: names.map(name => ({ name })),
        },
    };
    const metadata = {
        main_chat: 'Parent',
        world_info: canonical,
        STMemoryBooks: {
            narratorMode: { members: [{ id: 'alice', lorebookName: 'Replacement Book' }] },
            [BRANCH_LOREBOOK_METADATA_KEY]: {
                version: BRANCH_LOREBOOK_METADATA_VERSION,
                status: 'completed',
                parentChatId: 'Parent',
                branchChatId: 'Old Branch',
                mappings: names.map(copyName => ({ copyName })),
            },
        },
    };
    const worlds = {
        [canonical]: { entries: {}, [receiptKey]: receipt },
        [cast]: { entries: { 2: { STMB_chatId: 'Old Branch' } } },
        'Replacement Book': { entries: {} },
    };
    return { canonical, cast, metadata, worlds, receiptKey, receipt };
}

test('a Narrator rollback plan preserves the original copies and bindings after a reload', async () => {
    const { canonical, cast, metadata, worlds, receiptKey, receipt } = narratorRollbackFixture();
    const harness = createHarness({
        narratorMode: true, parentMetadata: { world_info: 'Parent Book' }, worlds, messageCount: 30,
    });
    harness.switchChat('Old Branch', metadata);
    harness.controller.initialize();
    const selectionBefore = structuredClone(metadata);

    await harness.controller.handleChatChanged('Old Branch');

    assert.deepEqual(metadata, selectionBefore);
    assert.deepEqual(Object.fromEntries(harness.books), worlds);
    assert.deepEqual(harness.books.get(canonical)[receiptKey], receipt);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.childReadyCount, 0);
    assert.deepEqual(harness.notifications.filter(({ level }) => level === 'warning').map(({ message }) => message),
        [restoreRollbackBindingsMessage]);

    metadata.STMemoryBooks.narratorMode.members[0].lorebookName = cast;
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(harness.controller.hasVerifiedCopies('Old Branch'), true);
    assert.equal(harness.childReadyCount, 1);
    assert.equal(harness.metadataSaveCount, 0);
    assert.deepEqual(Object.fromEntries(harness.books), worlds);
});

for (const change of ['removed', 'replaced']) {
    test(`an omitted Narrator copy with a pending plan protects the bindings when a book is ${change}`, async () => {
        const { canonical, cast, metadata, worlds } = narratorRollbackFixture();
        metadata.world_info = cast;
        if (change === 'removed') metadata.STMemoryBooks.narratorMode.members = [];
        const reads = [];
        const harness = createHarness({
            narratorMode: true, parentMetadata: { world_info: 'Parent Book' }, worlds,
            loadWorldInfo: async (name, _state, books) => {
                reads.push(name);
                return books.get(name);
            },
        });
        harness.switchChat('Old Branch', metadata);
        harness.controller.initialize();
        const selectionBefore = structuredClone(metadata);

        await harness.controller.handleChatChanged('Old Branch');

        assert.deepEqual(metadata, selectionBefore);
        assert.deepEqual(Object.fromEntries(harness.books), worlds);
        assert.equal(harness.metadataSaveCount, 0);
        assert.equal(harness.childReadyCount, 0);
        assert.deepEqual(reads, [canonical]);
        assert.deepEqual(harness.notifications.filter(({ level }) => level === 'warning').map(({ message }) => message),
            [restoreRollbackBindingsMessage]);

        metadata.world_info = canonical;
        metadata.STMemoryBooks.narratorMode.members = [{ id: 'alice', lorebookName: cast }];
        await harness.controller.handleChatChanged('Old Branch');
        assert.equal(harness.childReadyCount, 1);
        assert.equal(harness.metadataSaveCount, 0);
        assert.deepEqual(reads, [canonical]);
        assert.deepEqual(Object.fromEntries(harness.books), worlds);
    });
}

test('checks an omitted copy again if the binding changes while preparing a copy', async () => {
    const { canonical, cast, metadata, worlds, receiptKey, receipt } = narratorRollbackFixture();
    metadata.world_info = cast;
    delete worlds[canonical][receiptKey];
    const reads = [];
    const harness = createHarness({
        narratorMode: true, parentMetadata: { world_info: 'Parent Book' }, worlds,
        loadWorldInfo: async (name, _state, books) => {
            reads.push(name);
            if (name === 'Replacement Book') {
                books.get(canonical)[receiptKey] = receipt;
                metadata.STMemoryBooks.narratorMode.members = [];
            }
            return books.get(name);
        },
    });
    harness.switchChat('Old Branch', metadata);
    const marker = structuredClone(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY]);

    await harness.controller.handleChatChanged('Old Branch');

    assert.deepEqual(reads, [canonical, cast, 'Replacement Book', canonical]);
    assert.deepEqual(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY], marker);
    assert.deepEqual(harness.books.get(canonical)[receiptKey], receipt);
    assert.equal(harness.books.size, 3);
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.notifications.at(-1).message, restoreRollbackBindingsMessage);
});


test('a mapped but unreadable inactive copy defers rollback without changing the selection', async () => {
    const { canonical, cast, metadata, worlds } = narratorRollbackFixture();
    metadata.world_info = cast;
    metadata.STMemoryBooks.narratorMode.members = [];
    const harness = createHarness({
        narratorMode: true, parentMetadata: { world_info: 'Parent Book' }, worlds,
        loadWorldInfo: async () => { throw new Error('Storage read failed'); },
    });
    harness.switchChat('Old Branch', metadata);
    const selectionBefore = structuredClone(metadata);
    await harness.controller.handleChatChanged('Old Branch');
    assert.deepEqual(metadata, selectionBefore);
    assert.deepEqual(Object.fromEntries(harness.books), worlds);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.notifications.at(-1)?.level, 'warning');
    assert.match(harness.notifications.at(-1)?.message, new RegExp(canonical));
});

test('an inactive copy with another child’s plan allows an otherwise verified subset to resume', async () => {
    const { cast, metadata, worlds } = narratorRollbackFixture('Different Branch');
    metadata.world_info = cast;
    metadata.STMemoryBooks.narratorMode.members = [];
    const harness = createHarness({
        narratorMode: true, parentMetadata: { world_info: 'Parent Book' }, worlds,
    });
    harness.switchChat('Old Branch', metadata);
    await harness.controller.handleChatChanged('Old Branch');
    assert.deepEqual(Object.fromEntries(harness.books), worlds);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.childReadyCount, 1);
    assert.equal(harness.notifications.length, 0);
});

test('an omitted-copy lookup suppresses duplicate events and rejects a changed selection', async () => {
    const { canonical, cast, metadata, worlds } = narratorRollbackFixture('Different Branch');
    metadata.world_info = cast;
    metadata.STMemoryBooks.narratorMode.members = [];
    const blocker = Promise.withResolvers();
    const reads = [];
    const harness = createHarness({
        narratorMode: true, parentMetadata: { world_info: 'Parent Book' }, worlds,
        loadWorldInfo: async (name, _state, books) => {
            reads.push(name);
            await blocker.promise;
            return books.get(name);
        },
    });
    harness.switchChat('Old Branch', metadata);
    const first = harness.controller.handleChatChanged('Old Branch');
    try {
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(reads, [canonical]);
        assert.equal(await harness.controller.handleChatChanged('Old Branch'), false);
        assert.deepEqual(reads, [canonical]);
        metadata.world_info = canonical;
        metadata.STMemoryBooks.narratorMode.members = [{ id: 'alice', lorebookName: cast }];
    } finally {
        blocker.resolve();
        await first;
    }
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.metadataSaveCount, 0);
    assert.deepEqual(Object.fromEntries(harness.books), worlds);
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(harness.childReadyCount, 1);
});

test('rechecks an owned branch while copying is enabled and automatic rollback is off', async () => {
    const sourceBook = { entries: { 1: { STMB_chatId: 'Old Branch' } } };
    const marker = {
        version: BRANCH_LOREBOOK_METADATA_VERSION,
        status: 'skipped',
        reason: 'already-owned',
        branchChatId: 'Old Branch',
        parentChatId: 'Parent',
        parentBindingChecked: true,
        checkedBindingSignature: JSON.stringify(['Parent', ['Own Book']]),
        mappings: [],
    };
    const metadata = {
        main_chat: 'Parent',
        world_info: 'Own Book',
        STMemoryBooks: { [BRANCH_LOREBOOK_METADATA_KEY]: marker },
    };
    let parentBook = 'Parent Book';
    let parentReads = 0;
    const harness = createHarness({
        autoRollback: false,
        parentMetadata: { world_info: parentBook },
        worlds: { 'Own Book': sourceBook },
        saveMetadata: (_state, attempt) => attempt > 1,
        loadChatMetadata: async () => {
            parentReads++;
            return { world_info: parentBook };
        },
    });
    harness.switchChat('Old Branch', metadata);

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(parentReads, 1);
    assert.equal(metadata.world_info, 'Own Book');
    assert.deepEqual(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY], marker);
    assert.equal(harness.metadataSaveCount, 0);

    parentBook = 'Own Book';
    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(parentReads, 2);
    assert.equal(metadata.world_info, 'Own Book');
    assert.equal(harness.controller.hasVerifiedCopies('Old Branch'), false);
    assert.deepEqual(harness.worldSaves, ['Own Book Branch 1']);

    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(parentReads, 3);
    assert.deepEqual(harness.worldSaves, ['Own Book Branch 1']);
    assert.equal(metadata.world_info, 'Own Book Branch 1');
    assert.equal(harness.controller.hasVerifiedCopies('Old Branch'), true);
    assert.deepEqual(harness.books.get('Own Book'), sourceBook);
    assert.equal(harness.metadataSaveCount, 2);
    assert.equal(harness.childReadyCount, 0);
});


test('a matching plan found in a refreshed source stops copying before either book changes', async () => {
    const { canonical, metadata, worlds, receiptKey, receipt } = narratorRollbackFixture();
    worlds[canonical] = { entries: { 1: { STMB_chatId: 'Old Branch' } } };
    worlds['Replacement Book'].entries[2] = { STMB_chatId: 'Old Branch' };
    let refreshed = false;
    const harness = createHarness({
        narratorMode: true,
        parentMetadata: { world_info: canonical },
        worlds,
        reloadWorldInfo: async (name, _previous, books) => {
            if (name === canonical) {
                books.get(name)[receiptKey] = receipt;
                refreshed = true;
            }
            return structuredClone(books.get(name));
        },
    });
    harness.switchChat('Old Branch', metadata);
    const selectionBefore = structuredClone(metadata);

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(refreshed, true);
    assert.deepEqual(metadata, selectionBefore);
    assert.equal(harness.books.size, 3);
    assert.deepEqual(harness.books.get(canonical)[receiptKey], receipt);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.notifications.at(-1).message, restoreRollbackBindingsMessage);
});

test('a rollback plan for a different branch does not prevent normal copying', async () => {
    const { canonical, metadata, worlds } = narratorRollbackFixture('Different Branch');
    const harness = createHarness({
        narratorMode: true, parentMetadata: { world_info: 'Parent Book' }, worlds,
    });
    harness.switchChat('Old Branch', metadata);

    await harness.controller.handleChatChanged('Old Branch');

    assert.notEqual(metadata.world_info, canonical);
    assert.equal(harness.controller.hasVerifiedCopies('Old Branch'), true);
    assert.equal(harness.childReadyCount, 1);
    assert.equal(harness.metadataSaveCount, 1);
    assert.equal(harness.notifications.some(({ level }) => level === 'warning'), false);
});


test('keeps a new manual selection made while checking the parent', async () => {
    const metadata = { main_chat: 'Parent', STMemoryBooks: { manualLorebook: 'Own Book' } };
    let changeSelection = false;
    const harness = createHarness({
        manualMode: true,
        parentMetadata: { STMemoryBooks: { manualLorebook: 'Parent Book' } },
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } }, 'New Manual Book': { entries: {} } },
        loadChatMetadata: async () => {
            if (!changeSelection) return { STMemoryBooks: { manualLorebook: 'Parent Book' } };
            metadata.STMemoryBooks.manualLorebook = 'New Manual Book';
            return { STMemoryBooks: { manualLorebook: 'Own Book' } };
        },
    });
    harness.switchChat('Old Branch', metadata);
    await harness.controller.handleChatChanged('Old Branch');

    changeSelection = true;
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(metadata.STMemoryBooks.manualLorebook, 'New Manual Book');
    assert.equal(harness.books.size, 2);
    assert.equal(harness.metadataSaveCount, 1);
});

test('does not clear a new manual selection if copying the previously selected book fails', async () => {
    const metadata = { main_chat: 'Parent', STMemoryBooks: { manualLorebook: 'Own Book' } };
    let parentBook = 'Parent Book';
    let failCopyLoad = false;
    const harness = createHarness({
        manualMode: true,
        parentMetadata: { STMemoryBooks: { manualLorebook: parentBook } },
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } }, 'New Manual Book': { entries: {} } },
        loadChatMetadata: async () => ({ STMemoryBooks: { manualLorebook: parentBook } }),
        loadWorldInfo: async (name, _state, books) => {
            if (!failCopyLoad) return books.get(name);
            metadata.STMemoryBooks.manualLorebook = 'New Manual Book';
            throw new Error('The previous Memory Book became unavailable');
        },
    });
    harness.switchChat('Old Branch', metadata);
    await harness.controller.handleChatChanged('Old Branch');

    parentBook = 'Own Book';
    failCopyLoad = true;
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(metadata.STMemoryBooks.manualLorebook, 'New Manual Book');
    assert.equal(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'skipped');
    assert.equal(harness.books.size, 2);
    assert.equal(harness.metadataSaveCount, 1);
    assert.equal(harness.childReadyCount, 0);
});

test('stops a recheck when another chat becomes active', async () => {
    const metadata = { world_info: 'Own Book', main_chat: 'Parent' };
    const otherMetadata = { world_info: 'Other Book' };
    let switchDuringCheck = false;
    const harness = createHarness({
        parentMetadata: { world_info: 'Parent Book' },
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
        loadChatMetadata: async () => {
            if (!switchDuringCheck) return { world_info: 'Parent Book' };
            harness.switchChat('Another Chat', otherMetadata);
            return { world_info: 'Own Book' };
        },
    });
    harness.switchChat('Old Branch', metadata);
    await harness.controller.handleChatChanged('Old Branch');

    switchDuringCheck = true;
    await harness.controller.handleChatChanged('Old Branch');
    assert.deepEqual(harness.state.metadata, otherMetadata);
    assert.equal(metadata.world_info, 'Own Book');
    assert.equal(harness.books.size, 1);
    assert.equal(harness.metadataSaveCount, 1);
    assert.equal(harness.childReadyCount, 0);
});

test('still copies an inherited book when an existing child chat is first opened', async () => {
    const harness = createHarness({
        parentMetadata: { world_info: 'Parent Book' },
        worlds: {
            'Parent Book': { entries: { 1: { uid: 1, STMB_chatId: 'Parent', content: 'Parent past' } } },
        },
    });
    harness.switchChat('Checkpoint #1', { world_info: 'Parent Book', main_chat: 'Parent' });

    await harness.controller.handleChatChanged('Checkpoint #1');

    assert.equal(harness.state.metadata.world_info, 'Parent Book Branch 1');
    assert.equal(harness.books.get('Parent Book Branch 1').entries[1].STMB_chatId, 'Checkpoint #1');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'completed');
});

test('still copies a book the child shares with its parent', async () => {
    const harness = createHarness({
        parentMetadata: { world_info: 'Shared Book' },
        worlds: {
            'Shared Book': { entries: {
                1: { uid: 1, STMB_chatId: 'Parent', content: 'Parent past' },
                2: { uid: 2, STMB_chatId: 'Old Branch', content: 'Child past' },
            } },
        },
    });
    harness.switchChat('Old Branch', { world_info: 'Shared Book', main_chat: 'Parent' });

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(harness.state.metadata.world_info, 'Shared Book Branch 1');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'completed');
    assert.equal(harness.books.get('Shared Book').entries[1].STMB_chatId, 'Parent');
});

for (const previouslySkipped of [false, true]) {
    const label = previouslySkipped ? 'after an earlier unchecked skip' : 'on first open';
    test(`copies a shared book with only child-stamped entries ${label}`, async () => {
        const original = { entries: { 1: { uid: 1, STMB_chatId: 'Old Branch', content: 'Child past' } } };
        const harness = createHarness({
            parentMetadata: { world_info: 'Shared Book' },
            worlds: { 'Shared Book': original },
        });
        harness.switchChat('Unrelated');
        await harness.controller.handleChatChanged('Unrelated');
        const metadata = { world_info: 'Shared Book', main_chat: 'Parent' };
        if (previouslySkipped) {
            metadata.STMemoryBooks = { [BRANCH_LOREBOOK_METADATA_KEY]: {
                version: 1, status: 'skipped', reason: 'already-owned', branchChatId: 'Old Branch', parentChatId: 'Parent',
            } };
        }
        harness.switchChat('Old Branch', metadata);

        await harness.controller.handleChatChanged('Old Branch');

        assert.equal(harness.state.metadata.world_info, 'Shared Book Branch 1');
        assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'completed');
        assert.deepEqual(harness.books.get('Shared Book'), original);
        assert.equal(harness.childReadyCount, 1);
    });
}

test('checks the parent manual bindings when the child uses the same book in chat-bound mode', async () => {
    const harness = createHarness({
        parentMetadata: { STMemoryBooks: { manualLorebook: 'Shared Book' } },
        worlds: { 'Shared Book': { entries: { 1: { STMB_sidePromptHistory: { chatId: 'Old Branch' } } } } },
    });
    harness.switchChat('Old Branch', { world_info: 'Shared Book', main_chat: 'Parent' });

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(harness.state.metadata.world_info, 'Shared Book Branch 1');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'completed');
});

test('copies instead of recording ownership when the parent binding cannot be checked', async () => {
    const harness = createHarness({
        parentMetadata: {},
        worlds: { 'Unknown Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
        loadChatMetadata: async () => { throw new Error('Parent read failed'); },
    });
    harness.switchChat('Old Branch', { world_info: 'Unknown Book', main_chat: 'Parent' });

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(harness.state.metadata.world_info, 'Unknown Book Branch 1');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'completed');
});

test('does not copy or restore bindings after switching chats during the parent check', async () => {
    const harness = createHarness({
        parentMetadata: { world_info: 'Parent Book' },
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
        loadChatMetadata: async () => {
            harness.switchChat('Unrelated', { world_info: 'Unrelated Book' });
            return { world_info: 'Parent Book' };
        },
    });
    const childMetadata = { world_info: 'Own Book', main_chat: 'Parent' };
    harness.switchChat('Old Branch', childMetadata);

    await harness.controller.handleChatChanged('Old Branch');

    assert.deepEqual(harness.state.metadata, { world_info: 'Unrelated Book' });
    assert.deepEqual(childMetadata, { world_info: 'Own Book', main_chat: 'Parent' });
    assert.equal(harness.books.size, 1);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.childReadyCount, 0);
});

for (const stage of ['resolving the first book', 'checking the parent', 'refreshing copies', 'loading a missing book']) {
    test(`keeps a new manual selection made while ${stage} on the first branch open`, async () => {
        const metadata = { main_chat: 'Parent', STMemoryBooks: { manualLorebook: 'Own Book' } };
        const original = { entries: { 1: { uid: 1, STMB_chatId: 'Old Branch' } } };
        const parentBook = stage === 'refreshing copies' ? 'Own Book' : 'Parent Book';
        const harness = createHarness({
            manualMode: true,
            parentMetadata: { STMemoryBooks: { manualLorebook: parentBook } },
            worlds: { 'Own Book': original, 'New Manual Book': { entries: {} } },
            getEffectiveLorebookName: async () => {
                if (stage === 'resolving the first book') metadata.STMemoryBooks.manualLorebook = 'New Manual Book';
                return 'Own Book';
            },
            loadChatMetadata: async () => {
                if (stage === 'checking the parent') metadata.STMemoryBooks.manualLorebook = 'New Manual Book';
                return { STMemoryBooks: { manualLorebook: parentBook } };
            },
            loadWorldInfo: async (name, _state, books) => {
                if (stage === 'loading a missing book') {
                    metadata.STMemoryBooks.manualLorebook = 'New Manual Book';
                    throw new Error('The original book is unavailable');
                }
                return books.get(name);
            },
            updateWorldInfoList: async () => {
                if (stage === 'refreshing copies') metadata.STMemoryBooks.manualLorebook = 'New Manual Book';
            },
        });
        harness.switchChat('Old Branch', metadata);

        await harness.controller.handleChatChanged('Old Branch');

        assert.equal(metadata.STMemoryBooks.manualLorebook, 'New Manual Book');
        assert.equal(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY], undefined);
        assert.deepEqual(harness.books.get('Own Book'), original);
        assert.equal(harness.metadataSaveCount, 0);
        assert.equal(harness.childReadyCount, 0);
        assert.equal(harness.books.has('Own Book Branch 1'), stage === 'refreshing copies');
    });
}

for (const changedSelection of [false, true]) {
    const behavior = changedSelection ? 'preserves a newer selection' : 'preserves the existing binding';
    test(`a failed initial skip save ${behavior}`, async () => {
        const metadata = { main_chat: 'Parent', STMemoryBooks: { manualLorebook: 'Own Book' } };
        const harness = createHarness({
            manualMode: true,
            parentMetadata: { STMemoryBooks: { manualLorebook: 'Parent Book' } },
            worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } }, 'New Manual Book': { entries: {} } },
            saveMetadata: async (_state, count) => {
                if (count !== 1) return;
                if (changedSelection) metadata.STMemoryBooks.manualLorebook = 'New Manual Book';
                throw new Error('Could not save the ownership skip');
            },
        });
        harness.switchChat('Old Branch', metadata);

        await harness.controller.handleChatChanged('Old Branch');

        assert.equal(metadata.STMemoryBooks.manualLorebook, changedSelection ? 'New Manual Book' : 'Own Book');
        assert.equal(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY], undefined);
        assert.equal(harness.metadataSaveCount, 1);
        assert.equal(harness.books.size, 2);
        assert.equal(harness.childReadyCount, 0);
        if (!changedSelection) {
            await harness.controller.handleChatChanged('Old Branch');
            assert.equal(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY]?.reason, 'already-owned');
            assert.equal(harness.metadataSaveCount, 2);
        }
    });
}

test('copies the saved source edit made while a shared-parent lookup was pending', async () => {
    const shared = { entries: { 1: { STMB_chatId: 'Old Branch', content: 'Old content' } } };
    const harness = createHarness({
        parentMetadata: { world_info: 'Own Book' },
        worlds: { 'Own Book': shared },
        loadChatMetadata: async () => {
            harness.books.set('Own Book', { entries: { 1: { STMB_chatId: 'Old Branch', content: 'Edited content' } } });
            return { world_info: 'Own Book' };
        },
    });
    harness.switchChat('Old Branch', { main_chat: 'Parent', world_info: 'Own Book' });

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(harness.state.metadata.world_info, 'Own Book Branch 1');
    assert.equal(harness.books.get('Own Book Branch 1').entries[1].content, 'Edited content');
    assert.equal(harness.books.get('Own Book').entries[1].content, 'Edited content');
});

test('checks ownership again when a parent-stamped entry is saved during the lookup', async () => {
    const harness = createHarness({
        parentMetadata: {},
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
        loadChatMetadata: async () => {
            harness.books.get('Own Book').entries[2] = { STMB_chatId: 'Parent', content: 'New' };
            return {};
        },
    });
    harness.switchChat('Old Branch', { main_chat: 'Parent', world_info: 'Own Book' });

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(harness.state.metadata.world_info, 'Own Book Branch 1');
    assert.equal(harness.books.get('Own Book Branch 1').entries[2].content, 'New');
    assert.equal(harness.books.get('Own Book').entries[2].STMB_chatId, 'Parent');
});

test('defers a conflicting group metadata save until the local parent record matches', async () => {
    let agreesWithStorage = false;
    const child = { main_chat: 'Parent', world_info: 'Own Book' };
    const harness = createHarness({
        parentMetadata: { world_info: 'Own Book' },
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
        canSaveBranchBindings: parent => {
            assert.equal(parent.metadata.world_info, 'Own Book');
            return agreesWithStorage;
        },
    });
    harness.switchChat('Old Branch', child);

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.books.size, 1);
    assert.equal(child.world_info, 'Own Book');
    agreesWithStorage = true;
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(child.world_info, 'Own Book Branch 1');
});

for (const sharedBook of [false, true]) {
    test(`reads the group parent again before saving a ${sharedBook ? 'copy binding' : 'skip marker'}`, async () => {
        const originalParentBook = sharedBook ? 'Own Book' : 'Parent Book';
        let parentBook = originalParentBook;
        const child = { main_chat: 'Parent', world_info: 'Own Book' };
        const harness = createHarness({
            parentMetadata: {},
            worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
            loadChatMetadata: async () => ({ world_info: parentBook }),
            canSaveBranchBindings: parent => parent.metadata.world_info === originalParentBook,
            requiresFreshParentForSave: () => true,
            reloadWorldInfo: async (name, _original, books) => {
                if (!sharedBook) parentBook = 'New Parent Binding';
                return books.get(name);
            },
            updateWorldInfoList: async () => { parentBook = 'New Parent Binding'; },
        });
        harness.switchChat('Old Branch', child);

        await harness.controller.handleChatChanged('Old Branch');

        assert.equal(child.world_info, 'Own Book');
        assert.equal(child.STMemoryBooks, undefined);
        assert.equal(harness.metadataSaveCount, 0);
        assert.equal(harness.childReadyCount, 0);
    });
}

test('a rejected copy binding save never leaves a rollback-ready marker when the group parent then changes', async () => {
    let parentBook = 'Own Book';
    const harness = createHarness({
        parentMetadata: {},
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
        loadChatMetadata: async () => ({ world_info: parentBook }),
        canSaveBranchBindings: parent => parent.metadata.world_info === 'Own Book',
        requiresFreshParentForSave: () => true,
        saveMetadata: async () => {
            parentBook = 'New Parent Binding';
            throw new Error('Metadata save rejected');
        },
    });
    harness.switchChat('Old Branch', { main_chat: 'Parent', world_info: 'Own Book' });

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(harness.state.metadata.world_info, 'Own Book');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY], undefined);
    assert.equal(harness.metadataSaveCount, 1);
    assert.equal(harness.childReadyCount, 0);
});

test('a silently unpersisted copy binding blocks rollback and reuses the verified book on retry', async () => {
    const branch = 'Old Branch';
    const source = { entries: { 1: { STMB_chatId: 'Parent', content: 'History' } } };
    const harness = createHarness({
        parentMetadata: { world_info: 'Own Book' },
        worlds: { 'Own Book': source },
        saveMetadata: async (_state, count) => {
            assert.equal(harness.controller.hasVerifiedCopies(branch), false);
            return count !== 1;
        },
    });
    harness.switchChat(branch, { main_chat: 'Parent', world_info: 'Own Book' });

    await harness.controller.handleChatChanged(branch);
    assert.equal(harness.state.metadata.world_info, 'Own Book');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY], undefined);
    assert.equal(harness.controller.hasVerifiedCopies(branch), false);
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.notifications.some(({ level }) => level === 'success'), false);
    assert.deepEqual(harness.worldSaves, ['Own Book Branch 1']);

    await harness.controller.handleChatChanged(branch);
    assert.equal(harness.storedChildren.get(branch).world_info, 'Own Book Branch 1');
    assert.equal(harness.controller.hasVerifiedCopies(branch), true);
    assert.equal(harness.childReadyCount, 1);
    assert.deepEqual(harness.worldSaves, ['Own Book Branch 1']);
});

test('a readback failure keeps a newer binding and cancels reuse of the old selection', async () => {
    const branch = 'Old Branch';
    const worldInfo = { entries: { 1: { STMB_chatId: 'Parent' } } };
    const harness = createHarness({
        parentMetadata: {},
        worlds: { 'Own Book': worldInfo, 'Picked Book': worldInfo },
        loadChildMetadata: () => {
            harness.state.metadata.world_info = 'Picked Book';
            throw new Error('Chat readback unavailable');
        },
    });
    harness.switchChat(branch, { main_chat: 'Parent', world_info: 'Own Book' });
    await harness.controller.handleChatChanged(branch);
    assert.equal(harness.state.metadata.world_info, 'Picked Book');
    assert.equal(harness.controller.hasVerifiedCopies(branch), false);
    assert.equal(harness.childReadyCount, 0);
    assert.deepEqual(harness.worldSaves, ['Own Book Branch 1']);
});

test('an edit saved during the final legacy parent read is included in the copy instead of keeping an ownership skip', async () => {
    let parentReads = 0;
    const harness = createHarness({
        parentMetadata: { world_info: 'Parent Book' },
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
        requiresFreshParentForSave: () => true,
        loadChatMetadata: async () => {
            if (++parentReads === 2) {
                harness.books.get('Own Book').entries[2] = { STMB_chatId: 'Parent', content: 'New parent memory' };
            }
            return { world_info: 'Parent Book' };
        },
    });
    harness.switchChat('Old Branch', { main_chat: 'Parent', world_info: 'Own Book' });
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(harness.state.metadata.world_info, 'Own Book Branch 1');
    assert.equal(harness.books.get('Own Book Branch 1').entries[2].content, 'New parent memory');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'completed');
});

test('an occupied copy filename missing from the local list is never overwritten', async () => {
    const edited = { entries: { 1: { content: 'Already edited' } } };
    const harness = createHarness({
        parentMetadata: { world_info: 'Own Book' },
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Parent' } } }, 'Own Book Branch 1': edited },
        getWorldNames: () => ['Own Book'],
    });
    harness.switchChat('Old Branch', { main_chat: 'Parent', world_info: 'Own Book' });
    await harness.controller.handleChatChanged('Old Branch');
    assert.deepEqual(harness.books.get('Own Book Branch 1'), edited);
    assert.deepEqual(harness.worldSaves, []);
    assert.equal(harness.metadataSaveCount, 0);
});

test('a proposed copy cannot replace a draft still in the tab after deletion from storage', async () => {
    const source = { entries: { 1: { STMB_chatId: 'Parent' } } };
    const fixture = createBranchStorageFixture({
        cachedBook: { entries: { 1: { content: 'Local draft' } } },
        cachedName: 'Own Book Branch 1', storedBook: { entries: {} }, bookListing: ['Own Book'],
    });
    const harness = createHarness({
        parentMetadata: { world_info: 'Own Book' }, worlds: { 'Own Book': source },
        loadWorldInfo: name => name === 'Own Book' ? source : fixture.readBranchSourceBook(name),
    });
    harness.switchChat('Old Branch', { main_chat: 'Parent', world_info: 'Own Book' });
    await harness.controller.handleChatChanged('Old Branch');
    assert.deepEqual(harness.worldSaves, []);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.state.metadata.world_info, 'Own Book');
});

test('a partial copy retry leaves a newly occupied filename alone', async () => {
    const source = { entries: { 1: { STMB_chatId: 'Parent' } } };
    const edited = { entries: { 1: { content: 'Other book' } } };
    let partial = true;
    const harness = createHarness({
        manualMode: true, isGroup: true,
        parentMetadata: { STMemoryBooks: { manualLorebook: 'Primary', manualCharacterLorebooks: { member: 'Companion' } } },
        worlds: { Primary: source, Companion: source },
        saveWorldInfo: async name => !(partial && name === 'Companion Branch 1'),
    });
    harness.setBranch();
    const branch = harness.state.chatId;
    await harness.controller.handleChatChanged(branch);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.books.has('Primary Branch 1'), true);
    assert.equal(harness.books.has('Companion Branch 1'), false);

    harness.books.set('Companion Branch 1', edited);
    partial = false;
    await harness.controller.handleChatChanged(branch);
    assert.deepEqual(harness.books.get('Companion Branch 1'), edited);
    assert.equal(harness.state.metadata.STMemoryBooks.manualLorebook, 'Primary Branch 2');
    assert.equal(harness.state.metadata.STMemoryBooks.manualCharacterLorebooks.member, 'Companion Branch 2');
    assert.deepEqual(harness.worldSaves, ['Primary Branch 1', 'Companion Branch 1', 'Primary Branch 2', 'Companion Branch 2']);
});

for (const path of ['parent-owned source', 'missing source', 'no binding']) {
    test(`blocks a stale legacy group metadata write for a ${path} and can retry`, async () => {
        let stale = true;
        let parentReads = 0;
        const bookName = path === 'no binding' ? undefined : 'Source';
        const harness = createHarness({
            parentMetadata: {},
            worlds: path === 'parent-owned source' ? { Source: { entries: { 1: { STMB_chatId: 'Parent' } } } } : {},
            loadChatMetadata: async () => {
                parentReads++;
                return { world_info: stale ? 'Updated Parent Book' : 'Cached Parent Book' };
            },
            canSaveBranchBindings: parent => parent?.metadata?.world_info === 'Cached Parent Book',
            requiresFreshParentForSave: () => true,
            isGroup: true,
            autoRollback: false,
        });
        harness.setBranch({ world_info: bookName });
        const childOnDisk = structuredClone(harness.state.metadata);
        await harness.controller.handleChatChanged('Parent - Branch #1');
        assert.equal(harness.metadataSaveCount, 0);
        assert.equal(parentReads, 1);
        if (path === 'parent-owned source') {
            // Retrying a known stale group must not allocate another unused copy.
            await harness.controller.handleChatChanged('Parent - Branch #1');
            assert.deepEqual([...harness.books.keys()], ['Source']);
            assert.equal(harness.metadataSaveCount, 0);
            assert.equal(harness.childReadyCount, 0);
        }

        stale = false;
        harness.switchChat('Unrelated Chat');
        await harness.controller.handleChatChanged('Unrelated Chat');
        harness.switchChat('Parent - Branch #1', childOnDisk, true);
        await harness.controller.handleChatChanged('Parent - Branch #1');
        assert.equal(harness.metadataSaveCount, 1);
        assert.equal(parentReads, path === 'parent-owned source' ? 4 : 2);
        if (path === 'parent-owned source') {
            assert.deepEqual([...harness.books.keys()], ['Source', 'Source Branch 1']);
            assert.equal(harness.state.metadata.world_info, 'Source Branch 1');
        }
        const expected = path === 'parent-owned source' ? 'completed' : path === 'missing source' ? 'failed' : 'skipped';
        assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, expected);
    });
}

test('silent skip save failure keeps the restored binding and the prior stored marker retryable', async () => {
    const metadata = { world_info: 'Own Book', main_chat: 'Parent' };
    const harness = createHarness({
        parentMetadata: {},
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
        loadWorldInfo: async (name, _state, books) => harness.metadataSaveCount ? books.get(name) : null,
        saveMetadata: async (_state, count) => count !== 2,
    });
    harness.switchChat('Old Branch', metadata);
    await harness.controller.handleChatChanged('Old Branch');
    const prior = structuredClone(harness.storedChildren.get('Old Branch'));
    assert.equal(prior.world_info, undefined);
    assert.equal(prior.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'failed');

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(metadata.world_info, 'Own Book');
    assert.equal(metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'failed');
    assert.deepEqual(harness.storedChildren.get('Old Branch'), prior);
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.notifications.some(({ message }) => /Failed to save settings/.test(message)), true);

    harness.switchChat('Old Branch', prior);
    await harness.controller.handleChatChanged('Old Branch');
    const stored = harness.storedChildren.get('Old Branch');
    assert.equal(stored.world_info, 'Own Book');
    assert.equal(stored.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].reason, 'already-owned');
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.books.size, 1);
});

test('an unconfirmed initial owned skip can retry even when child rollback is off', async () => {
    const harness = createHarness({
        parentMetadata: {},
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Parent - Branch #1' } } } },
        saveMetadata: async (_state, count) => count !== 1,
        autoRollback: false,
    });
    harness.setBranch({ world_info: 'Own Book' });

    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY], undefined);
    await harness.controller.handleChatChanged('Parent - Branch #1');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].reason, 'already-owned');
    assert.equal(harness.books.size, 1);
    assert.equal(harness.childReadyCount, 0);
});

test('a stored ownership marker alone cannot confirm an owned skip with the wrong binding', async () => {
    const harness = createHarness({
        parentMetadata: {},
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Old Branch' } } } },
        loadChildMetadata: child => ({ ...child, world_info: 'Different Book' }),
    });
    harness.switchChat('Old Branch', { main_chat: 'Parent', world_info: 'Own Book' });

    await harness.controller.handleChatChanged('Old Branch');

    assert.equal(harness.state.metadata.world_info, 'Own Book');
    assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY], undefined);
    assert.equal(harness.childReadyCount, 0);
});

function createBranchStorageFixture({
    localGroups = [], groupsOnDisk = localGroups, chatHeader = null, cachedBook, storedBook, response,
    cachedName = 'Own Book',
    chatRef = { type: 'group', groupId: '4', chatId: 'Child' },
    getSessionStorage = () => undefined,
    listStatus = 200, bookListing = ['Own Book'], settingsListing = bookListing,
} = {}) {
    const calls = [];
    const src = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
    const start = src.indexOf('async function readBranchStorageJson(');
    const end = src.indexOf('function getBranchLorebookController(', start);
    const progress = readFileSync(new URL('./stmbProgress.js', import.meta.url), 'utf8');
    const readJson = progress.slice(progress.indexOf('async function readJson('), progress.indexOf('async function persist('));
    const readChat = progress.slice(progress.indexOf('async function readChat('), progress.indexOf('function changed('));
    const listBook = src.slice(src.indexOf('async function hasStoredChildRollbackBook('), src.indexOf('async function readStoredChildRollbackBook('));
    const controller = runInNewContext(
        readJson + readChat + '\nconst readStoredChat = readChat;\n'
        + listBook + src.slice(start, end)
        + '\n({ loadStoredBranchChatRecord, canSaveBranchBindings, readBranchSourceBook, accessBranchRetryInTab });',
        {
            AbortController, clearTimeout, setTimeout, PROGRESS_TIMEOUT_MS: 15,
            fingerprintRegenerationValue, getGroupChatMetadata,
            getStringHash: (value, seed = 0) => createHash('sha256').update(`${seed}:${value}`).digest().readUIntBE(0, 6),
            get sessionStorage() { return getSessionStorage(); },
            getCurrentStmbChatRef: () => chatRef,
            getContext: () => ({ groups: localGroups }),
            getRequestHeaders: () => ({}),
            worldInfoCache: new Map(cachedBook ? [[cachedName, cachedBook]] : []),
            fetch: async (url, request) => {
                calls.push([url, request.method]);
                if (url === '/api/chats/group/get') {
                    assert.deepEqual(JSON.parse(request.body), { id: 'Parent', with_metadata: true });
                    return { ok: true, json: async () => [{ chat_metadata: chatHeader }] };
                }
                if (response) return response(request, url);
                if (url === '/api/worldinfo/list') {
                    return {
                        ok: listStatus === 200, status: listStatus,
                        json: async () => bookListing?.map(file_id => ({ file_id })),
                    };
                }
                if (url === '/api/settings/get') {
                    return { ok: true, json: async () => ({ world_names: settingsListing }) };
                }
                return { ok: true, json: async () => url === '/api/groups/all' ? groupsOnDisk : storedBook };
            },
        },
    );
    // This fixture emulates the server response for one named source. Other
    // books, including newly saved copies, live in the harness's storage.
    const loadWorldInfo = (name, _state, books) => name === 'Own Book'
        ? controller.readBranchSourceBook(name)
        : structuredClone(books.get(name));
    return { ...controller, calls, loadWorldInfo };
}

test('loads the fresh legacy group parent and a child readback without reading their messages', async () => {
    const localGroups = [{
        id: 4, chat_id: 'Child', chat_metadata: {}, past_metadata: { Parent: { world_info: 'Previous Book' } },
    }];
    const savedParent = { world_info: 'Own Book' };
    const savedChild = { world_info: 'Child Book' };
    const fixture = createBranchStorageFixture({
        localGroups, groupsOnDisk: [{ id: '4', chat_id: 'Parent', chat_metadata: savedParent, past_metadata: { Child: savedChild } }],
    });
    const parent = await fixture.loadStoredBranchChatRecord('Parent');
    assert.deepEqual(parent.metadata, savedParent);
    assert.equal(fixture.canSaveBranchBindings(parent), false);
    assert.deepEqual((await fixture.loadStoredBranchChatRecord('Child')).metadata, savedChild);
    const harness = createHarness({ parentMetadata: {}, loadChatRecord: fixture.loadStoredBranchChatRecord });
    assert.equal(await harness.controller.verifyParentIsolation('Parent', ['Own Book']), false);
    assert.deepEqual(fixture.calls, Array.from({ length: 3 }, () => ['/api/groups/all', 'POST']));
});

test('blocks every branch write when a third legacy chat changed and the parent stayed the same', async () => {
    const parent = { world_info: 'Parent Book' };
    const local = {
        id: 4, name: 'Group', chat_id: 'Child', chats: ['Parent', 'Child', 'Third'],
        chat_metadata: { world_info: 'Own Book' },
        past_metadata: { Parent: parent, Third: { world_info: 'Old Third Book' } },
    };
    const stored = structuredClone(local);
    stored.past_metadata.Third.world_info = 'New Third Book';
    const fixture = createBranchStorageFixture({ localGroups: [local], groupsOnDisk: [stored] });
    const harness = createHarness({
        parentMetadata: {},
        worlds: { 'Own Book': { entries: { 1: { STMB_chatId: 'Child' } } } },
        loadChatRecord: fixture.loadStoredBranchChatRecord,
        canSaveBranchBindings: fixture.canSaveBranchBindings,
        requiresFreshParentForSave: () => true,
    });
    const child = { main_chat: 'Parent', world_info: 'Own Book' };
    harness.switchChat('Child', child, true);
    await harness.controller.handleChatChanged('Child');
    assert.equal(harness.metadataSaveCount, 0);
    assert.deepEqual(child, { main_chat: 'Parent', world_info: 'Own Book' });
    assert.equal(harness.books.size, 1);
    assert.equal(harness.childReadyCount, 0);
    assert.deepEqual(fixture.calls, [['/api/groups/all', 'POST']]);

    local.past_metadata.Third = structuredClone(stored.past_metadata.Third);
    await harness.controller.handleChatChanged('Child');
    assert.equal(harness.metadataSaveCount, 1);
    assert.equal(child.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].reason, 'already-owned');
    assert.equal(stored.past_metadata.Third.world_info, 'New Third Book');
});

test('checks the active chat, its saved backup and all other legacy group fields separately', async () => {
    const parent = { world_info: 'Parent Book' };
    const third = { world_info: 'Third Book' };
    const chatRef = { type: 'group', groupId: '4', chatId: 'Child' };
    const local = {
        id: '4', name: 'Group', chat_id: 'Child', chats: ['10', 'Parent', 'Child', 'Third'],
        disabled_members: [], date_added: 2, create_date: 'tab', date_last_chat: 500, chat_size: 20,
        chat_metadata: { world_info: 'Child Book', memo: 'Current note' },
        past_metadata: { Parent: parent, Third: third, Child: { world_info: 'Earlier Child Book' }, 10: {} },
    };
    const stored = {
        id: 4, name: 'Group', chat_id: 'Child', chats: [10, 'Parent', 'Child', 'Third'],
        date_added: 1, create_date: 'saved', date_last_chat: 400, chat_size: 10,
        chat_metadata: structuredClone(local.chat_metadata),
        past_metadata: structuredClone(local.past_metadata),
    };
    const fixture = createBranchStorageFixture({ localGroups: [local], groupsOnDisk: [stored], chatRef });
    const record = await fixture.loadStoredBranchChatRecord('Parent');
    assert.equal(fixture.canSaveBranchBindings(record), true);
    stored.chat_metadata.memo = 'Note from another tab';
    assert.equal(fixture.canSaveBranchBindings(record), false);
    stored.chat_metadata = structuredClone(local.chat_metadata);
    stored.past_metadata.Child.world_info = 'Another backup';
    assert.equal(fixture.canSaveBranchBindings(record), false);
    stored.past_metadata.Child = structuredClone(local.past_metadata.Child);
    stored.chat_id = 'Third';
    stored.chat_metadata = third;
    stored.past_metadata.Child = structuredClone(local.chat_metadata);
    assert.equal(fixture.canSaveBranchBindings(record), false);
    stored.chat_id = local.chat_id;
    stored.chat_metadata = structuredClone(local.chat_metadata);
    stored.past_metadata = structuredClone(local.past_metadata);
    stored.name = 'Renamed Group';
    assert.equal(fixture.canSaveBranchBindings(record), false);
    stored.name = local.name;
    stored.chats = stored.chats.filter(id => id !== 'Third');
    assert.equal(fixture.canSaveBranchBindings(record), false);
    stored.chats = local.chats;
    assert.equal(fixture.canSaveBranchBindings(record), true);
    chatRef.chatId = 'Parent';
    assert.equal(fixture.canSaveBranchBindings(record), false);
});

test('legacy group checks tolerate defaults from the active-book reader and manual picker', async () => {
    const stored = {
        id: 4, chat_id: 10, chats: [10, 'Parent'], chat_metadata: { STMemoryBooks: {} },
        past_metadata: { Parent: { world_info: 'Parent Book' } },
    };
    const local = { ...structuredClone(stored), id: '4', chat_id: '10', chats: ['10', 'Parent'], disabled_members: [] };
    const chatMetadata = { ...local.chat_metadata };
    const settings = { moduleSettings: { manualModeEnabled: true } };
    const index = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
    const scene = readFileSync(new URL('./sceneManager.js', import.meta.url), 'utf8');
    const utils = readFileSync(new URL('./utils.js', import.meta.url), 'utf8');
    const declaration = (source, signature) => {
        const start = source.indexOf(`${signature}(`);
        return source.slice(start, source.indexOf('\n}', start) + 2);
    };
    let pickerCount = 0;
    let saveCount = 0;
    const { getCurrentChatLorebookNames, getEffectiveLorebookName } = runInNewContext(
        [
            declaration(scene, 'function getSceneMarkers'),
            declaration(index, 'function getManualCharacterLorebookBindings'),
            declaration(index, 'function getValidManualGroupMembers'),
            declaration(index, 'function createManualGroupLorebookBindingSnapshot'),
            declaration(index, 'function getCurrentChatLorebookNames'),
            declaration(utils, 'function getCurrentManualLorebookResolution'),
            declaration(utils, 'async function getEffectiveLorebookName'),
            '({ getCurrentChatLorebookNames, getEffectiveLorebookName });',
        ].join('\n'),
        {
            getContext: () => ({ chatMetadata }), currentSceneState: { start: null, end: null },
            chat_metadata: chatMetadata, METADATA_KEY: 'world_info',
            getCurrentMemoryBooksContext: () => ({ isGroupChat: true }),
            getCurrentGroupLorebookMembers: () => [{ key: 'member', characterFilterName: 'Member' }],
            characters: [], this_chid: null, deepClone: structuredClone,
            resolveManualGroupCharacterBindings, resolveManualLorebookForCharacter,
            extension_settings: { STMemoryBooks: settings }, world_names: ['Manual Book'],
            POPUP_RESULT: { AFFIRMATIVE: 1 }, POPUP_TYPE: { TEXT: 1 },
            Popup: class {
                dlg = { querySelector: () => ({ value: 'Manual Book' }) };
                async show() { pickerCount++; return 1; }
            },
            saveMetadataForCurrentContext: () => { saveCount++; },
        },
    );
    assert.deepEqual(Array.from(getCurrentChatLorebookNames(settings)), []);
    assert.equal(await getEffectiveLorebookName({ deferSelection: true }), 'Manual Book');
    assert.equal(pickerCount, 1);
    assert.equal(saveCount, 0);
    const fixture = createBranchStorageFixture({
        localGroups: [local], groupsOnDisk: [stored], chatRef: { type: 'group', groupId: '4', chatId: '10' },
    });
    const record = await fixture.loadStoredBranchChatRecord('Parent');
    assert.equal(local.chat_metadata.STMemoryBooks.sceneStart, null);
    assert.equal(local.chat_metadata.STMemoryBooks.sceneEnd, null);
    assert.equal(Object.keys(local.chat_metadata.STMemoryBooks.manualCharacterLorebooks).length, 0);
    assert.equal(fixture.canSaveBranchBindings(record), true);
    assert.deepEqual(stored.chat_metadata.STMemoryBooks, {});

    stored.chat_metadata.STMemoryBooks.manualCharacterLorebooks = [];
    assert.equal(fixture.canSaveBranchBindings(record), true);
    stored.chat_metadata.STMemoryBooks.manualCharacterLorebooks = { member: 'Other Tab Book' };
    assert.equal(fixture.canSaveBranchBindings(record), false);
    delete stored.chat_metadata.STMemoryBooks.manualCharacterLorebooks;
    local.chat_metadata.STMemoryBooks.manualCharacterLorebooks = { member: 'Local Book' };
    assert.equal(fixture.canSaveBranchBindings(record), false);
    local.chat_metadata.STMemoryBooks.manualCharacterLorebooks = {};
    stored.chat_metadata.STMemoryBooks.sceneStart = 0;
    assert.equal(fixture.canSaveBranchBindings(record), false);
});

test('missing legacy parent metadata fails closed while migrated groups read the exact chat header', async () => {
    const chatHeader = { world_info: 'Parent Book' };
    const legacy = createBranchStorageFixture({
        groupsOnDisk: [{ id: '4', chat_id: 'Child', chat_metadata: {}, past_metadata: {} }], chatHeader,
    });
    assert.equal((await legacy.loadStoredBranchChatRecord('Parent')).metadata, null);
    assert.deepEqual(legacy.calls, [['/api/groups/all', 'POST']]);
    const migrated = createBranchStorageFixture({ groupsOnDisk: [{ id: '4', chat_id: 'Child' }], chatHeader });
    assert.deepEqual((await migrated.loadStoredBranchChatRecord('Parent')).metadata, chatHeader);
    assert.deepEqual(migrated.calls, [['/api/groups/all', 'POST'], ['/api/chats/group/get', 'POST']]);
});

test('a group registry deadline also aborts an incomplete response body', async () => {
    const fixture = createBranchStorageFixture({
        response: ({ signal }) => ({
            ok: true,
            json: () => new Promise((_, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            }),
        }),
    });
    await assert.rejects(fixture.loadStoredBranchChatRecord('Parent'), { name: 'AbortError' });
    assert.deepEqual(fixture.calls, [['/api/groups/all', 'POST']]);
});

test('distinguishes a saved edit after the first disk read from an initially divergent cache', async () => {
    const original = { entries: { 1: { content: 'Original' } } };
    const storedBook = { entries: { 1: { content: 'Saved' } } };
    const fixture = createBranchStorageFixture({ cachedBook: original, storedBook });
    await assert.rejects(fixture.readBranchSourceBook('Own Book'), { code: 'STMB_BRANCH_SOURCE_CONFLICT' });
    assert.deepEqual(await fixture.readBranchSourceBook('Own Book', original), storedBook);
    assert.deepEqual(fixture.calls, [['/api/worldinfo/get', 'POST'], ['/api/worldinfo/get', 'POST']]);
    const cachedBook = { entries: { 1: { content: 'Pending' } } };
    const pending = createBranchStorageFixture({ cachedBook, storedBook });
    await assert.rejects(pending.readBranchSourceBook('Own Book', original), { code: 'STMB_BRANCH_SOURCE_CONFLICT' });
});

test('accepts genuinely empty books on fresh reads and rechecks through the host’s storage list', async () => {
    const storedBook = { entries: {} };
    const previous = { entries: { 1: { content: 'Deleted' } } };
    const native = createBranchStorageFixture({ storedBook });
    assert.deepEqual(await native.readBranchSourceBook('Own Book'), storedBook);
    assert.deepEqual(await native.readBranchSourceBook('Own Book', previous), storedBook);
    assert.deepEqual(native.calls.map(([url]) => url), [
        '/api/worldinfo/get', '/api/worldinfo/list', '/api/worldinfo/get', '/api/worldinfo/list',
    ]);

    const legacy = createBranchStorageFixture({ storedBook, listStatus: 404 });
    assert.deepEqual(await legacy.readBranchSourceBook('Own Book', previous), storedBook);
    assert.deepEqual(legacy.calls.map(([url]) => url), [
        '/api/worldinfo/get', '/api/worldinfo/list', '/api/settings/get',
    ]);
});

test('distinguishes a missing source from a storage listing it cannot confirm', async () => {
    const storedBook = { entries: {} };
    const cachedBook = { entries: { 1: { content: 'Local copy' } } };
    const missing = createBranchStorageFixture({ cachedBook, storedBook, bookListing: [] });
    await assert.rejects(missing.readBranchSourceBook('Own Book'), {
        code: 'STMB_BRANCH_SOURCE_MISSING', bookName: 'Own Book', message: /missing from storage/,
    });
    const unsupported = createBranchStorageFixture({ storedBook, listStatus: 405, settingsListing: {} });
    await assert.rejects(unsupported.readBranchSourceBook('Own Book'), {
        code: 'STMB_BRANCH_SOURCE_UNCONFIRMED', message: /Could not verify/,
    });
    const unavailable = createBranchStorageFixture({ storedBook, listStatus: 503 });
    await assert.rejects(unavailable.readBranchSourceBook('Own Book'), { message: /Could not verify/ });
    assert.deepEqual(unavailable.calls.map(([url]) => url), ['/api/worldinfo/get', '/api/worldinfo/list']);
});

for (const exists of [true, false]) {
    test(`during a parent lookup an empty source is ${exists ? 'copied when still present' : 'preserved when missing'}`, async () => {
        const storedBook = { entries: { 1: { STMB_chatId: 'Old Branch', content: 'Deleted' } } };
        const bookListing = ['Own Book'];
        const fixture = createBranchStorageFixture({ storedBook, bookListing });
        const harness = createHarness({
            parentMetadata: {},
            worlds: { 'Own Book': storedBook },
            loadWorldInfo: fixture.loadWorldInfo,
            reloadWorldInfo: fixture.readBranchSourceBook,
            loadChatMetadata: async () => {
                storedBook.entries = {};
                if (!exists) bookListing.length = 0;
                return { world_info: 'Parent Book' };
            },
        });
        const metadata = { main_chat: 'Parent', world_info: 'Own Book' };
        harness.switchChat('Old Branch', metadata);
        await harness.controller.handleChatChanged('Old Branch');
        assert.equal(metadata.world_info, exists ? 'Own Book Branch 1' : 'Own Book');
        assert.equal(harness.metadataSaveCount, exists ? 1 : 0);
        if (exists) assert.deepEqual(harness.books.get(metadata.world_info), { entries: {} });
        else assert.equal(harness.books.size, 1);
    });
}

test('preserves a source with a pre-existing unsaved edit until that edit is saved', async () => {
    const storedBook = { entries: { 1: { STMB_chatId: 'Parent', content: 'Saved' } } };
    const cachedBook = { entries: { 1: { STMB_chatId: 'Parent', content: 'Pending' } } };
    const fixture = createBranchStorageFixture({ cachedBook, storedBook });
    const harness = createHarness({
        parentMetadata: {}, worlds: { 'Own Book': storedBook },
        loadWorldInfo: fixture.loadWorldInfo,
    });
    const child = { main_chat: 'Parent', world_info: 'Own Book' };
    harness.switchChat('Old Branch', child);

    await harness.controller.handleChatChanged('Old Branch');
    assert.deepEqual(child, { main_chat: 'Parent', world_info: 'Own Book' });
    assert.equal(harness.books.size, 1);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.childReadyCount, 0);
    assert.equal(harness.notifications.some(({ level, message }) =>
        level === 'warning' && /Copy any unsaved edits somewhere safe before reloading this page/.test(message)), true);
    assert.equal(storedBook.entries[1].content, 'Saved');
    assert.equal(cachedBook.entries[1].content, 'Pending');

    storedBook.entries[1].content = 'Pending';
    await harness.controller.handleChatChanged('Old Branch');
    assert.equal(child.world_info, 'Own Book Branch 1');
    assert.equal(harness.books.get(child.world_info).entries[1].content, 'Pending');
});

function createRetryTab() {
    const values = new Map();
    return {
        values,
        storage: {
            getItem: key => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, value),
            removeItem: key => values.delete(key),
        },
    };
}

for (const choice of ['First', 'Different']) {
    test(`a retry with the deferred picker choosing ${choice} reuses only a copy of that selection`, async () => {
        const tab = createRetryTab();
        const { accessBranchRetryInTab } = createBranchStorageFixture({ getSessionStorage: () => tab.storage });
        const source = { entries: { 1: { STMB_chatId: 'Parent', content: 'Text' } } };
        const open = (worlds, book, first) => createHarness({
            parentMetadata: {}, worlds, manualMode: true, isGroup: true, initialize: first,
            accessBranchRetryInTab, getEffectiveLorebookName: () => book, saveMetadata: () => !first,
        });
        const first = open({ First: source, Different: source }, 'First', true);
        const child = { main_chat: 'Parent', STMemoryBooks: {} };
        first.switchChat('Old Branch', structuredClone(child), true);
        await first.controller.handleChatChanged('Old Branch');
        assert.deepEqual(first.worldSaves, ['First Branch 1']);
        assert.equal(first.childReadyCount, 0);
        // An unrelated copy with identical text is not part of this attempt.
        first.books.set('Different Branch 1', structuredClone(first.books.get('First Branch 1')));
        const reopened = open(Object.fromEntries(first.books), choice, false);
        reopened.switchChat('Old Branch', child, true);
        await reopened.controller.initialize();
        assert.equal(child.STMemoryBooks.manualLorebook, choice === 'First' ? 'First Branch 1' : 'Different Branch 2');
        assert.deepEqual(reopened.worldSaves, choice === 'First' ? [] : ['Different Branch 2']);
        assert.equal(reopened.childReadyCount, 1);
    });
}

for (const selectionChanged of [false, true]) {
    test(`a reload after the final group check defers ${selectionChanged ? 'drops a changed selection’s copy retry' : 'reuses the provisional copy'}`, async () => {
        const tab = createRetryTab();
        const fixture = createBranchStorageFixture({ getSessionStorage: () => tab.storage });
        const source = { entries: { 1: { STMB_chatId: 'Parent', content: 'Memory' } } };
        let stale = false;
        const openPage = (worlds, initialize) => createHarness({
            parentMetadata: { world_info: 'Own Book' },
            worlds, initialize, autoRollback: false, isGroup: true,
            accessBranchRetryInTab: fixture.accessBranchRetryInTab,
            requiresFreshParentForSave: () => true,
            canSaveBranchBindings: () => !stale,
            updateWorldInfoList: async () => { stale = true; },
        });
        const first = openPage({ 'Own Book': source }, true);
        first.setBranch();
        const childOnDisk = structuredClone(first.state.metadata);
        const branch = first.state.chatId;
        await first.controller.handleChatChanged(branch);
        assert.deepEqual(first.worldSaves, ['Own Book Branch 1']);
        assert.equal(first.metadataSaveCount, 0);
        const [[retryKey, retryEvidence]] = tab.values;
        assert.match(retryKey, /^STMemoryBooks\.branchCopy\.retry\.v1\.\d+\.\d+$/);
        assert.match(retryEvidence, /^\d+\.\d+:1:\d+\.\d+$/);

        stale = false;
        const refreshed = openPage(Object.fromEntries(first.books), false);
        if (selectionChanged) childOnDisk.world_info = 'Different Book';
        refreshed.switchChat(branch, childOnDisk, true);
        await refreshed.controller.initialize();
        assert.equal(refreshed.state.metadata.world_info, selectionChanged ? 'Different Book' : 'Own Book Branch 1');
        assert.equal(refreshed.metadataSaveCount, selectionChanged ? 0 : 1);
        assert.deepEqual(refreshed.worldSaves, []);
        assert.deepEqual(refreshed.books.get('Own Book Branch 1'), first.books.get('Own Book Branch 1'));
        assert.equal(tab.values.size, 0);
    });
}

const temporarySourceFailures = {
    'HTTP 503': () => ({ ok: false, status: 503 }),
    'network failure': () => { throw new TypeError('Connection unavailable'); },
    'request timeout': ({ signal }) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
    'invalid JSON': () => ({ ok: true, json: async () => { throw new SyntaxError('Invalid JSON'); } }),
    'malformed book': () => ({ ok: true, json: async () => ({ entries: { 1: null } }) }),
};

for (const [scenario, fail] of Object.entries(temporarySourceFailures)) {
    test(`the first source read preserves an existing branch and its retry after ${scenario}`, async () => {
        const storedBook = { entries: { 1: { STMB_chatId: 'Parent', content: 'Saved' } } };
        const tab = createRetryTab();
        let unavailable = true;
        const openPage = initialize => {
            const fixture = createBranchStorageFixture({
                cachedBook: scenario === 'malformed book' ? undefined : storedBook,
                getSessionStorage: () => tab.storage,
                response: request => unavailable ? fail(request) : { ok: true, json: async () => storedBook },
            });
            return createHarness({
                parentMetadata: {}, worlds: { 'Own Book': storedBook }, initialize,
                loadWorldInfo: fixture.loadWorldInfo,
                accessBranchRetryInTab: fixture.accessBranchRetryInTab,
            });
        };
        const branch = 'Old Branch';
        const saved = {
            main_chat: 'Parent', world_info: 'Own Book',
            STMemoryBooks: { [BRANCH_LOREBOOK_METADATA_KEY]: { status: 'failed', branchChatId: branch, version: 1 } },
        };
        const first = openPage(true);
        first.switchChat(branch, structuredClone(saved));
        await first.controller.handleChatChanged(branch);
        assert.deepEqual(first.state.metadata, saved);
        assert.equal(first.metadataSaveCount, 0);
        assert.deepEqual([...first.books.keys()], ['Own Book']);
        assert.equal(first.childReadyCount, 0);
        assert.equal(tab.values.size, 1);

        unavailable = false;
        const refreshed = openPage(false);
        refreshed.switchChat(branch, structuredClone(saved));
        await refreshed.controller.initialize();
        assert.equal(refreshed.state.metadata.world_info, 'Own Book Branch 1');
        assert.equal(refreshed.metadataSaveCount, 1);
        assert.equal(tab.values.size, 0);
    });
}

test('reloading a stale legacy group retries a copy with branch rollback disabled', async () => {
    const branch = 'Parent - Branch #1';
    const storedBook = { entries: { 1: { STMB_chatId: 'Parent' } } };
    const tab = createRetryTab();
    const stored = {
        id: '4', chat_id: branch, chats: ['Parent', branch, 'Other'],
        chat_metadata: { main_chat: 'Parent', world_info: 'Own Book' },
        past_metadata: { Parent: { world_info: 'Own Book' }, Other: { world_info: 'Updated' } },
    };
    const openPage = (local, initialize) => {
        const fixture = createBranchStorageFixture({
            localGroups: [local], groupsOnDisk: [stored], storedBook, getSessionStorage: () => tab.storage,
            chatRef: { type: 'group', groupId: '4', chatId: branch },
        });
        return createHarness({
            parentMetadata: { world_info: 'Own Book' }, worlds: { 'Own Book': storedBook },
            autoRollback: false, initialize, isGroup: true,
            loadWorldInfo: fixture.loadWorldInfo,
            reloadWorldInfo: fixture.readBranchSourceBook,
            loadChatRecord: fixture.loadStoredBranchChatRecord,
            canSaveBranchBindings: fixture.canSaveBranchBindings,
            requiresFreshParentForSave: () => true,
            accessBranchRetryInTab: fixture.accessBranchRetryInTab,
        });
    };
    const staleGroup = structuredClone(stored);
    staleGroup.past_metadata.Other.world_info = 'Stale';
    const stale = openPage(staleGroup, true);
    stale.setBranch();
    await stale.controller.handleChatChanged(branch);
    assert.deepEqual(stale.state.metadata, stored.chat_metadata);
    assert.equal(stale.metadataSaveCount, 0);
    assert.deepEqual([...stale.books.keys()], ['Own Book']);
    assert.equal(tab.values.size, 1);

    const refreshed = openPage(structuredClone(stored), false);
    refreshed.switchChat(branch, structuredClone(stored.chat_metadata), true);
    await refreshed.controller.initialize();
    assert.equal(refreshed.state.metadata.world_info, 'Own Book Branch 1');
    assert.equal(refreshed.metadataSaveCount, 1);
    assert.equal(refreshed.childReadyCount, 0);
    assert.equal(stored.past_metadata.Other.world_info, 'Updated');
    assert.equal(tab.values.size, 0);
});

test('reloading an already open branch retries a stale source with branch rollback disabled', async () => {
    const storedBook = { entries: { 1: { STMB_chatId: 'Parent', content: 'Saved in another tab' } } };
    const staleBook = { entries: { 1: { STMB_chatId: 'Parent', content: 'Older saved version' } } };
    const tab = createRetryTab();
    const openPage = (cachedBook, initialize) => {
        const fixture = createBranchStorageFixture({ cachedBook, storedBook, getSessionStorage: () => tab.storage });
        return createHarness({
            parentMetadata: { world_info: 'Own Book' }, worlds: { 'Own Book': storedBook },
            loadWorldInfo: fixture.loadWorldInfo, autoRollback: false, initialize,
            accessBranchRetryInTab: fixture.accessBranchRetryInTab,
        });
    };
    const branch = 'Parent - Branch #1';
    const stale = openPage(staleBook, true);
    stale.setBranch();
    const onDisk = structuredClone(stale.state.metadata);
    await stale.controller.handleChatChanged(branch);
    await stale.controller.handleChatChanged(branch);
    assert.equal(stale.metadataSaveCount, 0);
    assert.equal(stale.books.size, 1);
    assert.equal(stale.state.metadata.world_info, 'Own Book');
    assert.equal(stale.notifications.filter(({ level, message }) =>
        level === 'warning' && /reloading this page/.test(message)).length, 2);
    assert.equal(tab.values.size, 1);
    const [[key, value]] = tab.values;
    assert.match(key, /^STMemoryBooks\.branchCopy\.retry\.v1\.\d+\.\d+$/);
    assert.match(value, /^\d+\.\d+$/);

    const refreshed = openPage(undefined, false);
    refreshed.switchChat(branch, onDisk);
    await refreshed.controller.initialize();
    assert.equal(refreshed.state.metadata.world_info, 'Own Book Branch 1');
    assert.equal(refreshed.books.get(onDisk.world_info).entries[1].content, 'Saved in another tab');
    assert.equal(refreshed.metadataSaveCount, 1);
    assert.equal(refreshed.childReadyCount, 0);
    assert.equal(tab.values.size, 0);
    await refreshed.controller.handleChatChanged(branch);
    assert.equal(refreshed.metadataSaveCount, 1);

    // Simulate a page closing after the completed marker was saved but
    // before its tab retry could be removed.
    tab.values.set(key, value);
    const completed = openPage(undefined, false);
    completed.switchChat(branch, structuredClone(onDisk));
    await completed.controller.initialize();
    assert.equal(completed.metadataSaveCount, 0);
    assert.equal(tab.values.size, 0);
});

test('a different chat cannot consume a retry, and changing the binding drops it', async () => {
    const storedBook = { entries: { 1: { STMB_chatId: 'Parent' } } };
    const tab = createRetryTab();
    const branch = 'Parent - Branch #1';
    const start = (avatar, cachedBook, initialize = true) => {
        const fixture = createBranchStorageFixture({ cachedBook, storedBook, getSessionStorage: () => tab.storage });
        return createHarness({
            parentMetadata: { world_info: 'Own Book' }, worlds: { 'Own Book': storedBook },
            loadWorldInfo: fixture.loadWorldInfo, autoRollback: false, initialize,
            getChatKey: state => `character:${avatar}:${state.chatId}`,
            accessBranchRetryInTab: fixture.accessBranchRetryInTab,
        });
    };
    const stale = start('first', { entries: { 1: { content: 'unsaved' } } });
    stale.setBranch();
    await stale.controller.handleChatChanged(branch);
    assert.equal(tab.values.size, 1);

    const unrelated = start('second', undefined, false);
    unrelated.switchChat(branch, structuredClone(stale.state.metadata));
    await unrelated.controller.initialize();
    assert.equal(unrelated.metadataSaveCount, 0);
    assert.equal(tab.values.size, 1);

    const changed = start('first', undefined, false);
    changed.switchChat(branch, { main_chat: 'Parent', world_info: 'Deliberate Selection' });
    await changed.controller.initialize();
    assert.equal(changed.metadataSaveCount, 0);
    assert.equal(changed.state.metadata.world_info, 'Deliberate Selection');
    assert.equal(tab.values.size, 0);
    changed.state.metadata.world_info = 'Own Book';
    await changed.controller.handleChatChanged(branch);
    assert.equal(changed.metadataSaveCount, 0);
});

test('storage access errors do not disrupt in-tab retries', async () => {
    const storedBook = { entries: { 1: { STMB_chatId: 'Parent', content: 'Saved' } } };
    const cachedBook = { entries: { 1: { STMB_chatId: 'Parent', content: 'Local' } } };
    const fixture = createBranchStorageFixture({
        cachedBook, storedBook,
        getSessionStorage: () => { throw new DOMException('Storage disabled', 'SecurityError'); },
    });
    const harness = createHarness({
        parentMetadata: { world_info: 'Own Book' }, worlds: { 'Own Book': storedBook },
        loadWorldInfo: fixture.loadWorldInfo, autoRollback: false,
        accessBranchRetryInTab: fixture.accessBranchRetryInTab,
    });
    harness.setBranch();
    const branch = 'Parent - Branch #1';
    await harness.controller.handleChatChanged(branch);
    assert.equal(harness.metadataSaveCount, 0);
    assert.equal(harness.state.metadata.world_info, 'Own Book');
    storedBook.entries[1].content = 'Local';
    await harness.controller.handleChatChanged(branch);
    assert.equal(harness.metadataSaveCount, 1);
    assert.equal(harness.state.metadata.world_info, 'Own Book Branch 1');
});

test('the manual picker can leave the choice to the branch controller without saving', async () => {
    const source = readFileSync(new URL('./utils.js', import.meta.url), 'utf8');
    const start = source.indexOf('async function getEffectiveLorebookName(');
    const end = source.indexOf('\n/**', start);
    const metadata = {};
    let saves = 0;
    const getEffectiveLorebookName = runInNewContext(source.slice(start, end) + '\ngetEffectiveLorebookName;', {
        extension_settings: { STMemoryBooks: { moduleSettings: { manualModeEnabled: true } } },
        getSceneMarkers: () => metadata,
        getCurrentManualLorebookResolution: () => ({ lorebookName: metadata.manualLorebook }),
        world_names: ['Manual Book', 'Deleted Book'],
        POPUP_RESULT: { AFFIRMATIVE: 1 },
        POPUP_TYPE: { TEXT: 1 },
        Popup: class {
            constructor(content) {
                if (metadata.manualLorebook === 'Deleted Book') assert.doesNotMatch(content, /Deleted Book/);
            }
            dlg = { querySelector: () => ({ value: 'Manual Book' }) };
            async show() { return 1; }
        },
        saveMetadataForCurrentContext: () => saves++,
        eventSource: { emit() {} },
        MEMORY_TIER_CACHE_REFRESH_EVENT: 'refresh',
        toastr: { success() {}, error() {} },
    });
    assert.equal(await getEffectiveLorebookName({ deferSelection: true }), 'Manual Book');
    assert.deepEqual(metadata, {});
    assert.equal(saves, 0);
    assert.equal(await getEffectiveLorebookName(), 'Manual Book');
    assert.equal(metadata.manualLorebook, 'Manual Book');
    assert.equal(saves, 1);
    metadata.manualLorebook = 'Deleted Book';
    assert.equal(await getEffectiveLorebookName({ deferSelection: true, missingLorebook: 'Deleted Book' }), 'Manual Book');
    assert.equal(metadata.manualLorebook, 'Deleted Book');
    assert.equal(saves, 1);
});

test('a branch picker selection is not applied after switching chats', async () => {
    const original = { main_chat: 'Parent' };
    const other = { STMemoryBooks: { manualLorebook: 'Other Book' } };
    const harness = createHarness({
        parentMetadata: {}, manualMode: true, worlds: { 'Manual Book': { entries: {} } },
        getEffectiveLorebookName: async () => {
            harness.switchChat('Unrelated Chat', other);
            return 'Manual Book';
        },
    });
    harness.switchChat('Old Branch', original);
    await harness.controller.handleChatChanged('Old Branch');
    assert.deepEqual(original, { main_chat: 'Parent' });
    assert.deepEqual(other, { STMemoryBooks: { manualLorebook: 'Other Book' } });
    assert.equal(harness.metadataSaveCount, 0);
});

for (const selectedDuringRetry of [false, true]) {
    const scenario = selectedDuringRetry ? 'preserves a new selection' : 'restores the cleared owned book';
    test(`retrying a branch copy ${scenario}`, async () => {
        let failNextLoad = true;
        const metadata = { world_info: 'Own Book', main_chat: 'Parent' };
        const harness = createHarness({
            parentMetadata: { world_info: 'Parent Book' },
            worlds: {
                'Own Book': { entries: { 1: { uid: 1, STMB_chatId: 'Old Branch', content: 'Own past' } } },
                'New Book': { entries: {} },
            },
            loadChatMetadata: async () => {
                if (selectedDuringRetry) metadata.world_info = 'New Book';
                return { world_info: 'Parent Book' };
            },
            loadWorldInfo: async (name, state, books) => {
                if (failNextLoad) {
                    failNextLoad = false;
                    return null;
                }
                return books.get(name) || null;
            },
        });
        harness.switchChat('Old Branch', metadata);

        await harness.controller.handleChatChanged('Old Branch');
        assert.equal(harness.state.metadata.world_info, undefined);
        assert.equal(harness.state.metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY].status, 'failed');

        await harness.controller.handleChatChanged('Old Branch');
        assert.equal(harness.books.has('Own Book Branch 1'), false);
        const marker = metadata.STMemoryBooks[BRANCH_LOREBOOK_METADATA_KEY];
        if (selectedDuringRetry) {
            assert.equal(metadata.world_info, 'New Book');
            assert.equal(marker.status, 'failed');
            assert.equal(harness.metadataSaveCount, 1);
        } else {
            assert.equal(metadata.world_info, 'Own Book');
            assert.equal(marker.status, 'skipped');
            assert.equal(marker.reason, 'already-owned');
            assert.equal(harness.metadataSaveCount, 2);
        }
        assert.equal(harness.childReadyCount, 0);
    });
}
