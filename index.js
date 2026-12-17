// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import { MEMORY_REMINDER_DEFAULTS, normalizeReminderInterval, createMemoryReminderController } from './memoryReminders.js';

import {
  eventSource,
  event_types,
  chat,
  chat_metadata,
  getCurrentChatId,
  getRequestHeaders,
  saveMetadata,
  saveChatDebounced,
  saveSettingsDebounced,
  characters,
  this_chid,
  streamingProcessor,
  settings as st_settings,
} from "../../../../script.js";
import { advancedPromptOrderButton, bindPromptBlockOrderButton } from './promptBlockOrderPopup.js';
import { Popup, POPUP_TYPE, POPUP_RESULT } from "../../../popup.js";
import {
  extension_settings,
  getContext,
} from "../../../extensions.js";
import { SlashCommandParser } from "../../../slash-commands/SlashCommandParser.js";
import { SlashCommand } from "../../../slash-commands/SlashCommand.js";
import { SlashCommandEnumValue } from "../../../slash-commands/SlashCommandEnumValue.js";
import {
  ARGUMENT_TYPE,
  SlashCommandArgument,
  SlashCommandNamedArgument,
} from "../../../slash-commands/SlashCommandArgument.js";
import { executeSlashCommands } from "../../../slash-commands.js";
import {
  METADATA_KEY,
  world_names,
  worldInfoCache,
  loadWorldInfo,
  saveWorldInfo,
  updateWorldInfoList,
  reloadEditor,
} from "../../../world-info.js";
import { lodash, Handlebars, DOMPurify } from "../../../../lib.js";
import { escapeHtml, getStringHash } from "../../../utils.js";
import {
  compileScene,
  createSceneRequest,
  validateCompiledScene,
  getSceneStats,
} from "./chatcompile.js";
import { createMemory, parseAIJsonResponse } from "./stmemory.js";
import {
  addMemoryToLorebook,
  DEFAULT_LOREBOOK_ENTRY_SETTINGS,
  getDefaultTitleFormats,
  getAutoHideRanges,
  identifyMemoryEntries,
  getRangeFromMemoryEntry,
  generateEntryTitleAtNumber,
  normalizeLorebookEntrySettings,
} from "./addlore.js";
import { autoCreateLorebook } from "./autocreate.js";
import {
  createBranchLorebookController, getGroupChatMetadata, hasCompletedChildRollback,
} from "./branchLorebooks.js";
import {
  initializePendingProgress, progressChatLoaded, captureProgressSource, buildProgressOrigin,
  guardPendingProgress, hasPendingProgress, invalidatePendingProgress, showPendingProgress, pendingProgressLabel,
  readChat as readStoredChat,
} from "./stmbProgress.js";
import {
  handleAutoSummaryMessageReceived,
  clearAutoSummaryState,
  retryAutoSummaryAfterJobIdle,
} from "./autosummary.js";
import {
  editProfile,
  newProfile,
  deleteProfile,
  exportProfiles,
  importProfiles,
  validateAndFixProfiles,
} from "./profileManager.js";
import {
  getSceneMarkers,
  setSceneRange,
  clearScene,
  updateAllButtonStates,
  updateNewMessageButtonStates,
  validateSceneMarkers,
  handleMessageDeletion,
  createSceneButtons,
  getSceneData,
  updateSceneStateCache,
  getCurrentSceneState,
  saveMetadataForCurrentContext,
  getHighestMemoryProcessed
} from "./sceneManager.js";
import {
  automaticMemoriesSettingsTemplate,
  generalSettingsTemplate,
  settingsTemplate,
} from "./templates.js";
import {
  showConfirmationPopup,
  fetchPreviousSummaries,
  showMemoryPreviewPopup,
  showConsolidationPreviewPopup,
  showRegenerationReviewPopup,
  closeActiveMemoryPreviewPopups,
} from "./confirmationPopup.js";
import {
  getDefaultPrompt,
  deepClone,
  getUIModelSettings,
  getCurrentApiInfo,
  SELECTORS,
  getCurrentMemoryBooksContext,
  getCurrentGroupLorebookMembers,
  getCurrentManualLorebookResolution,
  getEffectiveLorebookName,
  showLorebookSelectionPopup,
  readIntInput,
  clampInt,
  createStmbInFlightTask,
  stmbStopAllInFlight,
  getStmbInFlightCount,
  isStmbStopError,
  markStmbPopup,
  throwIfStmbStopped,
  withGoBackButton,
} from "./utils.js";
import { CONSOLIDATION_PROFILE_KEY, resolveProfileIndex, getChatProfileSelection, setChatProfileSelection } from "./profileSelection.js";
import * as SummaryPromptManager from "./summaryPromptManager.js";
import {
  CONSOLIDATION_REGENERATION_PRESET_KEY,
  GROUP_CHAT_CONSOLIDATION_PRESET_KEY,
  MEMORY_TIER_CACHE_REFRESH_EVENT,
  MEMORY_GENERATION,
  PROGRESS_TIMEOUT_MS,
  SCENE_MANAGEMENT,
  UI_SETTINGS,
} from "./constants.js";
import {
  buildConsolidationWorkItemOptions,
  hasGroupAndCharacterConsolidationTopology,
} from "./consolidationWorkItemPolicy.js";
import { getGroupParticipantConfirmationPolicy } from "./groupParticipantPolicy.js";
import {
  evaluateTrackers,
  generateSidePromptFromSnapshot,
  isSidePromptEntryTitle,
  prepareSidePromptRegenerationRun,
  runAfterMemory,
  runSidePrompt,
  runSidePromptSet,
} from "./sidePrompts.js";
import {
  hideFloatingClipButton,
  initializeFloatingClipButton,
  refreshFloatingClipButtonSetting,
  showStmbEntryReviewPopup,
  showTopicalClipPopup,
} from "./clipManager.js";
import {
  DEFAULT_COMPACTION_PROMPT_TEMPLATE,
  DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE,
} from "./clipPromptDefaults.js";
import { showSidePromptsPopup } from "./sidePromptsPopup.js";
import {
  buildQueuedMemoryAssistanceJobs,
  executeQueuedMemoryAssistanceJob,
  runClipReviewAfterMemory,
  runMemoryAssistanceCommand,
  showClipReviewSuggestionsPopup,
} from "./clipReview.js";
import { CLIP_REVIEW_METADATA_KEY, normalizeMemoryAssistanceMode } from "./clipReviewPolicy.js";
import { collectSetRuntimeMacros, listSets, listTemplates } from "./sidePromptsManager.js";
import {
  normalizeDefaultSidePromptSetKeys,
  normalizeSidePromptSetKey,
} from "./sidePromptSetDefaults.js";
import {
  CONTEXT_NONE_KEY,
  getContextSetting,
  migrateProfileAdditionalContext,
  resolveContextSettingEntries,
  resolveContextSettingEntriesFromRefs,
} from "./contextSettingsManager.js";
import {
  clearChatContextSettingKey,
  getChatContextSettingKey,
  hasValidChatContextSettingSelection,
  maybePromptForMigratedContextSetting,
  showContextSettingsPopup,
} from "./contextSettingsPopup.js";
import {
  runSummaryAnalysisSequential,
  snapshotConsolidationProfile,
  formatSummaryTitle,
  parseSummaryJsonResponse,
} from "./arcanalysis.js";
import {
  commitSummaryEntriesRecoverable as commitSummaryEntries,
  dismissConsolidationCheckpoint,
  getConsolidationCheckpoint,
  getUnfinishedConsolidationCheckpoints,
  markConsolidationPostEffectsDone,
  resumeConsolidationCheckpointById,
} from "./consolidationRecovery.js";
import * as ArcPrompts from "./arcAnalysisPromptManager.js";
import {
  MIN_SUMMARY_CHILDREN,
  STMB_SUMMARY_TIERS,
  getDefaultSummaryMinChildren,
  getDefaultSummaryTitleFormat,
  getEntrySummaryTier,
  getSourceTierForTarget,
  getSummaryTierLabel,
  isEligibleSummarySourceEntry,
  migrateLorebookSummarySchema,
  normalizeSummaryMinChildren,
} from "./summaryTiers.js";
import {
  applyRegenerationReplacement,
  buildRegenerationIndexes,
  fingerprintRegenerationEntry,
  fingerprintRegenerationValue,
  buildConsolidationRegenerationOptions,
  focusRegenerationSetting,
  getEntryByUid,
  getRegenerationEligibility,
  hasLinkedManualGroupMetadata,
  isCanonicalLinkedGroupMemory,
  isLinkedManualGroupEntry,
  isRegenerationSourceChatCurrent,
  preflightRegenerationVisibility,
  SIDE_PROMPT_REGENERATION_METADATA_KEY,
  selectPreviousMemoryContext,
} from "./memoryRegeneration.js";
import {
  refreshMemoryTierMacroCache,
  registerMemoryTierMacros,
  updateMemoryTierMacroCache,
} from "./memoryTierMacros.js";
import { summaryPromptsTableTemplate } from "./templatesSummaryPrompts.js";
import { getPopupSort, mountTableSort, mountListSort, createViewSort } from "./viewSort.js";
import {
  t as __st_t_tag,
  translate,
  applyLocale,
  addLocaleData,
  getCurrentLocale,
} from "../../../i18n.js";
import { localeData, loadLocaleJson } from "./locales.js";
import { tr } from "./i18nHelpers.js";
import { validateLorebookRequirement } from "./lorebookValidation.js";
import { getRegexScripts } from "../../../extensions/regex/engine.js";
import {
  areStmbJobsEnabled,
  awaitStmbJobApproval,
  cancelAllStmbJobs,
  cancelStmbJobsForChat,
  enqueueStmbJob,
  getCurrentStmbChatRef,
  getStmbChatKey,
  hasActiveStmbJobs,
  initStmbJobsIfTopInfoBarEnabled,
  registerStmbJobExecutor,
  subscribeToStmbJobs,
  updateHighestMemoryProcessedForChatRef,
  withStmbWriteLane,
} from "./stmbJobs.js";
import {
  ROLLBACK_SCOPE_AFFECTED,
  ROLLBACK_SCOPE_FULL,
  applyLorebookRollback,
  applySidePromptRestoration,
  reconcileSidePromptHistoryStates,
  collectConsolidationRollbackPlan,
  collectRollbackMemories,
  computeRollbackCheckpoint,
  getChildRollbackUnhideRanges,
  getDeletedMessageRollbackUnhideRanges,
  fingerprintChildRollbackBook,
  fingerprintRollbackChatPrefix,
  getRollbackChatPrefixIdentity,
  hasRollbackCanonicalEntries,
  isRollbackBaseMemory,
  createMessageDeletionTracker,
  fingerprintRollbackEntry,
  planSidePromptRestorations,
  orderLinkedRollbackWrites,
  validateAndExpandLinkedRollbackSelections,
} from "./memoryRollback.js";
import {
  buildSidePromptMacroSuggestion,
  collectTemplateRuntimeMacros,
  formatQuotedSidePromptName,
  parseSidePromptCommandInput,
} from "./sidePromptMacros.js";
import {
  applyStloCharacterFilters,
  collectStloCharacterFilterTargets,
} from "./stloCharacterFilters.js";
import {
  buildManualGroupRoleMetadata,
  filterManualGroupEntriesForRole,
  getEntrySourceCanonicalNumbers,
  getManualGroupSpeakerLorebook,
} from "./manualGroupLorebookPolicy.js";
import {
  ensureCharacterMemoryBookLocks,
  getCharacterMemoryBookLock,
  getCharacterMemoryBookLockStatus,
  moveCharacterMemoryBookLock,
  refreshCharacterMemoryBookLockName,
  removeCharacterMemoryBookLock,
  resolveManualGroupCharacterBindings,
  setCharacterMemoryBookLock,
} from "./characterMemoryBookLocks.js";
import {
  buildNarratorCopyTargets,
  createNarratorMember,
  ensureNarratorConfig,
  getNarratorCastFromMessage,
  getNarratorParticipantNames,
  getNarratorSceneParticipants,
  mergeNarratorLorebookEntries,
  setNarratorActiveCast,
  setNarratorMemberLorebook,
  setNarratorMemberName,
  stampNarratorCast,
  validateNarratorBindings,
} from "./narratorMode.js";
import { createNarratorGenerationState } from "./narratorGenerationState.js";
import "../../../../lib/select2.min.js";
import { applyGroupMemoryPolicy, getGroupMemoryProfile, isCharacterAwarenessDisabled } from "./groupChatPolicy.js";
import { setGroupSettingDisabled } from "./groupChatSettingsUi.js";

const summaryPromptViewSort = createViewSort();
const consolidationPromptViewSort = createViewSort();

/**
 * Async effective prompt that respects Summary Prompt Manager overrides
 */
async function getEffectivePromptAsync(profile, targetKind = "") {
  try {
    const normalizedTarget = String(targetKind || profile?.stmbPromptTarget || "").trim().toLowerCase();
    if (profile?.useGroupSpecificPrompts && normalizedTarget) {
      if (normalizedTarget === "group") {
        if (typeof profile.groupPrompt === "string" && profile.groupPrompt.trim()) {
          return profile.groupPrompt;
        }
        return await SummaryPromptManager.getPrompt(profile.groupPreset || "group");
      }
      if (normalizedTarget === "character" || normalizedTarget === "char") {
        if (typeof profile.characterPrompt === "string" && profile.characterPrompt.trim()) {
          return profile.characterPrompt;
        }
        return await SummaryPromptManager.getPrompt(profile.characterPreset || "char");
      }
    }
    if (profile?.prompt && String(profile.prompt).trim()) {
      return profile.prompt;
    }
    if (profile?.preset) {
      return await SummaryPromptManager.getPrompt(profile.preset);
    }
  } catch (e) {
    console.warn(
      translate(
        "STMemoryBooks: getEffectivePromptAsync fallback due to error:",
        "index.warn.getEffectivePromptAsync",
      ),
      e,
    );
  }
  return getDefaultPrompt();
}

function getChatProfileIndex(settings) {
  return resolveProfileIndex(settings, getSceneMarkers());
}

async function snapshotProfilePrompts(profile, context = getCurrentMemoryBooksContext()) {
  const snapshot = deepClone(profile ? getGroupMemoryProfile(profile, {}, context) : null);
  if (!snapshot) return snapshot;

  if (snapshot.useGroupSpecificPrompts) {
    snapshot.groupPrompt = await getEffectivePromptAsync(snapshot, "group");
    snapshot.characterPrompt = await getEffectivePromptAsync(snapshot, "character");
    delete snapshot.prompt;
  } else {
    snapshot.prompt = await getEffectivePromptAsync(snapshot);
  }

  return snapshot;
}

async function handleHighestMemoryProcessedCommand() {
  // Return string so it works well as a value in STscript/closures
  return String(getHighestMemoryProcessed());
}

async function handleSetHighestMemoryProcessedCommand(namedArgs, unnamedArgs) {
  const raw = String(unnamedArgs || "").trim();

  if (!raw) {
    toastr.error(
      translate(
        "Missing argument. Use: /stmb-set-highest <N|none>",
        "STMemoryBooks_SetHighest_MissingArg",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  const stmbData = getSceneMarkers() || {};
  const lastIndex = chat.length - 1;

  if (raw.toLowerCase() === "none") {
    invalidatePendingProgress();
    delete stmbData.highestMemoryProcessed;
    delete stmbData.highestMemoryProcessedManuallySet;
    saveMetadataForCurrentContext();
    await refreshPopupContent();
    refreshMemoryBoundaryUi();
    toastr.success(
      translate(
        "Last processed message cleared (no memories processed).",
        "STMemoryBooks_SetHighest_Cleared",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  const parsed = parseInt(raw, 10);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    toastr.error(
      translate(
        "Invalid argument. Use: /stmb-set-highest <N|none>",
        "STMemoryBooks_SetHighest_InvalidArg",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  if (lastIndex < 0) {
    toastr.error(
      translate(
        "There are no messages in this chat yet.",
        "STMemoryBooks_SetHighest_NoMessages",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  if (parsed < 0) {
    toastr.error(
      tr(
        "STMemoryBooks_SetHighest_OutOfRange",
        "Message IDs out of range. Valid range: 0-{{max}}",
        { max: lastIndex },
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  const clamped = clampInt(parsed, 0, lastIndex);
  if (clamped !== parsed) {
    toastr.info(
      tr(
        "STMemoryBooks_SetHighest_Clamped",
        "Highest message is {{max}}, so last message processed has been set to {{max}}.",
        { max: lastIndex },
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
  }

  invalidatePendingProgress();
  stmbData.highestMemoryProcessed = clamped;
  stmbData.highestMemoryProcessedManuallySet = true;
  saveMetadataForCurrentContext();
  await refreshPopupContent();
  refreshMemoryBoundaryUi();

  toastr.success(
    tr(
      "STMemoryBooks_SetHighest_SetTo",
      "Last processed message manually set to #{{value}}.",
      { value: clamped },
    ),
    translate("STMemoryBooks", "index.toast.title"),
  );

  return "";
}

/**
 * Check if memory is currently being processed
 * @returns {boolean} True if memory creation is in progress
 */
export function isMemoryProcessing() {
  return isProcessingMemory || hasActiveStmbJobs(getStmbChatKey());
}

export { currentProfile };

const MODULE_NAME = "STMemoryBooks";
const AI_REFERENCE_MANUAL_LOCALES = new Map([
  ["de", "de-de"],
  ["es", "es-es"],
  ["fr", "fr-fr"],
  ["id", "id-id"],
  ["ja", "ja-jp"],
  ["ko", "ko-kr"],
  ["ms", "ms-my"],
  ["pt", "pt-br"],
  ["ru", "ru-ru"],
  ["zh", "zh-cn"],
  ["zh-cn", "zh-cn"],
  ["zh-hans", "zh-cn"],
  ["zh-tw", "zh-tw"],
  ["zh-hant", "zh-tw"],
]);

function getAIReferenceManualLocale(locale = getCurrentLocale?.()) {
  const normalizedLocale = String(locale || "en")
    .trim()
    .replaceAll("_", "-")
    .toLowerCase();
  return AI_REFERENCE_MANUAL_LOCALES.get(normalizedLocale)
    ?? AI_REFERENCE_MANUAL_LOCALES.get(normalizedLocale.split("-")[0])
    ?? "en";
}

function getAIReferenceManualData() {
  const locale = getAIReferenceManualLocale();
  const filename = `Memory_Books_AI_Reference_Manual_${locale}.md`;
  return {
    filename,
    url: new URL(`./userguides/${filename}`, import.meta.url).href,
  };
}

let hasBeenInitialized = false;
let branchLorebookController = null;
const deferredQueuedAutoHideRanges = new Map();
let autoSummaryJobRetryInFlight = false;

// Supported Chat Completion sources
const SUPPORTED_COMPLETION_SOURCES = [
  "openai",
  "claude",
  "openrouter",
  "ai21",
  "makersuite",
  "vertexai",
  "mistralai",
  "custom",
  "cohere",
  "perplexity",
  "groq",
  "chutes",
  "electronhub",
  "nanogpt",
  "deepseek",
  "aimlapi",
  "xai",
  "pollinations",
  "moonshot",
  "fireworks",
  "cometapi",
  "azure_openai",
  "zai",
  "siliconflow",
];

const DEFAULT_MAX_TOKENS = 4000;
const DEFAULT_TITLE_FORMAT = "[000] - {{title}}";
const STLO_EXTENSION_KEYS = new Set([
  "sillytavern-lorebookordering",
  "lorebookordering",
  "st-lorebookordering",
  "stlo",
]);
const MEMORY_BOUNDARY_MODES = Object.freeze({
  OFF: "",
  DIVIDER: "divider",
  BUTTON: "button",
  BOTH: "both",
});
const MEMORY_BOUNDARY_MODE_VALUES = new Set(Object.values(MEMORY_BOUNDARY_MODES));
const DEFAULT_MEMORY_BOUNDARY_MODE = MEMORY_BOUNDARY_MODES.BOTH;
const MEMORY_BOUNDARY_BUTTON_SIZE = 36;
const MEMORY_BOUNDARY_BUTTON_MARGIN = 12;
const MEMORY_BOUNDARY_BUTTON_DEFAULT_BOTTOM = 112;
const MEMORY_BOUNDARY_BUTTON_DEFAULT_RIGHT = 18;

const defaultSettings = {
  moduleSettings: {
    alwaysUseDefault: true,
    showMemoryPreviews: false,
    showConsolidationPreviews: false,
    showNotifications: true,
    showFloatingClipButton: true,
    memoryBoundaryMode: DEFAULT_MEMORY_BOUNDARY_MODE,
    memoryBoundaryButtonPosition: null,
    narratorCastDrawerPosition: null,
    narratorCastDrawerCollapsed: true,
    unhideBeforeMemory: false,
    topicalClipIncludeHiddenMessages: false,
    refreshEditor: true,
    maxTokens: DEFAULT_MAX_TOKENS,
    tokenWarningThreshold: 50000,
    defaultMemoryCount: 0,
    autoClearSceneAfterMemory: false,
    manualModeEnabled: false,
    allowSceneOverlap: false,
    autoHideMode: "all",
    unhiddenEntriesCount: 2,
    ...MEMORY_REMINDER_DEFAULTS,
    autoSummaryEnabled: false,
    autoSummaryInterval: 50,
    autoSummaryTriggerMode: 'messages',
    autoSummaryTokenThreshold: 4000,
    autoSummaryBuffer: 2,
    autoConsolidationPromptEnabled: false,
    autoConsolidationTargetTiers: [1],
    autoCreateLorebook: false,
    copyMemoryBooksOnBranch: true,
    autoAcceptGroupParticipants: false,
    characterAwareMemories: true,
    useSeparateGroupSidePrompts: true,
    autoRollbackEnabled: false,
    autoRollbackApplyToBranches: false,
    autoRollbackUpdateLastProcessed: true,
    autoRollbackDeleteLastMemory: true,
    autoRollbackRestorePreviousSidePrompts: true,
    lorebookNameTemplate: "LTM - {{char}} - {{chat}}",
    compactionPromptTemplate: "",
    topicalClipPromptTemplate: "",
    combineClipsPromptTemplate: "",
    topicalClipFormat: "",
    combinedClipFormat: "",
    topicalClipEntrySettings: { enabled: false, position: 0, outletName: "", orderMode: "auto", orderValue: 100, reverseStart: 9999 },
    memoryAssistanceMode: "off",
    compactionProfileIndex: 0,
    useRegex: false,
    selectedRegexOutgoing: [],
    selectedRegexIncoming: [],
    defaultSoloSidePromptSetKey: "",
    defaultGroupSidePromptSetKey: "",
    sidePromptVersioningEnabled: false,
    // Arc creation ordering (applies to newly created arcs)
    arcOrderMode: "auto",
    arcOrderValue: 100,
    arcReverseStart: 9999,
    summaryOrderMode: "auto",
    summaryOrderValue: 100,
    summaryReverseStart: 9999,
    summaryEntrySettings: {
      ...DEFAULT_LOREBOOK_ENTRY_SETTINGS,
    },
    summaryTierMinimums: {
      1: 5,
      2: 5,
      3: 5,
      4: 5,
      5: 5,
      6: 5,
    },
  },
  characterMemoryBookLocks: {},
  titleFormat: DEFAULT_TITLE_FORMAT,
  profiles: [], // Will be populated dynamically with current ST settings
  defaultProfile: 0,
  migrationVersion: 4,
};

async function readBranchStorageJson(url, body = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROGRESS_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST", headers: getRequestHeaders(), cache: "no-cache",
      body: JSON.stringify(body), signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Branch storage read failed: ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function isLegacyBranchGroup(group) {
  return !!group && (Object.hasOwn(group, "chat_metadata") || Object.hasOwn(group, "past_metadata"));
}

function getCurrentBranchGroup(ref = getCurrentStmbChatRef()) {
  const groups = getContext()?.groups;
  return ref.type === "group" && Array.isArray(groups)
    ? groups.find(group => String(group?.id) === ref.groupId)
    : null;
}

async function loadStoredBranchChatRecord(chatId) {
  const ref = getCurrentStmbChatRef();
  if (ref.type === "group") {
    // 1.14.0 keeps group chat metadata in the group file. Newer hosts
    // store it in the chat header after migrating the group file.
    const groups = await readBranchStorageJson("/api/groups/all");
    const group = Array.isArray(groups) && groups.find(item => String(item?.id) === ref.groupId);
    if (!group) return null;
    if (isLegacyBranchGroup(group)) {
      return { metadata: getGroupChatMetadata(groups, ref.groupId, chatId), group };
    }
  } else if (!ref.avatarUrl) {
    return null;
  }
  const records = await readStoredChat({ ...ref, fileName: chatId, chatId });
  return { metadata: Array.isArray(records) ? records[0]?.chat_metadata : null };
}

function getComparableLegacyGroup(group) {
  // SillyTavern 1.14 saves the whole group. Keep the active chat and its
  // past_metadata entry separate, excluding only computed listing stats.
  const {
    date_added, create_date, date_last_chat, chat_size, ...record
  } = group;
  // Mirror the host's normalization when loading a group.
  if (typeof record.id === "number") record.id = String(record.id);
  if (typeof record.chat_id === "number") record.chat_id = String(record.chat_id);
  if (Array.isArray(record.chats)) record.chats = record.chats.map(String);
  record.disabled_members ??= [];
  record.past_metadata ??= {};
  record.chat_metadata ??= {};
  // The scene and manual-group readers fill in defaults on a shared nested object.
  const markers = record.chat_metadata.STMemoryBooks;
  if (markers && typeof markers === "object" && !Array.isArray(markers)) {
    const memberBindings = markers.manualCharacterLorebooks;
    record.chat_metadata = {
      ...record.chat_metadata,
      STMemoryBooks: {
        sceneStart: null,
        sceneEnd: null,
        ...markers,
        manualCharacterLorebooks: memberBindings && typeof memberBindings === "object" && !Array.isArray(memberBindings)
          ? memberBindings
          : {},
      },
    };
  }
  return record;
}

function canSaveBranchBindings(parent) {
  const ref = getCurrentStmbChatRef();
  if (ref.type !== "group") return true;
  const group = getCurrentBranchGroup(ref);
  if (!group) return false;
  if (!isLegacyBranchGroup(group)) return true;
  const storedGroup = parent?.group;
  return !!ref.chatId && String(group.chat_id) === ref.chatId
    && !!storedGroup && String(storedGroup.id) === ref.groupId
    && fingerprintRegenerationValue(getComparableLegacyGroup(group))
      === fingerprintRegenerationValue(getComparableLegacyGroup(storedGroup));
}

async function readBranchSourceBook(name, previousStored = null) {
  const unconfirmed = cause => Object.assign(
    new Error(`Could not confirm the source Memory Book "${name}" in storage.`, { cause }),
    { code: "STMB_BRANCH_SOURCE_UNCONFIRMED" },
  );
  const stored = await readBranchStorageJson("/api/worldinfo/get", { name }).catch(cause => {
    throw unconfirmed(cause);
  });
  const entries = stored?.entries;
  if (!entries || typeof entries !== "object" || Array.isArray(entries)
    || Object.values(entries).some(entry => !entry || typeof entry !== "object" || Array.isArray(entry))) {
    throw unconfirmed();
  }
  // The host also returns exactly { entries: {} } for a missing book.
  if (Object.keys(stored).length === 1 && Object.keys(entries).length === 0) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROGRESS_TIMEOUT_MS);
    try {
      const exists = await hasStoredChildRollbackBook(name, controller.signal).catch(() => null);
      if (exists !== true) {
        const error = new Error(exists === false
          ? `The source Memory Book "${name}" is missing from storage.`
          : `Could not verify that the empty source Memory Book "${name}" exists in storage.`);
        error.code = exists === false ? "STMB_BRANCH_SOURCE_MISSING" : "STMB_BRANCH_SOURCE_UNCONFIRMED";
        error.bookName = name;
        error.hasCachedBook = worldInfoCache.has(name);
        throw error;
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  const cached = worldInfoCache.get(name);
  if (cached) {
    const current = fingerprintRegenerationValue(cached);
    // A matching earlier disk read can identify a stale cache on recheck.
    // On the initial read, a divergence could be an unsaved edit.
    if (current !== fingerprintRegenerationValue(stored)
      && (!previousStored || current !== fingerprintRegenerationValue(previousStored))) {
      const error = new Error(`The source Memory Book "${name}" has a local edit that differs from storage.`);
      error.code = "STMB_BRANCH_SOURCE_CONFLICT";
      throw error;
    }
  }
  return stored;
}

function accessBranchRetryInTab(action, chatKey, selection, { branchNumber, source } = {}) {
  // This tab stores only digests of the chat and selections plus a provisional branch number.
  const digest = value => `${getStringHash(value)}.${getStringHash(value, 1)}`;
  try {
    const storage = globalThis.sessionStorage;
    const key = `STMemoryBooks.branchCopy.retry.v1.${digest(chatKey)}`;
    if (action === "forget") {
      storage.removeItem(key);
      return false;
    }
    const expected = digest(selection);
    const [saved, provisionalNumber, chosenBooks] = (storage.getItem(key) || "").split(":");
    if (action === "rememberCopy") {
      storage.setItem(key, `${expected}:${branchNumber}:${digest(source)}`);
      return true;
    }
    if (action === "remember") {
      if (saved !== expected) storage.setItem(key, expected);
      return true;
    }
    if (saved && saved !== expected) storage.removeItem(key);
    if (action === "copy") return saved === expected && chosenBooks === digest(source) ? Number(provisionalNumber) : null;
    return saved === expected;
  } catch {
    return false;
  }
}

function getBranchLorebookController() {
  if (branchLorebookController) return branchLorebookController;

  branchLorebookController = createBranchLorebookController({
    getCurrentChatId,
    getChatKey: getStmbChatKey,
    accessBranchRetryInTab,
    getChatMessages: () => chat,
    getMessageCount: () => chat?.length || 0,
    getChatMetadata: () => chat_metadata,
    loadChatRecord: loadStoredBranchChatRecord,
    canSaveBranchBindings,
    requiresFreshParentForSave: () => isLegacyBranchGroup(getCurrentBranchGroup()),
    getSettings: initializeSettings,
    isGroupChat: () => !!getCurrentMemoryBooksContext()?.isGroupChat,
    isNarratorMode: () => !!getCurrentMemoryBooksContext()?.isNarratorMode,
    getNarratorCharacterLorebooks: () => Object.fromEntries(
      getCurrentNarratorConfig().members
        .filter(member => member.lorebookName)
        .map(member => [member.id, member.lorebookName]),
    ),
    getWorldNames: () => world_names || [],
    loadWorldInfo: readBranchSourceBook,
    saveWorldInfo,
    updateWorldInfoList,
    saveMetadata,
    getEffectiveLorebookName: ({ deferSelection = false, missingLorebook } = {}) => {
      const ref = getCurrentStmbChatRef();
      const group = getCurrentBranchGroup(ref);
      const legacyGroup = ref.type === "group" && (!group || isLegacyBranchGroup(group));
      return getEffectiveLorebookName({ deferSelection: deferSelection || legacyGroup, missingLorebook });
    },
    getLockedLorebookName: () => {
      const resolution = getCurrentManualLorebookResolution({ settings: initializeSettings() });
      return resolution.source === "character-lock" ? resolution.lorebookName : "";
    },
    getLockedCharacterBindingKeys: () => {
      const settings = initializeSettings();
      if (
        !settings.moduleSettings?.manualModeEnabled ||
        !getCurrentMemoryBooksContext()?.isGroupChat
      ) {
        return [];
      }
      return getValidManualGroupMembers()
        .filter(member => getCharacterMemoryBookLock(
          settings.characterMemoryBookLocks,
          member.avatar || member.key,
        ))
        .map(member => member.key);
    },
    translate,
    notify: (level, message, options) => {
      const method = level === "error"
        ? toastr.error
        : level === "warning"
          ? toastr.warning
          : level === "info"
            ? toastr.info
            : toastr.success;
      return method(message, translate("STMemoryBooks", "index.toast.title"), options);
    },
    clearNotification: notification => toastr.clear(notification),
    afterSuccess: () => eventSource.emit(MEMORY_TIER_CACHE_REFRESH_EVENT),
    refreshMemoryCounts: () => refreshMemoryTierMacroCache(),
    afterChildReady: ({ chatId, boundary }) => { void executeChildChatAutoRollback({ chatId, boundary }); },
    logger: console,
  });
  return branchLorebookController;
}

// Current state variables
let currentPopupInstance = null;
let isProcessingMemory = false;
let isProcessingArc = false;
let currentProfile = null;
let isDryRun = false;
/* Ephemeral failure state for AI errors */
let lastFailedAIError = null;
let lastFailureToast = null;
let lastFailedAIContext = null;
let lastFailedArcError = null;
let lastArcFailureToast = null;
let lastFailedArcContext = null;
let memoryBoundaryButton = null;
let memoryBoundaryButtonDragState = null;
let narratorCastDrawer = null;
let narratorCastDrawerDragState = null;
let narratorGenerationSnapshot = null;
const narratorResponseGeneration = createNarratorGenerationState();
let manualGroupGenerationSnapshot = null;
let lorebookRegenerationObserver = null;
const memoryRollbackDeletionTracker = createMessageDeletionTracker();
const memoryRollbackChains = new Map();
const childMemoryRollbackInFlight = new Set();
const childRollbackIsolationWarnings = new Set();
let lorebookRegenerationRefreshTimer = null;

function normalizeMemoryBoundaryMode(mode) {
  const value = String(mode ?? DEFAULT_MEMORY_BOUNDARY_MODE);
  return MEMORY_BOUNDARY_MODE_VALUES.has(value) ? value : DEFAULT_MEMORY_BOUNDARY_MODE;
}

function isMemoryBoundaryDividerEnabled(mode = null) {
  const normalized = normalizeMemoryBoundaryMode(mode ?? extension_settings?.STMemoryBooks?.moduleSettings?.memoryBoundaryMode);
  return normalized === MEMORY_BOUNDARY_MODES.DIVIDER || normalized === MEMORY_BOUNDARY_MODES.BOTH;
}

function isMemoryBoundaryButtonEnabled(mode = null) {
  const normalized = normalizeMemoryBoundaryMode(mode ?? extension_settings?.STMemoryBooks?.moduleSettings?.memoryBoundaryMode);
  return normalized === MEMORY_BOUNDARY_MODES.BUTTON || normalized === MEMORY_BOUNDARY_MODES.BOTH;
}

function getMemoryBoundaryModeOptions(selectedMode) {
  const selected = normalizeMemoryBoundaryMode(selectedMode);
  return [
    {
      value: MEMORY_BOUNDARY_MODES.OFF,
      label: translate("Off", "STMemoryBooks_MemoryBoundaryModeOff"),
      isSelected: selected === MEMORY_BOUNDARY_MODES.OFF,
    },
    {
      value: MEMORY_BOUNDARY_MODES.DIVIDER,
      label: translate("Memory boundary", "STMemoryBooks_MemoryBoundaryModeDivider"),
      isSelected: selected === MEMORY_BOUNDARY_MODES.DIVIDER,
    },
    {
      value: MEMORY_BOUNDARY_MODES.BUTTON,
      label: translate("Jump button", "STMemoryBooks_MemoryBoundaryModeButton"),
      isSelected: selected === MEMORY_BOUNDARY_MODES.BUTTON,
    },
    {
      value: MEMORY_BOUNDARY_MODES.BOTH,
      label: translate("Memory boundary + jump button", "STMemoryBooks_MemoryBoundaryModeBoth"),
      isSelected: selected === MEMORY_BOUNDARY_MODES.BOTH,
    },
  ];
}

function getMemoryBoundaryTargetId() {
  const highest = getHighestMemoryProcessed();
  if (!Number.isFinite(highest)) {
    return null;
  }

  const nextId = highest + 1;
  if (chat[nextId]) {
    return nextId;
  }

  if (chat[highest]) {
    return highest;
  }

  return null;
}

function getRenderedMessageElement(messageId) {
  if (!Number.isFinite(messageId)) return null;
  return document.querySelector(`#chat .mes[mesid="${messageId}"]`);
}

function clearMemoryBoundaryDivider() {
  document.querySelectorAll(".stmb_memory_boundary_divider").forEach((element) => element.remove());
  document.querySelectorAll(".stmb_memory_boundary_target").forEach((element) => {
    element.classList.remove("stmb_memory_boundary_target");
  });
}

function refreshMemoryBoundaryDivider() {
  clearMemoryBoundaryDivider();

  if (!isMemoryBoundaryDividerEnabled()) {
    return;
  }

  const targetId = getMemoryBoundaryTargetId();
  const targetElement = getRenderedMessageElement(targetId);
  if (!targetElement) {
    return;
  }

  const divider = document.createElement("div");
  divider.classList.add("stmb_memory_boundary_divider");
  divider.setAttribute("data-i18n", "STMemoryBooks_MemoryBoundaryLabel");
  divider.textContent = translate("Memory Books boundary", "STMemoryBooks_MemoryBoundaryLabel");
  targetElement.classList.add("stmb_memory_boundary_target");
  targetElement.prepend(divider);
}

function clampMemoryBoundaryButtonPosition(position = {}) {
  const maxLeft = Math.max(MEMORY_BOUNDARY_BUTTON_MARGIN, window.innerWidth - MEMORY_BOUNDARY_BUTTON_SIZE - MEMORY_BOUNDARY_BUTTON_MARGIN);
  const maxTop = Math.max(MEMORY_BOUNDARY_BUTTON_MARGIN, window.innerHeight - MEMORY_BOUNDARY_BUTTON_SIZE - MEMORY_BOUNDARY_BUTTON_MARGIN);
  const fallbackLeft = window.innerWidth - MEMORY_BOUNDARY_BUTTON_SIZE - MEMORY_BOUNDARY_BUTTON_DEFAULT_RIGHT;
  const fallbackTop = window.innerHeight - MEMORY_BOUNDARY_BUTTON_SIZE - MEMORY_BOUNDARY_BUTTON_DEFAULT_BOTTOM;
  const rawLeft = Number.isFinite(Number(position.left)) ? Number(position.left) : fallbackLeft;
  const rawTop = Number.isFinite(Number(position.top)) ? Number(position.top) : fallbackTop;

  return {
    left: Math.round(clampInt(rawLeft, MEMORY_BOUNDARY_BUTTON_MARGIN, maxLeft)),
    top: Math.round(clampInt(rawTop, MEMORY_BOUNDARY_BUTTON_MARGIN, maxTop)),
  };
}

function applyMemoryBoundaryButtonPosition() {
  if (!memoryBoundaryButton) return;
  const settings = initializeSettings();
  const position = clampMemoryBoundaryButtonPosition(settings.moduleSettings.memoryBoundaryButtonPosition || {});
  memoryBoundaryButton.style.left = `${position.left}px`;
  memoryBoundaryButton.style.top = `${position.top}px`;
}

function saveMemoryBoundaryButtonPosition(position) {
  const settings = initializeSettings();
  settings.moduleSettings.memoryBoundaryButtonPosition = clampMemoryBoundaryButtonPosition(position);
  saveSettingsDebounced();
}

function getCurrentNarratorConfig() {
  const stmbData = getSceneMarkers() || {};
  const { config, changed } = ensureNarratorConfig(stmbData);
  if (changed) saveMetadataForCurrentContext();
  return config;
}

function getCurrentCanonicalLorebookName() {
  const settings = initializeSettings();
  if (settings.moduleSettings.manualModeEnabled) {
    return getCurrentManualLorebookResolution({ settings, markers: getSceneMarkers() || {} }).lorebookName || "";
  }
  return String(chat_metadata?.[METADATA_KEY] || "").trim();
}

function getNarratorDrawerPosition() {
  const settings = initializeSettings();
  const collapsed = settings.moduleSettings.narratorCastDrawerCollapsed !== false;
  const width = collapsed ? 48 : 280;
  const height = collapsed ? 48 : Math.min(420, Math.max(160, narratorCastDrawer?.offsetHeight || 260));
  const margin = 12;
  const source = settings.moduleSettings.narratorCastDrawerPosition || {};
  return {
    left: Math.round(clampInt(Number.isFinite(Number(source.left)) ? Number(source.left) : window.innerWidth - width - 72, margin, Math.max(margin, window.innerWidth - width - margin))),
    top: Math.round(clampInt(Number.isFinite(Number(source.top)) ? Number(source.top) : window.innerHeight - height - 170, margin, Math.max(margin, window.innerHeight - height - margin))),
  };
}

function applyNarratorDrawerPosition() {
  if (!narratorCastDrawer) return;
  const position = getNarratorDrawerPosition();
  narratorCastDrawer.style.left = `${position.left}px`;
  narratorCastDrawer.style.top = `${position.top}px`;
}

function saveNarratorDrawerPosition() {
  if (!narratorCastDrawer) return;
  const settings = initializeSettings();
  const rect = narratorCastDrawer.getBoundingClientRect();
  settings.moduleSettings.narratorCastDrawerPosition = { left: Math.round(rect.left), top: Math.round(rect.top) };
  saveSettingsDebounced();
}

function beginNarratorDrawerDrag(event) {
  if (event.button !== undefined && event.button !== 0) return;
  const collapsed = narratorCastDrawer?.classList.contains("collapsed");
  if (!collapsed && event.target.closest("button, input, label")) return;
  const rect = narratorCastDrawer.getBoundingClientRect();
  narratorCastDrawerDragState = {
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
  };
  const move = (moveEvent) => {
    if (!narratorCastDrawerDragState || !narratorCastDrawer) return;
    if (Math.hypot(moveEvent.clientX - narratorCastDrawerDragState.startX, moveEvent.clientY - narratorCastDrawerDragState.startY) > 4) {
      narratorCastDrawerDragState.moved = true;
    }
    narratorCastDrawer.style.left = `${clampInt(moveEvent.clientX - narratorCastDrawerDragState.offsetX, 12, Math.max(12, window.innerWidth - narratorCastDrawer.offsetWidth - 12))}px`;
    narratorCastDrawer.style.top = `${clampInt(moveEvent.clientY - narratorCastDrawerDragState.offsetY, 12, Math.max(12, window.innerHeight - narratorCastDrawer.offsetHeight - 12))}px`;
  };
  const up = () => {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", up);
    narratorCastDrawer.dataset.dragged = narratorCastDrawerDragState?.moved ? "true" : "false";
    narratorCastDrawerDragState = null;
    saveNarratorDrawerPosition();
  };
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", up);
}

function createNarratorCastDrawer() {
  const drawer = document.createElement("section");
  drawer.id = "stmb-narrator-cast-drawer";
  drawer.className = "stmb_narrator_cast_drawer";
  drawer.addEventListener("pointerdown", beginNarratorDrawerDrag);
  document.body.appendChild(drawer);
  return drawer;
}

function refreshNarratorCastDrawer() {
  const context = getCurrentMemoryBooksContext();
  if (!context.isNarratorMode || context.isGroupChat) {
    narratorCastDrawer?.remove();
    narratorCastDrawer = null;
    return;
  }
  if (!narratorCastDrawer) narratorCastDrawer = createNarratorCastDrawer();
  const config = getCurrentNarratorConfig();
  const settings = initializeSettings();
  const collapsed = settings.moduleSettings.narratorCastDrawerCollapsed !== false;
  const active = new Set(config.activeCastIds);
  const members = config.members.filter(member => !member.retired);
  narratorCastDrawer.classList.toggle("collapsed", collapsed);
  narratorCastDrawer.innerHTML = collapsed
    ? `<button type="button" class="stmb-narrator-cast-expand interactable" title="${escapeHtml(translate("Active Cast", "STMemoryBooks_ActiveCast"))}"><i class="fa-solid fa-users"></i><span>${active.size}</span></button>`
    : `<header class="stmb-narrator-cast-header"><strong>${escapeHtml(translate("Active Cast", "STMemoryBooks_ActiveCast"))} (${active.size})</strong><button type="button" class="menu_button stmb-narrator-cast-collapse" title="${escapeHtml(translate("Collapse", "STMemoryBooks_Collapse"))}"><i class="fa-solid fa-chevron-down"></i></button></header><div class="stmb-narrator-cast-list">${members.length ? members.map(member => `<label class="checkbox_label"><input type="checkbox" data-narrator-member-id="${escapeHtml(member.id)}"${active.has(member.id) ? " checked" : ""}><span>${escapeHtml(member.name)}</span></label>`).join("") : `<small class="opacity50p">${escapeHtml(translate("No cast members declared.", "STMemoryBooks_NoNarratorCast"))}</small>`}</div><div class="buttons_block marginTop5 justifyCenter gap10px whitespacenowrap"><button type="button" class="menu_button interactable whitespacenowrap stmb-narrator-manage"><i class="fa-solid fa-gear"></i> ${escapeHtml(translate("Manage Cast", "STMemoryBooks_ManageCast"))}</button></div>`;
  narratorCastDrawer.querySelector(".stmb-narrator-cast-expand, .stmb-narrator-cast-collapse")?.addEventListener("click", event => {
    event.stopPropagation();
    if (narratorCastDrawer.dataset.dragged === "true") {
      narratorCastDrawer.dataset.dragged = "false";
      return;
    }
    settings.moduleSettings.narratorCastDrawerCollapsed = !collapsed;
    saveSettingsDebounced();
    refreshNarratorCastDrawer();
  });
  narratorCastDrawer.querySelector(".stmb-narrator-manage")?.addEventListener("click", event => {
    event.stopPropagation();
    void showNarratorCastManager();
  });
  narratorCastDrawer.querySelectorAll("[data-narrator-member-id]").forEach(checkbox => {
    checkbox.addEventListener("change", () => {
      const selected = Array.from(narratorCastDrawer.querySelectorAll("[data-narrator-member-id]:checked")).map(item => item.dataset.narratorMemberId);
      setNarratorActiveCast(config, selected);
      saveMetadataForCurrentContext();
      refreshNarratorCastDrawer();
    });
  });
  applyLocale(narratorCastDrawer);
  applyNarratorDrawerPosition();
}

function restoreNarratorCastFromTimeline(messageId = null) {
  if (!getCurrentMemoryBooksContext().isNarratorMode) return false;
  const message = messageId !== null && Number.isInteger(Number(messageId))
    ? chat?.[Number(messageId)]
    : [...(chat || [])].reverse().find(item =>
        !item?.is_user && !item?.is_system && item?.extra?.STMemoryBooks?.narratorCast,
      );
  if (!message?.extra?.STMemoryBooks?.narratorCast) return false;
  const changed = setNarratorActiveCast(getCurrentNarratorConfig(), getNarratorCastFromMessage(message));
  if (changed) saveMetadataForCurrentContext();
  refreshNarratorCastDrawer();
  return changed;
}

function formatNarratorBindingIssue(issue) {
  if (!issue) return translate("Invalid Narrator cast configuration.", "STMemoryBooks_NarratorInvalidConfig");
  if (issue.type === "canonical") return translate("A cast member cannot use the omniscient Memory Book.", "STMemoryBooks_NarratorCanonicalConflict");
  if (issue.type === "duplicate") return translate("Every cast member must use a different Memory Book.", "STMemoryBooks_NarratorDuplicateBook");
  return translate("A declared cast Memory Book is missing.", "STMemoryBooks_NarratorMissingBook");
}

async function editNarratorCastMember(member, config, canonicalLorebookName) {
  const bookOptions = (world_names || []).map(name => {
    const selected = name === member.lorebookName ? " selected" : "";
    return `<option value="${escapeHtml(name)}"${selected}>${escapeHtml(name)}</option>`;
  }).join("");
  const content = DOMPurify.sanitize(`
    <h3>${escapeHtml(translate("Edit", "STMemoryBooks_Edit"))}: ${escapeHtml(member.name)}</h3>
    <label for="stmb-narrator-edit-name">${escapeHtml(translate("Character name", "STMemoryBooks_CharacterName"))}</label>
    <input id="stmb-narrator-edit-name" class="text_pole" type="text" value="${escapeHtml(member.name)}">
    <label for="stmb-narrator-edit-book">${escapeHtml(translate("Select Memory Book", "STMemoryBooks_SelectMemoryBook"))}</label>
    <select id="stmb-narrator-edit-book" class="text_pole">
      <option value="">${escapeHtml(translate("Select Memory Book", "STMemoryBooks_SelectMemoryBook"))}</option>
      ${bookOptions}
    </select>
  `);
  const popup = new Popup(content, POPUP_TYPE.TEXT, "", {
    okButton: translate("Save", "STMemoryBooks_Save"),
    cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
  });
  markStmbPopup(popup);

  if (await popup.show() !== POPUP_RESULT.AFFIRMATIVE) return false;

  const name = String(popup.dlg.querySelector("#stmb-narrator-edit-name")?.value || "").trim();
  const lorebookName = String(popup.dlg.querySelector("#stmb-narrator-edit-book")?.value || "").trim();
  if (!name || !lorebookName) {
    toastr.error(translate("Enter a character name and select a Memory Book.", "STMemoryBooks_EnterCharacterAndBook"), "STMemoryBooks");
    return false;
  }
  if (config.members.some(item => item.id !== member.id && item.name.localeCompare(name, undefined, { sensitivity: "base" }) === 0)) {
    toastr.error(translate("That character is already declared.", "STMemoryBooks_NarratorCharacterExists"), "STMemoryBooks");
    return false;
  }
  const proposedMembers = config.members.map(item => item.id === member.id
    ? { ...item, name, lorebookName }
    : item);
  const validation = validateNarratorBindings({ ...config, members: proposedMembers }, canonicalLorebookName, world_names);
  if (!validation.valid) {
    toastr.error(formatNarratorBindingIssue(validation.issues[0]), "STMemoryBooks");
    return false;
  }

  const nameChanged = setNarratorMemberName(config, member.id, name);
  const lorebookChanged = setNarratorMemberLorebook(config, member.id, lorebookName);
  if (!nameChanged && !lorebookChanged) return false;
  saveMetadataForCurrentContext();
  return true;
}

async function showNarratorCastManager(sortState = createViewSort()) {
  const config = getCurrentNarratorConfig();
  const canonical = getCurrentCanonicalLorebookName();
  const bookOptions = (world_names || []).map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("");
  const rows = config.members.map(member => `<div class="stmb-narrator-manager-row"><span>${escapeHtml(member.name)}</span><span>${escapeHtml(member.lorebookName)}</span><span class="stmb-button-row"><button type="button" class="menu_button" data-edit-narrator-member="${escapeHtml(member.id)}">${escapeHtml(translate("Edit", "STMemoryBooks_Edit"))}</button><button type="button" class="menu_button" data-retire-narrator-member="${escapeHtml(member.id)}">${escapeHtml(translate(member.retired ? "Restore" : "Remove", member.retired ? "STMemoryBooks_Restore" : "STMemoryBooks_Remove"))}</button></span></div>`).join("");
  const content = DOMPurify.sanitize(`<h3>${escapeHtml(translate("Narrator Cast", "STMemoryBooks_NarratorCast"))}</h3><p class="opacity50p">${escapeHtml(translate("Each declared character must use a unique Memory Book separate from the omniscient book.", "STMemoryBooks_NarratorCastDesc"))}</p><div class="stmb-narrator-manager-add"><input id="stmb-narrator-character-name" class="text_pole" type="text" placeholder="${escapeHtml(translate("Character name", "STMemoryBooks_CharacterName"))}"><select id="stmb-narrator-book" class="text_pole"><option value="">${escapeHtml(translate("Select Memory Book", "STMemoryBooks_SelectMemoryBook"))}</option>${bookOptions}</select><button type="button" id="stmb-narrator-add" class="menu_button">${escapeHtml(translate("Add", "STMemoryBooks_Add"))}</button></div><div class="stmb-narrator-manager-list">${rows || `<small class="opacity50p">${escapeHtml(translate("No cast members declared.", "STMemoryBooks_NoNarratorCast"))}</small>`}</div>`);
  const popup = new Popup(content, POPUP_TYPE.TEXT, "", { wide: true, cancelButton: translate("Close", "STMemoryBooks_Close"), okButton: false });
  markStmbPopup(popup);
  mountListSort(popup.dlg?.querySelector('.stmb-narrator-manager-list'), sortState, {
    character: translate('Character name', 'STMemoryBooks_CharacterName'),
    book: translate('Memory Book', 'STMemoryBooks_Compaction_MemoryBook'),
  }, {
    character: row => row.children[0]?.textContent.trim(),
    book: row => row.children[1]?.textContent.trim(),
  }, ':scope > .stmb-narrator-manager-row');
  popup.dlg.addEventListener("click", async event => {
    const editButton = event.target.closest("[data-edit-narrator-member]");
    if (editButton) {
      const member = config.members.find(item => item.id === editButton.dataset.editNarratorMember);
      if (member && await editNarratorCastMember(member, config, canonical)) {
        await popup.complete(POPUP_RESULT.CANCELLED);
        await showNarratorCastManager(sortState);
        refreshNarratorCastDrawer();
      }
      return;
    }
    const retireButton = event.target.closest("[data-retire-narrator-member]");
    if (retireButton) {
      const member = config.members.find(item => item.id === retireButton.dataset.retireNarratorMember);
      if (member) {
        member.retired = !member.retired;
        setNarratorActiveCast(config, config.activeCastIds);
        saveMetadataForCurrentContext();
        await popup.complete(POPUP_RESULT.CANCELLED);
        await showNarratorCastManager(sortState);
        refreshNarratorCastDrawer();
      }
      return;
    }
    if (!event.target.closest("#stmb-narrator-add")) return;
    const name = String(popup.dlg.querySelector("#stmb-narrator-character-name")?.value || "").trim();
    const lorebookName = String(popup.dlg.querySelector("#stmb-narrator-book")?.value || "").trim();
    if (!name || !lorebookName) return toastr.error(translate("Enter a character name and select a Memory Book.", "STMemoryBooks_EnterCharacterAndBook"), "STMemoryBooks");
    if (config.members.some(member => member.name.localeCompare(name, undefined, { sensitivity: "base" }) === 0)) return toastr.error(translate("That character is already declared.", "STMemoryBooks_NarratorCharacterExists"), "STMemoryBooks");
    const candidate = createNarratorMember({ name, lorebookName });
    const validation = validateNarratorBindings({ ...config, members: [...config.members, candidate] }, canonical, world_names);
    if (!validation.valid) return toastr.error(formatNarratorBindingIssue(validation.issues[0]), "STMemoryBooks");
    config.members.push(candidate);
    saveMetadataForCurrentContext();
    await popup.complete(POPUP_RESULT.CANCELLED);
    await showNarratorCastManager(sortState);
    refreshNarratorCastDrawer();
  });
  await popup.show();
}

function showNoMemoryBoundaryToast() {
  toastr.info(
    translate(
      "No memories have been processed for this chat yet.",
      "STMemoryBooks_NoMemoriesProcessedYet",
    ),
    translate("STMemoryBooks", "index.toast.title"),
  );
}

function scrollToMemoryBoundaryTarget() {
  const highest = getHighestMemoryProcessed();
  const targetId = getMemoryBoundaryTargetId();

  if (!Number.isFinite(highest) || !Number.isFinite(targetId)) {
    showNoMemoryBoundaryToast();
    return;
  }

  const targetElement = getRenderedMessageElement(targetId);
  if (targetElement) {
    targetElement.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  const chatContainer = document.getElementById("chat");
  if (chatContainer) {
    chatContainer.scrollTop = 0;
  }
  toastr.info(
    tr(
      "STMemoryBooks_TargetNotRendered",
      "Highest memory is #{{messageId}}. Scroll up or load more messages to reach it.",
      { messageId: highest },
    ),
    translate("STMemoryBooks", "index.toast.title"),
  );
}

function handleMemoryBoundaryButtonPointerMove(event) {
  if (!memoryBoundaryButtonDragState || !memoryBoundaryButton) return;

  const position = clampMemoryBoundaryButtonPosition({
    left: event.clientX - memoryBoundaryButtonDragState.offsetX,
    top: event.clientY - memoryBoundaryButtonDragState.offsetY,
  });

  if (
    Math.abs(position.left - memoryBoundaryButtonDragState.startLeft) > 2 ||
    Math.abs(position.top - memoryBoundaryButtonDragState.startTop) > 2
  ) {
    memoryBoundaryButtonDragState.moved = true;
  }

  memoryBoundaryButton.style.left = `${position.left}px`;
  memoryBoundaryButton.style.top = `${position.top}px`;
}

function handleMemoryBoundaryButtonPointerUp() {
  if (!memoryBoundaryButtonDragState || !memoryBoundaryButton) return;

  const moved = memoryBoundaryButtonDragState.moved;
  const position = {
    left: parseInt(memoryBoundaryButton.style.left, 10),
    top: parseInt(memoryBoundaryButton.style.top, 10),
  };

  document.removeEventListener("pointermove", handleMemoryBoundaryButtonPointerMove);
  document.removeEventListener("pointerup", handleMemoryBoundaryButtonPointerUp);
  memoryBoundaryButtonDragState = null;
  saveMemoryBoundaryButtonPosition(position);

  if (moved) {
    memoryBoundaryButton.dataset.stmbDragged = "true";
    setTimeout(() => {
      if (memoryBoundaryButton) {
        delete memoryBoundaryButton.dataset.stmbDragged;
      }
    }, 0);
  }
}

function createMemoryBoundaryButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "stmb-memory-boundary-jump";
  button.classList.add("stmb_memory_boundary_button", "interactable");
  button.title = translate("Jump to first unprocessed message", "STMemoryBooks_JumpToUnprocessedMemory");
  button.setAttribute("data-i18n", "[title]STMemoryBooks_JumpToUnprocessedMemory");
  button.innerHTML = '<i class="fa-solid fa-angles-up" aria-hidden="true"></i>';

  button.addEventListener("pointerdown", (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = button.getBoundingClientRect();
    memoryBoundaryButtonDragState = {
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      startLeft: rect.left,
      startTop: rect.top,
      moved: false,
    };
    document.addEventListener("pointermove", handleMemoryBoundaryButtonPointerMove);
    document.addEventListener("pointerup", handleMemoryBoundaryButtonPointerUp);
  });

  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (button.dataset.stmbDragged === "true") {
      return;
    }
    scrollToMemoryBoundaryTarget();
  });

  document.body.appendChild(button);
  applyLocale(button);
  return button;
}

function refreshMemoryBoundaryButton() {
  if (!isMemoryBoundaryButtonEnabled()) {
    memoryBoundaryButton?.remove();
    memoryBoundaryButton = null;
    return;
  }

  if (!memoryBoundaryButton) {
    memoryBoundaryButton = createMemoryBoundaryButton();
  }

  applyMemoryBoundaryButtonPosition();
  memoryBoundaryButton.style.display = "inline-flex";
}

let memoryReminderController;
function getMemoryReminderController() {
  return memoryReminderController ??= createMemoryReminderController({
    current: () => ({
      chatKey: getStmbChatKey(),
      markers: getSceneMarkers(),
      count: chat.length,
      settings: extension_settings[MODULE_NAME]?.moduleSettings || {},
      busy: isMemoryProcessing() || hasPendingProgress(),
    }),
    save: () => saveMetadataForCurrentContext(),
    clear: toast => {
      toast.stop(true, true);
      toastr.clear(toast, { force: true });
      // toastr.clear uses the global animation duration, not this toast's override.
      toast.stop(true, true);
    },
    show: (mode, count, onHidden) => toastr.info(
      mode === 'automatic'
        ? tr('STMemoryBooks_Reminder_AutomaticToast', 'Automatic memory summaries are overdue: {{count}} unprocessed messages. Check your automatic memory settings or create a memory.', { count })
        : tr('STMemoryBooks_Reminder_ManualToast', 'You have {{count}} messages since your last memory summary. Consider creating a memory.', { count }),
      'STMemoryBooks',
      { timeOut: 0, extendedTimeOut: 0, closeButton: true, tapToDismiss: false, hideDuration: 0, closeDuration: 0, preventDuplicates: false, onHidden },
    ),
  });
}

function refreshMemoryBoundaryUi() {
  getMemoryReminderController().check();
  refreshMemoryBoundaryDivider();
  refreshMemoryBoundaryButton();
}

function getDefaultProfileTitleFormat(settings) {
  const defaultProfile = settings?.profiles?.[settings.defaultProfile];
  return defaultProfile?.titleFormat || settings?.titleFormat || DEFAULT_TITLE_FORMAT;
}

function setDefaultProfileTitleFormat(settings, titleFormat) {
  const nextTitleFormat = titleFormat || DEFAULT_TITLE_FORMAT;
  const defaultProfile = settings?.profiles?.[settings.defaultProfile];
  if (defaultProfile) {
    defaultProfile.titleFormat = nextTitleFormat;
  }
  settings.titleFormat = nextTitleFormat;
  return nextTitleFormat;
}

/* Settings cache for restoration */
let cachedSettings = null;

// MutationObserver for chat message monitoring
let chatObserver = null;
let updateTimeout = null;

/**
 * Process messages and return processed elements
 * @param {Node} node The DOM node to process.
 * @returns {Array} Array of message elements that had buttons added
 */
function processNodeForMessages(node) {
  const processedMessages = [];

  // If the node itself is a message element
  if (node.matches && node.matches("#chat .mes[mesid]")) {
    if (createSceneButtons(node)) {
      processedMessages.push(node);
    }
  }
  // Find any message elements within the added node
  else if (node.querySelectorAll) {
    const newMessages = node.querySelectorAll("#chat .mes[mesid]");
    newMessages.forEach((mes) => {
      if (createSceneButtons(mes)) {
        processedMessages.push(mes);
      }
    });
  }

  return processedMessages;
}

/**
 * Chat observer with partial updates
 */
function initializeChatObserver() {
  // Clean up existing observer if any
  if (chatObserver) {
    chatObserver.disconnect();
    chatObserver = null;
  }

  const chatContainer = document.getElementById("chat");
  if (!chatContainer) {
    throw new Error(
      translate(
        "STMemoryBooks: Chat container not found. SillyTavern DOM structure may have changed.",
        "index.error.chatContainerNotFound",
      ),
    );
  }

  // Ensure scene state is initialized before starting observer
  const sceneState = getCurrentSceneState();
  if (!sceneState || (sceneState.start === null && sceneState.end === null)) {
    updateSceneStateCache();
  }

  chatObserver = new MutationObserver((mutations) => {
    const newlyProcessedMessages = [];

    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          try {
            // Collect all newly processed messages
            const processed = processNodeForMessages(node);
            newlyProcessedMessages.push(...processed);
          } catch (error) {
            console.error(
              translate(
                "STMemoryBooks: Error processing new chat elements:",
                "index.error.processingChatElements",
              ),
              error,
            );
          }
        }
      }
    }

    if (newlyProcessedMessages.length > 0) {
      // Debounce the state update to prevent excessive calls
      clearTimeout(updateTimeout);
      updateTimeout = setTimeout(() => {
        try {
          // Use partial update for new messages only
          updateNewMessageButtonStates(newlyProcessedMessages);
          refreshMemoryBoundaryUi();
        } catch (error) {
          console.error(
            translate(
              "STMemoryBooks: Error updating button states:",
              "index.error.updatingButtonStates",
            ),
            error,
          );
        }
      }, UI_SETTINGS.CHAT_OBSERVER_DEBOUNCE_MS);
    }
  });

  // Start observing the chat container
  chatObserver.observe(chatContainer, {
    childList: true,
    subtree: true,
  });

  console.log(
    translate(
      "STMemoryBooks: Chat observer initialized",
      "index.log.chatObserverInitialized",
    ),
  );
}

/**
 * Clean up chat observer
 */
function cleanupChatObserver() {
  if (chatObserver) {
    chatObserver.disconnect();
    chatObserver = null;
    console.log(
      translate(
        "STMemoryBooks: Chat observer disconnected",
        "index.log.chatObserverDisconnected",
      ),
    );
  }

  if (updateTimeout) {
    clearTimeout(updateTimeout);
    updateTimeout = null;
  }
}

let lastContextPromptChatKey = null;
let contextPromptInFlightChatKey = null;

async function maybePromptContextSettingForChatOpen() {
  let chatKey = null;
  try {
    chatKey = getStmbChatKeySafe();
    if (
      !chatKey ||
      lastContextPromptChatKey === chatKey ||
      contextPromptInFlightChatKey === chatKey
    ) return;
    contextPromptInFlightChatKey = chatKey;

    if (await hasValidChatContextSettingSelection()) {
      lastContextPromptChatKey = chatKey;
      return;
    }
    const settings = initializeSettings();
    const profile = settings.profiles?.[getChatProfileIndex(settings)] || null;
    if (!profile) return;
    await maybePromptForMigratedContextSetting(profile, { blocking: false });
    lastContextPromptChatKey = chatKey;
  } catch (error) {
    console.warn("STMemoryBooks: Context setting chat-open prompt failed:", error);
  } finally {
    if (contextPromptInFlightChatKey === chatKey) {
      contextPromptInFlightChatKey = null;
    }
  }
}

async function handleChatChanged(chatId) {
  getMemoryReminderController().dismiss();
  progressChatLoaded();
  await getBranchLorebookController().handleChatChanged(chatId);
  console.log(
    translate(
      "STMemoryBooks: Chat changed - updating scene state",
      "index.log.chatChanged",
    ),
  );
  if (hasActiveStmbJobs()) {
    toastr.warning(
      translate(
        "Memory Books jobs are still active. Auto-memory and auto-consolidation prompts may not run until you return or another trigger occurs.",
        "STMemoryBooks_Jobs_ChatChangedActiveWarning",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
  }
  hideFloatingClipButton();
  narratorGenerationSnapshot = null;
  narratorResponseGeneration.clear();
  manualGroupGenerationSnapshot = null;
  refreshNarratorCastDrawer();
  refreshMemoryBoundaryUi();
  updateSceneStateCache();
  validateAndCleanupSceneMarkers();
  memoryRollbackDeletionTracker.snapshot(getStmbChatKey(), chat);
  queueDeletedMessageRollbackUnhideRecovery(getStmbChatKey(), getMemoryRollbackChatId());
  void refreshMemoryTierMacroCache();
  void maybePromptContextSettingForChatOpen();
  await refreshPopupContent();

  setTimeout(() => {
    try {
      // Full update needed for chat changes
      processExistingMessages();
      flushDeferredQueuedAutoHideRanges().catch((error) => {
        console.warn("STMemoryBooks: deferred auto-hide flush failed:", error);
      });
    } catch (error) {
      console.error(
        translate(
          "STMemoryBooks: Error processing messages after chat change:",
          "index.error.processingMessagesAfterChange",
        ),
        error,
      );
    }
  }, UI_SETTINGS.CHAT_OBSERVER_DEBOUNCE_MS);
}

/**
 * Validate and clean up orphaned scene markers
 */
function validateAndCleanupSceneMarkers() {
  const stmbData = getSceneMarkers() || {};
  const { sceneStart, sceneEnd } = stmbData;

  // Check if we have orphaned scene markers (scene markers without active memory creation)
  if (sceneStart !== null || sceneEnd !== null) {
    console.log(
      __st_t_tag`Found orphaned scene markers: start=${sceneStart}, end=${sceneEnd}`,
    );

    // Check if memory creation is actually in progress
    if (
      !isProcessingMemory &&
      extension_settings[MODULE_NAME].moduleSettings.autoSummaryEnabled
    ) {
      clearScene();
    }
  }
}

async function handleMessageReceived() {
  const reminderChatKey = getStmbChatKey();
  try {
    setTimeout(validateSceneMarkers, SCENE_MANAGEMENT.VALIDATION_DELAY_MS);
    setTimeout(refreshMemoryBoundaryUi, SCENE_MANAGEMENT.VALIDATION_DELAY_MS);
    await handleAutoSummaryMessageReceived();
    if (getStmbChatKey() === reminderChatKey) getMemoryReminderController().check({ notify: true });
    await evaluateTrackers();
  } catch (error) {
    console.error(
      translate(
        "STMemoryBooks: Error in handleMessageReceived:",
        "index.error.handleMessageReceived",
      ),
      error,
    );
  }
}

function handleStmbJobStateChanged() {
  if (autoSummaryJobRetryInFlight) return;
  if (hasPendingProgress()) return;
  if (hasActiveStmbJobs(getStmbChatKey())) return;

  autoSummaryJobRetryInFlight = true;
  const reminderChatKey = getStmbChatKey();
  retryAutoSummaryAfterJobIdle()
    .then(() => {
      if (getStmbChatKey() === reminderChatKey) getMemoryReminderController().check({ notify: true });
    })
    .catch((error) => {
      console.warn("STMemoryBooks: auto-summary retry after job idle failed:", error);
    })
    .finally(() => {
      autoSummaryJobRetryInFlight = false;
    });
}

/**
 * Slash command handlers
 */
async function handleCreateMemoryCommand(namedArgs, unnamedArgs) {
  // Don't call getSceneData() here because it compiles the scene and will
  // return null for fully-hidden selections (which prevents /unhideBeforeMemory
  // from running inside initiateMemoryCreation).
  const markers = getSceneMarkers() || {};
  if (markers.sceneStart == null || markers.sceneEnd == null) {
    console.error(
      translate(
        "STMemoryBooks: No scene markers set for createMemory command",
        "index.error.noSceneMarkersForCreate",
      ),
    );
    toastr.error(
      translate(
        "No scene markers set. Use chevron buttons to mark start and end points first.",
        "STMemoryBooks_NoSceneMarkersToastr",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  initiateMemoryCreation();
  return "";
}

function parseRequiredIntegerArg(namedArgs, name) {
  const value = namedArgs?.[name];
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) && Number.isInteger(parsed) ? parsed : null;
}

function validateSceneMemoryRange(startId, endId) {
  // Validate range logic (start = end is valid for single message)
  if (startId > endId) {
    toastr.error(
      translate(
        "Start message cannot be greater than end message",
        "STMemoryBooks_StartGreaterThanEnd",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return false;
  }

  // IMPORTANT: Use the global chat array for validation to match compileScene()
  const activeChat = chat;

  // Validate message IDs exist in current chat
  if (startId < 0 || endId >= activeChat.length) {
    toastr.error(
      __st_t_tag`Message IDs out of range. Valid range: 0-${activeChat.length - 1}`,
      translate("STMemoryBooks", "index.toast.title"),
    );
    return false;
  }

  // check if messages actually exist
  if (!activeChat[startId] || !activeChat[endId]) {
    toastr.error(
      translate(
        "One or more specified messages do not exist",
        "STMemoryBooks_MessagesDoNotExist",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return false;
  }

  return true;
}

async function runSceneMemoryRange(startId, endId, options = {}) {
  if (guardPendingProgress()) return false;
  const { showSceneToast = true } = options;

  if (!validateSceneMemoryRange(startId, endId)) {
    return false;
  }

  // Atomically set both scene markers for /scenememory
  setSceneRange(startId, endId);

  if (showSceneToast) {
    const context = getCurrentMemoryBooksContext();
    const contextMsg = context.isGroupChat
      ? ` in group "${context.groupName}"`
      : "";
    toastr.info(
      __st_t_tag`Scene set: messages ${startId}-${endId}${contextMsg}`,
      translate("STMemoryBooks", "index.toast.title"),
    );
  }

  return (await initiateMemoryCreation()) === true;
}

function compileSceneForCatchupPreflight(sceneRequest, unhideBeforeMemory) {
  if (!unhideBeforeMemory) {
    return compileScene(sceneRequest);
  }

  const restoredMessages = [];

  try {
    for (let i = sceneRequest.sceneStart; i <= sceneRequest.sceneEnd; i++) {
      const message = chat[i];
      if (message?.is_system) {
        restoredMessages.push(message);
        message.is_system = false;
      }
    }

    return compileScene(sceneRequest);
  } finally {
    for (const message of restoredMessages) {
      message.is_system = true;
    }
  }
}

async function validateStmbCatchupNonInteractive(settings, chunks) {
  const moduleSettings = settings?.moduleSettings || {};

  if (!moduleSettings.alwaysUseDefault) {
    return translate(
      "/stmb-catchup is non-interactive. Enable 'Always use default profile' before running it.",
      "STMemoryBooks_CatchupRequiresAlwaysUseDefault",
    );
  }

  if (moduleSettings.showMemoryPreviews) {
    return translate(
      "/stmb-catchup is non-interactive. Disable memory previews before running it.",
      "STMemoryBooks_CatchupRequiresNoPreviews",
    );
  }

  const isManualMode = !!moduleSettings.manualModeEnabled;
  const stmbData = isManualMode ? getSceneMarkers() || {} : null;
  const lorebookName = isManualMode
    ? getCurrentManualLorebookResolution({ settings, markers: stmbData }).lorebookName
    : chat_metadata?.[METADATA_KEY] || null;
  const canAutoCreateLorebook =
    !isManualMode && !!moduleSettings.autoCreateLorebook;

  if (!lorebookName && !canAutoCreateLorebook) {
    return __st_t_tag`/stmb-catchup is non-interactive. Select a valid ${isManualMode ? "manual" : "chat-bound"} lorebook before running it.`;
  }

  if (lorebookName) {
    try {
      const lorebookData = await loadWorldInfo(lorebookName);
      if (!lorebookData) {
        return __st_t_tag`/stmb-catchup is non-interactive. The selected lorebook "${lorebookName}" could not be loaded.`;
      }
      if (
        Array.isArray(world_names) &&
        world_names.length > 0 &&
        !world_names.includes(lorebookName)
      ) {
        return __st_t_tag`/stmb-catchup is non-interactive. Select a valid ${isManualMode ? "manual" : "chat-bound"} lorebook before running it.`;
      }
    } catch (error) {
      return __st_t_tag`/stmb-catchup is non-interactive. The selected lorebook "${lorebookName}" could not be loaded: ${error.message}`;
    }
  }

  const context = getCurrentMemoryBooksContext();
  const manualGroupLorebooks = await validateMultiCharacterLorebookBindingsForMemory(
    settings,
    context,
  );
  if (!manualGroupLorebooks.valid) {
    return manualGroupLorebooks.error;
  }

  const tokenThreshold = moduleSettings.tokenWarningThreshold ?? 30000;

  for (const chunk of chunks) {
    try {
      const sceneRequest = createSceneRequest(chunk.start, chunk.end);
      const compiledScene = compileSceneForCatchupPreflight(
        sceneRequest,
        !!moduleSettings.unhideBeforeMemory,
      );
      const validation = validateCompiledScene(compiledScene);
      if (!validation.valid) {
        return __st_t_tag`/stmb-catchup cannot run non-interactively because chunk ${chunk.start}-${chunk.end} cannot be compiled: ${validation.errors.join(", ")}`;
      }

      applyNarratorSceneMetadata(compiledScene, context);
      if (context.isNarratorMode && compiledScene.metadata.narratorHasUntaggedMessages) {
        return translate(
          "/stmb-catchup cannot process legacy Narrator messages without cast metadata. Open the scene manually once to confirm its cast.",
          "STMemoryBooks_NarratorCatchupUntagged",
        );
      }

      const stats = await getSceneStats(compiledScene);
      const estimatedTokens = Number(stats?.estimatedTokens ?? 0);
      if (estimatedTokens > tokenThreshold) {
        return __st_t_tag`/stmb-catchup is non-interactive. Chunk ${chunk.start}-${chunk.end} is estimated at ${estimatedTokens} tokens, above the token warning threshold (${tokenThreshold}). Increase the threshold or use a smaller interval.`;
      }
    } catch (error) {
      return __st_t_tag`/stmb-catchup cannot run non-interactively because chunk ${chunk.start}-${chunk.end} cannot be compiled: ${error.message}`;
    }
  }

  return null;
}

async function handleSceneMemoryCommand(namedArgs, unnamedArgs) {
  const range = String(unnamedArgs || "").trim();

  if (!range) {
    toastr.error(
      translate(
        "Missing range argument. Use: /scenememory X-Y (e.g., /scenememory 10-15)",
        "STMemoryBooks_MissingRangeArgument",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  const match = range.match(/^(\d+)\s*[-–—]\s*(\d+)$/);

  if (!match) {
    toastr.error(
      translate(
        "Invalid format. Use: /scenememory X-Y (e.g., /scenememory 10-15)",
        "STMemoryBooks_InvalidFormat",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  const startId = Number(match[1]);
  const endId = Number(match[2]);

  if (!Number.isFinite(startId) || !Number.isFinite(endId)) {
    toastr.error(
      translate(
        "Invalid message IDs parsed. Use: /scenememory X-Y (e.g., /scenememory 10-15)",
        "STMemoryBooks_InvalidMessageIDs",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  await runSceneMemoryRange(startId, endId);

  return "";
}

async function handleStmbCatchupCommand(namedArgs) {
  if (guardPendingProgress()) return "";
  try {
    if (isProcessingMemory) {
      toastr.info(
        translate(
          "Memory creation is already in progress",
          "STMemoryBooks_MemoryAlreadyInProgress",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    const interval = parseRequiredIntegerArg(namedArgs, "interval");
    const startId = parseRequiredIntegerArg(namedArgs, "start");
    const endId = parseRequiredIntegerArg(namedArgs, "end");

    if (interval === null || startId === null || endId === null) {
      toastr.error(
        translate(
          "Missing or invalid arguments. Use: /stmb-catchup interval=<chunk size> start=<message id> end=<message id>",
          "STMemoryBooks_CatchupUsage",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    const context = getCurrentMemoryBooksContext();
    if (context.isGroupChat) {
      if (!context.groupId || !context.groupName) {
        toastr.error(
          translate(
            "Group chat data not available, please wait a few seconds and try again.",
            "STMemoryBooks_GroupChatDataUnavailable",
          ),
          translate("STMemoryBooks", "index.toast.title"),
        );
        return "";
      }
    } else if (!characters || characters.length === 0 || !characters[this_chid]) {
      toastr.error(
        translate(
          "This command can only be run in an active chat.",
          "STMemoryBooks_CatchupRequiresChat",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    const lastIndex = chat.length - 1;
    if (lastIndex < 0) {
      toastr.error(
        translate(
          "There are no messages in this chat yet.",
          "STMemoryBooks_SetHighest_NoMessages",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    if (interval <= 0) {
      toastr.error(
        translate(
          "Interval must be a positive whole number.",
          "STMemoryBooks_CatchupInvalidInterval",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    if (startId < 0 || endId < 0) {
      toastr.error(
        __st_t_tag`Message IDs out of range. Valid range: 0-${lastIndex}`,
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    if (startId > endId) {
      toastr.error(
        translate(
          "Start message cannot be greater than end message",
          "STMemoryBooks_StartGreaterThanEnd",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    if (endId > lastIndex) {
      toastr.error(
        __st_t_tag`Message IDs out of range. Valid range: 0-${lastIndex}`,
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    const chunks = [];
    for (let chunkStart = startId; chunkStart <= endId; chunkStart += interval) {
      const chunkEnd = Math.min(chunkStart + interval - 1, endId);
      if (!chat[chunkStart] || !chat[chunkEnd]) {
        toastr.error(
          __st_t_tag`Cannot run catch-up chunk ${chunkStart}-${chunkEnd}: one or more boundary messages do not exist.`,
          translate("STMemoryBooks", "index.toast.title"),
        );
        return "";
      }
      chunks.push({ start: chunkStart, end: chunkEnd });
    }

    const settings = initializeSettings();
    const interactiveBlocker = await validateStmbCatchupNonInteractive(
      settings,
      chunks,
    );
    if (interactiveBlocker) {
      toastr.error(
        interactiveBlocker,
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    toastr.info(
      __st_t_tag`STMB catch-up started: ${chunks.length} chunk${chunks.length === 1 ? "" : "s"}.`,
      translate("STMemoryBooks", "index.toast.title"),
    );

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      toastr.info(
        __st_t_tag`Creating catch-up memory ${i + 1}/${chunks.length}: messages ${chunk.start}-${chunk.end}`,
        translate("STMemoryBooks", "index.toast.title"),
      );

      const success = await runSceneMemoryRange(chunk.start, chunk.end, {
        showSceneToast: false,
      });

      if (!success) {
        toastr.error(
          __st_t_tag`STMB catch-up stopped at messages ${chunk.start}-${chunk.end}.`,
          translate("STMemoryBooks", "index.toast.title"),
        );
        return "";
      }
    }

    toastr.success(
      __st_t_tag`STMB catch-up complete: ${chunks.length} chunk${chunks.length === 1 ? "" : "s"} processed.`,
      translate("STMemoryBooks", "index.toast.title"),
    );
  } catch (error) {
    console.error("STMemoryBooks: /stmb-catchup failed:", error);
    toastr.error(
      __st_t_tag`Failed to run /stmb-catchup: ${error.message}`,
      translate("STMemoryBooks", "index.toast.title"),
    );
  }

  return "";
}

async function handleNextMemoryCommand(namedArgs, unnamedArgs) {
  if (guardPendingProgress()) return "";
  try {
    // Prevent re-entrancy
    if (isProcessingMemory) {
      toastr.info(
        translate(
          "Memory creation is already in progress",
          "STMemoryBooks_MemoryAlreadyInProgress",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    // Validate lorebook exists (fast-fail UX);
    // initiateMemoryCreation will validate again before running
    const lorebookValidation = await validateLorebook();
    if (!lorebookValidation.valid) {
      if (!lorebookValidation.handled) {
        toastr.error(
          translate(
            "No lorebook available: " + lorebookValidation.error,
            "STMemoryBooks_NoLorebookAvailable",
          ),
          translate("STMemoryBooks", "index.toast.title"),
        );
      }
      return "";
    }

    // Compute next range since last memory
    const stmbData = getSceneMarkers() || {};
    const lastIndex = chat.length - 1;

    if (lastIndex < 0) {
      toastr.info(
        translate(
          "There are no messages to summarize yet.",
          "STMemoryBooks_NoMessagesToSummarize",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    const highestProcessed =
      typeof stmbData.highestMemoryProcessed === "number"
        ? stmbData.highestMemoryProcessed
        : null;

    const sceneStart = highestProcessed === null ? 0 : highestProcessed + 1;
    const sceneEnd = lastIndex;

    if (sceneStart > sceneEnd) {
      toastr.info(
        translate(
          "No new messages since the last memory.",
          "STMemoryBooks_NoNewMessagesSinceLastMemory",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    // Set scene range and run the standard memory pipeline
    setSceneRange(sceneStart, sceneEnd);
    await initiateMemoryCreation();
  } catch (error) {
    console.error(
      translate(
        "STMemoryBooks: /nextmemory failed:",
        "index.error.nextMemoryFailed",
      ),
      error,
    );
    toastr.error(
      translate(
        "Failed to run /nextmemory: " + error.message,
        "STMemoryBooks_NextMemoryFailed",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
  }
  return "";
}

/**
 * Slash: /stmb-stop
 * Panic button: stop all in-flight STMB generation everywhere.
 */
async function handleStmbStopCommand(namedArgs, unnamedArgs) {
  const before = getStmbInFlightCount();
  const { stoppedCount } = stmbStopAllInFlight();
  const canceledJobs = cancelAllStmbJobs();

  // Force-reset local "busy" flags so STMB returns to idle immediately.
  isProcessingMemory = false;
  isProcessingArc = false;

  const msg =
    stoppedCount > 0 || before > 0 || canceledJobs > 0
      ? translate(
          "STMB generation manually stopped by user.",
          "STMemoryBooks_Stop_Stopped",
        )
      : translate(
          "STMB stop issued, but no generation is in progress.",
          "STMemoryBooks_Stop_None",
        );

  if (stoppedCount > 0 || before > 0 || canceledJobs > 0) {
    try {
      toastr.clear();
    } catch (e) {
      /* noop */
    }
    try {
      closeActiveMemoryPreviewPopups();
    } catch (e) {
      /* noop */
    }
  }
  toastr.info(msg, "STMemoryBooks");
  console.log(`STMemoryBooks: ${msg}`);
  return "";
}

/**
 * Slash: /sideprompt (with optional name/range)
 * If no args, open a picker for discoverability.
 */
async function handleSidePromptCommand(namedArgs, unnamedArgs) {
  const raw = String(unnamedArgs || "").trim();
  if (!raw) {
    toastr.info(
      translate(
        'SidePrompt guide: Choose a quoted template name, then fill any prompted macros. Usage: /sideprompt "Name" {{macro}}="value" [X-Y].',
        "STMemoryBooks_SidePromptGuide",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }
  return runSidePrompt(raw);
}

async function handleSidePromptSetCommand(namedArgs, unnamedArgs) {
  const raw = String(unnamedArgs || "").trim();
  if (!raw) {
    toastr.info(
      translate(
        'SidePrompt set guide: Choose a quoted set name. Usage: /sideprompt-set "Name" [X-Y].',
        "STMemoryBooks_SidePromptSetGuide",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }
  return runSidePromptSet(raw, { macroMode: false });
}

async function handleSidePromptMacroSetCommand(namedArgs, unnamedArgs) {
  const raw = String(unnamedArgs || "").trim();
  if (!raw) {
    toastr.info(
      translate(
        'SidePrompt macroset guide: Choose a quoted set name, then fill any prompted macros. Usage: /sideprompt-macroset "Name" {{macro}}="value" [X-Y].',
        "STMemoryBooks_SidePromptMacroSetGuide",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }
  return runSidePromptSet(raw, { macroMode: true });
}

/**
 * Slash: /sideprompt-on and /sideprompt-off
 * Toggle the same underlying "enabled" flag as the UI checkbox (stmb-sp-edit-enabled).
 * Uses dynamic import to avoid modifying top-level imports.
 */
async function handleSidePromptToggle(namedArgs, unnamedArgs, enabled) {
  const raw = String(unnamedArgs || "").trim();
  if (!raw) {
    toastr.error(
      translate(
        enabled
          ? 'Missing name. Use: /sideprompt-on "Name" OR /sideprompt-on all'
          : 'Missing name. Use: /sideprompt-off "Name" OR /sideprompt-off all',
        "STMemoryBooks_SidePromptToggle_MissingName",
      ),
      translate("STMemoryBooks", "index.toast.title"),
    );
    return "";
  }

  try {
    const { findTemplateByName, upsertTemplate, listTemplates } =
      await import("./sidePromptsManager.js");

    if (raw.toLowerCase() === "all") {
      const templates = await listTemplates();
      let changed = 0;
      for (const p of templates) {
        if (p.specialKind === "clipReview") continue;
        if (p.enabled !== enabled) {
          await upsertTemplate({ key: p.key, enabled });
          changed++;
        }
      }
      try {
        window.dispatchEvent(new CustomEvent("stmb-sideprompts-updated"));
      } catch (e) {
        /* noop */
      }
      toastr.success(
        __st_t_tag`${enabled ? "Enabled" : "Disabled"} ${changed} side prompt${changed === 1 ? "" : "s"}`,
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }

    const tpl = await findTemplateByName(raw);
    if (!tpl) {
      toastr.error(
        __st_t_tag`Side Prompt not found: ${raw}`,
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }
    if (tpl.specialKind === "clipReview") {
      toastr.info(
        translate(
          'Memory Assistance uses its own Off, Update, Update and Suggest, and Automatic mode setting.',
          "STMemoryBooks_ClipReview_SpecialToggleInfo",
        ),
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }
    if (tpl.enabled === enabled) {
      toastr.info(
        __st_t_tag`"${tpl.name}" is already ${enabled ? "enabled" : "disabled"}`,
        translate("STMemoryBooks", "index.toast.title"),
      );
      return "";
    }
    await upsertTemplate({ key: tpl.key, enabled });
    try {
      window.dispatchEvent(new CustomEvent("stmb-sideprompts-updated"));
    } catch (e) {
      /* noop */
    }
    toastr.success(
      __st_t_tag`${enabled ? "Enabled" : "Disabled"} "${tpl.name}"`,
      translate("STMemoryBooks", "index.toast.title"),
    );
  } catch (e) {
    console.error("STMemoryBooks: sideprompt enable/disable failed:", e);
    toastr.error(
      __st_t_tag`Failed to toggle side prompt: ${e.message}`,
      translate("STMemoryBooks", "index.toast.title"),
    );
  }
  return "";
}

async function handleSidePromptOnCommand(namedArgs, unnamedArgs) {
  return handleSidePromptToggle(namedArgs, unnamedArgs, true);
}

async function handleSidePromptOffCommand(namedArgs, unnamedArgs) {
  return handleSidePromptToggle(namedArgs, unnamedArgs, false);
}

/**
 * Side Prompt cache for autocomplete
 */
let sidePromptNameCache = [];
let sidePromptSetNameCache = [];

function isManualSidePromptEnabled(template) {
  const cmds = template?.triggers?.commands;
  return (
    Array.isArray(cmds) &&
    cmds.some((c) => String(c).toLowerCase() === "sideprompt")
  );
}

async function refreshSidePromptCache() {
  try {
    const tpls = await listTemplates();
    sidePromptNameCache = (tpls || [])
      .map((t) => ({
        name: t.name,
        runtimeMacros: collectTemplateRuntimeMacros(t),
        manualEnabled: isManualSidePromptEnabled(t),
      }));
    const sets = await listSets();
    const settledSets = await Promise.allSettled((sets || []).map(async (set) => ({
      name: set.name,
      runtimeMacros: await collectSetRuntimeMacros(set),
    })));
    sidePromptSetNameCache = settledSets
      .filter((result) => {
        if (result.status === "fulfilled") return true;
        console.warn(
          translate(
            "STMemoryBooks: side prompt cache refresh failed",
            "index.warn.sidePromptCacheRefreshFailed",
          ),
          result.reason,
        );
        return false;
      })
      .map((result) => result.value);
  } catch (e) {
    console.warn(
      translate(
        "STMemoryBooks: side prompt cache refresh failed",
        "index.warn.sidePromptCacheRefreshFailed",
      ),
      e,
    );
  }
}
window.addEventListener("stmb-sideprompts-updated", refreshSidePromptCache);
// Preload cache early so suggestions are available even before init() completes
try {
  refreshSidePromptCache();
} catch (e) {
  /* noop */
}

function findCachedSidePromptByName(name, entries = sidePromptNameCache) {
  const target = String(name || "").toLowerCase();
  return entries.find((entry) => entry.name.toLowerCase() === target) || null;
}

function findCachedSidePromptSetByName(name, entries = sidePromptSetNameCache) {
  const target = String(name || "").toLowerCase();
  return entries.find((entry) => entry.name.toLowerCase() === target) || null;
}

function buildSidePromptNameSuggestions(rawInput, options = {}) {
  const { manualOnly = false } = options;
  const input = String(rawInput || "").trimStart();
  const filter = input.startsWith('"') || input.startsWith("'")
    ? input.slice(1).toLowerCase()
    : input.toLowerCase();
  const entries = manualOnly
    ? sidePromptNameCache.filter((entry) => entry.manualEnabled)
    : sidePromptNameCache;
  return entries.map((entry) =>
    new SlashCommandEnumValue(
      formatQuotedSidePromptName(entry.name),
      entry.runtimeMacros.length
        ? `Required macros: ${entry.runtimeMacros.join(", ")}`
        : "No required runtime macros",
      "name",
      "📝",
      () => !filter || entry.name.toLowerCase().includes(filter),
    ),
  );
}

function buildSidePromptSetNameSuggestions(rawInput) {
  const input = String(rawInput || "").trimStart();
  const filter = input.startsWith('"') || input.startsWith("'")
    ? input.slice(1).toLowerCase()
    : input.toLowerCase();
  return sidePromptSetNameCache.map((entry) =>
    new SlashCommandEnumValue(
      formatQuotedSidePromptName(entry.name),
      entry.runtimeMacros.length
        ? `Required macros: ${entry.runtimeMacros.join(", ")}`
        : "No required runtime macros",
      "name",
      "📚",
      () => !filter || entry.name.toLowerCase().includes(filter),
    ),
  );
}

function buildSidePromptMacroSuggestions(rawInput, draft, entry) {
  const provided = new Set(Object.keys(draft.runtimeMacros || {}));
  const remaining = (entry?.runtimeMacros || []).filter((token) => !provided.has(token));
  return remaining.map((token) =>
    new SlashCommandEnumValue(
      `${token}=""`,
      `Required macro for "${entry.name}"`,
      "macro",
      "{}",
      () => true,
      () => buildSidePromptMacroSuggestion(rawInput, draft, token),
      true,
    ),
  );
}

// Synchronous enum provider for slash command suggestions
const sidePromptTemplateEnumProvider = (executor, options = {}) => {
  const { manualOnly = false } = options;
  const rawInput = String(executor?.unnamedArgumentList?.[0]?.value || "");
  const draft = parseSidePromptCommandInput(rawInput, { allowIncomplete: true });
  const entries = manualOnly
    ? sidePromptNameCache.filter((entry) => entry.manualEnabled)
    : sidePromptNameCache;
  if (draft.nameClosed) {
    const entry = findCachedSidePromptByName(draft.name, entries);
    if (entry) {
      const macroSuggestions = buildSidePromptMacroSuggestions(rawInput, draft, entry);
      return macroSuggestions;
    }
  }
  return buildSidePromptNameSuggestions(rawInput, { manualOnly });
};

const manualSidePromptTemplateEnumProvider = (executor) =>
  sidePromptTemplateEnumProvider(executor, { manualOnly: true });

const allSidePromptTemplateEnumProvider = (executor) =>
  sidePromptTemplateEnumProvider(executor, { manualOnly: false });

const sidePromptSetEnumProvider = (executor, options = {}) => {
  const { includeMacros = false } = options;
  const rawInput = String(executor?.unnamedArgumentList?.[0]?.value || "");
  const draft = parseSidePromptCommandInput(rawInput, { allowIncomplete: true });
  if (includeMacros && draft.nameClosed) {
    const entry = findCachedSidePromptSetByName(draft.name);
    if (entry) {
      return buildSidePromptMacroSuggestions(rawInput, draft, entry);
    }
  }
  return buildSidePromptSetNameSuggestions(rawInput);
};

/**
 * Helper: build triggers badges for prompt picker
 */
function getSPTriggersSummary(tpl) {
  const badges = [];
  const trig = tpl?.triggers || {};
  if (trig.onInterval && Number(trig.onInterval.visibleMessages) >= 1) {
    badges.push(`Interval:${Number(trig.onInterval.visibleMessages)}`);
  }
  if (trig.onAfterMemory && !!trig.onAfterMemory.enabled) {
    badges.push("AfterMemory");
  }
  if (
    trig.commands &&
    Array.isArray(trig.commands) &&
    trig.commands.some((c) => String(c).toLowerCase() === "sideprompt")
  ) {
    badges.push("Manual");
  }
  return badges;
}

/**
 * Initialize and validate extension settings
 */
function initializeSettings() {
  extension_settings.STMemoryBooks =
    extension_settings.STMemoryBooks || deepClone(defaultSettings);

  const lockNormalization = ensureCharacterMemoryBookLocks(extension_settings.STMemoryBooks);
  if (lockNormalization.changed) {
    saveSettingsDebounced();
  }

  // Migration logic for versions 3-4: Add dynamic profile and clean up titleFormat
  const currentVersion = extension_settings.STMemoryBooks.migrationVersion ?? 1;
  if (currentVersion < 4) {
    // Check if dynamic profile already exists (in case of partial migration)
    const hasBuiltinCurrentSTProfile =
      extension_settings.STMemoryBooks.profiles?.some(
        (p) =>
          p?.isBuiltinCurrentST ||
          p?.useDynamicSTSettings ||
          (p?.connection?.api === "current_st" &&
            p?.name === "Current SillyTavern Settings"),
      );

    if (!hasBuiltinCurrentSTProfile) {
      // Add dynamic profile for existing installations
      if (!extension_settings.STMemoryBooks.profiles) {
        extension_settings.STMemoryBooks.profiles = [];
      }

      // Insert dynamic profile at the beginning of the array
      const dynamicProfile = {
        name: "Current SillyTavern Settings",
        isBuiltinCurrentST: true,
        connection: {
          api: "current_st",
        },
        preset: "summary",
        constVectMode: "link",
        position: 0,
        orderMode: "auto",
        orderValue: 100,
        preventRecursion: false,
        delayUntilRecursion: false,
      };

      extension_settings.STMemoryBooks.profiles.unshift(dynamicProfile);

      // Adjust default profile index since we inserted at the beginning
      if (extension_settings.STMemoryBooks.defaultProfile !== undefined) {
        extension_settings.STMemoryBooks.defaultProfile += 1;
      }

      console.log(
        __st_t_tag`${MODULE_NAME}: Added dynamic profile for existing installation (migration to v3)`,
      );
    }

    // Update migration version
    extension_settings.STMemoryBooks.migrationVersion = 4;
    saveSettingsDebounced();
  }

  // If this is a fresh install (no profiles), create default profile that dynamically uses ST settings
  if (
    !extension_settings.STMemoryBooks.profiles ||
    extension_settings.STMemoryBooks.profiles.length === 0
  ) {
    const dynamicProfile = {
      name: "Current SillyTavern Settings",
      isBuiltinCurrentST: true,
      connection: {
        api: "current_st",
      },
      preset: "summary",
      constVectMode: "link",
      position: 0,
      orderMode: "auto",
      orderValue: 100,
      preventRecursion: false,
      delayUntilRecursion: false,
    };

    extension_settings.STMemoryBooks.profiles = [dynamicProfile];
    console.log(
      __st_t_tag`${MODULE_NAME}: Created dynamic profile for fresh installation`,
    );
  }

  const validationResult = validateSettings(extension_settings.STMemoryBooks);

  // Also validate profiles structure
  const profileValidation = validateAndFixProfiles(
    extension_settings.STMemoryBooks,
  );
  if (profileValidation.fixes.length > 0) {
    console.log(
      __st_t_tag`${MODULE_NAME}: Applied profile fixes:`,
      profileValidation.fixes,
    );
    saveSettingsDebounced();
  }

  return validationResult;
}

/**
 * Validate settings structure and fix any issues
 */
function validateSettings(settings) {
  if (!settings.profiles || settings.profiles.length === 0) {
    // Avoid creating [undefined]; allow downstream validator to create a proper dynamic profile.
    settings.profiles = [];
    settings.defaultProfile = 0;
  }

  if (settings.defaultProfile >= settings.profiles.length) {
    settings.defaultProfile = 0;
  }

  if (!settings.moduleSettings) {
    settings.moduleSettings = deepClone(defaultSettings.moduleSettings);
  }

  normalizeDefaultSidePromptSetKeys(settings.moduleSettings);
  settings.moduleSettings.sidePromptVersioningEnabled = settings.moduleSettings.sidePromptVersioningEnabled === true;

  // Validate maxTokens and fall back to the app default when unset or invalid.
  // A value of 0 is intentional: it means "inherit SillyTavern's Chat Completion setting".
  if (settings.moduleSettings.maxTokens === undefined || settings.moduleSettings.maxTokens === null) {
    settings.moduleSettings.maxTokens = DEFAULT_MAX_TOKENS;
  } else {
    const mt = Number.parseInt(settings.moduleSettings.maxTokens, 10);
    settings.moduleSettings.maxTokens =
      Number.isFinite(mt) && mt >= 0 ? mt : DEFAULT_MAX_TOKENS;
  }

  if (
    !settings.moduleSettings.tokenWarningThreshold ||
    settings.moduleSettings.tokenWarningThreshold < 1000
  ) {
    settings.moduleSettings.tokenWarningThreshold = 50000;
  }

  settings.moduleSettings.defaultMemoryCount = clampInt(settings.moduleSettings.defaultMemoryCount ?? 0, 0, 7);
  if (
    settings.moduleSettings.unhiddenEntriesCount === undefined ||
    settings.moduleSettings.unhiddenEntriesCount === null
  ) {
    settings.moduleSettings.unhiddenEntriesCount = 2;
  }

  // Validate auto-summary settings
  for (const [key, fallback] of Object.entries(MEMORY_REMINDER_DEFAULTS)) {
    settings.moduleSettings[key] = typeof fallback === 'boolean'
      ? settings.moduleSettings[key] === true
      : normalizeReminderInterval(settings.moduleSettings[key], fallback);
  }
  if (settings.moduleSettings.autoSummaryEnabled === undefined) {
    settings.moduleSettings.autoSummaryEnabled = false;
  }
  if (
    settings.moduleSettings.autoSummaryInterval === undefined ||
    settings.moduleSettings.autoSummaryInterval < 5
  ) {
    settings.moduleSettings.autoSummaryInterval = 100;
  }

  settings.moduleSettings.autoSummaryBuffer = clampInt(settings.moduleSettings.autoSummaryBuffer ?? 0, 0, 50);
  settings.moduleSettings.autoSummaryTriggerMode = settings.moduleSettings.autoSummaryTriggerMode === 'tokens' ? 'tokens' : 'messages';
  settings.moduleSettings.autoSummaryTokenThreshold = clampInt(settings.moduleSettings.autoSummaryTokenThreshold ?? 4000, 1, 1000000);
  if (settings.moduleSettings.autoConsolidationPromptEnabled === undefined) {
    settings.moduleSettings.autoConsolidationPromptEnabled = false;
  }
  if (settings.moduleSettings.showConsolidationPreviews === undefined) {
    settings.moduleSettings.showConsolidationPreviews = false;
  }
  if (settings.moduleSettings.showFloatingClipButton === undefined) {
    settings.moduleSettings.showFloatingClipButton = true;
  }
  settings.moduleSettings.memoryAssistanceMode = normalizeMemoryAssistanceMode(
    settings.moduleSettings.memoryAssistanceMode,
    settings.moduleSettings.clipReviewAlwaysAfterMemory === true,
  );
  settings.moduleSettings.clipReviewAlwaysAfterMemory = false;
  settings.moduleSettings.memoryBoundaryMode = normalizeMemoryBoundaryMode(
    settings.moduleSettings.memoryBoundaryMode,
  );
  if (
    settings.moduleSettings.memoryBoundaryButtonPosition !== null &&
    (
      typeof settings.moduleSettings.memoryBoundaryButtonPosition !== "object" ||
      Array.isArray(settings.moduleSettings.memoryBoundaryButtonPosition)
    )
  ) {
    settings.moduleSettings.memoryBoundaryButtonPosition = null;
  }
  if (
    settings.moduleSettings.narratorCastDrawerPosition !== null &&
    (
      typeof settings.moduleSettings.narratorCastDrawerPosition !== "object" ||
      Array.isArray(settings.moduleSettings.narratorCastDrawerPosition)
    )
  ) {
    settings.moduleSettings.narratorCastDrawerPosition = null;
  }
  if (settings.moduleSettings.narratorCastDrawerCollapsed === undefined) {
    settings.moduleSettings.narratorCastDrawerCollapsed = true;
  }
  settings.moduleSettings.autoConsolidationTargetTiers =
    normalizeAutoConsolidationTargetTiers(
      settings.moduleSettings.autoConsolidationTargetTiers ??
        settings.moduleSettings.autoConsolidationTargetTier,
      { fallback: [1] },
    );

  // Validate auto-create lorebook setting - always defaults to false
  if (settings.moduleSettings.autoCreateLorebook === undefined) {
    settings.moduleSettings.autoCreateLorebook = false;
  }
  if (settings.moduleSettings.copyMemoryBooksOnBranch === undefined) {
    settings.moduleSettings.copyMemoryBooksOnBranch = true;
  }
  if (settings.moduleSettings.autoAcceptGroupParticipants === undefined) {
    settings.moduleSettings.autoAcceptGroupParticipants = false;
  }
  for (const key of ["characterAwareMemories", "useSeparateGroupSidePrompts"]) {
    if (settings.moduleSettings[key] === undefined) settings.moduleSettings[key] = true;
  }
  let autoRollbackSettingsMigrated = false;
  if (typeof settings.moduleSettings.autoRollbackEnabled !== "boolean") {
    settings.moduleSettings.autoRollbackEnabled = false;
    autoRollbackSettingsMigrated = true;
  }
  if (typeof settings.moduleSettings.autoRollbackApplyToBranches !== "boolean") {
    settings.moduleSettings.autoRollbackApplyToBranches = false;
    autoRollbackSettingsMigrated = true;
  }
  for (const key of [
    "autoRollbackUpdateLastProcessed",
    "autoRollbackDeleteLastMemory",
    "autoRollbackRestorePreviousSidePrompts",
  ]) {
    if (typeof settings.moduleSettings[key] !== "boolean") {
      settings.moduleSettings[key] = true;
      autoRollbackSettingsMigrated = true;
    }
  }
  if (autoRollbackSettingsMigrated) saveSettingsDebounced();

  // Validate unhide-before-memory setting (defaults to false)
  if (settings.moduleSettings.unhideBeforeMemory === undefined) {
    settings.moduleSettings.unhideBeforeMemory = false;
  }
  if (settings.moduleSettings.topicalClipIncludeHiddenMessages === undefined) {
    settings.moduleSettings.topicalClipIncludeHiddenMessages = false;
  }

  // Validate lorebook name template
  if (!settings.moduleSettings.lorebookNameTemplate) {
    settings.moduleSettings.lorebookNameTemplate = "LTM - {{char}} - {{chat}}";
  }

  if (
    typeof settings.moduleSettings.compactionPromptTemplate !== "string" ||
    settings.moduleSettings.compactionPromptTemplate.replace(/\r\n?/g, "\n") ===
      DEFAULT_COMPACTION_PROMPT_TEMPLATE.replace(/\r\n?/g, "\n")
  ) {
    settings.moduleSettings.compactionPromptTemplate = "";
  }
  if (
    typeof settings.moduleSettings.topicalClipPromptTemplate !== "string" ||
    settings.moduleSettings.topicalClipPromptTemplate.replace(/\r\n?/g, "\n") ===
      DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE.replace(/\r\n?/g, "\n")
  ) {
    settings.moduleSettings.topicalClipPromptTemplate = "";
  }

  settings.moduleSettings.compactionProfileIndex = clampInt(
    readIntInput(
      { value: settings.moduleSettings.compactionProfileIndex },
      settings.defaultProfile ?? 0,
    ),
    0,
    Math.max(0, settings.profiles.length - 1),
  );

  const legacyOrderMode =
    settings.moduleSettings.summaryOrderMode ??
    settings.moduleSettings.arcOrderMode ??
    "auto";
  const legacyOrderValue =
    settings.moduleSettings.summaryOrderValue ??
    settings.moduleSettings.arcOrderValue ??
    100;
  const legacyReverseStart =
    settings.moduleSettings.summaryReverseStart ??
    settings.moduleSettings.arcReverseStart ??
    9999;

  const som = String(legacyOrderMode || "").toLowerCase();
  settings.moduleSettings.summaryOrderMode =
    som === "manual" || som === "reverse" ? som : "auto";
  settings.moduleSettings.summaryOrderValue = clampInt(
    Number.isFinite(Number(legacyOrderValue))
      ? Math.trunc(Number(legacyOrderValue))
      : 100,
    0,
    9999,
  );
  settings.moduleSettings.summaryReverseStart = clampInt(
    Number.isFinite(Number(legacyReverseStart))
      ? Math.trunc(Number(legacyReverseStart))
      : 9999,
    100,
    9999,
  );

  settings.moduleSettings.summaryEntrySettings = normalizeLorebookEntrySettings(
    {
      ...(settings.moduleSettings.summaryEntrySettings || {}),
      orderMode:
        settings.moduleSettings.summaryEntrySettings?.orderMode ??
        settings.moduleSettings.summaryOrderMode,
      orderValue:
        settings.moduleSettings.summaryEntrySettings?.orderValue ??
        settings.moduleSettings.summaryOrderValue,
      reverseStart:
        settings.moduleSettings.summaryEntrySettings?.reverseStart ??
        settings.moduleSettings.summaryReverseStart,
    },
    defaultSettings.moduleSettings.summaryEntrySettings,
  );
  settings.moduleSettings.summaryOrderMode =
    settings.moduleSettings.summaryEntrySettings.orderMode;
  settings.moduleSettings.summaryOrderValue =
    settings.moduleSettings.summaryEntrySettings.orderValue;
  settings.moduleSettings.summaryReverseStart =
    settings.moduleSettings.summaryEntrySettings.reverseStart;

  settings.moduleSettings.arcOrderMode = settings.moduleSettings.summaryOrderMode;
  settings.moduleSettings.arcOrderValue = settings.moduleSettings.summaryOrderValue;
  settings.moduleSettings.arcReverseStart =
    settings.moduleSettings.summaryReverseStart;

  const defaultsByTier =
    deepClone(defaultSettings.moduleSettings.summaryTierMinimums) || {};
  const existingMinimums =
    settings.moduleSettings.summaryTierMinimums &&
    typeof settings.moduleSettings.summaryTierMinimums === "object"
      ? settings.moduleSettings.summaryTierMinimums
      : {};
  const normalizedMinimums = {};
  for (const cfg of STMB_SUMMARY_TIERS) {
    if (cfg.tier <= 0 || cfg.tier > 6) continue;
    const fallback = defaultsByTier[cfg.tier] ?? getDefaultSummaryMinChildren(cfg.tier);
    normalizedMinimums[cfg.tier] = normalizeSummaryMinChildren(
      existingMinimums[cfg.tier],
      fallback,
    );
  }
  settings.moduleSettings.summaryTierMinimums = normalizedMinimums;

  // Ensure mutual exclusion: both cannot be true at the same time
  if (
    settings.moduleSettings.manualModeEnabled &&
    settings.moduleSettings.autoCreateLorebook
  ) {
    // If both are somehow true, prioritize manual mode (since it was added first)
    settings.moduleSettings.autoCreateLorebook = false;
    console.warn(
      translate(
        "STMemoryBooks: Both manualModeEnabled and autoCreateLorebook were true - setting autoCreateLorebook to false",
        "index.warn.mutualExclusion",
      ),
    );
  }

  // Migrate to version 2 if needed (JSON-based architecture)
  if (!settings.migrationVersion || settings.migrationVersion < 2) {
    console.log(
      __st_t_tag`${MODULE_NAME}: Migrating to JSON-based architecture (v2)`,
    );
    settings.migrationVersion = 2;
    // Update any old tool-based prompts to JSON prompts
    settings.profiles.forEach((profile) => {
      if (profile.prompt && profile.prompt.includes("createMemory")) {
        console.log(
          __st_t_tag`${MODULE_NAME}: Updating profile "${profile.name}" to use JSON output`,
        );
        profile.prompt = getDefaultPrompt(); // Reset to new JSON-based default
      }
    });
  }

  return settings;
}

/**
 * Validate lorebook and return status with data
 */
export async function validateLorebook(skipAutoCreate = false) {
  return validateLorebookRequirement({
    skipAutoCreate,
    createContext: "chat",
  });
}

function getManualCharacterLorebookBindings(stmbData = null) {
  const source = stmbData || getSceneMarkers() || {};
  if (
    !source.manualCharacterLorebooks ||
    typeof source.manualCharacterLorebooks !== "object" ||
    Array.isArray(source.manualCharacterLorebooks)
  ) {
    source.manualCharacterLorebooks = {};
  }

  return source.manualCharacterLorebooks;
}

function getValidManualGroupMembers() {
  return getCurrentGroupLorebookMembers().filter(
    (member) => member?.key && member.characterFilterName,
  );
}

function createManualGroupLorebookBindingSnapshot(stmbData = null) {
  const source = stmbData || getSceneMarkers() || {};
  const members = getValidManualGroupMembers();
  const localBindings = getManualCharacterLorebookBindings(source);
  const resolved = resolveManualGroupCharacterBindings({
    manualModeEnabled: true,
    members,
    chatBindings: localBindings,
    locks: extension_settings.STMemoryBooks?.characterMemoryBookLocks,
  });
  return {
    members: deepClone(members),
    bindings: deepClone(resolved.bindings),
    locksByMemberKey: deepClone(resolved.locksByMemberKey),
    canonicalLorebookName: String(source.manualLorebook || "").trim(),
  };
}

function normalizeCharacterFilterNamesForGroup(value) {
  const seen = new Set();
  const names = [];
  for (const item of Array.isArray(value) ? value : []) {
    const name = String(item || "").trim();
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    names.push(name);
  }
  return names;
}

function getAllManualGroupCharacterFilterNames(manualGroupLorebooks = null) {
  return normalizeCharacterFilterNamesForGroup(
    (manualGroupLorebooks?.members || getValidManualGroupMembers())
      .map((member) => member?.characterFilterName),
  );
}

function ensureGroupMemoryParticipantFilters(memoryResult, manualGroupLorebooks = null) {
  const allNames = getAllManualGroupCharacterFilterNames(manualGroupLorebooks);
  const existing = normalizeCharacterFilterNamesForGroup(
    memoryResult?.metadata?.characterFilterNames,
  ).filter((name) => allNames.length === 0 || allNames.includes(name));
  const names = existing.length > 0
    ? existing
    : allNames;

  if (memoryResult && typeof memoryResult === "object") {
    memoryResult.metadata = {
      ...(memoryResult.metadata || {}),
      characterFilterNames: names,
    };
  }

  return names;
}

function getNextCanonicalMemoryNumber(lorebookData) {
  const entries = identifyMemoryEntries(lorebookData);
  let maxNumber = 0;
  for (const entry of entries) {
    const number = Number(entry?.number);
    if (Number.isFinite(number) && number > maxNumber) {
      maxNumber = number;
    }
  }
  return maxNumber + 1;
}

function sanitizeInclusionGroupPart(value, fallback = "Memory") {
  const sanitized = String(value || "")
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return sanitized || fallback;
}

function createCanonicalMemoryInclusionGroup(memoryResult, lorebookData = null, context = null) {
  const number = getNextCanonicalMemoryNumber(lorebookData || { entries: {} });
  const chatName = context?.groupName || context?.chatName || context?.chatId || "Chat";
  return `${sanitizeInclusionGroupPart(chatName, "Chat")}-Memory-${String(number).padStart(3, "0")}`;
}

function getCanonicalMemoryCopyMetadata({ inclusionGroup, canonicalLorebookName, canonicalEntryId = null }) {
  const match = String(inclusionGroup || "").match(/Memory-(\d+)$/);
  const canonicalMemoryNumber = match ? Number(match[1]) : null;
  return {
    STMB_canonical: true,
    STMB_canonicalLorebook: canonicalLorebookName || "",
    STMB_canonicalEntryUid: canonicalEntryId,
    STMB_canonicalMemoryNumber: Number.isFinite(canonicalMemoryNumber) ? canonicalMemoryNumber : null,
    STMB_inclusionGroup: inclusionGroup || "",
  };
}

function applyGroupMemoryParticipantFilters(compiledScene, names) {
  if (!compiledScene || typeof compiledScene !== "object") {
    return [];
  }
  const characterFilterNames = normalizeCharacterFilterNamesForGroup(names);
  compiledScene.metadata = {
    ...(compiledScene.metadata || {}),
    characterFilterNames,
  };
  return characterFilterNames;
}

function getAutomaticGroupMemoryAddOptions(memoryResult, compiledScene, context) {
  const policyContext = compiledScene?.metadata?.groupChatPolicy ? compiledScene.metadata : context;
  if (isCharacterAwarenessDisabled({}, policyContext)) {
    return { characterFilterNames: [], applyCharacterFilters: false };
  }
  if (!context?.isGroupChat) {
    return {};
  }

  const characterFilterNames = normalizeCharacterFilterNamesForGroup(
    compiledScene?.metadata?.characterFilterNames ||
    memoryResult?.metadata?.characterFilterNames,
  );
  if (characterFilterNames.length === 0) {
    return {};
  }

  return { characterFilterNames };
}

async function confirmGroupMemoryParticipants(compiledScene, settings, manualGroupLorebooks) {
  if (isCharacterAwarenessDisabled(settings?.moduleSettings, compiledScene?.metadata)) return true;
  if (
    !settings?.moduleSettings?.manualModeEnabled ||
    !manualGroupLorebooks?.valid ||
    !Array.isArray(manualGroupLorebooks.members) ||
    manualGroupLorebooks.members.length === 0
  ) {
    return true;
  }

  const allNames = getAllManualGroupCharacterFilterNames(manualGroupLorebooks);
  if (allNames.length === 0) {
    return true;
  }

  const detected = normalizeCharacterFilterNamesForGroup(
    compiledScene?.metadata?.characterFilterNames,
  ).filter((name) => allNames.includes(name));
  const participantPolicy = getGroupParticipantConfirmationPolicy(
    detected,
    allNames,
    settings.moduleSettings.autoAcceptGroupParticipants,
  );
  const selected = new Set(participantPolicy.selectedNames);

  if (!participantPolicy.requiresConfirmation) {
    applyGroupMemoryParticipantFilters(compiledScene, Array.from(selected));
    return true;
  }

  const rows = manualGroupLorebooks.members.map((member) => {
    const name = String(member?.characterFilterName || "").trim();
    if (!name) return "";
    const checked = selected.has(name) ? " checked" : "";
    const label = String(member?.name || name);
    return `<label class="checkbox_label"><input type="checkbox" class="stmb-group-participant" value="${escapeHtml(name)}"${checked}> <span>${escapeHtml(label)}</span></label>`;
  }).join("");

  const detectionWarning = participantPolicy.detectionFailed
    ? `<div class="info-block warning">${escapeHtml(translate(
        "Automatic participant detection failed for this scene. Confirm which group characters were present before proceeding.",
        "STMemoryBooks_GroupParticipants_DetectionFailed",
      ))}</div>`
    : "";
  const autoAcceptControl = settings.moduleSettings.autoAcceptGroupParticipants
    ? ""
    : `
    <label class="checkbox_label">
      <input type="checkbox" id="stmb-group-participants-auto">
      <span>${escapeHtml(translate("Automatically accept detected participants in future", "STMemoryBooks_GroupParticipants_AutoAccept"))}</span>
    </label>`;
  const content = `
    <h3>${escapeHtml(translate("Confirm memory participants", "STMemoryBooks_GroupParticipants_Title"))}</h3>
    ${detectionWarning}
    <p>${escapeHtml(translate("Select the characters this memory applies to. If none are selected, it will apply to every group character.", "STMemoryBooks_GroupParticipants_Desc"))}</p>
    <div class="world_entry_form_control stmb-group-participants-list">
      <div class="flex-container flexFlowColumn">${rows}</div>
    </div>
    ${autoAcceptControl}
  `;

  const popup = new Popup(DOMPurify.sanitize(content), POPUP_TYPE.CONFIRM, "", {
    okButton: translate("Save", "STMemoryBooks_Save"),
    cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
  });
  const result = await popup.show();
  if (result !== POPUP_RESULT.AFFIRMATIVE) {
    return false;
  }

  const chosen = Array.from(popup.dlg.querySelectorAll(".stmb-group-participant"))
    .filter((checkbox) => checkbox.checked)
    .map((checkbox) => checkbox.value);
  applyGroupMemoryParticipantFilters(
    compiledScene,
    chosen.length > 0 ? chosen : allNames,
  );

  if (popup.dlg.querySelector("#stmb-group-participants-auto")?.checked) {
    settings.moduleSettings.autoAcceptGroupParticipants = true;
    extension_settings.STMemoryBooks.moduleSettings.autoAcceptGroupParticipants = true;
    saveSettingsDebounced();
  }

  return true;
}

function applyNarratorSceneMetadata(compiledScene, context = getCurrentMemoryBooksContext()) {
  if (!context?.isNarratorMode || !compiledScene?.metadata) return null;
  const start = Number(compiledScene.metadata.sceneStart);
  const end = Number(compiledScene.metadata.sceneEnd);
  const sourceMessages = Number.isInteger(start) && Number.isInteger(end)
    ? chat.slice(Math.max(0, start), Math.min(chat.length, end + 1))
    : [];
  const participants = getNarratorSceneParticipants(sourceMessages);
  const narratorConfig = context?.isNarratorMode ? getCurrentNarratorConfig() : null;
  compiledScene.metadata = {
    ...compiledScene.metadata,
    stmbPromptTarget: "group",
    narratorParticipantIds: participants.memberIds,
    presentCharacterNames: getNarratorParticipantNames(narratorConfig, participants.memberIds),
    narratorHasUntaggedMessages: participants.hasUntaggedMessages,
  };
  return participants;
}

async function confirmNarratorSceneParticipants(compiledScene, narratorLorebooks) {
  if (!compiledScene?.metadata?.narratorHasUntaggedMessages) return true;
  const members = narratorLorebooks?.members || [];
  const selected = new Set([
    ...(compiledScene.metadata.narratorParticipantIds || []),
    ...(narratorLorebooks?.config?.activeCastIds || []),
  ]);
  const rows = members.filter(member => !member.retired).map(member => {
    const checked = selected.has(member.id) ? " checked" : "";
    return `<label class="checkbox_label"><input type="checkbox" class="stmb-narrator-participant" value="${escapeHtml(member.id)}"${checked}> <span>${escapeHtml(member.name)}</span></label>`;
  }).join("");
  const content = `
    <h3>${escapeHtml(translate("Confirm Narrator scene cast", "STMemoryBooks_NarratorParticipants_Title"))}</h3>
    <p>${escapeHtml(translate("This scene contains legacy messages without cast metadata. Select the characters who were present; an empty selection means no individual cast members were present.", "STMemoryBooks_NarratorParticipants_Desc"))}</p>
    <div class="world_entry_form_control"><div class="flex-container flexFlowColumn">${rows}</div></div>`;
  const popup = new Popup(DOMPurify.sanitize(content), POPUP_TYPE.CONFIRM, "", {
    okButton: translate("Save", "STMemoryBooks_Save"),
    cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
  });
  if (await popup.show() !== POPUP_RESULT.AFFIRMATIVE) return false;
  compiledScene.metadata.narratorParticipantIds = Array.from(
    popup.dlg.querySelectorAll(".stmb-narrator-participant"),
  ).filter(input => input.checked).map(input => input.value);
  compiledScene.metadata.presentCharacterNames = getNarratorParticipantNames(
    { members },
    compiledScene.metadata.narratorParticipantIds,
  );
  return true;
}

function normalizeExtensionKey(value) {
  const lastSegment = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\\/g, "/")
    .split("/")
    .filter(Boolean)
    .pop();
  return String(lastSegment || "").replace(/^third-party\//, "");
}

function isStloExtensionKey(value) {
  const normalized = normalizeExtensionKey(value);
  return (
    STLO_EXTENSION_KEYS.has(normalized) ||
    normalized.includes("lorebookordering") ||
    normalized.includes("lorebook-ordering")
  );
}

function collectDisabledExtensionKeys(settingsRoot) {
  const disabled = new Set();
  if (!settingsRoot || typeof settingsRoot !== "object") {
    return disabled;
  }

  const candidates = [
    settingsRoot.disabledExtensions,
    settingsRoot.disabled_extensions,
    settingsRoot.disabledExtensionNames,
    settingsRoot.disabled_extension_names,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      for (const item of candidate) {
        disabled.add(normalizeExtensionKey(item));
      }
    } else if (candidate && typeof candidate === "object") {
      for (const [key, value] of Object.entries(candidate)) {
        if (value) {
          disabled.add(normalizeExtensionKey(key));
        }
      }
    }
  }

  return disabled;
}

function getStloExtensionState() {
  const roots = [
    extension_settings,
    window?.extension_settings,
    window?.SillyTavern?.extensionSettings,
  ].filter(Boolean);
  const disabledKeys = new Set();
  const candidates = [];

  for (const root of roots) {
    for (const key of collectDisabledExtensionKeys(root)) {
      disabledKeys.add(key);
    }

    if (!root || typeof root !== "object") {
      continue;
    }

    for (const [key, value] of Object.entries(root)) {
      if (!isStloExtensionKey(key)) {
        continue;
      }

      candidates.push({ key, value });
    }
  }

  const globalInstalled = Boolean(
    window?.SillyTavernLorebookOrdering ||
    window?.LorebookOrdering ||
    window?.STLorebookOrdering ||
    window?.STLO ||
    document?.getElementById?.("lorebook_ordering_button"),
  );
  const installed = candidates.length > 0 || globalInstalled;
  if (!installed) {
    return { installed: false, enabled: false };
  }

  const disabledByKey = candidates.some((candidate) =>
    disabledKeys.has(normalizeExtensionKey(candidate.key)),
  );
  const disabledByAnyStloKey = Array.from(disabledKeys).some((key) =>
    isStloExtensionKey(key),
  );
  const disabledBySetting = candidates.some((candidate) =>
    candidate.value &&
    typeof candidate.value === "object" &&
    (candidate.value.enabled === false || candidate.value.disabled === true),
  );

  return {
    installed: true,
    enabled: !disabledByKey && !disabledByAnyStloKey && !disabledBySetting,
  };
}

function isStloAvailableForManualGroupLorebooks() {
  const state = getStloExtensionState();
  return state.installed && state.enabled;
}

function getManualGroupBindingIssues(stmbData = null, snapshot = null) {
  const members = Array.isArray(snapshot?.members)
    ? snapshot.members
    : getValidManualGroupMembers();
  const snapshotBindings =
    snapshot?.bindings && typeof snapshot.bindings === "object" && !Array.isArray(snapshot.bindings)
      ? snapshot.bindings
      : null;
  const resolved = snapshotBindings
    ? { bindings: snapshotBindings, locksByMemberKey: snapshot?.locksByMemberKey || {} }
    : resolveManualGroupCharacterBindings({
        manualModeEnabled: true,
        members,
        chatBindings: getManualCharacterLorebookBindings(stmbData),
        locks: extension_settings.STMemoryBooks?.characterMemoryBookLocks,
      });
  const bindings = resolved.bindings;
  const canonicalLorebookName = String(
    snapshot?.canonicalLorebookName || stmbData?.manualLorebook || "",
  ).trim();
  const issues = [];

  for (const member of members) {
    const lorebookName = String(bindings[member.key] || "").trim();
    const isLocked = !!resolved.locksByMemberKey?.[member.key];
    if (!lorebookName) {
      issues.push({ member, reason: "missing" });
    } else if (!Array.isArray(world_names) || !world_names.includes(lorebookName)) {
      issues.push({
        member,
        reason: isLocked ? "locked-deleted" : "deleted",
        lorebookName,
        locked: isLocked,
      });
    }
  }

  return {
    members,
    bindings,
    locksByMemberKey: resolved.locksByMemberKey,
    canonicalLorebookName,
    issues,
  };
}

function formatManualGroupBindingIssue(issue) {
  if (issue.reason === "deleted") {
    return tr(
      "STMemoryBooks_GroupManualLorebookDeleted",
      '{{name}}: "{{lorebookName}}" not found',
      { name: issue.member.name, lorebookName: issue.lorebookName },
    );
  }

  if (issue.reason === "locked-deleted") {
    return tr(
      "STMemoryBooks_GroupLockedCharacterLorebookDeleted",
      '{{name}}: locked Memory Book "{{lorebookName}}" not found; unlock and repair this assignment',
      { name: issue.member.name, lorebookName: issue.lorebookName },
    );
  }

  return tr(
    "STMemoryBooks_GroupManualLorebookMissing",
    "{{name}}: no lorebook selected",
    { name: issue.member.name },
  );
}

async function syncStloCharacterFilterTargets(targets) {
  const safeTargets = Array.isArray(targets) ? targets : [];
  const lorebookNames = safeTargets.map((target) => target?.lorebookName);
  if (lorebookNames.length === 0) {
    return [];
  }

  return await withLorebookWriteLanes(lorebookNames, async () => {
    const results = [];
    for (const target of safeTargets) {
      const lorebookName = String(target?.lorebookName || "").trim();
      if (!lorebookName) continue;

      try {
        const lorebookData = await loadWorldInfo(lorebookName);
        if (!lorebookData) {
          throw new Error(translate(
            "Failed to load the selected lorebook.",
            "STMemoryBooks_Error_FailedToLoadSelectedLorebook",
          ));
        }

        const result = applyStloCharacterFilters(
          lorebookData,
          target.characterNames,
        );
        if (result.changed) {
          await saveWorldInfo(lorebookName, lorebookData, true);
        }
        results.push({ lorebookName, ...result });
      } catch (error) {
        throw new Error(tr(
          "STMemoryBooks_GroupCharacterLorebookStloSyncFailed",
          'Failed to update STLO character filters for "{{lorebookName}}": {{message}}',
          { lorebookName, message: error?.message || String(error) },
        ));
      }
    }
    return results;
  });
}

async function syncManualGroupStloCharacterFilters({
  members,
  bindings,
  canonicalLorebookName,
}) {
  const collected = collectStloCharacterFilterTargets(members, bindings, {
    canonicalLorebookName,
  });
  const results = await syncStloCharacterFilterTargets(collected.targets);
  return { ...collected, results };
}

async function reconcileCurrentManualGroupStloFilters(settings, context = null) {
  const resolvedContext = context || getCurrentMemoryBooksContext();
  if (isCharacterAwarenessDisabled(settings?.moduleSettings, resolvedContext)) {
    return { targets: [], conflicts: [], results: [] };
  }
  if (
    !settings?.moduleSettings?.manualModeEnabled ||
    !resolvedContext?.isGroupChat ||
    !isStloAvailableForManualGroupLorebooks()
  ) {
    return { targets: [], conflicts: [], results: [] };
  }

  const snapshot = resolvedContext?.manualGroupLorebookBindings || null;
  const stmbData = snapshot ? null : getSceneMarkers() || {};
  const { members, bindings, canonicalLorebookName } = getManualGroupBindingIssues(
    stmbData,
    snapshot,
  );
  return await syncManualGroupStloCharacterFilters({
    members,
    bindings,
    canonicalLorebookName,
  });
}

async function validateManualGroupLorebookBindingsForMemory(settings, context) {
  if (
    !shouldUseManualGroupCharacterLorebooks(settings, context)
  ) {
    return { valid: true, members: [], bindings: {} };
  }

  const snapshot = context?.manualGroupLorebookBindings || null;
  const stmbData = snapshot ? null : getSceneMarkers() || {};
  const { members, bindings, locksByMemberKey, canonicalLorebookName, issues } =
    getManualGroupBindingIssues(stmbData, snapshot);

  if (members.length === 0) {
    return {
      valid: false,
      handled: true,
      error: translate(
        "No group members are available for manual lorebook setup.",
        "STMemoryBooks_GroupLorebooksNoMembers",
      ),
    };
  }

  if (issues.length > 0) {
    const details = issues.map(formatManualGroupBindingIssue).join("; ");
    return {
      valid: false,
      handled: true,
      error: tr(
        "STMemoryBooks_GroupManualLorebooksIncomplete",
        "Group manual lorebooks are incomplete: {{details}}",
        { details },
      ),
    };
  }

  if (isStloAvailableForManualGroupLorebooks()) {
    try {
      await syncManualGroupStloCharacterFilters({
        members,
        bindings,
        canonicalLorebookName,
      });
    } catch (error) {
      return {
        valid: false,
        handled: true,
        error: error?.message || String(error),
      };
    }
  }

  return {
    valid: true,
    members,
    bindings,
    locksByMemberKey,
    manualGroupLorebookBindings: {
      members: deepClone(members),
      bindings: deepClone(bindings),
      locksByMemberKey: deepClone(locksByMemberKey),
      canonicalLorebookName,
    },
    memoryBooksContext: deepClone(context),
  };
}

function removeLorebookEntryByUid(lorebookData, uid) {
  if (!lorebookData?.entries || uid === undefined || uid === null) {
    return false;
  }

  const uidString = String(uid);
  if (Object.prototype.hasOwnProperty.call(lorebookData.entries, uidString)) {
    delete lorebookData.entries[uidString];
    return true;
  }

  for (const [entryKey, entry] of Object.entries(lorebookData.entries)) {
    if (String(entry?.uid ?? "") === uidString) {
      delete lorebookData.entries[entryKey];
      return true;
    }
  }

  return false;
}

function removeLorebookEntriesByInclusionGroup(lorebookData, inclusionGroup) {
  if (!lorebookData?.entries || !inclusionGroup) {
    return false;
  }

  let removed = false;
  for (const [entryKey, entry] of Object.entries(lorebookData.entries)) {
    if (String(entry?.group ?? "") === String(inclusionGroup)) {
      delete lorebookData.entries[entryKey];
      removed = true;
    }
  }

  return removed;
}

async function rollbackManualGroupLorebookWrites(writtenEntries, lorebookDataByName, inclusionGroup) {
  const touchedLorebooks = new Set();

  for (const written of writtenEntries) {
    const lorebookData = lorebookDataByName.get(written.lorebookName);
    if (!lorebookData) {
      continue;
    }

    if (removeLorebookEntryByUid(lorebookData, written.entryId)) {
      touchedLorebooks.add(written.lorebookName);
    }
  }

  for (const [lorebookName, lorebookData] of lorebookDataByName.entries()) {
    if (removeLorebookEntriesByInclusionGroup(lorebookData, inclusionGroup)) {
      touchedLorebooks.add(lorebookName);
    }
  }

  for (const lorebookName of touchedLorebooks) {
    await saveWorldInfo(lorebookName, lorebookDataByName.get(lorebookName), true);
    try {
      await Promise.resolve(reloadEditor(lorebookName));
    } catch (e) {
      console.warn(`STMemoryBooks: reloadEditor failed after rolling back "${lorebookName}":`, e);
    }
  }
}

function getManualGroupCopyTargets(memoryResult, options = {}) {
  const { members = [], bindings = {} } = options;
  const speakerNames = ensureGroupMemoryParticipantFilters(memoryResult, options);
  const membersByFilterName = new Map(
    members.map((member) => [member.characterFilterName, member]),
  );
  const targetsByLorebook = new Map();

  for (const speakerName of speakerNames) {
    const member = membersByFilterName.get(speakerName);
    if (!member) {
      continue;
    }

    const lorebookName = String(bindings[member.key] || "").trim();
    if (!lorebookName) {
      continue;
    }

    let target = targetsByLorebook.get(lorebookName);
    if (!target) {
      target = {
        speakerName,
        member,
        lorebookName,
        speakerNames: [],
        members: [],
      };
      targetsByLorebook.set(lorebookName, target);
    }

    if (target.speakerNames.includes(speakerName)) {
      continue;
    }
    target.speakerNames.push(speakerName);
    target.members.push(member);
  }

  return Array.from(targetsByLorebook.values());
}

function getManualGroupTouchedLorebookNames(primaryLorebookName, copyTargets = []) {
  const names = new Set();
  const primaryName = String(primaryLorebookName || "").trim();
  if (primaryName) {
    names.add(primaryName);
  }
  for (const target of copyTargets) {
    const lorebookName = String(target?.lorebookName || "").trim();
    if (lorebookName) {
      names.add(lorebookName);
    }
  }
  return Array.from(names);
}

function getMemoryWriteResultLorebookNames(addResult, fallbackName = '') {
  return Array.from(new Set([
    addResult?.lorebookName,
    ...(Array.isArray(addResult?.lorebookNames) ? addResult.lorebookNames : []),
    ...(Array.isArray(addResult?.copiedResults) ? addResult.copiedResults.map(result => result?.lorebookName) : []),
    fallbackName,
  ].map(name => String(name || '').trim()).filter(Boolean)));
}

function getManualGroupCopyTargetSpeakerNames(target, fallbackNames = []) {
  const names = normalizeCharacterFilterNamesForGroup([
    ...(Array.isArray(target?.speakerNames) ? target.speakerNames : []),
    target?.speakerName,
  ]);
  return names.length > 0
    ? names
    : normalizeCharacterFilterNamesForGroup(fallbackNames);
}

function getManualGroupCopyTargetMembers(target) {
  const members = Array.isArray(target?.members)
    ? target.members.filter(Boolean)
    : [];
  return members.length > 0
    ? members
    : (target?.member ? [target.member] : []);
}

function formatManualGroupMemberNames(members, fallback = "{{char}}") {
  const sourceMembers = Array.isArray(members)
    ? members
    : (members ? [members] : []);
  const names = sourceMembers
    .map((member) => String(member?.name || member?.characterFilterName || "").trim())
    .filter(Boolean);
  if (names.length === 0) {
    return fallback;
  }
  if (names.length === 1) return names[0];
  try {
    return new Intl.ListFormat(getCurrentLocale?.() || "en", {
      style: "long",
      type: "conjunction",
    }).format(names);
  } catch {
    return names.join(", ");
  }
}

async function getManualGroupConsolidationLorebooks(primaryLorebookName, lorebookData, manualGroupLorebooks = null, context = getCurrentMemoryBooksContext()) {
  const settings = initializeSettings();
  if (!shouldWriteMultiCharacterLorebooks(settings, context)) {
    return [{
      role: "group",
      lorebookName: primaryLorebookName,
      lorebookData,
      member: null,
      members: [],
      sameLorebook: false,
    }];
  }

  const validation = manualGroupLorebooks?.valid
    ? manualGroupLorebooks
    : await validateMultiCharacterLorebookBindingsForMemory(settings, context);
  if (!validation?.valid) {
    throw new Error(validation?.error || "Group manual lorebooks are not configured.");
  }

  const items = [{
    role: "group",
    lorebookName: primaryLorebookName,
    lorebookData,
    member: null,
    members: [],
    sameLorebook: false,
  }];
  const itemsByLorebook = new Map();
  const primaryName = String(primaryLorebookName);
  for (const member of validation.members || []) {
    const memberLorebookName = String(validation.bindings?.[member.key] || "").trim();
    if (!memberLorebookName) {
      continue;
    }

    let item = itemsByLorebook.get(memberLorebookName);
    if (!item) {
      const memberLorebookData = memberLorebookName === primaryName
        ? lorebookData
        : await loadWorldInfo(memberLorebookName);
      if (!memberLorebookData?.entries) {
        throw new Error(__st_t_tag`Lorebook "${memberLorebookName}" could not be loaded.`);
      }
      if (migrateLorebookSummarySchema(memberLorebookData)) {
        await saveWorldInfo(memberLorebookName, memberLorebookData, true);
      }
      item = {
        role: "character",
        lorebookName: memberLorebookName,
        lorebookData: memberLorebookData,
        member,
        members: [],
        sameLorebook: memberLorebookName === primaryName,
      };
      itemsByLorebook.set(memberLorebookName, item);
      items.push(item);
    }

    item.members.push(member);
  }
  return items;
}

async function confirmPartialGroupConsolidation(readyItems, skippedItems, targetLabel) {
  if (!Array.isArray(skippedItems) || skippedItems.length === 0) {
    return true;
  }

  const readyList = readyItems
    .map((item) => `<li>${escapeHtml(item.lorebookName)} (${item.count})</li>`)
    .join("");
  const skippedList = skippedItems
    .map((item) => `<li>${escapeHtml(item.lorebookName)} (${item.count}/${item.requiredMin})</li>`)
    .join("");
  const content = `
    <h3>${escapeHtml(translate("Some lorebooks are below the threshold", "STMemoryBooks_GroupConsolidation_PartialTitle"))}</h3>
    <p>${escapeHtml(tr("STMemoryBooks_GroupConsolidation_PartialDesc", "Some bound lorebooks do not have enough eligible entries to create a {{targetLabel}}. Continue with the ready lorebooks?", { targetLabel }))}</p>
    <div class="world_entry_form_control">
      <strong>${escapeHtml(translate("Ready", "STMemoryBooks_Ready"))}</strong>
      <ul>${readyList}</ul>
      <strong>${escapeHtml(translate("Skipped", "STMemoryBooks_Skipped"))}</strong>
      <ul>${skippedList}</ul>
    </div>
  `;
  const popup = new Popup(DOMPurify.sanitize(content), POPUP_TYPE.CONFIRM, "", {
    okButton: translate("Continue", "STMemoryBooks_Continue"),
    cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
  });
  return await popup.show() === POPUP_RESULT.AFFIRMATIVE;
}

function getEntryCanonicalNumber(entry) {
  if (!entry || typeof entry !== "object") return null;
  const direct = Number(entry.STMB_canonicalMemoryNumber ?? entry.STMB_memoryNumber);
  if (Number.isFinite(direct) && direct > 0) return Math.trunc(direct);
  const title = String(entry.comment || "");
  const bracket = title.match(/\[(\d+)\]/);
  if (bracket) return Number(bracket[1]);
  const leading = title.match(/^(\d+)[\s-]/);
  if (leading) return Number(leading[1]);
  return null;
}

function withCharacterGapMarkers(entries, groupLorebookData, memberOrMembers) {
  const selectedEntries = Array.isArray(entries) ? entries : [];
  const members = Array.isArray(memberOrMembers)
    ? memberOrMembers.filter(Boolean)
    : (memberOrMembers ? [memberOrMembers] : []);
  if (members.length === 0 || selectedEntries.length === 0) {
    return selectedEntries;
  }

  const selectedNumbers = selectedEntries
    .map(getEntryCanonicalNumber)
    .filter((number) => Number.isFinite(number) && number > 0);
  if (selectedNumbers.length < 2) {
    return selectedEntries;
  }

  const minNumber = Math.min(...selectedNumbers);
  const maxNumber = Math.max(...selectedNumbers);
  const selectedSet = new Set(selectedNumbers.map(Number));
  const groupNumbers = identifyMemoryEntries(groupLorebookData)
    .map((item) => Number(item.number))
    .filter((number) => Number.isFinite(number) && number >= minNumber && number <= maxNumber);
  const markerNumbers = groupNumbers.filter((number) => !selectedSet.has(number));
  if (markerNumbers.length === 0) {
    return selectedEntries;
  }

  const characterName = formatManualGroupMemberNames(members);
  const markerText = tr(
    "STMemoryBooks_GroupConsolidation_GapPrompt",
    "Some summaries are omitted because {{characterName}} did not participate in them. Treat each omission as a chronological gap, not as context the listed character or characters should know.",
    { characterName },
  );
  const markerKey = members
    .map((member) => String(member?.key || member?.characterFilterName || member?.name || "").trim())
    .filter(Boolean)
    .join("-");
  const markers = markerNumbers.map((number) => ({
    __stmbGapMarker: true,
    id: `gap-${markerKey || characterName}-${number}`,
    order: number - 0.5,
    title: tr(
      "STMemoryBooks_GroupConsolidation_GapTitle",
      "Skipped summaries before {{number}}",
      { number: String(number).padStart(3, "0") },
    ),
    content: markerText,
  }));

  return [...selectedEntries, ...markers].sort((a, b) => {
    const aOrder = a.__stmbGapMarker ? a.order : getEntryCanonicalNumber(a) || 0;
    const bOrder = b.__stmbGapMarker ? b.order : getEntryCanonicalNumber(b) || 0;
    return aOrder - bOrder;
  });
}

async function withLorebookWriteLanes(lorebookNames, task) {
  const names = Array.from(new Set(
    (Array.isArray(lorebookNames) ? lorebookNames : [])
      .map((name) => String(name || "").trim())
      .filter(Boolean),
  )).sort((a, b) => a.localeCompare(b));

  const runAt = async (index) => {
    if (index >= names.length) {
      return await task();
    }
    return await withStmbWriteLane(
      { type: "lorebook", name: names[index] },
      () => runAt(index + 1),
    );
  };

  return await runAt(0);
}

async function addMemoryToManualGroupLorebooks(memoryResult, lorebookValidation, options = {}) {
  const primaryLorebookName = String(lorebookValidation?.name || "").trim();
  const copyTargets = (Array.isArray(options.copyTargets)
    ? options.copyTargets
    : getManualGroupCopyTargets(memoryResult, options));
  const touchedLorebookNames = getManualGroupTouchedLorebookNames(
    lorebookValidation.name,
    copyTargets,
  );

  if (!options.writeLanesHeld) {
    return await withLorebookWriteLanes(touchedLorebookNames, () =>
      addMemoryToManualGroupLorebooks(memoryResult, lorebookValidation, {
        ...options,
        copyTargets,
        writeLanesHeld: true,
      }),
    );
  }

  const context = options.memoryBooksContext || getCurrentMemoryBooksContext();
  const applyNativeCharacterFilters = options.applyNativeCharacterFilters !== false;
  if (applyNativeCharacterFilters) ensureGroupMemoryParticipantFilters(memoryResult, options);
  const inclusionGroup = createCanonicalMemoryInclusionGroup(
    memoryResult,
    lorebookValidation.data,
    context,
  );
  const lorebookDataByName = new Map();
  for (const target of copyTargets) {
    if (lorebookDataByName.has(target.lorebookName)) {
      continue;
    }

    const lorebookData = target.lorebookName === lorebookValidation.name
      ? lorebookValidation.data
      : await loadWorldInfo(target.lorebookName);
    if (!lorebookData) {
      const memberNames = formatManualGroupMemberNames(getManualGroupCopyTargetMembers(target), target.lorebookName);
      throw new Error(__st_t_tag`Failed to load manual lorebook "${target.lorebookName}" for ${memberNames}.`);
    }

    lorebookDataByName.set(target.lorebookName, lorebookData);
  }
  lorebookDataByName.set(lorebookValidation.name, lorebookValidation.data);

  const baseEntryMetadata = getCanonicalMemoryCopyMetadata({
    inclusionGroup,
    canonicalLorebookName: lorebookValidation.name,
  });
  Object.assign(baseEntryMetadata, buildManualGroupRoleMetadata("group"));
  if (Array.isArray(options.narratorParticipantIds)) {
    baseEntryMetadata.STMB_narratorParticipantIds = [...options.narratorParticipantIds];
  }

  const addResult = await addMemoryToLorebook(memoryResult, lorebookValidation, {
    updateHighestMemoryProcessed: false,
    ...(options.primaryAddOptions || {}),
    inclusionGroup,
    characterFilterNames: applyNativeCharacterFilters ? memoryResult.metadata.characterFilterNames : undefined,
    entryMetadata: baseEntryMetadata,
  });

  if (!addResult.success) {
    return addResult;
  }

  const canonicalEntry = Object.values(lorebookValidation.data?.entries || {})
    .find((entry) => String(entry?.uid ?? "") === String(addResult.entryId));
  if (canonicalEntry) {
    canonicalEntry.STMB_canonicalEntryUid = addResult.entryId;
  }

  const writtenEntries = [{
    lorebookName: addResult.lorebookName,
    entryId: addResult.entryId,
    entryTitle: addResult.entryTitle,
    inclusionGroup,
  }];
  const copiedResults = [];

  try {
    for (const target of copyTargets) {
      const targetMemoryResult = options.characterMemoryResultsByLorebookName instanceof Map
        ? options.characterMemoryResultsByLorebookName.get(target.lorebookName)
        : null;
      const ownerIds = getManualGroupCopyTargetSpeakerNames(target);
      const sharesCanonicalLorebook = target.lorebookName === primaryLorebookName;
      const characterFilterNames = applyNativeCharacterFilters
        ? targetMemoryResult?.metadata?.characterFilterNames ||
          getManualGroupCopyTargetSpeakerNames(target, memoryResult.metadata?.characterFilterNames)
        : undefined;
      const copyResult = await addMemoryToLorebook(
        deepClone(targetMemoryResult || memoryResult),
        { valid: true, name: target.lorebookName, data: lorebookDataByName.get(target.lorebookName) },
        {
          inclusionGroup,
          entryTitle: targetMemoryResult ? undefined : addResult.entryTitle,
          characterFilterNames,
          entryMetadata: {
            ...getCanonicalMemoryCopyMetadata({
              inclusionGroup,
              canonicalLorebookName: lorebookValidation.name,
              canonicalEntryId: addResult.entryId,
            }),
            STMB_canonical: false,
            ...buildManualGroupRoleMetadata("character", {
              prioritizeCharacter: sharesCanonicalLorebook,
            }),
            ...(applyNativeCharacterFilters ? {} : { STMB_narratorOwnerIds: ownerIds }),
          },
          autoHide: false,
          updateHighestMemoryProcessed: false,
          refreshEditor: false,
          showNotification: false,
        },
      );

      if (!copyResult.success) {
        throw new Error(copyResult.error || __st_t_tag`Failed to add memory copy to "${target.lorebookName}".`);
      }

      writtenEntries.push({
        lorebookName: copyResult.lorebookName,
        entryId: copyResult.entryId,
        entryTitle: copyResult.entryTitle,
        inclusionGroup,
      });
      copiedResults.push(copyResult);
    }

    if (canonicalEntry) {
      await saveWorldInfo(lorebookValidation.name, lorebookValidation.data, true);
    }
  } catch (error) {
    try {
      await rollbackManualGroupLorebookWrites(writtenEntries, lorebookDataByName, inclusionGroup);
    } catch (rollbackError) {
      console.error("STMemoryBooks: Failed to roll back partial manual group lorebook writes:", rollbackError);
      return {
        success: false,
        error: error.message,
        message: error.message,
        inclusionGroup,
        partialFailure: true,
        rollbackSucceeded: false,
        writtenEntries,
        rollbackError: rollbackError.message,
      };
    }

    return {
      success: false,
      error: error.message,
      message: error.message,
      inclusionGroup,
      partialFailure: false,
      rollbackSucceeded: true,
      writtenEntries,
    };
  }

  return {
    ...addResult,
    inclusionGroup,
    copiedCount: copiedResults.length,
    copiedResults,
  };
}

function shouldGenerateCharacterFocusedManualGroupMemories(settings, context, profileSettings) {
  return !!(
    profileSettings?.useGroupSpecificPrompts &&
    (context?.isNarratorMode || shouldUseManualGroupCharacterLorebooks(settings, context))
  );
}

async function generateCharacterFocusedManualGroupMemories({
  compiledScene,
  groupMemoryResult,
  profileSettings,
  manualGroupLorebooks,
  tokenThreshold,
  signal = null,
  copyTargets = null,
  applyNativeCharacterFilters = true,
}) {
  copyTargets = Array.isArray(copyTargets)
    ? copyTargets
    : getManualGroupCopyTargets(groupMemoryResult, manualGroupLorebooks);
  const characterMemoryResultsByLorebookName = new Map();
  if (!Array.isArray(copyTargets) || copyTargets.length === 0) {
    return { copyTargets, characterMemoryResultsByLorebookName };
  }

  for (const target of copyTargets) {
    const targetSpeakerNames = getManualGroupCopyTargetSpeakerNames(target);
    if (targetSpeakerNames.length !== 1) {
      continue;
    }

    const speakerName = targetSpeakerNames[0];
    const member = getManualGroupCopyTargetMembers(target)[0] || target?.member;
    const characterName = String(member?.name || speakerName || member?.characterFilterName || "").trim();
    if (!characterName || !target?.lorebookName) {
      continue;
    }

    const characterScene = deepClone(compiledScene);
    characterScene.metadata = {
      ...(characterScene.metadata || {}),
      characterName,
      stmbPromptTarget: "character",
      characterFilterNames: applyNativeCharacterFilters ? [speakerName] : undefined,
      narratorParticipantIds: applyNativeCharacterFilters ? undefined : [speakerName],
    };

    const characterMemory = await createMemory(characterScene, profileSettings, {
      tokenWarningThreshold: tokenThreshold,
      signal,
    });
    if (applyNativeCharacterFilters) {
      ensureGroupMemoryParticipantFilters(characterMemory, { characterFilterNames: [speakerName] });
    }
    characterMemoryResultsByLorebookName.set(target.lorebookName, characterMemory);
  }

  return { copyTargets, characterMemoryResultsByLorebookName };
}

/**
 * Extract and validate settings from confirmation popup or defaults
 */
async function showAndGetMemorySettings(
  sceneData,
  lorebookValidation,
  selectedProfileIndex = null,
  options = {},
) {
  const settings = initializeSettings();
  const tokenThreshold = settings.moduleSettings.tokenWarningThreshold ?? 30000;
  const showTokenWarning = sceneData.estimatedTokens > tokenThreshold;
  const shouldShowConfirmation = !settings.moduleSettings.alwaysUseDefault || showTokenWarning;

  let confirmationResult = null;

  if (shouldShowConfirmation) {
    // Use the passed profile index, or fall back to default
    const profileIndex =
      selectedProfileIndex !== null
        ? selectedProfileIndex
        : getChatProfileIndex(settings);

    // Show simplified confirmation popup with selected profile
    confirmationResult = await showConfirmationPopup(
      sceneData,
      settings,
      getUIModelSettings(),
      getCurrentApiInfo(),
      chat_metadata,
      profileIndex,
      options,
    );

    if (!confirmationResult.confirmed) {
      return null; // User cancelled
    }
  } else {
    // Use the selected profile when provided; otherwise use the default profile without confirmation.
    const profileIndex =
      selectedProfileIndex !== null
        ? selectedProfileIndex
        : getChatProfileIndex(settings);
    const selectedProfile = settings.profiles[profileIndex] || settings.profiles[getChatProfileIndex(settings)];
    confirmationResult = {
      confirmed: true,
      profileSettings: {
        ...selectedProfile,
        effectivePrompt: await getEffectivePromptAsync(selectedProfile),
      },
      advancedOptions: {
        memoryCount: clampInt(settings.moduleSettings.defaultMemoryCount ?? 0, 0, 7),
        overrideSettings: false,
      },
    };
  }

  // Build effective connection settings
  const { profileSettings, advancedOptions } = confirmationResult;

  // Check if this profile should dynamically use ST settings
  if (
    profileSettings?.connection?.api === "current_st" ||
    advancedOptions.overrideSettings
  ) {
    const currentApiInfo = getCurrentApiInfo();
    const currentSettings = getUIModelSettings();

    profileSettings.effectiveConnection = {
      api: currentApiInfo.completionSource || "openai",
      model: currentSettings.model || "",
      temperature: currentSettings.temperature ?? 0.7,
    };

    if (profileSettings.useDynamicSTSettings) {
      console.log(
        "STMemoryBooks: Using dynamic ST settings profile - current settings:",
        profileSettings.effectiveConnection,
      );
    } else {
      console.log(
        "STMemoryBooks: Using current SillyTavern settings override for memory creation",
      );
    }
  } else {
    profileSettings.effectiveConnection = { ...profileSettings.connection };
    console.log(
      "STMemoryBooks: Using profile connection settings for memory creation",
    );
  }

  return {
    profileSettings,
    summaryCount: advancedOptions.memoryCount ?? 0,
    // Carry the acknowledged warning through generation and serialized job retries.
    tokenThreshold: showTokenWarning ? Number.MAX_SAFE_INTEGER : tokenThreshold,
    settings,
  };
}

async function validateNarratorLorebookBindingsForMemory(context) {
  if (!context?.isNarratorMode) return { valid: true, members: [], bindings: {} };
  const snapshot = context?.manualGroupLorebookBindings?.isNarratorMode
    ? context.manualGroupLorebookBindings
    : null;
  const canonicalLorebookName = String(
    snapshot?.canonicalLorebookName || await getEffectiveLorebookName() || "",
  ).trim();
  const config = snapshot
    ? {
        version: 1,
        enabled: true,
        members: snapshot.members || [],
        activeCastIds: snapshot.activeCastIds || [],
      }
    : getCurrentNarratorConfig();
  const validation = validateNarratorBindings(config, canonicalLorebookName, world_names || []);
  if (!canonicalLorebookName) {
    return { valid: false, handled: true, error: translate("Narrator Mode requires a canonical Memory Book.", "STMemoryBooks_NarratorNeedsCanonical") };
  }
  if (!validation.valid) {
    return { valid: false, handled: true, error: validation.issues.map(formatNarratorBindingIssue).join("; ") };
  }
  const members = config.members.map(member => ({
    ...deepClone(member),
    key: member.id,
    characterFilterName: member.id,
  }));
  const bindings = Object.fromEntries(members.map(member => [member.id, member.lorebookName]));
  const bindingSnapshot = {
    isNarratorMode: true,
    members: deepClone(members),
    bindings: deepClone(bindings),
    canonicalLorebookName,
  };
  return {
    valid: true,
    isNarratorMode: true,
    config: deepClone(config),
    members,
    bindings,
    canonicalLorebookName,
    manualGroupLorebookBindings: bindingSnapshot,
    memoryBooksContext: deepClone(context),
  };
}

function hasManualGroupCharacterLorebookBindings(context) {
  const snapshotBindings = context?.manualGroupLorebookBindings?.bindings;
  const bindings = snapshotBindings && typeof snapshotBindings === "object"
    ? snapshotBindings
    : createManualGroupLorebookBindingSnapshot().bindings;
  return Object.values(bindings || {}).some(value => String(value || "").trim());
}

function shouldUseManualGroupCharacterLorebooks(settings, context) {
  return !!(
    !isCharacterAwarenessDisabled(settings?.moduleSettings, context) &&
    settings?.moduleSettings?.manualModeEnabled &&
    context?.isGroupChat &&
    (
      isStloAvailableForManualGroupLorebooks() ||
      hasManualGroupCharacterLorebookBindings(context)
    )
  );
}

function shouldWriteMultiCharacterLorebooks(settings, context) {
  return !!(
    context?.isNarratorMode ||
    shouldUseManualGroupCharacterLorebooks(settings, context)
  );
}

function getMultiCharacterCopyTargets(memoryResult, validation, context) {
  return context?.isNarratorMode
    ? buildNarratorCopyTargets(validation?.config, memoryResult?.metadata?.narratorParticipantIds)
    : getManualGroupCopyTargets(memoryResult, validation);
}

function getMultiCharacterWriteOptions(validation, memoryResult, context, extra = {}) {
  return {
    ...validation,
    ...extra,
    applyNativeCharacterFilters: !context?.isNarratorMode,
    narratorParticipantIds: context?.isNarratorMode
      ? [...(memoryResult?.metadata?.narratorParticipantIds || [])]
      : undefined,
  };
}

async function validateMultiCharacterLorebookBindingsForMemory(settings, context) {
  return context?.isNarratorMode
    ? await validateNarratorLorebookBindingsForMemory(context)
    : await validateManualGroupLorebookBindingsForMemory(settings, context);
}

function getCurrentLorebookEditorName() {
  const index = Number($("#world_editor_select").val());
  if (Number.isInteger(index) && index >= 0 && world_names[index]) {
    return world_names[index];
  }
  return String($("#world_editor_select option:selected").text() || "").trim();
}

function getRegenerationDisabledMessage(eligibility) {
  switch (eligibility?.reason) {
    case "active-parent":
      return translate(
        "Delete the parent consolidation before regenerating this entry.",
        "STMemoryBooks_Regeneration_BlockedByParent",
      );
    case "missing-sources":
    case "wrong-source-tier":
      return translate(
        "The complete set of source entries cannot be recovered.",
        "STMemoryBooks_Regeneration_MissingSources",
      );
    case "missing-number":
      return translate(
        "The original memory number cannot be determined.",
        "STMemoryBooks_Regeneration_MissingNumber",
      );
    case "missing-range":
      return translate(
        "The original chat range is missing or invalid.",
        "STMemoryBooks_Regeneration_MissingRange",
      );
    case "invalid-sideprompt-snapshot":
      return translate(
        "The saved side-prompt run snapshot is invalid. Run the side prompt again to replace it.",
        "STMemoryBooks_SidePromptRegeneration_InvalidSnapshot",
      );
    case "missing-sideprompt-snapshot":
      return translate(
        "Run this side prompt once to enable regeneration.",
        "STMemoryBooks_SidePromptRegeneration_MissingSnapshot",
      );
    default:
      return translate(
        "This entry cannot be regenerated.",
        "STMemoryBooks_Regeneration_Unavailable",
      );
  }
}

function scheduleLorebookRegenerationActionsRefresh() {
  clearTimeout(lorebookRegenerationRefreshTimer);
  lorebookRegenerationRefreshTimer = setTimeout(() => {
    void refreshLorebookRegenerationActions();
  }, 80);
}

async function refreshLorebookRegenerationActions() {
  const lorebookName = getCurrentLorebookEditorName();
  const rows = Array.from(document.querySelectorAll("#world_popup_entries_list .world_entry"));
  if (!lorebookName || rows.length === 0) return;

  let lorebookData = null;
  try {
    lorebookData = await loadWorldInfo(lorebookName);
  } catch {
    return;
  }
  if (!lorebookData?.entries || lorebookName !== getCurrentLorebookEditorName()) return;

  const regenerationIndexes = buildRegenerationIndexes(lorebookData);
  for (const row of rows) {
    const uid = row.dataset.uid ?? row.getAttribute("uid");
    const entry = getEntryByUid(lorebookData, uid, regenerationIndexes);
    const uidDisplay = row.querySelector(".world_entry_form_uid_value");
    if (!entry || !uidDisplay) continue;
    if (Object.hasOwn(entry, CLIP_REVIEW_METADATA_KEY)) continue;
    let eligibility = getRegenerationEligibility(entry, lorebookData, regenerationIndexes);
    const isSidePrompt = eligibility.kind === "sidePrompt" || isSidePromptEntryTitle(entry.comment);
    if (entry.stmemorybooks !== true && !isSidePrompt) continue;
    if (isSidePrompt && !Object.hasOwn(entry, SIDE_PROMPT_REGENERATION_METADATA_KEY)) {
      eligibility = { eligible: false, reason: "missing-sideprompt-snapshot" };
    }

    let button = row.querySelector(".stmb-regenerate-entry");
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "menu_button stmb-regenerate-entry";
      button.innerHTML = '<i class="fa-solid fa-rotate-right"></i> <span></span>';
      uidDisplay.insertAdjacentElement("afterend", button);
    }
    button.dataset.lorebookName = lorebookName;
    button.dataset.entryUid = String(uid);
    button.dataset.entryKind = isSidePrompt ? "sidePrompt" : "memory";
    const buttonText = isSidePrompt
      ? translate("Regenerate side prompt", "STMemoryBooks_SidePromptRegeneration_Button")
      : translate("Regenerate memory", "STMemoryBooks_Regeneration_Button");
    const buttonLabel = button.querySelector("span");
    if (buttonLabel && buttonLabel.textContent !== buttonText) {
      buttonLabel.textContent = buttonText;
    }
    button.disabled = !eligibility.eligible;
    button.title = eligibility.eligible
      ? translate(
          "Generate a replacement using current settings. Approval is always required.",
          "STMemoryBooks_Regeneration_ButtonTooltip",
        )
      : getRegenerationDisabledMessage(eligibility);
  }
}

function initializeLorebookRegenerationObserver() {
  if (lorebookRegenerationObserver) return;
  const observerRoot = document.querySelector("#world_popup_entries_list");
  if (!observerRoot) return;
  lorebookRegenerationObserver = new MutationObserver(scheduleLorebookRegenerationActionsRefresh);
  lorebookRegenerationObserver.observe(observerRoot, { childList: true, subtree: true });
  $("#world_editor_select").on("change.stmb-regeneration", scheduleLorebookRegenerationActionsRefresh);
  scheduleLorebookRegenerationActionsRefresh();
}

function cleanupLorebookRegenerationObserver() {
  lorebookRegenerationObserver?.disconnect();
  lorebookRegenerationObserver = null;
  clearTimeout(lorebookRegenerationRefreshTimer);
  lorebookRegenerationRefreshTimer = null;
  $("#world_editor_select").off(".stmb-regeneration");
}

function fingerprintChatRange(start, end) {
  return fingerprintRegenerationValue(
    chat.slice(start, end + 1).map((message, offset) => ({
      messageId: start + offset,
      message,
    })),
  );
}

async function showRegenerationVisibilityGuidance(start, end, entryKind = "memory") {
  const path = translate(
    'Memory Books → General Settings → Token Saving (Hide/Unhide Messages) → "Unhide hidden messages for memory generation (runs /unhide X-Y)"',
    "STMemoryBooks_Regeneration_UnhideSettingPath",
  );
  const noVisibleBody = entryKind === "sidePrompt"
    ? tr(
        "STMemoryBooks_SidePromptRegeneration_NoVisibleBody",
        "Messages {{start}}-{{end}} are all hidden. Restore their visibility manually, or enable this setting: {{path}}. Then click Regenerate side prompt again.",
        { start, end, path },
      )
    : tr(
        "STMemoryBooks_Regeneration_NoVisibleBody",
        "Messages {{start}}-{{end}} are all hidden. Restore their visibility manually, or enable this setting: {{path}}. Then click Regenerate memory again.",
        { start, end, path },
      );
  const content = DOMPurify.sanitize(`
    <h3>${escapeHtml(translate("No visible messages in the original range", "STMemoryBooks_Regeneration_NoVisibleTitle"))}</h3>
    <p>${escapeHtml(noVisibleBody)}</p>
  `);
  const popup = new Popup(content, POPUP_TYPE.TEXT, "", {
    okButton: false,
    cancelButton: translate("Close", "STMemoryBooks_Close"),
    customButtons: [{
      text: translate("Open General Settings", "STMemoryBooks_Regeneration_OpenGeneralSettings"),
      result: POPUP_RESULT.CUSTOM1,
      classes: ["menu_button"],
      action: null,
    }],
  });
  markStmbPopup(popup);
  const result = await popup.show();
  if (result === POPUP_RESULT.CUSTOM1) {
    await showGeneralSettingsPopup({ focusControlId: "stmb-unhide-before-memory" });
  }
}

function getCurrentChatLorebookNames(settings, { forChildRollback = false } = {}) {
  const names = new Set();
  const add = value => {
    const name = String(value || "").trim();
    if (name) names.add(name);
  };
  const manualMode = settings?.moduleSettings?.manualModeEnabled;
  if (!forChildRollback || !manualMode) add(chat_metadata?.[METADATA_KEY]);
  const markers = getSceneMarkers() || {};
  if (manualMode) {
    const primary = getCurrentManualLorebookResolution({ settings, markers });
    if (forChildRollback && primary.source === "character-lock") return null;
    add(primary.lorebookName);
    const groupSnapshot = createManualGroupLorebookBindingSnapshot(markers);
    if (forChildRollback && Object.keys(groupSnapshot.locksByMemberKey || {}).length > 0) return null;
    Object.values(groupSnapshot.bindings || {}).forEach(add);
  }
  const context = getCurrentMemoryBooksContext();
  if (context.isNarratorMode) {
    getCurrentNarratorConfig().members.forEach(member => add(member.lorebookName));
  }
  return names;
}

async function findLinkedManualGroupEntries(lorebookName, entry) {
  if (!hasLinkedManualGroupMetadata(entry)) return [];

  const markers = getSceneMarkers() || {};
  const groupSnapshot = createManualGroupLorebookBindingSnapshot(markers);
  const narratorBooks = getCurrentMemoryBooksContext().isNarratorMode
    ? getCurrentNarratorConfig().members.map(member => member.lorebookName)
    : [];
  const candidates = new Set([
    String(entry?.STMB_canonicalLorebook || "").trim(),
    String(markers.manualLorebook || "").trim(),
    ...Object.values(groupSnapshot.bindings || {})
      .map(value => String(value || "").trim()),
    ...narratorBooks.map(value => String(value || "").trim()),
  ]);
  candidates.delete("");

  const linked = [];
  for (const candidateName of candidates) {
    try {
      const candidateData = await loadWorldInfo(candidateName);
      const matches = Object.entries(candidateData?.entries || {})
        .filter(([entryKey, candidate]) => {
          const candidateUid = String(candidate?.uid ?? entryKey);
          if (candidateName === lorebookName && candidateUid === String(entry?.uid ?? "")) {
            return false;
          }
          return isLinkedManualGroupEntry(entry, candidate, lorebookName);
        });
      for (const [entryKey, candidateEntry] of matches) {
        linked.push({
          lorebookName: candidateName,
          entryUid: String(candidateEntry?.uid ?? entryKey),
        });
      }
    } catch {}
  }
  return linked;
}

async function showGroupRegenerationScopePopup(linkedEntries) {
  const count = Array.isArray(linkedEntries) ? linkedEntries.length : 0;
  const content = DOMPurify.sanitize(`
    <h3>${escapeHtml(translate("Regenerate linked group memory", "STMemoryBooks_Regeneration_GroupChoiceTitle"))}</h3>
    <p>${escapeHtml(tr(
      "STMemoryBooks_Regeneration_GroupChoiceBody",
      "This group-chat memory has {{count}} linked character entries. What should be regenerated?",
      { count },
    ))}</p>
  `);
  const popup = new Popup(content, POPUP_TYPE.TEXT, "", {
    okButton: false,
    cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
    customButtons: [
      {
        text: translate(
          "Regenerate this entry only",
          "STMemoryBooks_Regeneration_GroupChoiceEntryOnly",
        ),
        result: POPUP_RESULT.CUSTOM1,
        classes: ["menu_button"],
      },
      {
        text: translate(
          "Regenerate this entry and the characters' entries",
          "STMemoryBooks_Regeneration_GroupChoiceAll",
        ),
        result: POPUP_RESULT.CUSTOM2,
        classes: ["menu_button"],
      },
    ],
  });
  markStmbPopup(popup);
  const result = await popup.show();
  if (result === POPUP_RESULT.CUSTOM1) return "entry";
  if (result === POPUP_RESULT.CUSTOM2) return "all";
  return "cancel";
}

function getCurrentSummaryTitleFormat(tier) {
  return Number(tier) === 1
    ? extension_settings?.STMemoryBooks?.arcTitleFormat || getDefaultSummaryTitleFormat(tier)
    : getDefaultSummaryTitleFormat(tier);
}

async function prepareBaseRegenerationDraft(lorebookName, lorebookData, entry, eligibility, options = {}) {
  const settings = initializeSettings();
  const currentSceneRequest = createSceneRequest(eligibility.sceneStart, eligibility.sceneEnd);
  if (!isRegenerationSourceChatCurrent(
    entry,
    lorebookName,
    currentSceneRequest.chatId,
    getCurrentChatLorebookNames(settings),
  )) {
    throw new Error(translate(
      "This memory does not belong to the current chat. Open its source chat before regenerating it.",
      "STMemoryBooks_Regeneration_WrongChat",
    ));
  }
  if (!validateSceneMemoryRange(eligibility.sceneStart, eligibility.sceneEnd)) return null;

  const visibility = await preflightRegenerationVisibility({
    messages: chat,
    start: eligibility.sceneStart,
    end: eligibility.sceneEnd,
    unhideBeforeMemory: !!settings.moduleSettings?.unhideBeforeMemory,
    executeUnhide: async (start, end) => {
      await executeSlashCommands(`/unhide ${start}-${end}`);
    },
  });
  if (!visibility.ok) {
    if (visibility.error) {
      console.warn("STMemoryBooks: regeneration /unhide failed:", visibility.error);
    }
    await showRegenerationVisibilityGuidance(eligibility.sceneStart, eligibility.sceneEnd);
    return null;
  }

  const compiledScene = compileScene(currentSceneRequest);
  const sceneValidation = validateCompiledScene(compiledScene);
  if (!sceneValidation.valid) {
    throw new Error(`Scene compilation failed: ${sceneValidation.errors.join(", ")}`);
  }
  const sourceChatFingerprint = fingerprintChatRange(
    eligibility.sceneStart,
    eligibility.sceneEnd,
  );
  let effectiveSettings = options.regenerationSettings || null;
  if (!effectiveSettings) {
    const sceneStats = await getSceneStats(compiledScene);
    const sceneData = {
      ...sceneStats,
      sceneStart: eligibility.sceneStart,
      sceneEnd: eligibility.sceneEnd,
      messageCount: compiledScene.messages.length,
    };
    const availableContext = selectPreviousMemoryContext(
      lorebookData,
      entry.uid,
      Number.MAX_SAFE_INTEGER,
    ).actualCount;
    effectiveSettings = await showAndGetMemorySettings(
      sceneData,
      { valid: true, name: lorebookName, data: lorebookData },
      null,
      {
        availableMemories: availableContext,
        fetchPreviousSummaries: count => selectPreviousMemoryContext(lorebookData, entry.uid, count),
      },
    );
  }
  if (!effectiveSettings) return null;

  const { profileSettings, summaryCount, tokenThreshold } = effectiveSettings;
  const preparedProfileSettings = options.snapshotProfile && !options.regenerationSettings
    ? await snapshotProfilePrompts(profileSettings, options.memoryBooksContext)
    : profileSettings;
  const fallbackTitleFormat = effectiveSettings.titleFormat || effectiveSettings.settings?.titleFormat;
  const context = options.memoryBooksContext || getCurrentMemoryBooksContext();
  const characterNames = !isCharacterAwarenessDisabled({}, context) && Array.isArray(entry?.characterFilter?.names)
    ? entry.characterFilter.names.filter(Boolean)
    : [];
  const narratorOwnerIds = Array.isArray(entry?.STMB_narratorOwnerIds)
    ? entry.STMB_narratorOwnerIds.filter(Boolean)
    : [];
  const narratorParticipantIds = narratorOwnerIds.length > 0
    ? narratorOwnerIds
    : (Array.isArray(entry?.STMB_narratorParticipantIds) ? entry.STMB_narratorParticipantIds.filter(Boolean) : []);
  const narratorConfig = context?.isNarratorMode ? getCurrentNarratorConfig() : null;
  compiledScene.metadata = {
    ...(compiledScene.metadata || {}),
    groupName: context?.groupName || compiledScene.metadata?.groupName,
    stmbPromptTarget: characterNames.length === 1 || narratorOwnerIds.length === 1
      ? "character"
      : context?.isMultiCharacter ? "group" : "character",
    characterFilterNames: characterNames,
    narratorParticipantIds,
    ...(context?.isNarratorMode ? {
      presentCharacterNames: getNarratorParticipantNames(narratorConfig, narratorParticipantIds),
    } : {}),
  };
  const additionalContext = await resolveAdditionalContextSnapshot(profileSettings, {
    blockingPrompt: true,
  });
  if (additionalContext.cancelled) return null;
  compiledScene.additionalContextEntries = additionalContext.entries;
  applyGroupMemoryPolicy(compiledScene, {}, context);
  compiledScene.previousSummariesContext = selectPreviousMemoryContext(
    lorebookData,
    entry.uid,
    summaryCount,
  ).summaries;

  return {
    kind: "memory",
    compiledScene,
    profileSettings: preparedProfileSettings,
    tokenThreshold,
    fallbackTitleFormat,
    regenerationSettings: {
      profileSettings: preparedProfileSettings,
      summaryCount,
      tokenThreshold,
      titleFormat: fallbackTitleFormat,
    },
    sequenceNumber: eligibility.sequenceNumber,
    sourceUids: [],
    sourceFingerprints: {},
    sourceChatRange: {
      start: eligibility.sceneStart,
      end: eligibility.sceneEnd,
    },
    sourceChatFingerprint,
  };
}

async function generateBaseRegenerationDraft(prepared, task) {
  const isQueued = typeof task.throwIfCancelled === "function";
  if (!isQueued) {
    toastr.info(
      translate("Regenerating memory...", "STMemoryBooks_Regeneration_Working"),
      "STMemoryBooks",
      { timeOut: 0 },
    );
  }
  // Direct regeneration uses the legacy global profile hook. Queued generation
  // follows the existing queued-memory path and relies on its captured profile.
  if (!isQueued) {
    currentProfile = prepared.profileSettings;
  }
  const memoryResult = await createMemory(prepared.compiledScene, prepared.profileSettings, {
    tokenWarningThreshold: prepared.tokenThreshold,
    signal: task.signal,
  });
  task.throwIfStopped?.();
  task.throwIfCancelled?.();
  const titleFormat = memoryResult.titleFormat ||
    prepared.profileSettings.titleFormat ||
    prepared.fallbackTitleFormat;
  return {
    generatedTitle: String(memoryResult.extractedTitle || "").trim(),
    generatedContent: String(memoryResult.content || "").trim(),
    generatedKeywords: Array.isArray(memoryResult.suggestedKeys) ? memoryResult.suggestedKeys : [],
    formatTitle: semanticTitle => generateEntryTitleAtNumber(
      titleFormat,
      { ...memoryResult, extractedTitle: semanticTitle },
      prepared.sequenceNumber,
      { forceNumber: true },
    ),
    sourceUids: prepared.sourceUids,
    sourceFingerprints: prepared.sourceFingerprints,
    sourceChatRange: prepared.sourceChatRange,
    sourceChatFingerprint: prepared.sourceChatFingerprint,
  };
}

async function prepareConsolidationRegenerationDraft(lorebookData, eligibility, options = {}) {
  const sources = eligibility.sourceUids.map(uid => getEntryByUid(lorebookData, uid));
  const sourceFingerprints = Object.fromEntries(
    sources.map(source => [String(source.uid), fingerprintRegenerationEntry(source)]),
  );
  const analysisOptions = buildConsolidationRegenerationOptions(sources.length, eligibility.tier);
  const profileSettings = snapshotConsolidationProfile();
  if (options.snapshotProfile) {
    analysisOptions.promptText = await ArcPrompts.getPrompt(
      CONSOLIDATION_REGENERATION_PRESET_KEY,
    );
  }
  return {
    kind: "consolidation",
    sources,
    tier: eligibility.tier,
    sequenceNumber: eligibility.sequenceNumber,
    titleFormat: getCurrentSummaryTitleFormat(eligibility.tier),
    analysisOptions,
    profileSettings,
    sourceUids: [...eligibility.sourceUids],
    sourceFingerprints,
    sourceChatRange: null,
    sourceChatFingerprint: null,
  };
}

async function generateConsolidationRegenerationDraft(prepared, task) {
  if (typeof task.throwIfCancelled !== "function") {
    toastr.info(
      translate("Regenerating consolidation...", "STMemoryBooks_Regeneration_WorkingConsolidation"),
      "STMemoryBooks",
      { timeOut: 0 },
    );
  }
  const analysis = await runSummaryAnalysisSequential(
    prepared.sources,
    prepared.analysisOptions,
    prepared.profileSettings,
  );
  task.throwIfStopped?.();
  task.throwIfCancelled?.();
  const candidates = Array.isArray(analysis?.summaryCandidates)
    ? analysis.summaryCandidates
    : [];
  if (candidates.length !== 1) {
    throw new Error(translate(
      "Single Consolidation Analysis must generate exactly one consolidation.",
      "STMemoryBooks_Regeneration_SingleResultRequired",
    ));
  }
  const candidate = candidates[0];
  const titleFormat = prepared.titleFormat;
  return {
    generatedTitle: String(candidate.title || "").trim(),
    generatedContent: String(candidate.summary || "").trim(),
    generatedKeywords: Array.isArray(candidate.keywords) ? candidate.keywords : [],
    formatTitle: semanticTitle => formatSummaryTitle(
      prepared.tier,
      titleFormat,
      semanticTitle,
      prepared.sequenceNumber,
    ),
    sourceUids: prepared.sourceUids,
    sourceFingerprints: prepared.sourceFingerprints,
    sourceChatRange: prepared.sourceChatRange,
    sourceChatFingerprint: prepared.sourceChatFingerprint,
  };
}

async function prepareSidePromptRegenerationDraft(entry, eligibility, options = {}) {
  const settings = initializeSettings();
  const currentSceneRequest = createSceneRequest(eligibility.sceneStart, eligibility.sceneEnd);
  if (String(eligibility.snapshot.chatId) !== String(currentSceneRequest.chatId || "")) {
    throw new Error(translate(
      "This side prompt does not belong to the current chat. Open its source chat before regenerating it.",
      "STMemoryBooks_SidePromptRegeneration_WrongChat",
    ));
  }
  if (!validateSceneMemoryRange(eligibility.sceneStart, eligibility.sceneEnd)) return null;

  const visibility = await preflightRegenerationVisibility({
    messages: chat,
    start: eligibility.sceneStart,
    end: eligibility.sceneEnd,
    unhideBeforeMemory: !!settings.moduleSettings?.unhideBeforeMemory,
    executeUnhide: async (start, end) => {
      await executeSlashCommands(`/unhide ${start}-${end}`);
    },
  });
  if (!visibility.ok) {
    if (visibility.error) {
      console.warn("STMemoryBooks: side-prompt regeneration /unhide failed:", visibility.error);
    }
    await showRegenerationVisibilityGuidance(
      eligibility.sceneStart,
      eligibility.sceneEnd,
      "sidePrompt",
    );
    return null;
  }

  const compiledScene = compileScene(currentSceneRequest);
  const sceneValidation = validateCompiledScene(compiledScene);
  if (!sceneValidation.valid) {
    throw new Error(`Scene compilation failed: ${sceneValidation.errors.join(", ")}`);
  }
  const sourceChatFingerprint = fingerprintChatRange(
    eligibility.sceneStart,
    eligibility.sceneEnd,
  );
  const preparedRun = options.snapshotProfile
    ? await prepareSidePromptRegenerationRun({
        snapshot: eligibility.snapshot,
        compiledScene,
      })
    : null;
  return {
    kind: "sidePrompt",
    entryTitle: String(entry.comment || ""),
    entryKeywords: Array.isArray(entry.key) ? [...entry.key] : [],
    snapshot: eligibility.snapshot,
    compiledScene,
    preparedRun,
    sourceUids: [],
    sourceFingerprints: {},
    sourceChatRange: {
      start: eligibility.sceneStart,
      end: eligibility.sceneEnd,
    },
    sourceChatFingerprint,
  };
}

async function generateSidePromptRegenerationDraft(prepared, task) {
  if (typeof task.throwIfCancelled !== "function") {
    toastr.info(
      translate(
        "Regenerating side prompt...",
        "STMemoryBooks_SidePromptRegeneration_Working",
      ),
      "STMemoryBooks",
      { timeOut: 0 },
    );
  }
  const generated = await generateSidePromptFromSnapshot({
    snapshot: prepared.snapshot,
    compiledScene: prepared.compiledScene,
    preparedRun: prepared.preparedRun,
    signal: task.signal,
  });
  task.throwIfStopped?.();
  task.throwIfCancelled?.();
  return {
    generatedTitle: prepared.entryTitle,
    generatedContent: generated.content,
    generatedKeywords: prepared.entryKeywords,
    formatTitle: () => prepared.entryTitle,
    sourceUids: prepared.sourceUids,
    sourceFingerprints: prepared.sourceFingerprints,
    sourceChatRange: prepared.sourceChatRange,
    sourceChatFingerprint: prepared.sourceChatFingerprint,
    contentOnly: true,
  };
}

async function prepareLorebookRegenerationDraft(lorebookName, lorebookData, entry, eligibility, options = {}) {
  options = { ...options, memoryBooksContext: options.memoryBooksContext || getCurrentMemoryBooksContext() };
  let prepared;
  if (eligibility.kind === "memory") {
    prepared = await prepareBaseRegenerationDraft(lorebookName, lorebookData, entry, eligibility, options);
  } else if (eligibility.kind === "sidePrompt") {
    prepared = await prepareSidePromptRegenerationDraft(entry, eligibility, options);
  } else {
    prepared = await prepareConsolidationRegenerationDraft(lorebookData, eligibility, options);
  }
  if (prepared) prepared.removeCharacterFilter = eligibility.kind !== "sidePrompt"
    && isCharacterAwarenessDisabled({}, options.memoryBooksContext);
  return prepared;
}

async function generateLorebookRegenerationDraft(prepared, task) {
  let draft;
  if (prepared.kind === "memory") {
    draft = await generateBaseRegenerationDraft(prepared, task);
  } else if (prepared.kind === "sidePrompt") {
    draft = await generateSidePromptRegenerationDraft(prepared, task);
  } else {
    draft = await generateConsolidationRegenerationDraft(prepared, task);
  }
  return { ...draft, removeCharacterFilter: prepared.removeCharacterFilter === true };
}

async function commitRegeneratedLorebookEntry({
  lorebookName,
  entryUid,
  targetFingerprint,
  sourceUids,
  sourceFingerprints,
  sourceChatRange,
  sourceChatFingerprint,
  review,
  contentOnly = false,
  removeCharacterFilter = false,
  refreshEditor = true,
}) {
  await withStmbWriteLane({ type: "lorebook", name: lorebookName }, async () => {
    if (
      sourceChatRange &&
      fingerprintChatRange(sourceChatRange.start, sourceChatRange.end) !== sourceChatFingerprint
    ) {
      throw new Error(translate(
        "The source chat messages changed while regeneration was running. Nothing was overwritten.",
        "STMemoryBooks_Regeneration_ChatChanged",
      ));
    }
    const freshData = await loadWorldInfo(lorebookName);
    const freshEntry = getEntryByUid(freshData, entryUid);
    if (!freshEntry || fingerprintRegenerationEntry(freshEntry) !== targetFingerprint) {
      throw new Error(translate(
        "The target entry changed while regeneration was running. Nothing was overwritten.",
        "STMemoryBooks_Regeneration_TargetChanged",
      ));
    }
    const eligibility = getRegenerationEligibility(freshEntry, freshData);
    if (!eligibility.eligible) {
      throw new Error(getRegenerationDisabledMessage(eligibility));
    }
    if (
      sourceUids.length > 0 &&
      JSON.stringify(eligibility.sourceUids) !== JSON.stringify(sourceUids)
    ) {
      throw new Error(translate(
        "The consolidation source set changed while regeneration was running. Nothing was overwritten.",
        "STMemoryBooks_Regeneration_SourceChanged",
      ));
    }
    for (const sourceUid of sourceUids) {
      const source = getEntryByUid(freshData, sourceUid);
      if (!source || fingerprintRegenerationEntry(source) !== sourceFingerprints[sourceUid]) {
        throw new Error(translate(
          "A source entry changed while regeneration was running. Nothing was overwritten.",
          "STMemoryBooks_Regeneration_SourceChanged",
        ));
      }
    }

    applyRegenerationReplacement(freshEntry, review, {
      sourceUids,
      lorebookData: freshData,
      contentOnly,
      removeCharacterFilter,
    });
    await saveWorldInfo(lorebookName, freshData, true);
    if (refreshEditor) {
      try {
        await Promise.resolve(reloadEditor(lorebookName));
      } catch (error) {
        console.warn("STMemoryBooks: regenerated entry was saved, but the lorebook editor did not refresh:", error);
      }
    }
  });
}

async function executeQueuedLorebookRegenerationJob(job, jobContext) {
  const payload = job?.payload || {};
  const lorebookName = String(payload.lorebookName || job.lorebookName || "").trim();
  const entryUid = String(payload.entryUid || "").trim();
  const prepared = payload.prepared;
  if (!lorebookName || !entryUid || !prepared?.kind || !payload.originalEntry) {
    throw new Error("Regeneration job snapshot is incomplete.");
  }

  jobContext.setState("generating", { detail: job.detail });
  const draft = await generateLorebookRegenerationDraft(prepared, jobContext);
  jobContext.throwIfCancelled();

  const approval = await awaitStmbJobApproval(
    jobContext,
    {
      kind: "regenerationApproval",
      title: job.title,
      detail: job.detail,
      open: async () => {
        const review = await showRegenerationReviewPopup({
          originalEntry: payload.originalEntry,
          generatedTitle: draft.generatedTitle,
          generatedContent: draft.generatedContent,
          generatedKeywords: draft.generatedKeywords,
          formatTitle: draft.formatTitle,
          linkedLorebooks: payload.linkedLorebooks || [],
          contentOnly: draft.contentOnly === true,
        });
        return review.action === "replace"
          ? { decision: "accept", review }
          : { decision: "cancel" };
      },
    },
    { detail: job.detail },
  );
  if (approval?.decision === "cancel" || approval?.decision === "reject") {
    jobContext.patch({ state: "canceled", detail: "Canceled in approval" });
    return;
  }
  if (approval?.decision === "error") {
    throw approval.error || new Error("Regeneration approval failed.");
  }
  if (!approval?.review) {
    throw new Error("Regeneration approval did not include a replacement.");
  }

  jobContext.throwIfCancelled();
  jobContext.setState("saving", { detail: lorebookName });
  await commitRegeneratedLorebookEntry({
    lorebookName,
    entryUid,
    targetFingerprint: payload.targetFingerprint,
    sourceUids: draft.sourceUids,
    sourceFingerprints: draft.sourceFingerprints,
    sourceChatRange: draft.sourceChatRange,
    sourceChatFingerprint: draft.sourceChatFingerprint,
    review: approval.review,
    contentOnly: draft.contentOnly === true,
    removeCharacterFilter: draft.removeCharacterFilter === true,
    refreshEditor: payload.refreshEditor !== false,
  });
  jobContext.setResult({
    lorebookName,
    entryUid,
    entryTitle: approval.review.formattedTitle || payload.originalEntry.comment || "",
  });
}

async function handleLorebookEntryRegeneration(button) {
  const reminderChatKey = getStmbChatKey();
  const memoryBooksContext = getCurrentMemoryBooksContext();
  if (isProcessingMemory || isProcessingArc) {
    toastr.warning(
      translate("Memory generation is already in progress.", "STMemoryBooks_ManualFix_InProgress"),
      "STMemoryBooks",
    );
    return;
  }

  const lorebookName = String(button?.dataset?.lorebookName || "").trim();
  const entryUid = String(button?.dataset?.entryUid || "").trim();
  if (!lorebookName || !entryUid) return;
  const task = createStmbInFlightTask(`Regenerate:${lorebookName}:${entryUid}`);
  isProcessingMemory = true;
  isProcessingArc = true;
  button.disabled = true;
  const buttonLabel = button.querySelector("span");
  let entryKind = button?.dataset?.entryKind === "sidePrompt" ? "sidePrompt" : "memory";
  try {
    const lorebookData = await loadWorldInfo(lorebookName);
    const entry = getEntryByUid(lorebookData, entryUid);
    const eligibility = getRegenerationEligibility(entry, lorebookData);
    if (!eligibility.eligible) {
      throw new Error(getRegenerationDisabledMessage(eligibility));
    }
    entryKind = eligibility.kind;

    let linkedEntries = [];
    let regenerationScope = "entry";
    if (!isCharacterAwarenessDisabled({}, memoryBooksContext) && hasLinkedManualGroupMetadata(entry)) {
      linkedEntries = await findLinkedManualGroupEntries(lorebookName, entry);
      if (linkedEntries.length > 0 && isCanonicalLinkedGroupMemory(entry, lorebookName)) {
        regenerationScope = await showGroupRegenerationScopePopup(linkedEntries);
        if (regenerationScope === "cancel") return;
      }
    }

    if (buttonLabel) {
      buttonLabel.textContent = entryKind === "sidePrompt"
        ? translate(
            "Regenerating side prompt...",
            "STMemoryBooks_SidePromptRegeneration_Working",
          )
        : translate(
            "Regenerating memory...",
            "STMemoryBooks_Regeneration_Working",
          );
    }

    const requestedTargets = [{ lorebookName, entryUid, lorebookData, entry, eligibility }];
    if (regenerationScope === "all") {
      requestedTargets.push(...linkedEntries);
    }

    const preparedTargets = [];
    let regenerationSettings = null;
    for (const requestedTarget of requestedTargets) {
      const targetLorebookName = requestedTarget.lorebookName;
      const targetEntryUid = requestedTarget.entryUid;
      const targetLorebookData = requestedTarget.lorebookData || await loadWorldInfo(targetLorebookName);
      const targetEntry = requestedTarget.entry || getEntryByUid(targetLorebookData, targetEntryUid);
      const targetEligibility = requestedTarget.eligibility ||
        getRegenerationEligibility(targetEntry, targetLorebookData);
      if (!targetEligibility.eligible) {
        throw new Error(getRegenerationDisabledMessage(targetEligibility));
      }
      if (requestedTarget !== requestedTargets[0] && targetEligibility.kind !== "memory") {
        throw new Error(getRegenerationDisabledMessage(targetEligibility));
      }

      const prepared = await prepareLorebookRegenerationDraft(
        targetLorebookName,
        targetLorebookData,
        targetEntry,
        targetEligibility,
        {
          snapshotProfile: areStmbJobsEnabled(),
          regenerationSettings,
          memoryBooksContext,
        },
      );
      if (!prepared) return;
      regenerationSettings ||= prepared.regenerationSettings || null;
      preparedTargets.push({
        lorebookName: targetLorebookName,
        entryUid: targetEntryUid,
        entry: targetEntry,
        targetFingerprint: fingerprintRegenerationEntry(targetEntry),
        linkedLorebooks: regenerationScope === "entry"
          ? linkedEntries.map(linked => linked.lorebookName)
          : [],
        prepared,
      });
    }

    if (areStmbJobsEnabled()) {
      const chatRef = getCurrentStmbChatRef();
      for (const [targetIndex, target] of preparedTargets.entries()) {
        enqueueStmbJob({
          type: "regeneration",
          title: entryKind === "sidePrompt"
            ? translate("Regenerate side prompt", "STMemoryBooks_SidePromptRegeneration_Button")
            : translate("Regenerate memory", "STMemoryBooks_Regeneration_Button"),
          detail: String(target.entry.comment || ""),
          chatRef,
          chatKey: getStmbChatKey(chatRef),
          lorebookName: target.lorebookName,
          range: target.prepared.sourceChatRange
            ? {
                sceneStart: target.prepared.sourceChatRange.start,
                sceneEnd: target.prepared.sourceChatRange.end,
              }
            : null,
          payload: {
            lorebookName: target.lorebookName,
            entryUid: target.entryUid,
            targetFingerprint: target.targetFingerprint,
            originalEntry: deepClone(target.entry),
            linkedLorebooks: target.linkedLorebooks,
            refreshEditor: targetIndex === 0,
            prepared: target.prepared,
          },
        });
      }
      toastr.info(
        preparedTargets.length > 1
          ? tr(
              "STMemoryBooks_Regeneration_JobsQueuedMany",
              "{{count}} linked memory regeneration jobs queued.",
              { count: preparedTargets.length },
            )
          : translate("Memory job queued.", "STMemoryBooks_Jobs_MemoryQueued"),
        "STMemoryBooks",
      );
      return;
    }

    const approvedTargets = [];
    for (const target of preparedTargets) {
      const draft = await generateLorebookRegenerationDraft(target.prepared, task);
      task.throwIfStopped();
      toastr.clear();

      const review = await showRegenerationReviewPopup({
        originalEntry: target.entry,
        generatedTitle: draft.generatedTitle,
        generatedContent: draft.generatedContent,
        generatedKeywords: draft.generatedKeywords,
        formatTitle: draft.formatTitle,
        linkedLorebooks: target.linkedLorebooks,
        contentOnly: draft.contentOnly === true,
      });
      if (review.action !== "replace") return;
      task.throwIfStopped();
      approvedTargets.push({ target, draft, review });
    }

    for (const { target, draft, review } of approvedTargets) {
      await commitRegeneratedLorebookEntry({
        lorebookName: target.lorebookName,
        entryUid: target.entryUid,
        targetFingerprint: target.targetFingerprint,
        sourceUids: draft.sourceUids,
        sourceFingerprints: draft.sourceFingerprints,
        sourceChatRange: draft.sourceChatRange,
        sourceChatFingerprint: draft.sourceChatFingerprint,
        review,
        contentOnly: draft.contentOnly === true,
        removeCharacterFilter: draft.removeCharacterFilter === true,
        refreshEditor: approvedTargets.length === 1,
      });
    }
    if (approvedTargets.length > 1) {
      try {
        await Promise.resolve(reloadEditor(lorebookName));
      } catch (error) {
        console.warn("STMemoryBooks: linked entries were saved, but the group lorebook editor did not refresh:", error);
      }
    }
    toastr.success(
      approvedTargets.length > 1
        ? tr(
            "STMemoryBooks_Regeneration_SuccessMany",
            "{{count}} linked memory entries regenerated successfully.",
            { count: approvedTargets.length },
          )
        : entryKind === "sidePrompt"
        ? translate(
            "Side prompt regenerated successfully.",
            "STMemoryBooks_SidePromptRegeneration_Success",
          )
        : translate("Memory regenerated successfully.", "STMemoryBooks_Regeneration_Success"),
      "STMemoryBooks",
    );
  } catch (error) {
    if (!isStmbStopError(error)) {
      toastr.clear();
      console.error("STMemoryBooks: entry regeneration failed:", error);
      const sidePromptError = error?.code === "STMB_SIDE_PROMPT_TEMPLATE_MISSING"
        ? translate(
            "The side-prompt template used for this run no longer exists.",
            "STMemoryBooks_SidePromptRegeneration_MissingTemplate",
          )
        : error?.code === "STMB_SIDE_PROMPT_REGENERATION_BLANK"
          ? translate(
              "The regenerated side prompt was blank. Nothing was overwritten.",
              "STMemoryBooks_SidePromptRegeneration_Blank",
            )
          : null;
      toastr.error(
        sidePromptError || error?.message || (entryKind === "sidePrompt"
          ? translate(
              "Side-prompt regeneration failed.",
              "STMemoryBooks_SidePromptRegeneration_Failed",
            )
          : translate("Memory regeneration failed.", "STMemoryBooks_Regeneration_Failed")),
        "STMemoryBooks",
      );
    }
  } finally {
    currentProfile = null;
    isProcessingMemory = false;
    isProcessingArc = false;
    task.finish();
    if (getStmbChatKey() === reminderChatKey) getMemoryReminderController().check({ notify: true });
    button.disabled = false;
    if (buttonLabel) {
      buttonLabel.textContent = entryKind === "sidePrompt"
        ? translate(
            "Regenerate side prompt",
            "STMemoryBooks_SidePromptRegeneration_Button",
          )
        : translate(
            "Regenerate memory",
            "STMemoryBooks_Regeneration_Button",
          );
    }
    scheduleLorebookRegenerationActionsRefresh();
  }
}

/**
 * Determine if an error is retryable
 */
function isRetryableError(error) {
  // Respect structured recoverability for AIResponseError
  if (error && error.name === "AIResponseError") {
    if (typeof error.recoverable === "boolean") {
      return error.recoverable;
    }
    // If code hints at truncation, treat as retryable
    if (error.code && String(error.code).toUpperCase().includes("TRUNCATION")) {
      return true;
    }
  }

  // Don't retry these error types
  const nonRetryableErrors = [
    "TokenWarningError", // User needs to select smaller range
    "InvalidProfileError", // Configuration issue
  ];

  if (nonRetryableErrors.includes(error?.name)) {
    return false;
  }

  // Don't retry validation errors
  if (
    error?.message &&
    (error.message.includes("Scene compilation failed") ||
      error.message.includes("Invalid memory result") ||
      error.message.includes("Invalid lorebook"))
  ) {
    return false;
  }

  // Retry AI response errors and network-related issues by default
  return true;
}

/**
 * Execute the core memory generation process - now with retry logic and BULLETPROOF settings restoration
 */
function sleepWithAbort(ms, signal) {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(resolve, ms);

    if (!signal) return;
    if (signal.aborted) {
      clearTimeout(timeoutId);
      const err = new Error("Cancelled");
      err.name = "AbortError";
      reject(err);
      return;
    }

    const onAbort = () => {
      clearTimeout(timeoutId);
      const err = new Error("Cancelled");
      err.name = "AbortError";
      reject(err);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function captureMemoryOriginSnapshot(sceneContext = null) {
  const chatRef = deepClone(getCurrentStmbChatRef());
  return {
    chatRef,
    chatKey: getStmbChatKey(chatRef),
    sceneContext: deepClone(sceneContext || getCurrentMemoryBooksContext()),
    sceneMarkers: deepClone(getSceneMarkers() || {}),
    progressSource: captureProgressSource(),
  };
}

async function executeMemoryGeneration(
  sceneData,
  lorebookValidation,
  effectiveSettings,
  retryCount = 0,
  stmbTask = null,
  manualGroupLorebookValidation = null,
  retryState = null,
) {
  const ownsTask = !stmbTask;
  if (!stmbTask) stmbTask = createStmbInFlightTask("MemoryGeneration");
  const runEpoch = stmbTask.epoch;
  const { profileSettings, summaryCount, tokenThreshold, settings } =
    effectiveSettings;
  const generationRetryState =
    retryState && typeof retryState === "object" ? retryState : {};
  const memoryOriginSnapshot =
    generationRetryState.memoryOriginSnapshot ||
    captureMemoryOriginSnapshot(
      manualGroupLorebookValidation?.memoryBooksContext,
    );
  generationRetryState.memoryOriginSnapshot = memoryOriginSnapshot;
  currentProfile = profileSettings;
  let compiledScene = null;
  let memoryFetchResult = null;
  let sceneStats = null;

  // Optional global conversion of recursion flags on existing STMB entries
  try {
    if (
      settings?.moduleSettings?.convertExistingRecursion &&
      lorebookValidation?.valid &&
      lorebookValidation.data?.entries
    ) {
      const entriesList = identifyMemoryEntries(lorebookValidation.data) || [];
      const earliest = entriesList.length > 0 ? entriesList[0].entry : null;

      const targetPrevent = !!profileSettings.preventRecursion;
      const targetDelay = !!profileSettings.delayUntilRecursion;

      let needsConversion = false;
      if (!earliest) {
        // No STMB entries, nothing to do
        needsConversion = false;
      } else {
        const ePrev = !!earliest.preventRecursion;
        const eDelay = !!earliest.delayUntilRecursion;
        needsConversion = ePrev !== targetPrevent || eDelay !== targetDelay;
      }

      if (needsConversion) {
        let examined = 0;
        let updated = 0;
        const allEntries = Object.values(lorebookValidation.data.entries || {});
        for (const entry of allEntries) {
          if (entry && entry.stmemorybooks === true) {
            examined++;
            const prevChanged = entry.preventRecursion !== targetPrevent;
            const delayChanged = entry.delayUntilRecursion !== targetDelay;
            if (prevChanged || delayChanged) {
              entry.preventRecursion = targetPrevent;
              entry.delayUntilRecursion = targetDelay;
              updated++;
            }
          }
        }

        if (updated > 0) {
          try {
            await saveWorldInfo(
              lorebookValidation.name,
              lorebookValidation.data,
              true,
            );
            if (settings.moduleSettings?.refreshEditor) {
              try {
                reloadEditor(lorebookValidation.name);
              } catch (e) {
                /* noop */
              }
            }
          } catch (e) {
            console.warn(
              "STMemoryBooks: Failed to save lorebook during recursion conversion:",
              e,
            );
          }
          try {
            toastr.info(
              __st_t_tag`Updated recursion flags on ${updated} of ${examined} memory entr${updated === 1 ? "y" : "ies"}`,
              "STMemoryBooks",
            );
          } catch (e) {
            /* noop */
          }
        }
      }
    }
  } catch (e) {
    console.warn("STMemoryBooks: convertExistingRecursion check failed:", e);
  }

  const maxRetries = MEMORY_GENERATION.MAX_RETRIES;

  try {
    throwIfStmbStopped(runEpoch);
    // Create and compile scene first
    const sceneRequest = createSceneRequest(
      sceneData.sceneStart,
      sceneData.sceneEnd,
    );
    compiledScene = compileScene(sceneRequest);
    const promptContext = memoryOriginSnapshot.sceneContext;
    compiledScene.metadata = {
      ...(compiledScene.metadata || {}),
      groupName: promptContext?.groupName || compiledScene.metadata?.groupName,
      stmbPromptTarget: promptContext?.isMultiCharacter ? "group" : "character",
    };
    applyNarratorSceneMetadata(compiledScene, promptContext);
    applyGroupMemoryPolicy(compiledScene, settings.moduleSettings, promptContext);

    // Validate compiled scene
    const validation = validateCompiledScene(compiledScene);
    if (!validation.valid) {
      throw new Error(
        `Scene compilation failed: ${validation.errors.join(", ")}`,
      );
    }

    if (
      manualGroupLorebookValidation?.valid &&
      settings?.moduleSettings?.manualModeEnabled &&
      getCurrentMemoryBooksContext().isGroupChat
    ) {
      if (Array.isArray(generationRetryState.characterFilterNames)) {
        applyGroupMemoryParticipantFilters(
          compiledScene,
          generationRetryState.characterFilterNames,
        );
      } else {
        const participantsConfirmed = await confirmGroupMemoryParticipants(
          compiledScene,
          settings,
          manualGroupLorebookValidation,
        );
        if (!participantsConfirmed) {
          return false;
        }
        generationRetryState.characterFilterNames = normalizeCharacterFilterNamesForGroup(
          compiledScene?.metadata?.characterFilterNames,
        );
      }
    }
    if (
      promptContext?.isNarratorMode &&
      !await confirmNarratorSceneParticipants(compiledScene, manualGroupLorebookValidation)
    ) {
      return false;
    }

    const additionalContextSnapshot = await resolveAdditionalContextSnapshot(profileSettings, {
      blockingPrompt: true,
    });
    if (additionalContextSnapshot.cancelled) {
      return false;
    }
    compiledScene.additionalContextEntries = additionalContextSnapshot.entries;

    // Fetch previous memories if requested
    let previousMemories = [];
    memoryFetchResult = {
      summaries: [],
      actualCount: 0,
      requestedCount: 0,
    };
    if (summaryCount > 0) {
      // Fetch previous memories silently (no intermediate toast)
      memoryFetchResult = await fetchPreviousSummaries(
        summaryCount,
        settings,
        chat_metadata,
      );
      previousMemories = memoryFetchResult.summaries;

      if (memoryFetchResult.actualCount > 0) {
        if (memoryFetchResult.actualCount < memoryFetchResult.requestedCount) {
          toastr.warning(
            __st_t_tag`Only ${memoryFetchResult.actualCount} of ${memoryFetchResult.requestedCount} requested memories available`,
            "STMemoryBooks",
          );
        }
        console.log(
          `STMemoryBooks: Including ${memoryFetchResult.actualCount} previous memories as context`,
        );
      } else {
        toastr.warning(
          translate(
            "No previous memories found in lorebook",
            "STMemoryBooks_NoPreviousMemoriesFound",
          ),
          "STMemoryBooks",
        );
      }
    }

    // Show working toast with actual memory count after fetching
    let workingToastMessage;
    if (retryCount > 0) {
      workingToastMessage = `Retrying memory creation (attempt ${retryCount + 1}/${maxRetries + 1})...`;
    } else {
      workingToastMessage =
        memoryFetchResult.actualCount > 0
          ? `Creating memory with ${memoryFetchResult.actualCount} context memories...`
          : "Creating memory...";
    }
    toastr.info(__st_t_tag`${workingToastMessage}`, "STMemoryBooks", {
      timeOut: 0,
    });

    // Add context and get stats (no intermediate toast)
    compiledScene.previousSummariesContext = previousMemories;
    sceneStats = await getSceneStats(compiledScene);
    const actualTokens = sceneStats?.estimatedTokens;

    // Generate memory silently
    const memoryResult = await createMemory(compiledScene, profileSettings, {
      tokenWarningThreshold: tokenThreshold,
      signal: stmbTask.signal,
    });
    stmbTask.throwIfStopped();
    throwIfStmbStopped(runEpoch);

    // Check if memory previews are enabled and handle accordingly
    let finalMemoryResult = memoryResult;

    if (settings.moduleSettings.showMemoryPreviews) {
      // Clear working toast before showing preview popup
      toastr.clear();

      const previewResult = await showMemoryPreviewPopup(
        memoryResult,
        sceneData,
        profileSettings,
      );
      throwIfStmbStopped(runEpoch);

      if (previewResult.action === "cancel") {
        // User cancelled, abort the process
        return false;
      } else if (previewResult.action === "retry") {
        // User wants to retry - limit user-initiated retries to prevent infinite loops
        const maxUserRetries = 3; // Allow up to 3 user-initiated retries
        const currentUserRetries =
          retryCount >= maxRetries ? retryCount - maxRetries : 0;

        if (currentUserRetries >= maxUserRetries) {
          toastr.warning(
            __st_t_tag`Maximum retry attempts (${maxUserRetries}) reached`,
            "STMemoryBooks",
          );
          return false;
        }

        toastr.info(
          __st_t_tag`Retrying memory generation (${currentUserRetries + 1}/${maxUserRetries})...`,
          "STMemoryBooks",
        );
        // Keep the retry count properly incremented to track total attempts
        const nextRetryCount = Math.max(
          retryCount + 1,
          maxRetries + currentUserRetries + 1,
        );
        return await executeMemoryGeneration(
          sceneData,
          lorebookValidation,
          effectiveSettings,
          nextRetryCount,
          null,
          manualGroupLorebookValidation,
          generationRetryState,
        );
      }

      // Handle preview result based on action
      if (previewResult.action === "accept") {
        // User accepted as-is, use original data
        finalMemoryResult = memoryResult;
      } else if (previewResult.action === "edit") {
        // User edited the data, validate and use edited version
        if (!previewResult.memoryData) {
          console.error("STMemoryBooks: Edit action missing memoryData");
          toastr.error(
            translate(
              "Unable to retrieve edited memory data",
              "STMemoryBooks_UnableToRetrieveEditedMemoryData",
            ),
            "STMemoryBooks",
          );
          return false;
        }

        // Validate that edited memory data has required fields
        if (
          !previewResult.memoryData.extractedTitle ||
          !previewResult.memoryData.content
        ) {
          console.error(
            "STMemoryBooks: Edited memory data missing required fields",
          );
          toastr.error(
            translate(
              "Edited memory data is incomplete",
              "STMemoryBooks_EditedMemoryDataIncomplete",
            ),
            "STMemoryBooks",
          );
          return false;
        }

        finalMemoryResult = previewResult.memoryData;
      } else {
        // Unexpected action, use original data as fallback
        console.warn(
          `STMemoryBooks: Unexpected preview action: ${previewResult.action}`,
        );
        finalMemoryResult = memoryResult;
      }
    }

    throwIfStmbStopped(runEpoch);

    // Add to lorebook silently
    const saveContext = memoryOriginSnapshot.sceneContext;
    const resolvedManualGroupLorebooks =
      manualGroupLorebookValidation ||
      await validateMultiCharacterLorebookBindingsForMemory(settings, saveContext);
    if (!resolvedManualGroupLorebooks.valid) {
      throw new Error(resolvedManualGroupLorebooks.error);
    }
    const shouldWriteManualGroupLorebooks = shouldWriteMultiCharacterLorebooks(settings, saveContext);
    const automaticGroupAddOptions = shouldWriteManualGroupLorebooks
      ? {}
      : getAutomaticGroupMemoryAddOptions(finalMemoryResult, compiledScene, saveContext);
    const copyTargets = shouldWriteManualGroupLorebooks
      ? getMultiCharacterCopyTargets(finalMemoryResult, resolvedManualGroupLorebooks, saveContext)
      : [];
    const characterFocusedMemories = shouldWriteManualGroupLorebooks &&
      shouldGenerateCharacterFocusedManualGroupMemories(settings, saveContext, profileSettings)
        ? await generateCharacterFocusedManualGroupMemories({
            compiledScene,
            groupMemoryResult: finalMemoryResult,
            profileSettings,
            manualGroupLorebooks: resolvedManualGroupLorebooks,
            tokenThreshold,
            signal: stmbTask.signal,
            copyTargets,
            applyNativeCharacterFilters: !saveContext.isNarratorMode,
          })
        : null;

    const addResult =
      shouldWriteManualGroupLorebooks
        ? await addMemoryToManualGroupLorebooks(
            finalMemoryResult,
            lorebookValidation,
            {
              ...resolvedManualGroupLorebooks,
              ...getMultiCharacterWriteOptions(resolvedManualGroupLorebooks, finalMemoryResult, saveContext),
              copyTargets: characterFocusedMemories?.copyTargets || copyTargets,
              characterMemoryResultsByLorebookName: characterFocusedMemories?.characterMemoryResultsByLorebookName,
            },
          )
        : await addMemoryToLorebook(
            finalMemoryResult,
            lorebookValidation,
            automaticGroupAddOptions,
          );

    if (!addResult.success) {
      throw new Error(addResult.error || "Failed to add memory to lorebook");
    }

    // Run side prompts that are enabled to run with memories
    try {
      const connDbg =
        profileSettings?.effectiveConnection ||
        profileSettings?.connection ||
        {};
      console.debug("STMemoryBooks: Passing profile to runAfterMemory", {
        api: connDbg.api,
        model: connDbg.model,
        temperature: connDbg.temperature,
      });
      await runAfterMemory(compiledScene, profileSettings, {
        chatRef: memoryOriginSnapshot.chatRef,
        chatKey: memoryOriginSnapshot.chatKey,
        sceneContext: memoryOriginSnapshot.sceneContext,
        sceneMarkers: memoryOriginSnapshot.sceneMarkers,
        settings,
      });
    } catch (e) {
      console.warn("STMemoryBooks: runAfterMemory failed:", e);
    }
    try {
      await runClipReviewAfterMemory(compiledScene, profileSettings, {
        lorebookNames: getMemoryWriteResultLorebookNames(addResult, lorebookValidation?.name),
      });
    } catch (e) {
      console.warn("STMemoryBooks: Memory Assistance after memory failed:", e);
    }
    throwIfStmbStopped(runEpoch);

    // Update auto-summary baseline so the next trigger starts after this scene
    try {
      const stmbData = getSceneMarkers() || {};
      stmbData.highestMemoryProcessed = sceneData.sceneEnd;
      delete stmbData.highestMemoryProcessedManuallySet;
      saveMetadataForCurrentContext();
      refreshMemoryBoundaryUi();
    } catch (e) {
      console.warn(
        "STMemoryBooks: Failed to update highestMemoryProcessed baseline:",
        e,
      );
    }

    // Clear auto-summary state after successful memory creation
    clearAutoSummaryState();

    // Success notification
    const contextMsg =
      memoryFetchResult.actualCount > 0
        ? ` (with ${memoryFetchResult.actualCount} context ${memoryFetchResult.actualCount === 1 ? "memory" : "memories"})`
        : "";

    // Clear working toast and show success
    toastr.clear();
    lastFailureToast = null;
    lastFailedAIError = null;
    lastFailedAIContext = null;
    const retryMsg =
      retryCount > 0 ? ` (succeeded on attempt ${retryCount + 1})` : "";
    toastr.success(
      __st_t_tag`Memory "${addResult.entryTitle}" created successfully${contextMsg}${retryMsg}!`,
      "STMemoryBooks",
    );
    await maybePromptSelectedAutoConsolidation({
      minTargetTier: 1,
      lorebookValidation,
    });
    return true;
  } catch (error) {
    if (isStmbStopError(error)) {
      return false;
    }
    console.error("STMemoryBooks: Error creating memory:", error);

    // Determine if we should retry
    const shouldRetry = retryCount < maxRetries && isRetryableError(error);

    if (shouldRetry) {
      // Show retry notification and attempt again
      toastr.warning(
        __st_t_tag`Memory creation failed (attempt ${retryCount + 1}). Retrying in ${Math.round(MEMORY_GENERATION.RETRY_DELAY_MS / 1000)} seconds...`,
        "STMemoryBooks",
        {
          timeOut: 3000,
        },
      );

      // Wait before retrying
      try {
        await sleepWithAbort(MEMORY_GENERATION.RETRY_DELAY_MS, stmbTask.signal);
      } catch (e) {
        if (isStmbStopError(e)) return false;
        throw e;
      }

      // Recursive retry
      return await executeMemoryGeneration(
        sceneData,
        lorebookValidation,
        effectiveSettings,
        retryCount + 1,
        stmbTask,
        manualGroupLorebookValidation,
        generationRetryState,
      );
    }

    // No more retries or non-retryable error - show final error
    const retryMsg =
      retryCount > 0 ? ` (failed after ${retryCount + 1} attempts)` : "";
    const codeTag = error && error.code ? ` [${error.code}]` : "";

    // Provide specific error messages for different types of failures
    if (error.name === "TokenWarningError") {
      toastr.error(
        __st_t_tag`Scene is too large (${error.tokenCount} tokens). Try selecting a smaller range${retryMsg}.`,
        "STMemoryBooks",
        {
          timeOut: 8000,
        },
      );
    } else if (error.name === "AIResponseError") {
      try {
        toastr.clear(lastFailureToast);
      } catch (e) {}
      lastFailedAIError = error;
      lastFailedAIContext = {
        sceneData,
        compiledScene,
        profileSettings,
        lorebookValidation,
        memoryFetchResult,
        sceneStats,
        settings,
        chatRef: deepClone(memoryOriginSnapshot.chatRef),
        chatKey: memoryOriginSnapshot.chatKey,
        sceneMarkers: deepClone(memoryOriginSnapshot.sceneMarkers),
        memoryBooksContext: deepClone(memoryOriginSnapshot.sceneContext),
        manualGroupLorebookBindings: deepClone(
          manualGroupLorebookValidation?.manualGroupLorebookBindings,
        ),
        summaryCount,
        tokenThreshold,
        sceneRange:
          compiledScene?.metadata?.sceneStart !== undefined
            ? `${compiledScene.metadata.sceneStart}-${compiledScene.metadata.sceneEnd}`
            : `${sceneData.sceneStart}-${sceneData.sceneEnd}`,
      };
      const failureMessage =
        __st_t_tag`AI failed to generate valid memory${codeTag}: ${error.message}${retryMsg}`;
      const rawResponseLinkLabel = translate(
        "Raw response from AI",
        "STMemoryBooks_RawResponseFromAI",
      );
      lastFailureToast = toastr.error(
        `${escapeHtml(failureMessage)}<br><a href="#" class="stmb-raw-response-link">${escapeHtml(rawResponseLinkLabel)}</a>`,
        "STMemoryBooks",
        {
          timeOut: 0,
          extendedTimeOut: 0,
          closeButton: true,
          tapToDismiss: false,
          escapeHtml: false,
        },
      );
      lastFailureToast
        ?.find(".stmb-raw-response-link")
        ?.on("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          try {
            showFailedAIResponsePopup(lastFailedAIError);
          } catch (e) {
            console.error(e);
          }
        });
    } else if (error.name === "InvalidProfileError") {
      toastr.error(
        __st_t_tag`Profile configuration error: ${error.message}${retryMsg}`,
        "STMemoryBooks",
        {
          timeOut: 8000,
        },
      );
    } else {
      toastr.error(
        __st_t_tag`Failed to create memory: ${error.message}${retryMsg}`,
        "STMemoryBooks",
      );
    }
    return false;
  } finally {
    if (ownsTask) {
      stmbTask.finish();
    }
  }
}

function showSkippedAdditionalContextWarning(skipped = []) {
  if (!Array.isArray(skipped) || skipped.length === 0) return;
  toastr.warning(
    translate(
      "Some additional context entries could not be loaded and were skipped.",
      "STMemoryBooks_Profile_AlsoIncludeSkipped",
    ),
    "STMemoryBooks",
    { preventDuplicates: true },
  );
}

async function resolveAdditionalContextSnapshot(profileSettings, options = {}) {
  const selectedKey = getChatContextSettingKey();
  let missingSelectedKey = false;
  if (selectedKey) {
    if (selectedKey === CONTEXT_NONE_KEY) {
      return { cancelled: false, entries: [], source: "none" };
    }

    const setting = await getContextSetting(selectedKey);
    if (!setting) {
      clearChatContextSettingKey(selectedKey);
      missingSelectedKey = true;
    } else {
      const resolved = await resolveContextSettingEntries(setting);
      showSkippedAdditionalContextWarning(resolved.skipped);
      return { cancelled: false, entries: resolved.entries, source: "context-setting" };
    }
  }

  const promptResult = await maybePromptForMigratedContextSetting(profileSettings, {
    blocking: !!options.blockingPrompt,
  });
  if (!promptResult?.proceed) {
    return { cancelled: true, entries: [], source: "cancelled" };
  }

  const selectedAfterPrompt = getChatContextSettingKey();
  if (selectedAfterPrompt) {
    return await resolveAdditionalContextSnapshot(profileSettings, {
      ...options,
      blockingPrompt: false,
    });
  }

  if (Array.isArray(profileSettings?.additionalContextEntries) && profileSettings.additionalContextEntries.length > 0) {
    toastr.warning(
      translate(
        "Using legacy profile Additional Context for this run. It will be migrated to Context Settings when possible.",
        "STMemoryBooks_ContextSettings_LegacyProfileWarning",
      ),
      "STMemoryBooks",
      { preventDuplicates: true },
    );
    try {
      const settings = initializeSettings();
      const migrationResult = await migrateProfileAdditionalContext(settings);
      if (migrationResult.removedLegacy > 0) {
        saveSettingsDebounced();
      }
    } catch (error) {
      console.warn("STMemoryBooks: Legacy Additional Context migration attempt failed:", error);
    }
    const resolved = await resolveContextSettingEntriesFromRefs(profileSettings.additionalContextEntries);
    showSkippedAdditionalContextWarning(resolved.skipped);
    return { cancelled: false, entries: resolved.entries, source: "legacy-profile" };
  }

  if (missingSelectedKey) {
    toastr.warning(
      translate(
        "Selected context setting was not found. Continuing without Additional Context.",
        "STMemoryBooks_ContextSettings_MissingSelectedWarning",
      ),
      "STMemoryBooks",
      { preventDuplicates: true },
    );
  }

  return { cancelled: false, entries: [], source: "none" };
}

async function buildQueuedMemoryJob(
  sceneData,
  lorebookValidation,
  effectiveSettings,
  manualGroupLorebookValidation = null,
  memoryOriginSnapshot = null,
) {
  const { profileSettings, summaryCount, tokenThreshold, settings } = effectiveSettings;
  const originSnapshot =
    memoryOriginSnapshot ||
    captureMemoryOriginSnapshot(
      manualGroupLorebookValidation?.memoryBooksContext,
    );
  const chatRef = originSnapshot.chatRef;
  const progressOrigin = buildProgressOrigin(originSnapshot.progressSource, sceneData.sceneEnd);
  const memoryBooksContext =
    manualGroupLorebookValidation?.memoryBooksContext ||
    originSnapshot.sceneContext;
  const manualGroupLorebookBindings =
    manualGroupLorebookValidation?.manualGroupLorebookBindings ||
    (
      shouldUseManualGroupCharacterLorebooks(settings, memoryBooksContext)
        ? createManualGroupLorebookBindingSnapshot(originSnapshot.sceneMarkers)
        : null
    );
  const sceneRequest = createSceneRequest(sceneData.sceneStart, sceneData.sceneEnd);
  const compiledScene = compileScene(sceneRequest);
  const promptContext = originSnapshot.sceneContext;
  compiledScene.metadata = {
    ...(compiledScene.metadata || {}),
    groupName: promptContext?.groupName || compiledScene.metadata?.groupName,
    stmbPromptTarget: promptContext?.isMultiCharacter ? "group" : "character",
  };
  applyNarratorSceneMetadata(compiledScene, promptContext);
  applyGroupMemoryPolicy(compiledScene, settings.moduleSettings, promptContext);
  const validation = validateCompiledScene(compiledScene);
  if (!validation.valid) {
    throw new Error(`Scene compilation failed: ${validation.errors.join(", ")}`);
  }

  if (
    manualGroupLorebookValidation?.valid &&
    settings?.moduleSettings?.manualModeEnabled &&
    originSnapshot.sceneContext?.isGroupChat
  ) {
    const participantsConfirmed = await confirmGroupMemoryParticipants(
      compiledScene,
      settings,
      manualGroupLorebookValidation,
    );
    if (!participantsConfirmed) {
      return null;
    }
  }
  if (
    promptContext?.isNarratorMode &&
    !await confirmNarratorSceneParticipants(compiledScene, manualGroupLorebookValidation)
  ) {
    return null;
  }

  let memoryFetchResult = { summaries: [], actualCount: 0, requestedCount: 0 };
  if (summaryCount > 0) {
    memoryFetchResult = await fetchPreviousSummaries(summaryCount, settings, chat_metadata);
  }
  compiledScene.previousSummariesContext = Array.isArray(memoryFetchResult?.summaries)
    ? memoryFetchResult.summaries
    : [];

  const profileSnapshot = await snapshotProfilePrompts(profileSettings, promptContext);
  const additionalContextSnapshot = await resolveAdditionalContextSnapshot(profileSnapshot, {
    blockingPrompt: true,
  });
  if (additionalContextSnapshot.cancelled) {
    return null;
  }
  compiledScene.additionalContextEntries = deepClone(additionalContextSnapshot.entries);
  const lorebookName = String(lorebookValidation?.name || "").trim();

  return {
    type: "memory",
    title: translate("Memory", "STMemoryBooks_Jobs_Memory"),
    detail: `Messages ${sceneData.sceneStart}-${sceneData.sceneEnd}`,
    chatRef,
    chatKey: originSnapshot.chatKey,
    lorebookName,
    range: {
      sceneStart: sceneData.sceneStart,
      sceneEnd: sceneData.sceneEnd,
    },
    payload: {
      sceneData: deepClone(sceneData),
      compiledScene: deepClone(compiledScene),
      progressOrigin,
      lorebookName,
      profileSettings: profileSnapshot,
      summaryCount,
      tokenThreshold,
      settings: deepClone(settings),
      memoryFetchResult: deepClone(memoryFetchResult),
      memoryBooksContext: deepClone(memoryBooksContext),
      sceneMarkers: deepClone(originSnapshot.sceneMarkers),
      manualGroupLorebookBindings,
    },
  };
}

function findOverlappingMemoryInLorebook(lorebookData, sceneData) {
  const allMemories = identifyMemoryEntries(lorebookData);
  const ns = Number(sceneData.sceneStart);
  const ne = Number(sceneData.sceneEnd);
  for (const mem of allMemories) {
    const existingRange = getRangeFromMemoryEntry(mem.entry);
    if (!existingRange || existingRange.start === null || existingRange.end === null) continue;
    const s = Number(existingRange.start);
    const e = Number(existingRange.end);
    if (ns <= e && ne >= s) {
      return { title: mem.title, start: s, end: e };
    }
  }
  return null;
}

function getStmbChatKeySafe(chatRef = null) {
  try {
    return String(getStmbChatKey(chatRef)).trim();
  } catch {
    return "";
  }
}

function isStmbJobChatCurrent(chatRef) {
  const targetKey = getStmbChatKeySafe(chatRef);
  const currentKey = getStmbChatKeySafe();
  return Boolean(targetKey && currentKey && targetKey === currentKey);
}

function normalizeAutoHideRanges(ranges) {
  return (Array.isArray(ranges) ? ranges : [])
    .map((range) => ({
      start: Math.trunc(Number(range?.start)),
      end: Math.trunc(Number(range?.end)),
    }))
    .filter((range) => Number.isInteger(range.start) && Number.isInteger(range.end) && range.start >= 0 && range.end >= range.start);
}

function queueDeferredQueuedAutoHideRanges(chatRef, ranges) {
  const chatKey = getStmbChatKeySafe(chatRef);
  const safeRanges = normalizeAutoHideRanges(ranges);
  if (!chatKey || safeRanges.length === 0) return;

  const pending = deferredQueuedAutoHideRanges.get(chatKey) || [];
  for (const range of safeRanges) {
    if (!pending.some((existing) => existing.start === range.start && existing.end === range.end)) {
      pending.push(range);
    }
  }
  deferredQueuedAutoHideRanges.set(chatKey, pending);
}

async function runAutoHideRangesForCurrentChat(ranges) {
  for (const range of normalizeAutoHideRanges(ranges)) {
    await executeSlashCommands(`/hide ${range.start}-${range.end}`);
  }
}

async function applyQueuedAutoHideRanges(chatRef, ranges) {
  const safeRanges = normalizeAutoHideRanges(ranges);
  if (safeRanges.length === 0) return;

  if (!isStmbJobChatCurrent(chatRef)) {
    queueDeferredQueuedAutoHideRanges(chatRef, safeRanges);
    return;
  }

  try {
    await runAutoHideRangesForCurrentChat(safeRanges);
  } catch (error) {
    console.warn("STMemoryBooks: queued auto-hide failed:", error);
  }
}

async function flushDeferredQueuedAutoHideRanges() {
  const chatKey = getStmbChatKeySafe();
  const ranges = chatKey ? deferredQueuedAutoHideRanges.get(chatKey) : null;
  if (!ranges?.length) return;

  try {
    await runAutoHideRangesForCurrentChat(ranges);
    deferredQueuedAutoHideRanges.delete(chatKey);
  } catch (error) {
    console.warn("STMemoryBooks: deferred queued auto-hide failed:", error);
  }
}

async function applyQueuedMemoryAutoHide(job, memoryResult, settings) {
  const autoHidePlan = getAutoHideRanges(memoryResult, settings?.moduleSettings || {});
  if (autoHidePlan.mode === "none") return;

  if (autoHidePlan.invalidRange) {
    console.warn(
      "STMemoryBooks: queued auto-hide skipped - invalid scene range:",
      autoHidePlan.rawRange,
    );
    toastr.warning(
      translate(
        "Auto-hide skipped: invalid scene range metadata",
        "addlore.toast.autohideInvalidRange",
      ),
      translate("STMemoryBooks", "addlore.toast.title"),
    );
    return;
  }

  await applyQueuedAutoHideRanges(job.chatRef, autoHidePlan.ranges);
}

async function completeQueuedMemoryPostSave({
  job,
  jobContext,
  payload,
  compiledScene,
  profileSettings,
  settings,
  lorebookName,
  queuedContext,
  latestLorebookData,
  lorebookNames,
}) {
  if (payload.skipAfterMemoryJobs !== true) {
    const retryJobSnapshots = Array.isArray(payload.retryAfterMemoryJobs)
      ? payload.retryAfterMemoryJobs
      : [];
    const retryMemoryAssistanceJobs = retryJobSnapshots.filter(
      (snapshot) => String(snapshot?.type || "") === "memoryAssistance",
    );
    const memoryAssistanceJobs = retryMemoryAssistanceJobs.length > 0
      ? retryMemoryAssistanceJobs
      : buildQueuedMemoryAssistanceJobs({
          lorebookNames: Array.isArray(lorebookNames) && lorebookNames.length > 0 ? lorebookNames : [lorebookName],
          compiledScene,
          profile: profileSettings,
          settings,
        });
    for (let index = 0; index < memoryAssistanceJobs.length; index++) {
      const assistanceJob = memoryAssistanceJobs[index];
      jobContext.enqueue({
        ...structuredClone(assistanceJob),
        parentJobId: job.id,
        parentJobOrder: retryMemoryAssistanceJobs.length > 0
          ? retryJobSnapshots.indexOf(assistanceJob)
          : index,
      });
    }
    try {
      jobContext.setState("post_save", { detail: translate("Running after-memory side prompts", "STMemoryBooks_Jobs_PostSaveRunningSidePrompts") });
      await runAfterMemory(compiledScene, profileSettings, {
        chatRef: job.chatRef,
        chatKey: job.chatKey,
        lorebookName,
        sceneContext: queuedContext,
        sceneMarkers: payload.sceneMarkers || {},
        settings,
        parentJobId: job.id,
        parentJobOrderOffset: retryJobSnapshots.length > 0 ? 0 : memoryAssistanceJobs.length,
        retryJobSnapshots,
      });
    } catch (error) {
      console.warn("STMemoryBooks: queued after-memory side prompts failed:", error);
    }
  }

  jobContext.throwIfCancelled();
  if (isStmbJobChatCurrent(job.chatRef)) {
    clearAutoSummaryState();
    await maybePromptSelectedAutoConsolidation({
      minTargetTier: 1,
      lorebookValidation: {
        valid: true,
        name: lorebookName,
        data: latestLorebookData,
      },
    });
  }
}

async function executeQueuedMemoryJob(job, jobContext) {
  const payload = job?.payload || {};
  const sceneData = payload.sceneData;
  const compiledScene = payload.compiledScene;
  const profileSettings = payload.profileSettings;
  const settings = payload.settings || initializeSettings();
  const lorebookName = String(payload.lorebookName || job.lorebookName || "").trim();
  if (!sceneData || !compiledScene || !profileSettings || !lorebookName) {
    throw new Error("Memory job snapshot is incomplete.");
  }
  const queuedContext = {
    ...(payload.memoryBooksContext || getCurrentMemoryBooksContext()),
    manualGroupLorebookBindings: payload.manualGroupLorebookBindings || null,
  };

  if (payload.resumeSavedMemory === true) {
    const latestLorebookData = await loadWorldInfo(lorebookName);
    if (!latestLorebookData?.entries) {
      throw new Error(`Lorebook "${lorebookName}" could not be loaded.`);
    }
    jobContext.setResult(payload.retryMemoryResult || {
      lorebookName,
      entryTitle: "",
    });
    await completeQueuedMemoryPostSave({
      job,
      jobContext,
      payload,
      compiledScene,
      profileSettings,
      settings,
      lorebookName,
      queuedContext,
      latestLorebookData,
      lorebookNames: getMemoryWriteResultLorebookNames(payload.retryMemoryResult, lorebookName),
    });
    return;
  }

  jobContext.setState("generating", { detail: profileSettings.name || "Memory" });
  const memoryResult = await createMemory(compiledScene, profileSettings, {
    tokenWarningThreshold: payload.tokenThreshold,
    signal: jobContext.signal,
  });
  jobContext.throwIfCancelled();

  let finalMemoryResult = memoryResult;
  if (settings.moduleSettings?.showMemoryPreviews) {
    const approval = await awaitStmbJobApproval(
      jobContext,
      {
        kind: "memoryApproval",
        title: "Memory",
        detail: job.detail,
        open: async () => {
          const result = await showMemoryPreviewPopup(memoryResult, sceneData, profileSettings);
          if (result?.action === "cancel") return { decision: "cancel" };
          if (result?.action === "retry") return { decision: "retry" };
          if (result?.action === "edit") return { decision: "accept", editedData: result.memoryData };
          return { decision: "accept" };
        },
      },
      { detail: job.detail },
    );
    if (approval?.decision === "cancel" || approval?.decision === "reject") {
      jobContext.patch({ state: "canceled", detail: "Canceled in approval" });
      return;
    }
    if (approval?.decision === "retry") {
      throw new Error("Retry requested; use the job retry action to run the original snapshot again.");
    }
    if (approval?.editedData) {
      finalMemoryResult = approval.editedData;
    }
  }

  jobContext.throwIfCancelled();
  jobContext.setState("saving", { detail: lorebookName });
  let addResult = null;
  let latestLorebookData = null;
  const manualGroupLorebooks = await validateMultiCharacterLorebookBindingsForMemory(
    settings,
    queuedContext,
  );
  if (!manualGroupLorebooks.valid) {
    throw new Error(manualGroupLorebooks.error);
  }
  const shouldWriteManualGroupLorebooks = shouldWriteMultiCharacterLorebooks(settings, queuedContext);
  const automaticGroupAddOptions = shouldWriteManualGroupLorebooks
    ? {}
    : getAutomaticGroupMemoryAddOptions(finalMemoryResult, compiledScene, queuedContext);
  const manualGroupCopyTargets = shouldWriteManualGroupLorebooks
    ? getMultiCharacterCopyTargets(finalMemoryResult, manualGroupLorebooks, queuedContext)
    : [];
  const characterFocusedMemories = shouldWriteManualGroupLorebooks &&
    shouldGenerateCharacterFocusedManualGroupMemories(settings, queuedContext, profileSettings)
      ? await generateCharacterFocusedManualGroupMemories({
          compiledScene,
          groupMemoryResult: finalMemoryResult,
          profileSettings,
          manualGroupLorebooks: {
            ...manualGroupLorebooks,
            copyTargets: manualGroupCopyTargets,
          },
          tokenThreshold: payload.tokenThreshold,
          signal: jobContext.signal,
          copyTargets: manualGroupCopyTargets,
          applyNativeCharacterFilters: !queuedContext.isNarratorMode,
        })
      : null;
  const lorebookWriteLaneNames = shouldWriteManualGroupLorebooks
    ? getManualGroupTouchedLorebookNames(lorebookName, manualGroupCopyTargets)
    : [lorebookName];

  await withLorebookWriteLanes(lorebookWriteLaneNames, async () => {
    const freshLorebook = await loadWorldInfo(lorebookName);
    if (!freshLorebook?.entries) {
      throw new Error(`Lorebook "${lorebookName}" could not be loaded.`);
    }
    if (!settings.moduleSettings?.allowSceneOverlap) {
      const overlap = findOverlappingMemoryInLorebook(freshLorebook, sceneData);
      if (overlap) {
        const error = new Error(`Scene overlaps with existing memory: "${overlap.title}" (messages ${overlap.start}-${overlap.end})`);
        error.name = "StmbJobNeedsReview";
        throw error;
      }
    }
    const baseValidation = { valid: true, name: lorebookName, data: freshLorebook };
    addResult =
      shouldWriteManualGroupLorebooks
        ? await addMemoryToManualGroupLorebooks(
            finalMemoryResult,
            baseValidation,
            {
              ...getMultiCharacterWriteOptions(manualGroupLorebooks, finalMemoryResult, queuedContext),
              copyTargets: manualGroupCopyTargets,
              characterMemoryResultsByLorebookName: characterFocusedMemories?.characterMemoryResultsByLorebookName,
              writeLanesHeld: true,
              primaryAddOptions: {
                autoHide: false,
                refreshEditor: getStmbChatKey(job.chatRef) === getStmbChatKey(),
                updateHighestMemoryProcessed: false,
              },
            },
          )
        : await addMemoryToLorebook(
            finalMemoryResult,
            baseValidation,
            {
              ...automaticGroupAddOptions,
              autoHide: false,
              refreshEditor: getStmbChatKey(job.chatRef) === getStmbChatKey(),
              updateHighestMemoryProcessed: false,
            },
          );
    if (!addResult?.success) {
      throw new Error(addResult?.error || "Failed to add memory to lorebook");
    }
    latestLorebookData = freshLorebook;
  });

  // Preserve the saved-memory receipt even if cancellation arrived during the lorebook write.
  job.result = {
    lorebookName,
    lorebookNames: lorebookWriteLaneNames,
    entryTitle: addResult?.entryTitle || "",
    memorySaved: true,
  };
  payload.resumeSavedMemory = true;
  payload.retryMemoryResult = deepClone(job.result);
  const progressResult = await updateHighestMemoryProcessedForChatRef(job.chatRef, sceneData.sceneEnd, {
    jobId: job.id,
    operationId: payload.progressOperationId || (payload.progressOperationId = job.id),
    origin: payload.progressOrigin,
  });
  jobContext.patch({ result: { ...job.result, progressStatus: progressResult.status } });
  jobContext.throwIfCancelled();
  await applyQueuedMemoryAutoHide(job, finalMemoryResult, settings);
  jobContext.throwIfCancelled();

  await completeQueuedMemoryPostSave({
    job,
    jobContext,
    payload,
    compiledScene,
    profileSettings,
    settings,
    lorebookName,
    queuedContext,
    latestLorebookData,
    lorebookNames: lorebookWriteLaneNames,
  });
}

function fingerprintLorebookEntry(entry) {
  if (!entry || typeof entry !== "object") return "";
  return JSON.stringify({
    uid: entry.uid,
    comment: entry.comment || "",
    content: entry.content || "",
    disable: !!entry.disable,
    stmemorybooks: !!entry.stmemorybooks,
    stmbSummary: !!entry.stmbSummary,
    stmbSummaryTier: entry.stmbSummaryTier ?? null,
    type: entry.type ?? null,
  });
}

function verifyConsolidationSourceFingerprints(lorebookData, expected, sourceIds = null) {
  const expectedEntries = expected && typeof expected === "object" ? expected : {};
  const idsToCheck = sourceIds
    ? Array.from(new Set(Array.from(sourceIds).map(String)))
    : Object.keys(expectedEntries);
  if (idsToCheck.length === 0) return;

  const entries = Object.values(lorebookData?.entries || {});
  for (const uid of idsToCheck) {
    const fingerprint = expectedEntries[String(uid)];
    if (!fingerprint) continue;
    const freshEntry = entries.find((entry) => String(entry?.uid) === String(uid));
    if (!freshEntry || fingerprintLorebookEntry(freshEntry) !== fingerprint) {
      const error = new Error("A consolidation source entry changed before commit. Review the job before overwriting.");
      error.name = "StmbJobNeedsReview";
      throw error;
    }
  }
}

function getEntryUid(entry) {
  const uid = entry?.uid;
  return uid === undefined || uid === null ? null : String(uid);
}

function collectSummaryMemberIds(candidates) {
  const ids = new Set();
  for (const candidate of candidates || []) {
    for (const id of candidate?.memberIds || []) {
      ids.add(String(id));
    }
  }
  return ids;
}

function getEntriesById(selectedEntries, ids) {
  const wanted = new Set(Array.from(ids || []).map(String));
  return (selectedEntries || []).filter((entry) => {
    const uid = getEntryUid(entry);
    return uid !== null && wanted.has(uid);
  });
}

function hasAmbiguousMultiSummaryAssignments(summaryCandidates, selectedEntries) {
  const candidates = Array.isArray(summaryCandidates) ? summaryCandidates : [];
  if (candidates.length <= 1) return false;

  const sourceIds = new Set(
    (selectedEntries || [])
      .map(getEntryUid)
      .filter((uid) => uid !== null),
  );
  const seen = new Set();
  for (const candidate of candidates) {
    const memberIds = Array.isArray(candidate?.memberIds)
      ? candidate.memberIds.map(String)
      : [];
    if (!candidate?.memberIdsClear || memberIds.length === 0) {
      return true;
    }
    for (const id of memberIds) {
      if (!sourceIds.has(id) || seen.has(id)) {
        return true;
      }
      seen.add(id);
    }
  }
  return false;
}

async function runConsolidationPreviewWorkflow({
  initialAnalysis,
  selectedEntries,
  targetTier,
  sourceLabel,
  targetLabel,
  generateAnalysis,
  commitCandidates,
  throwIfCancelled = null,
}) {
  const consolidationRunId = globalThis.crypto?.randomUUID?.() || `stmb-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const originalEntries = Array.isArray(selectedEntries) ? selectedEntries : [];
  const pendingIds = new Set(
    originalEntries
      .map(getEntryUid)
      .filter((uid) => uid !== null),
  );
  const committedCandidates = [];
  const committedResults = [];
  let analysis = initialAnalysis || {};

  while (pendingIds.size > 0) {
    if (typeof throwIfCancelled === "function") throwIfCancelled();
    const summaryCandidates = Array.isArray(analysis?.summaryCandidates)
      ? analysis.summaryCandidates
      : [];
    if (summaryCandidates.length === 0) {
      return {
        canceled: false,
        created: committedResults.length,
        leftovers: Array.from(pendingIds),
      };
    }

    const pendingEntries = getEntriesById(originalEntries, pendingIds);
    const ambiguousAssignments = hasAmbiguousMultiSummaryAssignments(
      summaryCandidates,
      pendingEntries,
    );
    const acceptedByDefaultIds = collectSummaryMemberIds(summaryCandidates);
    const pendingAfterAcceptAll = new Set(pendingIds);
    for (const id of acceptedByDefaultIds) {
      pendingAfterAcceptAll.delete(String(id));
    }

    const previewResult = await showConsolidationPreviewPopup({
      summaryCandidates,
      selectedEntries: pendingEntries,
      targetLabel,
      sourceLabel,
      ambiguousAssignments,
      lockedCount: committedCandidates.length,
      pendingCount: pendingAfterAcceptAll.size,
    });
    if (typeof throwIfCancelled === "function") throwIfCancelled();

    if (previewResult?.action === "cancel") {
      return {
        canceled: true,
        created: committedResults.length,
        leftovers: Array.from(pendingIds),
      };
    }

    if (previewResult?.action === "retryAll") {
      analysis = await generateAnalysis(pendingEntries, committedCandidates);
      continue;
    }

    const acceptedCandidates = Array.isArray(previewResult?.acceptedCandidates)
      ? previewResult.acceptedCandidates
      : [];
    if (acceptedCandidates.length > 0) {
      const commitResult = await commitCandidates(acceptedCandidates, consolidationRunId);
      const results = Array.isArray(commitResult?.results) ? commitResult.results : [];
      committedResults.push(...results);
      committedCandidates.push(...acceptedCandidates);
      for (const id of collectSummaryMemberIds(acceptedCandidates)) {
        pendingIds.delete(String(id));
      }
    }

    if (pendingIds.size === 0) break;

    const nextPendingEntries = getEntriesById(originalEntries, pendingIds);
    if (nextPendingEntries.length === 0) break;
    analysis = await generateAnalysis(nextPendingEntries, committedCandidates);
  }

  return {
    canceled: false,
    created: committedResults.length,
    leftovers: Array.from(pendingIds),
  };
}

async function executeQueuedConsolidationJob(job, jobContext) {
  const payload = job?.payload || {};
  const lorebookName = String(payload.lorebookName || job.lorebookName || "").trim();
  const checkpointIds = Array.isArray(payload.consolidationCheckpointIds) ? payload.consolidationCheckpointIds : [];
  if (checkpointIds.length > 0) {
    const results = [];
    for (const id of checkpointIds) results.push(await resumeConsolidationCheckpointById(id));
    const consumed = new Set(checkpointIds.flatMap(id => getConsolidationCheckpoint(id)?.candidate?.memberIds || []).map(String));
    const leftovers = (payload.selectedEntries || []).map(getEntryUid).filter(id => id !== null && !consumed.has(String(id)));
    jobContext.setResult({ lorebookName, targetTier: Number(payload.targetTier), created: results.length,
      recovered: true, leftovers: leftovers.length });
    if (leftovers.length) jobContext.setDetail(translate(
      'Saved summaries recovered. Start a new consolidation for the remaining sources.',
      'STMemoryBooks_Consolidation_RecoveryPartial'));
    await runPostConsolidationCommitFlow({ created: results.length, targetTier: Number(payload.targetTier),
      lorebookName, lorebookData: await loadWorldInfo(lorebookName), chatRef: job.chatRef });
    return;
  }
  if (payload.consolidationSaveAttempted) {
    throw new Error(translate(
      "This consolidation has no save receipt. Review saved summaries in the Memory Book before starting a new consolidation.",
      "STMemoryBooks_Consolidation_RetryNeedsReview",
    ));
  }
  const targetTier = clampInt(Number(payload.targetTier), 1, 6);
  const selectedEntries = Array.isArray(payload.selectedEntries) ? payload.selectedEntries : [];
  if (!lorebookName || selectedEntries.length === 0) {
    throw new Error("Consolidation job snapshot is incomplete.");
  }

  jobContext.setState("generating", {
    detail: `${getSummaryTierLabel(getSourceTierForTarget(targetTier))} -> ${getSummaryTierLabel(targetTier)}`,
  });
  const analysis = await runSummaryAnalysisSequential(
    selectedEntries,
    {
      presetKey: payload.presetKey,
      targetTier,
      maxItemsPerPass: payload.maxItemsPerPass,
      maxPasses: payload.maxPasses,
      minAssigned: payload.minAssigned,
      tokenTarget: payload.tokenTarget,
      promptText: payload.promptText,
    },
    payload.profileSettings || null,
  );
  jobContext.throwIfCancelled();
  const summaryCandidates = Array.isArray(analysis?.summaryCandidates)
    ? analysis.summaryCandidates
    : [];
  if (summaryCandidates.length === 0) {
    throw new Error("Summary analysis produced no usable summaries.");
  }

  const liveSettings = initializeSettings();
  if (liveSettings.moduleSettings?.showConsolidationPreviews) {
    let latestCommittedLorebookData = null;
    const approval = await awaitStmbJobApproval(
      jobContext,
      {
        kind: "consolidationApproval",
        title: getSummaryTierLabel(targetTier),
        detail: job.detail,
        open: async () => {
          const previewResult = await runConsolidationPreviewWorkflow({
            initialAnalysis: analysis,
            selectedEntries,
            targetTier,
            sourceLabel: getSummaryTierLabel(getSourceTierForTarget(targetTier)),
            targetLabel: getSummaryTierLabel(targetTier),
            throwIfCancelled: () => jobContext.throwIfCancelled(),
            generateAnalysis: async (entries, lockedSummaries) => {
              jobContext.setState("generating", {
                detail: `${getSummaryTierLabel(getSourceTierForTarget(targetTier))} -> ${getSummaryTierLabel(targetTier)}`,
              });
              return await runSummaryAnalysisSequential(
                entries,
                {
                  presetKey: payload.presetKey,
                  targetTier,
                  maxItemsPerPass: payload.maxItemsPerPass,
                  maxPasses: payload.maxPasses,
                  minAssigned: payload.minAssigned,
                  tokenTarget: payload.tokenTarget,
                  promptText: payload.promptText,
                  lockedSummaries,
                },
                payload.profileSettings || null,
              );
            },
            commitCandidates: async (candidates, consolidationRunId) => {
              jobContext.setState("saving", { detail: lorebookName });
              let result = null;
              await withStmbWriteLane({ type: "lorebook", name: lorebookName }, async () => {
                const freshLorebook = await loadWorldInfo(lorebookName);
                if (!freshLorebook?.entries) {
                  throw new Error(`Lorebook "${lorebookName}" could not be loaded.`);
                }
                verifyConsolidationSourceFingerprints(
                  freshLorebook,
                  payload.sourceFingerprints || {},
                  collectSummaryMemberIds(candidates),
                );
                result = await commitSummaryEntries({
                  profileOrConnection: payload.profileSettings || null,
                  consolidationRunId,
                  chatRef: job.chatRef,
                  onCheckpoint: id => jobContext.patch({ payload: {
                    ...jobContext.job.payload,
                    consolidationCheckpointIds: [...(jobContext.job.payload.consolidationCheckpointIds || []), id],
                  } }),
                  lorebookName,
                  lorebookData: freshLorebook,
                  summaryCandidates: candidates,
                  targetTier,
                  disableOriginals: !!payload.disableOriginals,
                  summaryEntrySettings: payload.summaryEntrySettings,
                  orderMode: payload.summaryOrderMode,
                  orderValue: payload.summaryOrderValue,
                  reverseStart: payload.summaryReverseStart,
                  entryMetadata: payload.entryMetadata,
                  applyCharacterFilters: payload.applyCharacterFilters,
                });
                latestCommittedLorebookData = freshLorebook;
              });
              return result;
            },
          });
          return { decision: "accept", previewResult };
        },
      },
      { detail: job.detail },
    );
    if (approval?.decision === "cancel" || approval?.decision === "reject") {
      jobContext.patch({ state: "canceled", detail: "Canceled in approval" });
      return;
    }
    if (approval?.decision === "error") {
      throw approval.error || new Error("Consolidation approval failed.");
    }
    const previewResult = approval?.previewResult;
    const created = Number(previewResult?.created || 0);
    if (previewResult?.canceled && !previewResult.created) {
      jobContext.patch({ state: "canceled", detail: "Canceled in approval" });
      return;
    }
    jobContext.setResult({
      lorebookName,
      targetTier,
      created,
      leftovers: Array.isArray(previewResult?.leftovers)
        ? previewResult.leftovers.length
        : 0,
    });
    await runPostConsolidationCommitFlow({
      created,
      targetTier,
      lorebookName,
      lorebookData: latestCommittedLorebookData,
      chatRef: job.chatRef,
    });
    return;
  }

  jobContext.setState("saving", { detail: lorebookName });
  let created = 0;
  let latestCommittedLorebookData = null;
  await withStmbWriteLane({ type: "lorebook", name: lorebookName }, async () => {
    const freshLorebook = await loadWorldInfo(lorebookName);
    if (!freshLorebook?.entries) {
      throw new Error(`Lorebook "${lorebookName}" could not be loaded.`);
    }
    verifyConsolidationSourceFingerprints(freshLorebook, payload.sourceFingerprints || {});
    const result = await commitSummaryEntries({
      profileOrConnection: payload.profileSettings || null,
      consolidationRunId: job.id,
      chatRef: job.chatRef,
      onCheckpoint: id => jobContext.patch({ payload: {
        ...jobContext.job.payload,
        consolidationCheckpointIds: [...(jobContext.job.payload.consolidationCheckpointIds || []), id],
      } }),
      lorebookName,
      lorebookData: freshLorebook,
      summaryCandidates,
      targetTier,
      disableOriginals: !!payload.disableOriginals,
      summaryEntrySettings: payload.summaryEntrySettings,
      orderMode: payload.summaryOrderMode,
      orderValue: payload.summaryOrderValue,
      reverseStart: payload.summaryReverseStart,
      entryMetadata: payload.entryMetadata,
      applyCharacterFilters: payload.applyCharacterFilters,
    });
    created = Array.isArray(result?.results) ? result.results.length : summaryCandidates.length;
    latestCommittedLorebookData = freshLorebook;
    jobContext.setResult({
      lorebookName,
      targetTier,
      created,
    });
  });
  await runPostConsolidationCommitFlow({
    created,
    targetTier,
    lorebookName,
    lorebookData: latestCommittedLorebookData,
    chatRef: job.chatRef,
  });
}

async function showConsolidationRecoveryPopup() {
  const checkpoints = getUnfinishedConsolidationCheckpoints();
  if (checkpoints.length === 0) {
    toastr.info(translate("No pending consolidation saves.", "STMemoryBooks_Consolidation_NoPending"), "STMemoryBooks");
    return;
  }
  const rows = checkpoints.map(item => `<div class="info_block marginBot5" data-checkpoint-id="${escapeHtml(item.id)}">
    <strong>${escapeHtml(item.lorebookName)}</strong> · ${escapeHtml(item.status === 'needsReview'
      ? translate('Needs Review', 'STMemoryBooks_Jobs_NeedsReview')
      : translate('Pending', 'STMemoryBooks_Consolidation_Pending'))}
    <p>${escapeHtml(item.status === 'needsReview'
      ? translate('Saved consolidation state could not be confirmed. Review the Memory Book before starting again.', 'STMemoryBooks_Consolidation_ReviewRequired')
      : translate('Check the saved summary before resuming.', 'STMemoryBooks_Consolidation_RecoveryHint'))}</p>
    <button type="button" class="menu_button stmb-review-consolidation">${escapeHtml(translate('Review details', 'STMemoryBooks_Consolidation_ReviewAction'))}</button>
    ${item.status === 'needsReview' ? `<button type="button" class="menu_button stmb-dismiss-consolidation">${escapeHtml(translate('Dismiss after review', 'STMemoryBooks_Consolidation_DismissAction'))}</button>` : ''}
    ${item.status === 'needsReview' ? '' : `<button type="button" class="menu_button stmb-resume-consolidation">${escapeHtml(translate('Resume', 'STMemoryBooks_Consolidation_Resume'))}</button>`}
  </div>`).join('');
  const popup = new Popup(DOMPurify.sanitize(`<h3>${escapeHtml(translate('Consolidation recovery', 'STMemoryBooks_Consolidation_RecoveryTitle'))}</h3><div id="stmb-recovery-list">${rows}</div>`),
    POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: false,
      cancelButton: translate('Close', 'STMemoryBooks_Close') });
  markStmbPopup(popup);
  const shown = popup.show();
  const recoveryList = popup.dlg?.querySelector('#stmb-recovery-list');
  mountListSort(recoveryList, getPopupSort(popup), {
    book: translate('Memory Book', 'STMemoryBooks_Compaction_MemoryBook'),
  }, { book: row => row.querySelector('strong')?.textContent.trim() }, ':scope > [data-checkpoint-id]');
  popup.dlg?.addEventListener('click', async event => {
    const row = event.target.closest('[data-checkpoint-id]');
    if (!row) return;
    const checkpoint = checkpoints.find(item => item.id === row.dataset.checkpointId);
    if (event.target.closest('.stmb-review-consolidation')) {
      const details = new Popup(DOMPurify.sanitize(`<h3>${escapeHtml(checkpoint.lorebookName)}</h3>
        <p>${escapeHtml(checkpoint.candidate.STMB_commitTitle || checkpoint.candidate.title || '')}</p>
        <p>${escapeHtml((checkpoint.sources || []).map(source => source.uid).join(', '))}</p>
        <p>${escapeHtml(checkpoint.error || '')}</p>`), POPUP_TYPE.TEXT, '', {
        okButton: false, cancelButton: translate('Close', 'STMemoryBooks_Close') });
      markStmbPopup(details);
      await details.show();
      return;
    }
    if (event.target.closest('.stmb-dismiss-consolidation')) {
      await dismissConsolidationCheckpoint(row.dataset.checkpointId);
      row.remove();
      return;
    }
    const button = event.target.closest('.stmb-resume-consolidation');
    if (!button) return;
    button.disabled = true;
    try {
      await resumeConsolidationCheckpointById(row.dataset.checkpointId);
      if (checkpoint && !checkpoint.postEffectsDone) {
        if (checkpoint.chatKey === getStmbChatKey()) {
          await runPostConsolidationCommitFlow({ created: 1, targetTier: checkpoint.options.targetTier,
            lorebookName: checkpoint.lorebookName, lorebookData: await loadWorldInfo(checkpoint.lorebookName) });
        } else {
          await markConsolidationPostEffectsDone(checkpoint.lorebookName, checkpoint.options.targetTier, checkpoint.chatKey);
        }
      }
      row.remove();
      toastr.success(translate('Consolidation save confirmed.', 'STMemoryBooks_Consolidation_Confirmed'), 'STMemoryBooks');
    } catch (error) {
      const message = row.querySelector('p');
      if (message) message.textContent = error?.code === 'STMB_CONSOLIDATION_NEEDS_REVIEW'
        ? translate('Saved consolidation state could not be confirmed. Review the Memory Book before starting again.', 'STMemoryBooks_Consolidation_ReviewRequired')
        : error.message;
    } finally { button.disabled = false; }
  });
  await shown;
}

async function initiateMemoryCreation(selectedProfileIndex = null) {
  const reminderChatKey = getStmbChatKey();
  if (guardPendingProgress()) return false;
  // Early validation checks (no flag set yet) - GROUP CHAT COMPATIBLE
  const context = getCurrentMemoryBooksContext();
  const memoryOriginSnapshot = captureMemoryOriginSnapshot(context);

  // For single character chats, check character data
  if (!context.isGroupChat) {
    if (!characters || characters.length === 0 || !characters[this_chid]) {
      toastr.error(
        translate(
          "SillyTavern is still loading character data, please wait a few seconds and try again.",
          "STMemoryBooks_LoadingCharacterData",
        ),
        "STMemoryBooks",
      );
      return false;
    }
  }
  // For group chats, check that we have group data
  else {
    if (!context.groupId || !context.groupName) {
      toastr.error(
        translate(
          "Group chat data not available, please wait a few seconds and try again.",
          "STMemoryBooks_GroupChatDataUnavailable",
        ),
        "STMemoryBooks",
      );
      return false;
    }
  }

  // RACE CONDITION FIX: Check and set flag atomically
  if (isProcessingMemory) {
    return false;
  }

  // Set processing flag IMMEDIATELY after validation to prevent race conditions
  isProcessingMemory = true;

  try {
    const settings = initializeSettings();

    // Optionally unhide hidden messages before any scene compilation/token estimation.
    // getSceneData() compiles a scene for token estimation and can fail with "No visible messages"
    // when the selected range is hidden.
    if (settings?.moduleSettings?.unhideBeforeMemory) {
      const markers = getSceneMarkers() || {};
      if (markers.sceneStart !== null && markers.sceneEnd !== null) {
        try {
          await executeSlashCommands(`/unhide ${markers.sceneStart}-${markers.sceneEnd}`);
        } catch (e) {
          console.warn("STMemoryBooks: /unhide command failed or unavailable:", e);
        }
      }
    }

    // All the validation and processing logic
    const sceneData = await getSceneData();
    if (!sceneData) {
      console.error("STMemoryBooks: No scene selected for memory initiation");
      const markers = getSceneMarkers() || {};
      const selectedMessages = Number.isInteger(markers.sceneStart)
        && Number.isInteger(markers.sceneEnd)
        ? chat.slice(markers.sceneStart, markers.sceneEnd + 1).filter(Boolean)
        : [];
      const sceneOnlyContainsHiddenMessages = selectedMessages.length > 0
        && selectedMessages.every(message => message.is_system);
      if (!sceneOnlyContainsHiddenMessages) {
        toastr.error(
          translate("No scene selected", "STMemoryBooks_NoSceneSelected"),
          "STMemoryBooks",
        );
      }
      isProcessingMemory = false;
      return false;
    }

    const lorebookValidation = await validateLorebook();
    if (!lorebookValidation.valid) {
      if (!lorebookValidation.handled) {
        console.error(
          "STMemoryBooks: Lorebook validation failed:",
          lorebookValidation.error,
        );
        toastr.error(
          translate(
            lorebookValidation.error,
            "STMemoryBooks_LorebookValidationError",
          ),
          "STMemoryBooks",
        );
      }
      isProcessingMemory = false;
      return false;
    }

    const manualGroupLorebookValidation =
      await validateMultiCharacterLorebookBindingsForMemory(settings, context);
    if (!manualGroupLorebookValidation.valid) {
      toastr.error(manualGroupLorebookValidation.error, "STMemoryBooks");
      try {
        if (currentPopupInstance) {
          await refreshPopupContent();
        } else {
          void showSettingsPopup();
        }
      } catch (e) {
        console.warn("STMemoryBooks: Failed to refresh manual group lorebook UI:", e);
      }
      isProcessingMemory = false;
      return false;
    }

    const allMemories = identifyMemoryEntries(lorebookValidation.data);
    const newStart = sceneData.sceneStart;
    const newEnd = sceneData.sceneEnd;

    if (!settings.moduleSettings.allowSceneOverlap) {
      for (const mem of allMemories) {
        const existingRange = getRangeFromMemoryEntry(mem.entry);

        if (
          existingRange &&
          existingRange.start !== null &&
          existingRange.end !== null
        ) {
          const s = Number(existingRange.start);
          const e = Number(existingRange.end);
          const ns = Number(newStart);
          const ne = Number(newEnd);
          // Detailed overlap diagnostics
          console.debug(
            `STMemoryBooks: OverlapCheck new=[${ns}-${ne}] existing="${mem.title}" [${s}-${e}] cond1(ns<=e)=${ns <= e} cond2(ne>=s)=${ne >= s}`,
          );
          if (ns <= e && ne >= s) {
            console.error(
              `STMemoryBooks: Scene overlap detected with memory: ${mem.title} [${s}-${e}] vs new [${ns}-${ne}]`,
            );
            toastr.error(
              __st_t_tag`Scene overlaps with existing memory: "${mem.title}" (messages ${s}-${e})`,
              "STMemoryBooks",
            );
            isProcessingMemory = false;
            return false;
          }
        }
      }
    }

    const effectiveSettings = await showAndGetMemorySettings(
      sceneData,
      lorebookValidation,
      selectedProfileIndex,
    );
    if (!effectiveSettings) {
      isProcessingMemory = false;
      return false; // User cancelled
    }
    if (guardPendingProgress(memoryOriginSnapshot.chatKey)) {
      isProcessingMemory = false;
      return false;
    }

    // Close settings popup if open
    if (currentPopupInstance) {
      currentPopupInstance.completeCancelled();
      currentPopupInstance = null;
    }

    if (areStmbJobsEnabled()) {
      const job = await buildQueuedMemoryJob(
        sceneData,
        lorebookValidation,
        effectiveSettings,
        manualGroupLorebookValidation,
        memoryOriginSnapshot,
      );
      if (!job) {
        return false;
      }
      if (guardPendingProgress(job.chatKey)) return false;
      enqueueStmbJob(job);
      toastr.info(
        translate("Memory job queued.", "STMemoryBooks_Jobs_MemoryQueued"),
        "STMemoryBooks",
      );
      return true;
    }

    // Execute the main process with retry logic
    return await executeMemoryGeneration(
      sceneData,
      lorebookValidation,
      effectiveSettings,
      0,
      null,
      manualGroupLorebookValidation,
      { memoryOriginSnapshot },
    );
  } catch (error) {
    console.error(
      "STMemoryBooks: Critical error during memory initiation:",
      error,
    );
    toastr.error(
      __st_t_tag`An unexpected error occurred: ${error.message}`,
      "STMemoryBooks",
    );
    return false;
  } finally {
    // ALWAYS reset the flag, no matter how we exit
    isProcessingMemory = false;
    if (getStmbChatKey() === reminderChatKey) getMemoryReminderController().check({ notify: true });
  }
}

/**
 * Helper function to convert old boolean auto-hide settings to new dropdown format
 */
function getAutoHideMode(moduleSettings) {
  // Handle new format
  if (moduleSettings.autoHideMode) {
    return moduleSettings.autoHideMode;
  }

  // Convert from old boolean format for backward compatibility
  if (moduleSettings.autoHideAllMessages) {
    return "all";
  } else if (moduleSettings.autoHideLastMemory) {
    return "last";
  } else {
    return "none";
  }
}

/**
 * Update lorebook status display in settings popup
 */
function updateLorebookStatusDisplay() {
  const settings = extension_settings.STMemoryBooks;
  if (!settings) return;

  const stmbData = getSceneMarkers() || {};
  const isManualMode = settings.moduleSettings.manualModeEnabled;

  // Update mode badge
  const modeBadge = document.querySelector("#stmb-mode-badge");
  if (modeBadge) {
    modeBadge.textContent = isManualMode
      ? translate("Manual", "STMemoryBooks_Manual")
      : translate("Automatic (Chat-bound)", "STMemoryBooks_AutomaticChatBound");
  }

  // Update active lorebook display
  const activeLorebookSpan = document.querySelector("#stmb-active-lorebook");
  if (activeLorebookSpan) {
    const currentLorebook = isManualMode
      ? getCurrentManualLorebookResolution({ settings, markers: stmbData }).lorebookName
      : chat_metadata?.[METADATA_KEY];

    activeLorebookSpan.textContent =
      currentLorebook ||
      translate("None selected", "STMemoryBooks_NoneSelected");
    activeLorebookSpan.className = currentLorebook ? "" : "opacity50p";
  }

  // Manual lorebook buttons are now handled by populateInlineButtons()

  // Show/hide manual controls and automatic info sections based on mode
  const manualControls = document.querySelector("#stmb-manual-controls");
  if (manualControls) {
    manualControls.style.display = isManualMode ? "block" : "none";
  }

  const automaticInfo = document.querySelector("#stmb-automatic-info");
  if (automaticInfo) {
    automaticInfo.style.display = isManualMode ? "none" : "block";

    // Update automatic mode info text
    const infoText = automaticInfo.querySelector("small");
    if (infoText) {
      const chatBoundLorebook = chat_metadata?.[METADATA_KEY] ?? null;
      infoText.innerHTML = chatBoundLorebook
        ? __st_t_tag`Using chat-bound lorebook "<strong>${chatBoundLorebook}</strong>"`
        : translate(
            "No chat-bound lorebook. Memories will require lorebook selection.",
            "STMemoryBooks_NoChatBoundLorebook",
          );
    }
  }

  // Mutual exclusion: Enable/disable checkboxes based on each other's state
  const autoCreateCheckbox = document.querySelector(
    "#stmb-auto-create-lorebook",
  );
  const manualModeCheckbox = document.querySelector(
    "#stmb-manual-mode-enabled",
  );
  const nameTemplateInput = document.querySelector(
    "#stmb-lorebook-name-template",
  );

  if (autoCreateCheckbox && manualModeCheckbox) {
    const autoCreateEnabled = settings.moduleSettings.autoCreateLorebook;

    // Manual mode disables auto-create and vice versa
    autoCreateCheckbox.disabled = isManualMode;
    manualModeCheckbox.disabled = autoCreateEnabled;

    // Name template is only enabled when auto-create is enabled
    if (nameTemplateInput) {
      nameTemplateInput.disabled = !autoCreateEnabled;
    }
  }

  // Manual lorebook button visibility is now handled by populateInlineButtons()
}

function appendLorebookSelectOptions(select, currentLorebook = null, options = {}) {
  const excludedLorebooks = new Set(
    (Array.isArray(options.excludedLorebookNames) ? options.excludedLorebookNames : [])
      .map((name) => String(name || "").trim())
      .filter(Boolean),
  );
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = translate("None selected", "STMemoryBooks_NoneSelected");
  placeholder.selected = !currentLorebook;
  placeholder.disabled = true;
  select.appendChild(placeholder);

  if (currentLorebook && excludedLorebooks.has(currentLorebook)) {
    const unavailableOption = document.createElement("option");
    unavailableOption.value = currentLorebook;
    unavailableOption.textContent = tr(
      "STMemoryBooks_CharacterLorebookUnavailableGroupBook",
      "Unavailable group Memory Book: {{name}}",
      { name: currentLorebook },
    );
    unavailableOption.selected = true;
    unavailableOption.disabled = true;
    select.appendChild(unavailableOption);
  }

  if (
    currentLorebook &&
    !excludedLorebooks.has(currentLorebook) &&
    (!Array.isArray(world_names) || !world_names.includes(currentLorebook))
  ) {
    const missingOption = document.createElement("option");
    missingOption.value = currentLorebook;
    missingOption.textContent = __st_t_tag`Missing: ${currentLorebook}`;
    missingOption.selected = true;
    select.appendChild(missingOption);
  }

  for (const name of world_names || []) {
    if (excludedLorebooks.has(name)) continue;
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    option.selected = name === currentLorebook;
    select.appendChild(option);
  }
}

function createCharacterMemoryBookLockButton({
  settings,
  characterKey,
  characterName,
  selectedLorebook,
  disabledReason = "",
  onChanged,
}) {
  const lockStatus = getCharacterMemoryBookLockStatus(
    settings?.characterMemoryBookLocks,
    characterKey,
    world_names,
  );
  const lock = lockStatus.lock;
  const lockIsMissing = lockStatus.state === "broken";
  const canCreateLock = !!selectedLorebook && (world_names || []).includes(selectedLorebook);
  const button = document.createElement("button");
  button.type = "button";
  button.className = `menu_button menu_button_icon fa-solid ${lock ? "fa-lock" : "fa-lock-open"} stmb-character-memory-book-lock`;
  button.setAttribute("aria-pressed", lock ? "true" : "false");

  if (lockIsMissing) {
    button.classList.add("stmb-character-memory-book-lock-broken");
    button.title = tr(
      "STMemoryBooks_CharacterMemoryBookLockBrokenTitle",
      'Locked Memory Book "{{lorebookName}}" is missing. Unlock this character to repair the assignment.',
      { lorebookName: lock.lorebookName },
    );
  } else if (lock) {
    button.title = tr(
      "STMemoryBooks_CharacterMemoryBookUnlockTitle",
      'Unlock {{characterName}} from "{{lorebookName}}"',
      { characterName, lorebookName: lock.lorebookName },
    );
  } else if (!canCreateLock) {
    button.disabled = true;
    button.title = disabledReason || translate(
      "Select a valid character Memory Book before locking.",
      "STMemoryBooks_CharacterMemoryBookLockNeedsSelection",
    );
  } else {
    button.title = tr(
      "STMemoryBooks_CharacterMemoryBookLockTitle",
      'Always use "{{lorebookName}}" as {{characterName}}\'s Memory Book',
      { characterName, lorebookName: selectedLorebook },
    );
  }
  button.setAttribute("aria-label", button.title);

  button.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (button.disabled) return;

    const liveSettings = initializeSettings();
    const liveLocks = liveSettings.characterMemoryBookLocks;
    const liveLock = getCharacterMemoryBookLock(liveLocks, characterKey);
    if (liveLock) {
      removeCharacterMemoryBookLock(liveLocks, characterKey);
      toastr.success(
        tr(
          "STMemoryBooks_CharacterMemoryBookUnlocked",
          "{{characterName}} no longer has a locked Memory Book.",
          { characterName },
        ),
        "STMemoryBooks",
      );
    } else if (canCreateLock) {
      setCharacterMemoryBookLock(
        liveLocks,
        characterKey,
        characterName,
        selectedLorebook,
      );
      toastr.success(
        tr(
          "STMemoryBooks_CharacterMemoryBookLocked",
          '{{characterName}} will always use "{{lorebookName}}" as their Memory Book in manual mode.',
          { characterName, lorebookName: selectedLorebook },
        ),
        "STMemoryBooks",
      );
    }

    saveSettingsDebounced();
    void refreshMemoryTierMacroCache();
    await onChanged?.();
  });
  return button;
}

function renderManualGroupLorebookBindings(container, stmbData) {
  container.innerHTML = "";

  const settings = initializeSettings();
  const context = getCurrentMemoryBooksContext();
  if (!context.isGroupChat) {
    return;
  }

  const members = getValidManualGroupMembers();
  const stloAvailable = isStloAvailableForManualGroupLorebooks();
  if (members.length === 0) {
    const empty = document.createElement("small");
    empty.className = "opacity50p";
    empty.textContent = translate(
      "No group members are available for manual lorebook setup.",
      "STMemoryBooks_GroupLorebooksNoMembers",
    );
    container.appendChild(empty);
    return;
  }

  const title = document.createElement("h4");
  title.textContent = translate(
    "Group Character Lorebooks",
    "STMemoryBooks_GroupCharacterLorebooks",
  );
  container.appendChild(title);

  const help = document.createElement("small");
  help.className = "opacity50p";
  help.textContent = translate(
    "Select a lorebook for every group member. The same character lorebook may be selected more than once. If STLO is available, separate character books also receive speaking filters; clearing a selection retains any existing STLO filter.",
    "STMemoryBooks_GroupCharacterLorebooksDesc",
  );
  container.appendChild(help);

  const bindings = getManualCharacterLorebookBindings(stmbData);
  const canonicalLorebookName = String(stmbData.manualLorebook || "").trim();
  const rows = document.createElement("div");
  rows.className = "stmb-manual-group-lorebook-list";

  for (const member of members) {
    const lock = getCharacterMemoryBookLock(
      settings.characterMemoryBookLocks,
      member.avatar || member.key,
    );
    const localLorebook = String(bindings[member.key] || "").trim();
    const currentLorebook = lock?.lorebookName || localLorebook;
    const row = document.createElement("div");
    row.className = "stmb-manual-group-lorebook-row";

    const label = document.createElement("label");
    label.className = "stmb-manual-group-lorebook-label";
    label.textContent = member.name;
    row.appendChild(label);

    const select = document.createElement("select");
    select.className = "text_pole stmb-manual-group-lorebook-select";
    select.dataset.memberKey = member.key;
    select.disabled = !!lock;
    select.title = lock
      ? translate(
          "Unlock this character before changing their manual Memory Book.",
          "STMemoryBooks_CharacterMemoryBookUnlockBeforeChange",
        )
      : "";
    appendLorebookSelectOptions(select, currentLorebook);
    select.addEventListener("change", async () => {
      const selectedLorebook = String(select.value || "").trim();
      if (!selectedLorebook) {
        return;
      }
      row.classList.add("stmb-processing");
      select.disabled = true;
      clearButton.disabled = true;
      let assignedLorebook = currentLorebook;
      try {
        try {
          if (stloAvailable && selectedLorebook !== canonicalLorebookName) {
            await syncStloCharacterFilterTargets([{
              lorebookName: selectedLorebook,
              characterNames: [member.characterFilterName],
              members: [member],
            }]);
          }

          const liveData = getSceneMarkers() || {};
          const liveBindings = getManualCharacterLorebookBindings(liveData);
          liveBindings[member.key] = selectedLorebook;
          saveMetadataForCurrentContext();
          assignedLorebook = selectedLorebook;
        } catch (error) {
          console.error("STMemoryBooks: Failed to assign character lorebook:", error);
          select.value = currentLorebook;
          toastr.error(error?.message || String(error), "STMemoryBooks");
          return;
        }

        toastr.success(
          tr(
            "STMemoryBooks_GroupMemberLorebookSet",
            '{{name}} manual lorebook set to "{{lorebookName}}"',
            { name: member.name, lorebookName: selectedLorebook },
          ),
          "STMemoryBooks",
        );
        try {
          await refreshPopupContent();
        } catch (error) {
          console.warn("STMemoryBooks: Assignment updated, but popup refresh failed:", error);
        }
      } finally {
        row.classList.remove("stmb-processing");
        select.disabled = !!lock;
        clearButton.disabled = !!lock || !assignedLorebook;
      }
    });
    row.appendChild(select);

    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "menu_button stmb-nowrap-button";
    clearButton.textContent = translate("Clear", "STMemoryBooks_Clear");
    clearButton.disabled = !!lock || !localLorebook;
    clearButton.title = lock
      ? translate(
          "Unlock this character before changing their manual Memory Book.",
          "STMemoryBooks_CharacterMemoryBookUnlockBeforeChange",
        )
      : "";
    clearButton.addEventListener("click", () => {
      const liveData = getSceneMarkers() || {};
      const liveBindings = getManualCharacterLorebookBindings(liveData);
      delete liveBindings[member.key];
      saveMetadataForCurrentContext();
      toastr.warning(
        stloAvailable
          ? tr(
              "STMemoryBooks_GroupMemberLorebookClearedStloRetained",
              "{{name}} manual lorebook cleared. Its STLO character filter was retained; remove it in STLO if it is no longer needed.",
              { name: member.name, lorebookName: currentLorebook },
            )
          : tr(
              "STMemoryBooks_GroupMemberLorebookCleared",
              "{{name}} manual lorebook cleared",
              { name: member.name },
            ),
        "STMemoryBooks",
      );
      refreshPopupContent();
    });
    row.appendChild(clearButton);

    const lockButton = createCharacterMemoryBookLockButton({
      settings,
      characterKey: member.avatar || member.key,
      characterName: member.name,
      selectedLorebook: localLorebook,
      disabledReason: "",
      onChanged: refreshPopupContent,
    });
    row.appendChild(lockButton);

    rows.appendChild(row);
  }

  container.appendChild(rows);
  setGroupSettingDisabled(rows, isCharacterAwarenessDisabled(settings.moduleSettings, context), getCharacterAwareDisabledReason());
}

/**
 * Populate inline button containers with dynamic buttons (profile and manual lorebook buttons)
 */
function populateInlineButtons() {
  if (!currentPopupInstance?.dlg) return;

  const settings = initializeSettings();
  const stmbData = getSceneMarkers() || {};

  // Get all button containers
  const manualLorebookContainer = currentPopupInstance.content.querySelector(
    "#stmb-manual-lorebook-buttons",
  );
  const manualGroupLorebookContainer = currentPopupInstance.content.querySelector(
    "#stmb-manual-group-lorebook-bindings",
  );
  const profileButtonsContainer = currentPopupInstance.content.querySelector(
    "#stmb-profile-buttons",
  );
  const extraFunctionContainer = currentPopupInstance.content.querySelector(
    "#stmb-extra-function-buttons",
  );
  const promptButtonsContainer = currentPopupInstance.content.querySelector(
    "#stmb-prompt-manager-buttons",
  );

  // Populate manual lorebook buttons if container exists and manual mode is enabled
  if (manualLorebookContainer && settings.moduleSettings.manualModeEnabled) {
    const hasManualLorebook = stmbData.manualLorebook ?? null;
    const context = getCurrentMemoryBooksContext();
    const character = !context.isGroupChat ? characters?.[this_chid] : null;
    const characterLock = getCharacterMemoryBookLock(
      settings.characterMemoryBookLocks,
      character?.avatar,
    );

    const manualLorebookButtons = [
      {
        text:
          `📕 ${hasManualLorebook ? translate("Change", "STMemoryBooks_ChangeManualLorebook") : translate("Select", "STMemoryBooks_SelectManualLorebook")} ` +
          translate("Manual Lorebook", "STMemoryBooks_ManualLorebook"),
        id: "stmb-select-manual-lorebook",
        disabled: !!characterLock,
        action: async () => {
          try {
            // Use the dedicated selection popup that always shows options
            const selectedLorebook = await showLorebookSelectionPopup(
              hasManualLorebook ? stmbData.manualLorebook : null,
            );
            if (selectedLorebook) {
              // Refresh the popup content to reflect the new selection
              refreshPopupContent();
            }
          } catch (error) {
            console.error(
              "STMemoryBooks: Error selecting manual lorebook:",
              error,
            );
            toastr.error(
              translate(
                "Failed to select manual lorebook",
                "STMemoryBooks_FailedToSelectManualLorebook",
              ),
              "STMemoryBooks",
            );
          }
        },
      },
    ];

    // Add clear button if manual lorebook is set
    if (hasManualLorebook) {
      manualLorebookButtons.push({
        text:
          "❌ " +
          translate(
            "Clear Manual Lorebook",
            "STMemoryBooks_ClearManualLorebook",
          ),
        id: "stmb-clear-manual-lorebook",
        disabled: !!characterLock,
        action: () => {
          try {
            const stmbData = getSceneMarkers() || {};
            delete stmbData.manualLorebook;
            saveMetadataForCurrentContext();
            void refreshMemoryTierMacroCache();

            // Refresh the popup content
            refreshPopupContent();
            toastr.success(
              translate(
                "Manual lorebook cleared",
                "STMemoryBooks_ManualLorebookCleared",
              ),
              "STMemoryBooks",
            );
          } catch (error) {
            console.error(
              "STMemoryBooks: Error clearing manual lorebook:",
              error,
            );
            toastr.error(
              translate(
                "Failed to clear manual lorebook",
                "STMemoryBooks_FailedToClearManualLorebook",
              ),
              "STMemoryBooks",
            );
          }
        },
      });
    }

    // Clear container and populate with buttons
    manualLorebookContainer.innerHTML = "";
    manualLorebookButtons.forEach((buttonConfig) => {
      const button = document.createElement("div");
      button.className = "menu_button interactable whitespacenowrap";
      button.id = buttonConfig.id;
      button.textContent = buttonConfig.text;
      if (buttonConfig.disabled) {
        button.classList.add("disabled");
        button.setAttribute("aria-disabled", "true");
        button.title = translate(
          "Unlock this character before changing their manual Memory Book.",
          "STMemoryBooks_CharacterMemoryBookUnlockBeforeChange",
        );
      } else {
        button.addEventListener("click", buttonConfig.action);
      }
      manualLorebookContainer.appendChild(button);
    });

    if (character?.avatar) {
      manualLorebookContainer.appendChild(createCharacterMemoryBookLockButton({
        settings,
        characterKey: character.avatar,
        characterName: character.name,
        selectedLorebook: String(hasManualLorebook || "").trim(),
        onChanged: refreshPopupContent,
      }));
    }

    if (manualGroupLorebookContainer) {
      renderManualGroupLorebookBindings(manualGroupLorebookContainer, stmbData);
    }
  } else if (manualGroupLorebookContainer) {
    manualGroupLorebookContainer.innerHTML = "";
  }

  if (!profileButtonsContainer || !extraFunctionContainer) return;

  // Create profile action buttons
  const profileButtons = [
    {
      text: "⭐ " + translate("Set as Default", "STMemoryBooks_SetAsDefault"),
      id: "stmb-set-default-profile",
      action: () => {
        const profileSelect = currentPopupInstance?.dlg?.querySelector(
          "#stmb-profile-select",
        );
        if (!profileSelect) return;

        const selectedIndex = clampInt(readIntInput(profileSelect, getChatProfileIndex(settings)), 0, settings.profiles.length - 1);
        if (selectedIndex === settings.defaultProfile) {
          return;
        }

        settings.defaultProfile = selectedIndex;
        saveSettingsDebounced();
        const displayName = settings.profiles[selectedIndex]?.isBuiltinCurrentST
          ? translate(
              "Current SillyTavern Settings",
              "STMemoryBooks_Profile_CurrentST",
            )
          : settings.profiles[selectedIndex].name;
        toastr.success(
          __st_t_tag`"${displayName}" is now the default profile.`,
          "STMemoryBooks",
        );
        refreshPopupContent();
      },
    },
    {
      text: "✏️ " + translate("Edit Profile", "STMemoryBooks_EditProfile"),
      id: "stmb-edit-profile",
      action: async () => {
        try {
          const profileSelect = currentPopupInstance?.dlg?.querySelector(
            "#stmb-profile-select",
          );
          if (!profileSelect) return;

          const selectedIndex = clampInt(readIntInput(profileSelect, getChatProfileIndex(settings)), 0, settings.profiles.length - 1);
          const selectedProfile = settings.profiles[selectedIndex];

          // Migrate legacy dynamic flag to provider-based current_st and allow editing of non-connection fields
          if (selectedProfile.useDynamicSTSettings) {
            selectedProfile.connection = selectedProfile.connection || {};
            selectedProfile.connection.api = "current_st";
            delete selectedProfile.useDynamicSTSettings;
            saveSettingsDebounced();
          }

          await editProfile(settings, selectedIndex, refreshPopupContent);
        } catch (error) {
          console.error(`${MODULE_NAME}: Error in edit profile:`, error);
          toastr.error(
            translate(
              "Failed to edit profile",
              "STMemoryBooks_FailedToEditProfile",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
    {
      text: "➕ " + translate("New Profile", "STMemoryBooks_NewProfile"),
      id: "stmb-new-profile",
      action: async () => {
        try {
          await newProfile(settings, refreshPopupContent);
        } catch (error) {
          console.error(`${MODULE_NAME}: Error in new profile:`, error);
          toastr.error(
            translate(
              "Failed to create profile",
              "STMemoryBooks_FailedToCreateProfile",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
    {
      text: "🗑️ " + translate("Delete Profile", "STMemoryBooks_DeleteProfile"),
      id: "stmb-delete-profile",
      action: async () => {
        try {
          const profileSelect = currentPopupInstance?.dlg?.querySelector(
            "#stmb-profile-select",
          );
          if (!profileSelect) return;

          const selectedIndex = readIntInput(profileSelect, getChatProfileIndex(settings));
          await deleteProfile(settings, selectedIndex, refreshPopupContent);
        } catch (error) {
          console.error(`${MODULE_NAME}: Error in delete profile:`, error);
          toastr.error(
            translate(
              "Failed to delete profile",
              "STMemoryBooks_FailedToDeleteProfile",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
  ];

  // Create additional function buttons
  const extraFunctionButtons = [
    {
      text:
        "📤 " + translate("Export Profiles", "STMemoryBooks_ExportProfiles"),
      id: "stmb-export-profiles",
      action: () => {
        try {
          exportProfiles(settings);
        } catch (error) {
          console.error(`${MODULE_NAME}: Error in export profiles:`, error);
          toastr.error(
            translate(
              "Failed to export profiles",
              "STMemoryBooks_FailedToExportProfiles",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
    {
      text:
        "📥 " + translate("Import Profiles", "STMemoryBooks_ImportProfiles"),
      id: "stmb-import-profiles",
      action: () => {
        const importFile =
          currentPopupInstance?.dlg?.querySelector("#stmb-import-file");
        if (importFile) {
          importFile.click();
        }
      },
    },
  ];

  // Create additional function buttons
  const promptManagerButtons = [
    {
      text: pendingProgressLabel(),
      id: "stmb-pending-progress",
      action: async () => {
        if (currentPopupInstance) await currentPopupInstance.completeCancelled();
        await showPendingProgress();
      },
    },
    {
      text: "⚙️ " + translate("General Settings", "STMemoryBooks_Preferences"),
      id: "stmb-general-settings",
      action: showGeneralSettingsPopup,
    },
    {
      text: "⏱️ " + translate("Automatic Memories", "STMemoryBooks_AutoMemory"),
      id: "stmb-automatic-memories-settings",
      action: showAutomaticMemoriesSettingsPopup,
    },
    {
      text:
        "🧩 " +
        translate(
          "Summary Prompt Manager",
          "STMemoryBooks_SummaryPromptManager",
        ),
      id: "stmb-prompt-manager",
      action: async () => {
        try {
          await showPromptManagerPopup();
        } catch (error) {
          console.error(`${MODULE_NAME}: Error opening prompt manager:`, error);
          toastr.error(
            translate(
              "Failed to open Summary Prompt Manager",
              "STMemoryBooks_FailedToOpenSummaryPromptManager",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
    {
      text:
        "🧱 " +
        translate(
          "Consolidation Prompt Manager",
          "STMemoryBooks_ArcPromptManager",
        ),
      id: "stmb-arc-prompt-manager",
      action: async () => {
        try {
          await showArcPromptManagerPopup();
        } catch (error) {
          console.error(
            `${MODULE_NAME}: Error opening Consolidation Prompt Manager:`,
            error,
          );
          toastr.error(
            translate(
              "Failed to open Consolidation Prompt Manager",
              "STMemoryBooks_FailedToOpenArcPromptManager",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
    {
      text: "🎡 " + translate("Trackers & Side Prompts", "STMemoryBooks_SidePrompts"),
      id: "stmb-side-prompts",
      action: async () => {
        try {
          await showSidePromptsPopup();
        } catch (error) {
          console.error(`${MODULE_NAME}: Error opening Trackers & Side Prompts Manager:`, error);
          toastr.error(
            translate(
              "Failed to open Trackers & Side Prompts Manager",
              "STMemoryBooks_FailedToOpenSidePrompts",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
    {
      text: "📎 " + translate("Context Settings", "STMemoryBooks_ContextSettings_Title"),
      id: "stmb-context-settings",
      action: async () => {
        try {
          await showContextSettingsPopup();
        } catch (error) {
          console.error(`${MODULE_NAME}: Error opening Context Settings:`, error);
          toastr.error(
            translate(
              "Failed to open Context Settings",
              "STMemoryBooks_ContextSettings_OpenFailed",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
    {
      text: "📝 " + translate("Compaction", "STMemoryBooks_Compaction_Title"),
      id: "stmb-compact-review",
      action: async () => {
        try {
          await showStmbEntryReviewPopup({ showGoBack: true });
        } catch (error) {
          console.error(`${MODULE_NAME}: Error opening Compaction:`, error);
          toastr.error(
            translate(
              "Failed to open Compaction",
              "STMemoryBooks_FailedToOpenCompactReview",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
    {
      text: "🔎 " + translate("Topical Clip", "STMemoryBooks_TopicalClip_Title"),
      id: "stmb-topical-clip",
      action: async () => {
        try {
          await showTopicalClipPopup({ showGoBack: true });
        } catch (error) {
          console.error(`${MODULE_NAME}: Error opening Topical Clip:`, error);
          toastr.error(
            translate(
              "Failed to open Topical Clip",
              "STMemoryBooks_TopicalClip_OpenFailed",
            ),
            "STMemoryBooks",
          );
        }
      },
    },
    {
      text: "🛠 " + translate("Consolidation recovery", "STMemoryBooks_Consolidation_RecoveryTitle"),
      id: "stmb-consolidation-recovery",
      action: showConsolidationRecoveryPopup,
    },
    {
      text: "🧭 " + translate("Memory Assistance Suggestions", "STMemoryBooks_ClipReview_SuggestionsTitle"),
      id: "stmb-clip-review-suggestions",
      action: async () => {
        try {
          await showClipReviewSuggestionsPopup({ showGoBack: true });
        } catch (error) {
          console.error(`${MODULE_NAME}: Error opening Memory Assistance Suggestions:`, error);
          toastr.error(translate("Failed to open Memory Assistance Suggestions", "STMemoryBooks_ClipReview_OpenFailed"), "STMemoryBooks");
        }
      },
    },
  ];

  // Clear containers and populate with buttons
  profileButtonsContainer.innerHTML = "";
  extraFunctionContainer.innerHTML = "";
  promptButtonsContainer.innerHTML = "";

  // Add profile action buttons
  profileButtons.forEach((buttonConfig) => {
    const button = document.createElement("div");
    button.className = "menu_button interactable whitespacenowrap";
    button.id = buttonConfig.id;
    button.textContent = buttonConfig.text;
    button.addEventListener("click", buttonConfig.action);
    profileButtonsContainer.appendChild(button);
  });

  // Add Extra Function Buttons buttons
  extraFunctionButtons.forEach((buttonConfig) => {
    const button = document.createElement("div");
    button.className = "menu_button interactable whitespacenowrap";
    button.id = buttonConfig.id;
    button.textContent = buttonConfig.text;
    button.addEventListener("click", buttonConfig.action);
    extraFunctionContainer.appendChild(button);
  });

  // break out prompt manager buttons
  promptManagerButtons.forEach((buttonConfig) => {
    const button = document.createElement("div");
    button.className = "menu_button interactable whitespacenowrap";
    button.id = buttonConfig.id;
    button.textContent = buttonConfig.text;
    button.addEventListener("click", buttonConfig.action);
    promptButtonsContainer.appendChild(button);
  });
}

/**
 * Show the Summary Prompt Manager popup
 */
async function showPromptManagerPopup() {
  try {
    // Initialize the prompt manager on first use
    const settings = extension_settings.STMemoryBooks;
    await SummaryPromptManager.firstRunInitIfMissing(settings);

    // Get list of presets
    const presets = await SummaryPromptManager.listPresets();

    // Build the popup content
    let content =
      '<h3 data-i18n="STMemoryBooks_PromptManager_Title">🧩 Summary Prompt Manager</h3>';
    content += '<div class="world_entry_form_control">';
    content +=
      '<p data-i18n="STMemoryBooks_PromptManager_Desc">Manage your summary generation prompts. All presets are editable.</p>';
    content += "</div>";

    // Search/filter box
    content += '<div class="world_entry_form_control">';
    content +=
      '<input type="text" id="stmb-prompt-search" class="text_pole" placeholder="Search presets..." aria-label="Search presets" data-i18n="[placeholder]STMemoryBooks_PromptManager_Search;[aria-label]STMemoryBooks_PromptManager_Search" />';
    content += "</div>";

    // Preset list container (table content rendered via Handlebars after popup creation)
    content +=
      '<div id="stmb-preset-list" class="padding10 marginBot10" style="max-height: 400px; overflow-y: auto;"></div>';

    // Action buttons
    content +=
      '<div class="buttons_block justifyCenter gap10px whitespacenowrap">';
    content += advancedPromptOrderButton();
    content +=
      '<button id="stmb-pm-new" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_PromptManager_New">➕ New Preset</button>';
    content +=
      '<button id="stmb-pm-export" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_PromptManager_Export">📤 Export JSON</button>';
    content +=
      '<button id="stmb-pm-import" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_PromptManager_Import">📥 Import JSON</button>';
    content +=
      '<button id="stmb-pm-recreate-builtins" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_PromptManager_RecreateBuiltins">♻️ Recreate Built-in Prompts</button>';
    content +=
      '<button id="stmb-pm-apply" class="menu_button whitespacenowrap" disabled data-i18n="STMemoryBooks_PromptManager_ApplyToProfile">✅ Apply to Selected Profile</button>';
    content += "</div>";

    // Hint re: prompting
    content += `<small>${translate('💡 When creating a new prompt, copy one of the other built-in prompts and then amend it. Don\'t change the "respond with JSON" instructions, 📕Memory Books uses that to process the returned result from the AI.', "STMemoryBooks_PromptManager_Hint")}</small>`;

    // Hidden file input for import
    content +=
      '<input type="file" id="stmb-pm-import-file" accept=".json" style="display: none;" />';

    const popup = new Popup(content, POPUP_TYPE.TEXT, "", withGoBackButton({
      wide: true,
      large: true,
      allowVerticalScrolling: true,
      okButton: false,
      cancelButton: translate("Close", "STMemoryBooks_Close"),
    }));

    // Attach handlers before showing the popup to ensure interactivity
    bindPromptBlockOrderButton(popup, 'summary');
    setupPromptManagerEventHandlers(popup);

    // Initial render of presets table using Handlebars
    const listEl = popup.dlg?.querySelector("#stmb-preset-list");
    if (listEl) {
      const items = (presets || []).map((p) => ({
        key: String(p.key || ""),
        displayName: String(p.displayName || ""),
      }));
      listEl.innerHTML = DOMPurify.sanitize(
        summaryPromptsTableTemplate({ items }),
      );
      mountTableSort(listEl.querySelector('table'), summaryPromptViewSort, ['name'], {
        name: row => row.querySelector('.stmb-preset-name')?.textContent.trim(),
      });
    }

    if (await popup.show() !== POPUP_RESULT.AFFIRMATIVE) summaryPromptViewSort.reset();
  } catch (error) {
    console.error("STMemoryBooks: Error showing prompt manager:", error);
    toastr.error(
      translate(
        "Failed to open Summary Prompt Manager",
        "STMemoryBooks_FailedToOpenSummaryPromptManager",
      ),
      "STMemoryBooks",
    );
  }
}

/**
 * Setup event handlers for the prompt manager popup
 */

function setupPromptManagerEventHandlers(popup) {
  const dlg = popup.dlg;
  let selectedPresetKey = null;

  // Row selection and inline actions
  dlg.addEventListener("click", async (e) => {
    // Handle inline action icon buttons first
    const actionBtn = e.target.closest(".stmb-action");
    if (actionBtn) {
      e.preventDefault();
      e.stopPropagation();
      const row = actionBtn.closest("tr[data-preset-key]");
      const key = row?.dataset.presetKey;
      if (!key) return;

      // Keep row visually selected using ST theme colors
      dlg.querySelectorAll("tr[data-preset-key]").forEach((r) => {
        r.classList.remove("ui-state-active");
        r.style.backgroundColor = "";
        r.style.border = "";
      });
      if (row) {
        row.style.backgroundColor = "var(--cobalt30a)";
        row.style.border = "";
        selectedPresetKey = key;
      }
      const applyBtn = dlg.querySelector("#stmb-pm-apply");
      if (applyBtn) applyBtn.disabled = false;

      if (actionBtn.classList.contains("stmb-action-edit")) {
        await editPreset(popup, key);
      } else if (actionBtn.classList.contains("stmb-action-duplicate")) {
        await duplicatePreset(popup, key);
      } else if (actionBtn.classList.contains("stmb-action-delete")) {
        await deletePreset(popup, key);
      }
      return;
    }

    // Handle row selection
    const row = e.target.closest("tr[data-preset-key]");
    if (row) {
      dlg.querySelectorAll("tr[data-preset-key]").forEach((r) => {
        r.classList.remove("ui-state-active");
        r.style.backgroundColor = "";
        r.style.border = "";
      });

      row.style.backgroundColor = "var(--cobalt30a)";
      row.style.border = "";
      selectedPresetKey = row.dataset.presetKey;

      const applyBtn = dlg.querySelector("#stmb-pm-apply");
      if (applyBtn) applyBtn.disabled = false;
    }
  });

  // Search functionality
  const searchInput = dlg.querySelector("#stmb-prompt-search");
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      const searchTerm = e.target.value.toLowerCase();
      dlg.querySelectorAll("tr[data-preset-key]").forEach((row) => {
        const displayName = row
          .querySelector("td:first-child")
          .textContent.toLowerCase();
        row.style.display = displayName.includes(searchTerm) ? "" : "none";
      });
    });
  }

  // Button handlers
  dlg.querySelector("#stmb-pm-new")?.addEventListener("click", async () => {
    await createNewPreset(popup);
  });

  dlg.querySelector("#stmb-pm-edit")?.addEventListener("click", async () => {
    if (selectedPresetKey) {
      await editPreset(popup, selectedPresetKey);
    }
  });

  dlg
    .querySelector("#stmb-pm-duplicate")
    ?.addEventListener("click", async () => {
      if (selectedPresetKey) {
        await duplicatePreset(popup, selectedPresetKey);
      }
    });

  dlg.querySelector("#stmb-pm-delete")?.addEventListener("click", async () => {
    if (selectedPresetKey) {
      await deletePreset(popup, selectedPresetKey);
    }
  });

  dlg.querySelector("#stmb-pm-export")?.addEventListener("click", async () => {
    await exportPrompts();
  });

  dlg.querySelector("#stmb-pm-import")?.addEventListener("click", () => {
    dlg.querySelector("#stmb-pm-import-file")?.click();
  });

  dlg
    .querySelector("#stmb-pm-import-file")
    ?.addEventListener("change", async (e) => {
      await importPrompts(e, popup);
    });

  // Recreate built-in prompts (destructive; no preservation)
  dlg
    .querySelector("#stmb-pm-recreate-builtins")
    ?.addEventListener("click", async () => {
      try {
        const content = `
                <h3>${escapeHtml(translate("Recreate Built-in Prompts", "STMemoryBooks_RecreateBuiltinsTitle"))}</h3>
                <div class="info-block warning">
                    ${escapeHtml(
                      translate(
                        "This will remove overrides for all built-in presets (summary, group, char, summarize, synopsis, sumup, minimal, northgate, aelemar, comprehensive). Any customizations to these built-ins will be lost. After this, built-ins will follow the current app locale.",
                        "STMemoryBooks_RecreateBuiltinsWarning",
                      ),
                    )}
                </div>
                <p class="opacity70p">${escapeHtml(translate("This does not affect your other custom presets.", "STMemoryBooks_RecreateBuiltinsDoesNotAffectCustom"))}</p>
            `;
        const confirmPopup = new Popup(content, POPUP_TYPE.CONFIRM, "", {
          okButton: translate(
            "Overwrite",
            "STMemoryBooks_RecreateBuiltinsOverwrite",
          ),
          cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
        });
        const res = await confirmPopup.show();
        if (res === POPUP_RESULT.AFFIRMATIVE) {
          const result =
            await SummaryPromptManager.recreateBuiltInPrompts("overwrite");
          // Notify other UIs about preset changes
          try {
            window.dispatchEvent(new CustomEvent("stmb-presets-updated"));
          } catch (e) {
            /* noop */
          }
          toastr.success(
            __st_t_tag`Removed ${result?.removed || 0} built-in overrides`,
            translate("STMemoryBooks", "index.toast.title"),
          );
          // Refresh the manager popup
          popup.completeAffirmative();
          await showPromptManagerPopup();
        }
      } catch (error) {
        console.error(
          "STMemoryBooks: Error recreating built-in prompts:",
          error,
        );
        toastr.error(
          translate(
            "Failed to recreate built-in prompts",
            "STMemoryBooks_FailedToRecreateBuiltins",
          ),
          translate("STMemoryBooks", "index.toast.title"),
        );
      }
    });

  // Apply selected preset to current profile
  dlg.querySelector("#stmb-pm-apply")?.addEventListener("click", async () => {
    if (!selectedPresetKey) {
      toastr.error(
        translate("Select a preset first", "STMemoryBooks_SelectPresetFirst"),
        "STMemoryBooks",
      );
      return;
    }
    const settings = extension_settings?.STMemoryBooks;
    if (
      !settings ||
      !Array.isArray(settings.profiles) ||
      settings.profiles.length === 0
    ) {
      toastr.error(
        translate("No profiles available", "STMemoryBooks_NoProfilesAvailable"),
        "STMemoryBooks",
      );
      return;
    }

    // Determine selected profile index from the main settings popup if available
    let selectedIndex = getChatProfileIndex(settings);
    if (currentPopupInstance?.dlg) {
      const profileSelect = currentPopupInstance.dlg.querySelector(
        "#stmb-profile-select",
      );
      if (profileSelect) {
        selectedIndex = readIntInput(profileSelect, getChatProfileIndex(settings));
      }
    }

    const prof = settings.profiles[selectedIndex];
    if (!prof) {
      toastr.error(
        translate(
          "Selected profile not found",
          "STMemoryBooks_SelectedProfileNotFound",
        ),
        "STMemoryBooks",
      );
      return;
    }

    // If the profile has a custom prompt, ask to clear it so the preset takes effect
    if (prof.prompt && prof.prompt.trim()) {
      const confirmPopup = new Popup(
        `<h3 data-i18n="STMemoryBooks_ClearCustomPromptTitle">Clear Custom Prompt?</h3><p data-i18n="STMemoryBooks_ClearCustomPromptDesc">This profile has a custom prompt. Clear it so the selected preset is used?</p>`,
        POPUP_TYPE.CONFIRM,
        "",
        {
          okButton: translate("Clear and Apply", "STMemoryBooks_ClearAndApply"),
          cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
        },
      );
      const res = await confirmPopup.show();
      if (res === POPUP_RESULT.AFFIRMATIVE) {
        prof.prompt = "";
      } else {
        return;
      }
    }

    // Apply preset and save
    prof.preset = selectedPresetKey;
    saveSettingsDebounced();
    toastr.success(
      translate(
        "Preset applied to profile",
        "STMemoryBooks_PresetAppliedToProfile",
      ),
      "STMemoryBooks",
    );

    // Refresh main settings popup if open
    if (currentPopupInstance?.dlg) {
      try {
        refreshPopupContent();
      } catch (e) {
        /* noop */
      }
    }
  });
}

/**
 * Create a new preset
 */
async function createNewPreset(popup) {
  const content = `
        <h3 data-i18n="STMemoryBooks_CreateNewPresetTitle">Create New Preset</h3>
        <div class="world_entry_form_control">
            <label for="stmb-pm-new-display-name">
                <h4 data-i18n="STMemoryBooks_DisplayNameTitle">Display Name:</h4>
                <input type="text" id="stmb-pm-new-display-name" class="text_pole" data-i18n="[placeholder]STMemoryBooks_MyCustomPreset" placeholder="My Custom Preset" />
            </label>
        </div>
        <div class="world_entry_form_control">
            <label for="stmb-pm-new-prompt">
                <h4 data-i18n="STMemoryBooks_PromptTitle">Prompt:</h4>
                <i class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="stmb-pm-new-prompt" title="Expand the editor" data-i18n="[title]STMemoryBooks_ExpandEditor"></i>
                <textarea id="stmb-pm-new-prompt" class="text_pole textarea_compact" rows="10" data-i18n="[placeholder]STMemoryBooks_EnterPromptPlaceholder" placeholder="Enter your prompt here..."></textarea>
            </label>
        </div>
    `;

  const editPopup = new Popup(content, POPUP_TYPE.TEXT, "", withGoBackButton({
    okButton: translate("Create", "STMemoryBooks_Create"),
    cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
  }));

  const result = await editPopup.show();

  if (result === POPUP_RESULT.AFFIRMATIVE) {
    const displayName = editPopup.dlg
      .querySelector("#stmb-pm-new-display-name")
      .value.trim();
    const prompt = editPopup.dlg
      .querySelector("#stmb-pm-new-prompt")
      .value.trim();

    if (!prompt) {
      toastr.error(
        translate(
          "Prompt cannot be empty",
          "STMemoryBooks_PromptCannotBeEmpty",
        ),
        "STMemoryBooks",
      );
      return;
    }

    try {
      await SummaryPromptManager.upsertPreset(
        null,
        prompt,
        displayName || null,
      );
      toastr.success(
        translate(
          "Preset created successfully",
          "STMemoryBooks_PresetCreatedSuccessfully",
        ),
        "STMemoryBooks",
      );
      // Notify other UIs about preset changes
      window.dispatchEvent(new CustomEvent("stmb-presets-updated"));

      // Refresh the manager popup
      popup.completeAffirmative();
      await showPromptManagerPopup();
    } catch (error) {
      console.error("STMemoryBooks: Error creating preset:", error);
      toastr.error(
        translate(
          "Failed to create preset",
          "STMemoryBooks_FailedToCreatePreset",
        ),
        "STMemoryBooks",
      );
    }
  }
}

/**
 * Edit an existing preset
 */
async function editPreset(popup, presetKey) {
  try {
    const displayName = await SummaryPromptManager.getDisplayName(presetKey);
    const prompt = await SummaryPromptManager.getPrompt(presetKey);

    const content = `
            <h3 data-i18n="STMemoryBooks_EditPresetTitle">Edit Preset</h3>
            <div class="world_entry_form_control">
                <label for="stmb-pm-edit-display-name">
                    <h4 data-i18n="STMemoryBooks_DisplayNameTitle">Display Name:</h4>
                    <input type="text" id="stmb-pm-edit-display-name" class="text_pole" value="${escapeHtml(displayName)}" />
                </label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-pm-edit-prompt">
                    <h4 data-i18n="STMemoryBooks_PromptTitle">Prompt:</h4>
                    <i class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="stmb-pm-edit-prompt" title="Expand the editor" data-i18n="[title]STMemoryBooks_ExpandEditor"></i>
                    <textarea id="stmb-pm-edit-prompt" class="text_pole textarea_compact" rows="10">${escapeHtml(prompt)}</textarea>
                </label>
            </div>
        `;

    const editPopup = new Popup(content, POPUP_TYPE.TEXT, "", withGoBackButton({
      okButton: translate("Save", "STMemoryBooks_Save"),
      cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
    }));

    const result = await editPopup.show();

    if (result === POPUP_RESULT.AFFIRMATIVE) {
      const newDisplayName = editPopup.dlg
        .querySelector("#stmb-pm-edit-display-name")
        .value.trim();
      const newPrompt = editPopup.dlg
        .querySelector("#stmb-pm-edit-prompt")
        .value.trim();

      if (!newPrompt) {
        toastr.error(
          translate(
            "Prompt cannot be empty",
            "STMemoryBooks_PromptCannotBeEmpty",
          ),
          "STMemoryBooks",
        );
        return;
      }

      await SummaryPromptManager.upsertPreset(
        presetKey,
        newPrompt,
        newDisplayName || null,
      );
      toastr.success(
        translate(
          "Preset updated successfully",
          "STMemoryBooks_PresetUpdatedSuccessfully",
        ),
        "STMemoryBooks",
      );
      // Notify other UIs about preset changes
      window.dispatchEvent(new CustomEvent("stmb-presets-updated"));

      // Refresh the manager popup
      popup.completeAffirmative();
      await showPromptManagerPopup();
    }
  } catch (error) {
    console.error("STMemoryBooks: Error editing preset:", error);
    toastr.error(
      translate("Failed to edit preset", "STMemoryBooks_FailedToEditPreset"),
      "STMemoryBooks",
    );
  }
}

/**
 * Duplicate a preset
 */
async function duplicatePreset(popup, presetKey) {
  try {
    const newKey = await SummaryPromptManager.duplicatePreset(presetKey);
    toastr.success(
      translate(
        "Preset duplicated successfully",
        "STMemoryBooks_PresetDuplicatedSuccessfully",
      ),
      "STMemoryBooks",
    );
    // Notify other UIs about preset changes
    window.dispatchEvent(new CustomEvent("stmb-presets-updated"));

    // Refresh the manager popup
    popup.completeAffirmative();
    await showPromptManagerPopup();
  } catch (error) {
    console.error("STMemoryBooks: Error duplicating preset:", error);
    toastr.error(
      translate(
        "Failed to duplicate preset",
        "STMemoryBooks_FailedToDuplicatePreset",
      ),
      "STMemoryBooks",
    );
  }
}

/**
 * Delete a preset
 */
async function deletePreset(popup, presetKey) {
  const displayName = await SummaryPromptManager.getDisplayName(presetKey);

  const confirmPopup = new Popup(
    `<h3 data-i18n="STMemoryBooks_DeletePresetTitle">Delete Preset</h3><p>${escapeHtml(tr("STMemoryBooks_DeletePresetConfirm", 'Are you sure you want to delete "{{name}}"?', { name: displayName }))}</p>`,
    POPUP_TYPE.CONFIRM,
    "",
    {
      okButton: translate("Delete", "STMemoryBooks_Delete"),
      cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
    },
  );
  try {
    applyLocale(confirmPopup.dlg);
  } catch (e) {
    /* no-op */
  }

  const result = await confirmPopup.show();

  if (result === POPUP_RESULT.AFFIRMATIVE) {
    try {
      await SummaryPromptManager.removePreset(presetKey);
      toastr.success(
        translate(
          "Preset deleted successfully",
          "STMemoryBooks_PresetDeletedSuccessfully",
        ),
        "STMemoryBooks",
      );
      // Notify other UIs about preset changes
      window.dispatchEvent(new CustomEvent("stmb-presets-updated"));

      // Refresh the manager popup
      popup.completeAffirmative();
      await showPromptManagerPopup();
    } catch (error) {
      console.error("STMemoryBooks: Error deleting preset:", error);
      toastr.error(
        translate(
          "Failed to delete preset",
          "STMemoryBooks_FailedToDeletePreset",
        ),
        "STMemoryBooks",
      );
    }
  }
}

/**
 * Export prompts to JSON
 */
async function exportPrompts() {
  try {
    const json = await SummaryPromptManager.exportToJSON();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stmb-summary-prompts.json";
    a.click();
    URL.revokeObjectURL(url);
    toastr.success(
      translate(
        "Prompts exported successfully",
        "STMemoryBooks_PromptsExportedSuccessfully",
      ),
      "STMemoryBooks",
    );
  } catch (error) {
    console.error("STMemoryBooks: Error exporting prompts:", error);
    toastr.error(
      translate(
        "Failed to export prompts",
        "STMemoryBooks_FailedToExportPrompts",
      ),
      "STMemoryBooks",
    );
  }
}

/**
 * Import prompts from JSON
 */
async function importPrompts(event, popup) {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    await SummaryPromptManager.importFromJSON(text);
    toastr.success(
      translate(
        "Prompts imported successfully",
        "STMemoryBooks_PromptsImportedSuccessfully",
      ),
      "STMemoryBooks",
    );
    // Notify other UIs about preset changes
    window.dispatchEvent(new CustomEvent("stmb-presets-updated"));

    // Refresh the manager popup
    popup.completeAffirmative();
    await showPromptManagerPopup();
  } catch (error) {
    console.error("STMemoryBooks: Error importing prompts:", error);
    toastr.error(
      __st_t_tag`Failed to import prompts: ${error.message}`,
      "STMemoryBooks",
    );
  }
}

/**
 * Show Arc Prompt Manager popup
 */
async function showArcPromptManagerPopup() {
  try {
    // Initialize arc prompts store
    const settings = extension_settings.STMemoryBooks;
    await ArcPrompts.firstRunInitIfMissing(settings);

    // Get list of arc presets
    const presets = await ArcPrompts.listPresets();
    const defaultPresetKey = await ArcPrompts.getDefaultPresetKey();

    // Build the popup content
    let content =
      '<h3 data-i18n="STMemoryBooks_ArcPromptManager_Title">🧱 Consolidation Prompt Manager</h3>';
    content += '<div class="world_entry_form_control">';
    content +=
      '<p data-i18n="STMemoryBooks_ArcPromptManager_Desc">Manage your Consolidation Analysis prompts. All presets are editable.</p>';
    content += "</div>";

    content += '<div class="world_entry_form_control">';
    content += `<label for="stmb-apm-default"><strong>${escapeHtml(translate("Default consolidation prompt", "STMemoryBooks_Consolidation_DefaultPrompt"))}:</strong> `;
    content += '<select id="stmb-apm-default" class="text_pole">';
    for (const p of presets.filter(
      (preset) => !preset.regenerationOnly && !preset.groupChatOnly,
    )) {
      const key = String(p.key || "");
      const name = String(p.displayName || key);
      const selected = key === defaultPresetKey ? " selected" : "";
      content += `<option value="${escapeHtml(key)}"${selected}>${escapeHtml(name)}</option>`;
    }
    content += "</select></label></div>";
    content += `<p class="opacity50p">${escapeHtml(translate("Choose Single or Multi to set the initial prompt for future consolidation dialogs. You can change it for each run.", "STMemoryBooks_Consolidation_DefaultPromptHelp"))}</p>`;

    const overrideKey = settings.moduleSettings?.[CONSOLIDATION_PROFILE_KEY] || "";
    content += '<div class="world_entry_form_control">';
    content += `<label for="stmb-apm-profile"><strong>${escapeHtml(translate("Consolidation connection profile", "STMemoryBooks_Consolidation_ConnectionProfile"))}</strong></label>`;
    content += '<select id="stmb-apm-profile" class="text_pole">';
    content += `<option value="" ${overrideKey ? "" : "selected"}>${escapeHtml(translate("Use chat/default profile", "STMemoryBooks_Consolidation_UseChatProfile"))}</option>`;
    if (overrideKey && !settings.profiles.some(profile => profile.profileKey === overrideKey)) {
      content += `<option value="${escapeHtml(overrideKey)}" selected>${escapeHtml(translate("Missing profile — using the default", "STMemoryBooks_Profile_MissingFallback"))}</option>`;
    }
    for (const profile of settings.profiles) {
      const name = profile.isBuiltinCurrentST
        ? translate("Current SillyTavern Settings", "STMemoryBooks_Profile_CurrentST")
        : profile.name;
      content += `<option value="${escapeHtml(profile.profileKey)}" ${profile.profileKey === overrideKey ? "selected" : ""}>${escapeHtml(name)}</option>`;
    }
    content += '</select></div>';
    content += `<p class="opacity50p">${escapeHtml(translate("Applies to all consolidation prompts and consolidated-summary regeneration. Overrides the chat profile connection.", "STMemoryBooks_Consolidation_ConnectionProfileHelp"))}</p>`;

    // Search/filter box
    content += '<div class="world_entry_form_control">';
    content +=
      '<input type="text" id="stmb-apm-search" class="text_pole" placeholder="Search consolidation presets..." aria-label="Search consolidation presets" data-i18n="[placeholder]STMemoryBooks_ArcPromptManager_Search;[aria-label]STMemoryBooks_ArcPromptManager_Search" />';
    content += "</div>";

    // Preset list container
    content +=
      '<div id="stmb-apm-list" class="padding10 marginBot10" style="max-height: 400px; overflow-y: auto;"></div>';

    // Action buttons
    content +=
      '<div class="buttons_block justifyCenter gap10px whitespacenowrap">';
    content += advancedPromptOrderButton();
    content +=
      '<button id="stmb-apm-new" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_ArcPromptManager_New">➕ New Consolidation Preset</button>';
    content +=
      '<button id="stmb-apm-export" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_ArcPromptManager_Export">📤 Export JSON</button>';
    content +=
      '<button id="stmb-apm-import" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_ArcPromptManager_Import">📥 Import JSON</button>';
    content +=
      '<button id="stmb-apm-recreate-builtins" class="menu_button whitespacenowrap" data-i18n="STMemoryBooks_ArcPromptManager_RecreateBuiltins">♻️ Recreate Built-in Consolidation Prompts</button>';
    content += "</div>";

    // Hidden file input for import
    content +=
      '<input type="file" id="stmb-apm-import-file" accept=".json" style="display: none;" />';

    const popup = new Popup(content, POPUP_TYPE.TEXT, "", withGoBackButton({
      wide: true,
      large: true,
      allowVerticalScrolling: true,
      okButton: false,
      cancelButton: translate("Close", "STMemoryBooks_Close"),
    }));

    // Attach handlers before showing the popup
    bindPromptBlockOrderButton(popup, 'consolidation');
    setupArcPromptManagerEventHandlers(popup);

    // Initial render of presets table using existing template
    const listEl = popup.dlg?.querySelector("#stmb-apm-list");
    if (listEl) {
      const items = (presets || []).map((p) => ({
        key: String(p.key || ""),
        displayName: String(p.displayName || ""),
        usageNote: p.regenerationOnly
          ? translate(
              "Regeneration only. Cannot be used for ordinary consolidation or set as the default.",
              "STMemoryBooks_ArcPromptManager_RegenerationOnlyNote",
            )
          : p.groupChatOnly
            ? translate(
                "Automatically used only for the group Memory Book when character Memory Books are also configured. Cannot be selected for ordinary consolidation or set as the default.",
                "STMemoryBooks_ArcPromptManager_GroupChatOnlyNote",
              )
            : "",
        disableDuplicate: !!p.regenerationOnly,
      }));
      listEl.innerHTML = DOMPurify.sanitize(
        summaryPromptsTableTemplate({ items }),
      );
      mountTableSort(listEl.querySelector('table'), consolidationPromptViewSort, ['name'], {
        name: row => row.querySelector('.stmb-preset-name')?.textContent.trim(),
      });
    }

    if (await popup.show() !== POPUP_RESULT.AFFIRMATIVE) consolidationPromptViewSort.reset();
  } catch (error) {
    console.error(
      "STMemoryBooks: Error showing Consolidation Prompt Manager:",
      error,
    );
    toastr.error(
      translate(
        "Failed to open Consolidation Prompt Manager",
        "STMemoryBooks_FailedToOpenArcPromptManager",
      ),
      "STMemoryBooks",
    );
  }
}

/**
 * Setup event handlers for the Arc prompt manager popup
 */
function setupArcPromptManagerEventHandlers(popup) {
  const dlg = popup.dlg;
  let selectedPresetKey = null;

  // Row actions and selection
  dlg.addEventListener("click", async (e) => {
    const actionBtn = e.target.closest(".stmb-action");
    if (actionBtn) {
      e.preventDefault();
      e.stopPropagation();
      const row = actionBtn.closest("tr[data-preset-key]");
      const key = row?.dataset.presetKey;
      if (!key) return;

      dlg.querySelectorAll("tr[data-preset-key]").forEach((r) => {
        r.classList.remove("ui-state-active");
        r.style.backgroundColor = "";
        r.style.border = "";
      });
      if (row) {
        row.style.backgroundColor = "var(--cobalt30a)";
        row.style.border = "";
        selectedPresetKey = key;
      }

      if (actionBtn.classList.contains("stmb-action-edit")) {
        await editArcPreset(popup, key);
      } else if (actionBtn.classList.contains("stmb-action-duplicate")) {
        await duplicateArcPreset(popup, key);
      } else if (actionBtn.classList.contains("stmb-action-delete")) {
        await deleteArcPreset(popup, key);
      }
      return;
    }

    const row = e.target.closest("tr[data-preset-key]");
    if (row) {
      dlg.querySelectorAll("tr[data-preset-key]").forEach((r) => {
        r.classList.remove("ui-state-active");
        r.style.backgroundColor = "";
        r.style.border = "";
      });
      row.style.backgroundColor = "var(--cobalt30a)";
      row.style.border = "";
      selectedPresetKey = row.dataset.presetKey;
    }
  });

  // Search box
  dlg.querySelector("#stmb-apm-search")?.addEventListener("input", (e) => {
    const term = e.target.value.toLowerCase();
    dlg.querySelectorAll("tr[data-preset-key]").forEach((row) => {
      const displayName = row
        .querySelector("td:first-child")
        .textContent.toLowerCase();
      row.style.display = displayName.includes(term) ? "" : "none";
    });
  });

  dlg.querySelector("#stmb-apm-profile")?.addEventListener("change", (e) => {
    const settings = initializeSettings();
    const key = String(e.target.value || "");
    if (key && !settings.profiles.some(profile => profile.profileKey === key)) return;
    if (key) settings.moduleSettings[CONSOLIDATION_PROFILE_KEY] = key;
    else delete settings.moduleSettings[CONSOLIDATION_PROFILE_KEY];
    saveSettingsDebounced();
  });

  dlg.querySelector("#stmb-apm-default")?.addEventListener("change", async (e) => {
    const key = String(e.target.value || "").trim();
    try {
      await ArcPrompts.setDefaultPresetKey(key);
      const displayName = await ArcPrompts.getDisplayName(key);
      toastr.success(
        tr(
          "STMemoryBooks_ArcPromptManager_DefaultSaved",
          '"{{name}}" is now the default consolidation prompt.',
          { name: displayName },
        ),
        "STMemoryBooks",
      );
      window.dispatchEvent(new CustomEvent("stmb-arc-presets-updated"));
    } catch (error) {
      console.error("STMemoryBooks: Error setting default arc preset:", error);
      toastr.error(
        translate(
          "Failed to set default consolidation prompt",
          "STMemoryBooks_ArcPromptManager_DefaultSaveFailed",
        ),
        "STMemoryBooks",
      );
    }
  });

  // Buttons
  dlg.querySelector("#stmb-apm-new")?.addEventListener("click", async () => {
    await createNewArcPreset(popup);
  });
  dlg.querySelector("#stmb-apm-export")?.addEventListener("click", async () => {
    await exportArcPrompts();
  });
  dlg.querySelector("#stmb-apm-import")?.addEventListener("click", () => {
    dlg.querySelector("#stmb-apm-import-file")?.click();
  });
  dlg
    .querySelector("#stmb-apm-import-file")
    ?.addEventListener("change", async (e) => {
      await importArcPrompts(e, popup);
    });

  // Recreate built-ins (remove overrides for built-in keys)
  dlg
    .querySelector("#stmb-apm-recreate-builtins")
    ?.addEventListener("click", async () => {
      try {
        const content = `
                <h3>${escapeHtml(translate("Recreate Built-in Prompts", "STMemoryBooks_RecreateBuiltinsTitle"))}</h3>
                <div class="info-block warning">
                    ${escapeHtml(
                      translate(
                        "This will remove overrides for all built‑in presets (multi-arc, single, tiny, regenerate). Any customizations to these built-ins will be lost. After this, built-ins will follow the current app locale.",
                        "STMemoryBooks_RecreateArcBuiltinsWarning",
                      ),
                    )}
                </div>
                <p class="opacity70p">${escapeHtml(translate("This does not affect your other custom presets.", "STMemoryBooks_RecreateBuiltinsDoesNotAffectCustom"))}</p>
            `;
        const confirmPopup = new Popup(content, POPUP_TYPE.CONFIRM, "", {
          okButton: translate(
            "Overwrite",
            "STMemoryBooks_RecreateBuiltinsOverwrite",
          ),
          cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
        });
        const res = await confirmPopup.show();
        if (res === POPUP_RESULT.AFFIRMATIVE) {
          const result = await ArcPrompts.recreateBuiltInPrompts("overwrite");
          try {
            window.dispatchEvent(new CustomEvent("stmb-arc-presets-updated"));
          } catch (e) {
            /* noop */
          }
          toastr.success(
            __st_t_tag`Removed ${result?.removed || 0} built-in overrides`,
            translate("STMemoryBooks", "index.toast.title"),
          );
          // Refresh the manager popup
          popup.completeAffirmative();
          await showArcPromptManagerPopup();
        }
      } catch (error) {
        console.error(
          "STMemoryBooks: Error recreating built-in arc prompts:",
          error,
        );
        toastr.error(
          translate(
            "Failed to recreate built-in prompts",
            "STMemoryBooks_FailedToRecreateBuiltins",
          ),
          translate("STMemoryBooks", "index.toast.title"),
        );
      }
    });
}

/**
 * Arc preset CRUD helpers
 */
async function createNewArcPreset(popup) {
  const content = `
        <h3 data-i18n="STMemoryBooks_CreateNewPresetTitle">Create New Preset</h3>
        <div class="world_entry_form_control">
            <label for="stmb-apm-new-display-name">
                <h4 data-i18n="STMemoryBooks_DisplayNameTitle">Display Name:</h4>
                <input type="text" id="stmb-apm-new-display-name" class="text_pole" data-i18n="[placeholder]STMemoryBooks_MyCustomPreset" placeholder="My Custom Preset" />
            </label>
        </div>
        <div class="world_entry_form_control">
            <label for="stmb-apm-new-prompt">
                <h4 data-i18n="STMemoryBooks_PromptTitle">Prompt:</h4>
                <i class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="stmb-apm-new-prompt" title="Expand the editor" data-i18n="[title]STMemoryBooks_ExpandEditor"></i>
                <textarea id="stmb-apm-new-prompt" class="text_pole textarea_compact" rows="10" data-i18n="[placeholder]STMemoryBooks_EnterPromptPlaceholder" placeholder="Enter your prompt here..."></textarea>
            </label>
        </div>
    `;
  const editPopup = new Popup(content, POPUP_TYPE.TEXT, "", withGoBackButton({
    okButton: translate("Create", "STMemoryBooks_Create"),
    cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
  }));
  const result = await editPopup.show();
  if (result === POPUP_RESULT.AFFIRMATIVE) {
    const displayName = editPopup.dlg
      .querySelector("#stmb-apm-new-display-name")
      .value.trim();
    const prompt = editPopup.dlg
      .querySelector("#stmb-apm-new-prompt")
      .value.trim();
    if (!prompt) {
      toastr.error(
        translate(
          "Prompt cannot be empty",
          "STMemoryBooks_PromptCannotBeEmpty",
        ),
        "STMemoryBooks",
      );
      return;
    }
    try {
      await ArcPrompts.upsertPreset(null, prompt, displayName || null);
      toastr.success(
        translate(
          "Preset created successfully",
          "STMemoryBooks_PresetCreatedSuccessfully",
        ),
        "STMemoryBooks",
      );
      window.dispatchEvent(new CustomEvent("stmb-arc-presets-updated"));
      popup.completeAffirmative();
      await showArcPromptManagerPopup();
    } catch (error) {
      console.error("STMemoryBooks: Error creating arc preset:", error);
      toastr.error(
        translate(
          "Failed to create preset",
          "STMemoryBooks_FailedToCreatePreset",
        ),
        "STMemoryBooks",
      );
    }
  }
}

async function editArcPreset(popup, presetKey) {
  try {
    const displayName = await ArcPrompts.getDisplayName(presetKey);
    const prompt = await ArcPrompts.getPrompt(presetKey);
    const content = `
            <h3 data-i18n="STMemoryBooks_EditPresetTitle">Edit Preset</h3>
            <div class="world_entry_form_control">
                <label for="stmb-apm-edit-display-name">
                    <h4 data-i18n="STMemoryBooks_DisplayNameTitle">Display Name:</h4>
                    <input type="text" id="stmb-apm-edit-display-name" class="text_pole" value="${escapeHtml(displayName)}" />
                </label>
            </div>
            <div class="world_entry_form_control">
                <label for="stmb-apm-edit-prompt">
                    <h4 data-i18n="STMemoryBooks_PromptTitle">Prompt:</h4>
                    <i class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="stmb-apm-edit-prompt" title="Expand the editor" data-i18n="[title]STMemoryBooks_ExpandEditor"></i>
                    <textarea id="stmb-apm-edit-prompt" class="text_pole textarea_compact" rows="10">${escapeHtml(prompt)}</textarea>
                </label>
            </div>
        `;
    const editPopup = new Popup(content, POPUP_TYPE.TEXT, "", withGoBackButton({
      okButton: translate("Save", "STMemoryBooks_Save"),
      cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
    }));
    const result = await editPopup.show();
    if (result === POPUP_RESULT.AFFIRMATIVE) {
      const newDisplayName = editPopup.dlg
        .querySelector("#stmb-apm-edit-display-name")
        .value.trim();
      const newPrompt = editPopup.dlg
        .querySelector("#stmb-apm-edit-prompt")
        .value.trim();
      if (!newPrompt) {
        toastr.error(
          translate(
            "Prompt cannot be empty",
            "STMemoryBooks_PromptCannotBeEmpty",
          ),
          "STMemoryBooks",
        );
        return;
      }
      await ArcPrompts.upsertPreset(
        presetKey,
        newPrompt,
        newDisplayName || null,
      );
      toastr.success(
        translate(
          "Preset updated successfully",
          "STMemoryBooks_PresetUpdatedSuccessfully",
        ),
        "STMemoryBooks",
      );
      window.dispatchEvent(new CustomEvent("stmb-arc-presets-updated"));
      popup.completeAffirmative();
      await showArcPromptManagerPopup();
    }
  } catch (error) {
    console.error("STMemoryBooks: Error editing arc preset:", error);
    toastr.error(
      translate("Failed to edit preset", "STMemoryBooks_FailedToEditPreset"),
      "STMemoryBooks",
    );
  }
}

async function duplicateArcPreset(popup, presetKey) {
  try {
    const newKey = await ArcPrompts.duplicatePreset(presetKey);
    toastr.success(
      translate(
        "Preset duplicated successfully",
        "STMemoryBooks_PresetDuplicatedSuccessfully",
      ),
      "STMemoryBooks",
    );
    window.dispatchEvent(new CustomEvent("stmb-arc-presets-updated"));
    popup.completeAffirmative();
    await showArcPromptManagerPopup();
  } catch (error) {
    console.error("STMemoryBooks: Error duplicating arc preset:", error);
    toastr.error(
      translate(
        "Failed to duplicate preset",
        "STMemoryBooks_FailedToDuplicatePreset",
      ),
      "STMemoryBooks",
    );
  }
}

async function deleteArcPreset(popup, presetKey) {
  const displayName = await ArcPrompts.getDisplayName(presetKey);
  const confirmPopup = new Popup(
    `<h3 data-i18n="STMemoryBooks_DeletePresetTitle">Delete Preset</h3><p>${escapeHtml(tr("STMemoryBooks_DeletePresetConfirm", 'Are you sure you want to delete "{{name}}"?', { name: displayName }))}</p>`,
    POPUP_TYPE.CONFIRM,
    "",
    {
      okButton: translate("Delete", "STMemoryBooks_Delete"),
      cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
    },
  );
  try {
    applyLocale(confirmPopup.dlg);
  } catch (e) {
    /* no-op */
  }
  const result = await confirmPopup.show();
  if (result === POPUP_RESULT.AFFIRMATIVE) {
    try {
      await ArcPrompts.removePreset(presetKey);
      toastr.success(
        translate(
          "Preset deleted successfully",
          "STMemoryBooks_PresetDeletedSuccessfully",
        ),
        "STMemoryBooks",
      );
      window.dispatchEvent(new CustomEvent("stmb-arc-presets-updated"));
      popup.completeAffirmative();
      await showArcPromptManagerPopup();
    } catch (error) {
      console.error("STMemoryBooks: Error deleting arc preset:", error);
      toastr.error(
        translate(
          "Failed to delete preset",
          "STMemoryBooks_FailedToDeletePreset",
        ),
        "STMemoryBooks",
      );
    }
  }
}

async function exportArcPrompts() {
  try {
    const json = await ArcPrompts.exportToJSON();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stmb-arc-prompts.json";
    a.click();
    URL.revokeObjectURL(url);
    toastr.success(
      translate(
        "Prompts exported successfully",
        "STMemoryBooks_PromptsExportedSuccessfully",
      ),
      "STMemoryBooks",
    );
  } catch (error) {
    console.error("STMemoryBooks: Error exporting arc prompts:", error);
    toastr.error(
      translate(
        "Failed to export prompts",
        "STMemoryBooks_FailedToExportPrompts",
      ),
      "STMemoryBooks",
    );
  }
}

async function importArcPrompts(event, popup) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    await ArcPrompts.importFromJSON(text);
    toastr.success(
      translate(
        "Prompts imported successfully",
        "STMemoryBooks_PromptsImportedSuccessfully",
      ),
      "STMemoryBooks",
    );
    window.dispatchEvent(new CustomEvent("stmb-arc-presets-updated"));
    popup.completeAffirmative();
    await showArcPromptManagerPopup();
  } catch (error) {
    console.error("STMemoryBooks: Error importing arc prompts:", error);
    toastr.error(
      __st_t_tag`Failed to import prompts: ${error.message}`,
      "STMemoryBooks",
    );
  }
}

function pluralizeSummaryLabel(label) {
  const raw = String(label || "").trim();
  if (!raw) return "Entries";
  if (/series$/i.test(raw)) return raw;
  if (/memory$/i.test(raw)) return `${raw.slice(0, -1)}ies`;
  if (/y$/i.test(raw)) return `${raw.slice(0, -1)}ies`;
  return `${raw}s`;
}

function normalizeAutoConsolidationTargetTiers(value, options = {}) {
  const fallback = Array.isArray(options?.fallback)
    ? options.fallback
    : [1];

  if (value === undefined || value === null) {
    return [...fallback];
  }

  const isExplicitCollection =
    Array.isArray(value) || typeof value === "string";
  const rawValues = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,\s]+/g)
      : [value];
  const normalized = Array.from(
    new Set(
      rawValues
        .map((item) => Number(item))
        .filter((item) => Number.isFinite(item))
        .map((item) => clampInt(Math.trunc(item), 1, 5))
        .filter((item) => item >= 1 && item <= 5),
    ),
  ).sort((a, b) => a - b);
  if (normalized.length) {
    return normalized;
  }
  return isExplicitCollection ? [] : [...fallback];
}

function getSummaryTierOptions() {
  return STMB_SUMMARY_TIERS.filter((cfg) => cfg.tier >= 1 && cfg.tier <= 6).map(
    (cfg) => ({
      value: cfg.tier,
      label: `${cfg.tier} - ${cfg.label}`,
    }),
  );
}

function getAutoConsolidationTierOptions() {
  return getSummaryTierOptions().filter((option) => Number(option.value) <= 5);
}

async function maybePromptAutoConsolidation(targetTier, lorebookValidation = null) {
  const emptyResult = {
    checked: false,
    ready: false,
    prompted: false,
    alreadyPrompted: false,
  };

  try {
    const settings = initializeSettings();
    if (!settings?.moduleSettings?.autoConsolidationPromptEnabled) {
      return emptyResult;
    }

    const normalizedTargetTier = clampInt(Number(targetTier), 1, 6);
    const configuredTargetTiers = normalizeAutoConsolidationTargetTiers(
      settings.moduleSettings.autoConsolidationTargetTiers ??
        settings.moduleSettings.autoConsolidationTargetTier,
    );
    if (!configuredTargetTiers.includes(normalizedTargetTier)) {
      return emptyResult;
    }

    const sourceTier = getSourceTierForTarget(normalizedTargetTier);
    const lorebookState =
      lorebookValidation && lorebookValidation.valid
        ? lorebookValidation
        : await validateLorebook(true);
    if (!lorebookState?.valid || !lorebookState?.data) {
      return { ...emptyResult, checked: true, targetTier: normalizedTargetTier };
    }

    const lorebookData = lorebookState.data;
    if (migrateLorebookSummarySchema(lorebookData)) {
      await saveWorldInfo(lorebookState.name, lorebookData, true);
    }

    const requiredMin = normalizeSummaryMinChildren(
      settings.moduleSettings.summaryTierMinimums?.[normalizedTargetTier],
      getDefaultSummaryMinChildren(normalizedTargetTier),
    );
    const eligibleCount = Object.values(lorebookData.entries || {}).filter((entry) =>
      isEligibleSummarySourceEntry(entry, sourceTier),
    ).length;
    if (eligibleCount < requiredMin) {
      return {
        ...emptyResult,
        checked: true,
        targetTier: normalizedTargetTier,
        eligibleCount,
        requiredMin,
      };
    }

    const stmbData = getSceneMarkers() || {};
    const promptKey = `${normalizedTargetTier}:${eligibleCount}`;
    if (stmbData.autoConsolidationLastPromptKey === promptKey) {
      return {
        checked: true,
        ready: true,
        prompted: false,
        alreadyPrompted: true,
        targetTier: normalizedTargetTier,
        eligibleCount,
        requiredMin,
      };
    }
    stmbData.autoConsolidationLastPromptKey = promptKey;
    saveMetadataForCurrentContext();

    const sourceLabel = getSummaryTierLabel(sourceTier).toLowerCase();
    const sourcePlural = pluralizeSummaryLabel(sourceLabel).toLowerCase();
    const targetLabel = getSummaryTierLabel(normalizedTargetTier).toLowerCase();
    const content = `
      <h3>${escapeHtml(translate("Consolidation Available", "STMemoryBooks_AutoConsolidationPrompt_Title"))}</h3>
      <p>${escapeHtml(
        tr(
          "STMemoryBooks_AutoConsolidationPrompt_Body",
          "You now have {{count}} eligible {{sourcePlural}}. That meets the minimum of {{min}} needed to create a {{targetLabel}}.",
          {
            count: eligibleCount,
            sourcePlural,
            min: requiredMin,
            targetLabel,
          },
        ),
      )}</p>
      <p class="opacity70p">${escapeHtml(
        translate(
          "Open Consolidate Memories now?",
          "STMemoryBooks_AutoConsolidationPrompt_Question",
        ),
      )}</p>
    `;

    const popup = new Popup(content, POPUP_TYPE.CONFIRM, "", {
      okButton: translate(
        "Open Consolidation",
        "STMemoryBooks_OpenConsolidation",
      ),
      cancelButton: translate("Later", "STMemoryBooks_Later"),
    });
    const result = await popup.show();
    if (result === POPUP_RESULT.AFFIRMATIVE) {
      await showSummaryConsolidationPopup({
        initialTargetTier: normalizedTargetTier,
        lorebookValidation: lorebookState,
      });
    }
    return {
      checked: true,
      ready: true,
      prompted: true,
      alreadyPrompted: false,
      targetTier: normalizedTargetTier,
      eligibleCount,
      requiredMin,
    };
  } catch (error) {
    console.error("STMemoryBooks: Auto-consolidation prompt check failed:", error);
    return { ...emptyResult, error };
  }
}

async function maybePromptSelectedAutoConsolidation({
  minTargetTier = 1,
  lorebookValidation = null,
} = {}) {
  const settings = initializeSettings();
  if (!settings?.moduleSettings?.autoConsolidationPromptEnabled) {
    return null;
  }

  const minimumTier = clampInt(Number(minTargetTier), 1, 5);
  const configuredTargetTiers = normalizeAutoConsolidationTargetTiers(
    settings.moduleSettings.autoConsolidationTargetTiers ??
      settings.moduleSettings.autoConsolidationTargetTier,
  ).filter((tier) => tier >= minimumTier && tier <= 5);

  for (const targetTier of configuredTargetTiers) {
    const result = await maybePromptAutoConsolidation(targetTier, lorebookValidation);
    if (result?.ready || result?.error) {
      return result;
    }
  }
  return null;
}

function clearAutoConsolidationPromptState(targetTier) {
  const stmbData = getSceneMarkers() || {};
  const prefix = `${clampInt(Number(targetTier), 1, 6)}:`;
  if (
    typeof stmbData.autoConsolidationLastPromptKey === "string" &&
    stmbData.autoConsolidationLastPromptKey.startsWith(prefix)
  ) {
    delete stmbData.autoConsolidationLastPromptKey;
    saveMetadataForCurrentContext();
  }
}

async function runPostConsolidationCommitFlow({
  created,
  targetTier,
  lorebookName,
  lorebookData,
  chatRef = null,
} = {}) {
  if (Number(created || 0) <= 0) return;
  if (chatRef && !isStmbJobChatCurrent(chatRef)) {
    await markConsolidationPostEffectsDone(lorebookName, targetTier, getStmbChatKey(chatRef));
    return;
  }

  const normalizedTargetTier = clampInt(Number(targetTier), 1, 6);
  clearAutoConsolidationPromptState(normalizedTargetTier);
  if (normalizedTargetTier < 6) {
    await maybePromptSelectedAutoConsolidation({
      minTargetTier: normalizedTargetTier + 1,
      lorebookValidation: {
        valid: true,
        name: lorebookName,
        data: lorebookData,
      },
    });
  }
  await markConsolidationPostEffectsDone(lorebookName, normalizedTargetTier, getStmbChatKey(chatRef));
}

/**
 * Show summary consolidation popup
 */
async function showSummaryConsolidationPopup(popupOptions = {}) {
  const memoryBooksContext = getCurrentMemoryBooksContext();
  const applyCharacterFilters = !isCharacterAwarenessDisabled({}, memoryBooksContext);
  try {
    // Do not auto-create a lorebook for this path; allow UI to render
    const lorebookValidation = popupOptions?.lorebookValidation?.valid
      ? popupOptions.lorebookValidation
      : await validateLorebook(true);

    if (lorebookValidation?.handled) {
      return;
    }

    // If no lorebook is assigned, show a toast but still render the popup
    let lorebookName = lorebookValidation?.name || null;
    let lorebookData = lorebookValidation?.data || { entries: {} };

    if (!lorebookValidation?.valid || !lorebookName) {
      toastr.info(
        "No memory lorebook currently assigned, no memories found.",
        "SillyTavern Memory Books",
      );
      // Keep rendering the popup with empty data so the UI can render
      lorebookName = null;
      lorebookData = { entries: {} };
    }

    if (lorebookName && migrateLorebookSummarySchema(lorebookData)) {
      await saveWorldInfo(lorebookName, lorebookData, true);
    }

    const configuredLorebookName = lorebookName;
    let allEntries = Object.values(lorebookData.entries || {});
    const parseOrder = (t) => {
      if (typeof t !== "string") return 0;
      const m1 = t.match(/\[(\d+)\]/);
      if (m1) return parseInt(m1[1], 10);
      const m2 = t.match(/^(\d+)[\s-]/);
      if (m2) return parseInt(m2[1], 10);
      return 0;
    };
    const sortEntries = (entries) =>
      [...entries].sort(
        (a, b) => parseOrder(a.comment || "") - parseOrder(b.comment || ""),
      );

    // Presets for Arc Analysis
    await ArcPrompts.firstRunInitIfMissing(extension_settings?.STMemoryBooks);
    const presets = (await ArcPrompts.listPresets())
      .filter((preset) => !preset.regenerationOnly && !preset.groupChatOnly);
    const defaultPresetKey = await ArcPrompts.getDefaultPresetKey();

    // Defaults from settings
    const settings = initializeSettings();
    const tokenThreshold = settings?.moduleSettings?.tokenWarningThreshold ?? 30000;
    const arcOrderMode = String(settings?.moduleSettings?.summaryOrderMode || "auto");
    const arcOrderValue = Number.isFinite(Number(settings?.moduleSettings?.summaryOrderValue))
      ? Math.trunc(Number(settings.moduleSettings.summaryOrderValue))
      : 100;
    const arcReverseStart = Number.isFinite(Number(settings?.moduleSettings?.summaryReverseStart))
      ? Math.trunc(Number(settings.moduleSettings.summaryReverseStart))
      : 9999;
    const summaryEntrySettings = normalizeLorebookEntrySettings(
      settings?.moduleSettings?.summaryEntrySettings,
      {
        ...DEFAULT_LOREBOOK_ENTRY_SETTINGS,
        orderMode: arcOrderMode,
        orderValue: arcOrderValue,
        reverseStart: arcReverseStart,
      },
    );
    const tierOptions = getSummaryTierOptions();
    const initialTargetTier = clampInt(
      Number(popupOptions?.initialTargetTier ?? 1),
      1,
      6,
    );

    let content = "";
    content += `<h3>${escapeHtml(translate("Consolidate Memories", "STMemoryBooks_ConsolidateArcs_Title"))}</h3>`;

    const selectableLorebooks = Array.from(new Set([
      ...(Array.isArray(world_names) ? world_names : []),
      lorebookName,
    ].map((name) => String(name || "").trim()).filter(Boolean)));
    content += '<div class="world_entry_form_control">';
    content += `<label for="stmb-consolidation-lorebook"><strong>${escapeHtml(translate("Memory Book to consolidate", "STMemoryBooks_Consolidation_SourceMemoryBook"))}:</strong></label>`;
    content += '<select id="stmb-consolidation-lorebook" class="text_pole">';
    content += `<option value=""${lorebookName ? "" : " selected"} disabled>${escapeHtml(translate("Select a Memory Book...", "STMemoryBooks_Consolidation_SelectMemoryBook"))}</option>`;
    for (const name of selectableLorebooks) {
      const selected = name === lorebookName ? " selected" : "";
      content += `<option value="${escapeHtml(name)}"${selected}>${escapeHtml(name)}</option>`;
    }
    content += "</select>";
    content += `<small class="opacity70p">${escapeHtml(translate("Choose the Memory Book whose eligible entries should be consolidated. This choice applies only to this run.", "STMemoryBooks_Consolidation_SourceMemoryBookDesc"))}</small>`;
    content += "</div>";

    content += '<div class="world_entry_form_control">';
    content += `<label><strong>${escapeHtml(translate("Summary Tier", "STMemoryBooks_SummaryTier_Label"))}:</strong> `;
    content += '<select id="stmb-summary-tier" class="text_pole">';
    for (const cfg of tierOptions) {
      const selected = Number(cfg.value) === initialTargetTier ? " selected" : "";
      content += `<option value="${cfg.value}"${selected}>${escapeHtml(cfg.label)}</option>`;
    }
    content += "</select></label></div>";

    // Preset selector
    content += '<div class="world_entry_form_control">';
    content += `<label><strong>${escapeHtml(translate("Preset", "STMemoryBooks_ConsolidateArcs_Preset"))}:</strong> `;
    content += '<select id="stmb-arc-preset" class="text_pole">';
    for (const p of presets) {
      const key = String(p.key || "");
      const name = String(p.displayName || key);
      const sel = key === defaultPresetKey ? " selected" : "";
      content += `<option value="${escapeHtml(key)}"${sel}>${escapeHtml(name)}</option>`;
    }
    content += `</select></label> <button id="stmb-arc-rebuild-builtins" class="menu_button whitespacenowrap">${escapeHtml(translate("Rebuild from built-ins", "STMemoryBooks_Arc_RebuildBuiltins"))}</button></div>`;

    // Options row
    content += '<div class="flex-container">';
    content += `<label><span id="stmb-summary-maxpass-label">${escapeHtml(tr("STMemoryBooks_Arc_MaxPerPass", "Maximum number of {{stmbchildtier}} entries to process in each pass", { stmbchildtier: "memory" }))}</span> <input id="stmb-arc-maxpass" type="number" min="1" max="100" value="15" class="text_pole" style="width:80px"/></label>`;
    content += `<label>${escapeHtml(translate("Token Budget", "STMemoryBooks_Arc_TokenBudget"))} <input id="stmb-arc-token" type="number" min="1000" max="150000" value="${tokenThreshold}" class="text_pole" style="width:120px"/></label>`;
    content += `<label>${escapeHtml(translate("Number of automatic summary attempts", "STMemoryBooks_Arc_MaxPasses"))} <input id="stmb-arc-maxpasses" type="number" min="1" max="50" value="10" class="text_pole" style="width:100px"/></label>`;
    content += `<label><span id="stmb-summary-minassigned-label">${escapeHtml(tr("STMemoryBooks_Arc_MinAssigned", "Saved minimum eligible {{stmbchildtier}} needed before {{stmbtier}} is ready", { stmbchildtier: "memories", stmbtier: "arc" }))}</span> <input id="stmb-arc-minassigned" type="number" min="${MIN_SUMMARY_CHILDREN}" step="1" value="${getDefaultSummaryMinChildren(initialTargetTier)}" class="text_pole" style="width:110px"/></label>`;
    content += `<small id="stmb-summary-minassigned-note" class="opacity70p">${escapeHtml(translate("Also used for auto-consolidation readiness for this tier.", "STMemoryBooks_Arc_MinAssignedNote"))}</small>`;
    content += "</div>";

    // Saved lorebook entry settings for summaries
    content += '<div class="world_entry_form_control">';
    content += `<div><h4 class="stmb-section-title">${escapeHtml(translate("Lorebook Entry Settings", "STMemoryBooks_LorebookEntrySettings"))}</h4></div>`;
    content += `<small class="opacity70p">${escapeHtml(translate("These settings control how the generated summary is saved into the lorebook.", "STMemoryBooks_ConsolidateArcs_LorebookEntrySettingsDesc"))}</small>`;
    content += '</div>';

    content += '<div class="world_entry_form_control">';
    content += `<label for="stmb-summary-entry-const-vect"><strong>${escapeHtml(translate("Activation Mode", "STMemoryBooks_ActivationMode"))}:</strong></label>`;
    content += `<small class="opacity70p">${escapeHtml(translate("Vectorized is recommended for summaries.", "STMemoryBooks_ConsolidateArcs_ActivationModeDesc"))}</small>`;
    content += '<select id="stmb-summary-entry-const-vect" class="text_pole">';
    content += `<option value="link"${summaryEntrySettings.constVectMode === "link" ? " selected" : ""}>${escapeHtml(translate("Vectorized (Default)", "STMemoryBooks_Vectorized"))}</option>`;
    content += `<option value="blue"${summaryEntrySettings.constVectMode === "blue" ? " selected" : ""}>${escapeHtml(translate("Constant", "STMemoryBooks_Constant"))}</option>`;
    content += `<option value="green"${summaryEntrySettings.constVectMode === "green" ? " selected" : ""}>${escapeHtml(translate("Normal", "STMemoryBooks_Normal"))}</option>`;
    content += "</select>";
    content += "</div>";

    content += '<div class="world_entry_form_control">';
    content += `<label for="stmb-summary-entry-position"><strong>${escapeHtml(translate("Insertion Position", "STMemoryBooks_InsertionPosition"))}:</strong></label>`;
    content += `<small class="opacity70p">${escapeHtml(translate("Choose where consolidated summaries should be inserted in the lorebook.", "STMemoryBooks_ConsolidateArcs_InsertionPositionDesc"))}</small>`;
    content += '<select id="stmb-summary-entry-position" class="text_pole">';
    content += `<option value="0"${summaryEntrySettings.position === 0 ? " selected" : ""}>${escapeHtml(translate("↑Char", "STMemoryBooks_CharUp"))}</option>`;
    content += `<option value="1"${summaryEntrySettings.position === 1 ? " selected" : ""}>${escapeHtml(translate("↓Char", "STMemoryBooks_CharDown"))}</option>`;
    content += `<option value="5"${summaryEntrySettings.position === 5 ? " selected" : ""}>${escapeHtml(translate("↑EM", "STMemoryBooks_EMUp"))}</option>`;
    content += `<option value="6"${summaryEntrySettings.position === 6 ? " selected" : ""}>${escapeHtml(translate("↓EM", "STMemoryBooks_EMDown"))}</option>`;
    content += `<option value="2"${summaryEntrySettings.position === 2 ? " selected" : ""}>${escapeHtml(translate("↑AN", "STMemoryBooks_ANUp"))}</option>`;
    content += `<option value="3"${summaryEntrySettings.position === 3 ? " selected" : ""}>${escapeHtml(translate("↓AN", "STMemoryBooks_ANDown"))}</option>`;
    content += `<option value="7"${summaryEntrySettings.position === 7 ? " selected" : ""}>${escapeHtml(translate("Outlet", "STMemoryBooks_Outlet"))}</option>`;
    content += "</select>";
    content += "</div>";

    content += `<div id="stmb-summary-entry-outlet-name-container" class="world_entry_form_control${summaryEntrySettings.position === 7 ? "" : " displayNone"}">`;
    content += `<label for="stmb-summary-entry-outlet-name"><strong>${escapeHtml(translate("Outlet Name", "STMemoryBooks_OutletName"))}:</strong></label>`;
    content += `<input type="text" id="stmb-summary-entry-outlet-name" class="text_pole" placeholder="${escapeHtml(translate("Outlet name", "STMemoryBooks_OutletNamePlaceholder"))}" value="${escapeHtml(summaryEntrySettings.outletName || "")}">`;
    content += "</div>";

    content += '<div class="world_entry_form_control">';
    content += `<div><h4 class="stmb-section-title">${escapeHtml(translate("Insertion Order", "STMemoryBooks_InsertionOrder"))}</h4></div>`;
    content += `<small class="opacity70p">${escapeHtml(translate("Controls the lorebook 'order' for newly created summaries only.", "STMemoryBooks_Arc_Order_Help"))}</small>`;
    content += '<div style="display:flex; flex-direction:column; gap:6px; margin-top:6px">';
    content += `<label class="checkbox_label"><input type="radio" name="stmb-arc-order-mode" value="auto"${
      summaryEntrySettings.orderMode === "auto" ? " checked" : ""
    }> <span>${escapeHtml(translate("Auto (uses summary #)", "STMemoryBooks_Arc_AutoOrder"))}</span></label>`;
    content += `<label class="checkbox_label"><input type="radio" name="stmb-arc-order-mode" value="reverse"${
      summaryEntrySettings.orderMode === "reverse" ? " checked" : ""
    }> <span>${escapeHtml(translate("Reverse (only use with Outlets)", "STMemoryBooks_ReverseOrder"))}</span> <input type="number" id="stmb-arc-reverse-start" value="${escapeHtml(String(summaryEntrySettings.reverseStart))}" class="text_pole ${
      summaryEntrySettings.orderMode === "reverse" ? "" : "displayNone"
    } width100px" min="100" max="9999" step="1" style="margin-left: auto;"></label>`;
    content += `<label class="checkbox_label"><input type="radio" name="stmb-arc-order-mode" value="manual"${
      summaryEntrySettings.orderMode === "manual" ? " checked" : ""
    }> <span>${escapeHtml(translate("Manual", "STMemoryBooks_ManualOrder"))}</span> <input type="number" id="stmb-arc-order-value" value="${escapeHtml(String(summaryEntrySettings.orderValue))}" class="text_pole ${
      summaryEntrySettings.orderMode === "manual" ? "" : "displayNone"
    } width100px" min="0" max="9999" step="1" style="margin-left: auto;"></label>`;
    content += "</div>";
    content += "</div>";

    content += '<div class="world_entry_form_control">';
    content += `<div><h4 class="stmb-section-title">${escapeHtml(translate("Recursion Settings", "STMemoryBooks_RecursionSettings"))}</h4></div>`;
    content += '<div class="buttons_block justifyCenter">';
    content += `<label class="checkbox_label"><input type="checkbox" id="stmb-summary-entry-prevent-recursion"${
      summaryEntrySettings.preventRecursion ? " checked" : ""
    }> <span>${escapeHtml(translate("Prevent Recursion", "STMemoryBooks_PreventRecursion"))}</span></label>`;
    content += `<label class="checkbox_label"><input type="checkbox" id="stmb-summary-entry-delay-recursion"${
      summaryEntrySettings.delayUntilRecursion ? " checked" : ""
    }> <span>${escapeHtml(translate("Delay Until Recursion", "STMemoryBooks_DelayUntilRecursion"))}</span></label>`;
    content += '</div>';
    content += '</div>';

    // Disable originals toggle
    content += '<div class="world_entry_form_control" class="flex-container"><div class="flex flexFlowRow alignItemsBaseline">';
    content += `<label class="checkbox_label"><input id="stmb-arc-disable-originals" type="checkbox" checked /> ${escapeHtml(translate("Disable selected source entries after creating summaries", "STMemoryBooks_ConsolidateArcs_DisableOriginals"))}</label>`;
    content += "</div></div>";

    // Entries checklist
    content += `<div class="world_entry_form_control"><div id="stmb-summary-lock-status" class="opacity70p marginBot5"></div>`;
    content += `<div class="stmb-button-row marginBot5">`;
    content += `<button id="stmb-arc-select-all" class="menu_button stmb-nowrap-button">${escapeHtml(translate("Select All", "STMemoryBooks_SelectAll"))}</button>`;
    content += `<button id="stmb-arc-deselect-all" class="menu_button stmb-nowrap-button">${escapeHtml(translate("Deselect All", "STMemoryBooks_DeselectAll"))}</button>`;
    content += `</div>`;
    content += `<div id="stmb-arc-list" style="max-height:300px; overflow-y:auto; border:1px solid var(--SmartHover2); padding:6px"></div>`;
    content += `<small id="stmb-summary-tip" class="opacity70p">${escapeHtml(translate("Tip: uncheck entries that should not be included.", "STMemoryBooks_ConsolidateArcs_Tip"))}</small>`;
    content += "</div>";

    let popup;
    const persistSummaryConsolidationPopupSettings = (popupElement) => {
      if (!popupElement) {
        return false;
      }

      const liveSettings = initializeSettings();
      const nextSummaryEntrySettings = readSummaryEntrySettings();
      let hasChanges = false;

      if (
        JSON.stringify(nextSummaryEntrySettings) !==
        JSON.stringify(liveSettings.moduleSettings.summaryEntrySettings || {})
      ) {
        liveSettings.moduleSettings.summaryEntrySettings = {
          ...nextSummaryEntrySettings,
        };
        liveSettings.moduleSettings.summaryOrderMode =
          nextSummaryEntrySettings.orderMode;
        liveSettings.moduleSettings.summaryOrderValue =
          nextSummaryEntrySettings.orderValue;
        liveSettings.moduleSettings.summaryReverseStart =
          nextSummaryEntrySettings.reverseStart;
        liveSettings.moduleSettings.arcOrderMode = nextSummaryEntrySettings.orderMode;
        liveSettings.moduleSettings.arcOrderValue =
          nextSummaryEntrySettings.orderValue;
        liveSettings.moduleSettings.arcReverseStart =
          nextSummaryEntrySettings.reverseStart;
        hasChanges = true;
      }

      if (hasChanges) {
        saveSettingsDebounced();
      }

      return hasChanges;
    };

    const summaryPopupOptions = {
      wide: true,
      large: true,
      allowVerticalScrolling: true,
      okButton: translate("Run", "STMemoryBooks_Run"),
      cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
      onClose: () => {
        try {
          persistSummaryConsolidationPopupSettings(popup?.dlg);
        } catch (error) {
          console.error(
            "STMemoryBooks: Failed to save consolidation popup settings:",
            error,
          );
        }
      },
    };
    popup = new Popup(
      DOMPurify.sanitize(content),
      POPUP_TYPE.TEXT,
      "",
      popupOptions.showGoBack ? withGoBackButton(summaryPopupOptions) : summaryPopupOptions,
    );

    // Attach handlers before show
    const dlg = popup.dlg;
    let isSourceLorebookLoading = false;
    let sourceLorebookLoadSequence = 0;
    try {
      applyLocale(dlg);
    } catch (e) {
      /* noop */
    }
    const getCurrentTargetTier = () =>
      clampInt(readIntInput(dlg.querySelector("#stmb-summary-tier"), 1), 1, 6);
    const getCandidatesForTier = (targetTier) => {
      const eligibleEntries = allEntries.filter((entry) =>
        isEligibleSummarySourceEntry(entry, getSourceTierForTarget(targetTier)),
      );
      const isConfiguredGroupLorebook =
        applyCharacterFilters && memoryBooksContext.isGroupChat &&
        lorebookName === configuredLorebookName;
      return sortEntries(filterManualGroupEntriesForRole(eligibleEntries, {
        role: "group",
        sameLorebook: isConfiguredGroupLorebook,
      }));
    };
    const getSavedSummaryTierMinimum = (targetTier) =>
      settings.moduleSettings.summaryTierMinimums?.[targetTier] ??
      getDefaultSummaryMinChildren(targetTier);
    const readSummaryEntrySettings = () =>
      normalizeLorebookEntrySettings(
        {
          constVectMode:
            dlg.querySelector("#stmb-summary-entry-const-vect")?.value ||
            summaryEntrySettings.constVectMode,
          position: readIntInput(
            dlg.querySelector("#stmb-summary-entry-position"),
            summaryEntrySettings.position,
          ),
          outletName:
            dlg.querySelector("#stmb-summary-entry-outlet-name")?.value || "",
          orderMode:
            dlg.querySelector('input[name="stmb-arc-order-mode"]:checked')?.value ||
            summaryEntrySettings.orderMode,
          orderValue: readIntInput(
            dlg.querySelector("#stmb-arc-order-value"),
            summaryEntrySettings.orderValue,
          ),
          reverseStart: readIntInput(
            dlg.querySelector("#stmb-arc-reverse-start"),
            summaryEntrySettings.reverseStart,
          ),
          preventRecursion:
            !!dlg.querySelector("#stmb-summary-entry-prevent-recursion")?.checked,
          delayUntilRecursion:
            !!dlg.querySelector("#stmb-summary-entry-delay-recursion")?.checked,
        },
        summaryEntrySettings,
      );
    const persistCurrentTierMinimum = () => {
      const targetTier = getCurrentTargetTier();
      const minInput = dlg.querySelector("#stmb-arc-minassigned");
      const requiredMin = normalizeSummaryMinChildren(
        readIntInput(minInput, getSavedSummaryTierMinimum(targetTier)),
        getSavedSummaryTierMinimum(targetTier),
      );
      if (minInput) {
        minInput.value = String(requiredMin);
      }
      settings.moduleSettings.summaryTierMinimums[targetTier] = requiredMin;
      extension_settings.STMemoryBooks.moduleSettings.summaryTierMinimums[
        targetTier
      ] = requiredMin;
      saveSettingsDebounced();
      return requiredMin;
    };
    const renderTierState = () => {
      const targetTier = getCurrentTargetTier();
      const sourceTier = getSourceTierForTarget(targetTier);
      const sourceLabel = getSummaryTierLabel(sourceTier);
      const sourcePlural = pluralizeSummaryLabel(sourceLabel);
      const targetLabel = getSummaryTierLabel(targetTier);
      const candidates = getCandidatesForTier(targetTier);
      const requiredMin = normalizeSummaryMinChildren(
        getSavedSummaryTierMinimum(targetTier),
        getDefaultSummaryMinChildren(targetTier),
      );

      const minLabel = dlg.querySelector("#stmb-summary-minassigned-label");
      const maxPassLabel = dlg.querySelector("#stmb-summary-maxpass-label");
      if (maxPassLabel) {
        maxPassLabel.textContent = tr(
          "STMemoryBooks_Arc_MaxPerPass",
          "Maximum number of {{stmbchildtier}} entries to process in each pass",
          { stmbchildtier: sourceLabel.toLowerCase() },
        );
      }
      if (minLabel) {
        minLabel.textContent = tr(
          "STMemoryBooks_Arc_MinAssigned",
          "Saved minimum eligible {{stmbchildtier}} needed before {{stmbtier}} is ready",
          {
            stmbchildtier: sourcePlural.toLowerCase(),
            stmbtier: targetLabel.toLowerCase(),
          },
        );
      }
      const minInput = dlg.querySelector("#stmb-arc-minassigned");
      if (minInput) {
        minInput.value = String(requiredMin);
        minInput.min = String(MIN_SUMMARY_CHILDREN);
      }
      const locked = candidates.length < requiredMin;
      const statusEl = dlg.querySelector("#stmb-summary-lock-status");
      if (statusEl) {
        if (isSourceLorebookLoading) {
          statusEl.textContent = translate(
            "Loading Memory Book...",
            "STMemoryBooks_Consolidation_LoadingMemoryBook",
          );
          statusEl.className = "info-block marginBot5";
        } else {
          statusEl.textContent = `Need ${requiredMin} eligible ${sourcePlural}, have ${candidates.length}.`;
          statusEl.className = locked
            ? "info-block warning marginBot5"
            : "info-block marginBot5";
        }
      }
      const tipEl = dlg.querySelector("#stmb-summary-tip");
      if (tipEl) {
        tipEl.textContent = `Tip: uncheck ${sourcePlural.toLowerCase()} that should not be included.`;
      }

      const listEl = dlg.querySelector("#stmb-arc-list");
      if (listEl) {
        listEl.innerHTML = "";
        if (!isSourceLorebookLoading) {
          for (const e of candidates) {
            const title = e.comment || "(untitled)";
            const uid = String(e.uid);
            const row = document.createElement("label");
            row.className = "flex-container flexGap10";
            row.style.alignItems = "center";
            row.style.margin = "2px 0";
            row.innerHTML = `<input type="checkbox" class="stmb-arc-item" value="${escapeHtml(uid)}" checked /> <span>${escapeHtml(title)}</span>`;
            listEl.appendChild(row);
          }
        }
      }

      if (popup.okButton) {
        const runDisabled = isSourceLorebookLoading || !lorebookName || locked;
        popup.okButton.disabled = runDisabled;
        popup.okButton.style.pointerEvents = runDisabled ? "none" : "";
        popup.okButton.style.opacity = runDisabled ? "0.5" : "";
        popup.okButton.title = isSourceLorebookLoading
          ? translate(
              "Loading Memory Book...",
              "STMemoryBooks_Consolidation_LoadingMemoryBook",
            )
          : locked
          ? `Need at least ${requiredMin} eligible ${sourcePlural.toLowerCase()}`
          : "";
      }
    };
    dlg
      .querySelector("#stmb-consolidation-lorebook")
      ?.addEventListener("change", async (event) => {
        const selectedLorebookName = String(event.target.value || "").trim();
        if (!selectedLorebookName || selectedLorebookName === lorebookName) return;

        const loadSequence = ++sourceLorebookLoadSequence;
        isSourceLorebookLoading = true;
        renderTierState();

        try {
          const selectedLorebookData = await loadWorldInfo(selectedLorebookName);
          if (!selectedLorebookData?.entries) {
            throw new Error("Failed to load the selected Memory Book.");
          }
          if (loadSequence !== sourceLorebookLoadSequence) return;

          if (migrateLorebookSummarySchema(selectedLorebookData)) {
            await saveWorldInfo(selectedLorebookName, selectedLorebookData, true);
          }
          if (loadSequence !== sourceLorebookLoadSequence) return;

          lorebookName = selectedLorebookName;
          lorebookData = selectedLorebookData;
          allEntries = Object.values(lorebookData.entries || {});
        } catch (error) {
          if (loadSequence !== sourceLorebookLoadSequence) return;
          console.error(
            `STMemoryBooks: Failed to load consolidation Memory Book "${selectedLorebookName}":`,
            error,
          );
          event.target.value = lorebookName || "";
          toastr.error(
            tr(
              "STMemoryBooks_Consolidation_LoadFailed",
              'Could not load Memory Book "{{name}}".',
              { name: selectedLorebookName },
            ),
            "STMemoryBooks",
          );
        } finally {
          if (loadSequence === sourceLorebookLoadSequence) {
            isSourceLorebookLoading = false;
            renderTierState();
          }
        }
      });
    dlg
      .querySelector("#stmb-summary-tier")
      ?.addEventListener("change", renderTierState);
    dlg
      .querySelector("#stmb-arc-minassigned")
      ?.addEventListener("input", () => {
        persistCurrentTierMinimum();
        const listEl = dlg.querySelector("#stmb-arc-list");
        const selectedById = new Set(
          Array.from(dlg.querySelectorAll(".stmb-arc-item"))
            .filter((cb) => cb.checked)
            .map((cb) => String(cb.value)),
        );
        renderTierState();
        if (listEl) {
          dlg.querySelectorAll(".stmb-arc-item").forEach((cb) => {
            cb.checked = selectedById.has(String(cb.value));
          });
        }
      });
    dlg
      .querySelector("#stmb-arc-select-all")
      ?.addEventListener("click", (e) => {
        e.preventDefault();
        dlg
          .querySelectorAll(".stmb-arc-item")
          .forEach((cb) => (cb.checked = true));
      });
    dlg
      .querySelector("#stmb-arc-deselect-all")
      ?.addEventListener("click", (e) => {
        e.preventDefault();
        dlg
          .querySelectorAll(".stmb-arc-item")
          .forEach((cb) => (cb.checked = false));
      });

    // Arc order mode visibility
    const syncSummaryEntrySettingsVisibility = () => {
      const mode =
        dlg.querySelector('input[name="stmb-arc-order-mode"]:checked')?.value ||
        "auto";
      const position = readIntInput(
        dlg.querySelector("#stmb-summary-entry-position"),
        summaryEntrySettings.position,
      );
      dlg
        .querySelector("#stmb-summary-entry-outlet-name-container")
        ?.classList.toggle("displayNone", position !== 7);
      dlg
        .querySelector("#stmb-arc-reverse-start")
        ?.classList.toggle("displayNone", mode !== "reverse");
      dlg
        .querySelector("#stmb-arc-order-value")
        ?.classList.toggle("displayNone", mode !== "manual");
    };
    dlg
      .querySelector("#stmb-summary-entry-position")
      ?.addEventListener("change", syncSummaryEntrySettingsVisibility);
    dlg
      .querySelectorAll('input[name="stmb-arc-order-mode"]')
      .forEach((el) => el.addEventListener("change", syncSummaryEntrySettingsVisibility));
    dlg
      .querySelectorAll(
        [
          "#stmb-summary-entry-const-vect",
          "#stmb-summary-entry-position",
          "#stmb-summary-entry-outlet-name",
          "#stmb-arc-reverse-start",
          "#stmb-arc-order-value",
          "#stmb-summary-entry-prevent-recursion",
          "#stmb-summary-entry-delay-recursion",
          'input[name="stmb-arc-order-mode"]',
        ].join(", "),
      )
      .forEach((el) =>
        el.addEventListener("change", () => {
          persistSummaryConsolidationPopupSettings(dlg);
        }),
      );
    syncSummaryEntrySettingsVisibility();
    renderTierState();

    // Rebuild Arc prompts from built-ins with backup and refresh preset list
    dlg
      .querySelector("#stmb-arc-rebuild-builtins")
      ?.addEventListener("click", async (e) => {
        e.preventDefault();
        try {
          const confirmContent = `
                    <h3>${escapeHtml(translate("Rebuild Consolidation Prompts from Built-ins", "STMemoryBooks_Arc_RebuildTitle"))}</h3>
                    <div class="info-block warning">
                        ${escapeHtml(translate("This will overwrite your saved Consolidation prompt presets with the built-ins. A timestamped backup will be created.", "STMemoryBooks_Arc_RebuildWarning"))}
                    </div>
                    <p class="opacity70p">${escapeHtml(translate("After rebuild, the preset list will refresh automatically.", "STMemoryBooks_Arc_RebuildNote"))}</p>
                `;
          const confirmPopup = new Popup(
            confirmContent,
            POPUP_TYPE.CONFIRM,
            "",
            {
              okButton: translate("Rebuild", "STMemoryBooks_Rebuild"),
              cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
            },
          );
          const cres = await confirmPopup.show();
          if (cres !== POPUP_RESULT.AFFIRMATIVE) return;

          const result = await ArcPrompts.rebuildFromBuiltIns({ backup: true });

          // Reload presets and repopulate selector
          const newPresets = (await ArcPrompts.listPresets())
            .filter((preset) => !preset.regenerationOnly && !preset.groupChatOnly);
          const selEl = dlg.querySelector("#stmb-arc-preset");
          if (selEl) {
            const selectedBefore = selEl.value || defaultPresetKey;
            selEl.innerHTML = "";
            for (const p of newPresets) {
              const key = String(p.key || "");
              const name = String(p.displayName || key);
              const opt = document.createElement("option");
              opt.value = key;
              opt.textContent = name;
              selEl.appendChild(opt);
            }
            if (
              Array.from(selEl.options).some((o) => o.value === selectedBefore)
            ) {
              selEl.value = selectedBefore;
            } else {
              selEl.value = await ArcPrompts.getDefaultPresetKey();
            }
          }

          try {
            window.dispatchEvent(new CustomEvent("stmb-arc-presets-updated"));
          } catch (e2) {
            /* noop */
          }

          const backupMsg = result?.backupName
            ? ` (backup: ${result.backupName}) `
            : "";
          toastr.success(
            __st_t_tag`Rebuilt consolidation prompts (${result?.count || 0} presets)${backupMsg}`,
            "STMemoryBooks",
          );
        } catch (err) {
          console.error("STMemoryBooks: Arc prompts rebuild failed:", err);
          toastr.error(
            __st_t_tag`Failed to rebuild consolidation prompts: ${err.message}`,
            "STMemoryBooks",
          );
        }
      });

    const res = await popup.show();
    if (res !== POPUP_RESULT.AFFIRMATIVE) return;

    const targetTier = clampInt(
      readIntInput(dlg.querySelector("#stmb-summary-tier"), 1),
      1,
      6,
    );
    const sourceTier = getSourceTierForTarget(targetTier);
    const sourceLabel = getSummaryTierLabel(sourceTier);
    const targetLabel = getSummaryTierLabel(targetTier);
    const sourcePlural = pluralizeSummaryLabel(sourceLabel);
    const candidates = getCandidatesForTier(targetTier);
    const requiredMin = normalizeSummaryMinChildren(
      readIntInput(
        dlg.querySelector("#stmb-arc-minassigned"),
        settings.moduleSettings.summaryTierMinimums?.[targetTier] ??
          getDefaultSummaryMinChildren(targetTier),
      ),
      settings.moduleSettings.summaryTierMinimums?.[targetTier] ??
        getDefaultSummaryMinChildren(targetTier),
    );

    if (candidates.length < requiredMin) {
      toastr.error(
        `Need at least ${requiredMin} eligible ${sourcePlural.toLowerCase()} to create a ${targetLabel.toLowerCase()}.`,
        "STMemoryBooks",
      );
      return;
    }

    const selected = Array.from(dlg.querySelectorAll(".stmb-arc-item"))
      .filter((cb) => cb.checked)
      .map((cb) => cb.value);
    if (selected.length === 0) {
      toastr.error(
        `Select at least one ${sourceLabel.toLowerCase()} to consolidate.`,
        "STMemoryBooks",
      );
      return;
    }

    if (!lorebookName) {
      toastr.info(
        "Summary consolidation requires a memory lorebook. No lorebook assigned.",
        "STMemoryBooks",
      );
      return;
    }

    const consolidationProfile = snapshotConsolidationProfile();
    const presetKey = String(
      dlg.querySelector("#stmb-arc-preset")?.value || defaultPresetKey,
    );
    const options = {
      presetKey,
      targetTier,
      maxItemsPerPass: Math.max(
        1,
        readIntInput(dlg.querySelector("#stmb-arc-maxpass"), 12),
      ),
      maxPasses: Math.max(
        1,
        readIntInput(dlg.querySelector("#stmb-arc-maxpasses"), 10),
      ),
      minAssigned: requiredMin,
      tokenTarget: Math.max(
        1000,
        readIntInput(dlg.querySelector("#stmb-arc-token"), tokenThreshold),
      ),
    };
    const disableOriginals = !!dlg.querySelector("#stmb-arc-disable-originals")
      ?.checked;

    const chosenSummaryEntrySettings = readSummaryEntrySettings();
    const normalizedArcOrderMode = chosenSummaryEntrySettings.orderMode;
    const chosenArcOrderValue = chosenSummaryEntrySettings.orderValue;
    const chosenArcReverseStart = chosenSummaryEntrySettings.reverseStart;
    extension_settings.STMemoryBooks.moduleSettings.summaryOrderMode =
      normalizedArcOrderMode;
    extension_settings.STMemoryBooks.moduleSettings.summaryOrderValue =
      chosenArcOrderValue;
    extension_settings.STMemoryBooks.moduleSettings.summaryReverseStart =
      chosenArcReverseStart;
    settings.moduleSettings.summaryOrderMode = normalizedArcOrderMode;
    settings.moduleSettings.summaryOrderValue = chosenArcOrderValue;
    settings.moduleSettings.summaryReverseStart = chosenArcReverseStart;
    extension_settings.STMemoryBooks.moduleSettings.summaryEntrySettings = {
      ...chosenSummaryEntrySettings,
    };
    settings.moduleSettings.summaryEntrySettings = {
      ...chosenSummaryEntrySettings,
    };
    extension_settings.STMemoryBooks.moduleSettings.summaryTierMinimums[
      targetTier
    ] = requiredMin;
    extension_settings.STMemoryBooks.moduleSettings.arcOrderMode =
      normalizedArcOrderMode;
    extension_settings.STMemoryBooks.moduleSettings.arcOrderValue =
      chosenArcOrderValue;
    extension_settings.STMemoryBooks.moduleSettings.arcReverseStart =
      chosenArcReverseStart;
    settings.moduleSettings.arcOrderMode = normalizedArcOrderMode;
    settings.moduleSettings.arcOrderValue = chosenArcOrderValue;
    settings.moduleSettings.arcReverseStart = chosenArcReverseStart;
    saveSettingsDebounced();

    const entryMap = new Map(candidates.map((e) => [String(e.uid), e]));
    const selectedEntries = selected
      .map((id) => entryMap.get(String(id)))
      .filter(Boolean);
    const selectedCanonicalNumbers = new Set(
      selectedEntries.flatMap((entry) =>
        getEntrySourceCanonicalNumbers(entry, lorebookData),
      ),
    );
    const selectedSourceFingerprints = Object.fromEntries(
      selectedEntries.map((entry) => [String(entry.uid), fingerprintLorebookEntry(entry)]),
    );
    let consolidationWorkItems = [{
      lorebookName,
      lorebookData,
      selectedEntries,
      sourceFingerprints: selectedSourceFingerprints,
      count: selectedEntries.length,
      requiredMin,
      role: "group",
      entryMetadata: applyCharacterFilters ? buildManualGroupRoleMetadata("group") : null,
    }];
    let useGroupChatPrompt = false;

    try {
      const boundLorebooks = lorebookName === configuredLorebookName
        ? await getManualGroupConsolidationLorebooks(lorebookName, lorebookData, null, memoryBooksContext)
        : [{ role: "group", lorebookName, lorebookData, member: null, members: [] }];
      useGroupChatPrompt = hasGroupAndCharacterConsolidationTopology(boundLorebooks);
      if (boundLorebooks.length > 1) {
        const readyItems = [];
        const skippedItems = [];
        for (const item of boundLorebooks) {
          if (item.role === "group" && item.lorebookName === lorebookName) {
            readyItems.push(consolidationWorkItems[0]);
            continue;
          }
          const eligibleItemEntries = Object.values(item.lorebookData.entries || {}).filter((entry) => {
            if (!isEligibleSummarySourceEntry(entry, sourceTier)) return false;
            if (selectedCanonicalNumbers.size === 0) return true;
            return getEntrySourceCanonicalNumbers(entry, item.lorebookData)
              .some((number) => selectedCanonicalNumbers.has(number));
          });
          const itemEntries = sortEntries(filterManualGroupEntriesForRole(
            eligibleItemEntries,
            {
              role: item.role,
              sameLorebook: item.sameLorebook,
              members: item.members || (item.member ? [item.member] : []),
            },
          ));
          const selectedItemEntries = item.role === "character"
            ? withCharacterGapMarkers(itemEntries, lorebookData, item.members || item.member)
            : itemEntries;
          const workItem = {
            ...item,
            selectedEntries: selectedItemEntries,
            sourceFingerprints: Object.fromEntries(
              itemEntries.map((entry) => [String(entry.uid), fingerprintLorebookEntry(entry)]),
            ),
            count: itemEntries.length,
            requiredMin,
            entryMetadata: buildManualGroupRoleMetadata(item.role, {
              prioritizeCharacter: item.sameLorebook,
            }),
          };
          if (itemEntries.length >= requiredMin) {
            readyItems.push(workItem);
          } else {
            skippedItems.push(workItem);
          }
        }
        if (!await confirmPartialGroupConsolidation(readyItems, skippedItems, targetLabel.toLowerCase())) {
          return;
        }
        consolidationWorkItems = readyItems;
      }
    } catch (error) {
      toastr.error(error.message || String(error), "STMemoryBooks");
      return;
    }

    const selectedPromptText = await ArcPrompts.getPrompt(presetKey);
    const groupChatPromptText = useGroupChatPrompt
      ? await ArcPrompts.getPrompt(GROUP_CHAT_CONSOLIDATION_PRESET_KEY)
      : "";
    consolidationWorkItems = consolidationWorkItems.map((workItem) => ({
      ...workItem,
      analysisOptions: buildConsolidationWorkItemOptions(
        workItem,
        options,
        {
          useGroupChatPrompt,
          selectedPromptText,
          groupChatPromptText,
        },
      ),
    }));
    const primaryWorkItem =
      consolidationWorkItems.find((workItem) =>
        workItem.role === "group" && workItem.lorebookName === lorebookName,
      )
      || consolidationWorkItems[0];
    const primarySelectedEntries = primaryWorkItem?.selectedEntries || selectedEntries;
    const primaryAnalysisOptions = primaryWorkItem?.analysisOptions || {
      ...options,
      promptText: selectedPromptText,
    };
    const primaryEntryMetadata = primaryWorkItem?.entryMetadata || null;

    if (areStmbJobsEnabled()) {
      const chatRef = getCurrentStmbChatRef();
      const profileSettings = consolidationProfile;
      for (const workItem of consolidationWorkItems) {
        const analysisOptions = workItem.analysisOptions || primaryAnalysisOptions;
        enqueueStmbJob({
          type: "consolidation",
          title: targetLabel,
          detail: `${workItem.lorebookName}: ${sourceLabel} -> ${targetLabel}`,
          chatRef,
          chatKey: getStmbChatKey(chatRef),
          lorebookName: workItem.lorebookName,
          payload: {
            lorebookName: workItem.lorebookName,
            targetTier,
            selectedEntries: deepClone(workItem.selectedEntries),
            sourceFingerprints: workItem.sourceFingerprints,
            presetKey: analysisOptions.presetKey,
            promptText: analysisOptions.promptText,
            profileSettings,
            maxItemsPerPass: analysisOptions.maxItemsPerPass,
            maxPasses: analysisOptions.maxPasses,
            minAssigned: requiredMin,
            tokenTarget: analysisOptions.tokenTarget,
            disableOriginals,
            summaryEntrySettings: chosenSummaryEntrySettings,
            summaryOrderMode: normalizedArcOrderMode,
            summaryOrderValue: chosenArcOrderValue,
            summaryReverseStart: chosenArcReverseStart,
            entryMetadata: workItem.entryMetadata,
            applyCharacterFilters,
          },
        });
      }
      toastr.info(
        consolidationWorkItems.length === 1
          ? translate("Consolidation job queued.", "STMemoryBooks_Jobs_ConsolidationQueued")
          : tr("STMemoryBooks_Jobs_ConsolidationQueuedMany", "{{count}} consolidation jobs queued.", { count: consolidationWorkItems.length }),
        "STMemoryBooks",
      );
      return;
    }

    toastr.info(
      `Consolidating ${sourcePlural.toLowerCase()} into ${pluralizeSummaryLabel(
        targetLabel,
      ).toLowerCase()}...`,
      "STMemoryBooks",
      { timeOut: 0 },
    );

    if (consolidationWorkItems.length > 1 && !settings.moduleSettings?.showConsolidationPreviews) {
      let totalCreated = 0;
      for (const workItem of consolidationWorkItems) {
        let itemAnalysis = null;
        try {
          itemAnalysis = await runSummaryAnalysisSequential(
            workItem.selectedEntries,
            workItem.analysisOptions,
            consolidationProfile,
          );
        } catch (e) {
          if (isStmbStopError(e)) return;
          toastr.error(__st_t_tag`Summary analysis failed for "${workItem.lorebookName}": ${e.message}`, "STMemoryBooks");
          return;
        }
        const itemCandidates = Array.isArray(itemAnalysis?.summaryCandidates)
          ? itemAnalysis.summaryCandidates
          : [];
        if (itemCandidates.length === 0) {
          toastr.warning(__st_t_tag`No usable summaries were produced for "${workItem.lorebookName}".`, "STMemoryBooks");
          continue;
        }
        try {
          let result = null;
          await withStmbWriteLane({ type: "lorebook", name: workItem.lorebookName }, async () => {
            const freshLorebook = await loadWorldInfo(workItem.lorebookName);
            if (!freshLorebook?.entries) {
              throw new Error(`Lorebook "${workItem.lorebookName}" could not be loaded.`);
            }
            verifyConsolidationSourceFingerprints(freshLorebook, workItem.sourceFingerprints || {});
            result = await commitSummaryEntries({
              profileOrConnection: consolidationProfile,
              lorebookName: workItem.lorebookName,
              lorebookData: freshLorebook,
              summaryCandidates: itemCandidates,
              targetTier,
              disableOriginals,
              summaryEntrySettings: chosenSummaryEntrySettings,
              orderMode: normalizedArcOrderMode,
              orderValue: chosenArcOrderValue,
              reverseStart: chosenArcReverseStart,
              entryMetadata: workItem.entryMetadata,
              applyCharacterFilters,
            });
            await runPostConsolidationCommitFlow({
              created: Array.isArray(result?.results) ? result.results.length : itemCandidates.length,
              targetTier,
              lorebookName: workItem.lorebookName,
              lorebookData: freshLorebook,
            });
          });
          totalCreated += Array.isArray(result?.results) ? result.results.length : itemCandidates.length;
        } catch (e) {
          if (isStmbStopError(e)) return;
          toastr.error(__st_t_tag`Failed to commit summaries for "${workItem.lorebookName}": ${e.message}`, "STMemoryBooks");
          return;
        }
      }
      toastr.success(
        tr("STMemoryBooks_GroupConsolidation_CreatedMany", "Created {{count}} consolidated summaries across bound lorebooks.", { count: totalCreated }),
        "STMemoryBooks",
      );
      return;
    }

    if (consolidationWorkItems.length > 1 && settings.moduleSettings?.showConsolidationPreviews) {
      let totalCreated = 0;
      for (const workItem of consolidationWorkItems) {
        let itemAnalysis;
        try {
          itemAnalysis = await runSummaryAnalysisSequential(
            workItem.selectedEntries,
            workItem.analysisOptions,
            consolidationProfile,
          );
        } catch (e) {
          if (isStmbStopError(e)) return;
          toastr.error(__st_t_tag`Summary analysis failed for "${workItem.lorebookName}": ${e.message}`, "STMemoryBooks");
          return;
        }
        const itemCandidates = Array.isArray(itemAnalysis?.summaryCandidates)
          ? itemAnalysis.summaryCandidates
          : [];
        if (itemCandidates.length === 0) {
          toastr.warning(__st_t_tag`No usable summaries were produced for "${workItem.lorebookName}".`, "STMemoryBooks");
          continue;
        }

        try {
          let latestCommittedLorebookData = null;
          const previewResult = await runConsolidationPreviewWorkflow({
            initialAnalysis: itemAnalysis,
            selectedEntries: workItem.selectedEntries,
            targetTier,
            sourceLabel,
            targetLabel,
            throwIfCancelled: null,
            generateAnalysis: async (entries, lockedSummaries) => {
              return await runSummaryAnalysisSequential(
                entries,
                {
                  ...workItem.analysisOptions,
                  lockedSummaries,
                },
                consolidationProfile,
              );
            },
            commitCandidates: async (candidates, consolidationRunId) => {
              let result = null;
              await withStmbWriteLane({ type: "lorebook", name: workItem.lorebookName }, async () => {
                const freshLorebook = await loadWorldInfo(workItem.lorebookName);
                if (!freshLorebook?.entries) {
                  throw new Error(`Lorebook "${workItem.lorebookName}" could not be loaded.`);
                }
                verifyConsolidationSourceFingerprints(
                  freshLorebook,
                  workItem.sourceFingerprints || {},
                  collectSummaryMemberIds(candidates),
                );
                result = await commitSummaryEntries({
                  profileOrConnection: consolidationProfile,
                  consolidationRunId,
                  lorebookName: workItem.lorebookName,
                  lorebookData: freshLorebook,
                  summaryCandidates: candidates,
                  targetTier,
                  disableOriginals,
                  summaryEntrySettings: chosenSummaryEntrySettings,
                  orderMode: normalizedArcOrderMode,
                  orderValue: chosenArcOrderValue,
                  reverseStart: chosenArcReverseStart,
                  entryMetadata: workItem.entryMetadata,
                  applyCharacterFilters,
                });
                latestCommittedLorebookData = freshLorebook;
              });
              return result;
            },
          });
          const created = Number(previewResult?.created || 0);
          totalCreated += created;
          if (created > 0) {
            await runPostConsolidationCommitFlow({
              created,
              targetTier,
              lorebookName: workItem.lorebookName,
              lorebookData: latestCommittedLorebookData,
            });
          }
          if (previewResult?.canceled) {
            toastr.info(translate("Remaining consolidation canceled.", "STMemoryBooks_GroupConsolidation_RemainingCanceled"), "STMemoryBooks");
            return;
          }
        } catch (e) {
          if (isStmbStopError(e)) return;
          toastr.error(__st_t_tag`Summary preview failed for "${workItem.lorebookName}": ${e.message || e}`, "STMemoryBooks");
          return;
        }
      }
      toastr.success(
        tr("STMemoryBooks_GroupConsolidation_CreatedMany", "Created {{count}} consolidated summaries across bound lorebooks.", { count: totalCreated }),
        "STMemoryBooks",
      );
      return;
    }

    let analysis;
    try {
      analysis = await runSummaryAnalysisSequential(
        primarySelectedEntries,
        primaryAnalysisOptions,
        consolidationProfile,
      );
    } catch (e) {
      if (isStmbStopError(e)) {
        return;
      }
      try {
        toastr.clear(lastArcFailureToast);
      } catch (e2) {}
      lastFailedArcError = e;
      lastFailedArcContext = {
        profileSettings: consolidationProfile,
        lorebookName,
        lorebookData,
        selectedEntries: primarySelectedEntries,
        options: primaryAnalysisOptions,
        disableOriginals,
        targetTier,
        summaryEntrySettings: chosenSummaryEntrySettings,
        summaryOrderMode: normalizedArcOrderMode,
        summaryOrderValue: chosenArcOrderValue,
        summaryReverseStart: chosenArcReverseStart,
        entryMetadata: primaryEntryMetadata,
        applyCharacterFilters,
      };

      if (e?.name === "ArcAIResponseError") {
        lastArcFailureToast = toastr.error(
          __st_t_tag`Summary analysis failed (invalid JSON): ${e.message}`,
          "STMemoryBooks",
          {
            timeOut: 0,
            extendedTimeOut: 0,
            closeButton: true,
            tapToDismiss: false,
            onclick: () => {
              try {
                showFailedSummaryResponsePopup(lastFailedArcError);
              } catch (e3) {
                console.error(e3);
              }
            },
          },
        );
      } else {
        toastr.error(
          __st_t_tag`Summary analysis failed: ${e.message}`,
          "STMemoryBooks",
        );
      }
      return;
    }
    const { summaryCandidates, leftovers } = analysis || {
      summaryCandidates: [],
      leftovers: [],
    };

    if (!summaryCandidates || summaryCandidates.length === 0) {
      const syntheticError = {
        name: "ArcAIResponseError",
        code: "SUMMARY_NO_USABLE_SUMMARIES",
        message: translate(
          "No usable summaries were produced from the model response.",
          "STMemoryBooks_ArcAnalysis_NoUsableArcs",
        ),
        rawText: analysis?.rawText || "",
        retryRawText: analysis?.retryRawText || "",
      };
      lastFailedArcError = syntheticError;
      lastFailedArcContext = {
        profileSettings: consolidationProfile,
        lorebookName,
        lorebookData,
        selectedEntries: primarySelectedEntries,
        options: primaryAnalysisOptions,
        disableOriginals,
        targetTier,
        summaryEntrySettings: chosenSummaryEntrySettings,
        summaryOrderMode: normalizedArcOrderMode,
        summaryOrderValue: chosenArcOrderValue,
        summaryReverseStart: chosenArcReverseStart,
        entryMetadata: primaryEntryMetadata,
        applyCharacterFilters,
      };
      try {
        toastr.clear(lastArcFailureToast);
      } catch (e2) {}
      lastArcFailureToast = toastr.warning(
        __st_t_tag`Summary analysis produced no usable summaries. Review the raw response to fix/extract a summary.`,
        "STMemoryBooks",
        {
          timeOut: 0,
          extendedTimeOut: 0,
          closeButton: true,
          tapToDismiss: false,
          onclick: () => {
            try {
              showFailedSummaryResponsePopup(lastFailedArcError);
            } catch (e3) {
              console.error(e3);
            }
          },
        },
      );
      try {
        showFailedSummaryResponsePopup(lastFailedArcError);
      } catch (e2) {
        console.error(e2);
      }
      return;
    }

    if (settings.moduleSettings?.showConsolidationPreviews) {
      try {
        let latestCommittedLorebookData = null;
        const previewResult = await runConsolidationPreviewWorkflow({
          initialAnalysis: analysis,
          selectedEntries: primarySelectedEntries,
          targetTier,
          sourceLabel,
          targetLabel,
          throwIfCancelled: null,
          generateAnalysis: async (entries, lockedSummaries) => {
            return await runSummaryAnalysisSequential(
              entries,
              {
                ...primaryAnalysisOptions,
                lockedSummaries,
              },
              consolidationProfile,
            );
          },
          commitCandidates: async (candidates, consolidationRunId) => {
            let result = null;
            await withStmbWriteLane({ type: "lorebook", name: lorebookName }, async () => {
              const freshLorebook = await loadWorldInfo(lorebookName);
              if (!freshLorebook?.entries) {
                throw new Error(`Lorebook "${lorebookName}" could not be loaded.`);
              }
              verifyConsolidationSourceFingerprints(
                freshLorebook,
                selectedSourceFingerprints,
                collectSummaryMemberIds(candidates),
              );
              result = await commitSummaryEntries({
                profileOrConnection: consolidationProfile,
                consolidationRunId,
                lorebookName,
                lorebookData: freshLorebook,
                summaryCandidates: candidates,
                targetTier,
                disableOriginals,
                summaryEntrySettings: chosenSummaryEntrySettings,
                orderMode: normalizedArcOrderMode,
                orderValue: chosenArcOrderValue,
                reverseStart: chosenArcReverseStart,
                entryMetadata: primaryEntryMetadata,
                applyCharacterFilters,
              });
              latestCommittedLorebookData = freshLorebook;
            });
            return result;
          },
        });
        const created = Number(previewResult?.created || 0);
        if (created > 0) {
          const createdLabel =
            created === 1
              ? targetLabel.toLowerCase()
              : pluralizeSummaryLabel(targetLabel).toLowerCase();
          const leftoverCount = Array.isArray(previewResult?.leftovers)
            ? previewResult.leftovers.length
            : 0;
          let msg = `Created ${created} ${createdLabel}${leftoverCount ? `, ${leftoverCount} leftover` : ""}.`;
          if (previewResult?.canceled) {
            msg += " Remaining consolidation canceled.";
          }
          toastr.success(__st_t_tag`${msg}`, "STMemoryBooks");
          await runPostConsolidationCommitFlow({
            created,
            targetTier,
            lorebookName,
            lorebookData: latestCommittedLorebookData || lorebookData,
          });
        }
        lastFailedArcError = null;
        lastFailedArcContext = null;
        try {
          toastr.clear(lastArcFailureToast);
        } catch (e) {}
        lastArcFailureToast = null;
      } catch (e) {
        if (isStmbStopError(e)) {
          return;
        }
        toastr.error(
          __st_t_tag`Summary preview failed: ${e.message || e}`,
          "STMemoryBooks",
        );
      }
      return;
    }

    try {
      const res2 = await withStmbWriteLane({ type: "lorebook", name: lorebookName }, () => commitSummaryEntries({
        profileOrConnection: consolidationProfile,
        lorebookName,
        lorebookData,
        summaryCandidates,
        targetTier,
        disableOriginals,
        summaryEntrySettings: chosenSummaryEntrySettings,
        orderMode: normalizedArcOrderMode,
        orderValue: chosenArcOrderValue,
        reverseStart: chosenArcReverseStart,
        entryMetadata: primaryEntryMetadata,
        applyCharacterFilters,
      }));
      const created = Array.isArray(res2?.results)
        ? res2.results.length
        : summaryCandidates.length;
      const createdLabel =
        created === 1
          ? targetLabel.toLowerCase()
          : pluralizeSummaryLabel(targetLabel).toLowerCase();
      let msg = `Created ${created} ${createdLabel}${leftovers?.length ? `, ${leftovers.length} leftover` : ""}.`;
      if (created === 1 && (!leftovers || leftovers.length === 0)) {
        msg += ` (all selected ${sourcePlural.toLowerCase()} were consumed into a single ${targetLabel.toLowerCase()})`;
      }
      toastr.success(__st_t_tag`${msg}`, "STMemoryBooks");
      lastFailedArcError = null;
      lastFailedArcContext = null;
      try {
        toastr.clear(lastArcFailureToast);
      } catch (e) {}
      lastArcFailureToast = null;
      await runPostConsolidationCommitFlow({
        created,
        targetTier,
        lorebookName,
        lorebookData,
      });
    } catch (e) {
      if (isStmbStopError(e)) {
        return;
      }
      toastr.error(
        __st_t_tag`Failed to commit summaries: ${e.message}`,
        "STMemoryBooks",
      );
    }
  } catch (error) {
    console.error("STMemoryBooks: showSummaryConsolidationPopup failed:", error);
    toastr.error(
      __st_t_tag`Failed to open consolidate popup: ${error.message}`,
      "STMemoryBooks",
    );
  }
}

async function showArcConsolidationPopup() {
  return showSummaryConsolidationPopup();
}

function initializeSettingsPopupSelect2(popupInstance = currentPopupInstance) {
  if (!popupInstance?.dlg) return;

  setTimeout(() => {
    try {
      if (!window.jQuery || typeof window.jQuery.fn.select2 !== "function") {
        return;
      }

      const $select = window.jQuery(popupInstance.dlg).find("#stmb-auto-consolidation-target-tier");
      if (!$select.length) return;

      if ($select.hasClass("select2-hidden-accessible")) {
        $select.select2("destroy");
      }

      $select.select2({
        width: "100%",
        placeholder: translate(
          "Select tiers…",
          "STMemoryBooks_AutoConsolidationTierPlaceholder",
        ),
        closeOnSelect: false,
        allowClear: true,
        dropdownParent: window.jQuery(popupInstance.dlg),
      });
    } catch (error) {
      console.warn(
        "STMemoryBooks: Settings Select2 initialization failed (using native select)",
        error,
      );
    }
  }, 0);
}

async function buildSettingsTemplateData({ includeSidePromptSets = false } = {}) {
  const settings = initializeSettings();
  await SummaryPromptManager.firstRunInitIfMissing(settings);
  const sceneData = await getSceneData({
    includeHiddenMessages: !!settings.moduleSettings.unhideBeforeMemory,
  });
  const sceneMarkers = getSceneMarkers();

  // Build Regex script options (Global, Scoped, Preset), include disabled too.
  const selectedRegexOutgoing = Array.isArray(
    settings.moduleSettings.selectedRegexOutgoing,
  )
    ? settings.moduleSettings.selectedRegexOutgoing
    : [];
  const selectedRegexIncoming = Array.isArray(
    settings.moduleSettings.selectedRegexIncoming,
  )
    ? settings.moduleSettings.selectedRegexIncoming
    : [];
  const regexOptions = [];
  try {
    const scripts = getRegexScripts({ allowedOnly: false }) || [];
    scripts.forEach((script, index) => {
      const key = `idx:${index}`;
      const label = `${script?.scriptName || "Untitled"}${script?.disabled ? " (disabled)" : ""}`;
      regexOptions.push({
        key,
        label,
        selectedOutgoing: selectedRegexOutgoing.includes(key),
        selectedIncoming: selectedRegexIncoming.includes(key),
      });
    });
  } catch (e) {
    console.warn("STMemoryBooks: Failed to enumerate Regex scripts for UI", e);
  }

  const chatProfileSelection = getChatProfileSelection(settings, sceneMarkers);
  const selectedProfileIndex = resolveProfileIndex(settings, sceneMarkers);
  const selectedProfile = settings.profiles[selectedProfileIndex];
  const defaultProfileTitleFormat = getDefaultProfileTitleFormat(settings);
  const isCustomTitleFormat = !getDefaultTitleFormats().includes(defaultProfileTitleFormat);
  const isManualMode = settings.moduleSettings.manualModeEnabled;
  const chatBoundLorebook = chat_metadata?.[METADATA_KEY] ?? null;
  const manualLorebook = getCurrentManualLorebookResolution({
    settings,
    markers: sceneMarkers || {},
  }).lorebookName;
  const memoryBooksContext = getCurrentMemoryBooksContext();
  const narratorConfig = !memoryBooksContext.isGroupChat ? getCurrentNarratorConfig() : null;
  if (!isManualMode && narratorConfig?.enabled) {
    narratorConfig.enabled = false;
    saveMetadataForCurrentContext();
  }
  const autoConsolidationTargetTiers = normalizeAutoConsolidationTargetTiers(
    settings.moduleSettings.autoConsolidationTargetTiers ??
      settings.moduleSettings.autoConsolidationTargetTier,
  );
  const sidePromptSets = includeSidePromptSets ? await listSets() : [];
  const buildDefaultSidePromptSetOptions = (selectedKey) => {
    const normalizedSelectedKey = normalizeSidePromptSetKey(selectedKey);
    const hasSelectedSet = !!normalizedSelectedKey
      && sidePromptSets.some((set) => set.key === normalizedSelectedKey);
    return [
      {
        key: "",
        name: translate(
          "Use individually-enabled side prompts",
          "STMemoryBooks_UseIndividuallyEnabledSidePrompts",
        ),
        isSelected: !normalizedSelectedKey,
      },
      ...(!hasSelectedSet && normalizedSelectedKey
        ? [{
            key: normalizedSelectedKey,
            name: tr(
              "STMemoryBooks_MissingSidePromptSetOption",
              "Missing set: {{key}}",
              { key: normalizedSelectedKey },
            ),
            isSelected: true,
            isMissing: true,
          }]
        : []),
      ...sidePromptSets.map((set) => ({
        key: set.key,
        name: set.name,
        isSelected: set.key === normalizedSelectedKey,
      })),
    ];
  };

  const aiReferenceManual = getAIReferenceManualData();

  return {
    aiReferenceManualUrl: aiReferenceManual.url,
    aiReferenceManualFilename: aiReferenceManual.filename,
    hasScene: !!sceneData,
    sceneData: sceneData,
    highestMemoryProcessed: sceneMarkers?.highestMemoryProcessed,
    hasHighestMemoryProcessed: Number.isFinite(sceneMarkers?.highestMemoryProcessed),
    highestMemoryProcessedManuallySet:
      !!sceneMarkers?.highestMemoryProcessedManuallySet,
    alwaysUseDefault: settings.moduleSettings.alwaysUseDefault,
    autoAcceptGroupParticipants:
      settings.moduleSettings.autoAcceptGroupParticipants === true,
    characterAwareMemories: settings.moduleSettings.characterAwareMemories !== false,
    useSeparateGroupSidePrompts: settings.moduleSettings.useSeparateGroupSidePrompts !== false,
    autoRollbackEnabled: settings.moduleSettings.autoRollbackEnabled === true,
    autoRollbackApplyToBranches: settings.moduleSettings.autoRollbackApplyToBranches === true,
    autoRollbackUpdateLastProcessed:
      settings.moduleSettings.autoRollbackUpdateLastProcessed !== false,
    autoRollbackDeleteLastMemory:
      settings.moduleSettings.autoRollbackDeleteLastMemory !== false,
    autoRollbackRestorePreviousSidePrompts:
      settings.moduleSettings.autoRollbackRestorePreviousSidePrompts !== false,
    showMemoryPreviews: settings.moduleSettings.showMemoryPreviews,
    showConsolidationPreviews: settings.moduleSettings.showConsolidationPreviews,
    showNotifications: settings.moduleSettings.showNotifications,
    showFloatingClipButton: settings.moduleSettings.showFloatingClipButton !== false,
    memoryBoundaryMode: normalizeMemoryBoundaryMode(settings.moduleSettings.memoryBoundaryMode),
    memoryBoundaryModeOptions: getMemoryBoundaryModeOptions(settings.moduleSettings.memoryBoundaryMode),
    unhideBeforeMemory: settings.moduleSettings.unhideBeforeMemory || false,
    topicalClipIncludeHiddenMessages: !!settings.moduleSettings.topicalClipIncludeHiddenMessages,
    refreshEditor: settings.moduleSettings.refreshEditor,
    allowSceneOverlap: settings.moduleSettings.allowSceneOverlap,
    manualModeEnabled: settings.moduleSettings.manualModeEnabled,
    isGroupChat: memoryBooksContext.isGroupChat,
    narratorModeEnabled: isManualMode && narratorConfig?.enabled === true,
    narratorMemberCount: narratorConfig?.members?.filter(member => !member.retired).length || 0,
    maxTokens:
      settings.moduleSettings.maxTokens ?? DEFAULT_MAX_TOKENS,

    // Lorebook status information
    lorebookMode: isManualMode ? "Manual" : "Automatic (Chat-bound)",
    currentLorebookName: isManualMode ? manualLorebook : chatBoundLorebook,
    manualLorebookName: manualLorebook,
    chatBoundLorebookName: chatBoundLorebook,
    availableLorebooks: world_names ?? [],
    autoHideMode: getAutoHideMode(settings.moduleSettings),
    unhiddenEntriesCount: settings.moduleSettings.unhiddenEntriesCount ?? 2,
    tokenWarningThreshold:
      settings.moduleSettings.tokenWarningThreshold ?? 50000,
    defaultMemoryCount: settings.moduleSettings.defaultMemoryCount ?? 0,
    defaultSoloSidePromptSetOptions: buildDefaultSidePromptSetOptions(
      settings.moduleSettings.defaultSoloSidePromptSetKey,
    ),
    defaultGroupSidePromptSetOptions: buildDefaultSidePromptSetOptions(
      settings.moduleSettings.defaultGroupSidePromptSetKey,
    ),
    ...Object.fromEntries(Object.keys(MEMORY_REMINDER_DEFAULTS).map(key => [key, settings.moduleSettings[key]])),
    autoSummaryEnabled: settings.moduleSettings.autoSummaryEnabled ?? false,
    autoSummaryInterval: settings.moduleSettings.autoSummaryInterval ?? 50,
    autoSummaryTriggerMode: settings.moduleSettings.autoSummaryTriggerMode ?? 'messages',
    autoSummaryTriggerMessages: (settings.moduleSettings.autoSummaryTriggerMode ?? 'messages') === 'messages',
    autoSummaryTriggerTokens: (settings.moduleSettings.autoSummaryTriggerMode ?? 'messages') === 'tokens',
    autoSummaryTokenThreshold: settings.moduleSettings.autoSummaryTokenThreshold ?? 4000,
    autoSummaryBuffer: settings.moduleSettings.autoSummaryBuffer ?? 2,
    autoConsolidationPromptEnabled:
      settings.moduleSettings.autoConsolidationPromptEnabled ?? false,
    autoConsolidationTargetTiers,
    autoCreateLorebook: settings.moduleSettings.autoCreateLorebook ?? false,
    copyMemoryBooksOnBranch:
      settings.moduleSettings.copyMemoryBooksOnBranch !== false,
    lorebookNameTemplate:
      settings.moduleSettings.lorebookNameTemplate ||
      "LTM - {{char}} - {{chat}}",
    autoConsolidationTierOptions: getAutoConsolidationTierOptions().map((option) => ({
      ...option,
      isSelected: autoConsolidationTargetTiers.includes(Number(option.value)),
    })),
    inheritChatProfile: chatProfileSelection === "inherit",
    missingChatProfile: chatProfileSelection === "missing",
    profiles: settings.profiles.map((profile, index) => ({
      ...profile,
      name:
        profile?.isBuiltinCurrentST
          ? translate(
              "Current SillyTavern Settings",
              "STMemoryBooks_Profile_CurrentST",
            )
          : profile.name,
      isDefault: index === settings.defaultProfile,
      isSelected: String(index) === chatProfileSelection,
    })),
    titleFormat: defaultProfileTitleFormat,
    // Regex selection UI
    useRegex: settings.moduleSettings.useRegex || false,
    regexOptions,
    selectedRegexOutgoing,
    selectedRegexIncoming,
    titleFormats: getDefaultTitleFormats().map((format) => ({
      value: format,
      isSelected: format === defaultProfileTitleFormat,
    })),
    isCustomTitleFormat,
    showCustomInput: isCustomTitleFormat,
    selectedProfile: {
      ...selectedProfile,
      connection:
        selectedProfile.useDynamicSTSettings ||
        selectedProfile?.connection?.api === "current_st"
          ? (() => {
              const currentApiInfo = getCurrentApiInfo();
              const currentSettings = getUIModelSettings();
              return {
                api: currentApiInfo.completionSource || "openai",
                model: currentSettings.model || "Not Set",
                temperature: currentSettings.temperature ?? 0.7,
              };
            })()
          : {
              api: selectedProfile.connection?.api || "openai",
              model: selectedProfile.connection?.model || "Not Set",
              temperature:
                selectedProfile.connection?.temperature !== undefined
                  ? selectedProfile.connection.temperature
                  : 0.7,
            },
      titleFormat: selectedProfile.titleFormat || defaultProfileTitleFormat,
      effectivePrompt:
        selectedProfile.prompt && selectedProfile.prompt.trim()
          ? selectedProfile.prompt
          : selectedProfile.preset
            ? await SummaryPromptManager.getPrompt(selectedProfile.preset)
            : getDefaultPrompt(),
    },
  };
}

/**
 * Show main settings popup
 */
async function showSettingsPopup() {
  const settings = initializeSettings();
  try {
    await reconcileCurrentManualGroupStloFilters(settings);
  } catch (error) {
    console.warn("STMemoryBooks: Failed to reconcile existing STLO character filters:", error);
    toastr.warning(error?.message || String(error), "STMemoryBooks");
  }
  const templateData = await buildSettingsTemplateData();

  const content = DOMPurify.sanitize(settingsTemplate(templateData));

  // Build customButtons array dynamically based on current state
  const customButtons = [];

  (customButtons.push({
    text:
      "🧠 " + translate("Create Memory", "STMemoryBooks_CreateMemoryButton"),
    result: null,
    classes: ["menu_button"],
    action: async () => {
      // Don't gate on `sceneData` captured when the popup opened:
      // if the selected range is fully hidden, getSceneData() returns null and
      // we'd block the click before initiateMemoryCreation() can run /unhide.
      const markers = getSceneMarkers() || {};
      if (markers.sceneStart == null || markers.sceneEnd == null) {
        toastr.error(
          translate(
            "No scene selected. Make sure both start and end points are set.",
            "STMemoryBooks_NoSceneSelectedMakeSure",
          ),
          "STMemoryBooks",
        );
        return;
      }

      // Capture the currently selected profile before proceeding
      let selectedProfileIndex = getChatProfileIndex(settings);
      if (currentPopupInstance && currentPopupInstance.dlg) {
        const profileSelect = currentPopupInstance.dlg.querySelector(
          "#stmb-profile-select",
        );
        if (profileSelect) {
          selectedProfileIndex =
            readIntInput(profileSelect, getChatProfileIndex(settings));
          console.log(
            `STMemoryBooks: Using profile index ${selectedProfileIndex} (${settings.profiles[selectedProfileIndex]?.name}) from main popup selection`,
          );
        }
      }

      await initiateMemoryCreation(selectedProfileIndex);
    },
  }),
    customButtons.push({
      text:
        "🌈 " +
        translate(
          "Consolidate Memories",
          "STMemoryBooks_ConsolidateArcsButton",
        ),
      classes: ["menu_button"],
      action: async () => {
        await showSummaryConsolidationPopup({ showGoBack: true });
      },
    }),
    customButtons.push({
      text: "🗑️ " + translate("Clear Scene", "STMemoryBooks_ClearSceneButton"),
      result: null,
      classes: ["menu_button"],
      action: () => {
        clearScene();
        refreshPopupContent();
      },
    }));

  // Manual lorebook and profile buttons will be populated after popup creation

  const popupOptions = {
    wide: true,
    large: true,
    allowVerticalScrolling: true,
    customButtons: customButtons,
    cancelButton: translate("Close", "STMemoryBooks_Close"),
    okButton: false,
    onClose: handleSettingsPopupClose,
  };

  try {
    currentPopupInstance = new Popup(
      content,
      POPUP_TYPE.TEXT,
      "",
      popupOptions,
    );
    markStmbPopup(currentPopupInstance);
    setupSettingsEventListeners(currentPopupInstance);
    populateInlineButtons();
    initializeSettingsPopupSelect2(currentPopupInstance);
    await currentPopupInstance.show();
  } catch (error) {
    console.error("STMemoryBooks: Error showing settings popup:", error);
    currentPopupInstance = null;
  }
}

async function showGeneralSettingsPopup(options = {}) {
  try {
    const templateData = await buildSettingsTemplateData({ includeSidePromptSets: true });
    const content = DOMPurify.sanitize(generalSettingsTemplate(templateData));
    const popup = new Popup(content, POPUP_TYPE.TEXT, "", {
      wide: true,
      large: true,
      allowVerticalScrolling: true,
      cancelButton: translate("Close", "STMemoryBooks_Close"),
      okButton: false,
      onClose: handleSettingsFormPopupClose,
    });
    markStmbPopup(popup);
    setupSettingsEventListeners(popup);
    if (options.focusControlId) {
      setTimeout(() => {
        focusRegenerationSetting(popup.dlg, options.focusControlId);
      }, 100);
    }
    await popup.show();
  } catch (error) {
    console.error("STMemoryBooks: Error showing general settings popup:", error);
    toastr.error(
      translate(
        "Failed to open settings",
        "STMemoryBooks_FailedToOpenSettings",
      ),
      "STMemoryBooks",
    );
  }
}

async function showAutomaticMemoriesSettingsPopup() {
  try {
    const templateData = await buildSettingsTemplateData();
    const content = DOMPurify.sanitize(automaticMemoriesSettingsTemplate(templateData));
    const popup = new Popup(content, POPUP_TYPE.TEXT, "", {
      wide: true,
      large: true,
      allowVerticalScrolling: true,
      cancelButton: translate("Close", "STMemoryBooks_Close"),
      okButton: false,
      onClose: handleSettingsFormPopupClose,
    });
    markStmbPopup(popup);
    setupSettingsEventListeners(popup);
    initializeSettingsPopupSelect2(popup);
    await popup.show();
  } catch (error) {
    console.error("STMemoryBooks: Error showing automatic memories settings popup:", error);
    toastr.error(
      translate(
        "Failed to open Automatic Memories settings",
        "STMemoryBooks_FailedToOpenAutomaticMemoriesSettings",
      ),
      "STMemoryBooks",
    );
  }
}

function getCharacterAwareDisabledReason() {
  return translate("Disabled and not applied because ‘character-aware memories’ is unchecked in General Settings.", "STMemoryBooks_CharacterAwareDisabled");
}

function syncGroupSettingsControls(popupElement) {
  const settings = initializeSettings().moduleSettings;
  setGroupSettingDisabled(
    popupElement.querySelector("#stmb-auto-accept-group-participants")?.closest("label"),
    settings.characterAwareMemories === false,
    getCharacterAwareDisabledReason(),
  );
  setGroupSettingDisabled(
    popupElement.querySelector("#stmb-default-group-side-prompt-set")?.closest("label"),
    settings.useSeparateGroupSidePrompts === false,
    translate("Disabled and not applied because ‘Use separate group side prompts’ is unchecked in General Settings.", "STMemoryBooks_SeparateGroupSidePromptsDisabled"),
  );
}

/** Setup event listeners for settings popups using full event delegation. */
function setupSettingsEventListeners(popupInstance = currentPopupInstance) {
  if (!popupInstance?.dlg) return;

  const popupElement = popupInstance.dlg;
  syncGroupSettingsControls(popupElement);

  // Use full event delegation for all interactions
  popupElement.addEventListener("click", async (e) => {
    const settings = initializeSettings();

    // Regex selection button (visible only when "Use regex" is checked)
    if (e.target && e.target.matches("#stmb-configure-regex")) {
      e.preventDefault();
      try {
        await showRegexSelectionPopup();
      } catch (err) {
        console.warn("STMemoryBooks: showRegexSelectionPopup failed", err);
      }
      return;
    }

    if (e.target.closest("#stmb-manage-narrator-cast")) {
      e.preventDefault();
      await showNarratorCastManager();
      return;
    }

    // Note: Manual lorebook and profile management buttons are now handled via customButtons
  });

  // Handle change events using delegation
  popupElement.addEventListener("change", async (e) => {
    const settings = initializeSettings();

    if (e.target.matches("#stmb-narrator-mode-enabled")) {
      const context = getCurrentMemoryBooksContext();
      if (context.isGroupChat) {
        e.target.checked = false;
        return;
      }
      if (e.target.checked && !settings.moduleSettings.manualModeEnabled) {
        e.target.checked = false;
        toastr.error(
          translate(
            "Enable Manual Lorebook Mode before enabling Narrator Mode. Automatic chat-bound lorebooks are not supported in Narrator Mode.",
            "STMemoryBooks_NarratorRequiresManualMode",
          ),
          "STMemoryBooks",
        );
        return;
      }
      if (e.target.checked && !getCurrentCanonicalLorebookName()) {
        e.target.checked = false;
        toastr.error(translate("Select an omniscient Memory Book before enabling Narrator Mode.", "STMemoryBooks_NarratorNeedsCanonical"), "STMemoryBooks");
        return;
      }
      const config = getCurrentNarratorConfig();
      config.enabled = e.target.checked;
      saveMetadataForCurrentContext();
      popupElement
        .querySelector("#stmb-manage-narrator-cast-container")
        ?.classList.toggle("displayNone", !config.enabled);
      refreshNarratorCastDrawer();
      return;
    }

    if (e.target.matches("#stmb-character-aware-memories, #stmb-use-separate-group-side-prompts")) {
      const key = e.target.id === "stmb-character-aware-memories"
        ? "characterAwareMemories" : "useSeparateGroupSidePrompts";
      settings.moduleSettings[key] = e.target.checked;
      saveSettingsDebounced();
      syncGroupSettingsControls(popupElement);
      if (currentPopupInstance?.content) {
        const container = currentPopupInstance.content.querySelector("#stmb-manual-group-lorebook-bindings");
        if (container) renderManualGroupLorebookBindings(container, getSceneMarkers() || {});
      }
      return;
    }

    if (e.target.matches("#stmb-always-use-default")) {
      settings.moduleSettings.alwaysUseDefault = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-auto-accept-group-participants")) {
      settings.moduleSettings.autoAcceptGroupParticipants = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-auto-rollback-enabled")) {
      settings.moduleSettings.autoRollbackEnabled = e.target.checked;
      const rollbackOptions = popupElement.querySelector("#stmb-auto-rollback-options");
      rollbackOptions?.classList.toggle("opacity50p", !e.target.checked);
      for (const control of rollbackOptions?.querySelectorAll("input[type='checkbox']") || []) {
        control.disabled = !e.target.checked;
      }
      saveSettingsDebounced();
      return;
    }

    const rollbackSettingBySelector = {
      "#stmb-auto-rollback-update-last-processed": "autoRollbackUpdateLastProcessed",
      "#stmb-auto-rollback-delete-last-memory": "autoRollbackDeleteLastMemory",
      "#stmb-auto-rollback-restore-side-prompts": "autoRollbackRestorePreviousSidePrompts",
      "#stmb-auto-rollback-branches": "autoRollbackApplyToBranches",
    };
    for (const [selector, settingKey] of Object.entries(rollbackSettingBySelector)) {
      if (!e.target.matches(selector)) continue;
      settings.moduleSettings[settingKey] = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-show-memory-previews")) {
      settings.moduleSettings.showMemoryPreviews = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-show-consolidation-previews")) {
      settings.moduleSettings.showConsolidationPreviews = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-show-notifications")) {
      settings.moduleSettings.showNotifications = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-show-floating-clip-button")) {
      settings.moduleSettings.showFloatingClipButton = e.target.checked;
      saveSettingsDebounced();
      refreshFloatingClipButtonSetting();
      return;
    }

    if (e.target.matches("#stmb-memory-boundary-mode")) {
      settings.moduleSettings.memoryBoundaryMode = normalizeMemoryBoundaryMode(e.target.value);
      saveSettingsDebounced();
      refreshMemoryBoundaryUi();
      return;
    }

    if (e.target.matches("#stmb-refresh-editor")) {
      settings.moduleSettings.refreshEditor = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-default-solo-side-prompt-set")) {
      settings.moduleSettings.defaultSoloSidePromptSetKey = normalizeSidePromptSetKey(
        e.target.value,
      );
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-default-group-side-prompt-set")) {
      settings.moduleSettings.defaultGroupSidePromptSetKey = normalizeSidePromptSetKey(
        e.target.value,
      );
      saveSettingsDebounced();
      return;
    }

    // Use regex gate
    if (e.target.matches("#stmb-use-regex")) {
      settings.moduleSettings.useRegex = e.target.checked;
      saveSettingsDebounced();
      const btn = popupElement.querySelector("#stmb-configure-regex");
      if (btn) btn.style.display = e.target.checked ? "" : "none";
      return;
    }

    // Regex multi-selects
    if (e.target.matches("#stmb-regex-outgoing")) {
      try {
        const values = Array.from(e.target.selectedOptions || []).map(
          (o) => o.value,
        );
        settings.moduleSettings.selectedRegexOutgoing = values;
        saveSettingsDebounced();
      } catch (err) {
        console.warn(
          "STMemoryBooks: failed to save selectedRegexOutgoing",
          err,
        );
      }
      return;
    }
    if (e.target.matches("#stmb-regex-incoming")) {
      try {
        const values = Array.from(e.target.selectedOptions || []).map(
          (o) => o.value,
        );
        settings.moduleSettings.selectedRegexIncoming = values;
        saveSettingsDebounced();
      } catch (err) {
        console.warn(
          "STMemoryBooks: failed to save selectedRegexIncoming",
          err,
        );
      }
      return;
    }

    if (e.target.matches("#stmb-import-file")) {
      try {
        importProfiles(e, settings, refreshPopupContent);
      } catch (error) {
        console.error(`${MODULE_NAME}: Error in import profiles:`, error);
        toastr.error(
          translate(
            "Failed to import profiles",
            "STMemoryBooks_FailedToImportProfiles",
          ),
          "STMemoryBooks",
        );
      }
      return;
    }

    if (e.target.matches("#stmb-allow-scene-overlap")) {
      settings.moduleSettings.allowSceneOverlap = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-unhide-before-memory")) {
      settings.moduleSettings.unhideBeforeMemory = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-topical-clip-include-hidden-messages")) {
      settings.moduleSettings.topicalClipIncludeHiddenMessages = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-copy-memory-books-on-branch")) {
      settings.moduleSettings.copyMemoryBooksOnBranch = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-manual-mode-enabled")) {
      const isEnabling = e.target.checked;

      if (
        !isEnabling &&
        !getCurrentMemoryBooksContext().isGroupChat &&
        getCurrentNarratorConfig().enabled
      ) {
        e.target.checked = true;
        toastr.error(
          translate(
            "Disable Narrator Mode before disabling Manual Lorebook Mode.",
            "STMemoryBooks_DisableNarratorBeforeManualMode",
          ),
          "STMemoryBooks",
        );
        return;
      }

      // Mutual exclusion: If enabling manual mode, disable auto-create
      if (isEnabling) {
        settings.moduleSettings.autoCreateLorebook = false;
        const autoCreateCheckbox = document.querySelector(
          "#stmb-auto-create-lorebook",
        );
        if (autoCreateCheckbox) {
          autoCreateCheckbox.checked = false;
        }
      }

      if (isEnabling) {
        // Check if there's a chat-bound lorebook
        const chatBoundLorebook = chat_metadata?.[METADATA_KEY];
        const stmbData = getSceneMarkers() || {};
        const context = getCurrentMemoryBooksContext();

        // If switching to manual mode and no manual lorebook is set
        const soloCharacterLock = !context.isGroupChat
          ? getCharacterMemoryBookLock(
              settings.characterMemoryBookLocks,
              characters?.[this_chid]?.avatar,
            )
          : null;

        if (!stmbData.manualLorebook && !soloCharacterLock) {
          if (context.isGroupChat) {
            toastr.info(
              translate(
                "Please select a group lorebook for manual mode",
                "STMemoryBooks_PleaseSelectGroupLorebookForManualMode",
              ),
              "STMemoryBooks",
            );
            const selectedLorebook = await showLorebookSelectionPopup();
            if (!selectedLorebook) {
              e.target.checked = false;
              return;
            }
          }
          // If there's a chat-bound lorebook, suggest using it or selecting a different one
          else if (chatBoundLorebook) {
            const popupContent = `
                            <h4 data-i18n="STMemoryBooks_ManualLorebookSetupTitle">Manual Lorebook Setup</h4>
                            <div class="world_entry_form_control">
                                <p data-i18n="STMemoryBooks_ManualLorebookSetupDesc1" data-i18n-params='{"name": "${chatBoundLorebook}"}'>You have a chat-bound lorebook "<strong>${chatBoundLorebook}</strong>".</p>
                                <p data-i18n="STMemoryBooks_ManualLorebookSetupDesc2">Would you like to use it for manual mode or select a different one?</p>
                            </div>
                        `;

            const popup = new Popup(popupContent, POPUP_TYPE.TEXT, "", {
              okButton: translate(
                "Use Chat-bound",
                "STMemoryBooks_UseChatBound",
              ),
              cancelButton: translate(
                "Select Different",
                "STMemoryBooks_SelectDifferent",
              ),
            });
            const result = await popup.show();

            if (result === POPUP_RESULT.AFFIRMATIVE) {
              // Use the chat-bound lorebook as manual lorebook
              stmbData.manualLorebook = chatBoundLorebook;
              saveMetadataForCurrentContext();
              toastr.success(
                __st_t_tag`Manual lorebook set to "${chatBoundLorebook}"`,
                "STMemoryBooks",
              );
            } else {
              // Let user select a different lorebook
              const selectedLorebook =
                await showLorebookSelectionPopup(chatBoundLorebook);
              if (!selectedLorebook) {
                // User cancelled, revert the checkbox
                e.target.checked = false;
                return;
              }
              // showLorebookSelectionPopup already saved the selection and showed success message
            }
          } else {
            // No chat-bound lorebook, prompt to select one
            toastr.info(
              translate(
                "Please select a lorebook for manual mode",
                "STMemoryBooks_PleaseSelectLorebookForManualMode",
              ),
              "STMemoryBooks",
            );
            const selectedLorebook = await showLorebookSelectionPopup();
            if (!selectedLorebook) {
              // User cancelled, revert the checkbox
              e.target.checked = false;
              return;
            }
            // showLorebookSelectionPopup already saved the selection and showed success message
          }
        }
      }

      settings.moduleSettings.manualModeEnabled = e.target.checked;
      void refreshMemoryTierMacroCache();
      saveSettingsDebounced();
      updateLorebookStatusDisplay();
      populateInlineButtons();
      return;
    }

    if (e.target.matches("#stmb-auto-hide-mode")) {
      settings.moduleSettings.autoHideMode = e.target.value;
      delete settings.moduleSettings.autoHideAllMessages;
      delete settings.moduleSettings.autoHideLastMemory;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-profile-select")) {
      if (e.isTrusted && setChatProfileSelection(settings, getSceneMarkers(), e.target.value)) {
        saveMetadataForCurrentContext();
      }
      const newIndex = clampInt(readIntInput(e.target, getChatProfileIndex(settings)), 0, settings.profiles.length - 1);
      if (newIndex >= 0 && newIndex < settings.profiles.length) {
        const selectedProfile = settings.profiles[newIndex];
        const summaryApi = popupElement.querySelector("#stmb-summary-api");
        const summaryModel = popupElement.querySelector("#stmb-summary-model");
        const summaryTemp = popupElement.querySelector("#stmb-summary-temp");
        const summaryTitle = popupElement.querySelector("#stmb-summary-title");
        const summaryPrompt = popupElement.querySelector(
          "#stmb-summary-prompt",
        );

        if (
          selectedProfile.useDynamicSTSettings ||
          selectedProfile?.connection?.api === "current_st"
        ) {
          // For dynamic/current_st profiles, show current ST settings
          const currentApiInfo = getCurrentApiInfo();
          const currentSettings = getUIModelSettings();

          if (summaryApi)
            summaryApi.textContent =
              currentApiInfo.completionSource || "openai";
          if (summaryModel)
            summaryModel.textContent =
              currentSettings.model ||
              translate("Not Set", "STMemoryBooks_NotSet");
          if (summaryTemp)
            summaryTemp.textContent = Number(currentSettings.temperature ?? 0.7);
        } else {
          // For regular profiles, show stored settings
          if (summaryApi)
            summaryApi.textContent =
              selectedProfile.connection?.api || "openai";
          if (summaryModel)
            summaryModel.textContent =
              selectedProfile.connection?.model ||
              translate("Not Set", "STMemoryBooks_NotSet");
          if (summaryTemp)
            summaryTemp.textContent =
              selectedProfile.connection?.temperature !== undefined
                ? selectedProfile.connection.temperature
                : "0.7";
        }
        // Title format is profile-specific
        if (summaryTitle)
          summaryTitle.textContent =
            selectedProfile.titleFormat || getDefaultProfileTitleFormat(settings);
        if (summaryPrompt)
          summaryPrompt.textContent =
            await getEffectivePromptAsync(selectedProfile);
      }
      return;
    }

    if (e.target.matches("#stmb-title-format-select")) {
      const customInput = popupElement.querySelector(
        "#stmb-custom-title-format",
      );
      const summaryTitle = popupElement.querySelector("#stmb-summary-title");

      if (e.target.value === "custom") {
        customInput.classList.remove("displayNone");
        customInput.focus();
      } else {
        customInput.classList.add("displayNone");
        setDefaultProfileTitleFormat(settings, e.target.value);
        saveSettingsDebounced();

        // Update the preview
        if (summaryTitle) {
          const profileSelect = popupElement.querySelector("#stmb-profile-select");
          const selectedIndex = clampInt(readIntInput(profileSelect, getChatProfileIndex(settings)), 0, settings.profiles.length - 1);
          summaryTitle.textContent =
            selectedIndex === settings.defaultProfile
              ? e.target.value
              : settings.profiles[selectedIndex]?.titleFormat || getDefaultProfileTitleFormat(settings);
        }
      }
      return;
    }

    if (e.target.matches("#stmb-default-memory-count")) {
      const value = clampInt(readIntInput(e.target, settings.moduleSettings.defaultMemoryCount ?? 0), 0, 7);
      settings.moduleSettings.defaultMemoryCount = value;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches('[data-memory-reminder]')) {
      if (persistMemoryReminderControls(popupElement, settings.moduleSettings)) saveSettingsDebounced();
      getMemoryReminderController().check();
      return;
    }

    if (e.target.matches("#stmb-auto-summary-enabled")) {
      settings.moduleSettings.autoSummaryEnabled = e.target.checked;
      getMemoryReminderController().check();
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-auto-create-lorebook")) {
      const isEnabling = e.target.checked;

      if (isEnabling && getCurrentNarratorConfig().enabled) {
        e.target.checked = false;
        toastr.error(
          translate(
            "Disable Narrator Mode before disabling Manual Lorebook Mode.",
            "STMemoryBooks_DisableNarratorBeforeManualMode",
          ),
          "STMemoryBooks",
        );
        return;
      }

      // Mutual exclusion: If enabling auto-create, disable manual mode
      if (isEnabling) {
        settings.moduleSettings.manualModeEnabled = false;
        const manualModeCheckbox = document.querySelector(
          "#stmb-manual-mode-enabled",
        );
        if (manualModeCheckbox) {
          manualModeCheckbox.checked = false;
        }
      }

      settings.moduleSettings.autoCreateLorebook = e.target.checked;
      saveSettingsDebounced();
      updateLorebookStatusDisplay();
      populateInlineButtons();
      return;
    }

    if (e.target.matches("#stmb-auto-summary-interval")) {
      const value = parseInt(e.target.value);
      if (!isNaN(value) && value >= 5 && value <= 200) {
        settings.moduleSettings.autoSummaryInterval = value;
        getMemoryReminderController().check();
        saveSettingsDebounced();
      }
      return;
    }

    if (e.target.matches("#stmb-auto-summary-trigger-mode")) {
      settings.moduleSettings.autoSummaryTriggerMode = e.target.value === 'tokens' ? 'tokens' : 'messages';
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-auto-summary-token-threshold")) {
      settings.moduleSettings.autoSummaryTokenThreshold = clampInt(readIntInput(e.target) ?? 4000, 1, 1000000);
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-auto-summary-buffer")) {
      const value = readIntInput(e.target);
      settings.moduleSettings.autoSummaryBuffer = clampInt(value ?? 0, 0, 50);
      getMemoryReminderController().check();
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-auto-consolidation-prompt-enabled")) {
      settings.moduleSettings.autoConsolidationPromptEnabled = e.target.checked;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-auto-consolidation-target-tier")) {
      const value = normalizeAutoConsolidationTargetTiers(
        Array.from(e.target.selectedOptions || []).map((option) => option.value),
        { fallback: [] },
      );
      settings.moduleSettings.autoConsolidationTargetTiers = value;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-max-tokens")) {
      const value = readIntInput(e.target, DEFAULT_MAX_TOKENS);
      settings.moduleSettings.maxTokens =
        Number.isFinite(value) && value >= 0 ? value : DEFAULT_MAX_TOKENS;
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-lorebook-name-template")) {
      settings.moduleSettings.lorebookNameTemplate = e.target.value.trim();
      saveSettingsDebounced();
      return;
    }

    if (e.target.matches("#stmb-token-warning-threshold")) {
      const value = parseInt(e.target.value);
      if (!isNaN(value) && value >= 1000 && value <= 100000) {
        settings.moduleSettings.tokenWarningThreshold = value;
        saveSettingsDebounced();
      }
      return;
    }

    if (e.target.matches("#stmb-unhidden-entries-count")) {
      const value = parseInt(e.target.value);
      if (!isNaN(value) && value >= 0 && value <= 50) {
        settings.moduleSettings.unhiddenEntriesCount = value;
        saveSettingsDebounced();
      }
      return;
    }

    if (e.target.matches("#stmb-custom-title-format")) {
      const value = e.target.value.trim();
      if (value && value.includes("000")) {
        setDefaultProfileTitleFormat(settings, value);
        saveSettingsDebounced();

        const summaryTitle = popupElement.querySelector("#stmb-summary-title");
        if (summaryTitle) {
          const profileSelect = popupElement.querySelector("#stmb-profile-select");
          const selectedIndex = clampInt(readIntInput(profileSelect, getChatProfileIndex(settings)), 0, settings.profiles.length - 1);
          summaryTitle.textContent =
            selectedIndex === settings.defaultProfile
              ? value
              : settings.profiles[selectedIndex]?.titleFormat || getDefaultProfileTitleFormat(settings);
        }
      }
    }
  });

  popupElement.addEventListener("input", (e) => {
    if (!e.target.matches("#stmb-custom-title-format")) {
      return;
    }

    const value = e.target.value.trim();
    if (!value || !value.includes("000")) {
      return;
    }

    const summaryTitle = popupElement.querySelector("#stmb-summary-title");
    if (summaryTitle) {
      const settings = initializeSettings();
      const profileSelect = popupElement.querySelector("#stmb-profile-select");
      const selectedIndex = clampInt(readIntInput(profileSelect, getChatProfileIndex(settings)), 0, settings.profiles.length - 1);
      if (selectedIndex === settings.defaultProfile) {
        summaryTitle.textContent = value;
      }
    }
  });
}

/** Persist the shared reminder controls from either settings popup. */
function persistMemoryReminderControls(popupElement, settings) {
  let changed = false;
  for (const [key, fallback] of Object.entries(MEMORY_REMINDER_DEFAULTS)) {
    const control = popupElement.querySelector('[data-memory-reminder="' + key + '"]');
    if (!control) continue;
    const value = typeof fallback === 'boolean' ? control.checked
      : normalizeReminderInterval(control.value, settings[key] ?? fallback);
    if (typeof fallback !== 'boolean') control.value = String(value);
    if (settings[key] !== value) { settings[key] = value; changed = true; }
  }
  return changed;
}

/** Persist all main popup settings currently present in the DOM. */
function persistMainPopupSettings(popupElement) {
  if (!popupElement) {
    return false;
  }

  const settings = initializeSettings();
  let hasChanges = persistMemoryReminderControls(popupElement, settings.moduleSettings);
  for (const [key, selector] of [
    ["characterAwareMemories", "#stmb-character-aware-memories"],
    ["useSeparateGroupSidePrompts", "#stmb-use-separate-group-side-prompts"],
  ]) {
    const control = popupElement.querySelector(selector);
    if (control && settings.moduleSettings[key] !== control.checked) {
      settings.moduleSettings[key] = control.checked;
      hasChanges = true;
    }
  }

  const alwaysUseDefault =
    popupElement.querySelector("#stmb-always-use-default")?.checked ??
    settings.moduleSettings.alwaysUseDefault;
  const autoAcceptGroupParticipants =
    popupElement.querySelector("#stmb-auto-accept-group-participants")?.checked ??
    settings.moduleSettings.autoAcceptGroupParticipants;
  const autoRollbackValues = {
    autoRollbackEnabled:
      popupElement.querySelector("#stmb-auto-rollback-enabled")?.checked ??
      settings.moduleSettings.autoRollbackEnabled,
    autoRollbackApplyToBranches:
      popupElement.querySelector("#stmb-auto-rollback-branches")?.checked ??
      settings.moduleSettings.autoRollbackApplyToBranches,
    autoRollbackUpdateLastProcessed:
      popupElement.querySelector("#stmb-auto-rollback-update-last-processed")?.checked ??
      settings.moduleSettings.autoRollbackUpdateLastProcessed,
    autoRollbackDeleteLastMemory:
      popupElement.querySelector("#stmb-auto-rollback-delete-last-memory")?.checked ??
      settings.moduleSettings.autoRollbackDeleteLastMemory,
    autoRollbackRestorePreviousSidePrompts:
      popupElement.querySelector("#stmb-auto-rollback-restore-side-prompts")?.checked ??
      settings.moduleSettings.autoRollbackRestorePreviousSidePrompts,
  };
  const showMemoryPreviews =
    popupElement.querySelector("#stmb-show-memory-previews")?.checked ??
    settings.moduleSettings.showMemoryPreviews;
  const showConsolidationPreviews =
    popupElement.querySelector("#stmb-show-consolidation-previews")?.checked ??
    settings.moduleSettings.showConsolidationPreviews;
  const showNotifications =
    popupElement.querySelector("#stmb-show-notifications")?.checked ??
    settings.moduleSettings.showNotifications;
  const showFloatingClipButton =
    popupElement.querySelector("#stmb-show-floating-clip-button")?.checked ??
    (settings.moduleSettings.showFloatingClipButton !== false);
  const memoryBoundaryMode = normalizeMemoryBoundaryMode(
    popupElement.querySelector("#stmb-memory-boundary-mode")?.value ??
      settings.moduleSettings.memoryBoundaryMode,
  );
  const unhideBeforeMemory =
    popupElement.querySelector("#stmb-unhide-before-memory")?.checked ??
    settings.moduleSettings.unhideBeforeMemory;
  const topicalClipIncludeHiddenMessages =
    popupElement.querySelector("#stmb-topical-clip-include-hidden-messages")?.checked ??
    settings.moduleSettings.topicalClipIncludeHiddenMessages;
  const refreshEditor =
    popupElement.querySelector("#stmb-refresh-editor")?.checked ??
    settings.moduleSettings.refreshEditor;
  const allowSceneOverlap =
    popupElement.querySelector("#stmb-allow-scene-overlap")?.checked ??
    settings.moduleSettings.allowSceneOverlap;
  const defaultSoloSidePromptSetKey = normalizeSidePromptSetKey(
    popupElement.querySelector("#stmb-default-solo-side-prompt-set")?.value ??
      settings.moduleSettings.defaultSoloSidePromptSetKey,
  );
  const defaultGroupSidePromptSetKey = normalizeSidePromptSetKey(
    popupElement.querySelector("#stmb-default-group-side-prompt-set")?.value ??
      settings.moduleSettings.defaultGroupSidePromptSetKey,
  );
  const manualModeEnabled =
    popupElement.querySelector("#stmb-manual-mode-enabled")?.checked ??
    settings.moduleSettings.manualModeEnabled;
  const autoSummaryEnabled =
    popupElement.querySelector("#stmb-auto-summary-enabled")?.checked ??
    settings.moduleSettings.autoSummaryEnabled;
  const autoCreateLorebook =
    popupElement.querySelector("#stmb-auto-create-lorebook")?.checked ??
    settings.moduleSettings.autoCreateLorebook;
  const copyMemoryBooksOnBranch =
    popupElement.querySelector("#stmb-copy-memory-books-on-branch")?.checked ??
    (settings.moduleSettings.copyMemoryBooksOnBranch !== false);
  const autoHideMode =
    popupElement.querySelector("#stmb-auto-hide-mode")?.value ??
    getAutoHideMode(settings.moduleSettings);
  const lorebookNameTemplate =
    popupElement.querySelector("#stmb-lorebook-name-template")?.value?.trim() ??
    (settings.moduleSettings.lorebookNameTemplate || "");
  const tokenWarningThreshold = readIntInput(
    popupElement.querySelector("#stmb-token-warning-threshold"),
    settings.moduleSettings.tokenWarningThreshold ?? 50000,
  );
  const defaultMemoryCount = clampInt(
    readIntInput(
      popupElement.querySelector("#stmb-default-memory-count"),
      settings.moduleSettings.defaultMemoryCount ?? 0,
    ),
    0,
    7,
  );
  const unhiddenEntriesCount = readIntInput(
    popupElement.querySelector("#stmb-unhidden-entries-count"),
    settings.moduleSettings.unhiddenEntriesCount ?? 0,
  );
  const autoSummaryInterval = readIntInput(
    popupElement.querySelector("#stmb-auto-summary-interval"),
    settings.moduleSettings.autoSummaryInterval ?? 50,
  );
  const autoSummaryTriggerMode =
    popupElement.querySelector("#stmb-auto-summary-trigger-mode")?.value ??
    settings.moduleSettings.autoSummaryTriggerMode ?? 'messages';
  const autoSummaryTokenThreshold = clampInt(readIntInput(popupElement.querySelector("#stmb-auto-summary-token-threshold"), settings.moduleSettings.autoSummaryTokenThreshold ?? 4000), 1, 1000000);
  const autoSummaryBuffer = clampInt(
    readIntInput(
      popupElement.querySelector("#stmb-auto-summary-buffer"),
      settings.moduleSettings.autoSummaryBuffer ?? 0,
    ),
    0,
    50,
  );
  const autoConsolidationPromptEnabled =
    popupElement.querySelector("#stmb-auto-consolidation-prompt-enabled")
      ?.checked ?? settings.moduleSettings.autoConsolidationPromptEnabled;
  const autoConsolidationTargetTierSelect = popupElement.querySelector(
    "#stmb-auto-consolidation-target-tier",
  );
  const autoConsolidationTargetTiers = autoConsolidationTargetTierSelect
    ? normalizeAutoConsolidationTargetTiers(
        Array.from(autoConsolidationTargetTierSelect.selectedOptions ?? []).map(
          (option) => option.value,
        ),
        { fallback: [] },
      )
    : normalizeAutoConsolidationTargetTiers(
        settings.moduleSettings.autoConsolidationTargetTiers ??
          settings.moduleSettings.autoConsolidationTargetTier,
      );
  const maxTokens = readIntInput(
    popupElement.querySelector("#stmb-max-tokens"),
    settings.moduleSettings.maxTokens ?? DEFAULT_MAX_TOKENS,
  );
  const maxTokensNormalized =
    Number.isFinite(maxTokens) && maxTokens >= 0 ? maxTokens : DEFAULT_MAX_TOKENS;

  if (alwaysUseDefault !== settings.moduleSettings.alwaysUseDefault) {
    settings.moduleSettings.alwaysUseDefault = alwaysUseDefault;
    hasChanges = true;
  }

  if (
    autoAcceptGroupParticipants !==
    settings.moduleSettings.autoAcceptGroupParticipants
  ) {
    settings.moduleSettings.autoAcceptGroupParticipants =
      autoAcceptGroupParticipants;
    hasChanges = true;
  }
  for (const [key, value] of Object.entries(autoRollbackValues)) {
    if (value === settings.moduleSettings[key]) continue;
    settings.moduleSettings[key] = value;
    hasChanges = true;
  }
  if (showMemoryPreviews !== settings.moduleSettings.showMemoryPreviews) {
    settings.moduleSettings.showMemoryPreviews = showMemoryPreviews;
    hasChanges = true;
  }

  if (
    showConsolidationPreviews !==
    settings.moduleSettings.showConsolidationPreviews
  ) {
    settings.moduleSettings.showConsolidationPreviews =
      showConsolidationPreviews;
    hasChanges = true;
  }

  if (showNotifications !== settings.moduleSettings.showNotifications) {
    settings.moduleSettings.showNotifications = showNotifications;
    hasChanges = true;
  }

  if (showFloatingClipButton !== (settings.moduleSettings.showFloatingClipButton !== false)) {
    settings.moduleSettings.showFloatingClipButton = showFloatingClipButton;
    refreshFloatingClipButtonSetting();
    hasChanges = true;
  }

  if (memoryBoundaryMode !== normalizeMemoryBoundaryMode(settings.moduleSettings.memoryBoundaryMode)) {
    settings.moduleSettings.memoryBoundaryMode = memoryBoundaryMode;
    refreshMemoryBoundaryUi();
    hasChanges = true;
  }

  if (unhideBeforeMemory !== settings.moduleSettings.unhideBeforeMemory) {
    settings.moduleSettings.unhideBeforeMemory = unhideBeforeMemory;
    hasChanges = true;
  }
  if (topicalClipIncludeHiddenMessages !== settings.moduleSettings.topicalClipIncludeHiddenMessages) {
    settings.moduleSettings.topicalClipIncludeHiddenMessages = topicalClipIncludeHiddenMessages;
    hasChanges = true;
  }

  if (refreshEditor !== settings.moduleSettings.refreshEditor) {
    settings.moduleSettings.refreshEditor = refreshEditor;
    hasChanges = true;
  }

  if (allowSceneOverlap !== settings.moduleSettings.allowSceneOverlap) {
    settings.moduleSettings.allowSceneOverlap = allowSceneOverlap;
    hasChanges = true;
  }

  if (
    defaultSoloSidePromptSetKey !==
    settings.moduleSettings.defaultSoloSidePromptSetKey
  ) {
    settings.moduleSettings.defaultSoloSidePromptSetKey =
      defaultSoloSidePromptSetKey;
    hasChanges = true;
  }

  if (
    defaultGroupSidePromptSetKey !==
    settings.moduleSettings.defaultGroupSidePromptSetKey
  ) {
    settings.moduleSettings.defaultGroupSidePromptSetKey =
      defaultGroupSidePromptSetKey;
    hasChanges = true;
  }

  if (manualModeEnabled !== settings.moduleSettings.manualModeEnabled) {
    settings.moduleSettings.manualModeEnabled = manualModeEnabled;
    hasChanges = true;
  }

  if (autoSummaryEnabled !== settings.moduleSettings.autoSummaryEnabled) {
    settings.moduleSettings.autoSummaryEnabled = autoSummaryEnabled;
    hasChanges = true;
  }

  if (autoCreateLorebook !== settings.moduleSettings.autoCreateLorebook) {
    settings.moduleSettings.autoCreateLorebook = autoCreateLorebook;
    hasChanges = true;
  }

  if (
    copyMemoryBooksOnBranch !==
    (settings.moduleSettings.copyMemoryBooksOnBranch !== false)
  ) {
    settings.moduleSettings.copyMemoryBooksOnBranch = copyMemoryBooksOnBranch;
    hasChanges = true;
  }

  if (
    autoHideMode !== getAutoHideMode(settings.moduleSettings) ||
    "autoHideAllMessages" in settings.moduleSettings ||
    "autoHideLastMemory" in settings.moduleSettings
  ) {
    settings.moduleSettings.autoHideMode = autoHideMode;
    delete settings.moduleSettings.autoHideAllMessages;
    delete settings.moduleSettings.autoHideLastMemory;
    hasChanges = true;
  }

  if (
    lorebookNameTemplate !== (settings.moduleSettings.lorebookNameTemplate || "")
  ) {
    settings.moduleSettings.lorebookNameTemplate = lorebookNameTemplate;
    hasChanges = true;
  }

  if (tokenWarningThreshold !== settings.moduleSettings.tokenWarningThreshold) {
    settings.moduleSettings.tokenWarningThreshold = tokenWarningThreshold;
    hasChanges = true;
  }

  if (defaultMemoryCount !== settings.moduleSettings.defaultMemoryCount) {
    settings.moduleSettings.defaultMemoryCount = defaultMemoryCount;
    hasChanges = true;
  }

  if (unhiddenEntriesCount !== settings.moduleSettings.unhiddenEntriesCount) {
    settings.moduleSettings.unhiddenEntriesCount = unhiddenEntriesCount;
    hasChanges = true;
  }

  if (autoSummaryInterval !== settings.moduleSettings.autoSummaryInterval) {
    settings.moduleSettings.autoSummaryInterval = autoSummaryInterval;
    hasChanges = true;
  }
  if (autoSummaryTriggerMode !== settings.moduleSettings.autoSummaryTriggerMode) {
    settings.moduleSettings.autoSummaryTriggerMode = autoSummaryTriggerMode;
    hasChanges = true;
  }
  if (autoSummaryTokenThreshold !== settings.moduleSettings.autoSummaryTokenThreshold) {
    settings.moduleSettings.autoSummaryTokenThreshold = autoSummaryTokenThreshold;
    hasChanges = true;
  }

  if (autoSummaryBuffer !== settings.moduleSettings.autoSummaryBuffer) {
    settings.moduleSettings.autoSummaryBuffer = autoSummaryBuffer;
    hasChanges = true;
  }

  if (
    autoConsolidationPromptEnabled !==
    settings.moduleSettings.autoConsolidationPromptEnabled
  ) {
    settings.moduleSettings.autoConsolidationPromptEnabled =
      autoConsolidationPromptEnabled;
    hasChanges = true;
  }

  if (
    JSON.stringify(autoConsolidationTargetTiers) !==
    JSON.stringify(
      normalizeAutoConsolidationTargetTiers(
        settings.moduleSettings.autoConsolidationTargetTiers ??
          settings.moduleSettings.autoConsolidationTargetTier,
      ),
    )
  ) {
    settings.moduleSettings.autoConsolidationTargetTiers =
      autoConsolidationTargetTiers;
    hasChanges = true;
  }

  if (
    maxTokensNormalized !==
    (settings.moduleSettings.maxTokens ?? DEFAULT_MAX_TOKENS)
  ) {
    settings.moduleSettings.maxTokens = maxTokensNormalized;
    hasChanges = true;
  }

  const titleFormatSelect = popupElement.querySelector("#stmb-title-format-select");
  const customTitleFormat = popupElement
    .querySelector("#stmb-custom-title-format")
    ?.value?.trim();
  let nextTitleFormat = getDefaultProfileTitleFormat(settings);
  if (titleFormatSelect?.value === "custom") {
    if (customTitleFormat && customTitleFormat.includes("000")) {
      nextTitleFormat = customTitleFormat;
    }
  } else if (titleFormatSelect?.value) {
    nextTitleFormat = titleFormatSelect.value;
  }

  if (
    nextTitleFormat !== settings.titleFormat ||
    nextTitleFormat !== settings.profiles?.[settings.defaultProfile]?.titleFormat
  ) {
    setDefaultProfileTitleFormat(settings, nextTitleFormat);
    hasChanges = true;
  }

  if (hasChanges) {
    saveSettingsDebounced();
  }

  getMemoryReminderController().check();
  return hasChanges;
}

/**
 * Handle any settings form popup close.
 */
function handleSettingsFormPopupClose(popup) {
  try {
    persistMainPopupSettings(popup.dlg);
  } catch (error) {
    console.error("STMemoryBooks: Failed to save settings:", error);
    toastr.warning(
      translate(
        "Failed to save settings. Please try again.",
        "STMemoryBooks_FailedToSaveSettings",
      ),
      "STMemoryBooks",
    );
  }
}

/**
 * Handle main settings popup close.
 */
function handleSettingsPopupClose(popup) {
  handleSettingsFormPopupClose(popup);
  currentPopupInstance = null;
}

/**
 * Refresh popup content while preserving popup properties
 */
async function refreshPopupContent() {
  if (!currentPopupInstance || !currentPopupInstance.dlg.hasAttribute("open")) {
    return;
  }

  try {
    persistMainPopupSettings(currentPopupInstance.dlg);
    const settings = initializeSettings();
    const templateData = await buildSettingsTemplateData();
    const newHtml = DOMPurify.sanitize(settingsTemplate(templateData));

    // Update the popup content directly
    currentPopupInstance.content.innerHTML = newHtml;

    // After updating content, refresh the profile dropdown selection
    const profileSelect = currentPopupInstance.content.querySelector(
      "#stmb-profile-select",
    );
    if (profileSelect) {
      profileSelect.value = getChatProfileSelection(settings, getSceneMarkers());
      // Trigger change event to update profile summary
      profileSelect.dispatchEvent(new Event("change"));
    }

    const requiredClasses = [
      "stmb-popup",
      "wide_dialogue_popup",
      "large_dialogue_popup",
      "vertical_scrolling_dialogue_popup",
    ];
    currentPopupInstance.dlg.classList.add(...requiredClasses);
    currentPopupInstance.content.style.overflowY = "auto";

    // Repopulate profile buttons after content refresh
    populateInlineButtons();
    initializeSettingsPopupSelect2(currentPopupInstance);
  } catch (error) {
    console.error("STMemoryBooks: Error refreshing popup content:", error);
  }
}

/**
 * Process existing messages and use full update (for chat loads)
 */
function processExistingMessages() {
  const messageElements = document.querySelectorAll("#chat .mes[mesid]");

  if (messageElements.length > 0) {
    let buttonsAdded = 0;
    messageElements.forEach((messageElement) => {
      if (createSceneButtons(messageElement)) {
        buttonsAdded++;
      }
    });

    // Full update needed for chat loads
    updateAllButtonStates();
  }

  refreshMemoryBoundaryUi();
}

/**
 * Register slash commands using proper SlashCommand classes
 */
function registerSlashCommands() {
  SlashCommandParser.addCommandObject(SlashCommand.fromProps({
    name: "memory-assist",
    callback: (_namedArgs, unnamedArgs) => runMemoryAssistanceCommand(unnamedArgs),
    helpString: translate("Memory Assistance", "STMemoryBooks_ClipReview_Name") + " — /memory-assist [X-Y]",
    unnamedArgumentList: [SlashCommandArgument.fromProps({
      description: "X-Y",
      typeList: [ARGUMENT_TYPE.STRING],
      isRequired: false,
    })],
  }));
  const createMemoryCmd = SlashCommand.fromProps({
    name: "creatememory",
    callback: handleCreateMemoryCommand,
    helpString: translate(
      "Create memory from marked scene",
      "STMemoryBooks_Slash_CreateMemory_Help",
    ),
  });

  const sceneMemoryCmd = SlashCommand.fromProps({
    name: "scenememory",
    callback: handleSceneMemoryCommand,
    helpString: translate(
      "Set scene range and create memory (e.g., /scenememory 10-15)",
      "STMemoryBooks_Slash_SceneMemory_Help",
    ),
    unnamedArgumentList: [
      SlashCommandArgument.fromProps({
        description: translate(
          "Message range (X-Y format)",
          "STMemoryBooks_Slash_SceneMemory_ArgRangeDesc",
        ),
        typeList: [ARGUMENT_TYPE.STRING],
        isRequired: true,
      }),
    ],
  });

  const nextMemoryCmd = SlashCommand.fromProps({
    name: "nextmemory",
    callback: handleNextMemoryCommand,
    helpString: translate(
      "Create memory from end of last memory to current message",
      "STMemoryBooks_Slash_NextMemory_Help",
    ),
  });

  const stmbCatchupCmd = SlashCommand.fromProps({
    name: "stmb-catchup",
    callback: handleStmbCatchupCommand,
    helpString: translate(
      "Create scene memories over a message range in chunks. Usage: /stmb-catchup interval=50 start=0 end=600",
      "STMemoryBooks_Slash_Catchup_Help",
    ),
    namedArgumentList: [
      SlashCommandNamedArgument.fromProps({
        name: "interval",
        description: translate(
          "How many memories per chunk?",
          "STMemoryBooks_Slash_Catchup_ArgIntervalDesc",
        ),
        typeList: [ARGUMENT_TYPE.NUMBER],
        isRequired: true,
      }),
      SlashCommandNamedArgument.fromProps({
        name: "start",
        description: translate(
          "start from which message id?",
          "STMemoryBooks_Slash_Catchup_ArgStartDesc",
        ),
        typeList: [ARGUMENT_TYPE.NUMBER],
        isRequired: true,
      }),
      SlashCommandNamedArgument.fromProps({
        name: "end",
        description: translate(
          "End at which message id?",
          "STMemoryBooks_Slash_Catchup_ArgEndDesc",
        ),
        typeList: [ARGUMENT_TYPE.NUMBER],
        isRequired: true,
      }),
    ],
  });

  const sidePromptCmd = SlashCommand.fromProps({
    name: "sideprompt",
    callback: handleSidePromptCommand,
    rawQuotes: true,
    helpString: translate(
      'Run side prompt. Usage: /sideprompt "Name" {{macro}}="value" [X-Y]',
      "STMemoryBooks_Slash_SidePrompt_Help",
    ),
    unnamedArgumentList: [
      SlashCommandArgument.fromProps({
        description: translate(
          'Quoted template name, then any required {{macro}}="value" assignments, optionally followed by X-Y range',
          "STMemoryBooks_Slash_SidePrompt_ArgDesc",
        ),
        typeList: [ARGUMENT_TYPE.STRING],
        isRequired: true,
        enumProvider: manualSidePromptTemplateEnumProvider,
      }),
    ],
  });

  const sidePromptSetCmd = SlashCommand.fromProps({
    name: "sideprompt-set",
    callback: handleSidePromptSetCommand,
    rawQuotes: true,
    helpString: translate(
      'Run side prompt set. Usage: /sideprompt-set "Name" [X-Y]',
      "STMemoryBooks_Slash_SidePromptSet_Help",
    ),
    unnamedArgumentList: [
      SlashCommandArgument.fromProps({
        description: translate(
          'Quoted set name, optionally followed by X-Y range',
          "STMemoryBooks_Slash_SidePromptSet_ArgDesc",
        ),
        typeList: [ARGUMENT_TYPE.STRING],
        isRequired: true,
        enumProvider: sidePromptSetEnumProvider,
      }),
    ],
  });

  const sidePromptMacroSetCmd = SlashCommand.fromProps({
    name: "sideprompt-macroset",
    callback: handleSidePromptMacroSetCommand,
    rawQuotes: true,
    helpString: translate(
      'Run side prompt set with runtime macros. Usage: /sideprompt-macroset "Name" {{macro}}="value" [X-Y]',
      "STMemoryBooks_Slash_SidePromptMacroSet_Help",
    ),
    unnamedArgumentList: [
      SlashCommandArgument.fromProps({
        description: translate(
          'Quoted set name, then any required {{macro}}="value" assignments, optionally followed by X-Y range',
          "STMemoryBooks_Slash_SidePromptMacroSet_ArgDesc",
        ),
        typeList: [ARGUMENT_TYPE.STRING],
        isRequired: true,
        enumProvider: (executor) => sidePromptSetEnumProvider(executor, { includeMacros: true }),
      }),
    ],
  });

  // Register enable/disable sideprompt commands
  const sidePromptOnCmd = SlashCommand.fromProps({
    name: "sideprompt-on",
    callback: handleSidePromptOnCommand,
    helpString: translate(
      'Enable a Side Prompt by name or all. Usage: /sideprompt-on "Name" | all',
      "STMemoryBooks_Slash_SidePromptOn_Help",
    ),
    unnamedArgumentList: [
      SlashCommandArgument.fromProps({
        description: translate(
          'Template name (quote if contains spaces) or "all"',
          "STMemoryBooks_Slash_SidePromptOn_ArgDesc",
        ),
        typeList: [ARGUMENT_TYPE.STRING],
        isRequired: true,
        enumProvider: () => [
          new SlashCommandEnumValue("all"),
          ...allSidePromptTemplateEnumProvider(),
        ],
      }),
    ],
  });

  const sidePromptOffCmd = SlashCommand.fromProps({
    name: "sideprompt-off",
    callback: handleSidePromptOffCommand,
    helpString: translate(
      'Disable a Side Prompt by name or all. Usage: /sideprompt-off "Name" | all',
      "STMemoryBooks_Slash_SidePromptOff_Help",
    ),
    unnamedArgumentList: [
      SlashCommandArgument.fromProps({
        description: translate(
          'Template name (quote if contains spaces) or "all"',
          "STMemoryBooks_Slash_SidePromptOff_ArgDesc",
        ),
        typeList: [ARGUMENT_TYPE.STRING],
        isRequired: true,
        enumProvider: () => [
          new SlashCommandEnumValue("all"),
          ...allSidePromptTemplateEnumProvider(),
        ],
      }),
    ],
  });

  const highestMemCmd = SlashCommand.fromProps({
    name: "stmb-highest",
    callback: handleHighestMemoryProcessedCommand,
    helpString: translate(
      "Return the highest message index for processed memories in this chat. Usage: /stmb-highest",
      "STMemoryBooks_Slash_Highest_Help",
    ),
    returns: "Highest memory processed message index as a string.",
  });

  const setHighestMemCmd = SlashCommand.fromProps({
    name: "stmb-set-highest",
    callback: handleSetHighestMemoryProcessedCommand,
    helpString: translate(
      "Manually set the highest processed message index for this chat. Usage: /stmb-set-highest <N|none>",
      "STMemoryBooks_Slash_SetHighest_Help",
    ),
    unnamedArgumentList: [
      SlashCommandArgument.fromProps({
        description: translate(
          'Message index (0-based) or "none" to reset',
          "STMemoryBooks_Slash_SetHighest_ArgDesc",
        ),
        typeList: [ARGUMENT_TYPE.STRING],
        isRequired: true,
      }),
    ],
  });

  const stmbStopCmd = SlashCommand.fromProps({
    name: "stmb-stop",
    callback: handleStmbStopCommand,
    helpString: translate(
      "Stop all in-flight STMB generation everywhere. Usage: /stmb-stop",
      "STMemoryBooks_Slash_Stop_Help",
    ),
  });

  SlashCommandParser.addCommandObject(createMemoryCmd);
  SlashCommandParser.addCommandObject(sceneMemoryCmd);
  SlashCommandParser.addCommandObject(nextMemoryCmd);
  SlashCommandParser.addCommandObject(stmbCatchupCmd);
  SlashCommandParser.addCommandObject(sidePromptCmd);
  SlashCommandParser.addCommandObject(sidePromptSetCmd);
  SlashCommandParser.addCommandObject(sidePromptMacroSetCmd);
  SlashCommandParser.addCommandObject(sidePromptOnCmd);
  SlashCommandParser.addCommandObject(sidePromptOffCmd);
  SlashCommandParser.addCommandObject(highestMemCmd);
  SlashCommandParser.addCommandObject(setHighestMemCmd);
  SlashCommandParser.addCommandObject(stmbStopCmd);
}

/**
 * Create main menu UI
 */
function createUI() {
  const menuItem = $(
    `
        <div id="stmb-menu-item-container" class="extension_container interactable" tabindex="0">
            <div id="stmb-menu-item" class="list-group-item flex-container flexGap5 interactable" tabindex="0">
                <div class="fa-fw fa-solid fa-book extensionsMenuExtensionButton"></div>
                <span data-i18n="STMemoryBooks_MenuItem">Memory Books</span>
            </div>
        </div>
        `,
  );

  const extensionsMenu = $("#extensionsMenu");
  if (extensionsMenu.length > 0) {
    extensionsMenu.append(menuItem);
    applyLocale(menuItem[0]);
  } else {
    console.warn(
      "STMemoryBooks: Extensions menu not found - retrying initialization",
    );
  }
}

function getMemoryRollbackChatId() {
  return String(getCurrentChatId() || getCurrentStmbChatRef()?.chatId || getCurrentStmbChatRef()?.fileName || "").trim();
}

function getLorebookDataFingerprint(data) {
  return fingerprintRollbackEntry(data);
}

async function loadMemoryRollbackLorebooks(settings, namesOverride = null, { skipUnavailable = false, fromStorage = false } = {}) {
  const names = Array.from(namesOverride || getCurrentChatLorebookNames(settings))
    .sort((left, right) => left.localeCompare(right));
  const states = [];
  for (const name of names) {
    let data;
    try {
      data = await (fromStorage ? readStoredChildRollbackBook(name) : loadWorldInfo(name));
      if (!data || typeof data !== "object") {
        throw new Error(tr(
          "STMemoryBooks_AutoRollback_LoadFailed",
          "Memory rollback could not safely load Memory Book {{name}}. Repair or remove the unavailable book, then try again.",
          { name },
        ));
      }
    } catch (error) {
      if (!skipUnavailable) throw error;
      console.warn("STMemoryBooks: Skipping unavailable Memory Book during rollback unhide recovery:", name, error);
      continue;
    }
    const originalFingerprint = getLorebookDataFingerprint(data);
    if (fromStorage) assertChildRollbackCache(name, originalFingerprint);
    states.push({
      name,
      data: fromStorage ? deepClone(data) : data,
      originalData: deepClone(data),
      originalFingerprint,
    });
  }
  return states;
}

function describeRollbackMemory(item, lorebookName) {
  const title = String(item?.entry?.comment || item?.entry?.key?.[0] || item?.uid || "Memory").trim();
  return `${title} (${lorebookName}, #${item.range.start}-${item.range.end})`;
}

async function chooseMiddleDeletionRollbackScope(deletion, affectedCount) {
  const content = DOMPurify.sanitize(`
    <h3>${escapeHtml(translate("Choose memory rollback scope", "STMemoryBooks_AutoRollback_ScopeTitle"))}</h3>
    <p>${escapeHtml(tr(
      "STMemoryBooks_AutoRollback_ScopeBody",
      "Deleting {{count}} message(s) from the middle of the chat affects {{memories}} Memory entry or entries.",
      { count: deletion.count, memories: affectedCount },
    ))}</p>
    <p><strong>${escapeHtml(translate("Full rollback", "STMemoryBooks_AutoRollback_Full"))}:</strong> ${escapeHtml(translate(
      "Delete affected and newer Memories.",
      "STMemoryBooks_AutoRollback_FullDesc",
    ))}</p>
    <p><strong>${escapeHtml(translate("Affected only", "STMemoryBooks_AutoRollback_Affected"))}:</strong> ${escapeHtml(translate(
      "Delete only overlapping Memories and shift newer ranges. This leaves a permanent Memory gap.",
      "STMemoryBooks_AutoRollback_AffectedDesc",
    ))}</p>
  `);
  const popup = new Popup(content, POPUP_TYPE.TEXT, "", {
    okButton: false,
    cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
    customButtons: [
      {
        text: translate("Full rollback", "STMemoryBooks_AutoRollback_Full"),
        result: POPUP_RESULT.CUSTOM1,
        classes: ["menu_button"],
        action: null,
      },
      {
        text: translate("Affected only", "STMemoryBooks_AutoRollback_Affected"),
        result: POPUP_RESULT.CUSTOM2,
        classes: ["menu_button"],
        action: null,
      },
    ],
  });
  markStmbPopup(popup);
  const result = await popup.show();
  if (result === POPUP_RESULT.CUSTOM1) return ROLLBACK_SCOPE_FULL;
  if (result === POPUP_RESULT.CUSTOM2) return ROLLBACK_SCOPE_AFFECTED;
  return null;
}

async function confirmConsolidationRollback(parentItems) {
  if (parentItems.length === 0) return true;
  const rows = parentItems.map(({ state, parent, plan }) => {
    const title = String(parent.entry?.comment || parent.uid || "Consolidation").trim();
    const sourceTitles = parent.sourceUids
      .map(uid => plan.byUid.get(String(uid))?.entry)
      .filter(source => source && String(source.disabledBySummaryId ?? "") === String(parent.uid))
      .map(source => String(source.comment || source.uid || "Memory").trim());
    const sourceLine = sourceTitles.length > 0
      ? `<br><small>↳ ${sourceTitles.map(escapeHtml).join(", ")}</small>`
      : "";
    return `<li>${escapeHtml(title)} — ${escapeHtml(state.name)} (${escapeHtml(tr(
      "STMemoryBooks_AutoRollback_Tier",
      "tier {{tier}}",
      { tier: parent.tier },
    ))})${sourceLine}</li>`;
  }).join("");
  const content = DOMPurify.sanitize(`
    <h3>${escapeHtml(translate("Delete dependent consolidations?", "STMemoryBooks_AutoRollback_ConsolidationTitle"))}</h3>
    <p>${escapeHtml(translate(
      "Rollback requires deleting the following consolidations and re-enabling their existing direct sources. Memory deletion is irreversible.",
      "STMemoryBooks_AutoRollback_ConsolidationBody",
    ))}</p>
    <ul>${rows}</ul>
  `);
  const popup = new Popup(content, POPUP_TYPE.CONFIRM, "", {
    okButton: translate("Delete and roll back", "STMemoryBooks_AutoRollback_ConfirmDelete"),
    cancelButton: translate("Cancel", "STMemoryBooks_Cancel"),
  });
  markStmbPopup(popup);
  return await popup.show() === POPUP_RESULT.AFFIRMATIVE;
}

function rollbackBookConflict(name) {
  return new Error(tr(
    "STMemoryBooks_AutoRollback_Conflict",
    "Rollback stopped. Some changes may already have been saved. Check Memory Book “{{name}}” and the chat before trying again.",
    { name },
  ));
}

const pendingChildRollbackKey = "STMB_pendingChildRollbackUnhide";
const completedChildRollbackKey = "STMB_completedChildRollback";

async function verifyChildRollbackChatPrefix(evidence, bookName) {
  const end = evidence.retainedBoundary - 1;
  if (end < 0) return null;
  const identity = getRollbackChatPrefixIdentity(chat, end);
  if (!evidence.chatPrefix
    || await fingerprintRollbackChatPrefix(chat, end,
      { childPlan: true, expected: evidence.chatPrefix }) !== evidence.chatPrefix) {
    throw rollbackBookConflict(bookName);
  }
  return identity;
}

function assertChildRollbackChatIdentity(boundary, identity, bookName) {
  if (boundary > 0 && (identity === null || getRollbackChatPrefixIdentity(chat, boundary - 1) !== identity)) {
    throw rollbackBookConflict(bookName);
  }
}

function getChildRollbackMetadata() {
  const markers = chat_metadata.STMemoryBooks;
  // Unlike getSceneMarkers(), a checkpoint read must not sync scene ranges.
  return markers && typeof markers === "object" && !Array.isArray(markers) ? markers : null;
}

function getChildRollbackCheckpointOrigin(markers) {
  return {
    before: Number.isFinite(markers.highestMemoryProcessed) ? markers.highestMemoryProcessed : null,
    revision: typeof markers.progressRevision === "string" ? markers.progressRevision : "",
    manuallySet: markers.highestMemoryProcessedManuallySet === true,
  };
}

function isChildRollbackCheckpointUpdate(update) {
  // Legacy records omit the operation. A null operation keeps the checkpoint;
  // an operation with a null target clears it.
  return update == null || (typeof update === "object"
    && (update.before === null || Number.isFinite(update.before))
    && (update.after === null || (Number.isSafeInteger(update.after) && update.after >= 0))
    && update.before !== update.after && typeof update.revision === "string");
}

function applyChildRollbackCheckpoint(update) {
  if (!update) return false;
  const current = getChildRollbackMetadata();
  const { before, revision, manuallySet } = getChildRollbackCheckpointOrigin(current ?? {});
  if (manuallySet || before !== update.before || revision !== update.revision) return false;
  const markers = current ?? (chat_metadata.STMemoryBooks = {});
  invalidatePendingProgress();
  if (update.after === null) delete markers.highestMemoryProcessed;
  else markers.highestMemoryProcessed = update.after;
  delete markers.highestMemoryProcessedManuallySet;
  return true;
}

function recordChildRollbackCompletion(chatId, boundary, checkpointUpdate) {
  applyChildRollbackCheckpoint(checkpointUpdate);
  const stmbMetadata = getChildRollbackMetadata() ?? (chat_metadata.STMemoryBooks = {});
  stmbMetadata.autoRollbackForChild = {
    version: 1,
    childChatId: chatId,
    retainedBoundary: boundary,
    status: "completed",
    completedAt: new Date().toISOString(),
  };
  saveMetadataForCurrentContext();
}

async function readChildRollbackPlan(states, receipts, boundary, parentChatId) {
  const records = receipts.filter(receipt => Object.hasOwn(receipt, "rollbackPlan"));
  if (records.length === 0) return null;
  const plan = records[0].rollbackPlan;
  if (!plan || plan.parentChatId !== parentChatId || !Number.isSafeInteger(plan.retainedBoundary)
    || plan.retainedBoundary < 0 || plan.retainedBoundary > boundary
    || !Array.isArray(plan.ranges) || !Array.isArray(plan.books) || plan.books.length !== states.length
    || !isChildRollbackCheckpointUpdate(plan.checkpoint)
    || records.some(receipt => getLorebookDataFingerprint(receipt.rollbackPlan) !== getLorebookDataFingerprint(plan))) {
    throw rollbackBookConflict(states[0].name);
  }
  const chatIdentity = await verifyChildRollbackChatPrefix(plan, states[0].name);

  const books = new Map(plan.books.filter(book => book && typeof book.name === "string")
    .map(book => [book.name, book]));
  const applied = new Set();
  for (const state of states) {
    const expected = books.get(state.name);
    if (typeof expected?.before !== "string" || typeof expected.after !== "string") {
      throw rollbackBookConflict(state.name);
    }
    const fingerprint = await fingerprintChildRollbackBook(state.data, pendingChildRollbackKey, expected.before);
    if (!fingerprint || (fingerprint !== expected.before && fingerprint !== expected.after)) {
      throw rollbackBookConflict(state.name);
    }
    if (fingerprint === expected.after && expected.before !== expected.after) applied.add(state.name);
  }
  return { plan, books, applied, chatIdentity };
}

function getChildRollbackCleanupStates(states, pendingStates) {
  return states.filter(state => pendingStates.includes(state)).map(state => {
    const data = structuredClone(state.data);
    delete data[pendingChildRollbackKey];
    return { ...state, data, originalData: state.data,
      originalFingerprint: getLorebookDataFingerprint(state.data) };
  });
}

function fingerprintChildRollbackPlan(plan) {
  return fingerprintChildRollbackBook({ plan }, pendingChildRollbackKey);
}

async function verifyCompletedChildRollbackPlan(states, receipts, completionState) {
  const { name, data } = completionState;
  const completed = data[completedChildRollbackKey];
  const plan = receipts[0]?.rollbackPlan;
  if (!plan || typeof completed.planFingerprint !== "string"
    || completed.planFingerprint !== await fingerprintChildRollbackPlan(plan)
    || plan.retainedBoundary !== completed.retainedBoundary
    || getLorebookDataFingerprint({ checkpoint: plan.checkpoint ?? null })
      !== getLorebookDataFingerprint({ checkpoint: completed.checkpoint ?? null })
    || receipts.some(receipt => !Object.hasOwn(receipt, "rollbackPlan")
      || getLorebookDataFingerprint({ ranges: receipt.ranges }) !== getLorebookDataFingerprint({ ranges: plan.ranges }))) {
    throw rollbackBookConflict(name);
  }
  // The last cleanup wrote the completion marker after the plan's book
  // fingerprint was taken. Keep every other stored field in the comparison.
  const plannedStates = states.map(state => {
    if (state !== completionState) return state;
    const plannedData = { ...state.data };
    delete plannedData[completedChildRollbackKey];
    return { ...state, data: plannedData };
  });
  const resume = await readChildRollbackPlan(plannedStates, receipts, completed.retainedBoundary, completed.parentChatId);
  for (const state of plannedStates) {
    const expected = resume.books.get(state.name);
    if (expected.before !== expected.after && !resume.applied.has(state.name)) throw rollbackBookConflict(state.name);
  }
}

async function hasStoredChildRollbackBook(name, signal) {
  const options = {
    method: "POST", headers: getRequestHeaders(), cache: "no-store",
    body: "{}", signal,
  };
  const listing = await fetch("/api/worldinfo/list", options);
  if (listing.ok) {
    const books = await listing.json();
    if (!Array.isArray(books)) return null;
    if (books.some(book => book?.file_id === name)) return true;
    return books.every(book => typeof book?.file_id === "string") ? false : null;
  }

  // SillyTavern 1.14 lists filenames in settings instead of the world-info API.
  if (listing.status !== 404 && listing.status !== 405) return null;
  const settings = await fetch("/api/settings/get", options);
  const names = settings.ok ? (await settings.json())?.world_names : null;
  return Array.isArray(names) && names.every(item => typeof item === "string") ? names.includes(name) : null;
}

async function readStoredChildRollbackBook(name) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Memory Book request timed out."));
      controller.abort();
    }, PROGRESS_TIMEOUT_MS);
  });
  try {
    const request = fetch("/api/worldinfo/get", {
      method: "POST", headers: getRequestHeaders(), cache: "no-cache",
      body: JSON.stringify({ name }), signal: controller.signal,
    }).then(async response => {
      const data = response.ok ? await response.json() : null;
      const entries = data?.entries;
      // The host returns this same payload when the named file is absent.
      if (entries && typeof entries === "object" && !Array.isArray(entries)
        && Object.keys(data).length === 1 && Object.keys(entries).length === 0
        && !(await hasStoredChildRollbackBook(name, controller.signal))) return null;
      return data;
    });
    const data = await Promise.race([deadline, request]);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error(tr(
        "STMemoryBooks_AutoRollback_LoadFailed",
        "Memory rollback could not safely load Memory Book {{name}}. Repair or remove the unavailable book, then try again.",
        { name },
      ));
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function assertChildRollbackCache(name, ...fingerprints) {
  const cached = worldInfoCache.get(name);
  if (cached && !fingerprints.includes(getLorebookDataFingerprint(cached))) throw rollbackBookConflict(name);
}

async function verifyStoredChildRollbackBook(name, fingerprint) {
  const stored = await readStoredChildRollbackBook(name);
  if (getLorebookDataFingerprint(stored) !== fingerprint) throw rollbackBookConflict(name);
}

function rollbackRecoveryFailure(error, failures) {
  return new Error(`${error?.message || error} ${tr(
    "STMemoryBooks_AutoRollback_CompensationFailed",
    "Rollback recovery also failed for: {{books}}. Restore these Memory Books from backup before continuing.",
    { books: failures.join(", ") },
  )}`);
}

async function saveChildRollbackLorebooks(states, childRollback, {
  dependentsByBook, canonicalsByBook, verifyStates, assertRetainedChat,
} = {}) {
  const attempted = [];
  const possiblyChanged = new Set();
  const originalByName = new Map((verifyStates ?? states).map(state => [state.name, state.originalData]));
  const verifyRequiredCanonicals = async (requiredCanonicals, restored = null) => {
    for (const [canonicalName, uids] of requiredCanonicals ?? []) {
      const canonical = await readStoredChildRollbackBook(canonicalName);
      childRollback.assertIsolation();
      const original = originalByName.get(canonicalName);
      if (!hasRollbackCanonicalEntries(canonical, original, uids)) {
        if (restored?.confirmed) await detachMissingRestoredLinks(restored, requiredCanonicals);
        throw rollbackBookConflict(canonicalName);
      }
    }
  };
  const prepareWrite = async (name, fingerprint, { dependents = [], requiredCanonicals = [], restoring } = {}) => {
    const checkStored = async () => {
      const stored = await readStoredChildRollbackBook(name);
      childRollback.assertIsolation();
      const storedFingerprint = getLorebookDataFingerprint(stored);
      if (storedFingerprint === fingerprint) return true;
      if (restoring) {
        repairOwnCache(restoring, stored);
        if (storedFingerprint === restoring.originalFingerprint) return false;
      }
      throw rollbackBookConflict(name);
    };
    childRollback.assertIsolation();
    if (!(await checkStored())) return false;
    for (const dependent of dependents) {
      await verifyStoredChildRollbackBook(dependent.name, dependent.writtenFingerprint);
      childRollback.assertIsolation();
    }
    await childRollback.assertParentIsolation();
    await verifyRequiredCanonicals(requiredCanonicals);
    // Remote lookups can overlap an edit to the target. Keep its final storage
    // read next to the save, with only local checks in between.
    if (!(await checkStored())) return false;
    assertChildRollbackCache(name, fingerprint, ...(restoring ? [restoring.originalFingerprint] : []));
    for (const dependent of dependents) {
      assertChildRollbackCache(dependent.name, dependent.writtenFingerprint);
    }
    for (const [canonicalName, uids] of requiredCanonicals) {
      const cached = worldInfoCache.get(canonicalName);
      const original = originalByName.get(canonicalName);
      if (cached && !hasRollbackCanonicalEntries(cached, original, uids)) throw rollbackBookConflict(canonicalName);
    }
    return true;
  };
  const write = async attempt => {
    // Keep the native saver: it cancels pending debounced saves and notifies
    // other consumers. It can publish to cache before storage confirms.
    childRollback.writeAttempted = true;
    await saveWorldInfo(attempt.name, attempt.output, true);
    await verifyStoredChildRollbackBook(attempt.name, attempt.writtenFingerprint);
    attempt.confirmed = true;
    // The host cannot condition the save on the parent's binding. If that
    // changed during the write, stop before any more writes or recovery.
    await childRollback.assertParentIsolation();
  };
  const repairOwnCache = (attempt, stored) => {
    // SillyTavern's StructuredCloneMap clones on get. Check the assignment
    // itself as well as its fingerprint to preserve other local edits.
    const cached = Map.prototype.get.call(worldInfoCache, attempt.name);
    if (cached !== attempt.output || getLorebookDataFingerprint(cached) !== attempt.writtenFingerprint) return;
    if (!stored) {
      worldInfoCache.delete(attempt.name);
      void refreshMemoryTierMacroCache();
      return;
    }
    const restored = structuredClone(stored);
    worldInfoCache.set(attempt.name, restored);
    void Promise.resolve(eventSource.emit(event_types.WORLDINFO_UPDATED, attempt.name, restored))
      .catch(error => console.warn("STMemoryBooks: Could not notify listeners of restored Memory Book cache:", error));
  };
  // A concurrent deletion can land during a dependent restore. Keep the
  // memory text, re-read the latest book and detach only our unchanged links.
  // Both callers still hold the dependent's write lane.
  const detachMissingRestoredLinks = async (restored, requiredCanonicals) => {
    await childRollback.assertParentIsolation();
    const missing = new Map();
    for (const [name, uids] of requiredCanonicals) {
      const { entries } = await readStoredChildRollbackBook(name);
      childRollback.assertIsolation();
      if (!entries || typeof entries !== "object" || Array.isArray(entries)
        || Object.values(entries).some(entry => !entry || typeof entry !== "object" || Array.isArray(entry))) return;
      const present = new Set(Object.entries(entries).map(([key, entry]) => String(entry.uid ?? key)));
      const absent = new Set([...uids].filter(uid => !present.has(uid)));
      if (absent.size) missing.set(name, absent);
    }
    if (!missing.size) return;
    const output = await readStoredChildRollbackBook(restored.name);
    childRollback.assertIsolation();
    if (!output.entries || typeof output.entries !== "object" || Array.isArray(output.entries)
      || Object.values(output.entries).some(entry => !entry || typeof entry !== "object" || Array.isArray(entry))
      || output[pendingChildRollbackKey] || output[completedChildRollbackKey]) return;
    assertChildRollbackCache(restored.name, restored.writtenFingerprint, getLorebookDataFingerprint(output));
    let changed = false;
    for (const [key, entry] of Object.entries(output.entries)) {
      const target = String(entry?.STMB_canonicalLorebook || "").trim();
      const uid = String(entry?.STMB_canonicalEntryUid ?? "").trim();
      if (!missing.get(target)?.has(uid)
        || getLorebookDataFingerprint(entry) !== getLorebookDataFingerprint(restored.output.entries[key])) continue;
      delete entry.STMB_canonicalLorebook;
      delete entry.STMB_canonicalEntryUid;
      changed = true;
    }
    if (!changed) return;
    assertRetainedChat?.();
    const repair = { name: restored.name, output, writtenFingerprint: getLorebookDataFingerprint(output) };
    try {
      await write(repair);
    } catch (error) {
      if (!repair.confirmed) repairOwnCache(repair);
      throw error;
    }
  };
  const reconcile = async (attempt, requiredCanonicals) => {
    await withStmbWriteLane({ type: "lorebook", name: attempt.name }, async () => {
      childRollback.assertIsolation();
      const stored = await readStoredChildRollbackBook(attempt.name);
      childRollback.assertIsolation();
      const fingerprint = getLorebookDataFingerprint(stored);
      if (fingerprint === attempt.writtenFingerprint) {
        attempt.confirmed = true;
        if (requiredCanonicals?.size) {
          await childRollback.assertParentIsolation();
          await verifyRequiredCanonicals(requiredCanonicals, attempt);
        }
      } else if (fingerprint === attempt.originalFingerprint) repairOwnCache(attempt, stored);
      else throw rollbackBookConflict(attempt.name);
    });
  };

  try {
    for (const state of states) {
      await withStmbWriteLane({ type: "lorebook", name: state.name }, async () => {
        const output = structuredClone(state.data);
        const writtenFingerprint = getLorebookDataFingerprint(output);
        const dependents = Array.from(dependentsByBook?.get(state.name) ?? [], name => {
          const dependent = attempted.find(item => item.name === name && item.confirmed);
          if (!dependent) throw rollbackBookConflict(name);
          return dependent;
        });
        await prepareWrite(state.name, state.originalFingerprint, { dependents });
        assertRetainedChat?.();
        const attempt = { ...state, output, writtenFingerprint, confirmed: false };
        attempted.push(attempt);
        possiblyChanged.add(attempt.name);
        await write(attempt);
      });
    }
    if (verifyStates) {
      await childRollback.assertParentIsolation();
      for (const state of verifyStates) {
        await verifyStoredChildRollbackBook(state.name, getLorebookDataFingerprint(state.data));
        childRollback.assertIsolation();
      }
      for (const state of verifyStates) {
        assertChildRollbackCache(state.name, getLorebookDataFingerprint(state.data));
      }
    }
  } catch (error) {
    if (error?.code === "STMB_CHILD_ROLLBACK_ISOLATION") {
      for (const attempt of attempted.filter(item => !item.confirmed)) repairOwnCache(attempt);
      throw error;
    }
    const withOriginalCause = isolationError => {
      isolationError.cause = error;
      return isolationError;
    };
    const unresolved = new Map();
    const blockDependentRestores = name => {
      for (const dependent of dependentsByBook?.get(name) ?? []) {
        if (!unresolved.has(dependent)) unresolved.set(dependent, null);
      }
    };
    // Reconcile ambiguous acknowledgements before restoring any linked book.
    for (const attempt of attempted.filter(item => !item.confirmed)) {
      try {
        await reconcile(attempt);
        if (!attempt.confirmed) possiblyChanged.delete(attempt.name);
      } catch (recoveryError) {
        repairOwnCache(attempt);
        if (recoveryError?.code === "STMB_CHILD_ROLLBACK_ISOLATION") throw withOriginalCause(recoveryError);
        unresolved.set(attempt.name, recoveryError);
      }
    }

    // Canonicals are visited before their dependents, so a failed restore
    // blocks that part of the graph without stopping unrelated restores.
    for (const attempt of attempted.slice().reverse()) {
      if (!possiblyChanged.has(attempt.name)) continue;
      if (unresolved.has(attempt.name)) {
        blockDependentRestores(attempt.name);
        continue;
      }
      const restore = {
        name: attempt.name, output: structuredClone(attempt.originalData),
        originalFingerprint: attempt.writtenFingerprint, writtenFingerprint: attempt.originalFingerprint,
        confirmed: false,
      };
      const requiredCanonicals = canonicalsByBook?.get(restore.name);
      let started = false;
      try {
        await withStmbWriteLane({ type: "lorebook", name: restore.name }, async () => {
          const needsRestore = await prepareWrite(restore.name, restore.originalFingerprint, {
            restoring: attempt,
            requiredCanonicals,
          });
          if (!needsRestore) return;
          started = true;
          await write(restore);
          // Even if a broken pointer can be detached, the conflict needs review.
          await verifyRequiredCanonicals(requiredCanonicals, restore);
        });
        possiblyChanged.delete(restore.name);
      } catch (recoveryError) {
        if (recoveryError?.code === "STMB_CHILD_ROLLBACK_ISOLATION") {
          if (started && !restore.confirmed) repairOwnCache(restore);
          throw withOriginalCause(recoveryError);
        }
        let failure = recoveryError;
        if (started && !restore.confirmed) {
          try {
            await reconcile(restore, requiredCanonicals);
            if (restore.confirmed) {
              possiblyChanged.delete(restore.name);
              continue;
            }
          } catch (readError) {
            if (!restore.confirmed) repairOwnCache(restore);
            if (readError?.code === "STMB_CHILD_ROLLBACK_ISOLATION") throw withOriginalCause(readError);
            failure = readError;
          }
        }
        unresolved.set(restore.name, failure);
        blockDependentRestores(restore.name);
      }
    }
    if (possiblyChanged.size > 0) {
      throw rollbackRecoveryFailure(error, Array.from(possiblyChanged, name => {
        const failure = unresolved.get(name);
        return failure ? `${name}: ${failure?.message || failure}` : name;
      }));
    }
    throw error;
  }
}

async function saveMemoryRollbackLorebooks(changedStates) {
  const states = changedStates.slice().sort((left, right) => left.name.localeCompare(right.name));

  const saved = [];
  try {
    for (const state of states) {
      await withStmbWriteLane({ type: "lorebook", name: state.name }, async () => {
        const fresh = await loadWorldInfo(state.name);
        if (getLorebookDataFingerprint(fresh) !== state.originalFingerprint) throw rollbackBookConflict(state.name);
        await saveWorldInfo(state.name, state.data, true);
      });
      saved.push(state);
    }
  } catch (error) {
    const compensationFailures = [];
    for (const state of saved.reverse()) {
      try {
        await withStmbWriteLane({ type: "lorebook", name: state.name }, async () => {
          await saveWorldInfo(state.name, state.originalData, true);
        });
      } catch (compensationError) {
        compensationFailures.push(`${state.name}: ${compensationError?.message || compensationError}`);
      }
    }
    if (compensationFailures.length > 0) throw rollbackRecoveryFailure(error, compensationFailures);
    throw error;
  }
}

async function revalidateMemoryRollbackLorebooks(states) {
  for (const state of states.slice().sort((left, right) => left.name.localeCompare(right.name))) {
    await withStmbWriteLane({ type: "lorebook", name: state.name }, async () => {
      const fresh = await loadWorldInfo(state.name);
      if (getLorebookDataFingerprint(fresh) !== state.originalFingerprint) throw rollbackBookConflict(state.name);
    });
  }
}

async function waitForMemoryRollbackIdle(chatKey) {
  cancelStmbJobsForChat(chatKey, "memory-auto-rollback");
  while (isProcessingMemory || hasActiveStmbJobs(chatKey)) {
    if (getStmbChatKey() !== chatKey) return false;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return getStmbChatKey() === chatKey;
}

const pendingDeletedUnhideKey = "STMB_pendingDeletedMessageRollbackUnhide";

function unsafeDeletedUnhideError(records) {
  const error = new Error(translate(
    "Messages changed since Memory rollback. Hidden messages could not be restored safely; review the remaining chat before unhiding them manually.",
    "STMemoryBooks_AutoRollback_UnhideUnsafe",
  ));
  error.code = "STMB_UNSAFE_DELETED_UNHIDE";
  error.records = records;
  return error;
}

async function validateDeletedMessageUnhideRecords(records, chatKey, chatId) {
  if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return false;
  const unsafeRecords = [];
  for (const record of records) {
    const end = Array.isArray(record.ranges) ? record.ranges.at(-1)?.end : undefined;
    if (!Number.isInteger(end) || record.prefixEnd !== end
      || !Array.isArray(record.ranges)
      || record.ranges.some(range => !range || !Number.isInteger(range.start)
        || !Number.isInteger(range.end) || range.start < 0 || range.end < range.start)
      || await fingerprintRollbackChatPrefix(chat, end) !== record.fingerprint) {
      unsafeRecords.push(record);
    }
  }
  if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return false;
  if (unsafeRecords.length > 0) throw unsafeDeletedUnhideError(unsafeRecords);
  return true;
}

async function replayDeletedMessageRollbackUnhide(states, chatKey, chatId) {
  const pending = states.filter(state => state.data[pendingDeletedUnhideKey]?.version === 1
    && state.data[pendingDeletedUnhideKey].chatId === chatId);
  if (pending.length === 0) return;
  const records = pending.map(state => state.data[pendingDeletedUnhideKey]);
  if (!await validateDeletedMessageUnhideRecords(records, chatKey, chatId)) return;
  const ranges = getChildRollbackUnhideRanges(records.flatMap(record => record.ranges), chat.length);
  for (const range of ranges) {
    if (!await validateDeletedMessageUnhideRecords(records, chatKey, chatId)) return;
    await executeSlashCommands(`/unhide ${range.start}-${range.end}`);
  }
  if (!await validateDeletedMessageUnhideRecords(records, chatKey, chatId)) return;
  await clearDeletedMessageRollbackUnhide(pending);
}

async function clearDeletedMessageRollbackUnhide(states) {
  const cleanup = states.map(state => {
    const data = structuredClone(state.data);
    delete data[pendingDeletedUnhideKey];
    return { ...state, data, originalData: state.data,
      originalFingerprint: getLorebookDataFingerprint(state.data) };
  });
  await saveMemoryRollbackLorebooks(cleanup);
}

async function recoverDeletedMessageRollbackUnhide(chatKey, chatId) {
  if (!chatKey || !chatId) return;
  const settings = initializeSettings();
  if (settings.moduleSettings?.autoRollbackEnabled !== true) return;
  let states = await loadMemoryRollbackLorebooks(settings, null, { skipUnavailable: true });
  if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;
  let warned = false;
  while (states.length > 0) {
    try {
      await replayDeletedMessageRollbackUnhide(states, chatKey, chatId);
      return;
    } catch (error) {
      if (error?.code !== "STMB_UNSAFE_DELETED_UNHIDE") throw error;
      const unsafe = states.filter(state => error.records.includes(state.data[pendingDeletedUnhideKey]));
      if (unsafe.length === 0) throw error;
      if (!warned) {
        toastr.warning(error.message, undefined, { timeOut: 10000, extendedTimeOut: 1000 });
        warned = true;
      }
      await clearDeletedMessageRollbackUnhide(unsafe);
      states = states.filter(state => !unsafe.includes(state));
      if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;
    }
  }
}

function queueDeletedMessageRollbackUnhideRecovery(chatKey, chatId) {
  if (!chatKey || !chatId) return;
  const previous = memoryRollbackChains.get(chatKey) || Promise.resolve();
  const current = previous.catch(() => {}).then(() => recoverDeletedMessageRollbackUnhide(chatKey, chatId));
  memoryRollbackChains.set(chatKey, current);
  current.catch(error => {
    console.error("STMemoryBooks: Message rollback unhide recovery failed:", error);
    toastr.error(error?.message || String(error), translate("Memory rollback failed", "STMemoryBooks_AutoRollback_Failed"), {
      timeOut: 0, extendedTimeOut: 0,
    });
  }).finally(() => {
    if (memoryRollbackChains.get(chatKey) === current) memoryRollbackChains.delete(chatKey);
  });
}

function getVerifiedChildRollbackNames(settings, chatId) {
  const verifiedNames = getBranchLorebookController().getVerifiedCopyNames(chatId);
  if (!verifiedNames) return null;
  const activeNames = getCurrentChatLorebookNames(settings, { forChildRollback: true });
  if (!activeNames?.size) return null;
  const names = [...activeNames].sort();
  return names.every(name => verifiedNames.includes(name)) ? names : null;
}

function childRollbackIsolationError() {
  const error = new Error("Branch auto-rollback could not verify independent Memory Book copies.");
  error.code = "STMB_CHILD_ROLLBACK_ISOLATION";
  return error;
}

function warnChildRollbackIsolation(chatKey, writeAttempted = false) {
  const warningKey = JSON.stringify([chatKey, writeAttempted]);
  if (childRollbackIsolationWarnings.has(warningKey)) return;
  childRollbackIsolationWarnings.add(warningKey);
  if (writeAttempted) {
    toastr.warning(
      translate(
        "Branch/checkpoint auto-rollback stopped after attempting a save. Recovery may still be pending.",
        "STMemoryBooks_AutoRollbackBranchInterrupted",
      ),
      translate("Memory rollback failed", "STMemoryBooks_AutoRollback_Failed"),
    );
    return;
  }
  toastr.warning(translate(
    "Branch/checkpoint auto-rollback was skipped because independent copies of every active Memory Book could not be verified.",
    "STMemoryBooks_AutoRollbackBranchIsolation",
  ), "STMemoryBooks");
}

async function executeMemoryAutoRollback({ chatKey, chatId, deletion, childBoundary = null, childRollback = null }) {
  const isChildChatRollback = Number.isInteger(childBoundary) && childBoundary >= 0;
  const childGuard = isChildChatRollback ? childRollback : null;
  const copyNames = childGuard?.copyNames;
  const assertChildIsolation = childGuard?.assertIsolation;
  if (isChildChatRollback && (!Array.isArray(copyNames) || copyNames.length === 0
    || typeof assertChildIsolation !== "function" || typeof childGuard.assertParentIsolation !== "function")) {
    throw childRollbackIsolationError();
  }
  assertChildIsolation?.();
  if (isChildChatRollback && hasCompletedChildRollback(chat_metadata, chatId)) return;
  const initialChildChatIdentity = childGuard ? getRollbackChatPrefixIdentity(chat, childBoundary - 1) : null;
  const settings = initializeSettings();
  const options = {
    autoRollbackEnabled: settings.moduleSettings?.autoRollbackEnabled === true,
    autoRollbackUpdateLastProcessed: settings.moduleSettings?.autoRollbackUpdateLastProcessed === true,
    autoRollbackDeleteLastMemory: settings.moduleSettings?.autoRollbackDeleteLastMemory === true,
    autoRollbackRestorePreviousSidePrompts:
      settings.moduleSettings?.autoRollbackRestorePreviousSidePrompts === true,
    refreshEditor: settings.moduleSettings?.refreshEditor !== false,
  };
  if (!options.autoRollbackEnabled) return;
  if (!isChildChatRollback) {
    await recoverDeletedMessageRollbackUnhide(chatKey, chatId);
    if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;
  }
  if (!isChildChatRollback && !options.autoRollbackUpdateLastProcessed
    && !options.autoRollbackDeleteLastMemory
    && !options.autoRollbackRestorePreviousSidePrompts) return;

  const markers = childGuard ? null : getSceneMarkers() || {};
  const childCheckpointOrigin = childGuard ? getChildRollbackCheckpointOrigin(getChildRollbackMetadata() ?? {}) : null;
  const oldCheckpoint = markers?.highestMemoryProcessed;
  if (!isChildChatRollback && (!Number.isFinite(oldCheckpoint) || deletion.start > oldCheckpoint)) return;
  const idle = await waitForMemoryRollbackIdle(chatKey);
  assertChildIsolation?.();
  if (!idle) return;
  if (childGuard) await childGuard.assertParentIsolation();

  const states = await loadMemoryRollbackLorebooks(settings, copyNames, { fromStorage: isChildChatRollback });
  assertChildIsolation?.();
  if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;
  const pendingUnhideStates = childGuard ? states.filter(state => {
    const receipt = state.data[pendingChildRollbackKey];
    return receipt?.version === 1 && receipt.chatId === chatId;
  }) : [];
  const pendingReceipts = pendingUnhideStates.map(state => state.data[pendingChildRollbackKey]);
  if (childGuard) {
    const completedStates = states.filter(state => {
      const completed = state.data[completedChildRollbackKey];
      return completed?.chatKey === chatKey && completed.childChatId === chatId;
    });
    if (completedStates.length > 0) {
      const completionState = completedStates[0];
      const { name, data } = completionState;
      const completed = data[completedChildRollbackKey];
      if (completedStates.length !== 1
        || completed.version !== 1 || completed.parentChatId !== childGuard.parentChatId
        || !Number.isSafeInteger(completed.retainedBoundary) || completed.retainedBoundary < 0
        || completed.retainedBoundary > childBoundary || !isChildRollbackCheckpointUpdate(completed.checkpoint)) {
        throw rollbackBookConflict(name);
      }
      const identity = await verifyChildRollbackChatPrefix(completed, name);
      const assertRetainedChat = () => {
        assertChildIsolation();
        assertChildRollbackChatIdentity(completed.retainedBoundary, identity, name);
      };
      if (pendingReceipts.length > 0) {
        await verifyCompletedChildRollbackPlan(states, pendingReceipts, completionState);
        const cleanupStates = getChildRollbackCleanupStates(states, pendingUnhideStates);
        const cleanedByName = new Map(cleanupStates.map(state => [state.name, state]));
        const verifyStates = states.map(state => cleanedByName.get(state.name) ?? state);
        await saveChildRollbackLorebooks(cleanupStates, childGuard, { verifyStates, assertRetainedChat });
      }
      await childGuard.assertParentIsolation();
      assertRetainedChat();
      recordChildRollbackCompletion(chatId, completed.retainedBoundary, completed.checkpoint);
      refreshMemoryBoundaryUi();
      await refreshPopupContent();
      return;
    }
  }
  const resume = childGuard
    ? await readChildRollbackPlan(states, pendingReceipts, childBoundary, childGuard.parentChatId)
    : null;
  assertChildIsolation?.();
  if (childGuard) {
    childBoundary = resume?.plan.retainedBoundary ?? childBoundary;
    deletion = { start: childBoundary, end: Number.MAX_SAFE_INTEGER, count: 0, isTail: true };
  }
  const retainedChatIdentity = resume ? resume.chatIdentity : initialChildChatIdentity;
  const assertRetainedChildChat = () => {
    assertChildIsolation();
    assertChildRollbackChatIdentity(childBoundary, retainedChatIdentity, copyNames[0]);
  };
  const affectedPreview = states.flatMap(state => {
    const result = collectRollbackMemories(state.data, {
      chatId,
      deletion,
      scope: ROLLBACK_SCOPE_AFFECTED,
    });
    return result.selected.map(item => ({ state, item }));
  });

  let scope = ROLLBACK_SCOPE_AFFECTED;
  if (!deletion.isTail) {
    scope = await chooseMiddleDeletionRollbackScope(deletion, affectedPreview.length);
    if (!scope || getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;
  }

  const selectionsByBook = new Map();
  const ambiguous = [];
  for (const state of states) {
    const result = collectRollbackMemories(state.data, { chatId, deletion, scope });
    selectionsByBook.set(state.name, new Set(result.selected.map(item => item.uid)));
    ambiguous.push(...result.ambiguous.map(item => ({ state, item })));
  }
  if (ambiguous.length > 0) {
    const sample = ambiguous.slice(0, 5).map(({ state, item }) => describeRollbackMemory(item, state.name)).join("; ");
    throw new Error(tr(
      "STMemoryBooks_AutoRollback_Ambiguous",
      "Rollback found Memories without sufficient chat/range metadata: {{entries}}. Repair their STMB_chatId, STMB_start, and STMB_end metadata before retrying.",
      { entries: sample },
    ));
  }

  const linkedIssues = validateAndExpandLinkedRollbackSelections(states, selectionsByBook, chatId);
  if (linkedIssues.length > 0) {
    throw new Error(tr(
      "STMemoryBooks_AutoRollback_LinkedIncomplete",
      "Rollback found incomplete linked Memory copies: {{details}}. Repair the canonical/link metadata before retrying.",
      { details: linkedIssues.slice(0, 5).join("; ") },
    ));
  }

  const selectedCount = Array.from(selectionsByBook.values()).reduce((total, set) => total + set.size, 0);
  const knownCheckpoint = computeRollbackCheckpoint(states, chatId);
  if (!isChildChatRollback && selectedCount === 0 && knownCheckpoint === null && !markers.highestMemoryProcessedManuallySet) {
    throw new Error(translate(
      "No exact Memory entries were found for the processed range. Repair legacy or missing Memory metadata before retrying.",
      "STMemoryBooks_AutoRollback_NoMemories",
    ));
  }

  const consolidationPlans = new Map();
  const consolidationParents = [];
  if (options.autoRollbackDeleteLastMemory) {
    const dependencyIssues = [];
    for (const state of states) {
      if (resume?.applied.has(state.name)) continue;
      const plan = collectConsolidationRollbackPlan(state.data, selectionsByBook.get(state.name));
      consolidationPlans.set(state.name, plan);
      consolidationParents.push(...plan.parents.map(parent => ({ state, parent, plan })));
      dependencyIssues.push(...plan.issues.map(issue => `${state.name}: ${issue.reason} ${issue.uid}`));
    }
    if (dependencyIssues.length > 0) {
      throw new Error(tr(
        "STMemoryBooks_AutoRollback_ConsolidationIncomplete",
        "Rollback found incomplete consolidation dependencies: {{details}}. Repair them before retrying.",
        { details: dependencyIssues.slice(0, 8).join("; ") },
      ));
    }
    const confirmed = await confirmConsolidationRollback(consolidationParents);
    assertChildIsolation?.();
    if (!confirmed
      || getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;
  }

  if (!childGuard) await revalidateMemoryRollbackLorebooks(states);
  assertChildIsolation?.();
  if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;

  const rollbackRanges = states.flatMap(state => Object.entries(state.data?.entries || {})
    .filter(([entryKey, entry]) => isRollbackBaseMemory(entry)
      && selectionsByBook.get(state.name)?.has(String(entry.uid ?? entryKey)))
    .map(([, entry]) => getRangeFromMemoryEntry(entry))
    .filter(Boolean))
    .filter((range, index, all) => all.findIndex(candidate =>
      candidate.start === range.start && candidate.end === range.end) === index);
  if (isChildChatRollback) {
    rollbackRanges.push({ start: childBoundary, end: Number.MAX_SAFE_INTEGER });
    if (resume) rollbackRanges.push(...resume.plan.ranges);
  }
  const deletedUnhideRanges = !isChildChatRollback && options.autoRollbackDeleteLastMemory
    ? getDeletedMessageRollbackUnhideRanges(rollbackRanges, deletion, chat.length) : [];
  const deletedUnhideFingerprint = deletedUnhideRanges.length > 0
    ? await fingerprintRollbackChatPrefix(chat, deletedUnhideRanges.at(-1).end) : null;
  if (deletedUnhideRanges.length > 0 && !deletedUnhideFingerprint) {
    throw new Error("STMemoryBooks: Could not identify retained messages for rollback.");
  }
  let restoredSidePrompts = 0;
  let skippedChangedSidePrompts = 0;
  let legacySidePrompts = 0;
  if (options.autoRollbackRestorePreviousSidePrompts) {
    for (const state of states) {
      if (resume?.applied.has(state.name)) continue;
      const plan = planSidePromptRestorations(state.data, { chatId, rollbackRanges });
      legacySidePrompts += plan.legacy.length;
      for (const item of plan.restorable) {
        const result = applySidePromptRestoration(state.data, item);
        if (result.changed) restoredSidePrompts++;
        else if (result.reason === "entry-changed") skippedChangedSidePrompts++;
      }
    }
    for (const state of states) {
      if (!resume?.applied.has(state.name)) reconcileSidePromptHistoryStates(state.data);
    }
  }

  const affectedOnlyMiddle = !deletion.isTail && scope === ROLLBACK_SCOPE_AFFECTED;
  for (const state of states) {
    if (resume?.applied.has(state.name)) continue;
    applyLorebookRollback(state.data, {
      selectedMemoryUids: options.autoRollbackDeleteLastMemory
        ? selectionsByBook.get(state.name)
        : new Set(),
      consolidationPlan: options.autoRollbackDeleteLastMemory
        ? consolidationPlans.get(state.name)
        : null,
      deletion,
      chatId,
      reindexLaterEntries: affectedOnlyMiddle,
    });
  }

  let changedStates = states.filter(state =>
    getLorebookDataFingerprint(state.data) !== state.originalFingerprint);
  let childSaveChecks;
  let checkpointUpdate = null;
  if (childGuard) {
    const { ordered, dependentsByBook, canonicalsByBook, issues } = orderLinkedRollbackWrites(states, changedStates);
    if (issues.length > 0) throw new Error(issues.join("; "));
    changedStates = ordered;
    childSaveChecks = { dependentsByBook, canonicalsByBook, verifyStates: states, assertRetainedChat: assertRetainedChildChat };
    if (resume && Object.hasOwn(resume.plan, "checkpoint")) {
      checkpointUpdate = resume.plan.checkpoint;
    } else if (options.autoRollbackUpdateLastProcessed && !childCheckpointOrigin.manuallySet) {
      const { before, revision } = childCheckpointOrigin;
      const after = computeRollbackCheckpoint(states, chatId, selectionsByBook);
      if (before !== after) checkpointUpdate = { before, after, revision };
      if (!isChildRollbackCheckpointUpdate(checkpointUpdate)) throw rollbackBookConflict(copyNames[0]);
    }
  }
  const unhideRanges = childGuard ? getChildRollbackUnhideRanges(
    resume?.plan.ranges ?? [
      ...pendingReceipts.flatMap(receipt => receipt.ranges || []),
      ...(options.autoRollbackDeleteLastMemory ? rollbackRanges : []),
    ],
    childBoundary,
  ) : [];
  // A plan travels with each changed book, even if no messages need unhiding.
  // On reopen it permits only the exact before/after content already planned.
  let rollbackPlan = null;
  if (childGuard && (resume || changedStates.length > 0)) {
    assertRetainedChildChat();
    rollbackPlan = resume?.plan ?? {
      retainedBoundary: childBoundary,
      parentChatId: childGuard.parentChatId,
      ranges: unhideRanges,
      checkpoint: checkpointUpdate,
      chatPrefix: childBoundary > 0
        ? await fingerprintRollbackChatPrefix(chat, childBoundary - 1, { childPlan: true }) : null,
      books: await Promise.all(states.map(async state => ({
        name: state.name,
        before: await fingerprintChildRollbackBook(state.originalData, pendingChildRollbackKey),
        after: await fingerprintChildRollbackBook(state.data, pendingChildRollbackKey),
      }))),
    };
    if (childBoundary > 0 && !rollbackPlan.chatPrefix) throw rollbackBookConflict(states[0].name);
    if (resume) {
      for (const state of states) {
        const expected = resume.books.get(state.name).after;
        const fingerprint = await fingerprintChildRollbackBook(state.data, pendingChildRollbackKey, expected);
        if (!fingerprint || fingerprint !== expected) {
          throw rollbackBookConflict(state.name);
        }
      }
    }
    assertRetainedChildChat();
    for (const state of changedStates) {
      state.data[pendingChildRollbackKey] = { version: 1, chatId, ranges: unhideRanges, rollbackPlan };
      if (!pendingUnhideStates.includes(state)) pendingUnhideStates.push(state);
    }
  }
  if (deletedUnhideRanges.length > 0) {
    const record = { version: 1, chatId, ranges: deletedUnhideRanges,
      prefixEnd: deletedUnhideRanges.at(-1).end, fingerprint: deletedUnhideFingerprint };
    for (const state of changedStates) state.data[pendingDeletedUnhideKey] = record;
  }
  if (childGuard) await saveChildRollbackLorebooks(changedStates, childGuard, childSaveChecks);
  else await saveMemoryRollbackLorebooks(changedStates);
  if (childGuard) assertRetainedChildChat();
  if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;

  // Match the saved rollback before unhide replay can fail or switch chats.
  if (childGuard) {
    if (applyChildRollbackCheckpoint(checkpointUpdate)) saveMetadataForCurrentContext();
  } else if (options.autoRollbackUpdateLastProcessed) {
    invalidatePendingProgress();
    const checkpoint = computeRollbackCheckpoint(states, chatId, selectionsByBook);
    if (checkpoint === null) delete markers.highestMemoryProcessed;
    else markers.highestMemoryProcessed = checkpoint;
    delete markers.highestMemoryProcessedManuallySet;
    saveMetadataForCurrentContext();
  }

  if (deletedUnhideRanges.length > 0) {
    await replayDeletedMessageRollbackUnhide(changedStates, chatKey, chatId);
    if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;
  }

  for (const range of unhideRanges) {
    assertRetainedChildChat();
    await executeSlashCommands(`/unhide ${range.start}-${range.end}`);
    assertRetainedChildChat();
    if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;
  }
  // Replay the whole receipt after interruption: /unhide is idempotent. Only
  // discard receipts once every range has run in the intended chat.
  if (pendingUnhideStates.length > 0) {
    const chatPrefix = childBoundary > 0
      ? await fingerprintRollbackChatPrefix(chat, childBoundary - 1, { childPlan: true }) : null;
    const planFingerprint = rollbackPlan ? await fingerprintChildRollbackPlan(rollbackPlan) : null;
    assertRetainedChildChat();
    const cleanupStates = getChildRollbackCleanupStates(states, pendingUnhideStates);
    // Keep the checkpoint intent in the last cleanup write so a later open
    // can finish saving chat metadata without repeating any book or chat work.
    cleanupStates.at(-1).data[completedChildRollbackKey] = {
      version: 1, chatKey, childChatId: chatId, parentChatId: childGuard.parentChatId,
      retainedBoundary: childBoundary, chatPrefix, checkpoint: checkpointUpdate, planFingerprint,
    };
    await saveChildRollbackLorebooks(cleanupStates, childGuard, { assertRetainedChat: assertRetainedChildChat });
    assertRetainedChildChat();
    if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId) return;
  }

  if (options.refreshEditor) {
    for (const state of changedStates) {
      try {
        await Promise.resolve(reloadEditor(state.name));
      } catch (error) {
        console.warn(`STMemoryBooks: rollback saved ${state.name}, but its editor did not refresh:`, error);
      }
    }
  }
  if (isChildChatRollback) {
    await childGuard.assertParentIsolation();
    assertRetainedChildChat();
    recordChildRollbackCompletion(chatId, childBoundary, checkpointUpdate);
  }
  eventSource.emit(MEMORY_TIER_CACHE_REFRESH_EVENT);
  refreshMemoryBoundaryUi();
  await refreshPopupContent();

  if (legacySidePrompts > 0) {
    toastr.warning(translate(
      "Legacy Side Prompt snapshots cannot be rolled back and were skipped.",
      "STMemoryBooks_AutoRollback_LegacySidePrompts",
    ), "STMemoryBooks");
  }
  if (skippedChangedSidePrompts > 0) {
    toastr.warning(translate(
      "Some Side Prompts changed after Memory creation and were left unchanged.",
      "STMemoryBooks_AutoRollback_ChangedSidePrompts",
    ), "STMemoryBooks");
  }
  if (rollbackRanges.length > 1 && restoredSidePrompts > 0) {
    toastr.warning(translate(
      "Only the latest available before-state was restored for each Side Prompt; older rolled-back information may remain.",
      "STMemoryBooks_AutoRollback_MultipleSidePrompts",
    ), "STMemoryBooks");
  }
  toastr.success(tr(
    "STMemoryBooks_AutoRollback_Complete",
    "Memory rollback completed for {{count}} Memory entry or entries.",
    { count: selectedCount },
  ), "STMemoryBooks");
}

async function executeChildChatAutoRollback({ chatId, boundary }) {
  const settings = initializeSettings();
  if (settings.moduleSettings?.autoRollbackEnabled !== true
    || settings.moduleSettings?.autoRollbackApplyToBranches !== true) return;
  const metadata = chat_metadata;
  if (hasCompletedChildRollback(metadata, chatId)) return;
  const parentChatId = String(metadata?.main_chat || "").trim();
  const chatKey = getStmbChatKey();
  const copyNames = getVerifiedChildRollbackNames(settings, chatId);
  if (!copyNames || !parentChatId || parentChatId === chatId || getMemoryRollbackChatId() !== chatId
    || !Number.isInteger(boundary) || boundary < 0) {
    warnChildRollbackIsolation(chatKey);
    return;
  }

  const runKey = JSON.stringify([chatKey, chatId, boundary]);
  if (childMemoryRollbackInFlight.has(runKey)) return;
  childMemoryRollbackInFlight.add(runKey);
  const copySignature = JSON.stringify(copyNames);
  const childRollback = {
    copyNames,
    parentChatId,
    writeAttempted: false,
    assertIsolation() {
      if (getStmbChatKey() !== chatKey || getMemoryRollbackChatId() !== chatId || chat_metadata !== metadata
        || String(chat_metadata?.main_chat || "").trim() !== parentChatId) throw childRollbackIsolationError();
      const liveSettings = initializeSettings();
      if (liveSettings.moduleSettings?.autoRollbackEnabled !== true
        || liveSettings.moduleSettings?.autoRollbackApplyToBranches !== true
        || liveSettings.moduleSettings?.copyMemoryBooksOnBranch === false
        || JSON.stringify(getVerifiedChildRollbackNames(liveSettings, chatId)) !== copySignature) {
        throw childRollbackIsolationError();
      }
    },
    async assertParentIsolation() {
      this.assertIsolation();
      const separate = await getBranchLorebookController().verifyParentIsolation(parentChatId, copyNames);
      this.assertIsolation();
      if (!separate) throw childRollbackIsolationError();
    },
  };
  const previous = memoryRollbackChains.get(chatKey) || Promise.resolve();
  const current = previous.catch(() => {}).then(() => executeMemoryAutoRollback({
    chatKey,
    chatId,
    childBoundary: boundary,
    childRollback,
  }));
  memoryRollbackChains.set(chatKey, current);
  try {
    await current;
    childRollbackIsolationWarnings.delete(JSON.stringify([chatKey, false]));
    childRollbackIsolationWarnings.delete(JSON.stringify([chatKey, true]));
  } catch (error) {
    if (error?.code === "STMB_CHILD_ROLLBACK_ISOLATION") {
      if (error.cause) console.error("STMemoryBooks: Branch/checkpoint rollback recovery lost isolation after a save error:", error);
      warnChildRollbackIsolation(chatKey, childRollback.writeAttempted);
      return;
    }
    console.error("STMemoryBooks: Branch/checkpoint auto-rollback failed:", error);
    toastr.error(error?.message || String(error), translate("Memory rollback failed", "STMemoryBooks_AutoRollback_Failed"), {
      timeOut: 0,
      extendedTimeOut: 0,
    });
  } finally {
    childMemoryRollbackInFlight.delete(runKey);
    if (memoryRollbackChains.get(chatKey) === current) memoryRollbackChains.delete(chatKey);
  }
}

function queueMemoryAutoRollback({ chatKey, chatId, deletion }) {
  const previous = memoryRollbackChains.get(chatKey) || Promise.resolve();
  const current = previous.catch(() => {}).then(() =>
    executeMemoryAutoRollback({ chatKey, chatId, deletion }));
  memoryRollbackChains.set(chatKey, current);
  current.catch(error => {
    console.error("STMemoryBooks: Memory auto-rollback failed:", error);
    toastr.error(error?.message || String(error), translate("Memory rollback failed", "STMemoryBooks_AutoRollback_Failed"), {
      timeOut: 0,
      extendedTimeOut: 0,
    });
  }).finally(() => {
    if (memoryRollbackChains.get(chatKey) === current) memoryRollbackChains.delete(chatKey);
  });
}

/**
 * Setup event listeners
 */
function setupEventListeners() {
  $(document).on("click", SELECTORS.menuItem, showSettingsPopup);
  $(document).on("click", ".stmb-regenerate-entry", function (event) {
    event.preventDefault();
    event.stopPropagation();
    void handleLorebookEntryRegeneration(this);
  });

  getBranchLorebookController().initialize();
  eventSource.on(event_types.CHAT_CHANGED, handleChatChanged);
  eventSource.on(MEMORY_TIER_CACHE_REFRESH_EVENT, refreshMemoryTierMacroCache);
  eventSource.on(event_types.WORLDINFO_UPDATED, (name, data) => {
    updateMemoryTierMacroCache(name, data);
    scheduleLorebookRegenerationActionsRefresh();
    populateInlineButtons();
  });
  eventSource.on(event_types.CHARACTER_RENAMED, (oldAvatar, newAvatar) => {
    const settings = initializeSettings();
    const renamedCharacter = characters?.find(character => character?.avatar === newAvatar);
    if (moveCharacterMemoryBookLock(
      settings.characterMemoryBookLocks,
      oldAvatar,
      newAvatar,
      renamedCharacter?.name,
    )) {
      saveSettingsDebounced();
      populateInlineButtons();
    }
  });
  eventSource.on(event_types.CHARACTER_EDITED, (payload) => {
    const character = payload?.detail?.character || payload?.character;
    if (!character?.avatar) return;
    const settings = initializeSettings();
    if (refreshCharacterMemoryBookLockName(
      settings.characterMemoryBookLocks,
      character.avatar,
      character.name,
    )) {
      saveSettingsDebounced();
      populateInlineButtons();
    }
  });
  eventSource.on(event_types.CHARACTER_DELETED, (payload) => {
    const character = payload?.detail?.character || payload?.character;
    if (!character?.avatar) return;
    const settings = initializeSettings();
    if (removeCharacterMemoryBookLock(
      settings.characterMemoryBookLocks,
      character.avatar,
    )) {
      saveSettingsDebounced();
      populateInlineButtons();
    }
  });
  eventSource.on(event_types.MESSAGE_DELETED, (deletedId) => {
    const settings = initializeSettings();
    const chatKey = getStmbChatKey();
    const deletion = memoryRollbackDeletionTracker.detect(chatKey, chat) || {
      start: Number(deletedId),
      end: Number(deletedId),
      count: 1,
      previousLength: chat.length + 1,
      currentLength: chat.length,
      isTail: Number(deletedId) === chat.length,
    };
    handleMessageDeletion(deletion, settings);
    refreshMemoryBoundaryUi();
    if (deletion.isTail) restoreNarratorCastFromTimeline();
    else refreshNarratorCastDrawer();
    if (settings.moduleSettings?.autoRollbackEnabled) {
      queueMemoryAutoRollback({
        chatKey,
        chatId: getMemoryRollbackChatId(),
        deletion,
      });
    }
  });
  eventSource.on(event_types.MESSAGE_SENT, (messageId) => {
    memoryRollbackDeletionTracker.snapshot(getStmbChatKey(), chat);
    if (!getCurrentMemoryBooksContext().isNarratorMode) return;
    const message = chat?.[messageId];
    if (!message) return;
    stampNarratorCast(message, getCurrentNarratorConfig().activeCastIds);
    saveChatDebounced();
  });
  eventSource.on(event_types.MESSAGE_RECEIVED, (messageId, type) => {
    memoryRollbackDeletionTracker.snapshot(getStmbChatKey(), chat);
    const generation = narratorResponseGeneration.receive({
      messageId, type, chatKey: getStmbChatKey(), chat,
      narratorMode: getCurrentMemoryBooksContext().isNarratorMode,
      processor: streamingProcessor,
    });
    if (!generation) return;
    const message = chat?.[messageId];
    stampNarratorCast(message, generation.castIds, { merge: generation.merge });
    saveChatDebounced();
  });
  eventSource.on(event_types.MESSAGE_RECEIVED, handleMessageReceived);
  eventSource.on(event_types.MESSAGE_EDITED, () => {
    memoryRollbackDeletionTracker.snapshot(getStmbChatKey(), chat);
  });
  eventSource.on(event_types.MESSAGE_SWIPED, (messageId) => {
    memoryRollbackDeletionTracker.snapshot(getStmbChatKey(), chat);
    restoreNarratorCastFromTimeline(messageId);
  });

  // Track dry-run state for generation events
  eventSource.on(event_types.GENERATION_STARTED, (type, options, dryRun) => {
    isDryRun = dryRun || false;
    // Clear any prior persistent failure toast and error when a new generation starts
    try {
      if (lastFailureToast) {
        toastr.clear(lastFailureToast);
      }
    } catch (e) {
      /* noop */
    }
    lastFailureToast = null;
    lastFailedAIError = null;
    lastFailedAIContext = null;
    const context = getCurrentMemoryBooksContext();
    narratorGenerationSnapshot = context.isNarratorMode
      ? [...getCurrentNarratorConfig().activeCastIds]
      : null;
    narratorResponseGeneration.start({
      castIds: narratorGenerationSnapshot || [], type, chatKey: getStmbChatKey(), chat,
      dryRun, narratorMode: context.isNarratorMode,
    });
    manualGroupGenerationSnapshot =
      context.isGroupChat && !isCharacterAwarenessDisabled({}, context) && initializeSettings()?.moduleSettings?.manualModeEnabled
        ? createManualGroupLorebookBindingSnapshot()
        : null;
  });

  const clearGenerationLorebookSnapshots = () => {
    narratorGenerationSnapshot = null;
    manualGroupGenerationSnapshot = null;
  };
  eventSource.on(event_types.GENERATION_ENDED, () => {
    narratorResponseGeneration.end({ processor: streamingProcessor, chat });
    clearGenerationLorebookSnapshots();
  });
  eventSource.on(event_types.GENERATION_STOPPED, () => {
    narratorResponseGeneration.clear();
    clearGenerationLorebookSnapshots();
  });

  eventSource.on(event_types.WORLDINFO_ENTRIES_LOADED, async ({ globalLore, characterLore, chatLore, personaLore }) => {
    const arrays = [globalLore, characterLore, chatLore, personaLore].filter(Array.isArray);
    const existingKeys = new Set(arrays.flatMap(entries => entries.map(entry => `${entry?.world}.${entry?.uid}`)));

    if (narratorGenerationSnapshot && getCurrentMemoryBooksContext().isNarratorMode) {
      const config = getCurrentNarratorConfig();
      const members = config.members.filter(member => !member.retired && narratorGenerationSnapshot.includes(member.id));
      for (const member of members) {
        const data = await loadWorldInfo(member.lorebookName);
        if (!data?.entries) continue;
        mergeNarratorLorebookEntries(characterLore, data, member.lorebookName, existingKeys);
      }
      return;
    }

    if (manualGroupGenerationSnapshot && getCurrentMemoryBooksContext().isGroupChat) {
      const speakingAvatar = String(characters?.[this_chid]?.avatar || "").trim();
      const lorebookName = getManualGroupSpeakerLorebook(
        manualGroupGenerationSnapshot,
        speakingAvatar,
      );
      if (!lorebookName) return;
      const data = await loadWorldInfo(lorebookName);
      if (!data?.entries) return;
      mergeNarratorLorebookEntries(characterLore, data, lorebookName, existingKeys);
    }
  });

  window.addEventListener("resize", () => {
    applyNarratorDrawerPosition();
  });

  // Model settings change handlers
  const modelSelectors = Object.values(SELECTORS)
    .filter(
      (selector) => selector.includes("model_") || selector.includes("temp_"),
    )
    .join(", ");

  eventSource.on(event_types.GENERATE_AFTER_DATA, (generate_data) => {
    if (isDryRun) {
      return; // Skip all processing during dry-run
    }
    if (isProcessingMemory && currentProfile) {
      const conn =
        currentProfile.effectiveConnection || currentProfile.connection || {};
      const apiToSource = {
        openai: "openai",
        claude: "claude",
        openrouter: "openrouter",
        ai21: "ai21",
        makersuite: "makersuite",
        google: "makersuite",
        vertexai: "vertexai",
        mistralai: "mistralai",
        custom: "custom",
        cohere: "cohere",
        perplexity: "perplexity",
        groq: "groq",
        chutes: "chutes",
        nanogpt: "nanogpt",
        deepseek: "deepseek",
        electronhub: "electronhub",
        aimlapi: "aimlapi",
        xai: "xai",
        pollinations: "pollinations",
        moonshot: "moonshot",
        fireworks: "fireworks",
        cometapi: "cometapi",
        azure_openai: "azure_openai",
        zai: "zai",
        siliconflow: "siliconflow",
      };
      const src = apiToSource[conn.api] || "openai";

      // Force source/model/temp
      generate_data.chat_completion_source = src;

      // Disable thinking mode for memory generation
      generate_data.include_reasoning = false;

      if (conn.model) {
        generate_data.model = conn.model;
      }
      if (typeof conn.temperature === "number") {
        generate_data.temperature = conn.temperature;
      }
    }
  });

  window.addEventListener("beforeunload", cleanupChatObserver);
  window.addEventListener("beforeunload", cleanupLorebookRegenerationObserver);
  window.addEventListener("resize", refreshMemoryBoundaryButton);
}

/**
 * Show a popup with details for a failed AI response, including raw response and provider body if available.
 */
async function applyManualFixedJson(correctedRaw) {
  const reminderChatKey = getStmbChatKey();
  if (isProcessingMemory) {
    toastr.warning(
      translate(
        "Memory generation is already in progress.",
        "STMemoryBooks_ManualFix_InProgress",
      ),
      "STMemoryBooks",
    );
    return;
  }

  const stmbTask = createStmbInFlightTask("MemoryManualRepair");
  const runEpoch = stmbTask.epoch;
  try {
    // Set processing flag IMMEDIATELY after validation to prevent race conditions.
    // NOTE: placing the assignment *inside* the try ensures the matching `finally` clears the flag
    // even if an error/exception occurs before the try body completes. The trade-off is a very
    // small window between the initial guard and this assignment where a race could occur.
    isProcessingMemory = true;
    const context = lastFailedAIContext; 
    if (
      !context?.compiledScene ||
      !context?.profileSettings ||
      !context?.lorebookValidation?.valid
    ) {
      toastr.error(
        translate(
          "Missing failure context; cannot apply corrected JSON.",
          "STMemoryBooks_ManualFix_NoContext",
        ),
        "STMemoryBooks",
      );
      return;
    }
    throwIfStmbStopped(runEpoch);
    if (
      !context?.sceneData ||
      context.sceneData.sceneEnd === undefined ||
      context.sceneData.sceneStart === undefined
    ) {
      toastr.error(
        translate(
          "Missing scene range; cannot apply corrected JSON.",
          "STMemoryBooks_ManualFix_NoSceneRange",
        ),
        "STMemoryBooks",
      );
      return;
    }

    const trimmedRaw = String(correctedRaw || "").trim();
    if (!trimmedRaw) {
      toastr.error(
        translate(
          "Corrected JSON is empty.",
          "STMemoryBooks_ManualFix_EmptyJson",
        ),
        "STMemoryBooks",
      );
      return;
    }

    let jsonResult;
    try {
      jsonResult = parseAIJsonResponse(trimmedRaw);
    } catch (error) {
      const msg = error?.message || "Failed to parse corrected JSON.";
      const code = error?.code ? ` [${error.code}]` : "";
      toastr.error(
        __st_t_tag`Corrected JSON is still invalid${code}: ${msg}`,
        "STMemoryBooks",
      );
      return;
    }

    if (!jsonResult.content && !jsonResult.summary && !jsonResult.memory_content) {
      toastr.error(
        translate(
          "Corrected JSON is missing content.",
          "STMemoryBooks_ManualFix_MissingContent",
        ),
        "STMemoryBooks",
      );
      return;
    }
    if (!jsonResult.title) {
      toastr.error(
        translate(
          "Corrected JSON is missing title.",
          "STMemoryBooks_ManualFix_MissingTitle",
        ),
        "STMemoryBooks",
      );
      return;
    }
    if (!Array.isArray(jsonResult.keywords)) {
      toastr.error(
        translate(
          "Corrected JSON is missing keywords array.",
          "STMemoryBooks_ManualFix_MissingKeywords",
        ),
        "STMemoryBooks",
      );
      return;
    }

    const compiledScene = context.compiledScene;
    const profile = context.profileSettings;
    const cleanContent = (
      jsonResult.content ||
      jsonResult.summary ||
      jsonResult.memory_content ||
      ""
    ).trim();
    const cleanTitle = (jsonResult.title || "Memory").trim();
    const cleanKeywords = Array.isArray(jsonResult.keywords)
      ? jsonResult.keywords.filter((k) => k && typeof k === "string" && k.trim() !== "")
      : [];
    const resolvedSceneStats = context.sceneStats || null;
    const sceneRange =
      context.sceneRange ||
      `${compiledScene.metadata.sceneStart}-${compiledScene.metadata.sceneEnd}`;
    const memoryResult = {
      content: cleanContent,
      extractedTitle: cleanTitle,
      metadata: {
        sceneRange,
        messageCount: compiledScene.metadata?.messageCount,
        characterName: compiledScene.metadata?.characterName,
        groupName: compiledScene.metadata?.groupName,
        userName: compiledScene.metadata?.userName,
        chatId: compiledScene.metadata?.chatId,
        groupChatPolicy: compiledScene.metadata?.groupChatPolicy,
        characterFilterNames: Array.isArray(compiledScene.metadata?.characterFilterNames)
          ? [...compiledScene.metadata.characterFilterNames]
          : undefined,
        presentCharacterNames: Array.isArray(compiledScene.metadata?.presentCharacterNames)
          ? [...compiledScene.metadata.presentCharacterNames]
          : undefined,
        narratorParticipantIds: Array.isArray(compiledScene.metadata?.narratorParticipantIds)
          ? [...compiledScene.metadata.narratorParticipantIds]
          : undefined,
        createdAt: new Date().toISOString(),
        profileUsed: profile.name,
        presetUsed: profile.preset || "custom",
        tokenUsage: resolvedSceneStats
          ? { estimatedTokens: resolvedSceneStats.estimatedTokens }
          : undefined,
        generationMethod: "manual-json-repair",
        version: "2.0",
      },
      suggestedKeys: cleanKeywords,
      titleFormat: profile.titleFormat || DEFAULT_TITLE_FORMAT,
      lorebookSettings: {
        constVectMode: profile.constVectMode,
        position: profile.position,
        orderMode: profile.orderMode,
        orderValue: profile.orderValue,
        preventRecursion: profile.preventRecursion,
        delayUntilRecursion: profile.delayUntilRecursion,
        outletName:
          Number(profile.position) === 7 ? profile.outletName || "" : undefined,
      },
      lorebook: {
        content: cleanContent,
        comment: `Auto-generated memory from messages ${sceneRange}. Profile: ${profile.name}.`,
        key: cleanKeywords || [],
        keysecondary: [],
        selective: true,
        constant: false,
        order: 100,
        position: "before_char",
        disable: false,
        addMemo: true,
        excludeRecursion: false,
        delayUntilRecursion: true,
        probability: 100,
        useProbability: false,
      },
    };

    throwIfStmbStopped(runEpoch);
    const settings = context.settings || initializeSettings();
    const saveContext = {
      ...(context.memoryBooksContext || getCurrentMemoryBooksContext()),
      manualGroupLorebookBindings: context.manualGroupLorebookBindings || null,
    };
    const manualGroupLorebooks =
      await validateMultiCharacterLorebookBindingsForMemory(settings, saveContext);
    if (!manualGroupLorebooks.valid) {
      throw new Error(manualGroupLorebooks.error);
    }
    const shouldWriteManualGroupLorebooks = shouldWriteMultiCharacterLorebooks(settings, saveContext);
    const automaticGroupAddOptions = shouldWriteManualGroupLorebooks
      ? {}
      : getAutomaticGroupMemoryAddOptions(memoryResult, compiledScene, saveContext);
    const addResult =
      shouldWriteManualGroupLorebooks
        ? await addMemoryToManualGroupLorebooks(
            memoryResult,
            context.lorebookValidation,
            getMultiCharacterWriteOptions(manualGroupLorebooks, memoryResult, saveContext, {
              copyTargets: getMultiCharacterCopyTargets(memoryResult, manualGroupLorebooks, saveContext),
            }),
          )
        : await addMemoryToLorebook(
            memoryResult,
            context.lorebookValidation,
            automaticGroupAddOptions,
          );
    throwIfStmbStopped(runEpoch);

    if (!addResult.success) {
      throw new Error(addResult.error || "Failed to add memory to lorebook");
    }

    try {
      const connDbg = profile.effectiveConnection || profile.connection || {};
      console.debug("STMemoryBooks: Passing profile to runAfterMemory", {
        api: connDbg.api,
        model: connDbg.model,
        temperature: connDbg.temperature,
      });
      await runAfterMemory(compiledScene, profile, {
        chatRef: context.chatRef || null,
        chatKey: context.chatKey || null,
        sceneContext: context.memoryBooksContext || saveContext,
        sceneMarkers: context.sceneMarkers || {},
        settings,
      });
    } catch (e) {
      console.warn("STMemoryBooks: runAfterMemory failed:", e);
    }
    try {
      await runClipReviewAfterMemory(compiledScene, profile, {
        lorebookNames: getMemoryWriteResultLorebookNames(addResult, context.lorebookValidation?.name),
      });
    } catch (e) {
      console.warn("STMemoryBooks: Memory Assistance after memory failed:", e);
    }
    throwIfStmbStopped(runEpoch);

    try {
      const stmbData = getSceneMarkers() || {};
      stmbData.highestMemoryProcessed = context.sceneData.sceneEnd;
      delete stmbData.highestMemoryProcessedManuallySet;
      saveMetadataForCurrentContext();
      refreshMemoryBoundaryUi();
    } catch (e) {
      console.warn(
        "STMemoryBooks: Failed to update highestMemoryProcessed baseline:",
        e,
      );
    }

    clearAutoSummaryState();

    const contextMsg =
      context.memoryFetchResult?.actualCount > 0
        ? ` (with ${context.memoryFetchResult.actualCount} context ${context.memoryFetchResult.actualCount === 1 ? "memory" : "memories"})`
        : "";

    toastr.clear();
    lastFailureToast = null;
    lastFailedAIError = null;
    lastFailedAIContext = null;
    toastr.success(
      __st_t_tag`Memory "${addResult.entryTitle}" created successfully${contextMsg}!`,
      "STMemoryBooks",
    );
  
  } catch (error) {
    if (isStmbStopError(error)) {
      return;
    }
    console.error("STMemoryBooks: Manual JSON repair failed:", error);
    toastr.error(
      __st_t_tag`Failed to create memory from corrected JSON: ${error.message}`,
      "STMemoryBooks",
    );
  } finally {
    stmbTask.finish();
    // ALWAYS reset the flag, no matter how we exit.
    // This clears the `isProcessingMemory` flag set inside the try block above.
    isProcessingMemory = false;
    if (getStmbChatKey() === reminderChatKey) getMemoryReminderController().check({ notify: true });
  }
}

async function applyManualFixedSummaryJson(correctedRaw) {
  if (isProcessingArc) {
    toastr.warning(
      translate(
        "Summary consolidation is already in progress.",
        "STMemoryBooks_ArcManualFix_InProgress",
      ),
      "STMemoryBooks",
    );
    return;
  }

  try {
    isProcessingArc = true;
    const context = lastFailedArcContext;
    if (
      !context?.lorebookName ||
      !context?.lorebookData ||
      !Array.isArray(context?.selectedEntries) ||
      !context?.options
    ) {
      toastr.error(
        translate(
          "Missing failure context; cannot apply corrected summary JSON.",
          "STMemoryBooks_ArcManualFix_NoContext",
        ),
        "STMemoryBooks",
      );
      return;
    }

    const trimmedRaw = String(correctedRaw || "").trim();
    if (!trimmedRaw) {
      toastr.error(
        translate(
          "Corrected JSON is empty.",
          "STMemoryBooks_ArcManualFix_EmptyJson",
        ),
        "STMemoryBooks",
      );
      return;
    }

    let parsed;
    try {
      parsed = parseSummaryJsonResponse(trimmedRaw);
    } catch (error) {
      const msg = error?.message || "Failed to parse corrected summary JSON.";
      const code = error?.code ? ` [${error.code}]` : "";
      toastr.error(
        __st_t_tag`Corrected summary JSON is still invalid${code}: ${msg}`,
        "STMemoryBooks",
      );
      return;
    }

    const summaries = Array.isArray(parsed?.summaries) ? parsed.summaries : [];
    if (summaries.length === 0) {
      toastr.error(
        translate(
          "Corrected JSON is missing summaries.",
          "STMemoryBooks_ArcManualFix_MissingArcs",
        ),
        "STMemoryBooks",
      );
      return;
    }

    const hasAnyMemberIds = summaries.some(
      (a) => Array.isArray(a?.member_ids) && a.member_ids.length > 0,
    );
    if (summaries.length > 1 && !hasAnyMemberIds) {
      toastr.error(
        translate(
          "Multiple summaries require member_ids to avoid ambiguous assignment. Add member_ids or reduce to one summary.",
          "STMemoryBooks_ArcManualFix_MultiArcNeedsMemberIds",
        ),
        "STMemoryBooks",
      );
      return;
    }

    const selectedEntries = context.selectedEntries;
    const selectedUids = selectedEntries
      .map((e) => String(e?.uid))
      .filter(Boolean);

    const idResolver = new Map();
    selectedUids.forEach((uid, idx) => {
      idResolver.set(uid, uid);
      const seq = String(idx + 1).padStart(3, "0");
      idResolver.set(seq, uid);
      idResolver.set(String(idx + 1), uid);
    });
    const resolveId = (raw) => idResolver.get(String(raw).trim());

    const unassignedIds = new Set();
    const unassigned = Array.isArray(parsed?.unassigned_items)
      ? parsed.unassigned_items
      : [];
    unassigned.forEach((u) => {
      const rid = resolveId(u?.id);
      if (rid) unassignedIds.add(rid);
    });
    const assignedIds = selectedUids.filter((id) => !unassignedIds.has(id));

    const summaryCandidates = summaries.map((a) => {
      const title = String(a?.title || "").trim();
      const summary = String(a?.summary || "").trim();
      let keywords = Array.isArray(a?.keywords) ? a.keywords : [];
      keywords = keywords
        .filter((k) => typeof k === "string" && k.trim())
        .map((k) => k.trim());

      let memberIds = null;
      if (Array.isArray(a?.member_ids)) {
        memberIds = a.member_ids
          .map(resolveId)
          .filter((id) => id !== undefined);
      }
      if (!memberIds || memberIds.length === 0) {
        memberIds = assignedIds;
      }
      memberIds = Array.from(new Set(memberIds)).filter(Boolean);

      return { title, summary, keywords, memberIds };
    });

    const arcOrderFallback = initializeSettings();
    const fallbackMode = String(
      arcOrderFallback?.moduleSettings?.summaryOrderMode || "auto",
    ).toLowerCase();
    const fallbackOrderMode =
      fallbackMode === "manual" || fallbackMode === "reverse"
        ? fallbackMode
        : "auto";
    const fallbackOrderValue = clampInt(
      Number.isFinite(Number(arcOrderFallback?.moduleSettings?.summaryOrderValue))
        ? Math.trunc(Number(arcOrderFallback.moduleSettings.summaryOrderValue))
        : 100,
      0,
      9999,
    );
    const fallbackReverseStart = clampInt(
      Number.isFinite(Number(arcOrderFallback?.moduleSettings?.summaryReverseStart))
        ? Math.trunc(Number(arcOrderFallback.moduleSettings.summaryReverseStart))
        : 9999,
      100,
      9999,
    );
    const fallbackSummaryEntrySettings = normalizeLorebookEntrySettings(
      context?.summaryEntrySettings ||
        arcOrderFallback?.moduleSettings?.summaryEntrySettings ||
        {
          orderMode: fallbackOrderMode,
          orderValue: fallbackOrderValue,
          reverseStart: fallbackReverseStart,
        },
      {
        ...DEFAULT_LOREBOOK_ENTRY_SETTINGS,
        orderMode: fallbackOrderMode,
        orderValue: fallbackOrderValue,
        reverseStart: fallbackReverseStart,
      },
    );

    const targetTier = clampInt(Number(context?.targetTier ?? 1), 1, 6);
    const targetLabel = getSummaryTierLabel(targetTier);
    const res = await withStmbWriteLane({ type: "lorebook", name: context.lorebookName }, () => commitSummaryEntries({
      profileOrConnection: context.profileSettings || null,
      lorebookName: context.lorebookName,
      lorebookData: context.lorebookData,
      summaryCandidates,
      targetTier,
      disableOriginals: !!context.disableOriginals,
      summaryEntrySettings: fallbackSummaryEntrySettings,
      orderMode: context.summaryOrderMode || fallbackOrderMode,
      orderValue:
        context.summaryOrderValue !== undefined && context.summaryOrderValue !== null
          ? clampInt(Number(context.summaryOrderValue), 0, 9999)
          : fallbackOrderValue,
      reverseStart:
        context.summaryReverseStart !== undefined && context.summaryReverseStart !== null
          ? clampInt(Number(context.summaryReverseStart), 100, 9999)
          : fallbackReverseStart,
      entryMetadata: context.entryMetadata,
      applyCharacterFilters: context.applyCharacterFilters,
    }));

    const created = Array.isArray(res?.results)
      ? res.results.length
      : summaryCandidates.length;
    const createdLabel =
      created === 1
        ? targetLabel.toLowerCase()
        : pluralizeSummaryLabel(targetLabel).toLowerCase();
    toastr.success(
      __st_t_tag`Created ${created} ${createdLabel} from corrected JSON.`,
      "STMemoryBooks",
    );

    lastFailedArcError = null;
    lastFailedArcContext = null;
    try {
      toastr.clear(lastArcFailureToast);
    } catch (e) {}
    lastArcFailureToast = null;
    await runPostConsolidationCommitFlow({
      created,
      targetTier,
      lorebookName: context.lorebookName,
      lorebookData: context.lorebookData,
    });
  } catch (e) {
    if (isStmbStopError(e)) {
      return;
    }
    console.error("STMemoryBooks: applyManualFixedSummaryJson failed:", e);
    toastr.error(
      __st_t_tag`Failed to apply corrected summary JSON: ${e.message}`,
      "STMemoryBooks",
    );
  } finally {
    isProcessingArc = false;
  }
}

function showFailedSummaryResponsePopup(error) {
  try {
    const esc = (s) => escapeHtml(String(s ?? ""));
    const message = esc(
      error?.message ||
        translate("Unknown error", "STMemoryBooks_UnknownError"),
    );
    const code = esc(error?.code || "");
    const rawPrimary = String(error?.retryRawText || error?.rawText || "").trim();
    const rawOriginal = String(error?.rawText || "").trim();
    const canManualFix =
      !!lastFailedArcContext?.lorebookName && !!lastFailedArcContext?.lorebookData;

    const splitKeywords = (s) =>
      String(s || "")
        .split(/[\n,]+/g)
        .map((x) => String(x || "").trim())
        .map((x) => x.replace(/^["']|["']$/g, ""))
        .map((x) => x.replace(/^\d+\.\s*/, ""))
        .map((x) => x.replace(/^[\-\*\u2022]\s*/, ""))
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 30);

      const extractArcFieldsFromText = (raw) => {
      const text = String(raw || "");

      try {
        const parsed = parseSummaryJsonResponse(text);
        const a0 = Array.isArray(parsed?.summaries) ? parsed.summaries[0] : null;
        if (a0) {
          return {
            title: String(a0.title || "").trim(),
            summary: String(a0.summary || "").trim(),
            keywords: Array.isArray(a0.keywords) ? a0.keywords : [],
          };
        }
      } catch {}

      // Heuristics for messy responses
      let title = "";
      let summary = "";
      let keywords = [];

      const titleLine =
        text.match(/(?:^|\n)\s*(?:title|arc\s*title)\s*[:\-]\s*(.+)\s*$/im) ||
        text.match(/(?:^|\n)\s*#{1,6}\s*(.+)\s*$/m);
      if (titleLine) {
        title = String(titleLine[1] || "")
          .trim()
          .replace(/^["']|["']$/g, "");
      }

      const summaryMatch = text.match(
        /(?:^|\n)\s*(?:summary|arc\s*summary|content)\s*[:\-]\s*([\s\S]*?)(?=\n\s*(?:keywords?|tags?)\s*[:\-]|\n\s*$)/im,
      );
      if (summaryMatch) {
        summary = String(summaryMatch[1] || "").trim();
      } else if (title) {
        // Fallback: first non-empty paragraph after the title line
        const afterTitle = text.split(title).slice(1).join(title);
        const paras = afterTitle
          .split(/\n\s*\n/g)
          .map((p) => p.trim())
          .filter(Boolean);
        if (paras.length) summary = paras[0];
      }

      const keywordSection = text.match(
        /(?:^|\n)\s*(?:keywords?|tags?)\s*[:\-]\s*([\s\S]*)$/im,
      );
      if (keywordSection) {
        keywords = splitKeywords(keywordSection[1]);
      } else {
        // Fallback: collect bullet-ish lines if any
        const bulletish = text
          .split(/\r?\n/)
          .filter((l) => /^\s*(?:[\-\*\u2022]|\d+\.)\s+/.test(l))
          .slice(0, 60)
          .join("\n");
        if (bulletish) keywords = splitKeywords(bulletish);
      }

      return { title, summary, keywords };
    };

    const prefill = rawPrimary ? extractArcFieldsFromText(rawPrimary) : null;

    let content = "";
    content += `<h3>${esc(translate("Review Failed Summary Response", "STMemoryBooks_ReviewFailedArc_Title"))}</h3>`;
    content += `<div><strong>${esc(translate("Error", "STMemoryBooks_ReviewFailedArc_ErrorLabel"))}:</strong> ${message}</div>`;
    if (code) {
      content += `<div><strong>${esc(translate("Code", "STMemoryBooks_ReviewFailedArc_CodeLabel"))}:</strong> ${code}</div>`;
    }

    if (rawPrimary) {
      content += `<div class="world_entry_form_control">`;
      content += `<h4>${esc(translate("Raw AI Response", "STMemoryBooks_ReviewFailedArc_RawLabel"))}</h4>`;
      content += `<textarea id="stmb-arc-corrected-raw" class="text_pole" style="width: 100%; min-height: 220px; max-height: 360px; white-space: pre; overflow:auto;">${escapeHtml(rawPrimary)}</textarea>`;
      content += `<div class="buttons_block gap10px">`;
      content += `<button id="stmb-arc-copy-raw" class="menu_button">${esc(translate("Copy Raw", "STMemoryBooks_ReviewFailedArc_CopyRaw"))}</button>`;
      content += `<button id="stmb-arc-extract-fields" class="menu_button">${esc(translate("Extract Title/Summary/Keywords", "STMemoryBooks_ReviewFailedArc_ExtractFields"))}</button>`;
      content += `<button id="stmb-arc-fill-json" class="menu_button">${esc(translate("Fill JSON from fields", "STMemoryBooks_ReviewFailedArc_FillJson"))}</button>`;
      content += `<button id="stmb-arc-apply-corrected-raw" class="menu_button" ${canManualFix ? "" : "disabled"}>${esc(translate("Create summaries from corrected JSON", "STMemoryBooks_ReviewFailedArc_CreateArcs"))}</button>`;
      content += `</div>`;

      content += `<div class="world_entry_form_control">`;
      content += `<h4>${esc(translate("Extractable Fields", "STMemoryBooks_ReviewFailedArc_FieldsTitle"))}</h4>`;
      content += `<div class="opacity70p">${esc(translate("Use Extract to populate fields from the raw response, then Fill JSON to generate valid summary JSON.", "STMemoryBooks_ReviewFailedArc_FieldsDesc"))}</div>`;
      content += `<div class="world_entry_form_control"><label>${esc(translate("Title", "STMemoryBooks_Title"))}</label><input id="stmb-arc-field-title" class="text_pole" style="width:100%" value="${escapeHtml(String(prefill?.title || ""))}"></div>`;
      content += `<div class="world_entry_form_control"><label>${esc(translate("Summary", "STMemoryBooks_Summary"))}</label><textarea id="stmb-arc-field-summary" class="text_pole" style="width:100%; min-height: 110px; white-space: pre-wrap;">${escapeHtml(String(prefill?.summary || ""))}</textarea></div>`;
      content += `<div class="world_entry_form_control"><label>${esc(translate("Keywords (one per line or comma-separated)", "STMemoryBooks_Keywords"))}</label><textarea id="stmb-arc-field-keywords" class="text_pole" style="width:100%; min-height: 90px; white-space: pre-wrap;">${escapeHtml(Array.isArray(prefill?.keywords) ? prefill.keywords.join("\n") : "")}</textarea></div>`;
      content += `</div>`;

      if (!canManualFix) {
        content += `<div class="opacity70p">${esc(translate("Unable to apply corrected JSON because the original consolidation context is missing.", "STMemoryBooks_ReviewFailedArc_NoContext"))}</div>`;
      }
      if (rawOriginal && rawOriginal !== rawPrimary) {
        content += `<details class="world_entry_form_control"><summary class="opacity70p">${esc(translate("Show original (pre-retry) response", "STMemoryBooks_ReviewFailedArc_ShowOriginal"))}</summary>`;
        content += `<textarea class="text_pole" style="width: 100%; min-height: 160px; max-height: 260px; white-space: pre; overflow:auto;">${escapeHtml(rawOriginal)}</textarea>`;
        content += `</details>`;
      }
      content += `</div>`;
    } else {
      content += `<div class="world_entry_form_control opacity70p">${esc(translate("No raw response was captured.", "STMemoryBooks_ReviewFailedArc_NoRaw"))}</div>`;
    }

    const popup = new Popup(DOMPurify.sanitize(content), POPUP_TYPE.TEXT, "", {
      wide: true,
      large: true,
      allowVerticalScrolling: true,
      okButton: false,
      cancelButton: translate("Close", "STMemoryBooks_Close"),
    });

    const dlg = popup.dlg;
    dlg
      .querySelector("#stmb-arc-copy-raw")
      ?.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(rawPrimary || rawOriginal);
          toastr.success(
            translate("Copied raw response", "STMemoryBooks_CopiedRaw"),
            "STMemoryBooks",
          );
        } catch (e) {
          toastr.error(
            translate("Copy failed", "STMemoryBooks_CopyFailed"),
            "STMemoryBooks",
          );
        }
      });
    dlg
      .querySelector("#stmb-arc-extract-fields")
      ?.addEventListener("click", async () => {
        try {
          const rawNow =
            dlg.querySelector("#stmb-arc-corrected-raw")?.value ??
            rawPrimary ??
            rawOriginal;
          const extracted = extractArcFieldsFromText(rawNow);
          const titleEl = dlg.querySelector("#stmb-arc-field-title");
          const summaryEl = dlg.querySelector("#stmb-arc-field-summary");
          const kwEl = dlg.querySelector("#stmb-arc-field-keywords");
          if (titleEl) titleEl.value = extracted?.title || "";
          if (summaryEl) summaryEl.value = extracted?.summary || "";
          if (kwEl)
            kwEl.value = Array.isArray(extracted?.keywords)
              ? extracted.keywords.join("\n")
              : "";
          toastr.success(
            translate(
              "Extracted fields from response",
              "STMemoryBooks_ReviewFailedArc_ExtractedFieldsToast",
            ),
            "STMemoryBooks",
          );
        } catch (e) {
          toastr.error(
            translate(
              "Failed to extract fields",
              "STMemoryBooks_ReviewFailedArc_ExtractFieldsFailed",
            ),
            "STMemoryBooks",
          );
        }
      });
    dlg
      .querySelector("#stmb-arc-fill-json")
      ?.addEventListener("click", async () => {
        try {
          const title = String(
            dlg.querySelector("#stmb-arc-field-title")?.value || "",
          ).trim();
          const summary = String(
            dlg.querySelector("#stmb-arc-field-summary")?.value || "",
          ).trim();
          const kwRaw = dlg.querySelector("#stmb-arc-field-keywords")?.value || "";
          const keywords = splitKeywords(kwRaw);

          if (!title || !summary) {
            toastr.warning(
              translate(
                "Title and Summary are required to build a summary.",
                "STMemoryBooks_ReviewFailedArc_TitleSummaryRequired",
              ),
              "STMemoryBooks",
            );
            return;
          }

          const obj = {
            summaries: [{ title, summary, keywords }],
            unassigned_items: [],
          };
          const json = JSON.stringify(obj, null, 2);
          const rawEl = dlg.querySelector("#stmb-arc-corrected-raw");
          if (rawEl) rawEl.value = json;
          toastr.success(
            translate(
              "Filled JSON from fields",
              "STMemoryBooks_ReviewFailedArc_FilledJsonToast",
            ),
            "STMemoryBooks",
          );
        } catch (e) {
          toastr.error(
            translate(
              "Failed to build JSON",
              "STMemoryBooks_ReviewFailedArc_FillJsonFailed",
            ),
            "STMemoryBooks",
          );
        }
      });
    dlg
      .querySelector("#stmb-arc-apply-corrected-raw")
      ?.addEventListener("click", async () => {
        const corrected =
          dlg.querySelector("#stmb-arc-corrected-raw")?.value ??
          rawPrimary ??
          rawOriginal;
        void applyManualFixedSummaryJson(corrected);
      });

    void popup.show();
  } catch (e) {
    console.error("STMemoryBooks: Failed to show failed summary response popup:", e);
  }
}

/**
 * Show a popup with details for a failed AI response, including raw response and provider body if available.
 */
function showFailedAIResponsePopup(error) {
  try {
    const esc = (s) => escapeHtml(String(s || ""));
    const code = error?.code ? esc(error.code) : "";
    const message = esc(error?.message || "Unknown error");
    const raw = typeof error?.rawResponse === "string" ? error.rawResponse : "";
    const providerBody =
      typeof error?.providerBody === "string" ? error.providerBody : "";
    const chatCompletionServiceError =
      typeof error?.chatCompletionServiceError === "string"
        ? error.chatCompletionServiceError
        : "";
    const canManualFix =
      !!raw &&
      !!lastFailedAIContext?.compiledScene &&
      !!lastFailedAIContext?.lorebookValidation?.valid;
    let content = "";
    content += `<h3>${esc(translate("Review Failed AI Response", "STMemoryBooks_ReviewFailedAI_Title"))}</h3>`;
    content += `<div class="world_entry_form_control">`;
    content += `<div><strong>${esc(translate("Error", "STMemoryBooks_ReviewFailedAI_ErrorLabel"))}:</strong> ${message}</div>`;
    if (code)
      content += `<div><strong>${esc(translate("Code", "STMemoryBooks_ReviewFailedAI_CodeLabel"))}:</strong> ${code}</div>`;
    content += `</div>`;

    if (chatCompletionServiceError) {
      content += `<div class="world_entry_form_control">`;
      content += `<h4>ChatCompletionService</h4>`;
      content += `<div><strong>${esc(translate("Error", "STMemoryBooks_ReviewFailedAI_ErrorLabel"))}:</strong> ${esc(chatCompletionServiceError)}</div>`;
      content += `</div>`;
    }

    if (raw) {
      content += `<div class="world_entry_form_control">`;
      content += `<h4>${esc(translate("Raw AI Response", "STMemoryBooks_ReviewFailedAI_RawLabel"))}</h4>`;
      content += `<textarea id="stmb-corrected-raw" class="text_pole" style="width: 100%; min-height: 220px; max-height: 360px; white-space: pre; overflow:auto;">${escapeHtml(raw)}</textarea>`;
      content += `<div class="buttons_block gap10px">`;
      content += `<button id="stmb-copy-raw" class="menu_button">${esc(translate("Copy Raw", "STMemoryBooks_ReviewFailedAI_CopyRaw"))}</button>`;
      content += `<button id="stmb-apply-corrected-raw" class="menu_button" ${canManualFix ? "" : "disabled"}>${esc(translate("Create Memory from corrected JSON", "STMemoryBooks_ReviewFailedAI_CreateMemory"))}</button>`;
      content += `</div>`;
      if (!canManualFix) {
        content += `<div class="opacity70p">${esc(translate("Unable to apply corrected JSON because the original generation context is missing.", "STMemoryBooks_ReviewFailedAI_NoContext"))}</div>`;
      }
      content += `</div>`;
    } else {
      content += `<div class="world_entry_form_control opacity70p">${esc(translate("No raw response was captured.", "STMemoryBooks_ReviewFailedAI_NoRaw"))}</div>`;
    }

    if (providerBody) {
      content += `<div class="world_entry_form_control">`;
      content += `<h4>${esc(translate("Provider Error Body", "STMemoryBooks_ReviewFailedAI_ProviderBody"))}</h4>`;
      content += `<pre class="text_pole" style="white-space: pre-wrap; max-height: 200px; overflow:auto;"><code>${escapeHtml(providerBody)}</code></pre>`;
      content += `<div class="buttons_block gap10px"><button id="stmb-copy-provider" class="menu_button">${esc(translate("Copy Provider Body", "STMemoryBooks_ReviewFailedAI_CopyProvider"))}</button></div>`;
      content += `</div>`;
    }

    const popup = new Popup(DOMPurify.sanitize(content), POPUP_TYPE.TEXT, "", {
      wide: true,
      large: true,
      allowVerticalScrolling: true,
      okButton: false,
      cancelButton: translate("Close", "STMemoryBooks_Close"),
    });

    // Attach handlers before showing the popup so they are active immediately
    const dlg = popup.dlg;
    dlg.querySelector("#stmb-copy-raw")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(raw);
        toastr.success(
          translate("Copied raw response", "STMemoryBooks_CopiedRaw"),
          "STMemoryBooks",
        );
      } catch (e) {
        toastr.error(
          translate("Copy failed", "STMemoryBooks_CopyFailed"),
          "STMemoryBooks",
        );
      }
    });
    dlg
      .querySelector("#stmb-apply-corrected-raw")
      ?.addEventListener("click", async () => {
        const correctedRaw =
          dlg.querySelector("#stmb-corrected-raw")?.value ?? raw;
        void applyManualFixedJson(correctedRaw);
      });
    dlg
      .querySelector("#stmb-copy-provider")
      ?.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(providerBody);
          toastr.success(
            translate("Copied provider body", "STMemoryBooks_CopiedProvider"),
            "STMemoryBooks",
          );
        } catch (e) {
          toastr.error(
            translate("Copy failed", "STMemoryBooks_CopyFailed"),
            "STMemoryBooks",
          );
        }
      });

    // Now show the popup
    void popup.show();
  } catch (e) {
    console.error("STMemoryBooks: Failed to show failed AI response popup:", e);
  }
}

/**
 * Initialize the extension
 */
async function init() {
  if (hasBeenInitialized) return;
  hasBeenInitialized = true;
  console.log("STMemoryBooks: Initializing");
  // Merge this extension's locale data into SillyTavern's current locale:
  // - Do not reinitialize ST i18n (host owns init)
  // - Load JSON for current locale if available, then ensure English fallback exists
  try {
    const current = getCurrentLocale?.() || "en";

    // Try to fetch JSON bundle for current locale (works without JSON import assertions)
    try {
      const jsonData = await loadLocaleJson(current);
      if (jsonData) {
        addLocaleData(current, jsonData);
      }
    } catch (e) {
      console.warn("STMemoryBooks: Failed to load JSON locale bundle:", e);
    }

    // Merge statically-bundled locales (English fallback, and any inline bundles)
    if (localeData && typeof localeData === "object") {
      if (localeData[current]) {
        addLocaleData(current, localeData[current]);
      }
      if (current !== "en" && localeData["en"]) {
        addLocaleData(
          current,
          Object.fromEntries(
            Object.entries(localeData["en"]).filter(([k]) => true),
          ),
        );
      }
    }
  } catch (e) {
    console.warn("STMemoryBooks: Failed to merge plugin locales:", e);
  }
  // Wait for SillyTavern to be ready
  let attempts = 0;
  const maxAttempts = 20;

  while (attempts < maxAttempts) {
    if (
      $(SELECTORS.extensionsMenu).length > 0 &&
      eventSource &&
      typeof Popup !== "undefined"
    ) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    attempts++;
  }

  // Create UI now that extensions menu is available
  createUI();
  refreshNarratorCastDrawer();

  // Apply locale to any initial DOM injected by this module
  try {
    applyLocale();
  } catch (e) {
    /* no-op */
  }

  // Initialize settings with validation
  const settings = initializeSettings();
  if (getUnfinishedConsolidationCheckpoints().length > 0) {
    setTimeout(() => { void showConsolidationRecoveryPopup(); }, 1000);
  }
  const profileValidation = validateAndFixProfiles(settings);
  initializePendingProgress({
    getChatRef: getCurrentStmbChatRef,
    getChatKey: getStmbChatKey,
    resolved: (chatKey) => {
      if (getStmbChatKey() !== chatKey) return;
      refreshMemoryBoundaryUi();
      if (!hasPendingProgress()) void handleAutoSummaryMessageReceived().then(() => {
        if (getStmbChatKey() === chatKey) getMemoryReminderController().check({ notify: true });
      });
    },
  });

  if (!profileValidation.valid) {
    console.warn(
      "STMemoryBooks: Profile validation issues found:",
      profileValidation.issues,
    );
    if (profileValidation.fixes.length > 0) {
      saveSettingsDebounced();
    }
  }

  try {
    const migrationResult = await migrateProfileAdditionalContext(settings);
    if (migrationResult.removedLegacy > 0) {
      saveSettingsDebounced();
    }
    if (migrationResult.migrated > 0) {
      console.log("STMemoryBooks: Migrated profile Additional Context into context settings:", migrationResult);
    }
  } catch (error) {
    console.warn("STMemoryBooks: Failed to migrate Additional Context into context settings; legacy profile entries remain available.", error);
  }

  // Initialize scene state
  updateSceneStateCache();
  validateAndCleanupSceneMarkers();
  initializeFloatingClipButton();

  // Initialize chat observer
  try {
    initializeChatObserver();
  } catch (error) {
    console.error("STMemoryBooks: Failed to initialize chat observer:", error);
    toastr.error(
      translate(
        "STMemoryBooks: Failed to initialize chat monitoring. Please refresh the page.",
        "STMemoryBooks_FailedToInitializeChatMonitoring",
      ),
      "STMemoryBooks",
    );
    return;
  }

  // Setup event listeners
  memoryRollbackDeletionTracker.snapshot(getStmbChatKey(), chat);
  setupEventListeners();
  queueDeletedMessageRollbackUnhideRecovery(getStmbChatKey(), getMemoryRollbackChatId());
  initializeLorebookRegenerationObserver();
  registerMemoryTierMacros();
  await refreshMemoryTierMacroCache();
  registerStmbJobExecutor("memory", executeQueuedMemoryJob);
  registerStmbJobExecutor("memoryAssistance", executeQueuedMemoryAssistanceJob);
  registerStmbJobExecutor("consolidation", executeQueuedConsolidationJob);
  registerStmbJobExecutor("regeneration", executeQueuedLorebookRegenerationJob);
  subscribeToStmbJobs(handleStmbJobStateChanged);
  initStmbJobsIfTopInfoBarEnabled();

  // Preload side prompt names cache for autocomplete
  await refreshSidePromptCache();

  // Register slash commands
  registerSlashCommands();

  // Process any messages that are already on the screen at initialization time
  // This handles cases where a chat is already loaded when the extension initializes
  try {
    progressChatLoaded();
    processExistingMessages();
    void maybePromptContextSettingForChatOpen();
    console.log(
      "STMemoryBooks: Processed existing messages during initialization",
    );
  } catch (error) {
    console.error(
      "STMemoryBooks: Error processing existing messages during init:",
      error,
    );
  }

  // Add CSS classes helper for Handlebars
  Handlebars.registerHelper("eq", function (a, b) {
    return a === b;
  });

  console.log("STMemoryBooks: Extension loaded successfully");
}

/**
 * Regex selection helpers and popup
 */
function buildFlatRegexOptions() {
  const list = [];
  try {
    const scripts = getRegexScripts({ allowedOnly: false }) || [];
    scripts.forEach((script, index) => {
      const key = `idx:${index}`;
      const label = `${script?.scriptName || "Untitled"}${script?.disabled ? " (disabled)" : ""}`;
      list.push({ key, label });
    });
  } catch (e) {
    console.warn("STMemoryBooks: buildFlatRegexOptions failed", e);
  }
  return list;
}

async function showRegexSelectionPopup() {
  const settings = initializeSettings();
  const allOptions = buildFlatRegexOptions();
  const selOut = Array.isArray(settings.moduleSettings.selectedRegexOutgoing)
    ? settings.moduleSettings.selectedRegexOutgoing
    : [];
  const selIn = Array.isArray(settings.moduleSettings.selectedRegexIncoming)
    ? settings.moduleSettings.selectedRegexIncoming
    : [];

  let content = "";
  content +=
    '<h3 data-i18n="STMemoryBooks_RegexSelection_Title">📐 Regex selection</h3>';
  content +=
    '<div class="world_entry_form_control"><small class="opacity70p" data-i18n="STMemoryBooks_RegexSelection_Desc">Selecting a regex here will run it REGARDLESS of whether it is enabled or disabled.</small></div>';

  // Outgoing
  content += '<div class="world_entry_form_control">';
  content +=
    '<h4 data-i18n="STMemoryBooks_RegexSelection_Outgoing">Run regex before sending to AI</h4>';
  content += '<select id="stmb-regex-outgoing" multiple style="width:100%">';
  for (const o of allOptions) {
    const sel = selOut.includes(o.key) ? " selected" : "";
    content += `<option value="${escapeHtml(o.key)}"${sel}>${escapeHtml(o.label)}</option>`;
  }
  content += "</select>";
  content += "</div>";

  // Incoming
  content += '<div class="world_entry_form_control">';
  content +=
    '<h4 data-i18n="STMemoryBooks_RegexSelection_Incoming">Run regex before adding to lorebook (before previews)</h4>';
  content += '<select id="stmb-regex-incoming" multiple style="width:100%">';
  for (const o of allOptions) {
    const sel = selIn.includes(o.key) ? " selected" : "";
    content += `<option value="${escapeHtml(o.key)}"${sel}>${escapeHtml(o.label)}</option>`;
  }
  content += "</select>";
  content += "</div>";

  const popup = new Popup(content, POPUP_TYPE.TEXT, "", {
    wide: true,
    large: true,
    allowVerticalScrolling: true,
    okButton: translate("Save", "STMemoryBooks_Save"),
    cancelButton: translate("Close", "STMemoryBooks_Close"),
  });
  // Apply i18n to the newly created popup content
  try {
    applyLocale(popup.dlg);
  } catch (e) {
    /* noop */
  }

  setTimeout(() => {
    try {
      if (window.jQuery && typeof window.jQuery.fn.select2 === "function") {
        const $parent = window.jQuery(popup.dlg);
        window.jQuery("#stmb-regex-outgoing").select2({
          width: "100%",
          placeholder: translate(
            "Select outgoing regex…",
            "STMemoryBooks_RegexSelect_PlaceholderOutgoing",
          ),
          closeOnSelect: false,
          dropdownParent: $parent,
        });
        window.jQuery("#stmb-regex-incoming").select2({
          width: "100%",
          placeholder: translate(
            "Select incoming regex…",
            "STMemoryBooks_RegexSelect_PlaceholderIncoming",
          ),
          closeOnSelect: false,
          dropdownParent: $parent,
        });
      }
    } catch (e) {
      console.warn(
        "STMemoryBooks: Select2 initialization failed (using native selects)",
        e,
      );
    }
  }, 0);

  const res = await popup.show();

  if (res === POPUP_RESULT.AFFIRMATIVE) {
    try {
      const outVals = Array.from(
        popup.dlg?.querySelector("#stmb-regex-outgoing")?.selectedOptions || [],
      ).map((o) => o.value);
      const inVals = Array.from(
        popup.dlg?.querySelector("#stmb-regex-incoming")?.selectedOptions || [],
      ).map((o) => o.value);
      settings.moduleSettings.selectedRegexOutgoing = outVals;
      settings.moduleSettings.selectedRegexIncoming = inVals;
      saveSettingsDebounced();
      toastr.success(
        translate(
          "Regex selections saved",
          "STMemoryBooks_RegexSelectionsSaved",
        ),
        "STMemoryBooks",
      );
    } catch (e) {
      console.warn("STMemoryBooks: Failed to save regex selections", e);
      toastr.error(
        translate(
          "Failed to save regex selections",
          "STMemoryBooks_FailedToSaveRegexSelections",
        ),
        "STMemoryBooks",
      );
    }
  }
}

// Initialize when ready
$(document).ready(() => {
  if (eventSource && event_types.APP_READY) {
    eventSource.on(event_types.APP_READY, init);
  }
  // Fallback initialization
  setTimeout(init, 2000);
});
