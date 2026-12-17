// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import { fingerprintRollbackEntry, getChildRollbackUnhideRanges, remapSidePromptChatIdentity } from './memoryRollback.js';
import { fingerprintRegenerationValue } from './memoryRegeneration.js';

export const BRANCH_LOREBOOK_METADATA_KEY = 'branchLorebookCopies';
export const BRANCH_LOREBOOK_METADATA_VERSION = 1;

const NATIVE_BRANCH_NAME_PATTERN = / - Branch #\d+$/;

function cloneValue(value) {
    if (typeof structuredClone === 'function') {
        return structuredClone(value);
    }
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function normalizeName(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase();
}

function formatText(template, params = {}) {
    return String(template || '').replace(/{{\s*(\w+)\s*}}/g, (_, key) =>
        params[key] === undefined || params[key] === null ? '' : String(params[key]));
}

function getStmbMetadata(chatMetadata, { create = false } = {}) {
    if (!chatMetadata || typeof chatMetadata !== 'object') return null;
    if (
        !chatMetadata.STMemoryBooks ||
        typeof chatMetadata.STMemoryBooks !== 'object' ||
        Array.isArray(chatMetadata.STMemoryBooks)
    ) {
        if (!create) return null;
        chatMetadata.STMemoryBooks = {};
    }
    return chatMetadata.STMemoryBooks;
}

export function isNativeBranchChatName(name) {
    return NATIVE_BRANCH_NAME_PATTERN.test(String(name || ''));
}

export function collectKnownBranchNames(messages) {
    const names = new Set();
    for (const message of Array.isArray(messages) ? messages : []) {
        for (const name of Array.isArray(message?.extra?.branches) ? message.extra.branches : []) {
            const normalized = String(name || '').trim();
            if (normalized) names.add(normalized);
        }
    }
    return names;
}

export function isBranchCopyProcessed(marker, chatId) {
    return !!(
        marker &&
        marker.version === BRANCH_LOREBOOK_METADATA_VERSION &&
        String(marker.branchChatId || '') === String(chatId || '') &&
        ['completed', 'failed', 'skipped'].includes(marker.status)
    );
}

export function shouldCopyForChatChange(previous, current) {
    if (!previous || !current || current.copyEnabled === false) return false;
    if (!previous.chatId || !current.chatId || previous.chatId === current.chatId) return false;
    if (String(current.mainChat || '') !== String(previous.chatId)) return false;
    if (!isNativeBranchChatName(current.chatId)) return false;
    if (previous.knownBranchNames?.has(current.chatId)) return false;
    if (isBranchCopyProcessed(current.branchMarker, current.chatId)) return false;
    return true;
}

export function isChildChatForAutoRollback(current) {
    return !!current?.autoRollbackEnabled
        && current.copyEnabled !== false
        && !!current.chatId
        && !!current.mainChat
        && current.chatId !== current.mainChat;
}

export function resolveActiveLorebookBindings(snapshot, resolvedPrimary = undefined) {
    if (!snapshot) return null;
    if (snapshot.isNarratorMode) {
        const primaryValue = resolvedPrimary === undefined
            ? (snapshot.manualModeEnabled ? snapshot.manualLorebook : snapshot.chatBoundLorebook)
            : resolvedPrimary;
        const primary = String(primaryValue || '').trim();
        if (!primary) return null;
        const characterBindings = snapshot.narratorCharacterLorebooks
            && typeof snapshot.narratorCharacterLorebooks === 'object'
            && !Array.isArray(snapshot.narratorCharacterLorebooks)
            ? cloneValue(snapshot.narratorCharacterLorebooks)
            : {};
        const sourceNames = [primary];
        for (const value of Object.values(characterBindings)) {
            const name = String(value || '').trim();
            if (name && !sourceNames.includes(name)) sourceNames.push(name);
        }
        return {
            mode: 'narrator',
            primaryMode: snapshot.manualModeEnabled ? 'manual' : 'chat-bound',
            primary,
            characterBindings,
            preservedCharacterBindings: {},
            sourceNames,
        };
    }
    if (!snapshot.manualModeEnabled) {
        const primaryValue = resolvedPrimary === undefined ? snapshot.chatBoundLorebook : resolvedPrimary;
        const primary = String(primaryValue || '').trim();
        return primary
            ? { mode: 'chat-bound', primary, characterBindings: {}, sourceNames: [primary] }
            : null;
    }

    if (!snapshot.isGroupChat && String(snapshot.lockedLorebookName || '').trim()) {
        return null;
    }

    const primaryValue = resolvedPrimary === undefined ? snapshot.manualLorebook : resolvedPrimary;
    const primary = String(primaryValue || '').trim();
    if (!primary) return null;

    const allCharacterBindings = snapshot.isGroupChat && snapshot.manualCharacterLorebooks
        && typeof snapshot.manualCharacterLorebooks === 'object'
        && !Array.isArray(snapshot.manualCharacterLorebooks)
        ? cloneValue(snapshot.manualCharacterLorebooks)
        : {};
    const lockedCharacterBindingKeys = new Set(
        (snapshot.lockedCharacterBindingKeys || []).map(key => String(key || '').trim()).filter(Boolean),
    );
    const characterBindingEntries = [];
    const preservedCharacterBindingEntries = [];
    for (const [key, value] of Object.entries(allCharacterBindings)) {
        if (lockedCharacterBindingKeys.has(key)) {
            preservedCharacterBindingEntries.push([key, value]);
        } else {
            characterBindingEntries.push([key, value]);
        }
    }
    const characterBindings = Object.fromEntries(characterBindingEntries);
    const preservedCharacterBindings = Object.fromEntries(preservedCharacterBindingEntries);
    const sourceNames = [primary];
    for (const value of Object.values(characterBindings)) {
        const name = String(value || '').trim();
        if (name && !sourceNames.includes(name)) sourceNames.push(name);
    }
    return {
        mode: 'manual',
        primary,
        characterBindings,
        preservedCharacterBindings,
        sourceNames,
    };
}

function getLineageRoot(sourceName, marker) {
    const mappings = Array.isArray(marker?.mappings) ? marker.mappings : [];
    const match = mappings.find(item => normalizeName(item?.copyName) === normalizeName(sourceName));
    return String(match?.rootName || sourceName).trim();
}

export function planBranchLorebookCopies(sourceNames, marker, existingNames, firstBranchNumber = 1) {
    const sources = Array.from(new Set((sourceNames || []).map(name => String(name || '').trim()).filter(Boolean)));
    if (sources.length === 0) return { branchNumber: null, mappings: [] };

    const roots = sources.map(sourceName => ({ sourceName, rootName: getLineageRoot(sourceName, marker) }));
    if (new Set(roots.map(item => normalizeName(item.rootName))).size !== roots.length) {
        throw new Error('Multiple active Memory Books resolve to the same branch lineage root.');
    }

    const occupied = new Set((existingNames || []).map(normalizeName));
    for (let branchNumber = firstBranchNumber; branchNumber <= 999999; branchNumber++) {
        const mappings = roots.map(({ sourceName, rootName }) => ({
            sourceName,
            rootName,
            copyName: `${rootName} Branch ${branchNumber}`,
        }));
        const candidates = mappings.map(item => normalizeName(item.copyName));
        if (new Set(candidates).size !== candidates.length) continue;
        if (candidates.every(candidate => !occupied.has(candidate))) {
            return { branchNumber, mappings };
        }
    }
    throw new Error('Could not find an available Branch number for the Memory Book copies.');
}

export function cloneLorebookForBranch(data, { parentChatId, branchChatId, copyNameBySource }) {
    const copy = cloneValue(data);
    for (const entry of Object.values(copy?.entries || {})) {
        const snapshotWasCurrent = entry?.STMB_sidePromptRegeneration?.version === 2
            && fingerprintRollbackEntry(entry, { excludeSidePromptSnapshot: true })
                === entry.STMB_sidePromptRegeneration.writtenFingerprint;
        if (
            entry?.STMB_chatId !== undefined &&
            entry?.STMB_chatId !== null &&
            String(entry.STMB_chatId) === String(parentChatId)
        ) {
            entry.STMB_chatId = String(branchChatId);
        }
        const canonicalName = String(entry?.STMB_canonicalLorebook || '').trim();
        if (canonicalName && copyNameBySource.has(canonicalName)) {
            entry.STMB_canonicalLorebook = copyNameBySource.get(canonicalName);
        }
        remapSidePromptChatIdentity(entry, parentChatId, branchChatId, { snapshotWasCurrent });
    }
    return copy;
}

function getEntryChatIds(entry) {
    return [entry?.STMB_chatId, entry?.STMB_sidePromptHistory?.chatId]
        .map(value => String(value ?? '').trim())
        .filter(Boolean);
}

/**
 * Check the entry evidence for an existing child book. The parent's current
 * bindings must be checked separately because it may never have written entries.
 */
export function isLorebookOwnedByChat(data, chatId, parentChatId) {
    const id = String(chatId || '').trim();
    const parentId = String(parentChatId || '').trim();
    if (!id) return false;
    let hasOwnEntry = false;
    for (const entry of Object.values(data?.entries || {})) {
        const ids = getEntryChatIds(entry);
        if (parentId && ids.includes(parentId)) return false;
        if (ids.includes(id)) hasOwnEntry = true;
    }
    return hasOwnEntry;
}

function getBoundLorebookNames(chatMetadata) {
    const stmb = getStmbMetadata(chatMetadata);
    const narratorMembers = stmb?.narratorMode?.members;
    return new Set([
        chatMetadata.world_info,
        stmb?.manualLorebook,
        ...Object.values(stmb?.manualCharacterLorebooks || {}),
        ...(Array.isArray(narratorMembers) ? narratorMembers.map(member => member?.lorebookName) : []),
    ].map(name => normalizeName(String(name || '').trim())).filter(Boolean));
}

export function getGroupChatMetadata(groups, groupId, chatId) {
    if (!Array.isArray(groups) || !groupId || !chatId) return null;
    const group = groups.find(item => String(item?.id) === String(groupId));
    if (!group) return null;
    const activeChat = String(group.chat_id) === String(chatId);
    const pastMetadata = group.past_metadata ?? {};
    if (!activeChat && !Object.hasOwn(pastMetadata, chatId)) return null;
    const metadata = activeChat ? group.chat_metadata : pastMetadata[chatId];
    return metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : null;
}

export function hasCompletedChildRollback(chatMetadata, chatId) {
    const prior = getStmbMetadata(chatMetadata)?.autoRollbackForChild;
    return prior?.version === 1 && prior.status === 'completed'
        && String(prior.childChatId || '') === String(chatId || '');
}

function hasPendingChildUnhide(data, chatId, boundary) {
    const receipt = data.STMB_pendingChildRollbackUnhide;
    return receipt?.version === 1 && receipt.chatId === chatId
        && Array.isArray(receipt.ranges) && getChildRollbackUnhideRanges(receipt.ranges, boundary).length > 0;
}

function hasPendingChildRollbackPlan(data, chatId) {
    const receipt = data?.STMB_pendingChildRollbackUnhide;
    return receipt?.version === 1 && receipt.chatId === chatId && Object.hasOwn(receipt, 'rollbackPlan');
}

function getSelectedPrimary(snapshot) {
    return snapshot.manualModeEnabled
        ? snapshot.lockedLorebookName || snapshot.manualLorebook
        : snapshot.chatBoundLorebook;
}

function getBranchSelectionSignature(snapshot) {
    return JSON.stringify([
        snapshot.mainChat, snapshot.copyEnabled, snapshot.autoRollbackEnabled,
        snapshot.manualModeEnabled, snapshot.isGroupChat, snapshot.isNarratorMode,
        snapshot.chatBoundLorebook, snapshot.manualLorebook, snapshot.lockedLorebookName,
        snapshot.lockedCharacterBindingKeys, snapshot.manualCharacterLorebooks,
        snapshot.narratorCharacterLorebooks, snapshot.branchMarker,
    ]);
}

export function applyBranchLorebookBindings(chatMetadata, bindings, copyNameBySource) {
    if (bindings.mode === 'chat-bound') {
        chatMetadata.world_info = copyNameBySource.get(bindings.primary);
        return;
    }

    const stmbData = getStmbMetadata(chatMetadata, { create: true });
    if (bindings.mode === 'narrator') {
        if (bindings.primaryMode === 'chat-bound') {
            chatMetadata.world_info = copyNameBySource.get(bindings.primary);
        } else {
            stmbData.manualLorebook = copyNameBySource.get(bindings.primary);
        }
        const mapped = new Map(Object.entries(bindings.characterBindings || {}).map(([id, sourceName]) => [
            id,
            copyNameBySource.get(String(sourceName || '').trim()) || sourceName,
        ]));
        for (const member of stmbData.narratorMode?.members || []) {
            if (mapped.has(member.id)) member.lorebookName = mapped.get(member.id);
        }
        return;
    }
    stmbData.manualLorebook = copyNameBySource.get(bindings.primary);
    const copiedCharacterBindings = Object.keys(bindings.characterBindings || {}).length > 0
        ? Object.fromEntries(
            Object.entries(bindings.characterBindings).map(([key, sourceName]) => [
                key,
                copyNameBySource.get(String(sourceName || '').trim()) || sourceName,
            ]),
        )
        : {};
    const effectiveCharacterBindings = {
        ...(bindings.preservedCharacterBindings || {}),
        ...copiedCharacterBindings,
    };
    if (Object.keys(effectiveCharacterBindings).length > 0) {
        stmbData.manualCharacterLorebooks = effectiveCharacterBindings;
    } else if (stmbData.manualCharacterLorebooks) {
        stmbData.manualCharacterLorebooks = {};
    }
}

export function clearActiveBranchLorebookBindings(chatMetadata, bindings) {
    if (!chatMetadata || !bindings) return;
    if (bindings.mode === 'chat-bound') {
        delete chatMetadata.world_info;
        return;
    }

    const stmbData = getStmbMetadata(chatMetadata, { create: true });
    if (bindings.mode === 'narrator') {
        if (bindings.primaryMode === 'chat-bound') delete chatMetadata.world_info;
        else delete stmbData.manualLorebook;
        if (stmbData.narratorMode) stmbData.narratorMode.enabled = false;
        return;
    }
    delete stmbData.manualLorebook;
    if (
        Object.keys(bindings.characterBindings || {}).length > 0 ||
        Object.keys(bindings.preservedCharacterBindings || {}).length > 0
    ) {
        stmbData.manualCharacterLorebooks = cloneValue(
            bindings.preservedCharacterBindings || {},
        );
    }
}

function getSavedBranchBindingSignature(metadata) {
    const stmbData = getStmbMetadata(metadata);
    const narratorMembers = stmbData?.narratorMode?.members;
    return fingerprintRegenerationValue({
        marker: stmbData?.[BRANCH_LOREBOOK_METADATA_KEY],
        chatBook: metadata?.world_info,
        manualBook: stmbData?.manualLorebook,
        characterBooks: stmbData?.manualCharacterLorebooks,
        narratorBooks: Array.isArray(narratorMembers)
            ? narratorMembers.map(member => [member?.id, member?.lorebookName]) : undefined,
    });
}

export function createBranchLorebookController(dependencies) {
    const deps = dependencies || {};
    let previousSnapshot = null;
    const processingBranches = new WeakSet();
    const unconfirmedCopyMarkers = new WeakSet();
    const branchRetries = new Map();
    const pendingCopyPlans = new Map();
    const warnedRollbackRefusals = new Map();

    function translate(fallback, key) {
        return typeof deps.translate === 'function' ? deps.translate(fallback, key) : fallback;
    }

    function notify(level, message, options = undefined) {
        return deps.notify?.(level, message, options);
    }

    function clearNotification(notification) {
        if (notification) deps.clearNotification?.(notification);
    }

    function isActiveChat(current) {
        const activeChatId = String(deps.getCurrentChatId?.() || '').trim();
        return !activeChatId || activeChatId === String(current?.chatId || '').trim();
    }

    function createActiveChatChangedError() {
        const error = new Error(translate(
            'Branch Memory Book copying stopped because the active chat changed.',
            'STMemoryBooks_BranchCopyChatChanged',
        ));
        error.code = 'STMB_BRANCH_CHAT_CHANGED';
        return error;
    }

    function assertActiveChat(current) {
        if (!isActiveChat(current)) throw createActiveChatChangedError();
    }

    function captureBranchSelection(chatIdOverride = null) {
        const chatMetadata = deps.getChatMetadata?.() || {};
        const settings = deps.getSettings?.() || {};
        const moduleSettings = settings.moduleSettings || {};
        const stmbData = getStmbMetadata(chatMetadata) || {};
        const chatId = String(chatIdOverride || deps.getCurrentChatId?.() || '').trim();
        const lockedCharacterBindingKeys = cloneValue(
            deps.getLockedCharacterBindingKeys?.() || [],
        );
        const lockedLorebookName = String(deps.getLockedLorebookName?.() || '').trim();
        const lockedLorebookNames = new Set(lockedLorebookName ? [lockedLorebookName] : []);
        for (const key of lockedCharacterBindingKeys) {
            const name = String(stmbData.manualCharacterLorebooks?.[key] || '').trim();
            if (name) lockedLorebookNames.add(name);
        }
        return {
            chatId,
            mainChat: String(chatMetadata.main_chat || '').trim(),
            copyEnabled: moduleSettings.copyMemoryBooksOnBranch !== false,
            autoRollbackEnabled: moduleSettings.autoRollbackEnabled === true
                && moduleSettings.autoRollbackApplyToBranches === true,
            manualModeEnabled: !!moduleSettings.manualModeEnabled,
            isGroupChat: !!deps.isGroupChat?.(),
            isNarratorMode: !!deps.isNarratorMode?.(),
            chatBoundLorebook: String(chatMetadata.world_info || '').trim(),
            manualLorebook: String(stmbData.manualLorebook || '').trim(),
            lockedLorebookName,
            lockedLorebookNames,
            lockedCharacterBindingKeys,
            manualCharacterLorebooks: cloneValue(stmbData.manualCharacterLorebooks || {}),
            narratorCharacterLorebooks: cloneValue(deps.getNarratorCharacterLorebooks?.() || {}),
            branchMarker: cloneValue(stmbData[BRANCH_LOREBOOK_METADATA_KEY] || null),
        };
    }

    function capture(chatIdOverride = null) {
        return {
            ...captureBranchSelection(chatIdOverride),
            knownBranchNames: collectKnownBranchNames(deps.getChatMessages?.()),
        };
    }

    function setMarker(chatMetadata, marker) {
        const stmbData = getStmbMetadata(chatMetadata, { create: true });
        stmbData[BRANCH_LOREBOOK_METADATA_KEY] = {
            version: BRANCH_LOREBOOK_METADATA_VERSION,
            ...marker,
        };
    }

    async function saveFailureState(previous, current, bindings, error, partialMappings, persist) {
        if (!isActiveChat(current)) return false;
        const chatMetadata = deps.getChatMetadata?.() || {};
        clearActiveBranchLorebookBindings(chatMetadata, bindings);
        setMarker(chatMetadata, {
            status: 'failed',
            parentChatId: String(current?.mainChat || previous?.chatId || ''),
            branchChatId: current.chatId,
            failedAt: new Date().toISOString(),
            mappings: partialMappings || [],
            retryBindings: cloneValue(bindings),
        });
        try {
            if (persist) await deps.saveMetadata?.();
        } catch (saveError) {
            deps.logger?.error?.('STMemoryBooks: Failed to persist cleared branch bindings:', saveError);
        }
        const message = formatText(
            translate(
                'Could not copy Memory Books for the new branch. Its Memory Book bindings were cleared to protect the originals: {{message}}',
                'STMemoryBooks_BranchCopyFailed',
            ),
            { message: error?.message || String(error) },
        );
        notify('error', message);
        return true;
    }

    async function loadParentBindings(parentChatId) {
        if (!parentChatId) return null;
        try {
            const record = await deps.loadChatRecord?.(parentChatId);
            if (!record) return null;
            const { metadata } = record;
            const books = metadata && typeof metadata === 'object' && !Array.isArray(metadata)
                ? getBoundLorebookNames(metadata) : null;
            return { ...record, books };
        } catch (error) {
            deps.logger?.warn?.('STMemoryBooks: Could not check the parent chat’s Memory Book bindings:', error);
            return null;
        }
    }

    function areBooksSeparateFromParent(parent, sourceNames) {
        return !!parent?.books && sourceNames.every(name => !parent.books.has(normalizeName(name)));
    }

    function warnUnconfirmedBranchSave(error) {
        deps.logger?.warn?.('STMemoryBooks: Could not confirm the branch Memory Book update:', error);
        const message = error?.code === 'STMB_BRANCH_SOURCE_CONFLICT'
            ? translate(
                'Branch copying paused because this tab’s Memory Book differs from the saved version. Copy any unsaved edits somewhere safe before reloading this page, then try again.',
                'STMemoryBooks_BranchCopySourceConflict',
            )
            : translate('Failed to save settings. Please try again.', 'STMemoryBooks_FailedToSaveSettings');
        notify('warning', message);
    }

    async function saveOwnedSkip(metadata, current, marker, bindings, selection) {
        const { stillSameSelection, expectUpdatedSelection, rememberBranchRetry } = selection;
        const stmbData = getStmbMetadata(metadata, { create: true });
        const priorMarker = stmbData[BRANCH_LOREBOOK_METADATA_KEY];
        // A retry can restore a previously cleared binding. Keep it even if the marker save fails.
        applyBranchLorebookBindings(metadata, bindings, new Map(bindings.sourceNames.map(name => [name, name])));
        setMarker(metadata, marker);
        const tentativeMarker = stmbData[BRANCH_LOREBOOK_METADATA_KEY];
        expectUpdatedSelection();
        const expected = getSavedBranchBindingSignature(metadata);
        let confirmed = false;
        try {
            await deps.saveMetadata?.();
            if (!stillSameSelection()) return;
            const stored = (await deps.loadChatRecord?.(current.chatId))?.metadata;
            if (!stillSameSelection()) return;
            confirmed = !!stored && getSavedBranchBindingSignature(stored) === expected;
            if (!confirmed) throw new Error('The branch bindings and ownership marker were not confirmed in storage.');
        } catch (error) {
            if (error?.code === 'STMB_BRANCH_CHAT_CHANGED') throw error;
            if (stillSameSelection()) warnUnconfirmedBranchSave(error);
        } finally {
            if (!confirmed && stmbData[BRANCH_LOREBOOK_METADATA_KEY] === tentativeMarker) {
                const canRetry = isActiveChat(current) && stillSameSelection();
                if (priorMarker === undefined) delete stmbData[BRANCH_LOREBOOK_METADATA_KEY];
                else stmbData[BRANCH_LOREBOOK_METADATA_KEY] = priorMarker;
                if (canRetry) rememberBranchRetry();
            }
        }
        if (confirmed) deps.logger?.info?.('STMemoryBooks: Branch already owns its Memory Books; nothing copied:', bindings.sourceNames);
    }

    async function saveCopyBindings(metadata, current, marker, bindings, copyNameBySource, selection) {
        const { stillSameSelection, expectUpdatedSelection, deferBranch } = selection;
        const stmbData = getStmbMetadata(metadata, { create: true });
        const priorMarker = stmbData[BRANCH_LOREBOOK_METADATA_KEY];
        const fields = [
            [metadata, 'world_info'], [stmbData, 'manualLorebook'], [stmbData, 'manualCharacterLorebooks'],
            ...(Array.isArray(stmbData.narratorMode?.members)
                ? stmbData.narratorMode.members.filter(member => member && typeof member === 'object')
                    .map(member => [member, 'lorebookName'])
                : []),
        ].map(([object, key]) => [object, key, Object.hasOwn(object, key), object[key]]);
        applyBranchLorebookBindings(metadata, bindings, copyNameBySource);
        setMarker(metadata, marker);
        const stagedMarker = stmbData[BRANCH_LOREBOOK_METADATA_KEY];
        unconfirmedCopyMarkers.add(stagedMarker);
        expectUpdatedSelection();
        const expected = getSavedBranchBindingSignature(metadata);
        let confirmed = false;
        let error;
        try {
            try {
                await deps.saveMetadata?.();
            } catch (saveError) {
                error = saveError;
            }
            if (!stillSameSelection()) return false;
            const stored = (await deps.loadChatRecord?.(current.chatId))?.metadata;
            if (!stillSameSelection()) return false;
            confirmed = !!stored && getSavedBranchBindingSignature(stored) === expected;
            return confirmed;
        } catch (readError) {
            if (readError?.code === 'STMB_BRANCH_CHAT_CHANGED') throw readError;
            error = readError;
            return false;
        } finally {
            if (confirmed) {
                unconfirmedCopyMarkers.delete(stagedMarker);
            } else if (stmbData[BRANCH_LOREBOOK_METADATA_KEY] === stagedMarker) {
                const unchanged = isActiveChat(current) && stillSameSelection();
                if (priorMarker === undefined) delete stmbData[BRANCH_LOREBOOK_METADATA_KEY];
                else stmbData[BRANCH_LOREBOOK_METADATA_KEY] = priorMarker;
                if (unchanged) {
                    for (const [object, key, wasPresent, value] of fields) {
                        if (wasPresent) object[key] = value;
                        else delete object[key];
                    }
                    expectUpdatedSelection();
                    deferBranch(error || new Error('The copied branch bindings were not confirmed in storage.'));
                }
            }
        }
    }

    function hasCheckedOwnership(current) {
        const marker = current.branchMarker;
        return marker?.status === 'skipped'
            && String(marker.branchChatId || '') === current.chatId
            && marker.reason === 'already-owned'
            && marker.parentBindingChecked === true;
    }

    function getOwnershipBindingSignature(parentChatId, bindings) {
        return JSON.stringify([parentChatId, [...bindings.sourceNames].sort()]);
    }

    function warnRefusedRollback(current) {
        if (hasCompletedChildRollback(deps.getChatMetadata?.(), current.chatId)) return;
        const bindings = resolveActiveLorebookBindings(current);
        if (!bindings) return;
        const signature = getOwnershipBindingSignature(current.mainChat, bindings);
        if (current.branchMarker.checkedBindingSignature !== signature) return;
        const chatKey = deps.getChatKey?.() || current.chatId;
        if (warnedRollbackRefusals.get(chatKey) === signature) return;
        warnedRollbackRefusals.set(chatKey, signature);
        notify('warning', translate(
            'Branch/checkpoint auto-rollback was skipped because independent copies of every active Memory Book could not be verified.',
            'STMemoryBooks_AutoRollbackBranchIsolation',
        ));
    }

    function canRetryBranch(current) {
        if (!current.chatId || !isActiveChat(current)) return false;
        const chatKey = deps.getChatKey?.() || current.chatId;
        const marker = current.branchMarker;
        if (!current.mainChat || current.chatId === current.mainChat || !current.copyEnabled || (
            marker?.branchChatId === current.chatId
            && (marker.status === 'completed' || (
                marker.status === 'skipped' && !hasCheckedOwnership(current)
            ))
        )) {
            branchRetries.delete(chatKey);
            pendingCopyPlans.delete(chatKey);
            deps.accessBranchRetryInTab?.('forget', chatKey);
            return false;
        }
        const selection = getBranchSelectionSignature(current);
        const local = branchRetries.get(chatKey);
        const matchesLocal = local?.includes(selection);
        if (local && !matchesLocal) branchRetries.delete(chatKey);
        if (pendingCopyPlans.get(chatKey)?.selection !== selection) pendingCopyPlans.delete(chatKey);
        return deps.accessBranchRetryInTab?.('match', chatKey, selection) || !!matchesLocal;
    }

    async function processBranch(previous, current, { selectedBindings = null, missingPrimary = null } = {}) {
        const metadata = deps.getChatMetadata?.();
        if (!metadata || processingBranches.has(metadata)) return;
        const chatKey = deps.getChatKey?.() || current.chatId;
        processingBranches.add(metadata);
        branchRetries.delete(chatKey);
        const parentChatId = (selectedBindings || missingPrimary) ? current.mainChat : String(
            (current.branchMarker?.branchChatId === current.chatId
                ? current.branchMarker.parentChatId
                : current.mainChat === previous.chatId ? previous.chatId : current.mainChat) ||
            previous.chatId || '',
        ).trim();
        const checkedParentChatId = current.mainChat || parentChatId;
        const reusingSkip = selectedBindings && current.branchMarker.checkedBindingSignature
            === getOwnershipBindingSignature(checkedParentChatId, selectedBindings);
        const notifyCopying = () => notify(
            'info',
            translate(
                'Copying branch Memory Books. Please do not switch chats until this finishes.',
                'STMemoryBooks_BranchCopyWorking',
            ),
            { timeOut: 0, extendedTimeOut: 0 },
        );
        let progressNotification;
        let deferred = false;
        try {
            if (!reusingSkip) progressNotification = notifyCopying();
            // Resolve the primary book through STMB's established manual/chat-bound
            // selection path. Recapture afterward because manual selection may update
            // the child chat's metadata before returning.
            const resolvedPrimary = !selectedBindings && typeof deps.getEffectiveLorebookName === 'function'
                ? await deps.getEffectiveLorebookName(missingPrimary
                    ? { deferSelection: true, missingLorebook: missingPrimary } : undefined)
                : undefined;
            assertActiveChat(current);
            if (deps.getChatMetadata?.() !== metadata) return;
            const live = captureBranchSelection(current.chatId);
            // A replacement stays provisional until the normal checks and save succeed.
            if (missingPrimary && (!resolvedPrimary || resolvedPrimary === missingPrimary
                || getBranchSelectionSignature(live) !== getBranchSelectionSignature(current))) return;
            const livePrimary = getSelectedPrimary(live);
            if (live.mainChat !== current.mainChat || live.copyEnabled !== current.copyEnabled
                || live.autoRollbackEnabled !== current.autoRollbackEnabled
                || live.manualModeEnabled !== current.manualModeEnabled
                || live.isGroupChat !== current.isGroupChat || live.isNarratorMode !== current.isNarratorMode
                || JSON.stringify(live.branchMarker) !== JSON.stringify(current.branchMarker)) return;
            // A resolver can legitimately set a new book via its selection popup.
            if (resolvedPrimary !== undefined && livePrimary !== getSelectedPrimary(current)
                && String(resolvedPrimary || '').trim() !== livePrimary) return;

            // The live selection may be cleared when retryBindings supplies the book to restore.
            const initialSelection = getBranchSelectionSignature(live);
            let expectedSelection = initialSelection;
            const stillSameSelection = () => {
                assertActiveChat(current);
                return deps.getChatMetadata?.() === metadata
                    && getBranchSelectionSignature(captureBranchSelection(current.chatId)) === expectedSelection;
            };
            const expectUpdatedSelection = () => {
                expectedSelection = getBranchSelectionSignature(captureBranchSelection(current.chatId));
            };
            const rememberBranchRetry = () => {
                deferred = true;
                // A reopen can reload either the original disk state or a later local selection.
                branchRetries.set(chatKey, [initialSelection, getBranchSelectionSignature(captureBranchSelection())]);
            };
            const deferBranch = error => {
                rememberBranchRetry();
                // A reload restores the original selection, not any tentative binding.
                deps.accessBranchRetryInTab?.('remember', chatKey, initialSelection);
                warnUnconfirmedBranchSave(error);
            };
            let parent = null;
            const groupMatchesStorage = () => {
                if (deps.canSaveBranchBindings?.(parent) !== false) return true;
                deferBranch(new Error('The stored group record could not be matched to this tab.'));
                return false;
            };
            const verifyGroupForSave = async () => {
                // The legacy host saves the whole group record even for a failed or unbound branch.
                if (deps.requiresFreshParentForSave?.()) parent = await loadParentBindings(checkedParentChatId);
                return stillSameSelection() && groupMatchesStorage();
            };
            const bindings = selectedBindings
                || resolveActiveLorebookBindings(live, resolvedPrimary)
                || (current.branchMarker?.status === 'failed'
                    ? cloneValue(current.branchMarker.retryBindings || null)
                    : null);
            if (!bindings) {
                if (!await verifyGroupForSave()) return;
                setMarker(metadata, {
                    status: 'skipped',
                    parentChatId,
                    branchChatId: current.chatId,
                    skippedAt: new Date().toISOString(),
                    mappings: [],
                });
                expectUpdatedSelection();
                await deps.saveMetadata?.();
                if (!stillSameSelection()) return;
                notify(
                    'warning',
                    translate(
                        'Branch created, but no active Memory Book was bound, so nothing was copied.',
                        'STMemoryBooks_BranchCopyNoBinding',
                    ),
                );
                return;
            }

            const refuseCopyWithPendingRollback = data => {
                if (!hasPendingChildRollbackPlan(data, current.chatId)
                    || hasCompletedChildRollback(metadata, current.chatId)) return false;
                warnedRollbackRefusals.set(chatKey, getOwnershipBindingSignature(current.mainChat, bindings));
                notify('warning', translate(
                    'This branch has an unfinished Memory Book rollback. Restore its original Memory Book bindings to resume recovery.',
                    'STMemoryBooks_BranchCopyRestoreRollbackBindings',
                ));
                return true;
            };

            let mappings = [];
            let recheckingSource = !!reusingSkip;
            try {
                const sourceDataByName = new Map();
                for (const sourceName of bindings.sourceNames) {
                    const data = await deps.loadWorldInfo?.(sourceName);
                    if (!stillSameSelection()) return;
                    if (!data) {
                        throw new Error(formatText(
                            translate('Memory Book "{{name}}" could not be loaded.', 'STMemoryBooks_BranchCopyLoadFailed'),
                            { name: sourceName },
                        ));
                    }
                    // A rollback plan is tied to the original names and copy marker.
                    if (refuseCopyWithPendingRollback(data)) return;
                    sourceDataByName.set(sourceName, cloneValue(data));
                }

                // Check the book contents and the parent bindings before keeping the books.
                // A matching interrupted rollback must resume on an independent copy.
                const recoveryBoundary = isChildChatForAutoRollback(current)
                    && !hasCompletedChildRollback(metadata, current.chatId) ? deps.getMessageCount?.() ?? 0 : 0;
                const entriesSupportOwnership = () => bindings.sourceNames.length > 0
                    && bindings.sourceNames.every(name => {
                        const data = sourceDataByName.get(name);
                        return isLorebookOwnedByChat(data, current.chatId, checkedParentChatId)
                            && !hasPendingChildUnhide(data, current.chatId, recoveryBoundary);
                    });
                const refreshSources = async () => {
                    recheckingSource = true;
                    for (const name of bindings.sourceNames) {
                        const data = await deps.loadWorldInfo(name, sourceDataByName.get(name));
                        if (!stillSameSelection()) return false;
                        if (!data) throw new Error(`Could not recheck Memory Book "${name}".`);
                        if (refuseCopyWithPendingRollback(data)) return false;
                        sourceDataByName.set(name, data);
                    }
                    recheckingSource = false;
                    return true;
                };
                // A stale legacy group cannot save a new binding. Check it
                // before creating copies so each retry does not leave another.
                if (reusingSkip || entriesSupportOwnership() || deps.requiresFreshParentForSave?.()) {
                    parent = await loadParentBindings(checkedParentChatId);
                    if (!stillSameSelection()) return;
                    const parentUnavailableForSkip = reusingSkip && !parent?.books;
                    if (!parentUnavailableForSkip && !groupMatchesStorage()) return;
                    // The source books may have changed while the parent was read.
                    if (!await refreshSources()) return;
                    // Keep an existing skip through an unavailable parent only
                    // if the refreshed books still support child ownership.
                    if (parentUnavailableForSkip && (entriesSupportOwnership() || !groupMatchesStorage())) return;
                }
                recheckingSource = false;
                if (areBooksSeparateFromParent(parent, bindings.sourceNames) && entriesSupportOwnership()) {
                    if (reusingSkip) return;
                    if (!await verifyGroupForSave()) return;
                    if (deps.requiresFreshParentForSave?.() && (!await refreshSources() || !groupMatchesStorage())) return;
                    if (areBooksSeparateFromParent(parent, bindings.sourceNames) && entriesSupportOwnership()) {
                        await saveOwnedSkip(metadata, current, {
                            status: 'skipped',
                            reason: 'already-owned',
                            parentBindingChecked: true,
                            checkedBindingSignature: getOwnershipBindingSignature(checkedParentChatId, bindings),
                            parentChatId,
                            branchChatId: current.chatId,
                            skippedAt: new Date().toISOString(),
                            mappings: [],
                        }, bindings, { stillSameSelection, expectUpdatedSelection, rememberBranchRetry });
                        return;
                    }
                }

                if (reusingSkip) progressNotification = notifyCopying();
                const prepareCopies = plan => {
                    const copyNameBySource = new Map(plan.mappings.map(item => [item.sourceName, item.copyName]));
                    const copies = plan.mappings.map(mapping => [mapping.copyName, cloneLorebookForBranch(
                        sourceDataByName.get(mapping.sourceName), {
                            parentChatId,
                            branchChatId: current.chatId,
                            copyNameBySource,
                        },
                    )]);
                    return { plan, copyNameBySource, copies };
                };
                const readStoredCopy = async name => {
                    try {
                        return await deps.loadWorldInfo(name);
                    } catch (error) {
                        if (error?.code === 'STMB_BRANCH_SOURCE_MISSING') {
                            if (!error.hasCachedBook) return null;
                            // Creating this file would also replace a possible local draft.
                            error.code = 'STMB_BRANCH_SOURCE_CONFLICT';
                        }
                        throw error;
                    }
                };
                const copiesMatchStorage = async copies => {
                    for (const [name, expected] of copies) {
                        const stored = await readStoredCopy(name);
                        if (!stillSameSelection()) return null;
                        if (!stored || fingerprintRegenerationValue(stored) !== fingerprintRegenerationValue(expected)) return false;
                    }
                    return true;
                };
                // A deferred picker does not change chat metadata until its save.
                // Include its actual choice when identifying a previous attempt.
                const source = JSON.stringify(bindings);
                const localPlan = pendingCopyPlans.get(chatKey);
                const pendingNumber = localPlan?.selection === initialSelection && localPlan.source === source
                    ? localPlan.branchNumber
                    : deps.accessBranchRetryInTab?.('copy', chatKey, initialSelection, { source });
                let prepared;
                const occupied = deps.getWorldNames?.() || [];
                const oldNames = [];
                if (Number.isInteger(pendingNumber) && pendingNumber > 0 && pendingNumber <= 999999) {
                    const candidate = prepareCopies(planBranchLorebookCopies(
                        bindings.sourceNames, current.branchMarker, [], pendingNumber,
                    ));
                    recheckingSource = true;
                    const matched = await copiesMatchStorage(candidate.copies);
                    if (matched === null) return;
                    recheckingSource = false;
                    if (matched) prepared = candidate;
                    else oldNames.push(...candidate.copies.map(([name]) => name));
                }
                if (!prepared) {
                    prepared = prepareCopies(planBranchLorebookCopies(
                        bindings.sourceNames, current.branchMarker, [...occupied, ...oldNames],
                    ));
                    mappings = prepared.plan.mappings;
                    for (const [index, [name, copy]] of prepared.copies.entries()) {
                        recheckingSource = true;
                        const occupiedBook = await readStoredCopy(name);
                        if (!stillSameSelection()) return;
                        if (occupiedBook) {
                            await deps.updateWorldInfoList?.();
                            if (!stillSameSelection()) return;
                            deferBranch(new Error(`A proposed branch Memory Book "${name}" already exists.`));
                            return;
                        }
                        recheckingSource = false;
                        await deps.saveWorldInfo?.(name, copy, true);
                        if (index + 1 < prepared.copies.length && !stillSameSelection()) return;
                    }
                    const { branchNumber } = prepared.plan;
                    pendingCopyPlans.set(chatKey, { selection: initialSelection, branchNumber, source });
                    branchRetries.set(chatKey, [initialSelection]);
                    deps.accessBranchRetryInTab?.('rememberCopy', chatKey, initialSelection, { branchNumber, source });
                    if (!stillSameSelection()) return;
                    await deps.updateWorldInfoList?.();
                    if (!stillSameSelection()) return;
                }
                const { plan, copyNameBySource, copies } = prepared;
                mappings = plan.mappings;
                if (!await verifyGroupForSave()) return;
                recheckingSource = true;
                const matched = await copiesMatchStorage(copies);
                if (matched === null) return;
                if (!matched) {
                    deferBranch(new Error('The saved branch Memory Book copies could not be confirmed.'));
                    return;
                }
                recheckingSource = false;
                if (!groupMatchesStorage()) return;
                if (!await saveCopyBindings(metadata, current, {
                    status: 'completed',
                    parentChatId,
                    branchChatId: current.chatId,
                    branchNumber: plan.branchNumber,
                    completedAt: new Date().toISOString(),
                    mappings: cloneValue(mappings),
                }, bindings, copyNameBySource, { stillSameSelection, expectUpdatedSelection, deferBranch })) return;
                if (!stillSameSelection()) return;
                await deps.afterSuccess?.();
                if (!stillSameSelection()) return;

                if (mappings.length === 1) {
                    notify('success', formatText(
                        translate(
                            'Created and bound branch Memory Book "{{name}}".',
                            'STMemoryBooks_BranchCopySuccess',
                        ),
                        { name: mappings[0].copyName },
                    ));
                } else {
                    notify('success', formatText(
                        translate(
                            'Created and bound {{count}} branch Memory Books for "{{chat}}".',
                            'STMemoryBooks_BranchCopySuccessMultiple',
                        ),
                        { count: mappings.length, chat: current.chatId },
                    ));
                }
                deps.logger?.info?.('STMemoryBooks: Branch Memory Books copied and rebound:', mappings);
            } catch (error) {
                if (error?.code === 'STMB_BRANCH_CHAT_CHANGED') {
                    notify('warning', error.message);
                    return;
                }
                if (!stillSameSelection()) return;
                // Only a confirmed missing manual primary merits opening the picker.
                if (!missingPrimary && live.manualModeEnabled && !live.lockedLorebookName
                    && error?.code === 'STMB_BRANCH_SOURCE_MISSING' && error.bookName === bindings.primary) {
                    deferred = true; // The picker continues this same attempt.
                    return error.bookName;
                }
                if (recheckingSource || [
                    'STMB_BRANCH_SOURCE_CONFLICT', 'STMB_BRANCH_SOURCE_UNCONFIRMED', 'STMB_BRANCH_SOURCE_MISSING',
                ].includes(error?.code)) {
                    deferBranch(error);
                    return;
                }
                deps.logger?.error?.('STMemoryBooks: Failed to copy branch Memory Books:', error);
                const persistFailure = await verifyGroupForSave();
                if (!stillSameSelection()) return;
                const failureSaved = await saveFailureState(previous, current, bindings, error, mappings, persistFailure);
                if (!persistFailure && isActiveChat(current) && deps.getChatMetadata?.() === metadata) {
                    rememberBranchRetry();
                }
                if (!failureSaved) notify('warning', createActiveChatChangedError().message);
            }
        } catch (error) {
            if (error?.code === 'STMB_BRANCH_CHAT_CHANGED') {
                notify('warning', error.message);
                return;
            }
            throw error;
        } finally {
            if (!deferred && isActiveChat(current) && deps.getChatMetadata?.() === metadata) {
                pendingCopyPlans.delete(chatKey);
                branchRetries.delete(chatKey);
                deps.accessBranchRetryInTab?.('forget', chatKey);
            }
            processingBranches.delete(metadata);
            clearNotification(progressNotification);
        }
    }

    function getVerifiedCopyNames(current) {
        const liveMarker = getStmbMetadata(deps.getChatMetadata?.())?.[BRANCH_LOREBOOK_METADATA_KEY];
        if (unconfirmedCopyMarkers.has(liveMarker)) return null;
        const marker = current.branchMarker;
        if (marker?.status !== 'completed' || String(marker.branchChatId || '') !== current.chatId) return null;
        const bindings = resolveActiveLorebookBindings(current);
        if (!bindings || !Array.isArray(marker.mappings) || !bindings.sourceNames.every(name =>
            marker.mappings.some(mapping => String(mapping?.copyName || '') === name))) return null;
        return bindings.sourceNames;
    }

    function getOmittedBranchCopyNames(current, metadata) {
        const marker = current.branchMarker;
        if (marker?.status !== 'completed' || String(marker.branchChatId || '') !== current.chatId
            || !Array.isArray(marker.mappings) || hasCompletedChildRollback(metadata, current.chatId)) return [];
        const activeNames = new Set(resolveActiveLorebookBindings(current)?.sourceNames || []);
        return Array.from(new Set(marker.mappings.map(mapping => String(mapping?.copyName || ''))))
            .filter(name => name && !activeNames.has(name));
    }

    function isSameBranchSelection(current, metadata) {
        return isActiveChat(current) && deps.getChatMetadata?.() === metadata
            && getBranchSelectionSignature(captureBranchSelection()) === getBranchSelectionSignature(current);
    }

    async function canContinueWithOmittedCopies(current, metadata, omittedCopies) {
        for (const name of omittedCopies) {
            let data;
            try {
                data = await deps.loadWorldInfo?.(name);
            } catch {
                data = null;
            }
            if (!isSameBranchSelection(current, metadata)) return false;
            if (!data?.entries || typeof data.entries !== 'object' || Array.isArray(data.entries)) {
                notify('warning', formatText(
                    translate('Memory Book "{{name}}" could not be loaded.', 'STMemoryBooks_BranchCopyLoadFailed'),
                    { name },
                ));
                return false;
            }
            if (hasPendingChildRollbackPlan(data, current.chatId)) {
                notify('warning', translate(
                    'This branch has an unfinished Memory Book rollback. Restore its original Memory Book bindings to resume recovery.',
                    'STMemoryBooks_BranchCopyRestoreRollbackBindings',
                ));
                return false;
            }
        }
        return true;
    }

    const controller = {
        initialize() {
            previousSnapshot = capture();
            // The host may have loaded the chat before registering CHAT_CHANGED.
            if (previousSnapshot.mainChat && canRetryBranch(previousSnapshot)) {
                const initial = previousSnapshot;
                const metadata = deps.getChatMetadata?.();
                return controller.handleChatChanged(initial.chatId).then(async result => {
                    // An early count refresh can finish while the picker is open.
                    // A verified copy and normal CHAT_CHANGED already refresh their counts.
                    if (isActiveChat(initial) && deps.getChatMetadata?.() === metadata) {
                        const current = captureBranchSelection();
                        const books = snapshot => JSON.stringify(resolveActiveLorebookBindings(snapshot)?.sourceNames);
                        if (!getVerifiedCopyNames(current) && books(initial) !== books(current)) {
                            await deps.refreshMemoryCounts?.();
                        }
                    }
                    return result;
                }).catch(error => {
                    deps.logger?.error?.('STMemoryBooks: Could not resume deferred branch copying:', error);
                });
            }
        },
        getPreviousSnapshot() {
            return previousSnapshot;
        },
        hasVerifiedCopies(chatId) {
            return !!getVerifiedCopyNames(captureBranchSelection(chatId));
        },
        getVerifiedCopyNames(chatId) {
            return getVerifiedCopyNames(captureBranchSelection(chatId));
        },
        async verifyParentIsolation(parentChatId, copyNames) {
            return areBooksSeparateFromParent(await loadParentBindings(parentChatId), copyNames);
        },
        async handleChatChanged(chatId = null) {
            const metadata = deps.getChatMetadata?.();
            if (processingBranches.has(metadata)) return false;
            const current = capture(chatId);
            const previous = previousSnapshot;
            previousSnapshot = current;
            const autoRollbackRequested = !!current.autoRollbackEnabled
                && !!current.chatId && !!current.mainChat && current.chatId !== current.mainChat;
            const autoRollbackChild = isChildChatForAutoRollback(current);
            const alreadyCopied = !!getVerifiedCopyNames(current);
            const checkedOwnership = hasCheckedOwnership(current);
            const recheckOwnership = current.copyEnabled && !!current.mainChat
                && current.chatId !== current.mainChat && checkedOwnership;
            const retryBranch = canRetryBranch(current);
            const alreadySkipped = current.branchMarker?.status === 'skipped'
                && String(current.branchMarker.branchChatId || '') === current.chatId
                && (current.branchMarker.reason !== 'already-owned' || checkedOwnership);
            if (autoRollbackRequested && !current.copyEnabled) {
                notify('warning', translate(
                    'Auto-rollback for this branch or checkpoint was skipped because Memory Book copying is disabled.',
                    'STMemoryBooks_AutoRollbackBranchCopyDisabled',
                ));
                return false;
            }
            const shouldCopy = !alreadySkipped && (retryBranch || shouldCopyForChatChange(previous, current));
            const omittedCopies = autoRollbackChild || shouldCopy
                ? getOmittedBranchCopyNames(current, metadata)
                : [];
            if (omittedCopies.length > 0) {
                // Keep the guard until this event can make its copy or rollback decision.
                processingBranches.add(metadata);
                try {
                    const canContinue = await canContinueWithOmittedCopies(current, metadata, omittedCopies);
                    if (!canContinue || !isSameBranchSelection(current, metadata)) return false;
                } finally {
                    processingBranches.delete(metadata);
                }
            }

            let missingPrimary;
            if (recheckOwnership) {
                const selectedBindings = resolveActiveLorebookBindings(current);
                if (selectedBindings) missingPrimary = await processBranch(previous || current, current, { selectedBindings });
            } else if ((autoRollbackChild && !alreadyCopied && !alreadySkipped) || shouldCopy) {
                missingPrimary = await processBranch(previous || current, current);
            }
            if (missingPrimary && isSameBranchSelection(current, metadata)) {
                await processBranch(previous || current, current, { missingPrimary });
            }
            const refreshed = capture();
            if (autoRollbackChild && isChildChatForAutoRollback(refreshed) && refreshed.chatId === current.chatId) {
                if (getVerifiedCopyNames(refreshed)) {
                    const refreshedMetadata = deps.getChatMetadata?.();
                    const refreshedOmittedCopies = isSameBranchSelection(current, metadata)
                        ? []
                        : getOmittedBranchCopyNames(refreshed, refreshedMetadata);
                    if (refreshedOmittedCopies.length > 0) {
                        processingBranches.add(refreshedMetadata);
                        try {
                            const canContinue = await canContinueWithOmittedCopies(
                                refreshed, refreshedMetadata, refreshedOmittedCopies,
                            );
                            if (!canContinue || !isSameBranchSelection(refreshed, refreshedMetadata)) return false;
                        } finally {
                            processingBranches.delete(refreshedMetadata);
                        }
                    }
                    warnedRollbackRefusals.delete(deps.getChatKey?.() || refreshed.chatId);
                    await deps.afterChildReady?.({ chatId: current.chatId, boundary: deps.getMessageCount?.() ?? 0 });
                } else if (hasCheckedOwnership(refreshed)) {
                    warnRefusedRollback(refreshed);
                }
            }
            previousSnapshot = capture();
            return autoRollbackChild || recheckOwnership || retryBranch || shouldCopyForChatChange(previous, current);
        },
    };
    return controller;
}
