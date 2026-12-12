// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import { Popup, POPUP_RESULT, POPUP_TYPE } from '../../../popup.js';
import { chat, chat_metadata, eventSource, event_types, saveSettingsDebounced } from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';
import {
    createWorldInfoEntry,
    loadWorldInfo,
    METADATA_KEY,
    reloadEditor,
    saveWorldInfo,
    world_names,
} from '../../../world-info.js';
import { DOMPurify } from '../../../../lib.js';
import { oai_settings } from '../../../openai.js';
import { translate } from '../../../i18n.js';
import { escapeHtml } from '../../../utils.js';
import { getPopupSort, mountTableSort, mountListSort } from './viewSort.js';
import { getEntryByTitle, isMemoryEntry, normalizeLorebookEntrySettings } from './addlore.js';
import { validateLorebookRequirement } from './lorebookValidation.js';
import { getHighestMemoryProcessed, getSceneMarkers } from './sceneManager.js';
import { isSidePromptEntryTitle } from './sidePrompts.js';
import { applySelectedRegex, assertProviderDidNotTruncate, requestCompletion } from './stmemory.js';
import { compileScene, createSceneRequest, toReadableText } from './chatcompile.js';
import { validateChatSelection } from './chatSelection.js';
import { showChatMessagePicker } from './chatMessagePicker.js';
import {
    createStmbInFlightTask,
    getCurrentApiInfo,
    getCurrentManualLorebookResolution,
    getStmbStopEpoch,
    getUIModelSettings,
    isStmbStopError,
    markStmbPopup,
    normalizeCompletionSource,
    readIntInput,
    resolveEffectiveConnectionFromProfile,
    throwIfStmbStopped,
    withGoBackButton,
} from './utils.js';
import { getCurrentStmbChatRef, getStmbChatKey, withStmbWriteLane } from './stmbJobs.js';
import {
    DEFAULT_COMPACTION_PROMPT_TEMPLATE,
    DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE,
} from './clipPromptDefaults.js';
import { stableHashString } from './clipReviewPolicy.js';
import {
    areCombineSourcesCurrent,
    buildCombineClipsPrompt,
    DEFAULT_COMBINE_CLIPS_PROMPT,
    isTopicalClipForCombination,
    snapshotCombineSource,
    unionClipKeywords,
    validateCombineClipsPrompt,
} from './combineClipsPolicy.js';
import { DEFAULT_CLIP_FORMAT, getClipFormatKind, readFormattedClip, renderClipFormat, setClipFormat, validateClipFormat } from './clipFormatPolicy.js';
import {
    buildTopicalCatchupChunks,
    isInsufficientTopicalDraft,
    topicalTemplateCarriesExistingClip,
} from './topicalCatchupPolicy.js';

export {
    DEFAULT_COMPACTION_PROMPT_TEMPLATE,
    DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE,
} from './clipPromptDefaults.js';
export { stableHashString } from './clipReviewPolicy.js';

const MODULE_NAME = 'STMemoryBooks-ClipManager';
const CREATE_NEW_VALUE = '__stmb_create_new_clip_entry__';
const TOKEN_WARNING_THRESHOLD = 500;
const FLOATING_CLIP_X_OFFSET = 6;
const FLOATING_CLIP_Y_OFFSET = -4;
const FLOATING_CLIP_VIEWPORT_PADDING = 8;

export const STMB_CLIP_TITLE_SUFFIX = ' [STMB Clip]';

let floatingClipButton = null;
let floatingClipSelection = '';
let floatingClipListenersBound = false;
let floatingClipUpdateTimer = null;

function tr(key, fallback, params = null) {
    let value = translate(fallback, key);
    if (params) {
        value = value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, name) => {
            const replacement = params[name];
            return replacement === undefined || replacement === null ? '' : String(replacement);
        });
    }
    return value;
}

function getTopicalClipEntrySettings() {
    const raw = extension_settings.STMemoryBooks?.moduleSettings?.topicalClipEntrySettings || {};
    return normalizeLorebookEntrySettings(raw, { position: 0, orderMode: 'auto', orderValue: 100, reverseStart: 9999 });
}

function getClipFormat(kind) {
    const value = getModuleSettings()[kind === 'combined' ? 'combinedClipFormat' : 'topicalClipFormat'];
    return typeof value === 'string' && value ? value : DEFAULT_CLIP_FORMAT;
}

function applyClipInsertion(entry, settings) {
    if (!settings?.enabled) return;
    entry.position = settings.position;
    if (settings.position === 7) entry.outletName = settings.outletName;
    else delete entry.outletName;
    if (settings.orderMode === 'manual') entry.order = settings.orderValue;
    if (settings.orderMode === 'reverse') entry.order = settings.reverseStart;
}

function readClipInsertionControls(dlg, prefix) {
    const enabled = !!dlg.querySelector(`#${prefix}-entry-settings-enabled`)?.checked;
    const position = Number(dlg.querySelector(`#${prefix}-entry-position`)?.value || 0);
    const outletName = String(dlg.querySelector(`#${prefix}-entry-outlet-name`)?.value || '').trim();
    if (enabled && position === 7 && !outletName) throw new Error(tr('STMemoryBooks_Clip_OutletNameRequired', 'Enter an Outlet Name.'));
    return { ...normalizeLorebookEntrySettings({
        ...getTopicalClipEntrySettings(), position, outletName,
        orderMode: dlg.querySelector(`#${prefix}-entry-order-mode`)?.value || 'auto',
        orderValue: readIntInput(dlg.querySelector(`#${prefix}-entry-order-value`), 100),
    }, getTopicalClipEntrySettings()), enabled };
}

function setupClipInsertionControls(dlg, prefix) {
    const settings = getTopicalClipEntrySettings();
    const enabled = dlg.querySelector(`#${prefix}-entry-settings-enabled`);
    const panel = dlg.querySelector(`#${prefix}-entry-settings`);
    const position = dlg.querySelector(`#${prefix}-entry-position`);
    const outlet = dlg.querySelector(`#${prefix}-entry-outlet-name-row`);
    enabled.checked = !!getModuleSettings().topicalClipEntrySettings?.enabled;
    position.value = String(settings.position);
    dlg.querySelector(`#${prefix}-entry-outlet-name`).value = settings.outletName;
    dlg.querySelector(`#${prefix}-entry-order-mode`).value = settings.orderMode;
    dlg.querySelector(`#${prefix}-entry-order-value`).value = String(settings.orderValue);
    const refresh = () => { panel.hidden = !enabled.checked; outlet.hidden = position.value !== '7'; };
    enabled.addEventListener('change', refresh);
    position.addEventListener('change', refresh);
    refresh();
}

function buildClipInsertionControls(prefix) {
    return `<div class="world_entry_form_control">
        <label class="checkbox_label"><input id="${prefix}-entry-settings-enabled" type="checkbox" /> <span>${escapeHtml(tr('STMemoryBooks_TopicalClip_OverrideEntrySettings', 'Override insertion position and order'))}</span></label>
        <div id="${prefix}-entry-settings" hidden>
            <label><span>${escapeHtml(tr('STMemoryBooks_InsertionPosition', 'Insertion Position'))}</span><select id="${prefix}-entry-position" class="text_pole"><option value="0">${escapeHtml(tr('STMemoryBooks_CharUp', '↑Char'))}</option><option value="1">${escapeHtml(tr('STMemoryBooks_CharDown', '↓Char'))}</option><option value="5">${escapeHtml(tr('STMemoryBooks_EMUp', '↑EM'))}</option><option value="6">${escapeHtml(tr('STMemoryBooks_EMDown', '↓EM'))}</option><option value="2">${escapeHtml(tr('STMemoryBooks_ANUp', '↑AN'))}</option><option value="3">${escapeHtml(tr('STMemoryBooks_ANDown', '↓AN'))}</option><option value="7">${escapeHtml(tr('STMemoryBooks_Outlet', 'Outlet'))}</option></select></label>
            <label id="${prefix}-entry-outlet-name-row" hidden><span>${escapeHtml(tr('STMemoryBooks_OutletName', 'Outlet Name'))}</span><input id="${prefix}-entry-outlet-name" class="text_pole" type="text" /></label>
            <label><span>${escapeHtml(tr('STMemoryBooks_Order', 'Order'))}</span><select id="${prefix}-entry-order-mode" class="text_pole"><option value="auto">${escapeHtml(tr('STMemoryBooks_ClipReview_ModeAutomatic', 'Automatic'))}</option><option value="reverse">${escapeHtml(tr('STMemoryBooks_Reverse', 'Reverse'))}</option><option value="manual">${escapeHtml(tr('STMemoryBooks_Manual', 'Manual'))}</option></select></label>
            <label><span>${escapeHtml(tr('STMemoryBooks_OrderValue', 'Order value'))}</span><input id="${prefix}-entry-order-value" type="number" class="text_pole" min="0" max="9999" /></label>
        </div></div>`;
}

async function showClipTemplateEditor(kind) {
    const isPrompt = kind === 'prompt';
    const isCombined = kind === 'combined' || isPrompt;
    const title = isPrompt
        ? tr('STMemoryBooks_CombineClips_EditPrompt', 'Edit Combine Clips Prompt')
        : isCombined ? tr('STMemoryBooks_CombineClips_EditFormat', 'Edit Combined Format')
            : tr('STMemoryBooks_TopicalClip_EditFormat', 'Edit Topical Format');
    const key = isPrompt ? 'combineClipsPromptTemplate' : isCombined ? 'combinedClipFormat' : 'topicalClipFormat';
    const defaultValue = isPrompt ? DEFAULT_COMBINE_CLIPS_PROMPT : DEFAULT_CLIP_FORMAT;
    const stored = getModuleSettings()[key];
    const popup = new Popup(DOMPurify.sanitize(`
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(isPrompt
            ? tr('STMemoryBooks_CombineClips_PromptHelp', 'Use {{SOURCE_CLIPS}} exactly once. {{TITLE}} is optional.')
            : tr('STMemoryBooks_Clip_FormatHelp', 'Use {{CONTENT}} exactly once. {{TITLE}} is optional.'))}</p>
        <textarea id="stmb-clip-template-text" class="text_pole textarea_compact" rows="14">${escapeHtml(stored || defaultValue)}</textarea>
        ${isPrompt ? '' : `<label class="world_entry_form_control"><h4>${escapeHtml(tr('STMemoryBooks_Clip_FormatPreview', 'Preview'))}</h4><textarea id="stmb-clip-template-preview" class="text_pole stmb-clip-preview" rows="5" readonly></textarea></label>`}
        <div class="buttons_block justifyCenter gap10px">
            <button id="stmb-clip-template-save" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_Clip_SaveTemplate', 'Save'))}</button>
            <button id="stmb-clip-template-reset" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_Compaction_ResetPrompt', 'Reset to Default'))}</button>
            <button id="stmb-clip-template-cancel" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_Cancel', 'Cancel'))}</button>
        </div>`), POPUP_TYPE.TEXT, '', { wide: true, large: true, okButton: false, cancelButton: false });
    markStmbPopup(popup);
    const promise = popup.show();
    const textarea = popup.dlg.querySelector('#stmb-clip-template-text');
    const preview = popup.dlg.querySelector('#stmb-clip-template-preview');
    const updatePreview = () => {
        if (!preview) return;
        try { preview.value = renderClipFormat(textarea.value,
            tr('STMemoryBooks_TopicalClip_Title', 'Topical Clip'),
            tr('STMemoryBooks_Clip_SelectedText', 'Selected text')); }
        catch { preview.value = tr('STMemoryBooks_Clip_FormatRequired', 'The format must contain {{CONTENT}} exactly once.'); }
    };
    textarea.addEventListener('input', updatePreview);
    updatePreview();
    popup.dlg.querySelector('#stmb-clip-template-save').addEventListener('click', () => {
        try {
            const value = isPrompt ? validateCombineClipsPrompt(textarea.value) : validateClipFormat(textarea.value);
            getModuleSettings()[key] = value === defaultValue ? '' : value;
            saveSettingsDebounced();
            popup.completeAffirmative();
        } catch {
            toastr.error(isPrompt
                ? tr('STMemoryBooks_CombineClips_PromptRequired', 'The Combine Clips prompt must contain {{SOURCE_CLIPS}} exactly once.')
                : tr('STMemoryBooks_Clip_FormatRequired', 'The format must contain {{CONTENT}} exactly once.'), 'STMemoryBooks');
        }
    });
    popup.dlg.querySelector('#stmb-clip-template-reset').addEventListener('click', () => { textarea.value = defaultValue; updatePreview(); });
    popup.dlg.querySelector('#stmb-clip-template-cancel').addEventListener('click', () => popup.completeCancelled());
    await promise;
}

function populateCompactionPromptButton(popup) {
    const container = popup.dlg?.querySelector('#stmb-compaction-prompt-buttons');
    if (!container) return;

    const compactionPromptButtons = [
        {
            text: tr('STMemoryBooks_Compaction_EditPrompt', 'Edit Compaction Prompt'),
            id: 'stmb-edit-compaction-prompt',
            action: () => {
                void showCompactionPromptEditorPopup();
            },
        },
    ];

    container.innerHTML = '';
    compactionPromptButtons.forEach((buttonConfig) => {
        const button = document.createElement('div');
        button.className = 'menu_button interactable whitespacenowrap';
        button.id = buttonConfig.id;
        button.textContent = buttonConfig.text;
        button.addEventListener('click', buttonConfig.action);
        container.appendChild(button);
    });
}

function estimateTokens(content) {
    return Math.ceil(String(content || '').length / 4);
}

export function isClipEntryTitle(title) {
    return typeof title === 'string' && title.trimEnd().endsWith('[STMB Clip]');
}

export function getClipHeadlineFromTitle(title) {
    const raw = String(title || '').trimEnd();
    if (!isClipEntryTitle(raw)) return raw.trim();
    return raw.slice(0, raw.length - '[STMB Clip]'.length).trim();
}

function validateClipHeadline(headline) {
    const raw = String(headline || '').trim();
    const clean = isClipEntryTitle(raw) ? getClipHeadlineFromTitle(raw) : raw;
    if (!clean) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorEmptyHeadline', 'Entry title / section headline cannot be empty.'));
    }
    if (/[\r\n]/.test(clean) || /[\u0000-\u001F\u007F]/.test(clean)) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorInvalidHeadlineControl', 'Entry title / section headline cannot contain newlines or control characters.'));
    }
    if (clean.includes('[STMB Clip]')) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorInvalidHeadlineSuffix', 'Entry title / section headline cannot contain [STMB Clip].'));
    }
    if (clean.includes('===')) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorInvalidHeadlineMarker', 'Entry title / section headline cannot contain ===.'));
    }
    return clean;
}

export function makeClipEntryTitle(headline) {
    const clean = validateClipHeadline(headline);
    return `${clean}${STMB_CLIP_TITLE_SUFFIX}`;
}

export function makeClipStartMarker(headline) {
    return `=== ${headline} ===`;
}

export function makeClipEndMarker(headline) {
    return `=== END ${headline} ===`;
}

function stripLeadingBulletMarker(line) {
    return String(line || '').replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, '');
}

function formatClipBullet(text) {
    const lines = String(text || '')
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map(line => stripLeadingBulletMarker(line).trim())
        .filter(Boolean);

    if (lines.length === 0) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorEmptySelectedText', 'Selected text cannot be empty.'));
    }

    const [first, ...rest] = lines;
    return [`- ${first}`, ...rest.map(line => `  ${line}`)].join('\n');
}

export function createClipEntryContent(headline, bulletText) {
    const startMarker = makeClipStartMarker(headline);
    const endMarker = makeClipEndMarker(headline);
    return `${startMarker}\n\n${formatClipBullet(bulletText)}\n\n${endMarker}`;
}

function normalizeBulletForDuplicate(text) {
    return stripLeadingBulletMarker(String(text || ''))
        .trim()
        .replace(/\s+/g, ' ');
}

function collectBulletBlocks(content) {
    const blocks = [];
    let current = null;
    const lines = String(content || '').replace(/\r\n?/g, '\n').split('\n');

    for (const line of lines) {
        if (/^\s*-\s+/.test(line)) {
            if (current) blocks.push(current.join('\n'));
            current = [line];
        } else if (current && /^\s{2,}\S/.test(line)) {
            current.push(line);
        } else if (current) {
            blocks.push(current.join('\n'));
            current = null;
        }
    }

    if (current) blocks.push(current.join('\n'));
    return blocks;
}

function hasDuplicateBullet(content, bulletText) {
    const target = normalizeBulletForDuplicate(bulletText);
    return collectBulletBlocks(content).some(block => normalizeBulletForDuplicate(block) === target);
}

function appendBulletBeforeEndMarker(content, headline, bulletText) {
    const endMarker = makeClipEndMarker(headline);
    const endIndex = String(content || '').indexOf(endMarker);
    if (endIndex < 0) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorMissingEndMarker', 'Expected clip end marker was not found.'));
    }

    const before = String(content || '').slice(0, endIndex).replace(/[ \t]*$/g, '');
    const after = String(content || '').slice(endIndex);
    const separator = before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    return `${before}${separator}${formatClipBullet(bulletText)}\n\n${after}`;
}

function getWrapperMarkerHeadlines(content, kind) {
    const pattern = kind === 'end'
        ? /^=== END (.+) ===$/gm
        : /^=== (?!END )(.+) ===$/gm;
    return Array.from(String(content || '').matchAll(pattern), match => match[1]);
}

function analyzeClipWrapper(content, headline) {
    const text = String(content || '');
    const startMarker = makeClipStartMarker(headline);
    const endMarker = makeClipEndMarker(headline);
    const startIndex = text.indexOf(startMarker);
    const endIndex = text.indexOf(endMarker);
    const startHeadlines = getWrapperMarkerHeadlines(text, 'start');
    const endHeadlines = getWrapperMarkerHeadlines(text, 'end');

    if (startIndex >= 0 && endIndex > startIndex) {
        return { type: 'valid' };
    }

    if (startHeadlines.length > 1 || endHeadlines.length > 1) {
        return { type: 'multiple' };
    }

    if (startHeadlines.length === 1 && endHeadlines.length === 1) {
        return { type: 'mismatch', wrapperHeadline: startHeadlines[0], wrapperEndHeadline: endHeadlines[0] };
    }

    return { type: 'none' };
}

function replaceSingleWrapperHeadline(content, fromHeadline, toHeadline, fromEndHeadline = fromHeadline) {
    return String(content || '')
        .replace(makeClipStartMarker(fromHeadline), makeClipStartMarker(toHeadline))
        .replace(makeClipEndMarker(fromEndHeadline), makeClipEndMarker(toHeadline));
}

function stripWrapperMarkerLines(content) {
    return String(content || '')
        .replace(/^=== (?!END ).+ ===\s*$/gm, '')
        .replace(/^=== END .+ ===\s*$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function convertExistingContentToWrappedContent(content, headline, bulletText) {
    const existing = String(content || '').trim();
    if (!existing) return createClipEntryContent(headline, bulletText);
    return `${makeClipStartMarker(headline)}\n\n${existing}\n\n${formatClipBullet(bulletText)}\n\n${makeClipEndMarker(headline)}`;
}

function normalizeSelectedText(text) {
    return String(text || '')
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t\f\v]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function nodeIsInside(node, container) {
    if (!node || !container) return false;
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return !!element && container.contains(element);
}

function getElementForNode(node) {
    if (!node) return null;
    return node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
}

function getSelectionChatMessage(selection) {
    const anchorMessage = getElementForNode(selection?.anchorNode)?.closest?.('#chat .mes[mesid]');
    const focusMessage = getElementForNode(selection?.focusNode)?.closest?.('#chat .mes[mesid]');
    return anchorMessage && anchorMessage === focusMessage ? anchorMessage : anchorMessage || focusMessage || null;
}

function getSelectionDirection(selection) {
    const messageElement = getSelectionChatMessage(selection);
    const element = getElementForNode(selection?.focusNode) || messageElement;
    const direction = element ? getComputedStyle(element).direction : 'ltr';
    return direction === 'rtl' ? 'rtl' : 'ltr';
}

function getSelectionAttachRect(range, direction = 'ltr') {
    const rects = Array.from(range.getClientRects())
        .filter(rect => rect.width > 0 && rect.height > 0);

    if (rects.length > 0) {
        return direction === 'rtl' ? rects[0] : rects[rects.length - 1];
    }

    return range.getBoundingClientRect();
}

function isFloatingClipEnabled() {
    return extension_settings?.STMemoryBooks?.moduleSettings?.showFloatingClipButton !== false;
}

function getSelectedChatText(messageElement = null, options = {}) {
    if (options.requireFloatingEnabled && !isFloatingClipEnabled()) {
        throw new Error(tr('STMemoryBooks_Clip_FloatingDisabled', 'Floating Clip button is disabled.'));
    }

    const selection = window.getSelection?.();
    if (!selection || selection.rangeCount === 0) {
        throw new Error(tr('STMemoryBooks_Clip_NoHighlightedText', 'Highlight text in the chat first, then click Clip.'));
    }

    const rawText = selection?.toString?.() || '';
    const selectedText = normalizeSelectedText(rawText);

    if (!selectedText) {
        throw new Error(tr('STMemoryBooks_Clip_NoHighlightedText', 'Highlight text in the chat first, then click Clip.'));
    }

    const chatElement = document.querySelector('#chat');
    if (!chatElement || !nodeIsInside(selection.anchorNode, chatElement) || !nodeIsInside(selection.focusNode, chatElement)) {
        throw new Error(tr('STMemoryBooks_Clip_SelectionOutsideChat', 'Selected text must be inside the chat.'));
    }

    if (messageElement && (!nodeIsInside(selection.anchorNode, messageElement) || !nodeIsInside(selection.focusNode, messageElement))) {
        throw new Error(tr('STMemoryBooks_Clip_SelectionOutsideMessage', 'Select text inside the message you are clipping.'));
    }

    return selectedText;
}

function getFloatingSelectionState() {
    if (!isFloatingClipEnabled()) return null;

    const selection = document.getSelection?.();
    if (!selection || selection.rangeCount === 0) return null;

    const selectedText = normalizeSelectedText(selection.toString?.() || '');
    if (!selectedText) return null;

    const chatElement = document.querySelector('#chat');
    if (!chatElement || !nodeIsInside(selection.anchorNode, chatElement) || !nodeIsInside(selection.focusNode, chatElement)) {
        return null;
    }

    const messageElement = getSelectionChatMessage(selection);
    if (!messageElement) return null;

    const range = selection.getRangeAt(0);
    const direction = getSelectionDirection(selection);
    const rect = getSelectionAttachRect(range, direction);
    if (!rect || (rect.width === 0 && rect.height === 0)) return null;

    return { selectedText, rect, direction, messageElement };
}

function getClipEntries(lorebookData) {
    return Object.values(lorebookData?.entries || {})
        .filter(entry => isClipEntryTitle(entry?.comment || ''))
        .sort((a, b) => String(a.comment || '').localeCompare(String(b.comment || '')));
}

function getClipEntryByFinalTitle(lorebookData, title) {
    const exact = getEntryByTitle(lorebookData, title);
    if (exact) return exact;

    const normalizedTitle = String(title || '').trimEnd();
    return Object.values(lorebookData?.entries || {})
        .find(entry => isClipEntryTitle(entry?.comment || '') && String(entry.comment || '').trimEnd() === normalizedTitle) || null;
}

function parseKeywords(text) {
    return String(text || '')
        .split(',')
        .map(keyword => keyword.trim())
        .filter(Boolean);
}

function shouldRefreshEditor() {
    return extension_settings?.STMemoryBooks?.moduleSettings?.refreshEditor !== false;
}

async function saveLorebook(lorebookName, lorebookData) {
    await saveWorldInfo(lorebookName, lorebookData, true);
    if (shouldRefreshEditor()) {
        // The write above is already committed; a failed editor refresh must not be reported as a failed save.
        try {
            await Promise.resolve(reloadEditor(lorebookName));
        } catch (error) {
            console.warn(`${MODULE_NAME}: Lorebook saved, but refreshing the editor failed:`, error);
        }
    }
}

async function confirmDuplicateBullet() {
    const popup = new Popup(
        DOMPurify.sanitize(`<h3>${escapeHtml(tr('STMemoryBooks_Clip_DuplicateTitle', 'Duplicate Clip'))}</h3><p>${escapeHtml(tr('STMemoryBooks_Clip_DuplicateMessage', 'This exact clip already exists in the selected entry.'))}</p>`),
        POPUP_TYPE.CONFIRM,
        '',
        {
            okButton: tr('STMemoryBooks_Clip_AddAnyway', 'Add Anyway'),
            cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
        },
    );
    return await popup.show() === POPUP_RESULT.AFFIRMATIVE;
}

async function confirmConvertExistingContent() {
    const popup = new Popup(
        DOMPurify.sanitize(`<h3>${escapeHtml(tr('STMemoryBooks_Clip_ConvertTitle', 'Convert Clip Entry'))}</h3><p>${escapeHtml(tr('STMemoryBooks_Clip_ConvertMessage', 'This entry is marked as an STMB Clip entry but does not have the expected wrapper. Convert it to one wrapped section and preserve its current content?'))}</p>`),
        POPUP_TYPE.CONFIRM,
        '',
        {
            okButton: tr('STMemoryBooks_Clip_ConvertButton', 'Convert'),
            cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
        },
    );
    return await popup.show() === POPUP_RESULT.AFFIRMATIVE;
}

async function confirmMultipleWrapperConversion() {
    const popup = new Popup(
        DOMPurify.sanitize(`<h3>${escapeHtml(tr('STMemoryBooks_Clip_MultipleWrappersTitle', 'Multiple Clip Sections'))}</h3><p>${escapeHtml(tr('STMemoryBooks_Clip_MultipleWrappersMessage', 'STMB Clip entries support one section per entry. Convert this entry to one section using the title-derived headline?'))}</p>`),
        POPUP_TYPE.CONFIRM,
        '',
        {
            okButton: tr('STMemoryBooks_Clip_ConvertOneSection', 'Convert to One Section'),
            cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
        },
    );
    return await popup.show() === POPUP_RESULT.AFFIRMATIVE;
}

function buildUpdatedExistingContent(entry, bulletText, editedHeadline) {
    const headline = validateClipHeadline(editedHeadline ?? getClipHeadlineFromTitle(entry.comment || ''));
    const formatted = readFormattedClip(entry);
    if (formatted) return renderClipFormat(formatted.template, headline, `${formatted.body.trim()}\n\n${formatClipBullet(bulletText)}`.trim());
    const analysis = analyzeClipWrapper(entry.content || '', headline);
    if (analysis.type === 'valid') return appendBulletBeforeEndMarker(entry.content || '', headline, bulletText);
    if (analysis.type === 'multiple') return convertExistingContentToWrappedContent(stripWrapperMarkerLines(entry.content || ''), headline, bulletText);
    if (analysis.type === 'mismatch') {
        const repairedContent = replaceSingleWrapperHeadline(entry.content || '', analysis.wrapperHeadline, headline, analysis.wrapperEndHeadline);
        return appendBulletBeforeEndMarker(repairedContent, headline, bulletText);
    }
    return convertExistingContentToWrappedContent(entry.content || '', headline, bulletText);
}

async function buildExistingContentForSave(entry, bulletText, headline) {
    const formatted = readFormattedClip(entry);
    if (formatted) return renderClipFormat(formatted.template, headline, `${formatted.body.trim()}\n\n${formatClipBullet(bulletText)}`.trim());
    const analysis = analyzeClipWrapper(entry.content || '', headline);

    if (analysis.type === 'valid') {
        return appendBulletBeforeEndMarker(entry.content || '', headline, bulletText);
    }

    if (analysis.type === 'none') {
        const hasExisting = !!String(entry.content || '').trim();
        if (hasExisting && !await confirmConvertExistingContent()) return null;
        return convertExistingContentToWrappedContent(entry.content || '', headline, bulletText);
    }

    if (analysis.type === 'multiple') {
        if (!await confirmMultipleWrapperConversion()) return null;
        return convertExistingContentToWrappedContent(stripWrapperMarkerLines(entry.content || ''), headline, bulletText);
    }

    const repairedContent = replaceSingleWrapperHeadline(entry.content || '', analysis.wrapperHeadline, headline, analysis.wrapperEndHeadline);
    return appendBulletBeforeEndMarker(repairedContent, headline, bulletText);
}

function buildClipModalHtml(selectedText, clipEntries) {
    const entryOptions = clipEntries.filter(entry => !entry.disable).map((entry) => {
        const title = String(entry.comment || '');
        return `<option value="${escapeHtml(title)}">${escapeHtml(getClipHeadlineFromTitle(title))}</option>`;
    }).join('');

    return DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_Clip_ModalTitle', 'Clip to Memory Book'))}</h3>
        <div class="stmb-clip-modal">
            <label class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_Clip_SelectedText', 'Selected text'))}</h4>
                <textarea id="stmb-clip-text" class="text_pole stmb-clip-textarea">${escapeHtml(selectedText)}</textarea>
            </label>
            <div class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_Clip_ExistingEntry', 'Existing clip entry'))}</h4>
                <label class="checkbox_label"><input id="stmb-clip-show-disabled" type="checkbox" /> <span>${escapeHtml(tr('STMemoryBooks_Clip_ShowDisabled', 'Show disabled clips'))}</span></label>
                <select id="stmb-clip-entry-select" class="text_pole">
                    ${entryOptions}
                    <option value="${CREATE_NEW_VALUE}" ${clipEntries.some(entry => !entry.disable) ? '' : 'selected'}>${escapeHtml(tr('STMemoryBooks_Clip_CreateNewEntry', 'Create new clip entry'))}</option>
                </select>
            </div>
            <label class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_Clip_Headline', 'Entry title / section headline'))}</h4>
                <input id="stmb-clip-headline" class="text_pole" type="text" />
            </label>
            <div id="stmb-clip-new-entry-fields" class="world_entry_form_control">
                <div class="stmb-clip-activation">
                    <label><input type="radio" name="stmb-clip-activation" value="constant" checked /> ${escapeHtml(tr('STMemoryBooks_Clip_AlwaysInclude', 'Always include this entry'))}</label>
                    <label><input type="radio" name="stmb-clip-activation" value="keyword" /> ${escapeHtml(tr('STMemoryBooks_Clip_ActivateByKeywords', 'Activate by keywords'))}</label>
                </div>
                <label id="stmb-clip-keywords-row">
                    <h4>${escapeHtml(tr('STMemoryBooks_Clip_Keywords', 'Keywords'))}</h4>
                    <input id="stmb-clip-keywords" class="text_pole" type="text" />
                </label>
            </div>
            <div class="world_entry_form_control">
                <div class="stmb-clip-label-row">
                    <h4>${escapeHtml(tr('STMemoryBooks_Clip_CurrentContent', 'Current entry content'))}</h4>
                    <button id="stmb-clip-compact" type="button" class="menu_button stmb-clip-compact-btn">${escapeHtml(tr('STMemoryBooks_Compaction_Title', 'Compaction'))}</button>
                </div>
                <textarea id="stmb-clip-current-content" class="text_pole stmb-clip-preview" readonly></textarea>
            </div>
            <label class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_Clip_UpdatedPreview', 'Updated entry preview'))}</h4>
                <textarea id="stmb-clip-updated-preview" class="text_pole stmb-clip-preview" readonly></textarea>
            </label>
            <div id="stmb-clip-token-warning" class="info_block stmb-clip-warning" hidden>${escapeHtml(tr('STMemoryBooks_Clip_LongWarning', 'This clip entry is getting long. Long constant entries can waste context or crowd out more relevant memory. Review, edit, or compact it.'))}</div>
        </div>
    `);
}

function attachClipModalHandlers(popup, lorebookName, lorebookData, clipEntries) {
    const dlg = popup.dlg;
    if (!dlg) return;

    const entrySelect = dlg.querySelector('#stmb-clip-entry-select');
    const showDisabled = dlg.querySelector('#stmb-clip-show-disabled');
    const clipText = dlg.querySelector('#stmb-clip-text');
    const headlineInput = dlg.querySelector('#stmb-clip-headline');
    const keywordsRow = dlg.querySelector('#stmb-clip-keywords-row');
    const currentContent = dlg.querySelector('#stmb-clip-current-content');
    const updatedPreview = dlg.querySelector('#stmb-clip-updated-preview');
    const tokenWarning = dlg.querySelector('#stmb-clip-token-warning');
    const compactButton = dlg.querySelector('#stmb-clip-compact');
    const newEntryFields = dlg.querySelector('#stmb-clip-new-entry-fields');

    const getMode = () => entrySelect?.value === CREATE_NEW_VALUE ? 'new' : 'existing';
    const getSelectedEntry = () => getEntryByTitle(lorebookData, entrySelect?.value || '');
    const getBulletText = () => clipText?.value || '';

    showDisabled?.addEventListener('change', () => {
        const selected = entrySelect.value;
        entrySelect.innerHTML = clipEntries.filter(entry => showDisabled.checked || !entry.disable).map(entry =>
            `<option value="${escapeHtml(entry.comment)}">${escapeHtml(getClipHeadlineFromTitle(entry.comment))}${entry.disable ? ` (${escapeHtml(tr('STMemoryBooks_CombineClips_Disabled', 'disabled'))})` : ''}</option>`,
        ).join('') + `<option value="${CREATE_NEW_VALUE}">${escapeHtml(tr('STMemoryBooks_Clip_CreateNewEntry', 'Create new clip entry'))}</option>`;
        entrySelect.value = Array.from(entrySelect.options).some(option => option.value === selected) ? selected : CREATE_NEW_VALUE;
        syncHeadlineFromSelection();
        refreshPreview();
    });

    const syncHeadlineFromSelection = () => {
        if (!headlineInput) return;
        const entry = getSelectedEntry();
        headlineInput.value = entry ? getClipHeadlineFromTitle(entry.comment || '') : '';
    };

    const syncActivation = () => {
        const activation = dlg.querySelector('input[name="stmb-clip-activation"]:checked')?.value || 'constant';
        if (keywordsRow) keywordsRow.style.display = activation === 'keyword' ? 'block' : 'none';
    };

    const refreshPreview = () => {
        const mode = getMode();
        if (newEntryFields) newEntryFields.style.display = mode === 'new' ? 'block' : 'none';
        if (compactButton) compactButton.disabled = mode !== 'existing';

        let preview = '';
        let current = '';
        try {
            if (mode === 'existing') {
                const entry = getSelectedEntry();
                current = entry?.content || '';
                preview = entry ? buildUpdatedExistingContent(entry, getBulletText(), headlineInput?.value || '') : '';
            } else {
                const headline = validateClipHeadline(headlineInput?.value || '');
                preview = createClipEntryContent(headline, getBulletText());
            }
        } catch (error) {
            preview = error.message || '';
        }

        if (currentContent) currentContent.value = current;
        if (updatedPreview) updatedPreview.value = preview;
        if (tokenWarning) tokenWarning.hidden = estimateTokens(preview) <= TOKEN_WARNING_THRESHOLD;
    };

    entrySelect?.addEventListener('change', () => {
        syncHeadlineFromSelection();
        refreshPreview();
    });
    clipText?.addEventListener('input', refreshPreview);
    headlineInput?.addEventListener('input', refreshPreview);
    dlg.querySelectorAll('input[name="stmb-clip-activation"]').forEach(input => {
        input.addEventListener('change', () => {
            syncActivation();
            refreshPreview();
        });
    });
    compactButton?.addEventListener('click', async () => {
        const entry = getSelectedEntry();
        if (!entry) return;
        const replaced = await showCompactReviewPopup(lorebookName, lorebookData, entry);
        if (replaced) refreshPreview();
    });

    syncActivation();
    syncHeadlineFromSelection();
    refreshPreview();
}

async function showLongEntryWarning(lorebookName, lorebookData, entry, content) {
    if (estimateTokens(content) <= TOKEN_WARNING_THRESHOLD) return true;

    const popup = new Popup(
        DOMPurify.sanitize(`<h3>${escapeHtml(tr('STMemoryBooks_Clip_LongEntryTitle', 'Long Clip Entry'))}</h3><p>${escapeHtml(tr('STMemoryBooks_Clip_LongWarning', 'This clip entry is getting long. Long constant entries can waste context or crowd out more relevant memory. Review, edit, or compact it.'))}</p>`),
        POPUP_TYPE.TEXT,
        '',
        {
            okButton: false,
            cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
            customButtons: [
                { text: tr('STMemoryBooks_Clip_ReviewEntry', 'Review Entry'), result: POPUP_RESULT.CUSTOM1, appendAtEnd: true },
                { text: tr('STMemoryBooks_Compaction_Button', 'Compact Entry'), result: POPUP_RESULT.CUSTOM2, appendAtEnd: true },
                { text: tr('STMemoryBooks_Clip_SaveAnyway', 'Save Anyway'), result: POPUP_RESULT.CUSTOM3, appendAtEnd: true },
            ],
        },
    );
    markStmbPopup(popup);

    const result = await popup.show();
    if (result === POPUP_RESULT.CUSTOM3) return true;
    if (result === POPUP_RESULT.CUSTOM2 && entry) {
        await showCompactReviewPopup(lorebookName, lorebookData, entry, { pendingContent: content });
    } else if (result === POPUP_RESULT.CUSTOM1) {
        await new Popup(
            DOMPurify.sanitize(`<h3>${escapeHtml(tr('STMemoryBooks_Clip_ReviewEntry', 'Review Entry'))}</h3><textarea class="text_pole stmb-clip-preview" readonly>${escapeHtml(content)}</textarea>`),
            POPUP_TYPE.TEXT,
            '',
            { wide: true, large: true, allowVerticalScrolling: true, okButton: tr('STMemoryBooks_Close', 'Close'), cancelButton: false },
        ).show();
    }
    return false;
}

async function saveExistingClip(lorebookName, lorebookData, title, bulletText, editedHeadline) {
    const entry = getEntryByTitle(lorebookData, title);
    if (!entry) throw new Error(tr('STMemoryBooks_Clip_ErrorEntryNotFound', 'Selected clip entry was not found.'));

    const headline = validateClipHeadline(editedHeadline);
    const newTitle = makeClipEntryTitle(headline);
    const duplicate = getClipEntryByFinalTitle(lorebookData, newTitle);
    if (duplicate && duplicate !== entry) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorDuplicateTitle', 'A clip entry with this title already exists.'));
    }

    const updatedContent = await buildExistingContentForSave(entry, bulletText, headline);
    if (updatedContent == null) return false;

    if (hasDuplicateBullet(entry.content || '', formatClipBullet(bulletText)) && !await confirmDuplicateBullet()) {
        return false;
    }

    if (!await showLongEntryWarning(lorebookName, lorebookData, entry, updatedContent)) {
        return false;
    }

    const originalFormat = readFormattedClip(entry);
    entry.comment = newTitle;
    entry.content = updatedContent;
    if (originalFormat) setClipFormat(entry, originalFormat.template, headline);
    else if (entry?.data?.extensions?.aikobots?.clip_format) delete entry.data.extensions.aikobots.clip_format;
    await saveLorebook(lorebookName, lorebookData);
    return true;
}

async function saveNewClip(lorebookName, lorebookData, dlg) {
    const headline = validateClipHeadline(dlg.querySelector('#stmb-clip-headline')?.value || '');
    const title = makeClipEntryTitle(headline);
    if (getClipEntryByFinalTitle(lorebookData, title)) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorDuplicateTitle', 'A clip entry with this title already exists.'));
    }

    const bulletText = dlg.querySelector('#stmb-clip-text')?.value || '';
    const content = createClipEntryContent(headline, bulletText);
    const activation = dlg.querySelector('input[name="stmb-clip-activation"]:checked')?.value || 'constant';
    const keywords = parseKeywords(dlg.querySelector('#stmb-clip-keywords')?.value || '');
    if (activation === 'keyword' && keywords.length === 0) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorKeywordsRequired', 'Keyword-activated clip entries require at least one keyword.'));
    }

    if (!await showLongEntryWarning(lorebookName, lorebookData, null, content)) {
        return false;
    }

    const newEntry = createWorldInfoEntry(lorebookName, lorebookData);
    if (!newEntry) {
        throw new Error(tr('STMemoryBooks_Clip_ErrorCreateEntryFailed', 'Failed to create clip entry.'));
    }

    newEntry.comment = title;
    newEntry.content = content;
    newEntry.key = activation === 'keyword' ? keywords : [];
    newEntry.keysecondary = Array.isArray(newEntry.keysecondary) ? newEntry.keysecondary : [];
    newEntry.constant = activation === 'constant';
    newEntry.vectorized = activation === 'keyword';
    newEntry.selective = activation === 'keyword';
    newEntry.disable = false;
    newEntry.position = typeof newEntry.position === 'number' ? newEntry.position : 0;
    newEntry.order = typeof newEntry.order === 'number' ? newEntry.order : 100;

    await saveLorebook(lorebookName, lorebookData);
    return true;
}

export async function openClipModalFromSelection({ selectedText, source = 'message' } = {}) {
    if (source === 'floating') {
        try {
            getSelectedChatText(null, { requireFloatingEnabled: true });
        } catch (error) {
            hideFloatingClipButton();
            if (error?.message !== tr('STMemoryBooks_Clip_FloatingDisabled', 'Floating Clip button is disabled.')) {
                toastr.warning(error.message, 'STMemoryBooks');
            }
            return;
        }
    }

    const normalizedSelectedText = normalizeSelectedText(selectedText || '');
    if (!normalizedSelectedText) {
        toastr.warning(tr('STMemoryBooks_Clip_NoHighlightedText', 'Highlight text in the chat first, then click Clip.'), 'STMemoryBooks');
        return;
    }

    hideFloatingClipButton();
    const validation = await validateLorebookRequirement({ createContext: 'clip' });
    if (!validation?.valid || !validation?.data || !validation?.name) {
        if (!validation?.handled) {
            toastr.error(validation?.error || tr('STMemoryBooks_Error_NoValidLorebookAvailable', 'No valid lorebook available.'), 'STMemoryBooks');
        }
        return;
    }

    const { name: lorebookName, data: lorebookData } = validation;
    const clipEntries = getClipEntries(lorebookData);
    const popup = new Popup(buildClipModalHtml(normalizedSelectedText, clipEntries), POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: tr('STMemoryBooks_Clip_SaveClip', 'Save Clip'),
        cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
    });

    const showPromise = popup.show();
    attachClipModalHandlers(popup, lorebookName, lorebookData, clipEntries);
    const result = await showPromise;
    if (result !== POPUP_RESULT.AFFIRMATIVE) return;

    try {
        const dlg = popup.dlg;
        const bulletText = dlg.querySelector('#stmb-clip-text')?.value || '';
        formatClipBullet(bulletText); // Validates non-empty text, throws if invalid
        const selectedTitle = dlg.querySelector('#stmb-clip-entry-select')?.value || CREATE_NEW_VALUE;
        const editedHeadline = dlg.querySelector('#stmb-clip-headline')?.value || '';
        const saved = selectedTitle === CREATE_NEW_VALUE
            ? await saveNewClip(lorebookName, lorebookData, dlg)
            : await saveExistingClip(lorebookName, lorebookData, selectedTitle, bulletText, editedHeadline);

        if (saved) {
            toastr.success(tr('STMemoryBooks_Clip_SaveSuccess', 'Clip saved to Memory Book.'), 'STMemoryBooks');
        }
    } catch (error) {
        console.error(`${MODULE_NAME}: Failed to save clip:`, error);
        toastr.error(error?.message || tr('STMemoryBooks_Clip_SaveFailed', 'Failed to save clip.'), 'STMemoryBooks');
    }
}

export async function handleClipButtonClick(messageElement) {
    try {
        const selectedText = getSelectedChatText(messageElement);
        await openClipModalFromSelection({ selectedText, source: 'message' });
    } catch (error) {
        toastr.warning(error.message, 'STMemoryBooks');
    }
}

export function hideFloatingClipButton() {
    if (floatingClipUpdateTimer) {
        clearTimeout(floatingClipUpdateTimer);
        floatingClipUpdateTimer = null;
    }
    floatingClipButton?.remove();
    floatingClipButton = null;
}

function scheduleFloatingClipUpdate() {
    if (!isFloatingClipEnabled()) {
        hideFloatingClipButton();
        return;
    }

    if (floatingClipUpdateTimer) clearTimeout(floatingClipUpdateTimer);
    floatingClipUpdateTimer = setTimeout(updateFloatingClipButton, 60);
}

/** Searches the full current chat and returns fingerprinted, noncontiguous sources. */
export async function openChatMessageExtractor({ query = '', initialSelection = null, selectOnly = false } = {}) {
    const selection = await showChatMessagePicker({
        Popup, popupType: POPUP_TYPE.TEXT, affirmativeResult: POPUP_RESULT.AFFIRMATIVE,
        tr, markPopup: markStmbPopup, query, initialSelection,
        getMessages: () => chat,
        getChatKey: () => getStmbChatKey(getCurrentStmbChatRef()),
        hasUnfinishedEdit: () => Boolean(document.querySelector('#chat .edit_textarea')),
        subscribeChatChanged: handler => {
            eventSource.on(event_types.CHAT_CHANGED, handler);
            return () => eventSource.removeListener(event_types.CHAT_CHANGED, handler);
        },
        acceptLabel: selectOnly
            ? tr('STMemoryBooks_Extract_UseSelected', 'Use selected messages')
            : tr('STMemoryBooks_TopicalClip_Title', 'Topical Clip'),
    });
    if (!selection) return null;
    if (selectOnly) return selection;
    return showTopicalClipPopup({ topic: selection.query, keywords: [selection.query], messageSelection: selection });
}

function createFloatingClipButton() {
    const button = document.createElement('div');
    button.classList.add('stmb_floating_clip_button');
    button.addEventListener('mousedown', (event) => {
        event.preventDefault();
        event.stopPropagation();
    });
    for (const extract of [false, true]) {
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'menu_button';
        action.textContent = extract ? tr('STMemoryBooks_Extract_Action', 'Extract') : tr('STMemoryBooks_Compaction_TypeClip', 'Clip');
        action.addEventListener('click', async event => {
            event.preventDefault();
            event.stopPropagation();
            const selectedText = getFloatingSelectionState()?.selectedText || floatingClipSelection;
            hideFloatingClipButton();
            if (!selectedText) return;
            if (extract) await openChatMessageExtractor({ query: selectedText });
            else await openClipModalFromSelection({ selectedText, source: 'floating' });
        });
        button.append(action);
    }
    document.body.appendChild(button);
    return button;
}

function updateFloatingClipButton() {
    floatingClipUpdateTimer = null;
    const state = getFloatingSelectionState();
    if (!state) {
        hideFloatingClipButton();
        return;
    }

    if (!floatingClipButton) {
        floatingClipButton = createFloatingClipButton();
    }
    floatingClipSelection = state.selectedText;

    const buttonWidth = floatingClipButton.offsetWidth || 32;
    const buttonHeight = floatingClipButton.offsetHeight || 32;
    const edgeLeft = state.direction === 'rtl'
        ? state.rect.left - buttonWidth - FLOATING_CLIP_X_OFFSET
        : state.rect.right + FLOATING_CLIP_X_OFFSET;
    const edgeTop = state.rect.top + (state.rect.height / 2) - (buttonHeight / 2) + FLOATING_CLIP_Y_OFFSET;
    const left = Math.min(
        window.innerWidth - buttonWidth - FLOATING_CLIP_VIEWPORT_PADDING,
        Math.max(FLOATING_CLIP_VIEWPORT_PADDING, edgeLeft),
    );
    const top = Math.min(
        window.innerHeight - buttonHeight - FLOATING_CLIP_VIEWPORT_PADDING,
        Math.max(FLOATING_CLIP_VIEWPORT_PADDING, edgeTop),
    );

    floatingClipButton.style.top = `${Math.round(top)}px`;
    floatingClipButton.style.left = `${Math.round(left)}px`;
    floatingClipButton.style.display = 'flex';
}

function handleFloatingClipDocumentMouseDown(event) {
    if (floatingClipButton?.contains(event.target)) return;
    hideFloatingClipButton();
}

function bindFloatingClipListeners() {
    if (floatingClipListenersBound) return;
    document.addEventListener('selectionchange', scheduleFloatingClipUpdate);
    document.addEventListener('mouseup', scheduleFloatingClipUpdate);
    document.addEventListener('keyup', scheduleFloatingClipUpdate);
    document.addEventListener('mousedown', handleFloatingClipDocumentMouseDown, true);
    window.addEventListener('scroll', hideFloatingClipButton, true);
    floatingClipListenersBound = true;
}

function unbindFloatingClipListeners() {
    if (!floatingClipListenersBound) return;
    document.removeEventListener('selectionchange', scheduleFloatingClipUpdate);
    document.removeEventListener('mouseup', scheduleFloatingClipUpdate);
    document.removeEventListener('keyup', scheduleFloatingClipUpdate);
    document.removeEventListener('mousedown', handleFloatingClipDocumentMouseDown, true);
    window.removeEventListener('scroll', hideFloatingClipButton, true);
    floatingClipListenersBound = false;
}

export function refreshFloatingClipButtonSetting() {
    if (isFloatingClipEnabled()) {
        bindFloatingClipListeners();
        scheduleFloatingClipUpdate();
    } else {
        unbindFloatingClipListeners();
        hideFloatingClipButton();
    }
}

export function initializeFloatingClipButton() {
    refreshFloatingClipButtonSetting();
}

function getModuleSettings() {
    extension_settings.STMemoryBooks = extension_settings.STMemoryBooks || {};
    extension_settings.STMemoryBooks.moduleSettings = extension_settings.STMemoryBooks.moduleSettings || {};
    return extension_settings.STMemoryBooks.moduleSettings;
}

function getDefaultCompactionPromptTemplate() {
    return tr('STMemoryBooks_Compaction_DefaultPrompt', DEFAULT_COMPACTION_PROMPT_TEMPLATE);
}

function hasCustomPromptTemplate(saved, englishDefault) {
    if (typeof saved !== 'string' || !saved.trim()) return false;
    const normalizedSaved = saved.replace(/\r\n?/g, '\n');
    const normalizedDefault = String(englishDefault || '').replace(/\r\n?/g, '\n');
    return normalizedSaved !== normalizedDefault;
}

function getCompactionPromptTemplate() {
    const saved = getModuleSettings().compactionPromptTemplate;
    return hasCustomPromptTemplate(saved, DEFAULT_COMPACTION_PROMPT_TEMPLATE)
        ? saved
        : getDefaultCompactionPromptTemplate();
}

function setCompactionPromptTemplate(template) {
    getModuleSettings().compactionPromptTemplate = String(template || '');
    saveSettingsDebounced();
}

function getCompactionProfileIndex() {
    const settings = extension_settings?.STMemoryBooks || {};
    const profiles = Array.isArray(settings.profiles) ? settings.profiles : [];
    if (profiles.length === 0) return 0;

    const rawIndex = Number.parseInt(settings.moduleSettings?.compactionProfileIndex, 10);
    if (Number.isFinite(rawIndex) && rawIndex >= 0 && rawIndex < profiles.length) {
        return rawIndex;
    }

    const defaultIndex = Number.parseInt(settings.defaultProfile, 10);
    return Number.isFinite(defaultIndex) && defaultIndex >= 0 && defaultIndex < profiles.length
        ? defaultIndex
        : 0;
}

function setCompactionProfileIndex(profileIndex) {
    const settings = extension_settings?.STMemoryBooks || {};
    const profiles = Array.isArray(settings.profiles) ? settings.profiles : [];
    const parsed = Number.parseInt(profileIndex, 10);
    const fallback = getCompactionProfileIndex();
    getModuleSettings().compactionProfileIndex = Number.isFinite(parsed) && parsed >= 0 && parsed < profiles.length
        ? parsed
        : fallback;
    saveSettingsDebounced();
}

function buildCompactionProfileOptions(selectedIndex = getCompactionProfileIndex()) {
    const settings = extension_settings?.STMemoryBooks || {};
    const profiles = Array.isArray(settings.profiles) ? settings.profiles : [];
    return profiles.map((profile, index) => {
        const displayName = profile?.isBuiltinCurrentST
            ? tr('STMemoryBooks_Profile_CurrentST', 'Current SillyTavern Settings')
            : profile?.name || tr('STMemoryBooks_Profile', 'Profile');
        return `<option value="${escapeHtml(String(index))}"${index === selectedIndex ? ' selected' : ''}>${escapeHtml(displayName)}</option>`;
    }).join('');
}

function buildCompactionProfileControl(selectId, options = {}) {
    const label = options.label || tr('STMemoryBooks_Compaction_Profile', 'Compaction Profile');
    return `
        <div class="world_entry_form_control">
            <h4>${escapeHtml(label)}</h4>
            <select id="${escapeHtml(selectId)}" class="text_pole stmb-compaction-profile-select">
                ${buildCompactionProfileOptions()}
            </select>
        </div>
    `;
}

function initializeCompactionProfileSelect(popup, selectId, options = {}) {
    const select = popup.dlg?.querySelector(`#${selectId}`);
    if (!select || !window.jQuery || typeof window.jQuery.fn.select2 !== 'function') return;

    const $select = window.jQuery(select);
    if ($select.hasClass('select2-hidden-accessible')) {
        $select.select2('destroy');
    }

    $select.select2({
        width: '100%',
        placeholder: options.placeholder || tr('STMemoryBooks_Compaction_SelectProfile', 'Select a Compaction profile...'),
        allowClear: false,
        dropdownParent: window.jQuery(popup.dlg),
    });
}

function addCompactionSelectChangeListener(select, handler) {
    if (!select || typeof handler !== 'function') return;

    const $select = window.jQuery && typeof window.jQuery === 'function'
        ? window.jQuery(select)
        : null;
    if ($select?.length && $select.hasClass('select2-hidden-accessible')) {
        $select.on('change.stmbCompaction', handler);
        return;
    }

    select.addEventListener('change', handler);
}

function getCompactionProfileIndexFromSelect(popup, selectId) {
    return readIntInput(
        popup.dlg?.querySelector(`#${selectId}`),
        getCompactionProfileIndex(),
    );
}

function resolveCompactionProfileConnection(profileIndex = getCompactionProfileIndex()) {
    const settings = extension_settings?.STMemoryBooks || {};
    const profiles = Array.isArray(settings.profiles) ? settings.profiles : [];
    const profile = profiles[profileIndex] || profiles[getCompactionProfileIndex()] || null;

    if (!profile || profile?.connection?.api === 'current_st' || profile?.useDynamicSTSettings) {
        const apiInfo = getCurrentApiInfo();
        const modelInfo = getUIModelSettings();
        const api = normalizeCompletionSource(apiInfo.completionSource || apiInfo.api || 'openai');
        return {
            api,
            model: modelInfo.model || '',
            temperature: modelInfo.temperature ?? 0.3,
            reverseProxy: !!profile?.connection?.reverseProxy,
            useChatCompletionService: !!profile?.useChatCompletionService && api !== 'full-manual',
            chatCompletionPreset:
                !!profile?.useChatCompletionService && api !== 'full-manual'
                    ? String(profile?.chatCompletionPreset || '').trim()
                    : '',
        };
    }

    const conn = resolveEffectiveConnectionFromProfile(profile);
    return {
        ...conn,
        temperature: conn.temperature ?? 0.3,
        useChatCompletionService: !!profile.useChatCompletionService && conn.api !== 'full-manual',
        chatCompletionPreset:
            !!profile.useChatCompletionService && conn.api !== 'full-manual'
                ? String(profile.chatCompletionPreset || '').trim()
                : '',
    };
}

function validateCompactionPromptTemplate(template) {
    const value = String(template || '');
    if (!value.trim()) {
        return tr('STMemoryBooks_PromptCannotBeEmpty', 'Prompt cannot be empty');
    }
    if (!value.includes('{{ENTRY_CONTENT}}')) {
        return tr('STMemoryBooks_Compaction_PromptMissingEntryContent', 'The Compaction prompt must include {{ENTRY_CONTENT}}.');
    }
    return null;
}

function buildCompactionPrompt(entry, entryKind, template = getCompactionPromptTemplate()) {
    const replacements = {
        ENTRY_CONTENT: String(entry?.content || ''),
        ENTRY_KIND: getCompactionEntryKindLabel(entryKind),
        ENTRY_TITLE: String(entry?.comment || ''),
    };

    return String(template || getDefaultCompactionPromptTemplate()).replace(
        /\{\{(ENTRY_CONTENT|ENTRY_KIND|ENTRY_TITLE)\}\}/g,
        (_match, token) => replacements[token] ?? '',
    );
}

function getCompactionEntryKind(entry) {
    const title = entry?.comment || '';

    if (isClipEntryTitle(title)) return 'clip';
    if (isSidePromptEntryTitle(title)) return 'sideprompt';
    if (isMemoryEntry(entry)) return 'memory';

    return null;
}

function getCompactionEntryKindLabel(entryKind) {
    if (entryKind === 'clip') return tr('STMemoryBooks_Compaction_TypeClip', 'Clip');
    if (entryKind === 'sideprompt') return tr('STMemoryBooks_Compaction_TypeSidePrompt', 'SidePrompt');
    if (entryKind === 'memory') return tr('STMemoryBooks_Compaction_TypeMemory', 'Memory');
    return '';
}

async function requestCompaction(entry, entryKind, template = getCompactionPromptTemplate(), profileIndex = getCompactionProfileIndex()) {
    const promptTemplateError = validateCompactionPromptTemplate(template);
    if (promptTemplateError) {
        throw new Error(promptTemplateError);
    }

    const connection = resolveCompactionProfileConnection(profileIndex);
    const extra = {};
    const stmbMaxTokens = Number.parseInt(extension_settings?.STMemoryBooks?.moduleSettings?.maxTokens, 10);
    if (Number.isFinite(stmbMaxTokens) && stmbMaxTokens > 0) {
        extra.max_tokens = stmbMaxTokens;
    } else if (oai_settings?.openai_max_tokens) {
        extra.max_tokens = oai_settings.openai_max_tokens;
    }

    const { text } = await requestCompletion({
        api: connection.api,
        model: connection.model || '',
        temperature: connection.temperature ?? 0.3,
        prompt: buildCompactionPrompt(entry, entryKind, template),
        endpoint: connection.endpoint,
        apiKey: connection.apiKey,
        connectionProfileId: connection.connectionProfileId,
        reverseProxy: !!connection.reverseProxy,
        extra,
        useChatCompletionService: !!connection.useChatCompletionService,
        chatCompletionPreset: connection.chatCompletionPreset || '',
    });
    const compacted = String(text || '').trim();
    if (!compacted) {
        throw new Error(tr('STMemoryBooks_Compaction_Empty', 'Compaction returned empty content.'));
    }
    return compacted;
}

async function showCompactionPromptEditorPopup() {
    let useDefaultPrompt = !hasCustomPromptTemplate(
        getModuleSettings().compactionPromptTemplate,
        DEFAULT_COMPACTION_PROMPT_TEMPLATE,
    );
    const content = DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_Compaction_PromptTitle', 'Compaction Prompt'))}</h3>
        <div class="world_entry_form_control">
            <textarea id="stmb-compaction-prompt-template" class="text_pole textarea_compact" rows="18">${escapeHtml(getCompactionPromptTemplate())}</textarea>
        </div>
        <div class="buttons_block gap10px">
            <button id="stmb-compaction-save-prompt" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_Compaction_SavePrompt', 'Save Prompt'))}</button>
            <button id="stmb-compaction-reset-prompt" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_Compaction_ResetPrompt', 'Reset to Default'))}</button>
            <button id="stmb-compaction-cancel-prompt" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_Cancel', 'Cancel'))}</button>
        </div>
    `);
    const popup = new Popup(content, POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: false,
        cancelButton: false,
    });
    const showPromise = popup.show();
    const textarea = popup.dlg?.querySelector('#stmb-compaction-prompt-template');
    textarea?.addEventListener('input', () => {
        useDefaultPrompt = false;
    });

    popup.dlg?.querySelector('#stmb-compaction-save-prompt')?.addEventListener('click', () => {
        const nextTemplate = textarea?.value || '';
        const error = validateCompactionPromptTemplate(nextTemplate);
        if (error) {
            toastr.error(error, 'STMemoryBooks');
            return;
        }
        setCompactionPromptTemplate(useDefaultPrompt ? '' : nextTemplate);
        popup.completeAffirmative();
    });
    popup.dlg?.querySelector('#stmb-compaction-reset-prompt')?.addEventListener('click', () => {
        if (textarea) {
            useDefaultPrompt = true;
            textarea.value = getDefaultCompactionPromptTemplate();
            textarea.focus();
        }
    });
    popup.dlg?.querySelector('#stmb-compaction-cancel-prompt')?.addEventListener('click', () => {
        popup.completeCancelled();
    });

    return await showPromise === POPUP_RESULT.AFFIRMATIVE;
}

async function showCompactionRequestPopup(entry, originalContent, entryKind, options = {}) {
    const content = DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_Compaction_Title', 'Compaction'))}</h3>
        <div class="stmb-compact-review">
            ${buildCompactionProfileControl('stmb-compaction-request-profile-select')}
            <div id="stmb-compaction-prompt-buttons" class="buttons_block justifyCenter gap10px whitespacenowrap">
            </div>
            <div class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_Compaction_OriginalContent', 'Original content'))} (${estimateTokens(originalContent)} ${escapeHtml(tr('STMemoryBooks_EstimatedTokens', 'Estimated tokens'))})</h4>
                <textarea class="text_pole stmb-clip-preview" readonly>${escapeHtml(originalContent)}</textarea>
            </div>
        </div>
    `);
    const popupOptions = {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: tr('STMemoryBooks_Compaction_Button', 'Compact Entry'),
        cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
    };
    const popup = new Popup(content, POPUP_TYPE.TEXT, '', options.showGoBack ? withGoBackButton(popupOptions) : popupOptions);
    const showPromise = popup.show();
    populateCompactionPromptButton(popup);
    initializeCompactionProfileSelect(popup, 'stmb-compaction-request-profile-select');
    addCompactionSelectChangeListener(popup.dlg?.querySelector('#stmb-compaction-request-profile-select'), (event) => {
        setCompactionProfileIndex(readIntInput(event.target, getCompactionProfileIndex()));
    });
    const result = await showPromise;
    if (result !== POPUP_RESULT.AFFIRMATIVE || !entry || !entryKind) {
        return { confirmed: false, profileIndex: getCompactionProfileIndex() };
    }

    const profileIndex = getCompactionProfileIndexFromSelect(popup, 'stmb-compaction-request-profile-select');
    setCompactionProfileIndex(profileIndex);
    return { confirmed: true, profileIndex };
}

export async function showCompactReviewPopup(lorebookName, lorebookData, entry, options = {}) {
    if (!entry || !lorebookName || !lorebookData) return false;
    const originalContent = options.pendingContent != null ? String(options.pendingContent) : String(entry.content || '');
    const entryKind = getCompactionEntryKind(entry);
    if (!entryKind) return false;
    let profileIndex = options.profileIndex ?? getCompactionProfileIndex();

    if (!options.skipPromptStep) {
        const requestResult = await showCompactionRequestPopup(entry, originalContent, entryKind, options);
        if (!requestResult.confirmed) return false;
        profileIndex = requestResult.profileIndex;
    }

    let compacted = '';
    try {
        compacted = await requestCompaction({ ...entry, content: originalContent }, entryKind, getCompactionPromptTemplate(), profileIndex);
    } catch (error) {
        notifyCompactionRequestSettled(options);
        console.error(`${MODULE_NAME}: Compaction failed:`, error);
        toastr.error(error?.message || tr('STMemoryBooks_Compaction_Failed', 'Compaction failed.'), 'STMemoryBooks');
        return false;
    }
    notifyCompactionRequestSettled(options);

    const content = DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_Compaction_Title', 'Compaction'))}</h3>
        <div class="stmb-compact-review">
            <div class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_Compaction_OriginalContent', 'Original content'))} (${estimateTokens(originalContent)} ${escapeHtml(tr('STMemoryBooks_EstimatedTokens', 'Estimated tokens'))})</h4>
                <textarea class="text_pole stmb-clip-preview" readonly>${escapeHtml(originalContent)}</textarea>
            </div>
            <div class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_Compaction_CompactedDraft', 'Compacted draft'))} (${estimateTokens(compacted)} ${escapeHtml(tr('STMemoryBooks_EstimatedTokens', 'Estimated tokens'))})</h4>
                <textarea id="stmb-compact-content" class="text_pole stmb-clip-preview">${escapeHtml(compacted)}</textarea>
            </div>
            <div class="buttons_block gap10px">
                <button id="stmb-copy-compacted" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_Compaction_CopyDraft', 'Copy Compacted Draft'))}</button>
            </div>
        </div>
    `);

    const popupOptions = {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: tr('STMemoryBooks_Compaction_Replace', 'Replace with Compacted Version'),
        cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
    };
    const popup = new Popup(content, POPUP_TYPE.TEXT, '', options.showGoBack ? withGoBackButton(popupOptions) : popupOptions);
    const showPromise = popup.show();
    popup.dlg?.querySelector('#stmb-copy-compacted')?.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(popup.dlg?.querySelector('#stmb-compact-content')?.value || compacted);
            toastr.success(tr('STMemoryBooks_Clip_CopiedCompacted', 'Copied compacted text.'), 'STMemoryBooks');
        } catch {
            toastr.error(tr('STMemoryBooks_CopyFailed', 'Copy failed'), 'STMemoryBooks');
        }
    });
    const result = await showPromise;
    if (result !== POPUP_RESULT.AFFIRMATIVE) return false;

    const replacement = popup.dlg?.querySelector('#stmb-compact-content')?.value?.trim() || '';
    if (!replacement) {
        toastr.error(tr('STMemoryBooks_Compaction_Empty', 'Compaction returned empty content.'), 'STMemoryBooks');
        return false;
    }

    entry.content = replacement;
    await saveLorebook(lorebookName, lorebookData);
    toastr.success(tr('STMemoryBooks_Clip_ReplaceSuccess', 'Entry content replaced.'), 'STMemoryBooks');
    return true;
}

async function getDefaultCompactionLorebookName() {
    const settings = extension_settings?.STMemoryBooks;
    const manualMode = !!settings?.moduleSettings?.manualModeEnabled;
    const lorebookName = manualMode
        ? getCurrentManualLorebookResolution().lorebookName
        : chat_metadata?.[METADATA_KEY];

    return lorebookName && Array.isArray(world_names) && world_names.includes(lorebookName)
        ? lorebookName
        : '';
}

async function loadCompactionEntriesForLorebook(lorebookName) {
    if (!lorebookName) return { lorebookName: '', lorebookData: null, entries: [] };

    const lorebookData = await loadWorldInfo(lorebookName);
    const entries = Object.values(lorebookData?.entries || {})
        .filter(entry => getCompactionEntryKind(entry) !== null)
        .sort((a, b) => String(a.comment || '').localeCompare(String(b.comment || '')));

    return { lorebookName, lorebookData, entries };
}

function initializeCompactionLorebookSelect(popup, selectId = 'stmb-compaction-lorebook-select', options = {}) {
    if (!window.jQuery || typeof window.jQuery.fn.select2 !== 'function') return;

    const $select = window.jQuery(popup.dlg?.querySelector(`#${selectId}`));
    if (!$select.length) return;

    if ($select.hasClass('select2-hidden-accessible')) {
        $select.select2('destroy');
    }

    $select.select2({
        width: '100%',
        placeholder: options.placeholder || tr('STMemoryBooks_Compaction_SelectMemoryBook', 'Select a Memory Book...'),
        allowClear: false,
        dropdownParent: window.jQuery(popup.dlg),
    });
}

function buildCompactionEntryRows(entries) {
    const entryLabel = escapeHtml(tr('STMemoryBooks_Entry', 'Entry'));
    const typeLabel = escapeHtml(tr('STMemoryBooks_Type', 'Type'));
    const tokensLabel = escapeHtml(tr('STMemoryBooks_Tokens', 'Tokens'));
    const actionLabel = escapeHtml(tr('STMemoryBooks_Action', 'Action'));

    return entries.map(entry => {
        const entryKind = getCompactionEntryKind(entry);
        return `
        <tr data-entry-uid="${escapeHtml(String(entry.uid))}">
            <td data-label="${entryLabel}">${escapeHtml(entry.comment || '')}</td>
            <td data-label="${typeLabel}">${escapeHtml(getCompactionEntryKindLabel(entryKind))}</td>
            <td data-label="${tokensLabel}">${estimateTokens(entry.content || '')}</td>
            <td data-label="${actionLabel}"><button type="button" class="menu_button stmb-review-entry-action whitespacenowrap"><i class="fa-solid fa-compress-alt stmb-review-entry-action-icon" aria-hidden="true"></i><span class="stmb-review-entry-action-label">${escapeHtml(tr('STMemoryBooks_Compaction_Button', 'Compact Entry'))}</span></button></td>
        </tr>
        `;
    }).join('');
}

function setCompactionEntryActionLoading(button, isLoading) {
    if (!button) return;
    const icon = button.querySelector('.stmb-review-entry-action-icon');
    const label = button.querySelector('.stmb-review-entry-action-label');
    button.disabled = isLoading;
    button.toggleAttribute('aria-busy', isLoading);
    if (icon) {
        icon.className = isLoading
            ? 'fa-solid fa-spinner fa-spin stmb-review-entry-action-icon'
            : 'fa-solid fa-compress-alt stmb-review-entry-action-icon';
    }
    if (label) {
        label.textContent = isLoading
            ? tr('STMemoryBooks_Compaction_Compacting', 'Compacting…')
            : tr('STMemoryBooks_Compaction_Button', 'Compact Entry');
    }
}

function notifyCompactionRequestSettled(options) {
    if (typeof options?.onCompactionRequestSettled !== 'function') return;
    try {
        options.onCompactionRequestSettled();
    } catch (error) {
        console.warn(`${MODULE_NAME}: Failed to clear Compaction loading state:`, error);
    }
}

function getTopicalClipPromptTemplate() {
    const saved = getModuleSettings().topicalClipPromptTemplate;
    return hasCustomPromptTemplate(saved, DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE)
        ? saved
        : getDefaultTopicalClipPromptTemplate();
}

function getDefaultTopicalClipPromptTemplate() {
    // Message-aware prompt localization is intentionally deferred until the prompt is approved.
    return DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE;
}

function setTopicalClipPromptTemplate(template) {
    getModuleSettings().topicalClipPromptTemplate = String(template || '');
    saveSettingsDebounced();
}

function validateTopicalClipPromptTemplate(template, sourceOptions = {}) {
    const value = String(template || '');
    if (!value.trim()) {
        return tr('STMemoryBooks_PromptCannotBeEmpty', 'Prompt cannot be empty');
    }
    if (sourceOptions.includeMemories !== false && !value.includes('{{SOURCE_MEMORIES}}')) {
        return tr('STMemoryBooks_TopicalClip_PromptMissingSourceMemories', 'The Topical Clip prompt must include {{SOURCE_MEMORIES}}.');
    }
    if (sourceOptions.includeMessages === true && !value.includes('{{SOURCE_MESSAGES}}')) {
        return tr('STMemoryBooks_TopicalClip_PromptMissingSourceMessages', 'The Topical Clip prompt must include {{SOURCE_MESSAGES}} when chat messages are selected.');
    }
    return null;
}

function makeTopicalClipHeadline(topic) {
    return `About ${validateClipHeadline(topic)}`;
}

function stripTopicalClipDraftFence(body) {
    const raw = String(body || '').trim();
    const fullFence = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fullFence) return fullFence[1].trim();

    const jsonFence = raw.match(/```json\s*([\s\S]*?)\s*```/i);
    return jsonFence ? jsonFence[1].trim() : raw;
}

function extractTopicalClipDraftContent(body) {
    const raw = stripTopicalClipDraftFence(body);
    if (!raw) return '';

    try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.content === 'string') {
            return parsed.content.trim();
        }
    } catch {
        // Non-JSON drafts are expected; use the raw model text.
    }

    return raw;
}

function normalizeTopicalClipDraftBody(body, headline) {
    const raw = extractTopicalClipDraftContent(body);
    if (!raw) return '';
    const startMarker = makeClipStartMarker(headline);
    const endMarker = makeClipEndMarker(headline);
    const startIndex = raw.indexOf(startMarker);
    const endIndex = raw.indexOf(endMarker);
    if (startIndex >= 0 && endIndex > startIndex) {
        return raw.slice(startIndex + startMarker.length, endIndex).trim();
    }
    return stripWrapperMarkerLines(raw);
}

function createTopicalClipEntryContent(headline, body, template = DEFAULT_CLIP_FORMAT) {
    const cleanHeadline = validateClipHeadline(headline);
    const cleanBody = normalizeTopicalClipDraftBody(body, cleanHeadline);
    if (!cleanBody) {
        throw new Error(tr('STMemoryBooks_TopicalClip_EmptyDraft', 'Generated draft is empty.'));
    }
    return renderClipFormat(template, cleanHeadline, cleanBody);
}

function getEntryStableId(entry) {
    const id = entry?.uid ?? entry?.id ?? null;
    return id === undefined || id === null ? null : String(id);
}

function getEntrySortValue(entry) {
    const displayIndex = Number(entry?.displayIndex);
    if (Number.isFinite(displayIndex)) return displayIndex;
    const order = Number(entry?.order);
    if (Number.isFinite(order)) return order;
    const uid = Number(entry?.uid ?? entry?.id);
    return Number.isFinite(uid) ? uid : 0;
}

function getEntryKeys(entry) {
    return Array.isArray(entry?.key) ? entry.key.map(key => String(key || '').trim()).filter(Boolean) : [];
}

function stableHashTopicalSourceEntry(entry) {
    return stableHashString(JSON.stringify({
        uid: entry?.uid ?? null,
        id: entry?.id ?? null,
        title: entry?.comment ?? entry?.title ?? '',
        keys: getEntryKeys(entry),
        content: entry?.content ?? '',
    }));
}

function snapshotTopicalSourceEntries(entries) {
    return (entries || []).map(entry => ({
        uid: entry?.uid ?? entry?.id ?? null,
        hash: stableHashTopicalSourceEntry(entry),
        title: String(entry?.comment ?? entry?.title ?? ''),
    }));
}

function buildTopicalSnapshotMap(snapshot) {
    const map = new Map();
    for (const item of Array.isArray(snapshot) ? snapshot : []) {
        const uid = item?.uid ?? null;
        const key = uid === null || uid === undefined ? String(item?.hash || '') : String(uid);
        if (!key) continue;
        map.set(key, String(item?.hash || ''));
    }
    return map;
}

export function getTopicalClipMetadata(entry) {
    return entry?.data?.extensions?.aikobots?.topical_clip || null;
}

function setTopicalClipMetadata(entry, metadata) {
    entry.data = entry.data && typeof entry.data === 'object' ? entry.data : {};
    entry.data.extensions = entry.data.extensions && typeof entry.data.extensions === 'object' ? entry.data.extensions : {};
    entry.data.extensions.aikobots = entry.data.extensions.aikobots && typeof entry.data.extensions.aikobots === 'object'
        ? entry.data.extensions.aikobots
        : {};
    entry.data.extensions.aikobots.topical_clip = metadata;
}

function isSameEntry(left, right) {
    const leftId = getEntryStableId(left);
    const rightId = getEntryStableId(right);
    return leftId !== null && rightId !== null && leftId === rightId;
}

function findEntryByStableId(lorebookData, id) {
    const wanted = id === undefined || id === null ? null : String(id);
    if (!wanted) return null;
    return Object.values(lorebookData?.entries || {})
        .find(entry => getEntryStableId(entry) === wanted) || null;
}

function getTopicalSourceEntries(lorebookData, targetEntry = null) {
    return Object.values(lorebookData?.entries || {})
        .filter(entry => {
            if (!isMemoryEntry(entry)) return false;
            if (isClipEntryTitle(entry?.comment || '')) return false;
            if (isSidePromptEntryTitle(entry?.comment || '')) return false;
            if (targetEntry && isSameEntry(entry, targetEntry)) return false;
            return true;
        })
        .sort((a, b) => String(a.comment || '').localeCompare(String(b.comment || '')) || getEntrySortValue(a) - getEntrySortValue(b));
}

function getTopicalChangedSourceEntries(allEligibleEntries, targetEntry, rebuildAll) {
    if (rebuildAll || !targetEntry) return allEligibleEntries;
    const metadata = getTopicalClipMetadata(targetEntry);
    if (!metadata?.last_source_snapshot) return allEligibleEntries;
    const previous = buildTopicalSnapshotMap(metadata.last_source_snapshot);
    return allEligibleEntries.filter(entry => {
        const uid = getEntryStableId(entry);
        const hash = stableHashTopicalSourceEntry(entry);
        const key = uid || hash;
        return previous.get(key) !== hash;
    });
}

function formatSourceMemoriesForPrompt(entries) {
    return (entries || []).map((entry, index) => {
        const number = String(index + 1).padStart(3, '0');
        const title = String(entry?.comment || entry?.title || tr('STMemoryBooks_Untitled', 'Untitled'));
        const keys = getEntryKeys(entry).join(', ');
        const content = String(entry?.content || '').trim();
        return [
            tr('STMemoryBooks_TopicalClip_SourceMemoryStart', '=== SOURCE MEMORY {{number}} ===', { number }),
            `${tr('STMemoryBooks_TopicalClip_SourceUid', 'UID')}: ${entry?.uid ?? entry?.id ?? ''}`,
            `${tr('STMemoryBooks_TopicalClip_SourceTitle', 'Title')}: ${title}`,
            `${tr('STMemoryBooks_TopicalClip_SourceKeywords', 'Keywords')}: ${keys}`,
            `${tr('STMemoryBooks_TopicalClip_SourceContent', 'Content')}:`,
            content,
            tr('STMemoryBooks_TopicalClip_SourceMemoryEnd', '=== END SOURCE MEMORY {{number}} ===', { number }),
        ].join('\n');
    }).join('\n\n');
}

function formatSourceMessagesForPrompt(compiledScene) {
    return compiledScene ? toReadableText(compiledScene) : '';
}

function extractClipInnerContent(entry) {
    const formatted = readFormattedClip(entry);
    if (formatted) return formatted.body.trim();
    const content = String(entry?.content || '');
    const headline = getClipHeadlineFromTitle(entry?.comment || '');
    const startMarker = makeClipStartMarker(headline);
    const endMarker = makeClipEndMarker(headline);
    const startIndex = content.indexOf(startMarker);
    const endIndex = content.indexOf(endMarker);
    if (startIndex >= 0 && endIndex > startIndex) {
        return content.slice(startIndex + startMarker.length, endIndex).trim();
    }
    return stripWrapperMarkerLines(content);
}

function buildTopicalClipPrompt({ mode, topic, keywords, sourceEntries, sourceMessages = null, existingClip, template = getTopicalClipPromptTemplate() }) {
    const replacements = {
        MODE: mode === 'update'
            ? tr('STMemoryBooks_TopicalClip_ModeUpdate', 'update')
            : mode === 'create'
                ? tr('STMemoryBooks_TopicalClip_ModeCreate', 'create')
                : String(mode || ''),
        TOPIC: String(topic || ''),
        KEYWORDS: (keywords || []).join(', '),
        SOURCE_MEMORIES: formatSourceMemoriesForPrompt(sourceEntries),
        SOURCE_MESSAGES: formatSourceMessagesForPrompt(sourceMessages),
        EXISTING_CLIP: String(existingClip || ''),
        EXISTING_ENTRY_CONTENT: String(existingClip || ''),
    };
    return String(template || getDefaultTopicalClipPromptTemplate()).replace(
        /\{\{(MODE|TOPIC|KEYWORDS|SOURCE_MEMORIES|SOURCE_MESSAGES|EXISTING_CLIP|EXISTING_ENTRY_CONTENT)\}\}/g,
        (_match, token) => replacements[token] ?? '',
    );
}

async function requestTopicalClipDraft(prompt, profileIndex, hasMessageSource = false, signal = null) {
    if (hasMessageSource) {
        try {
            const settings = extension_settings?.STMemoryBooks?.moduleSettings;
            const selectedKeys = settings?.selectedRegexOutgoing;
            if (settings?.useRegex && Array.isArray(selectedKeys) && selectedKeys.length > 0) {
                prompt = applySelectedRegex(prompt, selectedKeys, { throwOnError: true });
            }
        } catch (e) {
            console.warn('STMemoryBooks: Topical Clip outgoing regex application failed', e);
            throw e;
        }
    }
    const connection = resolveCompactionProfileConnection(profileIndex);
    const extra = {};
    const stmbMaxTokens = Number.parseInt(extension_settings?.STMemoryBooks?.moduleSettings?.maxTokens, 10);
    if (Number.isFinite(stmbMaxTokens) && stmbMaxTokens > 0) {
        extra.max_tokens = stmbMaxTokens;
    } else if (oai_settings?.openai_max_tokens) {
        extra.max_tokens = oai_settings.openai_max_tokens;
    }
    const { text, full } = await requestCompletion({
        api: connection.api,
        model: connection.model || '',
        temperature: connection.temperature ?? 0.3,
        prompt,
        endpoint: connection.endpoint,
        apiKey: connection.apiKey,
        connectionProfileId: connection.connectionProfileId,
        reverseProxy: !!connection.reverseProxy,
        extra,
        useChatCompletionService: !!connection.useChatCompletionService,
        chatCompletionPreset: connection.chatCompletionPreset || '',
        signal,
    });
    // Same response handling as Side Prompts and Memory Assistance: reject truncated output,
    // then apply the selected incoming regex before the draft can reach a lorebook.
    assertProviderDidNotTruncate(full, text);
    let responseText = text;
    try {
        const settings = extension_settings?.STMemoryBooks?.moduleSettings;
        const selectedKeys = settings?.selectedRegexIncoming;
        if (settings?.useRegex && Array.isArray(selectedKeys) && selectedKeys.length > 0) {
            responseText = applySelectedRegex(text || '', selectedKeys);
        }
    } catch (e) {
        console.warn('STMemoryBooks: Topical Clip incoming regex application failed', e);
    }
    const draft = String(responseText || '').trim();
    if (!draft) {
        throw new Error(tr('STMemoryBooks_TopicalClip_EmptyDraft', 'Generated draft is empty.'));
    }
    return draft;
}

async function showTopicalClipPromptEditorPopup() {
    let useDefaultPrompt = !hasCustomPromptTemplate(
        getModuleSettings().topicalClipPromptTemplate,
        DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE,
    );
    const content = DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_TopicalClip_PromptTitle', 'Topical Clip Prompt'))}</h3>
        <div class="world_entry_form_control">
            <textarea id="stmb-topical-clip-prompt-template" class="text_pole textarea_compact" rows="18">${escapeHtml(getTopicalClipPromptTemplate())}</textarea>
        </div>
        <div class="buttons_block gap10px">
            <button id="stmb-topical-clip-save-prompt" type="button" class="menu_button whitespacenowrap">${escapeHtml(tr('STMemoryBooks_Compaction_SavePrompt', 'Save Prompt'))}</button>
            <button id="stmb-topical-clip-reset-prompt" type="button" class="menu_button whitespacenowrap">${escapeHtml(tr('STMemoryBooks_Compaction_ResetPrompt', 'Reset to Default'))}</button>
            <button id="stmb-topical-clip-cancel-prompt" type="button" class="menu_button whitespacenowrap">${escapeHtml(tr('STMemoryBooks_Cancel', 'Cancel'))}</button>
        </div>
    `);
    const popup = new Popup(content, POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: false,
        cancelButton: false,
    });
    markStmbPopup(popup);
    const showPromise = popup.show();
    const textarea = popup.dlg?.querySelector('#stmb-topical-clip-prompt-template');
    textarea?.addEventListener('input', () => {
        useDefaultPrompt = false;
    });

    popup.dlg?.querySelector('#stmb-topical-clip-save-prompt')?.addEventListener('click', () => {
        const nextTemplate = textarea?.value || '';
        const error = validateTopicalClipPromptTemplate(nextTemplate, { includeMemories: true, includeMessages: true });
        if (error) {
            toastr.error(error, 'STMemoryBooks');
            return;
        }
        setTopicalClipPromptTemplate(useDefaultPrompt ? '' : nextTemplate);
        popup.completeAffirmative();
    });
    popup.dlg?.querySelector('#stmb-topical-clip-reset-prompt')?.addEventListener('click', () => {
        if (textarea) {
            useDefaultPrompt = true;
            textarea.value = getDefaultTopicalClipPromptTemplate();
            textarea.focus();
        }
    });
    popup.dlg?.querySelector('#stmb-topical-clip-cancel-prompt')?.addEventListener('click', () => {
        popup.completeCancelled();
    });

    return await showPromise === POPUP_RESULT.AFFIRMATIVE;
}

async function confirmTopicalClipTokenException({ estimatedTokens: tokenCount, threshold, eligibleCount, usedCount }) {
    const content = DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_TopicalClip_TokenWarningTitle', 'Topical Clip token warning'))}</h3>
        <p>${escapeHtml(tr('STMemoryBooks_TopicalClip_TokenWarningMessage', 'This Topical Clip request is estimated at {{tokens}} tokens, above the warning threshold of {{threshold}}. Eligible source memories: {{eligible}}. Source memories to use: {{used}}.', {
            tokens: tokenCount,
            threshold,
            eligible: eligibleCount,
            used: usedCount,
        }))}</p>
        <p>${escapeHtml(tr('STMemoryBooks_TopicalClip_TokenWarningAdvice', 'Raise the token warning threshold in settings, reduce source memories later, or allow this one run to continue.'))}</p>
    `);
    const popup = new Popup(content, POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
        customButtons: [
            { text: tr('STMemoryBooks_TopicalClip_RunOnceAnyway', 'Run Once Anyway'), result: POPUP_RESULT.CUSTOM1, appendAtEnd: true },
        ],
    });
    markStmbPopup(popup);
    return await popup.show() === POPUP_RESULT.CUSTOM1;
}

function formatLocalTopicalClipTimestamp(date = new Date()) {
    const pad = value => String(value).padStart(2, '0');
    return [
        date.getFullYear(),
        '-',
        pad(date.getMonth() + 1),
        '-',
        pad(date.getDate()),
        ' ',
        pad(date.getHours()),
        pad(date.getMinutes()),
    ].join('');
}

function makeDuplicateSafeTopicalFallbackHeadline(lorebookData, topic) {
    const base = `About ${validateClipHeadline(topic)} (Topical Clip ${formatLocalTopicalClipTimestamp()})`;
    let headline = base;
    let suffix = 2;
    while (getClipEntryByFinalTitle(lorebookData, makeClipEntryTitle(headline))) {
        headline = `${base} ${suffix}`;
        suffix += 1;
    }
    return headline;
}

function getTopicalDuplicateCreateMessage() {
    return tr('STMemoryBooks_TopicalClip_DuplicateCreateTitle', 'An entry with this title already exists. Choose update mode or use a different topic/title.');
}

function createTopicalClipRunMetadata({ topic, keywords, lorebookName, sourceSnapshot, messageSource = null }) {
    return {
        version: 2,
        topic,
        keywords,
        source_memory_book: lorebookName,
        last_successful_run_at: new Date().toISOString(),
        last_source_snapshot: sourceSnapshot,
        last_message_source: messageSource,
    };
}

async function saveTopicalClipDraft(context, draft, options = {}) {
    const {
        lorebookName,
        mode,
        topic,
        keywords,
        targetUid,
        targetContentHash,
        sourceSnapshot,
        messageSource,
    } = context || {};
    const contentDraft = String(draft || '').trim();
    if (!contentDraft) {
        throw new Error(tr('STMemoryBooks_TopicalClip_EmptyDraft', 'Generated draft is empty.'));
    }
    const keywordsArray = Array.isArray(keywords) ? keywords : [];

    let result = null;
    const entrySettings = context.entrySettings?.enabled ? context.entrySettings : null;
    // Catch-up passes its stop epoch so a /stmb-stop that lands while this save waits for the
    // write lane or the lorebook load still prevents the write.
    const throwIfSaveStopped = () => {
        if (options.stopEpoch !== undefined) throwIfStmbStopped(options.stopEpoch);
    };
    await withStmbWriteLane({ type: 'lorebook', name: lorebookName }, async () => {
        throwIfSaveStopped();
        const freshLorebook = await loadWorldInfo(lorebookName);
        throwIfSaveStopped();
        if (!freshLorebook?.entries) {
            throw new Error(tr('STMemoryBooks_Error_FailedToLoadLorebook', 'Failed to load lorebook'));
        }
        if (context.messageSelection && !validateChatSelection(
            context.messageSelection, chat, getStmbChatKey(getCurrentStmbChatRef()))) {
            throw new Error(tr('STMemoryBooks_Extract_Changed', 'The chat or selected messages changed. Select them again.'));
        }

        if (mode === 'update' && !options.forceCreateNew) {
            const target = findEntryByStableId(freshLorebook, targetUid);
            if (!target) {
                throw new Error(tr('STMemoryBooks_TopicalClip_NoTargetEntry', 'Choose an entry to update.'));
            }
            const currentHash = stableHashString(String(target.content || ''));
            if (targetContentHash && currentHash !== targetContentHash) {
                const staleError = new Error(tr('STMemoryBooks_TopicalClip_TargetChanged', 'The selected Clip changed after draft generation.'));
                staleError.code = 'TOPICAL_CLIP_TARGET_CHANGED';
                throw staleError;
            }
            if (!!target.disable !== !!context.targetDisabled) {
                const staleError = new Error(tr('STMemoryBooks_TopicalClip_TargetChanged', 'The selected Clip changed after draft generation.'));
                staleError.code = 'TOPICAL_CLIP_TARGET_CHANGED';
                throw staleError;
            }

            const headline = getClipHeadlineFromTitle(target.comment || makeTopicalClipHeadline(topic));
            const format = context.format || getClipFormat(getClipFormatKind(target));
            target.content = createTopicalClipEntryContent(headline, contentDraft, format);
            setClipFormat(target, format, headline);
            target.key = keywordsArray;
            target.keysecondary = Array.isArray(target.keysecondary) ? target.keysecondary : [];
            target.constant = false;
            target.vectorized = true;
            target.selective = true;
            target.disable = false;
            applyClipInsertion(target, entrySettings);
            setTopicalClipMetadata(target, createTopicalClipRunMetadata({
                topic,
                keywords: keywordsArray,
                lorebookName,
                sourceSnapshot,
                messageSource,
            }));
            await saveLorebook(lorebookName, freshLorebook);
            result = { mode: 'update', lorebookData: freshLorebook };
            return;
        }

        const headline = options.forceCreateNew
            ? makeDuplicateSafeTopicalFallbackHeadline(freshLorebook, topic)
            : makeTopicalClipHeadline(topic);
        const title = makeClipEntryTitle(headline);
        if (getClipEntryByFinalTitle(freshLorebook, title)) {
            throw new Error(getTopicalDuplicateCreateMessage());
        }
        const entry = createWorldInfoEntry(lorebookName, freshLorebook);
        if (!entry) {
            throw new Error(tr('STMemoryBooks_Clip_ErrorCreateEntryFailed', 'Failed to create clip entry.'));
        }
        entry.comment = title;
        const format = options.forceCreateNew ? getClipFormat('topical') : context.format || getClipFormat('topical');
        entry.content = createTopicalClipEntryContent(headline, contentDraft, format);
        setClipFormat(entry, format, headline);
        entry.key = keywordsArray;
        entry.keysecondary = Array.isArray(entry.keysecondary) ? entry.keysecondary : [];
        entry.constant = false;
        entry.vectorized = true;
        entry.selective = true;
        entry.disable = false;
        entry.position = typeof entry.position === 'number' ? entry.position : 0;
        entry.order = typeof entry.order === 'number' ? entry.order : 100;
        applyClipInsertion(entry, entrySettings);
        setTopicalClipMetadata(entry, createTopicalClipRunMetadata({
            topic,
            keywords: keywordsArray,
            lorebookName,
            sourceSnapshot,
            messageSource,
        }));
        await saveLorebook(lorebookName, freshLorebook);
        result = { mode: 'create', lorebookData: freshLorebook };
    });
    return result;
}

export async function applyClipReviewSuggestion(lorebookName, candidate, options = {}) {
    let applied = false;
    await withStmbWriteLane({ type: 'lorebook', name: lorebookName }, async () => {
        const lorebookData = await loadWorldInfo(lorebookName);
        const entry = findEntryByStableId(lorebookData, candidate?.uid);
        if (!entry) throw new Error(tr('STMemoryBooks_ClipReview_TargetMissing', 'The suggested Clip no longer exists.'));
        if (entry.disable) throw new Error(tr('STMemoryBooks_ClipReview_TargetDisabled', 'This Clip is disabled. Run Memory Assistance again after enabling it.'));
        if (!isClipEntryTitle(entry.comment || '')) {
            throw new Error(tr('STMemoryBooks_ClipReview_TargetNotClip', 'The suggestion target is no longer an STMB Clip.'));
        }
        const actualType = getTopicalClipMetadata(entry) ? 'topical' : 'ordinary';
        if (candidate?.type !== actualType) {
            throw new Error(tr('STMemoryBooks_ClipReview_TargetTypeChanged', 'The Clip type changed after this review. Run Memory Assistance again.'));
        }
        if (candidate?.contentHash && stableHashString(entry.content || '') !== candidate.contentHash) {
            const error = new Error(tr('STMemoryBooks_ClipReview_TargetChanged', 'The Clip changed after this review. Run Memory Assistance again before applying the suggestion.'));
            error.code = 'CLIP_REVIEW_TARGET_CHANGED';
            throw error;
        }

        if (candidate.type === 'ordinary') {
            let content = String(entry.content || '');
            const headline = getClipHeadlineFromTitle(entry.comment || '');
            for (const addition of candidate.additions || []) {
                if (hasDuplicateBullet(content, addition.text)) continue;
                content = buildUpdatedExistingContent({ ...entry, content }, addition.text, headline);
            }
            if (content === entry.content) return;
            if (!options.skipLongEntryWarning && !await showLongEntryWarning(lorebookName, lorebookData, entry, content)) return;
            entry.content = content;
        } else {
            const headline = getClipHeadlineFromTitle(entry.comment || '');
            const format = getClipFormat(getClipFormatKind(entry));
            entry.content = createTopicalClipEntryContent(headline, candidate.proposedContent, format);
            setClipFormat(entry, format, headline);
            const prior = getTopicalClipMetadata(entry) || {};
            setTopicalClipMetadata(entry, {
                ...prior,
                version: Math.max(2, Number(prior.version || 0)),
                last_successful_run_at: new Date().toISOString(),
                last_message_source: candidate.messageSource || prior.last_message_source || null,
            });
        }
        await saveLorebook(lorebookName, lorebookData);
        applied = true;
    });
    return applied;
}

async function confirmTopicalClipTargetChangedCreateNew() {
    const content = DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_TopicalClip_TargetChangedTitle', 'Selected Clip changed'))}</h3>
        <p>${escapeHtml(tr('STMemoryBooks_TopicalClip_TargetChangedMessage', 'The selected Clip changed after this draft was generated. Create a new Topical Clip entry instead, or abort without saving.'))}</p>
    `);
    const popup = new Popup(content, POPUP_TYPE.CONFIRM, '', {
        okButton: tr('STMemoryBooks_TopicalClip_CreateNewInstead', 'Create New Entry'),
        cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
    });
    markStmbPopup(popup);
    return await popup.show() === POPUP_RESULT.AFFIRMATIVE;
}

function buildTopicalClipTargetOptions(entries) {
    return (entries || []).map(entry => {
        const uid = getEntryStableId(entry);
        const keys = getEntryKeys(entry);
        const label = keys.length
            ? `${entry.comment || ''} (${keys.join(', ')})`
            : String(entry.comment || '');
        return `<option value="${escapeHtml(uid || '')}">${escapeHtml(label)}${entry.disable ? ` (${escapeHtml(tr('STMemoryBooks_CombineClips_Disabled', 'disabled'))})` : ''}</option>`;
    }).join('');
}

function getTopicalSourcePickerId(entry) {
    return getEntryStableId(entry) || stableHashTopicalSourceEntry(entry);
}

function buildTopicalSourceMemoryOptions(entries, selectedIds = null) {
    return (entries || []).map(entry => {
        const id = getTopicalSourcePickerId(entry);
        if (!id) return '';
        const label = String(entry.comment || tr('STMemoryBooks_Untitled', 'Untitled'));
        const checked = selectedIds === null || selectedIds.has(String(id)) ? ' checked' : '';
        return `<label class="flex-container flexGap10" style="align-items:center; margin:2px 0"><input type="checkbox" class="stmb-topical-clip-source-item" value="${escapeHtml(id)}"${checked} /> <span>${escapeHtml(label)}</span></label>`;
    }).join('');
}

function getTopicalClipTargetEntries(lorebookData, showDisabled = false) {
    return Object.values(lorebookData?.entries || {})
        .filter(entry => isClipEntryTitle(entry?.comment || '') && (showDisabled || !entry.disable))
        .sort((a, b) => String(a.comment || '').localeCompare(String(b.comment || '')));
}

function buildTopicalClipPopupHtml(defaultLorebookName) {
    const lorebookOptions = [
        '<option></option>',
        ...world_names.map(name => `<option value="${escapeHtml(name)}"${name === defaultLorebookName ? ' selected' : ''}>${escapeHtml(name)}</option>`),
    ].join('');
    return DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_TopicalClip_Title', 'Topical Clip'))}</h3>
        <p class="opacity70p">${escapeHtml(tr('STMemoryBooks_TopicalClip_Description', 'Create or update a focused Clip-style memory entry about one topic.'))}</p>
        <div class="stmb-topical-clip">
            <div class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_SourceMemoryBook', 'Source Memory Book'))}</h4>
                <select id="stmb-topical-clip-lorebook-select" class="text_pole">
                    ${lorebookOptions}
                </select>
            </div>
            <label class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_Topic', 'Topic'))}</h4>
                <input id="stmb-topical-clip-topic" class="text_pole" type="text" />
            </label>
            <label class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_Keywords', 'Keywords'))}</h4>
                <input id="stmb-topical-clip-keywords" class="text_pole" type="text" />
                <small class="opacity70p">${escapeHtml(tr('STMemoryBooks_TopicalClip_KeywordsHelp', 'Saving updates this entry’s activation keywords. Empty keywords are filled from Topic.'))}</small>
            </label>
            <label class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_Mode', 'Mode'))}</h4>
                <select id="stmb-topical-clip-mode" class="text_pole">
                    <option value="create" selected>${escapeHtml(tr('STMemoryBooks_TopicalClip_CreateNew', 'Create new Topical Clip'))}</option>
                    <option value="update">${escapeHtml(tr('STMemoryBooks_TopicalClip_UpdateExisting', 'Update existing entry'))}</option>
                </select>
            </label>
            <div id="stmb-topical-clip-target-row" class="world_entry_form_control" hidden>
                <h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_TargetEntry', 'Entry to update'))}</h4>
                <label class="checkbox_label"><input id="stmb-topical-clip-show-disabled" type="checkbox" /> <span>${escapeHtml(tr('STMemoryBooks_Clip_ShowDisabled', 'Show disabled clips'))}</span></label>
                <select id="stmb-topical-clip-target-select" class="text_pole"></select>
                <small id="stmb-topical-clip-metadata-message" class="opacity70p"></small>
                <small class="opacity70p">${escapeHtml(tr('STMemoryBooks_TopicalClip_DisabledTargetHelp', 'Updating a disabled clip enables it when saved.'))}</small>
            </div>
            <div id="stmb-topical-clip-rebuild-row" class="world_entry_form_control" hidden>
                <label class="checkbox_label">
                    <input id="stmb-topical-clip-rebuild-all" type="checkbox" />
                    <span>${escapeHtml(tr('STMemoryBooks_TopicalClip_RebuildAll', 'Rebuild from all source memories'))}</span>
                </label>
            </div>
            <div class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_SourceTypes', 'Sources'))}</h4>
                <label class="checkbox_label">
                    <input id="stmb-topical-clip-include-memories" type="checkbox" checked />
                    <span>${escapeHtml(tr('STMemoryBooks_TopicalClip_IncludeMemories', 'Include saved Memories'))}</span>
                </label>
                <label class="checkbox_label">
                    <input id="stmb-topical-clip-include-messages" type="checkbox" />
                    <span>${escapeHtml(tr('STMemoryBooks_TopicalClip_IncludeMessages', 'Include chat messages'))}</span>
                </label>
                <label class="checkbox_label">
                    <input id="stmb-topical-clip-include-hidden-messages" type="checkbox"${getModuleSettings().topicalClipIncludeHiddenMessages ? ' checked' : ''} />
                    <span>${escapeHtml(tr('STMemoryBooks_TopicalClip_IncludeHiddenMessages', 'Also use hidden messages'))}</span>
                </label>
                <button id="stmb-topical-clip-extract" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_Extract_Open', 'Extract…'))}</button>
                <select id="stmb-topical-clip-message-mode" class="text_pole" hidden>
                    <option value="range">${escapeHtml(tr('STMemoryBooks_TopicalClip_MessageRange', 'Message range'))}</option>
                    <option value="selection">${escapeHtml(tr('STMemoryBooks_Extract_Selected', 'Selected messages'))}</option>
                </select>
                <div id="stmb-topical-clip-selection-info" hidden>
                    <span id="stmb-topical-clip-selection-count"></span>
                    <button id="stmb-topical-clip-edit-selection" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_Extract_Edit', 'Edit selection'))}</button>
                </div>
                <div id="stmb-topical-clip-message-range" class="flex-container gap10px" hidden>
                    <label class="flex1"><span>${escapeHtml(tr('STMemoryBooks_TopicalClip_MessageStart', 'Start message ID'))}</span><input id="stmb-topical-clip-message-start" class="text_pole" type="number" min="0" /></label>
                    <label class="flex1"><span>${escapeHtml(tr('STMemoryBooks_TopicalClip_MessageEnd', 'End message ID'))}</span><input id="stmb-topical-clip-message-end" class="text_pole" type="number" min="0" /></label>
                </div>
            </div>
            <div id="stmb-topical-clip-source-picker-row" class="world_entry_form_control">
                <label class="checkbox_label">
                    <input id="stmb-topical-clip-use-selected-sources" type="checkbox" />
                    <span>${escapeHtml(tr('STMemoryBooks_TopicalClip_UseSelectedMemories', 'Use only selected memories'))}</span>
                </label>
                <div id="stmb-topical-clip-source-picker-controls" hidden>
                    <h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_SourceMemoryPicker', 'Source memories'))}</h4>
                    <div class="stmb-button-row marginBot5">
                        <button id="stmb-topical-clip-source-select-all" type="button" class="menu_button stmb-nowrap-button">${escapeHtml(tr('STMemoryBooks_SelectAll', 'Select All'))}</button>
                        <button id="stmb-topical-clip-source-deselect-all" type="button" class="menu_button stmb-nowrap-button">${escapeHtml(tr('STMemoryBooks_DeselectAll', 'Deselect All'))}</button>
                    </div>
                    <div id="stmb-topical-clip-source-list" style="max-height:300px; overflow-y:auto; border:1px solid var(--SmartHover2); padding:6px"></div>
                </div>
            </div>
            ${buildCompactionProfileControl('stmb-topical-clip-profile-select', {
                label: tr('STMemoryBooks_TopicalClip_Profile', 'Generation Profile'),
            })}
            ${buildClipInsertionControls('stmb-topical-clip')}
            <div class="buttons_block justifyCenter gap10px whitespacenowrap">
                <button id="stmb-topical-clip-edit-prompt" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_TopicalClip_EditPrompt', 'Edit Topical Clip Prompt'))}</button>
                <button id="stmb-topical-clip-edit-format" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_TopicalClip_EditFormat', 'Edit Topical Format'))}</button>
                <button id="stmb-combine-clips-open" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_CombineClips_Open', 'Combine Clips'))}</button>
            </div>
            <div id="stmb-topical-clip-diagnostics" class="info_block info-block"></div>
            <div class="buttons_block justifyCenter gap10px whitespacenowrap">
                <button id="stmb-topical-clip-generate" type="button" class="menu_button whitespacenowrap">${escapeHtml(tr('STMemoryBooks_TopicalClip_GenerateDraft', 'Generate Draft'))}</button>
            </div>
            <label class="world_entry_form_control">
                <h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_Draft', 'Generated draft'))}</h4>
                <textarea id="stmb-topical-clip-draft" class="text_pole stmb-clip-preview" rows="14"></textarea>
            </label>
            <div class="buttons_block justifyCenter gap10px whitespacenowrap">
                <button id="stmb-topical-clip-save" type="button" class="menu_button whitespacenowrap" disabled>${escapeHtml(tr('STMemoryBooks_TopicalClip_Save', 'Save Topical Clip'))}</button>
            </div>
        </div>
    `);
}

export async function showTopicalClipPopup(options = {}) {
    if (!Array.isArray(world_names) || world_names.length === 0) {
        toastr.error(tr('STMemoryBooks_Compaction_NoLorebooks', 'No Memory Books were found.'), 'STMemoryBooks');
        return false;
    }

    const requestedLorebookName = String(options.lorebookName || '').trim();
    const defaultLorebookName = requestedLorebookName && world_names.includes(requestedLorebookName)
        ? requestedLorebookName
        : await getDefaultCompactionLorebookName();
    const popup = new Popup(buildTopicalClipPopupHtml(defaultLorebookName), POPUP_TYPE.TEXT, '', options.showGoBack ? withGoBackButton({
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: false,
        cancelButton: tr('STMemoryBooks_Close', 'Close'),
    }) : {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: false,
        cancelButton: tr('STMemoryBooks_Close', 'Close'),
    });
    markStmbPopup(popup);

    let currentLorebookName = '';
    let currentLorebookData = null;
    let currentTargetEntries = [];
    let generationContext = null;
    let selectedMessages = options.messageSelection || null;
    let draftRevision = 0;

    const showPromise = popup.show();
    initializeCompactionLorebookSelect(popup, 'stmb-topical-clip-lorebook-select', {
        placeholder: tr('STMemoryBooks_Compaction_SelectMemoryBook', 'Select a Memory Book...'),
    });
    initializeCompactionProfileSelect(popup, 'stmb-topical-clip-profile-select', {
        placeholder: tr('STMemoryBooks_Compaction_SelectProfile', 'Select a Compaction profile...'),
    });

    const dlg = popup.dlg;
    const lorebookSelect = dlg?.querySelector('#stmb-topical-clip-lorebook-select');
    const modeSelect = dlg?.querySelector('#stmb-topical-clip-mode');
    const topicInput = dlg?.querySelector('#stmb-topical-clip-topic');
    const keywordsInput = dlg?.querySelector('#stmb-topical-clip-keywords');
    const targetRow = dlg?.querySelector('#stmb-topical-clip-target-row');
    const targetSelect = dlg?.querySelector('#stmb-topical-clip-target-select');
    const metadataMessage = dlg?.querySelector('#stmb-topical-clip-metadata-message');
    const rebuildRow = dlg?.querySelector('#stmb-topical-clip-rebuild-row');
    const rebuildInput = dlg?.querySelector('#stmb-topical-clip-rebuild-all');
    const includeMemoriesInput = dlg?.querySelector('#stmb-topical-clip-include-memories');
    const includeMessagesInput = dlg?.querySelector('#stmb-topical-clip-include-messages');
    const messageRange = dlg?.querySelector('#stmb-topical-clip-message-range');
    const messageMode = dlg?.querySelector('#stmb-topical-clip-message-mode');
    const selectionInfo = dlg?.querySelector('#stmb-topical-clip-selection-info');
    const selectionCount = dlg?.querySelector('#stmb-topical-clip-selection-count');
    if (selectedMessages) {
        includeMessagesInput.checked = true;
        includeMemoriesInput.checked = false;
        messageMode.value = 'selection';
    }
    const messageStartInput = dlg?.querySelector('#stmb-topical-clip-message-start');
    const messageEndInput = dlg?.querySelector('#stmb-topical-clip-message-end');
    const sceneMarkers = getSceneMarkers();
    if (messageStartInput) messageStartInput.value = sceneMarkers.sceneStart ?? getHighestMemoryProcessed() ?? 0;
    if (messageEndInput) messageEndInput.value = chat.length === 0 ? '' : sceneMarkers.sceneEnd ?? (chat.length - 1);
    const sourcePickerRow = dlg?.querySelector('#stmb-topical-clip-source-picker-row');
    const useSelectedSourcesInput = dlg?.querySelector('#stmb-topical-clip-use-selected-sources');
    const sourcePickerControls = dlg?.querySelector('#stmb-topical-clip-source-picker-controls');
    const sourceList = dlg?.querySelector('#stmb-topical-clip-source-list');
    const diagnostics = dlg?.querySelector('#stmb-topical-clip-diagnostics');
    const draftTextarea = dlg?.querySelector('#stmb-topical-clip-draft');
    const saveButton = dlg?.querySelector('#stmb-topical-clip-save');
    setupClipInsertionControls(dlg, 'stmb-topical-clip');
    dlg?.querySelector('#stmb-topical-clip-edit-format')?.addEventListener('click', () => { void showClipTemplateEditor('topical'); });
    const showDisabledInput = dlg?.querySelector('#stmb-topical-clip-show-disabled');
    const generateButton = dlg?.querySelector('#stmb-topical-clip-generate');
    dlg?.querySelector('#stmb-combine-clips-open')?.addEventListener('click', () => {
        void showCombineClipsPopup({ lorebookName: currentLorebookName });
    });

    if (modeSelect && ['create', 'update'].includes(String(options.mode || ''))) modeSelect.value = options.mode;
    if (topicInput) topicInput.value = String(options.topic || '');
    if (keywordsInput) keywordsInput.value = Array.isArray(options.keywords)
        ? options.keywords.join(', ')
        : String(options.keywords || '');

    const getMode = () => modeSelect?.value || 'create';
    const getSelectedTargetEntry = () => findEntryByStableId(currentLorebookData, targetSelect?.value || '');
    const getAllEligibleSources = () => {
        const target = getMode() === 'update' ? getSelectedTargetEntry() : null;
        return currentLorebookData ? getTopicalSourceEntries(currentLorebookData, target) : [];
    };
    const getSelectedSourceIds = () => new Set(
        Array.from(sourceList?.querySelectorAll('.stmb-topical-clip-source-item') || [])
            .filter(checkbox => checkbox.checked)
            .map(checkbox => String(checkbox.value)),
    );
    const getSelectedSourceEntries = (allEligibleSources) => {
        const selectedIds = getSelectedSourceIds();
        return (allEligibleSources || [])
            .filter(entry => selectedIds.has(String(getTopicalSourcePickerId(entry))));
    };
    const getSourceEntriesToUse = (allEligibleSources) => {
        if (!includeMemoriesInput?.checked) return [];
        if (useSelectedSourcesInput?.checked) {
            return getSelectedSourceEntries(allEligibleSources);
        }
        const target = getMode() === 'update' ? getSelectedTargetEntry() : null;
        const rebuildAll = !!rebuildInput?.checked;
        return getMode() === 'update'
            ? getTopicalChangedSourceEntries(allEligibleSources, target, rebuildAll)
            : allEligibleSources;
    };
    const clearDraft = () => {
        draftRevision++;
        generationContext = null;
        if (draftTextarea) draftTextarea.value = '';
        if (saveButton) saveButton.disabled = true;
    };
    dlg.querySelector('#stmb-topical-clip-entry-settings')?.addEventListener('change', clearDraft);
    dlg.querySelector('#stmb-topical-clip-entry-settings')?.addEventListener('input', clearDraft);
    dlg.querySelector('#stmb-topical-clip-entry-settings-enabled')?.addEventListener('change', clearDraft);
    const renderSourcePicker = (preserveSelection = true) => {
        if (!sourceList) return;
        const selectedIds = preserveSelection ? getSelectedSourceIds() : null;
        const allEligible = getAllEligibleSources();
        sourceList.innerHTML = allEligible.length
            ? buildTopicalSourceMemoryOptions(allEligible, selectedIds)
            : `<div class="opacity70p">${escapeHtml(tr('STMemoryBooks_TopicalClip_NoMemories', 'No STMB memory entries were found in this Memory Book.'))}</div>`;
        mountListSort(sourceList, getPopupSort(popup), { title: tr('STMemoryBooks_Entry', 'Entry') },
            { title: row => row.textContent.trim() }, ':scope > label');
        if (sourcePickerControls) {
            sourcePickerControls.hidden = !includeMemoriesInput?.checked || !useSelectedSourcesInput?.checked;
        }
        if (sourcePickerRow) sourcePickerRow.hidden = !includeMemoriesInput?.checked;
    };
    const renderDiagnostics = (message = '') => {
        if (!diagnostics) return;
        const allEligible = getAllEligibleSources();
        const used = getSourceEntriesToUse(allEligible);
        const threshold = Number.parseInt(extension_settings?.STMemoryBooks?.moduleSettings?.tokenWarningThreshold, 10) || 30000;
        const prefix = tr('STMemoryBooks_TopicalClip_Diagnostics', 'Eligible source memories: {{eligible}}. Source memories to use: {{used}}. Token warning threshold: {{threshold}}.', {
            eligible: allEligible.length,
            used: used.length,
            threshold,
        });
        diagnostics.textContent = message ? `${prefix} ${message}` : prefix;
    };
    const renderTargetMetadataMessage = () => {
        if (!metadataMessage) return;
        const target = getSelectedTargetEntry();
        if (!target || getMode() !== 'update') {
            metadataMessage.textContent = '';
            return;
        }
        metadataMessage.textContent = getTopicalClipMetadata(target)
            ? ''
            : tr('STMemoryBooks_TopicalClip_MetadataMissing', 'This entry has no Topical Clip run history. The first update will use all eligible source memories.');
    };
    const renderMode = () => {
        const updateMode = getMode() === 'update';
        if (targetRow) targetRow.hidden = !updateMode;
        if (rebuildRow) rebuildRow.hidden = !updateMode || !includeMemoriesInput?.checked;
        if (messageRange) messageRange.hidden = !includeMessagesInput?.checked || messageMode.value === 'selection';
        messageMode.hidden = !includeMessagesInput?.checked;
        selectionInfo.hidden = !includeMessagesInput?.checked || messageMode.value !== 'selection';
        selectionCount.textContent = tr('STMemoryBooks_Extract_SelectedCount', 'Selected messages: {{count}}', { count: selectedMessages?.messages?.length || 0 });
        renderSourcePicker();
        renderTargetMetadataMessage();
        renderDiagnostics();
        clearDraft();
    };
    const renderTargets = (preserveSourceSelection = true) => {
        currentTargetEntries = getTopicalClipTargetEntries(currentLorebookData, showDisabledInput.checked);
        if (targetSelect) {
            targetSelect.innerHTML = [
                '<option></option>',
                buildTopicalClipTargetOptions(currentTargetEntries),
            ].join('');
        }
        renderSourcePicker(preserveSourceSelection);
        renderTargetMetadataMessage();
        renderDiagnostics();
    };
    const loadSelectedLorebook = async (lorebookName) => {
        currentLorebookName = lorebookName || '';
        currentLorebookData = null;
        currentTargetEntries = [];
        clearDraft();
        renderSourcePicker(false);
        if (!currentLorebookName) {
            renderDiagnostics(tr('STMemoryBooks_Compaction_NoSelectedLorebook', 'Select a Memory Book to see eligible entries.'));
            renderTargets(false);
            return;
        }
        try {
            currentLorebookData = await loadWorldInfo(currentLorebookName);
            if (!currentLorebookData?.entries) {
                throw new Error(tr('STMemoryBooks_Error_FailedToLoadLorebook', 'Failed to load lorebook'));
            }
            renderTargets(false);
        } catch (error) {
            console.error(`${MODULE_NAME}: Failed to load Topical Clip lorebook:`, error);
            currentLorebookData = null;
            renderTargets(false);
            renderDiagnostics(tr('STMemoryBooks_Error_FailedToLoadLorebook', 'Failed to load lorebook'));
        }
    };

    modeSelect?.addEventListener('change', renderMode);
    showDisabledInput?.addEventListener('change', () => { renderTargets(); clearDraft(); });
    addCompactionSelectChangeListener(lorebookSelect, event => {
        void loadSelectedLorebook(event.target.value || '');
    });
    targetSelect?.addEventListener('change', () => {
        const target = getSelectedTargetEntry();
        if (keywordsInput) keywordsInput.value = getMode() === 'update' && target
            ? getEntryKeys(target).join(', ')
            : '';
        renderSourcePicker();
        renderTargetMetadataMessage();
        renderDiagnostics();
        clearDraft();
    });
    rebuildInput?.addEventListener('change', () => {
        renderDiagnostics();
        clearDraft();
    });
    useSelectedSourcesInput?.addEventListener('change', () => {
        renderSourcePicker();
        renderDiagnostics();
        clearDraft();
    });
    includeMemoriesInput?.addEventListener('change', renderMode);
    includeMessagesInput?.addEventListener('change', renderMode);
    dlg?.querySelector('#stmb-topical-clip-include-hidden-messages')?.addEventListener('change', event => {
        getModuleSettings().topicalClipIncludeHiddenMessages = event.target.checked;
        saveSettingsDebounced();
        clearDraft();
    });
    messageMode?.addEventListener('change', renderMode);
    const pickMessages = async (edit = false) => {
        const selection = await openChatMessageExtractor({ selectOnly: true, initialSelection: edit ? selectedMessages : null });
        if (!selection) return;
        selectedMessages = selection;
        includeMessagesInput.checked = true;
        messageMode.value = 'selection';
        if (!topicInput.value.trim()) topicInput.value = selection.query;
        if (!keywordsInput.value.trim()) keywordsInput.value = selection.query;
        renderMode();
    };
    dlg?.querySelector('#stmb-topical-clip-extract')?.addEventListener('click', () => { void pickMessages(); });
    dlg?.querySelector('#stmb-topical-clip-edit-selection')?.addEventListener('click', () => { void pickMessages(true); });
    messageStartInput?.addEventListener('input', clearDraft);
    messageEndInput?.addEventListener('input', clearDraft);
    sourceList?.addEventListener('change', event => {
        if (!event.target?.matches?.('.stmb-topical-clip-source-item')) return;
        renderDiagnostics();
        clearDraft();
    });
    dlg?.querySelector('#stmb-topical-clip-source-select-all')?.addEventListener('click', event => {
        event.preventDefault();
        sourceList?.querySelectorAll('.stmb-topical-clip-source-item').forEach(checkbox => {
            checkbox.checked = true;
        });
        renderDiagnostics();
        clearDraft();
    });
    dlg?.querySelector('#stmb-topical-clip-source-deselect-all')?.addEventListener('click', event => {
        event.preventDefault();
        sourceList?.querySelectorAll('.stmb-topical-clip-source-item').forEach(checkbox => {
            checkbox.checked = false;
        });
        renderDiagnostics();
        clearDraft();
    });
    topicInput?.addEventListener('input', clearDraft);
    keywordsInput?.addEventListener('input', clearDraft);
    draftTextarea?.addEventListener('input', () => {
        if (saveButton) saveButton.disabled = !String(draftTextarea.value || '').trim() || !generationContext;
    });
    addCompactionSelectChangeListener(dlg?.querySelector('#stmb-topical-clip-profile-select'), event => {
        setCompactionProfileIndex(readIntInput(event.target, getCompactionProfileIndex()));
        clearDraft();
    });
    dlg?.querySelector('#stmb-topical-clip-edit-prompt')?.addEventListener('click', () => {
        void showTopicalClipPromptEditorPopup();
    });
    generateButton?.addEventListener('click', async () => {
        const requestedRevision = draftRevision;
        if (!currentLorebookName || !currentLorebookData?.entries) {
            toastr.error(tr('STMemoryBooks_Compaction_NoSelectedLorebook', 'Select a Memory Book to see eligible entries.'), 'STMemoryBooks');
            return;
        }
        const mode = getMode();
        const topic = String(topicInput?.value || '').trim();
        if (!topic) {
            toastr.error(tr('STMemoryBooks_TopicalClip_EmptyTopic', 'Topic is required.'), 'STMemoryBooks');
            topicInput?.focus();
            return;
        }
        let keywords = parseKeywords(keywordsInput?.value || '');
        if (keywords.length === 0) {
            keywords = [topic];
            if (keywordsInput) keywordsInput.value = topic;
        }
        const target = mode === 'update' ? getSelectedTargetEntry() : null;
        if (mode === 'update' && !target) {
            toastr.error(tr('STMemoryBooks_TopicalClip_NoTargetEntry', 'Choose an entry to update.'), 'STMemoryBooks');
            return;
        }
        const includeMemories = !!includeMemoriesInput?.checked;
        const includeMessages = !!includeMessagesInput?.checked;
        if (!includeMemories && !includeMessages) {
            toastr.error(tr('STMemoryBooks_TopicalClip_NoSourceTypes', 'Select saved Memories, chat messages, or both.'), 'STMemoryBooks');
            return;
        }
        const templateError = validateTopicalClipPromptTemplate(getTopicalClipPromptTemplate(), { includeMemories, includeMessages });
        if (templateError) {
            toastr.error(templateError, 'STMemoryBooks');
            return;
        }

        const allEligibleSources = getTopicalSourceEntries(currentLorebookData, target);
        if (includeMemories && allEligibleSources.length === 0 && !includeMessages) {
            toastr.error(tr('STMemoryBooks_TopicalClip_NoMemories', 'No STMB memory entries were found in this Memory Book.'), 'STMemoryBooks');
            return;
        }
        const sourceEntries = getSourceEntriesToUse(allEligibleSources);
        if (includeMemories && useSelectedSourcesInput?.checked && sourceEntries.length === 0) {
            toastr.error(tr('STMemoryBooks_TopicalClip_NoSelectedMemories', 'Select at least one source memory.'), 'STMemoryBooks');
            renderDiagnostics(tr('STMemoryBooks_TopicalClip_NoSelectedMemories', 'Select at least one source memory.'));
            return;
        }
        if (mode === 'update' && includeMemories && !includeMessages && sourceEntries.length === 0) {
            toastr.info(tr('STMemoryBooks_TopicalClip_NoNewMemories', 'No new STMB memory entries were found for this Topical Clip.'), 'STMemoryBooks');
            renderDiagnostics(tr('STMemoryBooks_TopicalClip_NoNewMemories', 'No new STMB memory entries were found for this Topical Clip.'));
            return;
        }

        let sourceMessages = null;
        let messageSource = null;
        if (includeMessages && messageMode.value === 'selection') {
            const chatKey = getStmbChatKey(getCurrentStmbChatRef());
            if (!validateChatSelection(selectedMessages, chat, chatKey)) {
                toastr.error(tr('STMemoryBooks_Extract_Changed', 'The chat or selected messages changed. Select them again.'), 'STMemoryBooks');
                return;
            }
            const indices = selectedMessages.messages.map(item => item.index);
            try {
                sourceMessages = compileScene(createSceneRequest(indices[0], indices.at(-1)), {
                    messageIndices: indices, includeHiddenMessages: !!getModuleSettings().topicalClipIncludeHiddenMessages,
                });
            } catch (error) {
                toastr.error(error.message, 'STMemoryBooks');
                return;
            }
            messageSource = {
                mode: 'selection', chat_id: sourceMessages.metadata?.chatId || '',
                message_hashes: selectedMessages.messages
                    .filter(item => sourceMessages.messages.some(message => message.id === item.index))
                    .map(item => ({ id: item.index, hash: item.hash })),
            };
        } else if (includeMessages) {
            const rawStart = String(messageStartInput?.value ?? '').trim();
            const rawEnd = String(messageEndInput?.value ?? '').trim();
            const start = Number(rawStart);
            const end = Number(rawEnd);
            if (!rawStart || !rawEnd
                || !Number.isInteger(start) || !Number.isInteger(end)
                || start < 0 || start > end || end >= chat.length) {
                toastr.error(tr('STMemoryBooks_TopicalClip_InvalidMessageRange', 'Enter a valid message range within the current chat.'), 'STMemoryBooks');
                return;
            }
            try {
                sourceMessages = compileScene(createSceneRequest(start, end), {
                    includeHiddenMessages: !!getModuleSettings().topicalClipIncludeHiddenMessages,
                });
            } catch (error) {
                toastr.error(error?.message || tr('STMemoryBooks_TopicalClip_MessageCompileFailed', 'Failed to compile the selected messages.'), 'STMemoryBooks');
                return;
            }
            messageSource = {
                chat_id: sourceMessages.metadata?.chatId || '',
                start,
                end,
                message_hashes: sourceMessages.messages.map(message => ({ id: message.id, hash: stableHashString(JSON.stringify(message)) })),
            };
        }

        const existingClip = mode === 'update' ? extractClipInnerContent(target) : '';
        const prompt = buildTopicalClipPrompt({
            mode,
            topic,
            keywords,
            sourceEntries,
            sourceMessages,
            existingClip,
        });
        const estimatedPromptTokens = estimateTokens(prompt) + 500;
        const threshold = Number.parseInt(extension_settings?.STMemoryBooks?.moduleSettings?.tokenWarningThreshold, 10) || 30000;
        renderDiagnostics(tr('STMemoryBooks_TopicalClip_EstimatedTokens', 'Estimated request tokens: {{tokens}}. Eligible source memories: {{eligible}}. Source memories to use: {{used}}. Token warning threshold: {{threshold}}.', {
            tokens: estimatedPromptTokens,
            eligible: allEligibleSources.length,
            used: sourceEntries.length,
            threshold,
        }));
        if (estimatedPromptTokens > threshold) {
            const allowed = await confirmTopicalClipTokenException({
                estimatedTokens: estimatedPromptTokens,
                threshold,
                eligibleCount: allEligibleSources.length,
                usedCount: sourceEntries.length,
            });
            if (!allowed) return;
        }

        generateButton.disabled = true;
        generateButton.textContent = tr('STMemoryBooks_Jobs_Generating', 'Generating');
        if (saveButton) saveButton.disabled = true;
        try {
            const selectedEntrySettings = readClipInsertionControls(dlg, 'stmb-topical-clip');
            const selectedFormat = getClipFormat(mode === 'update' ? getClipFormatKind(target) : 'topical');
            const profileIndex = getCompactionProfileIndexFromSelect(popup, 'stmb-topical-clip-profile-select');
            setCompactionProfileIndex(profileIndex);
            const draft = await requestTopicalClipDraft(prompt, profileIndex, !!sourceMessages);
            if (requestedRevision !== draftRevision || (messageMode.value === 'selection'
                && !validateChatSelection(selectedMessages, chat, getStmbChatKey(getCurrentStmbChatRef())))) return;
            extension_settings.STMemoryBooks.moduleSettings.topicalClipEntrySettings = selectedEntrySettings;
            saveSettingsDebounced();
            const draftHeadline = mode === 'update'
                ? getClipHeadlineFromTitle(target.comment || makeTopicalClipHeadline(topic))
                : makeTopicalClipHeadline(topic);
            const normalizedDraft = normalizeTopicalClipDraftBody(draft, draftHeadline);
            if (!normalizedDraft) {
                throw new Error(tr('STMemoryBooks_TopicalClip_EmptyDraft', 'Generated draft is empty.'));
            }
            generationContext = {
                lorebookName: currentLorebookName,
                mode,
                topic,
                keywords,
                targetUid: target ? getEntryStableId(target) : null,
                targetContentHash: target ? stableHashString(String(target.content || '')) : null,
                targetDisabled: !!target?.disable,
                entrySettings: selectedEntrySettings,
                format: selectedFormat,
                sourceSnapshot: includeMemories
                    ? snapshotTopicalSourceEntries(allEligibleSources)
                    : (getTopicalClipMetadata(target)?.last_source_snapshot || []),
                messageSource,
                messageSelection: messageMode.value === 'selection' ? selectedMessages : null,
            };
            if (draftTextarea) draftTextarea.value = normalizedDraft;
            if (saveButton) saveButton.disabled = false;
            renderDiagnostics(tr('STMemoryBooks_TopicalClip_DraftReady', 'Draft generated. Review and edit before saving.'));
        } catch (error) {
            generationContext = null;
            console.error(`${MODULE_NAME}: Topical Clip generation failed:`, error);
            toastr.error(error?.message || tr('STMemoryBooks_TopicalClip_Failed', 'Topical Clip generation failed.'), 'STMemoryBooks');
        } finally {
            generateButton.disabled = false;
            generateButton.textContent = tr('STMemoryBooks_TopicalClip_GenerateDraft', 'Generate Draft');
        }
    });
    saveButton?.addEventListener('click', async () => {
        const draft = String(draftTextarea?.value || '').trim();
        if (!generationContext) return;
        if (generationContext.messageSelection && !validateChatSelection(
            generationContext.messageSelection, chat, getStmbChatKey(getCurrentStmbChatRef()))) {
            toastr.error(tr('STMemoryBooks_Extract_Changed', 'The chat or selected messages changed. Select them again.'), 'STMemoryBooks');
            clearDraft();
            return;
        }
        if (!draft) {
            toastr.error(tr('STMemoryBooks_TopicalClip_EmptyDraft', 'Generated draft is empty.'), 'STMemoryBooks');
            return;
        }
        saveButton.disabled = true;
        try {
            const result = await saveTopicalClipDraft(generationContext, draft);
            toastr.success(result?.mode === 'update'
                ? tr('STMemoryBooks_TopicalClip_UpdateSuccess', 'Topical Clip entry updated.')
                : tr('STMemoryBooks_TopicalClip_SaveSuccess', 'Topical Clip saved to Memory Book.'),
            'STMemoryBooks');
            popup.completeAffirmative();
        } catch (error) {
            if (error?.code === 'TOPICAL_CLIP_TARGET_CHANGED') {
                const createNew = await confirmTopicalClipTargetChangedCreateNew();
                if (createNew) {
                    try {
                        const result = await saveTopicalClipDraft(generationContext, draft, { forceCreateNew: true });
                        toastr.success(result?.mode === 'create'
                            ? tr('STMemoryBooks_TopicalClip_SaveSuccess', 'Topical Clip saved to Memory Book.')
                            : tr('STMemoryBooks_TopicalClip_UpdateSuccess', 'Topical Clip entry updated.'),
                        'STMemoryBooks');
                        popup.completeAffirmative();
                        return;
                    } catch (fallbackError) {
                        console.error(`${MODULE_NAME}: Failed to save stale Topical Clip as a new entry:`, fallbackError);
                        toastr.error(fallbackError?.message || tr('STMemoryBooks_TopicalClip_SaveFailed', 'Failed to save Topical Clip.'), 'STMemoryBooks');
                    }
                }
            } else {
                console.error(`${MODULE_NAME}: Failed to save Topical Clip:`, error);
                toastr.error(error?.message || tr('STMemoryBooks_TopicalClip_SaveFailed', 'Failed to save Topical Clip.'), 'STMemoryBooks');
            }
            saveButton.disabled = false;
        }
    });

    renderMode();
    await loadSelectedLorebook(defaultLorebookName);
    return await showPromise === POPUP_RESULT.AFFIRMATIVE;
}

let topicalCatchupRunning = false;

function getTopicalCatchupEntrySettings() {
    return {
        ...getTopicalClipEntrySettings(),
        enabled: !!getModuleSettings().topicalClipEntrySettings?.enabled,
    };
}

// Capture the target as plain values at read time, so the stale-target check later compares
// against what the prompt actually used even if the lorebook object is shared and mutated.
function snapshotTopicalCatchupTarget(entry) {
    if (!entry) return null;
    const metadata = getTopicalClipMetadata(entry);
    return {
        uid: getEntryStableId(entry),
        headline: getClipHeadlineFromTitle(entry.comment || ''),
        contentHash: stableHashString(String(entry.content || '')),
        disabled: !!entry.disable,
        formatKind: getClipFormatKind(entry),
        sourceSnapshot: Array.isArray(metadata?.last_source_snapshot)
            ? metadata.last_source_snapshot.map(item => ({ ...item }))
            : [],
        existingClip: extractClipInnerContent(entry),
    };
}

function buildTopicalCatchupSaveContext(base, target, messageSource) {
    return {
        ...base,
        mode: target ? 'update' : 'create',
        targetUid: target?.uid ?? null,
        targetContentHash: target?.contentHash ?? null,
        targetDisabled: !!target?.disabled,
        entrySettings: getTopicalCatchupEntrySettings(),
        format: getClipFormat(target ? target.formatKind : 'topical'),
        sourceSnapshot: target?.sourceSnapshot || [],
        messageSource,
    };
}

function buildTopicalCatchupMessageSource(sourceMessages, start, end) {
    return {
        chat_id: sourceMessages?.metadata?.chatId || '',
        start,
        end,
        message_hashes: (sourceMessages?.messages || []).map(message => ({ id: message.id, hash: stableHashString(JSON.stringify(message)) })),
    };
}

async function showTopicalCatchupFinalReviewPopup({ entryTitle, draft, start, end, incomplete, saveError = '' }) {
    const notes = [
        tr('STMemoryBooks_TopicalCatchup_ReviewSummary', 'Draft built from messages {{start}}-{{end}} for {{title}}. Review and edit before saving.', { start, end, title: entryTitle }),
    ];
    if (incomplete) {
        notes.push(tr('STMemoryBooks_TopicalCatchup_ReviewIncomplete', 'Catch-up did not finish. This draft only covers the messages processed before it stopped.'));
    }
    if (saveError) {
        notes.push(tr('STMemoryBooks_TopicalCatchup_ReviewSaveFailed', 'Saving failed: {{error}} Your edits are kept below; save again or cancel to discard.', { error: saveError }));
    }
    const content = DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_TopicalCatchup_ReviewTitle', 'Topical Clip catch-up'))}</h3>
        ${notes.map(note => `<p>${escapeHtml(note)}</p>`).join('')}
        <div class="world_entry_form_control">
            <h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_Draft', 'Generated draft'))} (${estimateTokens(draft)} ${escapeHtml(tr('STMemoryBooks_EstimatedTokens', 'Estimated tokens'))})</h4>
            <textarea id="stmb-topical-catchup-draft" class="text_pole stmb-clip-preview">${escapeHtml(draft)}</textarea>
        </div>
    `);
    const popup = new Popup(content, POPUP_TYPE.TEXT, '', {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: tr('STMemoryBooks_TopicalClip_Save', 'Save Topical Clip'),
        cancelButton: tr('STMemoryBooks_Cancel', 'Cancel'),
    });
    markStmbPopup(popup);
    const result = await popup.show();
    if (result !== POPUP_RESULT.AFFIRMATIVE) return null;
    return String(popup.dlg?.querySelector('#stmb-topical-catchup-draft')?.value || '').trim();
}

async function saveTopicalCatchupReviewedDraft(context, draft) {
    try {
        return await saveTopicalClipDraft(context, draft);
    } catch (error) {
        if (error?.code !== 'TOPICAL_CLIP_TARGET_CHANGED') throw error;
        if (!await confirmTopicalClipTargetChangedCreateNew()) return null;
        return await saveTopicalClipDraft(context, draft, { forceCreateNew: true });
    }
}

/**
 * Non-interactive Topical Clip catch-up: walk a message range in chunks and build one
 * Topical Clip cumulatively. Each chunk's prompt is assembled only after the previous
 * chunk finished, so every update sees the latest clip content.
 * With the "review final draft" setting, nothing is written until the final review.
 */
export async function runTopicalClipCatchup(options = {}) {
    if (topicalCatchupRunning) {
        toastr.info(tr('STMemoryBooks_TopicalCatchup_AlreadyRunning', 'A Topical Clip catch-up is already running.'), 'STMemoryBooks');
        return false;
    }
    // Claimed before the first await so two runs started together cannot both pass the check.
    topicalCatchupRunning = true;
    try {
        return await runTopicalClipCatchupLocked(options);
    } finally {
        topicalCatchupRunning = false;
    }
}

async function runTopicalClipCatchupLocked({ topic, keywords = '', interval, start, end } = {}) {
    const toastTitle = 'STMemoryBooks';
    // Captured before any await: the run belongs to the chat it was started in, and a stop
    // issued during preflight must still cancel it.
    const chatKey = getStmbChatKey(getCurrentStmbChatRef());
    const epoch = getStmbStopEpoch();
    const assertSameChat = () => {
        if (getStmbChatKey(getCurrentStmbChatRef()) !== chatKey) {
            throw new Error(tr('STMemoryBooks_TopicalCatchup_ChatChanged', 'The chat changed during catch-up.'));
        }
    };
    const cleanTopic = String(topic || '').trim();
    if (!cleanTopic) {
        toastr.error(tr('STMemoryBooks_TopicalClip_EmptyTopic', 'Topic is required.'), toastTitle);
        return false;
    }
    let headline;
    let entryTitle;
    try {
        headline = makeTopicalClipHeadline(cleanTopic);
        entryTitle = makeClipEntryTitle(headline);
    } catch (error) {
        toastr.error(error.message, toastTitle);
        return false;
    }

    if (!Number.isInteger(interval) || interval <= 0) {
        toastr.error(tr('STMemoryBooks_CatchupInvalidInterval', 'Interval must be a positive whole number.'), toastTitle);
        return false;
    }
    // Bound the range by the chat before building chunks, so a huge end cannot allocate an enormous list.
    const chunks = Number.isInteger(end) && end < chat.length ? buildTopicalCatchupChunks(start, end, interval) : null;
    if (!chunks) {
        toastr.error(tr('STMemoryBooks_TopicalClip_InvalidMessageRange', 'Enter a valid message range within the current chat.'), toastTitle);
        return false;
    }

    const lorebookName = await getDefaultCompactionLorebookName();
    if (!lorebookName) {
        toastr.error(tr('STMemoryBooks_TopicalCatchup_NoLorebook', 'This chat has no usable Memory Book. Bind or select one before running /stmb-topical-catchup.'), toastTitle);
        return false;
    }

    const template = getTopicalClipPromptTemplate();
    const templateError = validateTopicalClipPromptTemplate(template, { includeMemories: false, includeMessages: true });
    if (templateError) {
        toastr.error(templateError, toastTitle);
        return false;
    }
    if (!topicalTemplateCarriesExistingClip(template)) {
        toastr.error(tr('STMemoryBooks_TopicalCatchup_TemplateMissingExisting', 'The Topical Clip prompt must include {{EXISTING_CLIP}} or {{EXISTING_ENTRY_CONTENT}} for catch-up, or each chunk would overwrite the last.'), toastTitle);
        return false;
    }

    let lorebookData;
    try {
        lorebookData = await loadWorldInfo(lorebookName);
    } catch (error) {
        console.error(`${MODULE_NAME}: Failed to load lorebook for Topical Clip catch-up:`, error);
    }
    if (!lorebookData?.entries) {
        toastr.error(tr('STMemoryBooks_Error_FailedToLoadLorebook', 'Failed to load lorebook'), toastTitle);
        return false;
    }

    const settings = getModuleSettings();
    const includeHiddenMessages = !!settings.topicalClipIncludeHiddenMessages;
    const reviewFinalDraft = !!settings.topicalCatchupReviewFinalDraft;
    const threshold = Number.parseInt(settings.tokenWarningThreshold, 10) || 30000;
    const profileIndex = getCompactionProfileIndex();
    try {
        throwIfStmbStopped(epoch);
        assertSameChat();
    } catch (error) {
        toastr.error(isStmbStopError(error)
            ? tr('STMemoryBooks_Stop_Stopped', 'STMB generation manually stopped by user.')
            : error.message, toastTitle);
        return false;
    }

    const initialTargetEntry = getClipEntryByFinalTitle(lorebookData, entryTitle);
    const initialTarget = snapshotTopicalCatchupTarget(initialTargetEntry);
    let topicKeywords = parseKeywords(keywords);
    if (topicKeywords.length === 0 && initialTargetEntry) topicKeywords = getEntryKeys(initialTargetEntry);
    if (topicKeywords.length === 0) topicKeywords = [cleanTopic];

    // Preflight: every chunk must compile, and must fit under the token threshold against the current clip.
    const initialExisting = initialTarget?.existingClip || '';
    for (const chunk of chunks) {
        let compiled;
        try {
            compiled = compileScene(createSceneRequest(chunk.start, chunk.end), { includeHiddenMessages });
        } catch (error) {
            const message = tr('STMemoryBooks_TopicalCatchup_ChunkCompileFailed', 'Messages {{start}}-{{end}} cannot be compiled: {{error}}', {
                start: chunk.start, end: chunk.end, error: error?.message || '',
            });
            toastr.error(includeHiddenMessages
                ? message
                : `${message} ${tr('STMemoryBooks_TopicalCatchup_HiddenHint', 'If these messages are hidden, check Also use hidden messages.')}`,
            toastTitle);
            return false;
        }
        const estimatedTokens = estimateTokens(buildTopicalClipPrompt({
            mode: initialTarget ? 'update' : 'create',
            topic: cleanTopic,
            keywords: topicKeywords,
            sourceEntries: [],
            sourceMessages: compiled,
            existingClip: initialExisting,
            template,
        })) + 500;
        if (estimatedTokens > threshold) {
            toastr.error(tr('STMemoryBooks_TopicalCatchup_ChunkOverThreshold', 'Messages {{start}}-{{end}} are estimated at {{tokens}} tokens, above the token warning threshold ({{threshold}}). Increase the threshold or use a smaller interval.', {
                start: chunk.start, end: chunk.end, tokens: estimatedTokens, threshold,
            }), toastTitle);
            return false;
        }
    }

    const saveBase = { lorebookName, topic: cleanTopic, keywords: topicKeywords };
    let targetUid = initialTarget?.uid ?? null;
    let reviewDraft = null;
    const reviewHashes = [];
    let reviewChatId = '';
    let processedEnd = null;
    let savedCount = 0;
    let skippedCount = 0;
    let failedChunk = null;
    let failure = null;

    try {
        toastr.info(tr('STMemoryBooks_TopicalCatchup_Started', 'Topical Clip catch-up started: {{count}} chunks for {{title}}.', {
            count: chunks.length, title: entryTitle,
        }), toastTitle);

        for (let i = 0; i < chunks.length; i++) {
            const chunk = chunks[i];
            failedChunk = chunk;
            throwIfStmbStopped(epoch);
            toastr.info(tr('STMemoryBooks_TopicalCatchup_Progress', 'Topical Clip catch-up {{current}}/{{total}}: messages {{start}}-{{end}}', {
                current: i + 1, total: chunks.length, start: chunk.start, end: chunk.end,
            }), toastTitle);

            let target = null;
            let existingClip = '';
            if (reviewFinalDraft) {
                target = initialTarget;
                existingClip = reviewDraft ?? initialExisting;
            } else {
                // Each chunk re-reads the clip so the prompt always carries the latest saved content.
                const freshLorebook = await loadWorldInfo(lorebookName);
                if (!freshLorebook?.entries) {
                    throw new Error(tr('STMemoryBooks_Error_FailedToLoadLorebook', 'Failed to load lorebook'));
                }
                target = snapshotTopicalCatchupTarget(targetUid
                    ? findEntryByStableId(freshLorebook, targetUid)
                    : getClipEntryByFinalTitle(freshLorebook, entryTitle));
                if (targetUid && !target) {
                    throw new Error(tr('STMemoryBooks_TopicalClip_NoTargetEntry', 'Choose an entry to update.'));
                }
                existingClip = target?.existingClip || '';
            }

            // No await between this check and compileScene, so the chunk is read from the chat the run started in.
            throwIfStmbStopped(epoch);
            assertSameChat();
            const sourceMessages = compileScene(createSceneRequest(chunk.start, chunk.end), { includeHiddenMessages });
            const prompt = buildTopicalClipPrompt({
                mode: existingClip || target ? 'update' : 'create',
                topic: cleanTopic,
                keywords: topicKeywords,
                sourceEntries: [],
                sourceMessages,
                existingClip,
                template,
            });
            const estimatedTokens = estimateTokens(prompt) + 500;
            if (estimatedTokens > threshold) {
                throw new Error(tr('STMemoryBooks_TopicalCatchup_ChunkOverThreshold', 'Messages {{start}}-{{end}} are estimated at {{tokens}} tokens, above the token warning threshold ({{threshold}}). Increase the threshold or use a smaller interval.', {
                    start: chunk.start, end: chunk.end, tokens: estimatedTokens, threshold,
                }));
            }

            const task = createStmbInFlightTask('Topical Clip catch-up');
            let draft;
            try {
                draft = await requestTopicalClipDraft(prompt, profileIndex, true, task.signal);
                task.throwIfStopped();
            } finally {
                task.finish();
            }

            const draftHeadline = target?.headline || headline;
            const body = normalizeTopicalClipDraftBody(draft, draftHeadline);
            if (!body) {
                throw new Error(tr('STMemoryBooks_TopicalClip_EmptyDraft', 'Generated draft is empty.'));
            }
            processedEnd = chunk.end;
            if (isInsufficientTopicalDraft(body)) {
                skippedCount++;
                continue;
            }

            if (reviewFinalDraft) {
                reviewDraft = body;
                reviewChatId = sourceMessages.metadata?.chatId || reviewChatId;
                reviewHashes.push(...buildTopicalCatchupMessageSource(sourceMessages, chunk.start, chunk.end).message_hashes);
                continue;
            }

            const result = await saveTopicalClipDraft(buildTopicalCatchupSaveContext(
                saveBase,
                target,
                buildTopicalCatchupMessageSource(sourceMessages, chunk.start, chunk.end),
            ), body, { stopEpoch: epoch });
            savedCount++;
            if (!targetUid) {
                targetUid = getEntryStableId(getClipEntryByFinalTitle(result?.lorebookData, entryTitle));
            }
        }
        failedChunk = null;
    } catch (error) {
        failure = error;
    }

    try {
        if (failure) {
            const stopped = isStmbStopError(failure);
            if (!stopped) console.error(`${MODULE_NAME}: Topical Clip catch-up failed:`, failure);
            toastr.error(stopped
                ? tr('STMemoryBooks_TopicalCatchup_Stopped', 'Topical Clip catch-up stopped at messages {{start}}-{{end}}.', {
                    start: failedChunk?.start ?? '', end: failedChunk?.end ?? '',
                })
                : tr('STMemoryBooks_TopicalCatchup_Failed', 'Topical Clip catch-up failed at messages {{start}}-{{end}}: {{error}}', {
                    start: failedChunk?.start ?? '', end: failedChunk?.end ?? '', error: failure?.message || '',
                }), toastTitle);
        }

        if (!reviewFinalDraft) {
            if (!failure) {
                toastr.success(tr('STMemoryBooks_TopicalCatchup_Complete', 'Topical Clip catch-up complete: {{saved}} chunks saved, {{skipped}} with nothing about the topic.', {
                    saved: savedCount, skipped: skippedCount,
                }), toastTitle);
            }
            return !failure;
        }

        if (reviewDraft === null) {
            if (!failure) {
                toastr.info(tr('STMemoryBooks_TopicalCatchup_NothingFound', 'Topical Clip catch-up found nothing about this topic. Nothing was saved.'), toastTitle);
            }
            return false;
        }

        const reviewContext = buildTopicalCatchupSaveContext(saveBase, initialTarget, {
            chat_id: reviewChatId, start: chunks[0].start, end: processedEnd, message_hashes: reviewHashes,
        });
        // A failed save reopens the review with the user's edited text instead of discarding the run.
        let draftForReview = reviewDraft;
        let saveError = '';
        let result = null;
        while (!result) {
            const reviewed = await showTopicalCatchupFinalReviewPopup({
                entryTitle,
                draft: draftForReview,
                start: chunks[0].start,
                end: processedEnd,
                incomplete: !!failure,
                saveError,
            });
            if (!reviewed) return false;
            draftForReview = reviewed;
            try {
                result = await saveTopicalCatchupReviewedDraft(reviewContext, reviewed);
                if (!result) return false;
            } catch (error) {
                console.error(`${MODULE_NAME}: Failed to save Topical Clip catch-up draft:`, error);
                saveError = error?.message || tr('STMemoryBooks_TopicalClip_SaveFailed', 'Failed to save Topical Clip.');
                toastr.error(saveError, toastTitle);
            }
        }
        toastr.success(result.mode === 'update'
            ? tr('STMemoryBooks_TopicalClip_UpdateSuccess', 'Topical Clip entry updated.')
            : tr('STMemoryBooks_TopicalClip_SaveSuccess', 'Topical Clip saved to Memory Book.'),
        toastTitle);
        return !failure;
    } catch (error) {
        console.error(`${MODULE_NAME}: Failed to save Topical Clip catch-up draft:`, error);
        toastr.error(error?.message || tr('STMemoryBooks_TopicalClip_SaveFailed', 'Failed to save Topical Clip.'), toastTitle);
        return false;
    }
}

async function saveCombinedClips(context, draft, disableOriginals) {
    await withStmbWriteLane({ type: 'lorebook', name: context.lorebookName }, async () => {
        const lorebook = await loadWorldInfo(context.lorebookName);
        if (!lorebook?.entries) throw new Error(tr('STMemoryBooks_Error_FailedToLoadLorebook', 'Failed to load lorebook'));
        const entries = Object.values(lorebook.entries);
        if (!areCombineSourcesCurrent(context.sources, entries)) {
            throw new Error(tr('STMemoryBooks_CombineClips_SourcesChanged', 'A selected clip changed. Generate the draft again.'));
        }
        const title = makeClipEntryTitle(context.headline);
        if (getClipEntryByFinalTitle(lorebook, title)) throw new Error(getTopicalDuplicateCreateMessage());
        const content = createTopicalClipEntryContent(context.headline, draft, context.format);
        const sources = context.sources.map(source => entries.find(entry => getEntryStableId(entry) === source.uid));
        const entry = createWorldInfoEntry(context.lorebookName, lorebook);
        if (!entry) throw new Error(tr('STMemoryBooks_Clip_ErrorCreateEntryFailed', 'Failed to create clip entry.'));
        entry.comment = title;
        entry.content = content;
        setClipFormat(entry, context.format, context.headline);
        entry.key = [...context.keywords];
        entry.keysecondary = [];
        entry.constant = false;
        entry.vectorized = true;
        entry.selective = true;
        entry.disable = false;
        entry.position = typeof entry.position === 'number' ? entry.position : 0;
        entry.order = typeof entry.order === 'number' ? entry.order : 100;
        applyClipInsertion(entry, context.entrySettings);
        setTopicalClipMetadata(entry, createTopicalClipRunMetadata({
            topic: context.headline,
            keywords: context.keywords,
            lorebookName: context.lorebookName,
            sourceSnapshot: [],
        }));
        entry.data.extensions.aikobots.combined_clips = {
            version: 1,
            source_uids: context.sources.map(source => source.uid),
            combined_at: new Date().toISOString(),
        };
        if (disableOriginals) sources.forEach(source => { source.disable = true; });
        await saveLorebook(context.lorebookName, lorebook);
    });
}

export async function showCombineClipsPopup(options = {}) {
    if (!Array.isArray(world_names) || world_names.length === 0) {
        toastr.error(tr('STMemoryBooks_Compaction_NoLorebooks', 'No Memory Books were found.'), 'STMemoryBooks');
        return false;
    }
    const defaultLorebookName = world_names.includes(options.lorebookName)
        ? options.lorebookName : await getDefaultCompactionLorebookName();
    const lorebookOptions = ['<option></option>', ...world_names.map(name =>
        `<option value="${escapeHtml(name)}"${name === defaultLorebookName ? ' selected' : ''}>${escapeHtml(name)}</option>`,
    )].join('');
    const popup = new Popup(DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_CombineClips_Open', 'Combine Clips'))}</h3>
        <label class="world_entry_form_control"><h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_SourceMemoryBook', 'Source Memory Book'))}</h4>
            <select id="stmb-combine-lorebook" class="text_pole">${lorebookOptions}</select></label>
        <div class="world_entry_form_control"><h4>${escapeHtml(tr('STMemoryBooks_CombineClips_Select', 'Select two or more Topical Clips'))}</h4>
            <label class="checkbox_label"><input id="stmb-combine-show-disabled" type="checkbox" /> <span>${escapeHtml(tr('STMemoryBooks_Clip_ShowDisabled', 'Show disabled clips'))}</span></label>
            <div id="stmb-combine-sources" style="max-height:300px; overflow-y:auto; border:1px solid var(--SmartHover2); padding:6px"></div></div>
        <label class="world_entry_form_control"><h4>${escapeHtml(tr('STMemoryBooks_CombineClips_NewTitle', 'New Topical Clip title'))}</h4>
            <input id="stmb-combine-title" class="text_pole" type="text" /></label>
        <div class="world_entry_form_control"><h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_Keywords', 'Keywords'))}</h4>
            <div id="stmb-combine-keywords" class="opacity70p"></div></div>
        ${buildCompactionProfileControl('stmb-combine-profile', { label: tr('STMemoryBooks_TopicalClip_Profile', 'Generation Profile') })}
        ${buildClipInsertionControls('stmb-combine')}
        <div class="buttons_block justifyCenter gap10px">
            <button id="stmb-combine-edit-prompt" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_CombineClips_EditPrompt', 'Edit Combine Clips Prompt'))}</button>
            <button id="stmb-combine-edit-format" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_CombineClips_EditFormat', 'Edit Combined Format'))}</button>
        </div>
        <div class="buttons_block justifyCenter gap10px"><button id="stmb-combine-generate" type="button" class="menu_button">${escapeHtml(tr('STMemoryBooks_TopicalClip_GenerateDraft', 'Generate Draft'))}</button></div>
        <label class="world_entry_form_control"><h4>${escapeHtml(tr('STMemoryBooks_TopicalClip_Draft', 'Generated draft'))}</h4>
            <textarea id="stmb-combine-draft" class="text_pole stmb-clip-preview" rows="14"></textarea></label>
        <label class="checkbox_label"><input id="stmb-combine-disable" type="checkbox" checked />
            <span>${escapeHtml(tr('STMemoryBooks_CombineClips_Disable', 'Disable original clips after saving'))}</span></label>
        <div class="buttons_block justifyCenter gap10px"><button id="stmb-combine-save" type="button" class="menu_button" disabled>${escapeHtml(tr('STMemoryBooks_TopicalClip_Save', 'Save Topical Clip'))}</button></div>
    `), POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: false,
        cancelButton: tr('STMemoryBooks_Close', 'Close') });
    markStmbPopup(popup);
    const showPromise = popup.show();
    initializeCompactionLorebookSelect(popup, 'stmb-combine-lorebook');
    initializeCompactionProfileSelect(popup, 'stmb-combine-profile');
    const dlg = popup.dlg;
    const lorebookSelect = dlg.querySelector('#stmb-combine-lorebook');
    const sourceList = dlg.querySelector('#stmb-combine-sources');
    const titleInput = dlg.querySelector('#stmb-combine-title');
    const keywordsView = dlg.querySelector('#stmb-combine-keywords');
    const draftInput = dlg.querySelector('#stmb-combine-draft');
    const generateButton = dlg.querySelector('#stmb-combine-generate');
    const saveButton = dlg.querySelector('#stmb-combine-save');
    const disableInput = dlg.querySelector('#stmb-combine-disable');
    const showDisabledInput = dlg.querySelector('#stmb-combine-show-disabled');
    setupClipInsertionControls(dlg, 'stmb-combine');
    dlg.querySelector('#stmb-combine-edit-prompt').addEventListener('click', () => { void showClipTemplateEditor('prompt'); });
    dlg.querySelector('#stmb-combine-edit-format').addEventListener('click', () => { void showClipTemplateEditor('combined'); });
    let entries = [];
    let context = null;
    let revision = 0;
    let loadRevision = 0;
    let saving = false;
    const clearDraft = () => {
        revision++;
        context = null;
        draftInput.value = '';
        saveButton.disabled = true;
    };
    dlg.querySelector('#stmb-combine-entry-settings')?.addEventListener('change', clearDraft);
    dlg.querySelector('#stmb-combine-entry-settings')?.addEventListener('input', clearDraft);
    dlg.querySelector('#stmb-combine-entry-settings-enabled')?.addEventListener('change', clearDraft);
    const selectedEntries = () => {
        const ids = new Set(Array.from(sourceList.querySelectorAll('input:checked'), input => input.value));
        return entries.filter(entry => ids.has(getEntryStableId(entry)));
    };
    const updateKeywords = () => {
        keywordsView.textContent = unionClipKeywords(selectedEntries()).join(', ');
    };
    const renderSources = () => {
        const selectedIds = new Set(selectedEntries().map(getEntryStableId));
        sourceList.innerHTML = entries.filter(entry => showDisabledInput.checked || !entry.disable).map(entry =>
            `<label class="flex-container flexGap10" style="align-items:center; margin:2px 0"><input type="checkbox" value="${escapeHtml(getEntryStableId(entry))}"${selectedIds.has(getEntryStableId(entry)) ? ' checked' : ''} />` +
            `<span>${escapeHtml(entry.comment)}${entry.disable ? ` (${escapeHtml(tr('STMemoryBooks_CombineClips_Disabled', 'disabled'))})` : ''}</span></label>`,
        ).join('') || escapeHtml(tr('STMemoryBooks_CombineClips_None', 'No Topical Clips found in this Memory Book.'));
        mountListSort(sourceList, getPopupSort(popup), { title: tr('STMemoryBooks_Entry', 'Entry') },
            { title: row => row.textContent.trim() }, ':scope > label');
        updateKeywords();
    };
    const loadSources = async () => {
        const requestedLoad = ++loadRevision;
        const name = lorebookSelect.value;
        clearDraft();
        entries = [];
        sourceList.textContent = '';
        keywordsView.textContent = '';
        if (!name) return;
        try {
            const loaded = await loadWorldInfo(name);
            if (requestedLoad !== loadRevision || lorebookSelect.value !== name) return;
            if (!loaded?.entries) throw new Error(tr('STMemoryBooks_Error_FailedToLoadLorebook', 'Failed to load lorebook'));
            entries = Object.values(loaded.entries)
                .filter(entry => getEntryStableId(entry) !== null && isTopicalClipForCombination(entry))
                .sort((a, b) => String(a.comment).localeCompare(String(b.comment)));
            renderSources();
        } catch (error) {
            toastr.error(error?.message || tr('STMemoryBooks_Error_FailedToLoadLorebook', 'Failed to load lorebook'), 'STMemoryBooks');
        }
    };
    addCompactionSelectChangeListener(lorebookSelect, () => { void loadSources(); });
    showDisabledInput.addEventListener('change', () => { clearDraft(); renderSources(); });
    sourceList.addEventListener('change', () => { clearDraft(); updateKeywords(); });
    titleInput.addEventListener('input', clearDraft);
    generateButton.addEventListener('click', async () => {
        if (generateButton.disabled) return;
        const requestedRevision = revision;
        const selected = selectedEntries();
        if (selected.length < 2) {
            toastr.error(tr('STMemoryBooks_CombineClips_Minimum', 'Select at least two Topical Clips.'), 'STMemoryBooks');
            return;
        }
        let headline;
        try { headline = validateClipHeadline(titleInput.value); }
        catch (error) { toastr.error(error.message, 'STMemoryBooks'); return; }
        const name = lorebookSelect.value;
        generateButton.disabled = true;
        try {
            const fresh = await loadWorldInfo(name);
            if (requestedRevision !== revision || lorebookSelect.value !== name) return;
            if (getClipEntryByFinalTitle(fresh, makeClipEntryTitle(headline))) throw new Error(getTopicalDuplicateCreateMessage());
            if (!areCombineSourcesCurrent(selected.map(snapshotCombineSource), Object.values(fresh?.entries || {}))) {
                throw new Error(tr('STMemoryBooks_CombineClips_SourcesChanged', 'A selected clip changed. Generate the draft again.'));
            }
            const entrySettings = readClipInsertionControls(dlg, 'stmb-combine');
            const selectedFormat = getClipFormat('combined');
            const prompt = buildCombineClipsPrompt(selected, headline, getModuleSettings().combineClipsPromptTemplate || DEFAULT_COMBINE_CLIPS_PROMPT);
            const threshold = Number.parseInt(extension_settings?.STMemoryBooks?.moduleSettings?.tokenWarningThreshold, 10) || 30000;
            if (estimateTokens(prompt) > threshold && !await confirmTopicalClipTokenException({
                estimatedTokens: estimateTokens(prompt), threshold, eligibleCount: entries.length, usedCount: selected.length,
            })) return;
            const profileIndex = getCompactionProfileIndexFromSelect(popup, 'stmb-combine-profile');
            setCompactionProfileIndex(profileIndex);
            const draft = await requestTopicalClipDraft(prompt, profileIndex);
            if (requestedRevision !== revision || lorebookSelect.value !== name) return;
            const body = normalizeTopicalClipDraftBody(draft, headline);
            if (!body) throw new Error(tr('STMemoryBooks_TopicalClip_EmptyDraft', 'Generated draft is empty.'));
            getModuleSettings().topicalClipEntrySettings = entrySettings;
            saveSettingsDebounced();
            context = { lorebookName: name, headline, keywords: unionClipKeywords(selected), sources: selected.map(snapshotCombineSource), entrySettings, format: selectedFormat };
            draftInput.value = body;
            saveButton.disabled = false;
        } catch (error) {
            toastr.error(error?.message || tr('STMemoryBooks_TopicalClip_Failed', 'Topical Clip generation failed.'), 'STMemoryBooks');
        } finally { generateButton.disabled = false; }
    });
    saveButton.addEventListener('click', async () => {
        if (!context || saving) return;
        saving = true;
        saveButton.disabled = true;
        try {
            await saveCombinedClips(context, draftInput.value, disableInput.checked);
            toastr.success(tr('STMemoryBooks_TopicalClip_SaveSuccess', 'Topical Clip saved to Memory Book.'), 'STMemoryBooks');
            popup.completeAffirmative();
        } catch (error) {
            toastr.error(error?.message || tr('STMemoryBooks_TopicalClip_SaveFailed', 'Failed to save Topical Clip.'), 'STMemoryBooks');
            saveButton.disabled = false;
        } finally { saving = false; }
    });
    await loadSources();
    return await showPromise === POPUP_RESULT.AFFIRMATIVE;
}

export async function showStmbEntryReviewPopup(options = {}) {
    if (!Array.isArray(world_names) || world_names.length === 0) {
        toastr.error(tr('STMemoryBooks_Compaction_NoLorebooks', 'No Memory Books were found.'), 'STMemoryBooks');
        return;
    }

    const defaultLorebookName = await getDefaultCompactionLorebookName();
    const lorebookOptions = [
        '<option></option>',
        ...world_names.map(name => `<option value="${escapeHtml(name)}"${name === defaultLorebookName ? ' selected' : ''}>${escapeHtml(name)}</option>`),
    ].join('');

    const popupOptions = {
        wide: true,
        large: true,
        allowVerticalScrolling: true,
        okButton: false,
        cancelButton: tr('STMemoryBooks_Close', 'Close'),
    };

    const popup = new Popup(DOMPurify.sanitize(`
        <h3>${escapeHtml(tr('STMemoryBooks_Compaction_Title', 'Compaction'))}</h3>
        <div class="world_entry_form_control">
            <h4>${escapeHtml(tr('STMemoryBooks_Compaction_MemoryBook', 'Memory Book'))}</h4>
            <select id="stmb-compaction-lorebook-select" class="text_pole">
                ${lorebookOptions}
            </select>
        </div>
        ${buildCompactionProfileControl('stmb-compaction-profile-select')}
        <div id="stmb-compaction-prompt-buttons" class="buttons_block justifyCenter gap10px whitespacenowrap">
        </div>
        <div class="world_entry_form_control">
            <table class="stmb-review-entries">
                <thead>
                    <tr>
                        <th>${escapeHtml(tr('STMemoryBooks_Entry', 'Entry'))}</th>
                        <th>${escapeHtml(tr('STMemoryBooks_Type', 'Type'))}</th>
                        <th>${escapeHtml(tr('STMemoryBooks_Tokens', 'Tokens'))}</th>
                        <th>${escapeHtml(tr('STMemoryBooks_Action', 'Action'))}</th>
                    </tr>
                </thead>
                <tbody id="stmb-compaction-entry-body">
                    <tr><td colspan="4" class="opacity70p">${escapeHtml(defaultLorebookName ? '' : tr('STMemoryBooks_Compaction_NoSelectedLorebook', 'Select a Memory Book to see eligible entries.'))}</td></tr>
                </tbody>
            </table>
        </div>
    `), POPUP_TYPE.TEXT, '', options.showGoBack ? withGoBackButton(popupOptions) : popupOptions);

    let currentLorebookName = '';
    let currentLorebookData = null;
    let currentEntries = [];

    const renderEntries = (message = '') => {
        const tbody = popup.dlg?.querySelector('#stmb-compaction-entry-body');
        if (!tbody) return;
        if (message) {
            tbody.innerHTML = `<tr><td colspan="4" class="opacity70p">${escapeHtml(message)}</td></tr>`;
            return;
        }
        tbody.innerHTML = buildCompactionEntryRows(currentEntries)
            || `<tr><td colspan="4" class="opacity70p">${escapeHtml(tr('STMemoryBooks_Compaction_NoEligibleEntries', 'No entries eligible for Compaction were found in this Memory Book.'))}</td></tr>`;
        mountTableSort(tbody.closest('table'), getPopupSort(popup),
            ['entry', 'type', 'tokens', null], {
                entry: row => row.cells[0]?.textContent.trim(),
                type: row => row.cells[1]?.textContent.trim(),
                tokens: row => Number(row.cells[2]?.textContent.replace(/[^\d.-]/g, '')) || 0,
            });
    };

    const loadSelectedLorebook = async (lorebookName) => {
        currentLorebookName = lorebookName || '';
        currentLorebookData = null;
        currentEntries = [];
        if (!currentLorebookName) {
            renderEntries(tr('STMemoryBooks_Compaction_NoSelectedLorebook', 'Select a Memory Book to see eligible entries.'));
            return;
        }

        try {
            const loaded = await loadCompactionEntriesForLorebook(currentLorebookName);
            currentLorebookData = loaded.lorebookData;
            currentEntries = loaded.entries;
            renderEntries();
        } catch (error) {
            console.error(`${MODULE_NAME}: Failed to load compaction lorebook:`, error);
            currentLorebookData = null;
            currentEntries = [];
            renderEntries(tr('STMemoryBooks_Compaction_Failed', 'Compaction failed.'));
        }
    };

    const showPromise = popup.show();
    populateCompactionPromptButton(popup);
    initializeCompactionLorebookSelect(popup);
    initializeCompactionProfileSelect(popup, 'stmb-compaction-profile-select');
    addCompactionSelectChangeListener(popup.dlg?.querySelector('#stmb-compaction-profile-select'), (event) => {
        setCompactionProfileIndex(readIntInput(event.target, getCompactionProfileIndex()));
    });
    addCompactionSelectChangeListener(popup.dlg?.querySelector('#stmb-compaction-lorebook-select'), (event) => {
        void loadSelectedLorebook(event.target.value || '');
    });
    popup.dlg?.addEventListener('click', async (event) => {
        const button = event.target.closest('.stmb-review-entry-action');
        if (!button || button.disabled) return;
        const row = button.closest('tr[data-entry-uid]');
        const uid = row?.dataset?.entryUid;
        const entry = Object.values(currentLorebookData?.entries || {}).find(item => String(item.uid) === uid);
        if (entry) {
            setCompactionEntryActionLoading(button, true);
            let loadingCleared = false;
            const clearLoadingState = () => {
                if (loadingCleared) return;
                loadingCleared = true;
                setCompactionEntryActionLoading(button, false);
            };
            let replaced = false;
            try {
                const profileIndex = getCompactionProfileIndexFromSelect(popup, 'stmb-compaction-profile-select');
                setCompactionProfileIndex(profileIndex);
                replaced = await showCompactReviewPopup(currentLorebookName, currentLorebookData, entry, {
                    skipPromptStep: true,
                    profileIndex,
                    onCompactionRequestSettled: clearLoadingState,
                    showGoBack: options.showGoBack,
                });
            } finally {
                clearLoadingState();
            }
            if (replaced) {
                currentEntries = Object.values(currentLorebookData?.entries || {})
                    .filter(item => getCompactionEntryKind(item) !== null)
                    .sort((a, b) => String(a.comment || '').localeCompare(String(b.comment || '')));
                renderEntries();
            }
        }
    });
    await loadSelectedLorebook(defaultLorebookName);
    await showPromise;
}
