// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import { chat, chat_metadata } from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';
import { loadWorldInfo, world_names } from '../../../world-info.js';
import { toReadableText } from './chatcompile.js';
import { compileMessageRange } from './messageRange.js';
import { getCurrentApiInfo, getUIModelSettings, getCurrentMemoryBooksContext, normalizeCompletionSource, resolveEffectiveConnectionFromProfile, clampInt, createStmbInFlightTask, isStmbStopError, getStmbStopEpoch, throwIfStmbStopped } from './utils.js';
import { appendAdditionalContextSection, applySelectedRegex, assertProviderDidNotTruncate, requestCompletion } from './stmemory.js';
import { findSetByName, getTemplate, listByTrigger, findTemplateByName, resolveSetItemsForRun } from './sidePromptsManager.js';
import { upsertLorebookEntryByTitle, upsertLorebookEntriesBatch } from './addlore.js';
import { fetchPreviousSummaries, showMemoryPreviewPopup } from './confirmationPopup.js';
import { t as __st_t_tag, translate } from '../../../i18n.js';
import { oai_settings } from '../../../openai.js';
import { applySidePromptMacros, collectTemplateRuntimeMacros, extractMacroTokens, parseSidePromptCommandInput } from './sidePromptMacros.js';
import { tr } from './i18nHelpers.js';
import { validateLorebookRequirement } from './lorebookValidation.js';
import { resolveProfileIndex } from './profileSelection.js';
import { getSceneMarkers } from './sceneManager.js';
import {
    CONTEXT_NONE_KEY,
    getContextSetting,
    resolveContextSettingEntries,
} from './contextSettingsManager.js';
import {
    areStmbJobsEnabled,
    awaitStmbJobApproval,
    enqueueStmbJob,
    getCurrentStmbChatRef,
    getStmbChatKey,
    registerStmbJobExecutor,
    withStmbWriteLane,
} from './stmbJobs.js';
import { filterAutomaticSidePromptSetItems, resolveAutomaticSidePromptSet } from './sidePromptSetDefaults.js';
import {
    buildSidePromptRegenerationSnapshot,
    SIDE_PROMPT_REGENERATION_METADATA_KEY,
} from './memoryRegeneration.js';
import { buildSidePromptHistoryRequest, resolveSidePromptHistory } from './sidePromptHistory.js';


const MODULE_NAME = 'STMemoryBooks-SidePrompts';
let hasShownSidePromptRangeTip = false;
export const STMB_SIDE_PROMPT_TITLE_SUFFIX = ' (STMB SidePrompt)';

function reportSidePromptHistoryConflict(err, name) {
    if (err?.type !== 'StmbSidePromptHistoryConflict') return false;
    console.warn(`${MODULE_NAME}: Side prompt history unresolved for "${name}":`, err);
    toastr.error(translate('Side-prompt history is ambiguous. No changes were saved.', 'STMemoryBooks_SidePromptHistoryConflict'), 'STMemoryBooks', { preventDuplicates: true });
    return true;
}

// Serialize preview popups to avoid overlap; enqueue in order of receipt
let previewQueue = Promise.resolve();
function enqueuePreview(task) {
    previewQueue = previewQueue.then(task).catch(err => {
        console.warn(`${MODULE_NAME}: preview task failed`, err);
    });
    return previewQueue;
}

/**
 * Shared lorebook requirement for side prompt execution.
 * @returns {Promise<{ name: string, data: any }>}
 */
async function requireLorebookStrict() {
    const validation = await validateLorebookRequirement({
        createContext: 'side-prompt',
    });

    if (!validation?.valid || !validation?.data || !validation?.name) {
        if (!validation?.handled && validation?.error) {
            toastr.error(validation.error, 'STMemoryBooks');
        }
        throw new Error(validation?.error || translate('No valid lorebook available.', 'STMemoryBooks_Error_NoValidLorebookAvailable'));
    }

    return { name: validation.name, data: validation.data };
}

function getSidePromptChatLorebookOverrides() {
    const markers = getSceneMarkers() || {};
    return markers.sidePromptLorebookOverrides && typeof markers.sidePromptLorebookOverrides === 'object'
        ? markers.sidePromptLorebookOverrides
        : {};
}

function isExistingLorebookName(name) {
    return !!name && Array.isArray(world_names) && world_names.includes(name);
}

async function tryLoadOverrideLorebook(lorebookName, source, tpl) {
    if (!isExistingLorebookName(lorebookName)) {
        return null;
    }

    try {
        const data = await loadWorldInfo(lorebookName);
        if (data) {
            return { name: lorebookName, data, source };
        }
    } catch (error) {
        console.warn(`${MODULE_NAME}: Failed to load ${source} lorebook override for "${tpl?.name || tpl?.key || 'unknown'}":`, error);
    }

    return null;
}

async function resolveMemoryDefaultLorebook(resolveContext = null, source = 'memoryDefault') {
    if (resolveContext && !resolveContext.memoryLorebookPromise) {
        resolveContext.memoryLorebookPromise = requireLorebookStrict();
    }

    const lore = resolveContext
        ? await resolveContext.memoryLorebookPromise
        : await requireLorebookStrict();
    return { ...lore, source };
}

async function resolveSidePromptLorebook(tpl, resolveContext = null) {
    const key = String(tpl?.key || '').trim();
    const chatOverrides = getSidePromptChatLorebookOverrides();
    if (key && Object.hasOwn(chatOverrides, key)) {
        const chatOverride = String(chatOverrides[key] || '').trim();
        if (chatOverride === '__memory__') {
            return resolveMemoryDefaultLorebook(resolveContext, 'chatOverride');
        }

        const chatLore = await tryLoadOverrideLorebook(chatOverride, 'chatOverride', tpl);
        if (chatLore) {
            return chatLore;
        }
    }

    const templateOverride = String(tpl?.settings?.lorebook?.targetLorebookName || '').trim();
    const templateLore = await tryLoadOverrideLorebook(templateOverride, 'templateOverride', tpl);
    if (templateLore) {
        return templateLore;
    }

    return resolveMemoryDefaultLorebook(resolveContext, 'memoryDefault');
}

/**
 * Count non-system (visible) messages between exclusiveStart and inclusiveEnd indices
 */
function countVisibleMessagesSince(exclusiveStart, inclusiveEnd) {
    let count = 0;
    const start = Math.max(-1, Number.isFinite(exclusiveStart) ? exclusiveStart : -1);
    const end = Math.max(-1, inclusiveEnd);
    for (let i = start + 1; i <= end && i < chat.length; i++) {
        const m = chat[i];
        if (m && !m.is_system) count++;
    }
    return count;
}

/**
 * Compile a scene safely for [start, end], optionally unhiding the range first
 * when the global unhide-before-memory setting is enabled.
 */
async function compileRange(start, end) {
    return compileMessageRange(start, end);
}

/**
 * Build a plain prompt by combining template prompt + prior content + compiled scene text
 */
function appendSidePromptAdditionalContext(parts, additionalContextEntries = []) {
    const section = [];
    appendAdditionalContextSection(section, additionalContextEntries);
    if (section.length === 0) return;

    parts.push('\n');
    parts.push(section.join('\n'));
}

async function resolveSidePromptAdditionalContextEntries(tpl) {
    const config = tpl?.settings?.additionalContext || {};
    if (!config?.enabled) {
        return { entries: [], skipped: [], source: 'none' };
    }

    const mode = config.mode === 'fixed' ? 'fixed' : 'followChat';
    let contextSettingKey = '';

    if (mode === 'fixed') {
        contextSettingKey = String(config.contextSettingKey || '').trim();
    } else {
        const markers = getSceneMarkers() || {};
        contextSettingKey = Object.hasOwn(markers, 'contextSettingKey')
            ? String(markers.contextSettingKey || '').trim()
            : '';
    }

    if (!contextSettingKey || contextSettingKey === CONTEXT_NONE_KEY) {
        return { entries: [], skipped: [], source: mode === 'fixed' ? 'fixed-none' : 'chat-none' };
    }

    const setting = await getContextSetting(contextSettingKey);
    if (!setting) {
        console.warn(`${MODULE_NAME}: Selected side prompt context setting was not found: ${contextSettingKey}`);
        try {
            toastr.warning(
                translate('Selected context setting was not found. Continuing without Additional Context.', 'STMemoryBooks_ContextSettings_MissingSelectedWarning'),
                'STMemoryBooks',
                { preventDuplicates: true },
            );
        } catch {}
        return { entries: [], skipped: [], source: 'missing' };
    }

    const resolved = await resolveContextSettingEntries(setting);
    if (resolved.skipped?.length > 0) {
        console.warn(`${MODULE_NAME}: Skipped ${resolved.skipped.length} stale side prompt context setting entr${resolved.skipped.length === 1 ? 'y' : 'ies'}`, resolved.skipped);
        try {
            toastr.warning(
                translate('Some additional context entries could not be loaded and were skipped.', 'STMemoryBooks_Profile_AlsoIncludeSkipped'),
                'STMemoryBooks',
                { preventDuplicates: true },
            );
        } catch {}
    }

    return { ...resolved, source: mode === 'fixed' ? 'fixed' : 'chat' };
}

function buildPrompt(templatePrompt, priorContent, compiledScene, responseFormat, previousSummaries = [], runtimeMacros = {}, additionalContextEntries = []) {
    const parts = [];
    parts.push(applySidePromptMacros(templatePrompt, runtimeMacros));
    if (priorContent && String(priorContent).trim()) {
        parts.push(`\n${translate(
            '=== PRIOR ENTRY ===',
            'STMemoryBooks_PromptFrame_SidePriorEntryStart',
        )}\n`);
        parts.push(String(priorContent));
    }
    if (Array.isArray(previousSummaries) && previousSummaries.length > 0) {
        parts.push(`\n${translate(
            '=== PREVIOUS SCENE CONTEXT (DO NOT PROCESS) ===',
            'STMemoryBooks_PromptFrame_SidePreviousContextStart',
        )}\n`);
        parts.push(`${translate(
            'These are previous memories for context only. Do NOT include them in your new output.',
            'STMemoryBooks_PromptFrame_SidePreviousContextInstruction',
        )}\n\n`);
        previousSummaries.forEach((m, i) => {
            parts.push(`${tr(
                'STMemoryBooks_PromptFrame_ContextLabel',
                'Context {{number}} - {{title}}:',
                {
                    number: i + 1,
                    title: m.title || translate('Memory', 'STMemoryBooks_Compaction_TypeMemory'),
                },
            )}\n`);
            parts.push(`${m.content || ''}\n`);
            if (Array.isArray(m.keywords) && m.keywords.length) {
                parts.push(
                    `${translate('Keywords', 'STMemoryBooks_PromptFrame_KeywordsLabel')}: ${m.keywords.join(', ')}\n`,
                );
            }
            parts.push('\n');
        });
        parts.push(`${translate(
            '=== END PREVIOUS SCENE CONTEXT ===',
            'STMemoryBooks_PromptFrame_SidePreviousContextEnd',
        )}\n`);
    }
    appendSidePromptAdditionalContext(parts, additionalContextEntries);
    // Derive scene text from the compiled scene here to keep a single source of truth
    const sceneText = compiledScene ? toReadableText(compiledScene) : '';
    parts.push(`\n${translate(
        '=== SCENE TEXT ===',
        'STMemoryBooks_PromptFrame_SideSceneTextStart',
    )}\n`);
    parts.push(sceneText);
    if (responseFormat && String(responseFormat).trim()) {
        parts.push(`\n${translate(
            '=== RESPONSE FORMAT ===',
            'STMemoryBooks_PromptFrame_SideResponseFormatStart',
        )}\n`);
        parts.push(applySidePromptMacros(responseFormat, runtimeMacros).trim());
    }
    const finalPrompt = parts.join('');

    // Apply the same explicit outgoing regex selection flow used by memories.
    try {
        const useRegex = !!(extension_settings?.STMemoryBooks?.moduleSettings?.useRegex);
        const selectedKeys = extension_settings?.STMemoryBooks?.moduleSettings?.selectedRegexOutgoing;
        if (useRegex && Array.isArray(selectedKeys) && selectedKeys.length > 0) {
            return applySelectedRegex(finalPrompt, selectedKeys, { throwOnError: true });
        }
    } catch (e) {
        console.warn('STMemoryBooks: sideprompt outgoing regex application failed', e);
        throw e;
    }

    return finalPrompt;
}

/**
 * Perform LLM call
 * - By default uses current ST UI settings
 * - If overrides are provided, uses the given api/model/temperature
 */
async function runLLM(prompt, overrides = null, options = {}) {
    // Determine connection
    let api, model, temperature, endpoint, apiKey, connectionProfileId, reverseProxy, useChatCompletionService, chatCompletionPreset;

    if (overrides && (overrides.api || overrides.model)) {
        api = normalizeCompletionSource(overrides.api || 'openai');
        model = overrides.model || '';
        temperature = typeof overrides.temperature === 'number' ? overrides.temperature : 0.7;
        endpoint = overrides.endpoint || null;
        apiKey = overrides.apiKey || null;
        connectionProfileId = overrides.connectionProfileId || null;
        reverseProxy = !!overrides.reverseProxy;
        useChatCompletionService = !!overrides.useChatCompletionService && api !== 'full-manual';
        chatCompletionPreset = useChatCompletionService ? String(overrides.chatCompletionPreset || '').trim() : '';
        console.debug(`${MODULE_NAME}: runLLM using overrides api=${api} model=${model} temp=${temperature}`);
    } else {
        const apiInfo = getCurrentApiInfo();
        const modelInfo = getUIModelSettings();
        api = normalizeCompletionSource(apiInfo.completionSource || apiInfo.api || 'openai');
        model = modelInfo.model || '';
        temperature = modelInfo.temperature ?? 0.7;
        reverseProxy = false;
        useChatCompletionService = false;
        chatCompletionPreset = '';
        console.debug(`${MODULE_NAME}: runLLM using UI settings api=${api} model=${model} temp=${temperature}`);
    }

    const extra = (overrides && typeof overrides.extra === 'object' && overrides.extra)
        ? { ...overrides.extra }
        : {};
    const stmbMaxTokensRaw = extension_settings?.STMemoryBooks?.moduleSettings?.maxTokens;
    const stmbMaxTokens = Number.parseInt(stmbMaxTokensRaw, 10);
    if (extra.max_tokens == null && extra.max_completion_tokens == null) {
        if (Number.isFinite(stmbMaxTokens) && stmbMaxTokens > 0) {
            extra.max_tokens = stmbMaxTokens;
        } else if (oai_settings?.openai_max_tokens) {
            extra.max_tokens = oai_settings.openai_max_tokens;
        }
    }

    const { text, full } = await requestCompletion({
        api,
        model,
        prompt,
        temperature,
        endpoint,
        apiKey,
        connectionProfileId,
        extra,
        reverseProxy,
        signal: options?.signal || null,
        useChatCompletionService,
        chatCompletionPreset,
    });
    assertProviderDidNotTruncate(full, text);
    
    // Apply the same explicit incoming regex selection flow used by memories.
    try {
        const useRegex = !!(extension_settings?.STMemoryBooks?.moduleSettings?.useRegex);
        const selectedKeys = extension_settings?.STMemoryBooks?.moduleSettings?.selectedRegexIncoming;
        if (useRegex && Array.isArray(selectedKeys) && selectedKeys.length > 0) {
            return applySelectedRegex(text || '', selectedKeys);
        }
    } catch (e) {
        console.warn('STMemoryBooks: sideprompt incoming regex application failed', e);
    }

    return text || '';
}

/**
 * Resolve which connection to use for side prompts, honoring user defaults.
 * - If a profile is provided with effectiveConnection/connection, use it.
 * - Otherwise, use the default memory profile from settings:
 *   - If default is dynamic "Current SillyTavern Settings", mirror current UI settings.
 *   - Else use the stored connection of that profile.
 * Fallback to UI settings only if settings are missing/invalid.
 * @returns {{api: string, model: string, temperature: number, endpoint?: string|null, apiKey?: string|null, connectionProfileId?: string|null, extra?: Record<string,any>|undefined}} The resolved connection object.
 */
export function resolveSidePromptConnection(profile = null, options = {}) {
    try {
        // Highest priority: explicit profile object (e.g., memory generation profile)
        if (profile && (profile.effectiveConnection || profile.connection)) {
            const rawConn = profile.effectiveConnection || profile.connection || {};
            const conn = resolveEffectiveConnectionFromProfile(profile);
            const { api, model, temperature, endpoint, apiKey, connectionProfileId, reverseProxy } = conn;
            const extra = rawConn && typeof rawConn.extra === 'object' && rawConn.extra ? rawConn.extra : undefined;
            const useChatCompletionService = !!profile.useChatCompletionService && api !== 'full-manual';
            const chatCompletionPreset = useChatCompletionService ? String(profile.chatCompletionPreset || '').trim() : '';
            console.debug(`${MODULE_NAME}: resolveSidePromptConnection using provided profile api=${api} model=${model} temp=${temperature}`);
            return { api, model, temperature, endpoint, apiKey, connectionProfileId, reverseProxy, extra, useChatCompletionService, chatCompletionPreset };
        }

        const settings = extension_settings?.STMemoryBooks;
        const profiles = settings?.profiles || [];
        let idxOverride = options && Number.isFinite(options.overrideProfileIndex) ? Number(options.overrideProfileIndex) : null;

        // If a template-specified override index is provided, use it
        if (idxOverride !== null && profiles.length > 0) {
            if (idxOverride < 0 || idxOverride >= profiles.length) idxOverride = 0;
            const over = profiles[idxOverride];
            if (over?.useDynamicSTSettings || (over?.connection?.api === 'current_st')) {
                // Dynamic profile: mirror current UI
                const apiInfo = getCurrentApiInfo();
                const modelInfo = getUIModelSettings();
                const api = normalizeCompletionSource(apiInfo.completionSource || apiInfo.api || 'openai');
                const model = modelInfo.model || '';
                const temperature = modelInfo.temperature ?? 0.7;
                const reverseProxy = !!over?.connection?.reverseProxy;
                const useChatCompletionService = !!over?.useChatCompletionService;
                const chatCompletionPreset = useChatCompletionService ? String(over?.chatCompletionPreset || '').trim() : '';
                console.debug(`${MODULE_NAME}: resolveSidePromptConnection using UI via template override profile index=${idxOverride} api=${api} model=${model} temp=${temperature}`);
                return { api, model, temperature, reverseProxy, useChatCompletionService, chatCompletionPreset };
            } else {
                const conn = over?.connection || {};
                const api = normalizeCompletionSource(conn.api || 'openai');
                const model = conn.model || '';
                const temperature = typeof conn.temperature === 'number' ? conn.temperature : 0.7;
                const endpoint = conn.endpoint || null;
                const apiKey = conn.apiKey || null;
                const connectionProfileId = conn.connectionProfileId || null;
                const reverseProxy = !!conn.reverseProxy;
                const extra = conn && typeof conn.extra === 'object' && conn.extra ? conn.extra : undefined;
                const useChatCompletionService = !!over?.useChatCompletionService && api !== 'full-manual';
                const chatCompletionPreset = useChatCompletionService ? String(over?.chatCompletionPreset || '').trim() : '';
                console.debug(`${MODULE_NAME}: resolveSidePromptConnection using template override profile index=${idxOverride} api=${api} model=${model} temp=${temperature}`);
                return { api, model, temperature, endpoint, apiKey, connectionProfileId, reverseProxy, extra, useChatCompletionService, chatCompletionPreset };
            }
        }

        // Otherwise: inherit the chat profile, then the global default (either may be dynamic).
        let idx = resolveProfileIndex(settings, getSceneMarkers());
        if (!Array.isArray(profiles) || profiles.length === 0) {
            // No profiles available: mirror UI
            const apiInfo = getCurrentApiInfo();
            const modelInfo = getUIModelSettings();
            const api = normalizeCompletionSource(apiInfo.completionSource || apiInfo.api || 'openai');
            const model = modelInfo.model || '';
            const temperature = modelInfo.temperature ?? 0.7;
            console.debug(`${MODULE_NAME}: resolveSidePromptConnection fallback to UI (no profiles) api=${api} model=${model} temp=${temperature}`);
            return { api, model, temperature, reverseProxy: false };
        }
        if (!Number.isFinite(idx) || idx < 0 || idx >= profiles.length) idx = 0;

        const def = profiles[idx];
        if (def?.useDynamicSTSettings || (def?.connection?.api === 'current_st')) {
            // Default memory profile is "Current SillyTavern Settings" => use UI
            const apiInfo = getCurrentApiInfo();
            const modelInfo = getUIModelSettings();
            const api = normalizeCompletionSource(apiInfo.completionSource || apiInfo.api || 'openai');
            const model = modelInfo.model || '';
            const temperature = modelInfo.temperature ?? 0.7;
            const reverseProxy = !!def?.connection?.reverseProxy;
            const useChatCompletionService = !!def?.useChatCompletionService;
            const chatCompletionPreset = useChatCompletionService ? String(def?.chatCompletionPreset || '').trim() : '';
            console.debug(`${MODULE_NAME}: resolveSidePromptConnection using UI via dynamic default profile api=${api} model=${model} temp=${temperature}`);
            return { api, model, temperature, reverseProxy, useChatCompletionService, chatCompletionPreset };
        } else {
            const conn = def?.connection || {};
            const api = normalizeCompletionSource(conn.api || 'openai');
            const model = conn.model || '';
            const temperature = typeof conn.temperature === 'number' ? conn.temperature : 0.7;
            const endpoint = conn.endpoint || null;
            const apiKey = conn.apiKey || null;
            const connectionProfileId = conn.connectionProfileId || null;
            const reverseProxy = !!conn.reverseProxy;
            const extra = conn && typeof conn.extra === 'object' && conn.extra ? conn.extra : undefined;
            const useChatCompletionService = !!def?.useChatCompletionService && api !== 'full-manual';
            const chatCompletionPreset = useChatCompletionService ? String(def?.chatCompletionPreset || '').trim() : '';
            console.debug(`${MODULE_NAME}: resolveSidePromptConnection using default profile api=${api} model=${model} temp=${temperature}`);
            return { api, model, temperature, endpoint, apiKey, connectionProfileId, reverseProxy, extra, useChatCompletionService, chatCompletionPreset };
        }
    } catch (err) {
        // Ultimate fallback: UI
        const apiInfo = getCurrentApiInfo();
        const modelInfo = getUIModelSettings();
        const api = normalizeCompletionSource(apiInfo.completionSource || apiInfo.api || 'openai');
        const model = modelInfo.model || '';
        const temperature = modelInfo.temperature ?? 0.7;
        console.warn(`${MODULE_NAME}: resolveSidePromptConnection error; falling back to UI`, err);
        return { api, model, temperature, reverseProxy: false };
    }
}

/**
 * Lorebook settings helpers for side prompts
 */
function toNumberOr(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

/**
 * Read effective lorebook settings from a template, with safe defaults.
 * constVectMode: 'link' (vectorized, default) | 'green' (normal) | 'blue' (constant)
 * orderMode: 'auto' | 'manual' (if manual, orderValue is used)
 */
function getEffectiveLorebookSettingsForTemplate(tpl) {
    const lb = (tpl && tpl.settings && tpl.settings.lorebook) || {};
    return {
        constVectMode: lb.constVectMode || 'link',
        position: toNumberOr(lb.position, 0),
        orderMode: lb.orderMode === 'manual' ? 'manual' : 'auto',
        orderValue: toNumberOr(lb.orderValue, 100),
        preventRecursion: lb.preventRecursion !== false,
        delayUntilRecursion: !!lb.delayUntilRecursion,
        ignoreBudget: !!lb.ignoreBudget,
        outletName: String(lb.outletName || ''),
        entryKeywords: String(lb.entryKeywords || ''),
        targetLorebookName: String(lb.targetLorebookName || ''),
    };
}

/**
 * Build defaults (for create-time) and entryOverrides (for create+update) for upsert calls
 */
function resolveLorebookEntryKeywords(lbs, runtimeMacros = {}) {
    const rawTemplate = String(lbs?.entryKeywords || '').trim();
    if (!rawTemplate) {
        return [];
    }

    const resolved = applySidePromptMacros(rawTemplate, runtimeMacros);
    const keywords = [];
    const seen = new Set();

    for (const part of resolved.split(/[\n,]+/)) {
        const token = String(part || '').trim();
        if (!token) continue;
        if (extractMacroTokens(token).length > 0) continue;
        const normalized = token.toLowerCase();
        if (seen.has(normalized)) continue;
        seen.add(normalized);
        keywords.push(token);
    }

    return keywords;
}

function makeUpsertParamsFromLorebook(lbs, runtimeMacros = {}) {
    const defaults = {
        vectorized: lbs.constVectMode === 'link',
        selective: true,
        order: lbs.orderMode === 'manual' ? toNumberOr(lbs.orderValue, 100) : 100,
        position: toNumberOr(lbs.position, 0),
    };
    const entryOverrides = {
        constant: lbs.constVectMode === 'blue',
        vectorized: lbs.constVectMode === 'link',
        preventRecursion: !!lbs.preventRecursion,
        delayUntilRecursion: !!lbs.delayUntilRecursion,
        ignoreBudget: !!lbs.ignoreBudget,
    };
    if (lbs.orderMode === 'manual') {
        entryOverrides.order = toNumberOr(lbs.orderValue, 100);
    }
    if (Number(lbs.position) === 7 && lbs.outletName) {
        entryOverrides.outletName = String(lbs.outletName);
    }
    const keywords = resolveLorebookEntryKeywords(lbs, runtimeMacros);
    if (keywords.length > 0) {
        entryOverrides.key = keywords;
    }
    return { defaults, entryOverrides };
}

function getSidePromptTitleSuffix() {
    return STMB_SIDE_PROMPT_TITLE_SUFFIX;
}

export function isSidePromptEntryTitle(title) {
    if (typeof title !== 'string') return false;
    const clean = title.trimEnd();
    return clean.endsWith(STMB_SIDE_PROMPT_TITLE_SUFFIX)
        || clean.endsWith(' (STMB Plotpoints)')
        || clean.endsWith(' (STMB Scoreboard)')
        || clean.endsWith(' (STMB Tracker)');
}

function getResolvedSidePromptTitleBase(tpl, runtimeMacros = {}) {
    const overrideRaw = String(tpl?.settings?.lorebook?.entryTitleOverride || '').trim();
    const fallbackBase = String(tpl?.name || '').trim() || 'Side Prompt';
    if (!overrideRaw) {
        return fallbackBase;
    }

    const resolved = applySidePromptMacros(overrideRaw, runtimeMacros).trim();
    return resolved || fallbackBase;
}

function getUnifiedSidePromptTitle(tpl, runtimeMacros = {}) {
    const baseTitle = getResolvedSidePromptTitleBase(tpl, runtimeMacros);
    const suffix = getSidePromptTitleSuffix();
    return baseTitle.endsWith(suffix) ? baseTitle : `${baseTitle}${suffix}`;
}

function getSidePromptHistory(tpl, runtimeMacros = {}, fallbackKinds = [], chatRef = getCurrentStmbChatRef()) {
    const titleBase = getResolvedSidePromptTitleBase(tpl, runtimeMacros);
    const chatId = String(chatRef?.chatId || chatRef?.fileName || '').trim();
    const sceneContext = {
        chatRef: { ...chatRef, chatId },
        chatId,
        groupId: String(chatRef?.groupId || ''),
    };
    return buildSidePromptHistoryRequest(tpl, extension_settings?.STMemoryBooks, sceneContext, titleBase,
        getSidePromptLookupTitles(tpl, runtimeMacros, fallbackKinds));
}

function getSidePromptLookupTitles(tpl, runtimeMacros = {}, fallbackKinds = []) {
    const titles = [getUnifiedSidePromptTitle(tpl, runtimeMacros)];
    const hasTitleOverride = !!String(tpl?.settings?.lorebook?.entryTitleOverride || '').trim();
    if (!hasTitleOverride) {
        for (const kind of fallbackKinds) {
            if (kind === 'plotpoints') {
                titles.push(`${tpl.name} (STMB Plotpoints)`);
            } else if (kind === 'scoreboard') {
                titles.push(`${tpl.name} (STMB Scoreboard)`);
            } else if (kind === 'tracker') {
                titles.push(`${tpl.name} (STMB Tracker)`);
            }
        }
    }
    return titles;
}

function getHighestProcessedMessageBaseline() {
    const highestProcessed = Number(getSceneMarkers()?.highestMemoryProcessed);
    return Number.isFinite(highestProcessed) ? highestProcessed : -1;
}

function getSidePromptLastMessageId(tpl, existingEntry) {
    const storedLastMsgId = Number(
        (existingEntry && existingEntry[`STMB_sp_${tpl.key}_lastMsgId`]) ??
        (existingEntry && existingEntry.STMB_score_lastMsgId) ??
        (existingEntry && existingEntry.STMB_tracker_lastMsgId)
    );

    if (Number.isFinite(storedLastMsgId)) {
        return storedLastMsgId;
    }

    return getHighestProcessedMessageBaseline();
}

/** Serialize direct side-prompt writes and resolve entries from the latest lorebook state. */
async function withFreshSidePromptLorebook(lorebookName, task) {
    return withStmbWriteLane({ type: 'lorebook', name: lorebookName }, async () => {
        const fresh = await loadWorldInfo(lorebookName);
        if (!fresh?.entries) throw new Error(`Lorebook "${lorebookName}" could not be loaded.`);
        return task(fresh);
    });
}

async function prepareSidePromptRun({
    tpl,
    loreData,
    compiledScene,
    defaultOverrides = null,
    fallbackKinds = [],
    runtimeMacros = {},
    priorContentOverride = undefined,
}) {
    const unifiedTitle = getUnifiedSidePromptTitle(tpl, runtimeMacros);
    const sidePromptHistory = getSidePromptHistory(tpl, runtimeMacros, fallbackKinds);
    const existing = priorContentOverride === undefined
        ? resolveSidePromptHistory(loreData, sidePromptHistory).latest
        : null;
    const prior = priorContentOverride === undefined
        ? existing?.content || ''
        : String(priorContentOverride || '');

    let prevSummaries = [];
    const pmCountRaw = Number(tpl?.settings?.previousMemoriesCount ?? 0);
    const pmCount = Math.max(0, Math.min(7, pmCountRaw));
    if (pmCount > 0) {
        try {
            const res = await fetchPreviousSummaries(pmCount, extension_settings, chat_metadata);
            prevSummaries = res?.summaries || [];
        } catch {}
    }

    const additionalContext = await resolveSidePromptAdditionalContextEntries(tpl);
    const finalPrompt = buildPrompt(tpl.prompt, prior, compiledScene, tpl.responseFormat, prevSummaries, runtimeMacros, additionalContext.entries);
    const idx = Number(tpl?.settings?.overrideProfileIndex);
    const useOverride = !!tpl?.settings?.overrideProfileEnabled && Number.isFinite(idx);
    const conn = useOverride
        ? resolveSidePromptConnection(null, { overrideProfileIndex: idx })
        : (defaultOverrides || resolveSidePromptConnection(null));

    return {
        unifiedTitle,
        sidePromptHistory,
        existing,
        prior,
        finalPrompt,
        conn,
        // Only a run that read its prior report from the lorebook can re-read it later.
        promptParts: priorContentOverride === undefined
            ? { prevSummaries, additionalContextEntries: additionalContext.entries }
            : null,
    };
}

/**
 * Rebuilds a queued side prompt's prompt from the lorebook as it is now. A queued run was
 * assembled when it was queued; if an earlier run of the same side prompt has saved a newer
 * report since then, this run must update that report rather than the one it was queued with.
 * Returns null when the snapshot cannot be refreshed or nothing changed.
 */
async function refreshQueuedSidePromptPrior(payload, lorebookName) {
    const parts = payload?.promptParts;
    const tpl = payload?.tpl;
    if (!parts || !tpl || !payload?.sidePromptHistory) return null;
    const fresh = await withStmbWriteLane({ type: 'lorebook', name: lorebookName }, () => loadWorldInfo(lorebookName));
    if (!fresh?.entries) throw new Error(`Lorebook "${lorebookName}" could not be loaded.`);
    const prior = resolveSidePromptHistory(fresh, payload.sidePromptHistory).latest?.content || '';
    if (prior === String(payload.priorContent || '')) return null;
    const finalPrompt = buildPrompt(
        tpl.prompt,
        prior,
        payload.compiledScene,
        tpl.responseFormat,
        parts.prevSummaries || [],
        payload.runtimeMacros || {},
        parts.additionalContextEntries || [],
    );
    return { prior, finalPrompt };
}

function getSidePromptRegenerationMetadata(tpl, priorContent, priorEntry, writtenEntry, compiledScene, runtimeMacros = {}) {
    return {
        [SIDE_PROMPT_REGENERATION_METADATA_KEY]: buildSidePromptRegenerationSnapshot({
            templateKey: tpl?.key,
            priorContent,
            priorEntry,
            writtenEntry,
            compiledScene,
            runtimeMacros,
        }),
    };
}

function createSidePromptRegenerationMetadataFactory(tpl, priorContent, compiledScene, runtimeMacros = {}) {
    return ({ entry, priorEntry }) => getSidePromptRegenerationMetadata(
        tpl,
        priorContent,
        priorEntry,
        entry,
        compiledScene,
        runtimeMacros,
    );
}

/**
 * Resolve a persisted side-prompt run into queue-safe generation inputs.
 */
export async function prepareSidePromptRegenerationRun({ snapshot, compiledScene } = {}) {
    const tpl = await getTemplate(snapshot?.templateKey);
    if (!tpl) {
        const error = new Error('The side-prompt template used for this run no longer exists.');
        error.code = 'STMB_SIDE_PROMPT_TEMPLATE_MISSING';
        throw error;
    }
    const prepared = await prepareSidePromptRun({
        tpl,
        loreData: null,
        compiledScene,
        runtimeMacros: snapshot.runtimeMacros,
        priorContentOverride: snapshot.priorContent,
    });
    return {
        finalPrompt: prepared.finalPrompt,
        conn: prepared.conn,
        template: tpl,
    };
}

/**
 * Regenerate a persisted side-prompt run with the current template and settings.
 */
export async function generateSidePromptFromSnapshot({ snapshot, compiledScene, preparedRun = null, signal = null } = {}) {
    const prepared = preparedRun || await prepareSidePromptRegenerationRun({ snapshot, compiledScene });
    const content = await runLLM(prepared.finalPrompt, prepared.conn, { signal });
    if (!content || !String(content).trim()) {
        const error = new Error('The regenerated side prompt was blank.');
        error.code = 'STMB_SIDE_PROMPT_REGENERATION_BLANK';
        throw error;
    }
    return { content: String(content).trim(), template: prepared.template };
}

async function runSidePromptAttempt({ taskLabel, finalPrompt, conn, runEpoch }) {
    throwIfStmbStopped(runEpoch);
    const task = createStmbInFlightTask(taskLabel);
    try {
        const text = await runLLM(finalPrompt, conn, { signal: task.signal });
        task.throwIfStopped();
        return text;
    } finally {
        task.finish();
    }
}

function ensureSidePromptTextNotBlank(text, tpl, trigger) {
    if (String(text ?? '').trim()) return true;

    const name = String(tpl?.name || 'Unknown');
    console.error(`${MODULE_NAME}: SidePrompt returned blank content; skipping save`, {
        trigger,
        name,
        key: tpl?.key || null,
    });
    toastr.error(
        tr(
            'STMemoryBooks_Toast_SidePromptBlankNotSaved',
            'SidePrompt "{{name}}" returned blank content. No changes were saved.',
            { name },
        ),
        'STMemoryBooks',
    );
    return false;
}

function buildSidePromptPreviewSceneData(compiledScene) {
    return {
        sceneStart: compiledScene?.metadata?.sceneStart ?? 0,
        sceneEnd: compiledScene?.metadata?.sceneEnd ?? 0,
        messageCount: compiledScene?.metadata?.messageCount ?? (compiledScene?.messages?.length ?? 0),
    };
}

async function resolveSidePromptPreview({
    tpl,
    initialText,
    finalPrompt,
    conn,
    compiledScene,
    runEpoch,
    queuePreview = false,
    retryTaskLabel,
    unifiedTitle = null,
}) {
    let textToSave = initialText;
    const settings = extension_settings?.STMemoryBooks;
    if (!settings?.moduleSettings?.showMemoryPreviews) {
        return { approved: true, text: textToSave };
    }

    const sceneDataForPreview = buildSidePromptPreviewSceneData(compiledScene);
    const profileSettingsForPreview = { name: 'SidePrompt' };

    while (true) {
        let previewResult;
        const memoryResult = {
            extractedTitle: unifiedTitle || getUnifiedSidePromptTitle(tpl),
            content: textToSave,
            suggestedKeys: [],
        };

        if (queuePreview) {
            await enqueuePreview(async () => {
                previewResult = await showMemoryPreviewPopup(memoryResult, sceneDataForPreview, profileSettingsForPreview, { lockTitle: true });
            });
        } else {
            previewResult = await showMemoryPreviewPopup(memoryResult, sceneDataForPreview, profileSettingsForPreview, { lockTitle: true });
        }

        if (previewResult?.action === 'cancel') {
            return { approved: false, text: textToSave };
        }

        if (previewResult?.action === 'retry') {
            textToSave = await runSidePromptAttempt({
                taskLabel: retryTaskLabel,
                finalPrompt,
                conn,
                runEpoch,
            });
            continue;
        }

        if (previewResult?.action === 'edit' && previewResult.memoryData) {
            textToSave = previewResult.memoryData.content ?? textToSave;
        }

        return { approved: true, text: textToSave };
    }
}

function logSkippedSetItems(skipped = [], context = 'set') {
    for (const item of skipped || []) {
        if (item.reason === 'missing-set') {
            console.warn(`${MODULE_NAME}: Side prompt set not found: ${item.setKey || 'unknown'}`);
        } else if (item.reason === 'missing-template') {
            console.warn(`${MODULE_NAME}: Side prompt set item skipped because template is missing:`, item.item);
        } else if (item.reason === 'missing-macros') {
            console.warn(`${MODULE_NAME}: Side prompt set item skipped because macros are unresolved:`, {
                context,
                name: item.tpl?.name || item.item?.promptKey || 'unknown',
                missing: item.missingRuntimeMacros,
            });
        }
    }
}

function getAutomaticSetSkippedItems(skipped = [], trigger) {
    return (skipped || []).filter((item) => (
        item.reason === 'missing-set'
        || item.reason === 'missing-template'
        || filterAutomaticSidePromptSetItems([item], trigger).length > 0
    ));
}

function buildSidePromptJob({ tpl, lore, compiledScene, prepared, runtimeMacros = {}, trigger = 'manual', setMeta = null, chatRef: providedChatRef = null, chatKey: providedChatKey = null, parentJobId = '', parentJobOrder = null }) {
    const lbs = getEffectiveLorebookSettingsForTemplate(tpl);
    const { defaults, entryOverrides } = makeUpsertParamsFromLorebook(lbs, runtimeMacros);
    const chatRef = providedChatRef || getCurrentStmbChatRef();
    return {
        type: 'sidePrompt',
        title: tpl?.name || 'Side Prompt',
        detail: compiledScene?.metadata ? `Messages ${compiledScene.metadata.sceneStart}-${compiledScene.metadata.sceneEnd}` : '',
        chatRef,
        chatKey: providedChatKey || getStmbChatKey(chatRef),
        parentJobId,
        parentJobOrder,
        lorebookName: lore?.name || '',
        range: compiledScene?.metadata ? {
            sceneStart: compiledScene.metadata.sceneStart,
            sceneEnd: compiledScene.metadata.sceneEnd,
        } : null,
        payload: {
            trigger,
            tpl: structuredClone(tpl),
            lorebookName: lore?.name || '',
            compiledScene: structuredClone(compiledScene),
            finalPrompt: prepared.finalPrompt,
            priorContent: prepared.prior,
            promptParts: prepared.promptParts ? structuredClone(prepared.promptParts) : null,
            conn: structuredClone(prepared.conn),
            unifiedTitle: prepared.unifiedTitle,
            sidePromptHistory: structuredClone(prepared.sidePromptHistory),
            runtimeMacros: structuredClone(runtimeMacros || {}),
            defaults,
            entryOverrides,
            setMeta: setMeta ? structuredClone(setMeta) : null,
        },
    };
}

function buildSidePromptBatchJob({ items, compiledScene, trigger = 'onAfterMemory', chatRef: providedChatRef = null, chatKey: providedChatKey = null }) {
    const chatRef = providedChatRef || getCurrentStmbChatRef();
    const safeItems = (Array.isArray(items) ? items : []).map(item => ({
        tpl: structuredClone(item.tpl),
        lorebookName: item.lore?.name || '',
        finalPrompt: item.prepared.finalPrompt,
        priorContent: item.prepared.prior,
        conn: structuredClone(item.prepared.conn),
        unifiedTitle: item.prepared.unifiedTitle,
        sidePromptHistory: structuredClone(item.prepared.sidePromptHistory),
        runtimeMacros: structuredClone(item.runtimeMacros || {}),
        defaults: item.defaults,
        entryOverrides: item.entryOverrides,
        displayName: item.displayName || item.tpl?.name || 'Side Prompt',
        setMeta: item.setMeta ? structuredClone(item.setMeta) : null,
    }));
    const lorebookNames = [...new Set(safeItems.map(item => item.lorebookName).filter(Boolean))];
    return {
        type: 'sidePromptBatch',
        title: safeItems.length === 1
            ? (safeItems[0]?.displayName || 'Side Prompt')
            : `Side Prompts (${safeItems.length})`,
        detail: compiledScene?.metadata ? `Messages ${compiledScene.metadata.sceneStart}-${compiledScene.metadata.sceneEnd}` : '',
        chatRef,
        chatKey: providedChatKey || getStmbChatKey(chatRef),
        lorebookName: lorebookNames.length === 1 ? lorebookNames[0] : '',
        range: compiledScene?.metadata ? {
            sceneStart: compiledScene.metadata.sceneStart,
            sceneEnd: compiledScene.metadata.sceneEnd,
        } : null,
        payload: {
            trigger,
            compiledScene: structuredClone(compiledScene),
            items: safeItems,
        },
    };
}

async function executeQueuedSidePromptJob(job, context) {
    const payload = job?.payload || {};
    const tpl = payload.tpl;
    const lorebookName = String(payload.lorebookName || job.lorebookName || '').trim();
    if (!tpl || !payload.finalPrompt || !payload.conn || !payload.unifiedTitle || !lorebookName) {
        throw new Error('Side prompt job snapshot is incomplete.');
    }
    context.setState('assembling_prompt', { detail: tpl.name || 'Side Prompt' });
    const refreshed = await refreshQueuedSidePromptPrior(payload, lorebookName);
    context.throwIfCancelled();
    if (refreshed) {
        payload.priorContent = refreshed.prior;
        payload.finalPrompt = refreshed.finalPrompt;
    }
    context.setState('generating', { detail: tpl.name || 'Side Prompt' });
    let text = await runLLM(payload.finalPrompt, payload.conn, { signal: context.signal });
    context.throwIfCancelled();
    if (!ensureSidePromptTextNotBlank(text, tpl, payload.trigger || 'queued')) {
        throw new Error('Blank side prompt response');
    }
    if (extension_settings?.STMemoryBooks?.moduleSettings?.showMemoryPreviews) {
        const approval = await awaitStmbJobApproval(
            context,
            {
                kind: 'sidePromptApproval',
                title: tpl.name || 'Side Prompt',
                detail: job.detail || '',
                open: async () => {
                    let result;
                    await enqueuePreview(async () => {
                        result = await showMemoryPreviewPopup(
                            { extractedTitle: payload.unifiedTitle, content: text, suggestedKeys: [] },
                            {
                                sceneStart: payload.compiledScene?.metadata?.sceneStart ?? 0,
                                sceneEnd: payload.compiledScene?.metadata?.sceneEnd ?? 0,
                                messageCount: payload.compiledScene?.metadata?.messageCount ?? payload.compiledScene?.messages?.length ?? 0,
                            },
                            { name: 'SidePrompt' },
                            { lockTitle: true },
                        );
                    });
                    if (result?.action === 'cancel') return { decision: 'cancel' };
                    if (result?.action === 'retry') return { decision: 'retry' };
                    if (result?.action === 'edit') return { decision: 'accept', editedText: result.memoryData?.content ?? text };
                    return { decision: 'accept' };
                },
            },
            { detail: job.detail },
        );
        if (approval?.decision === 'cancel') {
            context.patch({ state: 'canceled', detail: 'Canceled in approval' });
            return;
        }
        if (approval?.decision === 'retry') {
            throw new Error('Retry requested; use the job retry action to run the original snapshot again.');
        }
        if (typeof approval?.editedText === 'string') {
            text = approval.editedText;
        }
    }
    context.throwIfCancelled();
    context.setState('saving', { detail: lorebookName });
    await withStmbWriteLane({ type: 'lorebook', name: lorebookName }, async () => {
        const fresh = await loadWorldInfo(lorebookName);
        if (!fresh?.entries) {
            throw new Error(`Lorebook "${lorebookName}" could not be loaded.`);
        }
        await upsertLorebookEntryByTitle(
            lorebookName,
            fresh,
            payload.unifiedTitle,
            text,
            {
                defaults: payload.defaults,
                entryOverrides: payload.entryOverrides,
                sidePromptHistory: payload.sidePromptHistory,
                metadataUpdates: {
                    [`STMB_sp_${tpl.key}_lastMsgId`]: payload.compiledScene?.metadata?.sceneEnd ?? null,
                    [`STMB_sp_${tpl.key}_lastRunAt`]: new Date().toISOString(),
                    STMB_tracker_lastMsgId: payload.compiledScene?.metadata?.sceneEnd ?? null,
                    STMB_tracker_lastRunAt: new Date().toISOString(),
                },
                metadataFactory: createSidePromptRegenerationMetadataFactory(
                    tpl,
                    payload.priorContent,
                    payload.compiledScene,
                    payload.runtimeMacros,
                ),
                refreshEditor: getStmbChatKey(job.chatRef) === getStmbChatKey()
                    && extension_settings?.STMemoryBooks?.moduleSettings?.refreshEditor !== false,
            },
        );
    });
    context.setResult({ lorebookName, title: payload.unifiedTitle });
}

async function executeQueuedSidePromptBatchJob(job, context) {
    const payload = job?.payload || {};
    const items = Array.isArray(payload.items) ? payload.items : [];
    const compiledScene = payload.compiledScene;
    if (!compiledScene || items.length === 0) {
        throw new Error('Side prompt batch job snapshot is incomplete.');
    }

    context.setState('generating', {
        detail: items.length === 1 ? '1 side prompt' : `${items.length} side prompts`,
    });

    let completionOrder = 0;
    const generationResults = await Promise.all(items.map(async (item) => {
        const tpl = item.tpl;
        try {
            if (!tpl || !item.finalPrompt || !item.conn || !item.unifiedTitle || !item.lorebookName) {
                throw new Error('Side prompt batch item snapshot is incomplete.');
            }
            const text = await runLLM(item.finalPrompt, item.conn, { signal: context.signal });
            context.throwIfCancelled();
            return {
                ok: true,
                item,
                tpl,
                text,
                completedOrder: completionOrder++,
            };
        } catch (error) {
            if (context.isCancelled?.()) {
                throw error;
            }
            return {
                ok: false,
                item,
                tpl,
                error,
                completedOrder: completionOrder++,
            };
        }
    }));

    generationResults.sort((left, right) => left.completedOrder - right.completedOrder);

    const results = [];
    const itemsByLorebook = new Map();

    for (const result of generationResults) {
        const name = result.item?.displayName || result.tpl?.name || 'unknown';
        if (!result.ok) {
            console.error(`${MODULE_NAME}: queued batch LLM failed for "${name}":`, result.error);
            results.push({ name, ok: false, error: result.error });
            continue;
        }

        const { item, tpl } = result;
        let textToSave = result.text;
        if (!ensureSidePromptTextNotBlank(textToSave, tpl, payload.trigger || 'queued-batch')) {
            results.push({ name, ok: false, error: new Error('Blank side prompt response') });
            continue;
        }

        if (extension_settings?.STMemoryBooks?.moduleSettings?.showMemoryPreviews) {
            const approval = await awaitStmbJobApproval(
                context,
                {
                    kind: 'sidePromptApproval',
                    title: tpl.name || 'Side Prompt',
                    detail: job.detail || '',
                    open: async () => {
                        const previewResult = await showMemoryPreviewPopup(
                            { extractedTitle: item.unifiedTitle, content: textToSave, suggestedKeys: [] },
                            {
                                sceneStart: compiledScene?.metadata?.sceneStart ?? 0,
                                sceneEnd: compiledScene?.metadata?.sceneEnd ?? 0,
                                messageCount: compiledScene?.metadata?.messageCount ?? compiledScene?.messages?.length ?? 0,
                            },
                            { name: 'SidePrompt' },
                            { lockTitle: true },
                        );
                        if (previewResult?.action === 'cancel') return { decision: 'cancel' };
                        if (previewResult?.action === 'retry') return { decision: 'retry' };
                        if (previewResult?.action === 'edit') return { decision: 'accept', editedText: previewResult.memoryData?.content ?? textToSave };
                        return { decision: 'accept' };
                    },
                },
                { detail: name },
            );
            if (approval?.decision === 'cancel') {
                results.push({ name, ok: false, error: new Error('User canceled in preview') });
                continue;
            }
            if (approval?.decision === 'retry') {
                results.push({ name, ok: false, error: new Error('Retry requested; use the job retry action to run the original snapshot again.') });
                continue;
            }
            if (typeof approval?.editedText === 'string') {
                textToSave = approval.editedText;
            }
        }

        if (!ensureSidePromptTextNotBlank(textToSave, tpl, payload.trigger || 'queued-batch')) {
            results.push({ name, ok: false, error: new Error('Blank side prompt response') });
            continue;
        }

        if (!itemsByLorebook.has(item.lorebookName)) {
            itemsByLorebook.set(item.lorebookName, { items: [], names: [] });
        }
        const group = itemsByLorebook.get(item.lorebookName);
        group.items.push({
            title: item.unifiedTitle,
            content: textToSave,
            defaults: item.defaults,
            entryOverrides: item.entryOverrides,
            sidePromptHistory: item.sidePromptHistory,
            metadataUpdates: {
                [`STMB_sp_${tpl.key}_lastMsgId`]: compiledScene?.metadata?.sceneEnd ?? null,
                [`STMB_sp_${tpl.key}_lastRunAt`]: new Date().toISOString(),
                STMB_tracker_lastMsgId: compiledScene?.metadata?.sceneEnd ?? null,
                STMB_tracker_lastRunAt: new Date().toISOString(),
            },
            metadataFactory: createSidePromptRegenerationMetadataFactory(
                tpl,
                item.priorContent,
                compiledScene,
                item.runtimeMacros,
            ),
        });
        group.names.push(name);
    }

    for (const [lorebookName, group] of itemsByLorebook.entries()) {
        context.throwIfCancelled();
        context.setState('saving', { detail: lorebookName });
        await withStmbWriteLane({ type: 'lorebook', name: lorebookName }, async () => {
            const fresh = await loadWorldInfo(lorebookName);
            if (!fresh?.entries) {
                throw new Error(`Lorebook "${lorebookName}" could not be loaded.`);
            }
            await upsertLorebookEntriesBatch(lorebookName, fresh, group.items, {
                refreshEditor: getStmbChatKey(job.chatRef) === getStmbChatKey()
                    && extension_settings?.STMemoryBooks?.moduleSettings?.refreshEditor !== false,
            });
        });
        for (const name of group.names) {
            results.push({ name, ok: true });
        }
    }

    const succeeded = results.filter(result => result.ok);
    const failed = results.filter(result => !result.ok);
    context.setResult({
        successes: succeeded.map(result => result.name),
        failures: failed.map(result => ({ name: result.name, message: String(result.error?.message || result.error || '') })),
    });
    if (succeeded.length === 0 && failed.length > 0) {
        throw new Error(failed[0].error?.message || 'All side prompts in this batch failed.');
    }
}

let sidePromptJobExecutorRegistered = false;
function ensureSidePromptJobExecutorRegistered() {
    if (sidePromptJobExecutorRegistered) return;
    registerStmbJobExecutor('sidePrompt', executeQueuedSidePromptJob);
    registerStmbJobExecutor('sidePromptBatch', executeQueuedSidePromptBatchJob);
    sidePromptJobExecutorRegistered = true;
}

function summarizeMissingSetMacros(skipped = []) {
    const missing = [];
    const seen = new Set();
    for (const item of skipped || []) {
        if (item.reason !== 'missing-macros') continue;
        for (const token of item.missingRuntimeMacros || []) {
            if (seen.has(token)) continue;
            seen.add(token);
            missing.push(token);
        }
    }
    return missing;
}

function parseManualRange(range) {
    if (!range) return null;
    const m = String(range).trim().match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (!m) return { error: 'format' };
    const start = parseInt(m[1], 10);
    const end = parseInt(m[2], 10);
    if (!(start >= 0 && end >= start && end < chat.length)) {
        return { error: 'bounds' };
    }
    return { start, end };
}

/**
 * Evaluate tracker prompts and fire if thresholds are met
 */
export async function evaluateTrackers() {
    const parentTask = createStmbInFlightTask('SidePrompts:onInterval');
    const evalEpoch = parentTask.epoch;
    try {
        throwIfStmbStopped(evalEpoch);
        const sceneContext = getCurrentMemoryBooksContext();
        const sceneMarkers = getSceneMarkers() || {};
        const moduleSettings = extension_settings?.STMemoryBooks?.moduleSettings || {};
        const { setKey: selectedSetKey } = resolveAutomaticSidePromptSet(
            sceneMarkers,
            moduleSettings,
            sceneContext,
        );
        let intervalRunItems;
        if (selectedSetKey) {
            const resolvedSet = await resolveSetItemsForRun(selectedSetKey, {}, { allowUnresolved: false });
            const skipped = getAutomaticSetSkippedItems(resolvedSet.skipped, 'onInterval');
            logSkippedSetItems(skipped, 'onInterval');
            if (!resolvedSet.set) return;
            intervalRunItems = filterAutomaticSidePromptSetItems(resolvedSet.runnable, 'onInterval');
        } else {
            const enabledInterval = await listByTrigger('onInterval');
            intervalRunItems = (enabledInterval || []).map(tpl => ({
                tpl,
                baseTpl: tpl,
                runtimeMacros: {},
                name: tpl.name,
                set: null,
                item: null,
            }));
        }
        if (intervalRunItems.length === 0) return;

        const defaultOverrides = resolveSidePromptConnection(null);

        const currentLast = chat.length - 1;
        if (currentLast < 0) return;

        for (const runItem of intervalRunItems) {
            const tpl = runItem.tpl;
            const runtimeMacros = runItem.runtimeMacros || {};
            const displayName = runItem.name || tpl.name;
            let lore;
            try {
                lore = await resolveSidePromptLorebook(tpl);
            } catch (err) {
                console.warn(`${MODULE_NAME}: Unable to resolve lorebook for interval sideprompt "${displayName || 'unknown'}":`, err);
                continue;
            }

            let existing;
            try {
                existing = resolveSidePromptHistory(lore.data, getSidePromptHistory(tpl, runtimeMacros, ['tracker'])).latest;
            } catch (err) {
                if (!reportSidePromptHistoryConflict(err, displayName)) throw err;
                continue;
            }
            const lastMsgId = getSidePromptLastMessageId(tpl, existing);
            const lastRunAt = existing?.[`STMB_sp_${tpl.key}_lastRunAt`]
                ? Date.parse(existing[`STMB_sp_${tpl.key}_lastRunAt`])
                : (existing?.STMB_tracker_lastRunAt ? Date.parse(existing.STMB_tracker_lastRunAt) : null);
            const now = Date.now();

            // Internal debounce to prevent disk thrash (not user-configurable)
            const debounceMs = 10_000; // 10 seconds
            if (lastRunAt && now - lastRunAt < debounceMs) {
                continue;
            }

            // Count visible messages since last checkpoint
            const visibleSince = countVisibleMessagesSince(lastMsgId, currentLast);
            const threshold = Math.max(1, Number(tpl?.triggers?.onInterval?.visibleMessages ?? 50));
            if (visibleSince < threshold) {
                continue;
            }

            // Build compiled scene for (lastMsgId+1 .. currentLast) with cap
            const start = Math.max(0, lastMsgId + 1);
            const cap = 200;
            const boundedStart = Math.max(start, currentLast - cap + 1);

            let compiled = null;
            try {
                compiled = await compileRange(boundedStart, currentLast);
            } catch (err) {
                console.warn(`${MODULE_NAME}: Interval compile failed:`, err);
                continue;
            }

            let prepared;
            try {
                prepared = await prepareSidePromptRun({
                    tpl,
                    loreData: lore.data,
                    compiledScene: compiled,
                    defaultOverrides,
                    fallbackKinds: ['tracker'],
                    runtimeMacros,
                });
            } catch (err) {
                if (!reportSidePromptHistoryConflict(err, displayName)) throw err;
                continue;
            }

            if (areStmbJobsEnabled()) {
                ensureSidePromptJobExecutorRegistered();
                enqueueStmbJob(buildSidePromptJob({
                    tpl,
                    lore,
                    compiledScene: compiled,
                    prepared,
                    runtimeMacros,
                    trigger: 'onInterval',
                    setMeta: runItem.set ? { setKey: runItem.set.key, setName: runItem.set.name, itemId: runItem.item?.id || '' } : null,
                }));
                console.log(`${MODULE_NAME}: Interval sideprompt queued`, {
                    name: displayName,
                    key: tpl.key,
                    range: `${boundedStart}-${currentLast}`,
                });
                continue;
            }

            // Call LLM
            let resultText = '';
            const runEpoch = getStmbStopEpoch();
            try {
                console.log(`${MODULE_NAME}: SidePrompt attempt`, {
                    trigger: 'onInterval',
                    name: displayName,
                    key: tpl.key,
                    range: `${boundedStart}-${currentLast}`,
                    visibleSince,
                    threshold,
                    api: prepared.conn.api,
                    model: prepared.conn.model,
                });
                resultText = await runSidePromptAttempt({
                    taskLabel: `SidePrompt:onInterval:${tpl?.key || tpl?.name || 'unknown'}`,
                    finalPrompt: prepared.finalPrompt,
                    conn: prepared.conn,
                    runEpoch,
                });
            } catch (err) {
                if (isStmbStopError(err)) return;
                console.error(`${MODULE_NAME}: Interval sideprompt LLM failed:`, err);
                toastr.error(__st_t_tag`SidePrompt "${displayName}" failed: ${err.message}`, 'STMemoryBooks');
                continue;
            }

            throwIfStmbStopped(runEpoch);
            if (!ensureSidePromptTextNotBlank(resultText, tpl, 'onInterval')) continue;

            // Preview gating if enabled
            try {
                throwIfStmbStopped(runEpoch);
                const previewResult = await resolveSidePromptPreview({
                    tpl,
                    initialText: resultText,
                    finalPrompt: prepared.finalPrompt,
                    conn: prepared.conn,
                    compiledScene: compiled,
                    runEpoch,
                    queuePreview: true,
                    unifiedTitle: prepared.unifiedTitle,
                    retryTaskLabel: `SidePrompt:onInterval:retry:${tpl?.key || tpl?.name || 'unknown'}`,
                });
                if (!previewResult.approved) {
                    console.log(`${MODULE_NAME}: SidePrompt "${tpl.name}" canceled in preview; skipping save`);
                    continue;
                }
                resultText = previewResult.text;
            } catch (previewErr) {
                if (isStmbStopError(previewErr)) return;
                console.warn(`${MODULE_NAME}: Preview step failed; proceeding without preview`, previewErr);
            }

            if (!ensureSidePromptTextNotBlank(resultText, tpl, 'onInterval')) continue;

            // Upsert entry and update metadata checkpoint (generic + legacy for one-way compat)
            try {
                throwIfStmbStopped(runEpoch);
                const lbs = getEffectiveLorebookSettingsForTemplate(tpl);
                const { defaults, entryOverrides } = makeUpsertParamsFromLorebook(lbs, runtimeMacros);
                const endId = compiled?.metadata?.sceneEnd ?? currentLast;
                await withFreshSidePromptLorebook(lore.name, fresh => upsertLorebookEntryByTitle(lore.name, fresh, prepared.unifiedTitle, resultText, {
                    defaults,
                    entryOverrides,
                    sidePromptHistory: prepared.sidePromptHistory,
                    metadataUpdates: {
                        [`STMB_sp_${tpl.key}_lastMsgId`]: endId,
                        [`STMB_sp_${tpl.key}_lastRunAt`]: new Date().toISOString(),
                        STMB_tracker_lastMsgId: endId,
                        STMB_tracker_lastRunAt: new Date().toISOString(),
                    },
                    metadataFactory: createSidePromptRegenerationMetadataFactory(
                        tpl,
                        prepared.prior,
                        compiled,
                        runtimeMacros,
                    ),
                    refreshEditor: extension_settings?.STMemoryBooks?.moduleSettings?.refreshEditor !== false,
                }));
                console.log(`${MODULE_NAME}: SidePrompt success`, {
                    trigger: 'onInterval',
                    name: displayName,
                    key: tpl.key,
                    saved: true,
                    contentChars: resultText.length,
                });
            } catch (err) {
                console.error(`${MODULE_NAME}: Interval sideprompt upsert failed:`, err);
                toastr.error(__st_t_tag`Failed to update sideprompt entry "${tpl.name}"`, 'STMemoryBooks');
                continue;
            }
        }
    } catch (outer) {
        if (isStmbStopError(outer)) return;
        // No lorebook or other fatal issues
    } finally {
        parentTask.finish();
    }
}

/**
 * Run plotpoints and auto scoreboards after a memory run using the same compiled scene
 * @param {Object} compiledScene
 */
export async function runAfterMemory(compiledScene, profile = null, options = {}) {
    const parentTask = createStmbInFlightTask('SidePrompts:onAfterMemory');
    const runEpoch = parentTask.epoch;
    try {
        const retryJobSnapshots = Array.isArray(options.retryJobSnapshots)
            ? options.retryJobSnapshots
            : [];
        if (areStmbJobsEnabled() && retryJobSnapshots.length > 0) {
            ensureSidePromptJobExecutorRegistered();
            let queued = 0;
            for (let index = 0; index < retryJobSnapshots.length; index++) {
                const snapshot = retryJobSnapshots[index];
                if (!snapshot || !['sidePrompt', 'sidePromptBatch'].includes(String(snapshot.type || ''))) {
                    continue;
                }
                const queuedJob = enqueueStmbJob({
                    ...structuredClone(snapshot),
                    chatRef: options.chatRef || snapshot.chatRef || null,
                    chatKey: options.chatKey || snapshot.chatKey || null,
                    parentJobId: options.parentJobId || '',
                    parentJobOrder: index,
                });
                if (queuedJob) queued++;
            }
            if (queued > 0 && extension_settings?.STMemoryBooks?.moduleSettings?.showNotifications !== false) {
                toastr.info(__st_t_tag`Side Prompts after memory queued: ${queued}.`, 'STMemoryBooks');
            }
            return queued;
        }

        const sceneContext = options.sceneContext || getCurrentMemoryBooksContext();
        const sceneMarkers = options.sceneMarkers || getSceneMarkers() || {};
        const moduleSettings = options.settings?.moduleSettings
            || extension_settings?.STMemoryBooks?.moduleSettings
            || {};
        const { setKey: selectedSetKey } = resolveAutomaticSidePromptSet(
            sceneMarkers,
            moduleSettings,
            sceneContext,
        );
        let runItems = [];
        if (selectedSetKey) {
            const resolvedSet = await resolveSetItemsForRun(selectedSetKey, {}, { allowUnresolved: false });
            const skipped = getAutomaticSetSkippedItems(resolvedSet.skipped, 'onAfterMemory');
            logSkippedSetItems(skipped, 'onAfterMemory');
            if (!resolvedSet.set) {
                toastr.warning(translate('Selected side prompt set was not found. No after-memory side prompts were run.', 'STMemoryBooks_SidePromptSetMissingNoFallback'), 'STMemoryBooks');
                return;
            }
            const missingMacros = summarizeMissingSetMacros(skipped);
            if (missingMacros.length > 0) {
                toastr.warning(
                    tr(
                        'STMemoryBooks_SidePromptSetSkippedUnresolvedMacros',
                        'Skipped side prompt set items with unresolved macros: {{macros}}.',
                        { macros: missingMacros.join(', ') },
                    ),
                    'STMemoryBooks',
                );
            }
            runItems = filterAutomaticSidePromptSetItems(resolvedSet.runnable, 'onAfterMemory');
        } else {
            const enabledAfter = await listByTrigger('onAfterMemory');
            runItems = (enabledAfter || []).map(tpl => ({
                tpl,
                baseTpl: tpl,
                runtimeMacros: {},
                name: tpl.name,
                set: null,
                item: null,
            }));
        }

        if (!runItems || runItems.length === 0) return;


        // Determine default connection to use for side prompts
        const defaultOverrides = resolveSidePromptConnection(profile);
        console.debug(`${MODULE_NAME}: runAfterMemory default overrides api=${defaultOverrides.api} model=${defaultOverrides.model} temp=${defaultOverrides.temperature}`);
        const settings = extension_settings?.STMemoryBooks;
        const refreshEditor = settings?.moduleSettings?.refreshEditor !== false;
        const showNotifications = settings?.moduleSettings?.showNotifications !== false;
        const results = [];

        const maxConcurrent = clampInt(Number(settings?.moduleSettings?.sidePromptsMaxConcurrent ?? 2),1,10);
        const lorebookResolveContext = {};

        if (areStmbJobsEnabled()) {
            ensureSidePromptJobExecutorRegistered();
            let queued = 0;
            const preparedItems = [];
            for (const runItem of runItems) {
                const tpl = runItem.tpl;
                let lore, prepared;
                try {
                    lore = await resolveSidePromptLorebook(tpl, lorebookResolveContext);
                    prepared = await prepareSidePromptRun({
                        tpl,
                        loreData: lore.data,
                        compiledScene,
                        defaultOverrides,
                        fallbackKinds: ['plotpoints', 'scoreboard'],
                        runtimeMacros: runItem.runtimeMacros,
                    });
                } catch (err) {
                    if (!reportSidePromptHistoryConflict(err, runItem.name || tpl.name)) throw err;
                    continue;
                }
                const lbs = getEffectiveLorebookSettingsForTemplate(tpl);
                const { defaults, entryOverrides } = makeUpsertParamsFromLorebook(lbs, runItem.runtimeMacros || {});
                preparedItems.push({
                    tpl,
                    lore,
                    compiledScene,
                    prepared,
                    runtimeMacros: runItem.runtimeMacros,
                    defaults,
                    entryOverrides,
                    displayName: runItem.name || tpl.name,
                    setMeta: runItem.set ? { setKey: runItem.set.key, setName: runItem.set.name, itemId: runItem.item?.id || '' } : null,
                });
            }
            for (let index = 0; index < preparedItems.length; index++) {
                const item = preparedItems[index];
                enqueueStmbJob(buildSidePromptJob({
                    tpl: item.tpl,
                    lore: item.lore,
                    compiledScene,
                    prepared: item.prepared,
                    runtimeMacros: item.runtimeMacros,
                    trigger: 'onAfterMemory',
                    setMeta: item.setMeta,
                    chatRef: options.chatRef || null,
                    chatKey: options.chatKey || null,
                    parentJobId: options.parentJobId || '',
                    parentJobOrder: index + Math.max(0, Number(options.parentJobOrderOffset) || 0),
                }));
                queued++;
            }
            if (queued > 0 && showNotifications) {
                toastr.info(__st_t_tag`Side Prompts after memory queued: ${queued}.`, 'STMemoryBooks');
            }
            return queued;
        }

        // Partition into waves of size maxConcurrent
        const waves = [];
        for (let i = 0; i < runItems.length; i += maxConcurrent) {
            waves.push(runItems.slice(i, i + maxConcurrent));
        }

        for (const wave of waves) {
            throwIfStmbStopped(runEpoch);
            // Run LLMs concurrently for this wave (scene-only prompts)
            const llmPromises = wave.map(async (runItem) => {
                const tpl = runItem.tpl;
                try {
                    const lore = await resolveSidePromptLorebook(tpl, lorebookResolveContext);
                    const prepared = await prepareSidePromptRun({
                        tpl,
                        loreData: lore.data,
                        compiledScene,
                        defaultOverrides,
                        fallbackKinds: ['plotpoints', 'scoreboard'],
                        runtimeMacros: runItem.runtimeMacros,
                    });
                    console.log(`${MODULE_NAME}: SidePrompt attempt`, {
                        trigger: 'onAfterMemory',
                        name: runItem.name || tpl.name,
                        key: tpl.key,
                        api: prepared.conn.api,
                        model: prepared.conn.model,
                    });
                    const text = await runSidePromptAttempt({
                        taskLabel: `SidePrompt:onAfterMemory:${tpl?.key || tpl?.name || 'unknown'}`,
                        finalPrompt: prepared.finalPrompt,
                        conn: prepared.conn,
                        runEpoch,
                    });
                    return {
                        ok: true,
                        runItem,
                        tpl,
                        lore,
                        text,
                        unifiedTitle: prepared.unifiedTitle,
                        sidePromptHistory: prepared.sidePromptHistory,
                        finalPrompt: prepared.finalPrompt,
                        priorContent: prepared.prior,
                        conn: prepared.conn,
                    };
                } catch (e) {
                    if (reportSidePromptHistoryConflict(e, runItem.name || tpl.name)) {
                        return { ok: false, runItem, tpl, error: e, cancelled: false };
                    }
                    if (!isStmbStopError(e)) {
                        console.error(`${MODULE_NAME}: Wave LLM failed for "${tpl.name}":`, e);
                    }
                    return { ok: false, runItem, tpl, error: e, cancelled: isStmbStopError(e) };
                }
            });

            const llmResults = await Promise.all(llmPromises.map(p => p.then(r => ({ ...r, _completedAt: performance.now() }))));
            throwIfStmbStopped(runEpoch);

            // Present previews in order of receipt
            llmResults.sort((a, b) => a._completedAt - b._completedAt);

            // Build batch items from successes (preview-gated, receipt order)
            const itemsByLorebook = new Map();
            for (const r of llmResults) {
                if (!r.ok) {
                    if (r.cancelled) continue;
                    results.push({ name: r.runItem?.name || r.tpl?.name || 'unknown', ok: false, error: r.error });
                    continue;
                }

                let textToSave = r.text;
                let approved = true;

                if (!ensureSidePromptTextNotBlank(textToSave, r.tpl, 'onAfterMemory')) {
                    results.push({ name: r.tpl.name, ok: false, error: new Error('Blank side prompt response') });
                    continue;
                }

                try {
                    throwIfStmbStopped(runEpoch);
                    const previewResult = await resolveSidePromptPreview({
                        tpl: r.tpl,
                        initialText: textToSave,
                        finalPrompt: r.finalPrompt,
                        conn: r.conn,
                        compiledScene,
                        runEpoch,
                        queuePreview: true,
                        unifiedTitle: r.unifiedTitle,
                        retryTaskLabel: `SidePrompt:onAfterMemory:retry:${r.tpl?.key || r.tpl?.name || 'unknown'}`,
                    });
                    approved = previewResult.approved;
                    textToSave = previewResult.text;
                } catch (previewErr) {
                    if (isStmbStopError(previewErr)) return;
                    console.warn(`${MODULE_NAME}: Preview step failed; proceeding without preview`, previewErr);
                }

                if (approved) {
                    if (!ensureSidePromptTextNotBlank(textToSave, r.tpl, 'onAfterMemory')) {
                        results.push({ name: r.tpl.name, ok: false, error: new Error('Blank side prompt response') });
                        continue;
                    }
                    throwIfStmbStopped(runEpoch);
                    const tpl = r.tpl;
                    const lbs = getEffectiveLorebookSettingsForTemplate(tpl);
                    const { defaults, entryOverrides } = makeUpsertParamsFromLorebook(lbs, r.runItem?.runtimeMacros || {});
                    const loreName = r.lore?.name;
                    if (!loreName) {
                        results.push({ name: tpl.name, ok: false, error: new Error('Missing lorebook') });
                        continue;
                    }
                    if (!itemsByLorebook.has(loreName)) {
                        itemsByLorebook.set(loreName, { lore: r.lore, items: [], names: [] });
                    }
                    const group = itemsByLorebook.get(loreName);
                    group.items.push({
                        title: r.unifiedTitle,
                        content: textToSave,
                        defaults,
                        entryOverrides,
                        sidePromptHistory: r.sidePromptHistory,
                        metadataUpdates: {
                            [`STMB_sp_${tpl.key}_lastRunAt`]: new Date().toISOString(),
                        },
                        metadataFactory: createSidePromptRegenerationMetadataFactory(
                            tpl,
                            r.priorContent,
                            compiledScene,
                            r.runItem?.runtimeMacros || {},
                        ),
                    });
                    group.names.push(r.runItem?.name || tpl.name);
                } else {
                    results.push({ name: r.runItem?.name || r.tpl.name, ok: false, error: new Error('User canceled or retry in preview') });
                }
            }

            for (const [loreName, group] of itemsByLorebook.entries()) {
                try {
                    throwIfStmbStopped(runEpoch);
                    // Batch save this wave against the latest state while holding the book lane.
                    await withFreshSidePromptLorebook(loreName, latest =>
                        upsertLorebookEntriesBatch(loreName, latest, group.items, { refreshEditor }));

                    // Only now count successes and toast per-template successes
                    for (const name of group.names) {
                        results.push({ name, ok: true });
                        if (showNotifications) {
                            toastr.success(__st_t_tag`SidePrompt "${name}" updated.`, 'STMemoryBooks');
                        }
                        console.log(`${MODULE_NAME}: SidePrompt success`, {
                            trigger: 'onAfterMemory',
                            name,
                            saved: true,
                        });
                    }
                } catch (saveErr) {
                    if (isStmbStopError(saveErr)) return;
                    console.error(`${MODULE_NAME}: Wave save failed:`, saveErr);
                    toastr.error(translate('Failed to save SidePrompt updates for this wave', 'STMemoryBooks_Toast_FailedToSaveWave'), 'STMemoryBooks');
                    // Mark these as failed since they were not persisted
                    for (const name of group.names) {
                        results.push({ name, ok: false, error: saveErr });
                    }
                }
            }
        }
        // Aggregated notifications for AfterMemory side prompts
        if (showNotifications && results.length > 0) {
            const succeeded = results.filter(r => r.ok).map(r => r.name);
            const failed = results.filter(r => !r.ok).map(r => r.name);
            const okCount = succeeded.length;
            const failCount = failed.length;
            const summarize = (arr) => {
                const maxNames = 5;
                if (arr.length === 0) return '';
                const names = arr.slice(0, maxNames).join(', ');
                const more = arr.length > maxNames ? `, +${arr.length - maxNames} more` : '';
                return `${names}${more}`;
            };
            if (failCount === 0) {
                toastr.info(__st_t_tag`Side Prompts after memory: ${okCount} succeeded. ${summarize(succeeded)}`, 'STMemoryBooks');
            } else {
                toastr.warning(__st_t_tag`Side Prompts after memory: ${okCount} succeeded, ${failCount} failed. ${failCount ? 'Failed: ' + summarize(failed) : ''}`, 'STMemoryBooks');
            }
        }
    } catch (outer) {
        if (isStmbStopError(outer)) return;
        // No lorebook => do nothing
    } finally {
        parentTask.finish();
    }
}



/**
 * Unified manual side prompt runner
 * Usage: /sideprompt "Name" {{macro}}="value" [X-Y]
 */
export async function runSidePrompt(args) {
    const parentTask = createStmbInFlightTask('SidePrompts:manual');
    const runEpoch = parentTask.epoch;
    try {
        const parsed = parseSidePromptCommandInput(args);
        if (parsed.error || !parsed.name) {
            toastr.error(translate('SidePrompt name not provided. Usage: /sideprompt "Name" {{macro}}="value" [X-Y]', 'STMemoryBooks_Toast_SidePromptNameNotProvided'), 'STMemoryBooks');
            return '';
        }
        const { name, range, runtimeMacros } = parsed;

        const tpl = await findTemplateByName(name);
        if (!tpl) {
            toastr.error(translate('SidePrompt template not found. Check name.', 'STMemoryBooks_Toast_SidePromptNotFound'), 'STMemoryBooks');
            return '';
        }
        // Enforce manual gating: only allow /sideprompt if template has the sideprompt command enabled
        const manualEnabled = Array.isArray(tpl?.triggers?.commands) && tpl.triggers.commands.some(c => String(c).toLowerCase() === 'sideprompt');
        if (!manualEnabled) {
            toastr.error(translate('Manual run is disabled for this template. Enable "Allow manual run via /sideprompt" in the template settings.', 'STMemoryBooks_Toast_ManualRunDisabled'), 'STMemoryBooks');
            return '';
        }

        const requiredRuntimeMacros = collectTemplateRuntimeMacros(tpl);
        const missingRuntimeMacros = requiredRuntimeMacros.filter(token => !Object.hasOwn(runtimeMacros, token));
        if (missingRuntimeMacros.length > 0) {
            const usageMacros = requiredRuntimeMacros.map(token => `${token}="value"`).join(' ');
            toastr.error(
                __st_t_tag`SidePrompt "${tpl.name}" requires: ${missingRuntimeMacros.join(', ')}. Usage: /sideprompt "${tpl.name}" ${usageMacros} [X-Y]`,
                'STMemoryBooks',
            );
            return '';
        }

        const lore = await resolveSidePromptLorebook(tpl);

        const currentLast = chat.length - 1;
        if (currentLast < 0) {
            toastr.error(translate('No messages available.', 'STMemoryBooks_Toast_NoMessagesAvailable'), 'STMemoryBooks');
            return '';
        }

        // Compile window
        let compiled = null;
        if (range) {
            const m = String(range).trim().match(/^(\d+)\s*[-–—]\s*(\d+)$/);
            if (!m) {
                toastr.error(translate('Invalid range format. Use X-Y', 'STMemoryBooks_Toast_InvalidRangeFormat'), 'STMemoryBooks');
                return '';
            }
            const start = parseInt(m[1], 10);
            const end = parseInt(m[2], 10);
            if (!(start >= 0 && end >= start && end < chat.length)) {
                toastr.error(translate('Invalid message range for /sideprompt', 'STMemoryBooks_Toast_InvalidMessageRange'), 'STMemoryBooks');
                return '';
            }
            try {
                compiled = await compileRange(start, end);
            } catch (err) {
                toastr.error(translate('Failed to compile the specified range', 'STMemoryBooks_Toast_FailedToCompileRange'), 'STMemoryBooks');
                return '';
            }
        } else {
            // Since-last behavior with cap
            if (!hasShownSidePromptRangeTip) {
                toastr.info(translate('Tip: You can run a specific range with /sideprompt "Name" {{macro}}="value" X-Y (e.g., /sideprompt "Scoreboard" 100-120). Running without a range uses messages since the last checkpoint.', 'STMemoryBooks_Toast_SidePromptRangeTip'), 'STMemoryBooks');
                hasShownSidePromptRangeTip = true;
            }
            const existingForLast = resolveSidePromptHistory(lore.data, getSidePromptHistory(tpl, runtimeMacros, ['scoreboard', 'plotpoints', 'tracker'])).latest;
            const lastMsgId = getSidePromptLastMessageId(tpl, existingForLast);

            const start = Math.max(0, lastMsgId + 1);
            const cap = 200;
            const boundedStart = Math.max(start, currentLast - cap + 1);

            try {
                compiled = await compileRange(boundedStart, currentLast);
            } catch (err) {
                toastr.error(translate('Failed to compile messages for /sideprompt', 'STMemoryBooks_Toast_FailedToCompileMessages'), 'STMemoryBooks');
                return '';
            }
        }
        const defaultOverrides = resolveSidePromptConnection(null);
        const prepared = await prepareSidePromptRun({
            tpl,
            loreData: lore.data,
            compiledScene: compiled,
            defaultOverrides,
            fallbackKinds: ['scoreboard', 'plotpoints', 'tracker'],
            runtimeMacros,
        });

        if (areStmbJobsEnabled()) {
            ensureSidePromptJobExecutorRegistered();
            enqueueStmbJob(buildSidePromptJob({
                tpl,
                lore,
                compiledScene: compiled,
                prepared,
                runtimeMacros,
                trigger: 'manual',
            }));
            toastr.info(__st_t_tag`SidePrompt "${tpl.name}" queued.`, 'STMemoryBooks');
            return '';
        }

        // Call LLM
        let resultText = '';
        try {
            console.log(`${MODULE_NAME}: SidePrompt attempt`, {
                trigger: 'manual',
                name: tpl.name,
                key: tpl.key,
                rangeProvided: !!range,
                api: prepared.conn.api,
                model: prepared.conn.model,
            });
            resultText = await runSidePromptAttempt({
                taskLabel: `SidePrompt:manual:${tpl?.key || tpl?.name || 'unknown'}`,
                finalPrompt: prepared.finalPrompt,
                conn: prepared.conn,
                runEpoch,
            });
            throwIfStmbStopped(runEpoch);
            if (!ensureSidePromptTextNotBlank(resultText, tpl, 'manual')) return '';

            // Preview gating if enabled
            try {
                throwIfStmbStopped(runEpoch);
                const previewResult = await resolveSidePromptPreview({
                    tpl,
                    initialText: resultText,
                    finalPrompt: prepared.finalPrompt,
                    conn: prepared.conn,
                    compiledScene: compiled,
                    runEpoch,
                    unifiedTitle: prepared.unifiedTitle,
                    retryTaskLabel: `SidePrompt:manual:retry:${tpl?.key || tpl?.name || 'unknown'}`,
                });
                if (!previewResult.approved) {
                    toastr.info(__st_t_tag`SidePrompt "${tpl.name}" canceled.`, 'STMemoryBooks');
                    return '';
                }
                resultText = previewResult.text;
            } catch (previewErr) {
                console.warn(`${MODULE_NAME}: Preview step failed; proceeding without preview`, previewErr);
            }
            throwIfStmbStopped(runEpoch);
            if (!ensureSidePromptTextNotBlank(resultText, tpl, 'manual')) return '';
            const lbs = getEffectiveLorebookSettingsForTemplate(tpl);
            const { defaults, entryOverrides } = makeUpsertParamsFromLorebook(lbs, runtimeMacros);
            const endId = compiled?.metadata?.sceneEnd ?? currentLast;
            await withFreshSidePromptLorebook(lore.name, fresh => upsertLorebookEntryByTitle(lore.name, fresh, prepared.unifiedTitle, resultText, {
                defaults,
                entryOverrides,
                sidePromptHistory: prepared.sidePromptHistory,
                metadataUpdates: {
                    [`STMB_sp_${tpl.key}_lastMsgId`]: endId,
                    [`STMB_sp_${tpl.key}_lastRunAt`]: new Date().toISOString(),
                    STMB_tracker_lastMsgId: endId,
                    STMB_tracker_lastRunAt: new Date().toISOString(),
                },
                metadataFactory: createSidePromptRegenerationMetadataFactory(
                    tpl,
                    prepared.prior,
                    compiled,
                    runtimeMacros,
                ),
                refreshEditor: extension_settings?.STMemoryBooks?.moduleSettings?.refreshEditor !== false,
            }));
            console.log(`${MODULE_NAME}: SidePrompt success`, {
                trigger: 'manual',
                name: tpl.name,
                key: tpl.key,
                saved: true,
                contentChars: resultText.length,
            });
            } catch (err) {
                if (isStmbStopError(err)) return '';
                console.error(`${MODULE_NAME}: /sideprompt failed:`, err);
                toastr.error(__st_t_tag`SidePrompt "${tpl.name}" failed: ${err.message}`, 'STMemoryBooks');
                return '';
            }

        toastr.success(__st_t_tag`SidePrompt "${tpl.name}" updated.`, 'STMemoryBooks');
        return '';
    } catch (outer) {
        if (isStmbStopError(outer)) return '';
        reportSidePromptHistoryConflict(outer, 'manual run');
        return '';
    } finally {
        parentTask.finish();
    }
}

/**
 * Manual side prompt set runner.
 * Usage:
 * - /sideprompt-set "Set Name" [X-Y]
 * - /sideprompt-macroset "Set Name" {{macro}}="value" [X-Y]
 */
export async function runSidePromptSet(args, options = {}) {
    const parentTask = createStmbInFlightTask(options?.macroMode ? 'SidePrompts:macroset' : 'SidePrompts:set');
    const runEpoch = parentTask.epoch;
    try {
        const parsed = parseSidePromptCommandInput(args);
        if (parsed.error || !parsed.name) {
            const message = options?.macroMode
                ? translate('SidePrompt macroset guide: Choose a quoted set name, then fill any prompted macros. Usage: /sideprompt-macroset "Name" {{macro}}="value" [X-Y].', 'STMemoryBooks_SidePromptMacroSetGuide')
                : translate('Side prompt set name not provided. Usage: /sideprompt-set "Name" [X-Y]', 'STMemoryBooks_Toast_SidePromptSetNameNotProvided');
            toastr.error(message, 'STMemoryBooks');
            return '';
        }

        const set = await findSetByName(parsed.name);
        if (!set) {
            toastr.error(translate('Side prompt set not found. Check name.', 'STMemoryBooks_Toast_SidePromptSetNotFound'), 'STMemoryBooks');
            return '';
        }

        const resolvedSet = await resolveSetItemsForRun(set.key, parsed.runtimeMacros || {}, { allowUnresolved: false });
        logSkippedSetItems(resolvedSet.skipped, options?.macroMode ? 'macroset' : 'sideprompt-set');
        const missingRuntimeMacros = summarizeMissingSetMacros(resolvedSet.skipped);
        if (missingRuntimeMacros.length > 0) {
            const usageMacros = missingRuntimeMacros.map(token => `${token}="value"`).join(' ');
            const command = options?.macroMode ? 'sideprompt-macroset' : 'sideprompt-macroset';
            toastr.error(
                __st_t_tag`Side prompt set "${set.name}" requires: ${missingRuntimeMacros.join(', ')}. Usage: /${command} "${set.name}" ${usageMacros} [X-Y]`,
                'STMemoryBooks',
            );
            return '';
        }

        const runItems = resolvedSet.runnable || [];
        if (runItems.length === 0) {
            toastr.warning(translate('No runnable side prompts were found in this set.', 'STMemoryBooks_Toast_NoRunnableSidePromptsInSet'), 'STMemoryBooks');
            return '';
        }

        const currentLast = chat.length - 1;
        if (currentLast < 0) {
            toastr.error(translate('No messages available.', 'STMemoryBooks_Toast_NoMessagesAvailable'), 'STMemoryBooks');
            return '';
        }

        let compiled = null;
        const loreByItemId = new Map();
        const conflictedItemIds = new Set();
        if (parsed.range) {
            const range = parseManualRange(parsed.range);
            if (range?.error === 'format') {
                toastr.error(translate('Invalid range format. Use X-Y', 'STMemoryBooks_Toast_InvalidRangeFormat'), 'STMemoryBooks');
                return '';
            }
            if (range?.error === 'bounds') {
                toastr.error(translate('Invalid message range for /sideprompt-set', 'STMemoryBooks_Toast_InvalidSetMessageRange'), 'STMemoryBooks');
                return '';
            }
            try {
                compiled = await compileRange(range.start, range.end);
            } catch (err) {
                toastr.error(translate('Failed to compile the specified range', 'STMemoryBooks_Toast_FailedToCompileRange'), 'STMemoryBooks');
                return '';
            }
        } else {
            if (!hasShownSidePromptRangeTip) {
                toastr.info(translate('Tip: You can run a specific range with /sideprompt-set "Name" X-Y. Running without a range uses messages since the last checkpoint.', 'STMemoryBooks_Toast_SidePromptSetRangeTip'), 'STMemoryBooks');
                hasShownSidePromptRangeTip = true;
            }

            let earliestLastMsgId = null;
            for (const runItem of runItems) {
                let lore;
                try {
                    lore = await resolveSidePromptLorebook(runItem.tpl);
                    loreByItemId.set(runItem.item.id, lore);
                } catch (err) {
                    console.warn(`${MODULE_NAME}: Unable to resolve lorebook for side prompt set item "${runItem.name}":`, err);
                    continue;
                }
                let existing;
                try {
                    existing = resolveSidePromptHistory(lore.data, getSidePromptHistory(runItem.tpl, runItem.runtimeMacros, ['scoreboard', 'plotpoints', 'tracker'])).latest;
                } catch (err) {
                    if (!reportSidePromptHistoryConflict(err, runItem.name)) throw err;
                    conflictedItemIds.add(runItem.item.id);
                    continue;
                }
                const lastMsgId = getSidePromptLastMessageId(runItem.tpl, existing);
                earliestLastMsgId = earliestLastMsgId === null ? lastMsgId : Math.min(earliestLastMsgId, lastMsgId);
            }

            const start = Math.max(0, (earliestLastMsgId ?? getHighestProcessedMessageBaseline()) + 1);
            const cap = 200;
            const boundedStart = Math.max(start, currentLast - cap + 1);
            try {
                compiled = await compileRange(boundedStart, currentLast);
            } catch (err) {
                toastr.error(translate('Failed to compile messages for /sideprompt-set', 'STMemoryBooks_Toast_FailedToCompileSetMessages'), 'STMemoryBooks');
                return '';
            }
        }

        const defaultOverrides = resolveSidePromptConnection(null);
        const refreshEditor = extension_settings?.STMemoryBooks?.moduleSettings?.refreshEditor !== false;
        const showNotifications = extension_settings?.STMemoryBooks?.moduleSettings?.showNotifications !== false;
        let okCount = 0;
        let failCount = 0;

        if (areStmbJobsEnabled()) {
            ensureSidePromptJobExecutorRegistered();
            let queued = 0;
            for (const runItem of runItems) {
                if (conflictedItemIds.has(runItem.item.id)) continue;
                const tpl = runItem.tpl;
                let lore = loreByItemId.get(runItem.item.id);
                try {
                    if (!lore) {
                        lore = await resolveSidePromptLorebook(tpl);
                    }
                    const prepared = await prepareSidePromptRun({
                        tpl,
                        loreData: lore.data,
                        compiledScene: compiled,
                        defaultOverrides,
                        fallbackKinds: ['scoreboard', 'plotpoints', 'tracker'],
                        runtimeMacros: runItem.runtimeMacros,
                    });
                    enqueueStmbJob(buildSidePromptJob({
                        tpl,
                        lore,
                        compiledScene: compiled,
                        prepared,
                        runtimeMacros: runItem.runtimeMacros,
                        trigger: options?.macroMode ? 'macroset' : 'sideprompt-set',
                        setMeta: { setKey: set.key, setName: set.name, itemId: runItem.item?.id || '' },
                    }));
                    queued++;
                } catch (err) {
                    failCount++;
                    if (reportSidePromptHistoryConflict(err, runItem.name)) continue;
                    console.error(`${MODULE_NAME}: side prompt set item queueing failed:`, err);
                    toastr.error(__st_t_tag`SidePrompt "${runItem.name}" failed: ${err.message}`, 'STMemoryBooks');
                }
            }
            if (queued > 0 && showNotifications) {
                toastr.info(__st_t_tag`Side prompt set "${set.name}" queued: ${queued}.`, 'STMemoryBooks');
            }
            return '';
        }

        for (const runItem of runItems) {
            if (conflictedItemIds.has(runItem.item.id)) continue;
            const tpl = runItem.tpl;
            let lore = loreByItemId.get(runItem.item.id);
            try {
                throwIfStmbStopped(runEpoch);
                if (!lore) {
                    lore = await resolveSidePromptLorebook(tpl);
                }
                const prepared = await prepareSidePromptRun({
                    tpl,
                    loreData: lore.data,
                    compiledScene: compiled,
                    defaultOverrides,
                    fallbackKinds: ['scoreboard', 'plotpoints', 'tracker'],
                    runtimeMacros: runItem.runtimeMacros,
                });

                console.log(`${MODULE_NAME}: SidePrompt attempt`, {
                    trigger: options?.macroMode ? 'macroset' : 'sideprompt-set',
                    set: set.name,
                    name: runItem.name,
                    key: tpl.key,
                    rangeProvided: !!parsed.range,
                    api: prepared.conn.api,
                    model: prepared.conn.model,
                });

                let resultText = await runSidePromptAttempt({
                    taskLabel: `SidePrompt:set:${set.key}:${tpl?.key || tpl?.name || 'unknown'}`,
                    finalPrompt: prepared.finalPrompt,
                    conn: prepared.conn,
                    runEpoch,
                });
                throwIfStmbStopped(runEpoch);
                if (!ensureSidePromptTextNotBlank(resultText, tpl, options?.macroMode ? 'macroset' : 'sideprompt-set')) {
                    failCount++;
                    continue;
                }

                const previewResult = await resolveSidePromptPreview({
                    tpl,
                    initialText: resultText,
                    finalPrompt: prepared.finalPrompt,
                    conn: prepared.conn,
                    compiledScene: compiled,
                    runEpoch,
                    unifiedTitle: prepared.unifiedTitle,
                    retryTaskLabel: `SidePrompt:set:retry:${set.key}:${tpl?.key || tpl?.name || 'unknown'}`,
                });
                if (!previewResult.approved) {
                    failCount++;
                    continue;
                }
                resultText = previewResult.text;
                if (!ensureSidePromptTextNotBlank(resultText, tpl, options?.macroMode ? 'macroset' : 'sideprompt-set')) {
                    failCount++;
                    continue;
                }

                const lbs = getEffectiveLorebookSettingsForTemplate(tpl);
                const { defaults, entryOverrides } = makeUpsertParamsFromLorebook(lbs, runItem.runtimeMacros);
                const endId = compiled?.metadata?.sceneEnd ?? currentLast;
                await withFreshSidePromptLorebook(lore.name, fresh => upsertLorebookEntryByTitle(lore.name, fresh, prepared.unifiedTitle, resultText, {
                    defaults,
                    entryOverrides,
                    sidePromptHistory: prepared.sidePromptHistory,
                    metadataUpdates: {
                        [`STMB_sp_${tpl.key}_lastMsgId`]: endId,
                        [`STMB_sp_${tpl.key}_lastRunAt`]: new Date().toISOString(),
                        STMB_tracker_lastMsgId: endId,
                        STMB_tracker_lastRunAt: new Date().toISOString(),
                    },
                    metadataFactory: createSidePromptRegenerationMetadataFactory(
                        tpl,
                        prepared.prior,
                        compiled,
                        runItem.runtimeMacros,
                    ),
                    refreshEditor,
                }));
                okCount++;
                if (showNotifications) {
                    toastr.success(__st_t_tag`SidePrompt "${runItem.name}" updated.`, 'STMemoryBooks');
                }
            } catch (err) {
                if (isStmbStopError(err)) return '';
                failCount++;
                if (reportSidePromptHistoryConflict(err, runItem.name)) continue;
                console.error(`${MODULE_NAME}: side prompt set item failed:`, err);
                toastr.error(__st_t_tag`SidePrompt "${runItem.name}" failed: ${err.message}`, 'STMemoryBooks');
            }
        }

        if (showNotifications) {
            if (failCount === 0) {
                toastr.info(__st_t_tag`Side prompt set "${set.name}" complete: ${okCount} succeeded.`, 'STMemoryBooks');
            } else {
                toastr.warning(__st_t_tag`Side prompt set "${set.name}" complete: ${okCount} succeeded, ${failCount} failed.`, 'STMemoryBooks');
            }
        }

        return '';
    } catch (outer) {
        if (isStmbStopError(outer)) return '';
        console.error(`${MODULE_NAME}: /sideprompt-set failed:`, outer);
        return '';
    } finally {
        parentTask.finish();
    }
}
