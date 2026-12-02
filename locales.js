// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Localization data for Memory Books extension
 * This file contains translation strings for the UI
 *
 * Usage: Import this and call addLocaleData() during extension initialization
 */

import {
    DEFAULT_COMPACTION_PROMPT_TEMPLATE,
    DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE,
} from './clipPromptDefaults.js';
import { DEFAULT_CONSOLIDATION_KEYWORD_PROMPT } from './consolidationPromptDefaults.js';

/**
 * Runtime JSON loader for locales that don't support JSON import assertions
 */
export async function loadLocaleJson(lang) {
    const alias = {
        // Chinese (both already match ST base)
        'zh': 'zh-cn',
        'zh_cn': 'zh-cn',
        'zh_tw': 'zh-tw',
        'zh.tw': 'zh-tw',
        'zh-cn': 'zh-cn',
        'zh-tw': 'zh-tw',
        'zh-CN': 'zh-cn',
        'zh-TW': 'zh-tw',

        // Japanese -> ja-jp
        'ja': 'ja-jp',
        'ja_jp': 'ja-jp',
        'ja-JP': 'ja-jp',
        'ja-jp': 'ja-jp',

        // Russian -> ru-ru
        'ru': 'ru-ru',
        'ru_ru': 'ru-ru',
        'ru-RU': 'ru-ru',
        'ru-ru': 'ru-ru',

        // Spanish -> es-es
        'es': 'es-es',
        'es-es': 'es-es',

        // German -> de-de
        'de': 'de-de',
        'de_de': 'de-de',
        'de-DE': 'de-de',
        'de-de': 'de-de',

        // French -> fr-fr
        'fr': 'fr-fr',
        'fr_fr': 'fr-fr',
        'fr-FR': 'fr-fr',
        'fr-fr': 'fr-fr',

        // Korean -> ko-kr
        'ko': 'ko-kr',
        'ko_kr': 'ko-kr',
        'ko-KR': 'ko-kr',
        'ko-kr': 'ko-kr',

        // Malay -> ms-my
        'ms': 'ms-my',
        'ms_my': 'ms-my',
        'ms-MY': 'ms-my',
        'ms-my': 'ms-my',

        // Indonesian -> id-id
        'id': 'id-id',
        'id_id': 'id-id',
        'id-ID': 'id-id',
        'id-id': 'id-id',

        // Brazilian Portuguese -> pt-br
        'pt': 'pt-br',
        'pt_br': 'pt-br',
        'pt-BR': 'pt-br',
        'pt-br': 'pt-br',

        // English -> en (use built-in locales.js, no JSON file)
        'en': 'en',
        'en_us': 'en',
        'en-US': 'en',
        'en-us': 'en',
        'en_gb': 'en',
        'en-GB': 'en',
        'en-gb': 'en',
    };
    const normalized = alias[lang] || lang;

    const paths = {
        'zh-cn': './locales/zh-cn.json',
        'zh-tw': './locales/zh-tw.json',
        'ja-jp': './locales/ja-jp.json',
        'ru-ru': './locales/ru-ru.json',
        'es-es': './locales/es-es.json',
        'de-de': './locales/de-de.json',
        'fr-fr': './locales/fr-fr.json',
        'ko-kr': './locales/ko-kr.json',
        'ms-my': './locales/ms-my.json',
        'id-id': './locales/id-id.json',
        'pt-br': './locales/pt-br.json',
    };

    const rel = paths[normalized];
    if (!rel) return null;

    try {
        const res = await fetch(new URL(rel, import.meta.url));
        if (!res.ok) return null;
        return await res.json();
    } catch (e) {
        console.warn('STMemoryBooks: Failed to load locale JSON for', normalized, e);
        return null;
    }
}
// import { localeData_fr } from './locales/fr-fr.js';
// import { localeData_es } from './locales/es-es.js';

/**
 * English (default) locale data
 */
export const localeData_en = {
    'STMemoryBooks_SidePromptRegeneration_Button': 'Regenerate side prompt',
    'STMemoryBooks_SidePromptRegeneration_InvalidSnapshot': 'The saved side-prompt run snapshot is invalid. Run the side prompt again to replace it.',
    'STMemoryBooks_SidePromptRegeneration_MissingSnapshot': 'Run this side prompt once to enable regeneration.',
    'STMemoryBooks_SidePromptRegeneration_NoVisibleBody': 'Messages {{start}}-{{end}} are all hidden. Restore their visibility manually, or enable this setting: {{path}}. Then click Regenerate side prompt again.',
    'STMemoryBooks_SidePromptRegeneration_WrongChat': 'This side prompt does not belong to the current chat. Open its source chat before regenerating it.',
    'STMemoryBooks_SidePromptRegeneration_Working': 'Regenerating side prompt...',
    'STMemoryBooks_SidePromptRegeneration_Success': 'Side prompt regenerated successfully.',
    'STMemoryBooks_SidePromptRegeneration_MissingTemplate': 'The side-prompt template used for this run no longer exists.',
    'STMemoryBooks_SidePromptRegeneration_Blank': 'The regenerated side prompt was blank. Nothing was overwritten.',
    'STMemoryBooks_SidePromptRegeneration_Failed': 'Side-prompt regeneration failed.',
    'STMemoryBooks_Regeneration_Button': 'Regenerate memory',
    'STMemoryBooks_Regeneration_ButtonTooltip': 'Generate a replacement using current settings. Approval is always required.',
    'STMemoryBooks_Regeneration_BlockedByParent': 'Delete the parent consolidation before regenerating this entry.',
    'STMemoryBooks_Regeneration_MissingSources': 'The complete set of source entries cannot be recovered.',
    'STMemoryBooks_Regeneration_MissingNumber': 'The original memory number cannot be determined.',
    'STMemoryBooks_Regeneration_MissingRange': 'The original chat range is missing or invalid.',
    'STMemoryBooks_Regeneration_Unavailable': 'This entry cannot be regenerated.',
    'STMemoryBooks_Regeneration_UnhideSettingPath': 'Memory Books → General Settings → Token Saving (Hide/Unhide Messages) → "Unhide hidden messages for memory generation (runs /unhide X-Y)"',
    'STMemoryBooks_Regeneration_NoVisibleTitle': 'No visible messages in the original range',
    'STMemoryBooks_Regeneration_NoVisibleBody': 'Messages {{start}}-{{end}} are all hidden. Restore their visibility manually, or enable this setting: {{path}}. Then click Regenerate memory again.',
    'STMemoryBooks_Regeneration_OpenGeneralSettings': 'Open General Settings',
    'STMemoryBooks_Regeneration_WrongChat': 'This memory does not belong to the current chat. Open its source chat before regenerating it.',
    'STMemoryBooks_Regeneration_Working': 'Regenerating memory...',
    'STMemoryBooks_Regeneration_WorkingConsolidation': 'Regenerating consolidation...',
    'STMemoryBooks_Regeneration_SingleResultRequired': 'Single Consolidation Analysis must generate exactly one consolidation.',
    'STMemoryBooks_Regeneration_TargetChanged': 'The target entry changed while regeneration was running. Nothing was overwritten.',
    'STMemoryBooks_Regeneration_SourceChanged': 'A source entry changed while regeneration was running. Nothing was overwritten.',
    'STMemoryBooks_Regeneration_ChatChanged': 'The source chat messages changed while regeneration was running. Nothing was overwritten.',
    'STMemoryBooks_Regeneration_Success': 'Memory regenerated successfully.',
    'STMemoryBooks_Regeneration_Failed': 'Memory regeneration failed.',
    'STMemoryBooks_Regeneration_LinkedWarningTitle': 'Linked copies will not be updated',
    'STMemoryBooks_Regeneration_LinkedWarningBody': 'Approval replaces only the clicked entry. The following linked lorebooks are unchanged:',
    'STMemoryBooks_Regeneration_GroupChoiceTitle': 'Regenerate linked group memory',
    'STMemoryBooks_Regeneration_GroupChoiceBody': 'This group-chat memory has {{count}} linked character entries. What should be regenerated?',
    'STMemoryBooks_Regeneration_GroupChoiceEntryOnly': 'Regenerate this entry only',
    'STMemoryBooks_Regeneration_GroupChoiceAll': "Regenerate this entry and the characters' entries",
    'STMemoryBooks_Regeneration_JobsQueuedMany': '{{count}} linked memory regeneration jobs queued.',
    'STMemoryBooks_Regeneration_SuccessMany': '{{count}} linked memory entries regenerated successfully.',
    'STMemoryBooks_Regeneration_ReviewDescription': 'Review the original and regenerated entry. Approval is required before anything is overwritten.',
    'STMemoryBooks_Regeneration_Before': 'Before',
    'STMemoryBooks_Regeneration_After': 'After',
    'STMemoryBooks_Regeneration_Title': 'Title',
    'STMemoryBooks_Regeneration_Content': 'Content',
    'STMemoryBooks_Regeneration_Keywords': 'Keywords',
    'STMemoryBooks_Regeneration_SemanticTitle': 'Semantic title',
    'STMemoryBooks_Regeneration_FinalTitle': 'Final formatted title',
    'STMemoryBooks_Regeneration_Approve': 'Approve replacement',

    // Main Settings Header
    'STMemoryBooks_Settings': '📕 Memory Books',
    'STMemoryBooks_HelpGuidesSummary': 'Help & Guides',
    'STMemoryBooks_AIReferenceManualOption': 'Download the Memory Books AI Reference Manual, upload it to your preferred assistant, and ask it questions about Memory Books.',
    'STMemoryBooks_DownloadAIReferenceManual': 'Download AI Reference Manual (.md)',
    'STMemoryBooks_BrowseGuideLanguages': 'Browse the guide in other languages',

    // Scene Display
    'STMemoryBooks_CurrentScene': 'Current Scene:',
    'STMemoryBooks_Start': 'Start',
    'STMemoryBooks_End': 'End',
    'STMemoryBooks_Message': 'Message',
    'STMemoryBooks_Messages': 'Messages',
    'STMemoryBooks_Type': 'Type',
    'STMemoryBooks_Clip_ButtonTitle': 'Clip highlighted text to Memory Book',
    'STMemoryBooks_Clip_NoHighlightedText': 'Highlight text in the chat first, then click Clip.',
    'STMemoryBooks_Clip_FloatingDisabled': 'Floating Clip button is disabled.',
    'STMemoryBooks_Clip_SelectionOutsideChat': 'Selected text must be inside the chat.',
    'STMemoryBooks_Clip_SelectionOutsideMessage': 'Select text inside the message you are clipping.',
    'STMemoryBooks_Clip_OpenFailed': 'Failed to open Clip workflow.',
    'STMemoryBooks_Clip_ModalTitle': 'Clip to Memory Book',
    'STMemoryBooks_Clip_SelectedText': 'Selected text',
    'STMemoryBooks_Clip_ExistingEntry': 'Existing clip entry',
    'STMemoryBooks_Clip_CreateNewEntry': 'Create new clip entry',
    'STMemoryBooks_Clip_Headline': 'Entry title / section headline',
    'STMemoryBooks_Clip_NewHeadlinePlaceholder': 'New Clip Entry',
    'STMemoryBooks_Clip_AlwaysInclude': 'Always include this entry',
    'STMemoryBooks_Clip_ActivateByKeywords': 'Activate by keywords',
    'STMemoryBooks_Clip_Keywords': 'Keywords',
    'STMemoryBooks_Clip_CurrentContent': 'Current entry content',
    'STMemoryBooks_Clip_UpdatedPreview': 'Updated entry preview',
    'STMemoryBooks_Clip_SaveClip': 'Save Clip',
    'STMemoryBooks_Clip_LongWarning': 'This clip entry is getting long. Long constant entries can waste context or crowd out more relevant memory. Review, edit, or compact it.',
    'STMemoryBooks_Clip_CompactReview': 'Compaction',
    'STMemoryBooks_Clip_ReplaceEntry': 'Replace with Compacted Version',
    'STMemoryBooks_Clip_CopyCompactedText': 'Copy Compacted Draft',
    'STMemoryBooks_Clip_SaveAnyway': 'Save Anyway',
    'STMemoryBooks_Clip_ReviewEntry': 'Review Entry',
    'STMemoryBooks_Clip_CompactWithAI': 'Compact Entry',
    'STMemoryBooks_Clip_AddAnyway': 'Add Anyway',
    'STMemoryBooks_Clip_DuplicateTitle': 'Duplicate Clip',
    'STMemoryBooks_Clip_DuplicateMessage': 'This exact clip already exists in the selected entry.',
    'STMemoryBooks_Clip_ConvertTitle': 'Convert Clip Entry',
    'STMemoryBooks_Clip_ConvertMessage': 'This entry is marked as an STMB Clip entry but does not have the expected wrapper. Convert it to one wrapped section and preserve its current content?',
    'STMemoryBooks_Clip_ConvertButton': 'Convert',
    'STMemoryBooks_Clip_MultipleWrappersTitle': 'Multiple Clip Sections',
    'STMemoryBooks_Clip_MultipleWrappersMessage': 'STMB Clip entries support one section per entry. Convert this entry to one section using the title-derived headline?',
    'STMemoryBooks_Clip_ConvertOneSection': 'Convert to One Section',
    'STMemoryBooks_Clip_LongEntryTitle': 'Long Clip Entry',
    'STMemoryBooks_Clip_SaveSuccess': 'Clip saved to Memory Book.',
    'STMemoryBooks_Clip_SaveFailed': 'Failed to save clip.',
    'STMemoryBooks_Clip_OriginalContent': 'Original content',
    'STMemoryBooks_Clip_CompactedContent': 'Compacted draft',
    'STMemoryBooks_Clip_CopiedCompacted': 'Copied compacted text.',
    'STMemoryBooks_Clip_ReplaceSuccess': 'Entry content replaced.',
    'STMemoryBooks_Clip_CompactionFailed': 'Compaction request failed.',
    'STMemoryBooks_Clip_CompactionEmpty': 'Compaction returned empty content.',
    'STMemoryBooks_Compaction_Title': 'Compaction',
    'STMemoryBooks_Compaction_Button': 'Compact Entry',
    'STMemoryBooks_Compaction_Compacting': 'Compacting…',
    'STMemoryBooks_Compaction_EditPrompt': 'Edit Compaction Prompt',
    'STMemoryBooks_Compaction_PromptTitle': 'Compaction Prompt',
    'STMemoryBooks_Compaction_DefaultPrompt': DEFAULT_COMPACTION_PROMPT_TEMPLATE,
    'STMemoryBooks_Compaction_ResetPrompt': 'Reset to Default',
    'STMemoryBooks_Compaction_SavePrompt': 'Save Prompt',
    'STMemoryBooks_Compaction_SelectMemoryBook': 'Select a Memory Book...',
    'STMemoryBooks_Compaction_MemoryBook': 'Memory Book',
    'STMemoryBooks_Compaction_Profile': 'Compaction Profile',
    'STMemoryBooks_Compaction_SelectProfile': 'Select a Compaction profile...',
    'STMemoryBooks_Compaction_NoLorebooks': 'No Memory Books were found.',
    'STMemoryBooks_Compaction_NoSelectedLorebook': 'Select a Memory Book to see eligible entries.',
    'STMemoryBooks_Compaction_NoEligibleEntries': 'No entries eligible for Compaction were found in this Memory Book.',
    'STMemoryBooks_Compaction_OriginalContent': 'Original content',
    'STMemoryBooks_Compaction_CompactedDraft': 'Compacted draft',
    'STMemoryBooks_Compaction_CopyDraft': 'Copy Compacted Draft',
    'STMemoryBooks_Compaction_Replace': 'Replace with Compacted Version',
    'STMemoryBooks_Compaction_Failed': 'Compaction failed.',
    'STMemoryBooks_Compaction_Empty': 'Compaction returned empty content.',
    'STMemoryBooks_Compaction_PromptMissingEntryContent': 'The Compaction prompt must include {{ENTRY_CONTENT}}.',
    'STMemoryBooks_Compaction_TypeClip': 'Clip',
    'STMemoryBooks_Compaction_TypeSidePrompt': 'SidePrompt',
    'STMemoryBooks_Compaction_TypeMemory': 'Memory',
    "STMemoryBooks_Extract_HiddenOnly": "Hidden only",
    "STMemoryBooks_Extract_Hidden": "Hidden",
    "STMemoryBooks_Extract_OutsideCount": "Outside displayed results: {{count}}",
    "STMemoryBooks_Extract_UnfinishedEdit": "Finish or cancel the message edit, then refresh results.",
    "STMemoryBooks_Extract_Stale": "The chat or selected messages changed. Refresh results to clear the selection and search again.",
    "STMemoryBooks_Extract_SelectMessage": "Select message",
    "STMemoryBooks_Extract_Previous": "Previous message",
    "STMemoryBooks_Extract_Next": "Next message",
    "STMemoryBooks_Extract_LoadedCount": "Displayed messages: {{count}} · Matching messages: {{total}}",
    "STMemoryBooks_Extract_SearchButton": "Search",
    "STMemoryBooks_Extract_LoadMore": "Load more",
    "STMemoryBooks_Extract_SelectLoaded": "Select loaded results",
    "STMemoryBooks_Extract_ClearSelection": "Clear selection",
    "STMemoryBooks_Extract_Refresh": "Refresh results",
    "STMemoryBooks_Extract_FullChat": "Searches the full current chat, including hidden messages. Selections are kept across searches.",
    'STMemoryBooks_TopicalClip_Title': 'Topical Clip',
    'STMemoryBooks_TopicalClip_EditFormat': 'Edit Topical Format',
    'STMemoryBooks_TopicalClip_DisabledTargetHelp': 'Updating a disabled clip enables it when saved.',
    'STMemoryBooks_CombineClips_EditFormat': 'Edit Combined Format',
    'STMemoryBooks_CombineClips_EditPrompt': 'Edit Combine Clips Prompt',
    'STMemoryBooks_CombineClips_PromptHelp': 'Use {{SOURCE_CLIPS}} exactly once. {{TITLE}} is optional.',
    'STMemoryBooks_CombineClips_PromptRequired': 'The Combine Clips prompt must contain {{SOURCE_CLIPS}} exactly once.',
    'STMemoryBooks_Clip_FormatHelp': 'Use {{CONTENT}} exactly once. {{TITLE}} is optional.',
    'STMemoryBooks_Clip_FormatRequired': 'The format must contain {{CONTENT}} exactly once.',
    'STMemoryBooks_Clip_FormatPreview': 'Preview',
    'STMemoryBooks_Clip_SaveTemplate': 'Save',
    'STMemoryBooks_Clip_ShowDisabled': 'Show disabled clips',
    'STMemoryBooks_Clip_OutletNameRequired': 'Enter an Outlet Name.',
    'STMemoryBooks_ClipReview_TargetDisabled': 'This Clip is disabled. Run Memory Assistance again after enabling it.',
    'STMemoryBooks_TopicalClip_Button': 'Create Topical Clip',
    'STMemoryBooks_TopicalClip_Description': 'Create or update a focused Clip-style memory entry about one topic.',
    'STMemoryBooks_TopicalClip_OpenFailed': 'Failed to open Topical Clip',
    'STMemoryBooks_TopicalClip_Mode': 'Mode',
    'STMemoryBooks_TopicalClip_CreateNew': 'Create new Topical Clip',
    'STMemoryBooks_TopicalClip_UpdateExisting': 'Update existing entry',
    'STMemoryBooks_TopicalClip_SourceMemoryBook': 'Source Memory Book',
    'STMemoryBooks_TopicalClip_Topic': 'Topic',
    'STMemoryBooks_TopicalClip_Keywords': 'Keywords',
    'STMemoryBooks_TopicalClip_KeywordsHelp': 'Saving updates this entry’s activation keywords. Empty keywords are filled from Topic.',
    'STMemoryBooks_TopicalClip_TargetEntry': 'Entry to update',
    'STMemoryBooks_TopicalClip_Profile': 'Generation Profile',
    'STMemoryBooks_TopicalClip_EditPrompt': 'Edit Topical Clip Prompt',
    'STMemoryBooks_TopicalClip_PromptTitle': 'Topical Clip Prompt',
    'STMemoryBooks_TopicalClip_DefaultPrompt': DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE,
    'STMemoryBooks_TopicalClip_ModeCreate': 'create',
    'STMemoryBooks_TopicalClip_ModeUpdate': 'update',
    'STMemoryBooks_TopicalClip_SourceMemoryStart': '=== SOURCE MEMORY {{number}} ===',
    'STMemoryBooks_TopicalClip_SourceMemoryEnd': '=== END SOURCE MEMORY {{number}} ===',
    'STMemoryBooks_TopicalClip_SourceUid': 'UID',
    'STMemoryBooks_TopicalClip_SourceTitle': 'Title',
    'STMemoryBooks_TopicalClip_SourceKeywords': 'Keywords',
    'STMemoryBooks_TopicalClip_SourceContent': 'Content',
    'STMemoryBooks_Consolidation_KeywordPrompt': DEFAULT_CONSOLIDATION_KEYWORD_PROMPT,
    'STMemoryBooks_Consolidation_KeywordSummaryStart': '=== {{tier}} SUMMARY ===',
    'STMemoryBooks_Consolidation_KeywordSummaryEnd': '=== END SUMMARY ===',
    'STMemoryBooks_Consolidation_KeywordRepair': 'Return ONLY a JSON array of 15-30 strings.',
    'STMemoryBooks_Consolidation_ChronologyGap': 'Chronology gap',
    'STMemoryBooks_Consolidation_AcceptedSummariesStart': '=== ACCEPTED {{tier}} SUMMARIES (CANON — DO NOT REWRITE, DO NOT DUPLICATE) ===',
    'STMemoryBooks_Consolidation_AcceptedSummariesEnd': '=== END ACCEPTED {{tier}} SUMMARIES ===',
    'STMemoryBooks_Consolidation_PreviousSummaryStart': '=== PREVIOUS {{tier}} (CANON — DO NOT REWRITE, DO NOT INCLUDE IN YOUR NEW SUMMARY) ===',
    'STMemoryBooks_Consolidation_PreviousSummaryEnd': '=== END PREVIOUS {{tier}} ===',
    'STMemoryBooks_Consolidation_SourceEntriesStart': '=== {{tier}} ===',
    'STMemoryBooks_Consolidation_SourceEntriesEnd': '=== END {{tier}} ===',
    'STMemoryBooks_Consolidation_SourceEntryEnd': '=== end {{tier}} {{number}} ===',
    'STMemoryBooks_Consolidation_TitleLabel': 'Title',
    'STMemoryBooks_Consolidation_NoteLabel': 'Note',
    'STMemoryBooks_Consolidation_ContentsLabel': 'Contents',
    'STMemoryBooks_Consolidation_JsonRepair': 'Return ONLY the JSON object, nothing else. Ensure arrays and commas are valid.',
    'STMemoryBooks_PromptFrame_AdditionalContextStart': '=== ADDITIONAL CONTEXT FOR REFERENCE ===',
    'STMemoryBooks_PromptFrame_AdditionalContextEnd': '=== END ADDITIONAL CONTEXT FOR REFERENCE ===',
    'STMemoryBooks_PromptFrame_ReferenceLabel': 'Reference {{number}} - {{title}}:',
    'STMemoryBooks_PromptFrame_UnknownSpeaker': 'Unknown',
    'STMemoryBooks_PromptFrame_PreviousMemoryContextStart': '=== PREVIOUS SCENE CONTEXT (DO NOT PROCESS) ===',
    'STMemoryBooks_PromptFrame_PreviousMemoryContextInstruction': 'These are previous memories for context only. Do NOT include them in your new memory:',
    'STMemoryBooks_PromptFrame_ContextLabel': 'Context {{number}} - {{title}}:',
    'STMemoryBooks_PromptFrame_KeywordsLabel': 'Keywords',
    'STMemoryBooks_PromptFrame_PreviousMemoryContextEnd': '=== END PREVIOUS SCENE CONTEXT - PROCESS ONLY THE SCENE BELOW ===',
    'STMemoryBooks_PromptFrame_SceneTranscriptStart': '=== SCENE TRANSCRIPT ===',
    'STMemoryBooks_PromptFrame_SceneTranscriptEnd': '=== END SCENE ===',
    'STMemoryBooks_PromptFrame_SidePriorEntryStart': '=== PRIOR ENTRY ===',
    'STMemoryBooks_PromptFrame_SidePreviousContextStart': '=== PREVIOUS SCENE CONTEXT (DO NOT PROCESS) ===',
    'STMemoryBooks_PromptFrame_SidePreviousContextInstruction': 'These are previous memories for context only. Do NOT include them in your new output.',
    'STMemoryBooks_PromptFrame_SidePreviousContextEnd': '=== END PREVIOUS SCENE CONTEXT ===',
    'STMemoryBooks_PromptFrame_SideSceneTextStart': '=== SCENE TEXT ===',
    'STMemoryBooks_PromptFrame_SideResponseFormatStart': '=== RESPONSE FORMAT ===',
    'STMemoryBooks_SidePrompt_PlaceholderPrompt': 'This is a placeholder prompt.',
    'STMemoryBooks_GroupConsolidation_GapPrompt': 'Some summaries are omitted because {{characterName}} did not participate in them. Treat each omission as a chronological gap, not as context the listed character or characters should know.',
    'STMemoryBooks_GroupConsolidation_GapTitle': 'Skipped summaries before {{number}}',
    'STMemoryBooks_TopicalClip_PromptMissingSourceMemories': 'The Topical Clip prompt must include {{SOURCE_MEMORIES}}.',
    'STMemoryBooks_TopicalClip_GenerateDraft': 'Generate Draft',
    'STMemoryBooks_TopicalClip_Save': 'Save Topical Clip',
    'STMemoryBooks_TopicalClip_Draft': 'Generated draft',
    'STMemoryBooks_TopicalClip_NoMemories': 'No STMB memory entries were found in this Memory Book.',
    'STMemoryBooks_TopicalClip_EmptyTopic': 'Topic is required.',
    'STMemoryBooks_TopicalClip_EmptyKeywords': 'Keywords are required.',
    'STMemoryBooks_TopicalClip_NoTargetEntry': 'Choose an entry to update.',
    'STMemoryBooks_TopicalClip_EmptyDraft': 'Generated draft is empty.',
    'STMemoryBooks_TopicalClip_SaveSuccess': 'Topical Clip saved to Memory Book.',
    'STMemoryBooks_TopicalClip_UpdateSuccess': 'Topical Clip entry updated.',
    'STMemoryBooks_TopicalClip_SaveFailed': 'Failed to save Topical Clip.',
    'STMemoryBooks_TopicalClip_DuplicateCreateTitle': 'An entry with this title already exists. Choose update mode or use a different topic/title.',
    'STMemoryBooks_TopicalClip_Failed': 'Topical Clip generation failed.',
    'STMemoryBooks_TopicalClip_NoNewMemories': 'No new STMB memory entries were found for this Topical Clip.',
    'STMemoryBooks_TopicalClip_RebuildAll': 'Rebuild from all source memories',
    'STMemoryBooks_TopicalClip_UseSelectedMemories': 'Use only selected memories',
    'STMemoryBooks_TopicalClip_SourceMemoryPicker': 'Source memories',
    'STMemoryBooks_TopicalClip_NoSelectedMemories': 'Select at least one source memory.',
    'STMemoryBooks_TopicalClip_MetadataMissing': 'This entry has no Topical Clip run history. The first update will use all eligible source memories.',
    'STMemoryBooks_TopicalClip_Diagnostics': 'Eligible source memories: {{eligible}}. Source memories to use: {{used}}. Token warning threshold: {{threshold}}.',
    'STMemoryBooks_TopicalClip_EstimatedTokens': 'Estimated request tokens: {{tokens}}. Eligible source memories: {{eligible}}. Source memories to use: {{used}}. Token warning threshold: {{threshold}}.',
    'STMemoryBooks_TopicalClip_TokenWarningTitle': 'Topical Clip token warning',
    'STMemoryBooks_TopicalClip_TokenWarningMessage': 'This Topical Clip request is estimated at {{tokens}} tokens, above the warning threshold of {{threshold}}. Eligible source memories: {{eligible}}. Source memories to use: {{used}}.',
    'STMemoryBooks_TopicalClip_TokenWarningAdvice': 'Raise the token warning threshold in settings, reduce source memories later, or allow this one run to continue.',
    'STMemoryBooks_TopicalClip_RunOnceAnyway': 'Run Once Anyway',
    'STMemoryBooks_TopicalClip_DraftReady': 'Draft generated. Review and edit before saving.',
    'STMemoryBooks_TopicalClip_TargetChanged': 'The selected Clip changed after draft generation.',
    'STMemoryBooks_TopicalClip_TargetChangedTitle': 'Selected Clip changed',
    'STMemoryBooks_TopicalClip_TargetChangedMessage': 'The selected Clip changed after this draft was generated. Create a new Topical Clip entry instead, or abort without saving.',
    'STMemoryBooks_TopicalClip_CreateNewInstead': 'Create New Entry',
    'STMemoryBooks_Entry': 'Entry',
    'STMemoryBooks_Tokens': 'Tokens',
    'STMemoryBooks_Action': 'Action',
    'STMemoryBooks_Jobs_Title': 'Memory Books Jobs',
    'STMemoryBooks_Jobs_Memory': 'Memory',
    'STMemoryBooks_Jobs_Consolidation': 'Consolidation',
    'STMemoryBooks_Jobs_SidePrompt': 'Side Prompt',
    'STMemoryBooks_Jobs_Queued': 'Queued',
    'STMemoryBooks_Jobs_Running': 'Running',
    'STMemoryBooks_Jobs_CapturingScene': 'Capturing scene',
    'STMemoryBooks_Jobs_AssemblingPrompt': 'Assembling prompt',
    'STMemoryBooks_Jobs_Generating': 'Generating',
    'STMemoryBooks_Jobs_AwaitingApproval': 'Awaiting approval',
    'STMemoryBooks_Jobs_NeedsReview': 'Needs review',
    'STMemoryBooks_Jobs_Saving': 'Saving',
    'STMemoryBooks_Jobs_PostSave': 'Post-save',
    'STMemoryBooks_Jobs_PostSaveRunningSidePrompts': 'Running after-memory side prompts',
    'STMemoryBooks_Jobs_Completed': 'Completed',
    'STMemoryBooks_Jobs_Failed': 'Failed',
    'STMemoryBooks_Jobs_Blocked': 'Blocked',
    'STMemoryBooks_Jobs_Skipped': 'Skipped',
    'STMemoryBooks_Jobs_Canceled': 'Canceled',
    'STMemoryBooks_Jobs_ActiveSummary': '{{count}} active job(s)',
    'STMemoryBooks_Jobs_ReviewSummary': '{{count}} need review',
    'STMemoryBooks_Jobs_NoActive': 'No active jobs',
    'STMemoryBooks_Jobs_DismissCompleted': 'Dismiss completed',
    'STMemoryBooks_Jobs_Empty': 'No Memory Books jobs.',
    'STMemoryBooks_Jobs_Cancel': 'Cancel',
    'STMemoryBooks_Jobs_Retry': 'Retry',
    'STMemoryBooks_Jobs_RetryAll': 'Retry All',
    'STMemoryBooks_Jobs_RetryMemory': 'Retry Memory',
    'STMemoryBooks_Jobs_Lorebook': 'Lorebook',
    'STMemoryBooks_Jobs_MessageRange': 'Messages — Start: {{start}} · End: {{end}}',
    'STMemoryBooks_Jobs_MemoryQueued': 'Memory job queued.',
    'STMemoryBooks_Jobs_ConsolidationQueued': 'Consolidation job queued.',
    'STMemoryBooks_Jobs_FinishBeforeChatChangeWarning': 'Let Memory Books jobs finish before changing chats. Auto-memory and auto-consolidation prompts are only reliable in the current chat.',
    'STMemoryBooks_Jobs_ChatChangedActiveWarning': 'Memory Books jobs are still active. Auto-memory and auto-consolidation prompts may not run until you return or another trigger occurs.',
    'STMemoryBooks_Jobs_TopInfoBarMissingNotice': 'Chat Top Bar is either disabled or not installed.\n\nThe optional Memory Books job queue uses Chat Top Bar to show the Jobs button and queue drawer. Chat Top Bar is an official SillyTavern extension by Cohee1207.\n\nInstall or enable Chat Top Bar to use job queueing. If you do not want to use Chat Top Bar, STMB will still work normally; only the job queue function will be unavailable.\n\nOfficial extension:\nhttps://github.com/SillyTavern/Extension-TopInfoBar',
    'STMemoryBooks_Jobs_TopInfoBarInstall': 'Install Chat Top Bar',
    'STMemoryBooks_Jobs_TopInfoBarMissingDismiss': 'Dismiss and never show this notification again.',
    'STMemoryBooks_Clip_ReviewEntriesTitle': 'Compaction',
    'STMemoryBooks_Clip_NoReviewableEntries': 'No STMB Clip or SidePrompt entries were found in the current Memory Book.',
    'STMemoryBooks_Clip_ErrorEmptyHeadline': 'Entry title / section headline cannot be empty.',
    'STMemoryBooks_Clip_ErrorInvalidHeadlineControl': 'Entry title / section headline cannot contain newlines or control characters.',
    'STMemoryBooks_Clip_ErrorInvalidHeadlineSuffix': 'Entry title / section headline cannot contain [STMB Clip].',
    'STMemoryBooks_Clip_ErrorInvalidHeadlineMarker': 'Entry title / section headline cannot contain ===.',
    'STMemoryBooks_Clip_ErrorEmptySelectedText': 'Selected text cannot be empty.',
    'STMemoryBooks_Clip_ErrorMissingEndMarker': 'Expected clip end marker was not found.',
    'STMemoryBooks_Clip_ErrorDuplicateTitle': 'A clip entry with this title already exists.',
    'STMemoryBooks_Clip_ErrorEntryNotFound': 'Selected clip entry was not found.',
    'STMemoryBooks_Clip_ErrorKeywordsRequired': 'Keyword-activated clip entries require at least one keyword.',
    'STMemoryBooks_Clip_ErrorCreateEntryFailed': 'Failed to create clip entry.',
    'STMemoryBooks_EstimatedTokens': 'Estimated tokens',
    'STMemoryBooks_MostlyHiddenSceneWarning': 'More than 50% of the messages in this scene are hidden. Please ensure that the scene selection is correct.',
    'STMemoryBooks_NoSceneMarkers': 'No scene markers set. Use the chevron buttons in chat messages to mark start (►) and end (◄) points.',
    'STMemoryBooks_NoVisibleMessages': 'The selected scene contains only hidden messages. Was this scene previously processed? Either unhide the messages or enable "Unhide hidden messages for memory generation" in General Settings.',

    // Memory Status
    'STMemoryBooks_MemoryStatus': 'Memory Status',
    'STMemoryBooks_ProcessedUpTo': 'Processed up to message',
    'STMemoryBooks_LastProcessedManuallySet': 'last processed message manually set to',
    'STMemoryBooks_NoMemoriesProcessed': 'No memories have been processed for this chat yet',
    'STMemoryBooks_SinceVersion': '(since updating to version 3.6.2 or higher.)',
    'STMemoryBooks_AutoSummaryNote': 'Please note that Auto-Summary requires you to "prime" every chat with at least one manual memory. After that, summaries will be made automatically.',
    
    // /stmb-set-highest command
    'STMemoryBooks_Slash_SetHighest_Help': 'Manually set the highest processed message index for this chat. Usage: /stmb-set-highest <N|none>',
    'STMemoryBooks_Slash_SetHighest_ArgDesc': 'Message index (0-based) or "none" to reset',
    'STMemoryBooks_SetHighest_MissingArg': 'Missing argument. Use: /stmb-set-highest <N|none>',
    'STMemoryBooks_SetHighest_InvalidArg': 'Invalid argument. Use: /stmb-set-highest <N|none>',
    'STMemoryBooks_SetHighest_NoMessages': 'There are no messages in this chat yet.',
    'STMemoryBooks_SetHighest_Cleared': 'Last processed message cleared (no memories processed).',
    'STMemoryBooks_SetHighest_OutOfRange': 'Message IDs out of range. Valid range: 0-{{max}}',
    'STMemoryBooks_SetHighest_Clamped': 'Highest message is {{max}}, so last message processed has been set to {{max}}.',
    'STMemoryBooks_SetHighest_SetTo': 'Last processed message manually set to #{{value}}.',
    'STMemoryBooks_Slash_Stop_Help': 'Stop all in-flight STMB generation everywhere. Usage: /stmb-stop',
    'STMemoryBooks_Stop_Stopped': 'STMB generation manually stopped by user.',
    'STMemoryBooks_Stop_None': 'STMB stop issued, but no generation is in progress.',

    // Preferences Section
    'STMemoryBooks_Preferences': 'General Settings',
    'STMemoryBooks_AlwaysUseDefault': 'Always use default profile (no confirmation prompt)',
    'STMemoryBooks_ShowMemoryPreviews': 'Show memory previews',
    'STMemoryBooks_ShowMemoryPreviewsTooltip': 'Shows previews for memories and side prompts returned from the AI.',
    'STMemoryBooks_ShowNotifications': 'Show notifications',
    'STMemoryBooks_ShowFloatingClipButton': 'Show floating Clip button when text is highlighted',
    'STMemoryBooks_MemoryBoundaryMode': 'Memory boundary indicator',
    'STMemoryBooks_MemoryBoundaryModeDesc': 'Show a chat divider, a jump button, or both at the Memory Books processed boundary.',
    'STMemoryBooks_MemoryBoundaryModeOff': 'Off',
    'STMemoryBooks_MemoryBoundaryModeDivider': 'Memory boundary',
    'STMemoryBooks_MemoryBoundaryModeButton': 'Jump button',
    'STMemoryBooks_MemoryBoundaryModeBoth': 'Memory boundary + jump button',
    'STMemoryBooks_MemoryBoundaryLabel': 'Memory Books boundary',
    'STMemoryBooks_JumpToUnprocessedMemory': 'Jump to first unprocessed message',
    'STMemoryBooks_NoMemoriesProcessedYet': 'No memories have been processed for this chat yet.',
    'STMemoryBooks_TargetNotRendered': 'Highest memory is #{{messageId}}. Scroll up or load more messages to reach it.',
    'STMemoryBooks_UnhideBeforeMemory': 'Unhide hidden messages for memory generation (runs /unhide X-Y)',

    // Manual Mode
    'STMemoryBooks_EnableManualMode': 'Enable Manual Lorebook Mode',
    'STMemoryBooks_ManualModeDesc': 'When enabled, you must specify a lorebook for memories instead of using the one bound to the chat.',

    // Auto-Create Lorebook
    'STMemoryBooks_AutoCreateLorebook': 'Auto-create lorebook if none exists',
    'STMemoryBooks_AutoCreateLorebookDesc': 'When enabled, automatically creates and binds a lorebook to the chat if none exists.',
    'STMemoryBooks_CopyMemoryBooksOnBranch': 'Copy Memory Books when branching',
    'STMemoryBooks_CopyMemoryBooksOnBranchDesc': 'When enabled, new chat branches receive independent copies of their active chat-bound or manual Memory Books.',
    'STMemoryBooks_BranchCopySuccess': 'Created and bound branch Memory Book "{{name}}".',
    'STMemoryBooks_BranchCopySuccessMultiple': 'Created and bound {{count}} branch Memory Books for "{{chat}}".',
    'STMemoryBooks_BranchCopyNoBinding': 'Branch created, but no active Memory Book was bound, so nothing was copied.',
    'STMemoryBooks_BranchCopyFailed': 'Could not copy Memory Books for the new branch. Its Memory Book bindings were cleared to protect the originals: {{message}}',
    'STMemoryBooks_BranchCopyLoadFailed': 'Memory Book "{{name}}" could not be loaded.',
    'STMemoryBooks_BranchCopyCreateFailed': 'Memory Book copy "{{name}}" was not created.',
    'STMemoryBooks_BranchCopyWorking': 'Copying branch Memory Books. Please do not switch chats until this finishes.',
    'STMemoryBooks_BranchCopyChatChanged': 'Branch Memory Book copying stopped because the active chat changed.',
    'STMemoryBooks_LorebookNameTemplate': 'Lorebook Name Template:',
    'STMemoryBooks_LorebookNameTemplateDesc': 'Template for auto-created lorebook names. Supports {{char}}, {{user}}, {{chat}} placeholders.',
    'STMemoryBooks_LorebookNameTemplatePlaceholder': 'LTM - {{char}} - {{chat}}',

    // Lorebook Configuration
    'STMemoryBooks_CurrentLorebookConfig': 'Current Lorebook Configuration',
    'STMemoryBooks_Mode': 'Mode:',
    'STMemoryBooks_ActiveLorebook': 'Active Lorebook:',
    'STMemoryBooks_NoneSelected': 'None selected',
    'STMemoryBooks_UsingChatBound': 'Using chat-bound lorebook',
    'STMemoryBooks_NoChatBound': 'No chat-bound lorebook. Memories will require lorebook selection.',
    'STMemoryBooks_NoManualLorebookSelected': 'No manual lorebook is currently selected for this chat.',
    'STMemoryBooks_NoChatLorebookSelected': 'No chat-bound lorebook is currently selected.',
    'STMemoryBooks_CreateLorebookToContinue': 'Create a new lorebook to continue.',
    'STMemoryBooks_NoExistingLorebooksAvailable': 'No existing lorebooks are available to select.',
    'STMemoryBooks_MemoryLorebookMissingTitle': 'Memory Lorebook Missing',
    'STMemoryBooks_CreateNewLorebookButton': 'Create New Lorebook',
    'STMemoryBooks_SelectExistingLorebookButton': 'Select Existing Lorebook',
    'STMemoryBooks_LorebookRecoveryCancelled': 'Lorebook recovery cancelled.',
    'STMemoryBooks_UnableToResolveValidLorebook': 'Unable to resolve a valid lorebook.',
    'STMemoryBooks_Error_NoValidLorebookAvailable': 'No valid lorebook available.',
    'STMemoryBooks_Clear': 'Clear',
    'STMemoryBooks_GroupCharacterLorebooks': 'Group Character Lorebooks',
    'STMemoryBooks_GroupChatSettings': 'Group Chat',
    'STMemoryBooks_CharacterAwareMemories': 'character-aware memories',
    'STMemoryBooks_CharacterAwareMemoriesTooltip': 'Filter group-chat memories to participating characters. When unchecked, use ordinary single-book processing without character filters, participant selection, character copies, or separate group/character prompts. Existing entries keep their filters until rewritten.',
    'STMemoryBooks_SeparateGroupSidePrompts': 'Use separate group side prompts',
    'STMemoryBooks_SeparateGroupSidePromptsTooltip': 'Use the group side-prompt default for automatic runs. When unchecked, inherit the solo default. Explicit per-chat selections still apply. Independent of character-aware memories.',
    'STMemoryBooks_CharacterAwareDisabled': 'Disabled and not applied because ‘character-aware memories’ is unchecked in General Settings.',
    'STMemoryBooks_SeparateGroupSidePromptsDisabled': 'Disabled and not applied because ‘Use separate group side prompts’ is unchecked in General Settings.',
    'STMemoryBooks_GroupCharacterLorebooksDesc': 'Select a lorebook for every group member. The same character lorebook may be selected more than once. If STLO is available, separate character books also receive speaking filters; clearing a selection retains any existing STLO filter.',
    'STMemoryBooks_GroupCharacterLorebooksRequiresSTLO': 'Individual lorebook designation requires SillyTavern-LorebookOrdering.',
    'STMemoryBooks_GroupLorebooksNoMembers': 'No group members are available for manual lorebook setup.',
    'STMemoryBooks_GroupManualLorebooksIncomplete': 'Group manual lorebooks are incomplete: {{details}}',
    'STMemoryBooks_GroupManualLorebookMissing': '{{name}}: no lorebook selected',
    'STMemoryBooks_GroupManualLorebookDeleted': '{{name}}: "{{lorebookName}}" not found',
    'STMemoryBooks_GroupManualLorebookCanonicalConflict': '{{name}}: the group Memory Book "{{lorebookName}}" cannot also be a character Memory Book',
    'STMemoryBooks_GroupCharacterLorebookStloSyncFailed': 'Failed to update STLO character filters for "{{lorebookName}}": {{message}}',
    'STMemoryBooks_CharacterLorebookUnavailableGroupBook': 'Unavailable group Memory Book: {{name}}',
    'STMemoryBooks_GroupMemberLorebookSet': '{{name}} manual lorebook set to "{{lorebookName}}"',
    'STMemoryBooks_GroupMemberLorebookCleared': '{{name}} manual lorebook cleared',
    'STMemoryBooks_GroupMemberLorebookClearedStloRetained': '{{name}} manual lorebook cleared. Its STLO character filter was retained; remove it in STLO if it is no longer needed.',
    'STMemoryBooks_ManualLorebookUnavailableCharacterBook': 'Unavailable character Memory Book: {{name}}',
    'STMemoryBooks_ManualLorebookCharacterConflict': 'A character Memory Book cannot also be the main group Memory Book.',
    'STMemoryBooks_PleaseSelectGroupLorebookForManualMode': 'Please select a group lorebook for manual mode',
    'STMemoryBooks_GroupParticipants_Title': 'Confirm memory participants',
    'STMemoryBooks_GroupParticipants_Desc': 'Select the characters this memory applies to. If none are selected, it will apply to every group character.',
    'STMemoryBooks_GroupParticipants_DetectionFailed': 'Automatic participant detection failed for this scene. Confirm which group characters were present before proceeding.',
    'STMemoryBooks_GroupParticipants_AutoAccept': 'Automatically accept detected participants in future',
    'STMemoryBooks_GroupConsolidation_PartialTitle': 'Some lorebooks are below the threshold',
    'STMemoryBooks_GroupConsolidation_PartialDesc': 'Some bound lorebooks do not have enough eligible entries to create a {{targetLabel}}. Continue with the ready lorebooks?',
    'STMemoryBooks_GroupConsolidation_CreatedMany': 'Created {{count}} consolidated summaries across bound lorebooks.',
    'STMemoryBooks_GroupConsolidation_PreviewSingleWarning': 'Consolidation previews currently review the group lorebook only. Disable previews or enable background jobs to process all bound lorebooks together.',
    'STMemoryBooks_GroupConsolidation_RemainingCanceled': 'Remaining consolidation canceled.',
    'STMemoryBooks_Jobs_ConsolidationQueuedMany': '{{count}} consolidation jobs queued.',
    'STMemoryBooks_Ready': 'Ready',
    'STMemoryBooks_Skipped': 'Skipped',
    'STMemoryBooks_Continue': 'Continue',

    // Scene Options
    'STMemoryBooks_AllowSceneOverlap': 'Allow scene overlap',
    'STMemoryBooks_AllowSceneOverlapTooltip': 'By default, STMB avoids message ID overlap between memories. Select this box to skip that check.',
    'STMemoryBooks_AllowSceneOverlapDesc': 'Check this box to skip checking for overlapping memories/scenes.',
    'STMemoryBooks_RefreshEditor': 'Refresh lorebook editor after adding memories',
    'STMemoryBooks_MaxTokens': 'Max Response Tokens:',
    'STMemoryBooks_MaxTokensDesc': 'Maximum number of tokens to use for memory summaries. Enter \'0\' to default to Chat Completion preset settings.',

    // Auto-Summary
    'STMemoryBooks_AutoSummaryEnabled': 'Auto-create memory summaries',
    'STMemoryBooks_AutoSummaryDesc': 'Automatically run /nextmemory after a specified number of messages.',
    'STMemoryBooks_AutoSummaryWarnTooltip': 'Warning: enabling Auto-Summary may create one large memory from the existing backlog. Use /stmb-set-highest <N|none> to control the baseline.',
    'STMemoryBooks_AutoSummaryInterval': 'Auto-Summary Interval:',
    'STMemoryBooks_AutoSummaryIntervalDesc': 'Number of messages after which to automatically create a memory summary.',
    'STMemoryBooks_AutoSummaryBuffer': 'Auto-Summary Buffer:',
    'STMemoryBooks_AutoSummaryBufferDesc': 'Delay auto-summary by X messages (belated generation). Default 2, max 50.',
    'STMemoryBooks_AutoConsolidationEnabled': 'Prompt for consolidation when a tier is ready',
    'STMemoryBooks_AutoConsolidationDesc': 'Shows a yes/no prompt when any selected summary tier has enough eligible source entries. Uses each tier\'s saved minimum.',
    'STMemoryBooks_AutoConsolidationTier': 'Auto-Consolidation Tiers:',
    'STMemoryBooks_AutoConsolidationTierDesc': 'Choose which summary tiers should trigger the confirmation prompt.',
    'STMemoryBooks_AutoConsolidationTierPlaceholder': 'Select tiers…',
    'STMemoryBooks_AutoConsolidationPrompt_Title': 'Consolidation Available',
    'STMemoryBooks_AutoConsolidationPrompt_Body': 'You now have {{count}} eligible {{sourcePlural}}. That meets the minimum of {{min}} needed to create a {{targetLabel}}.',
    'STMemoryBooks_AutoConsolidationPrompt_Question': 'Open Consolidate Memories now?',
    'STMemoryBooks_OpenConsolidation': 'Open Consolidation',
    'STMemoryBooks_Later': 'Later',

    // Auto-Summary Popup and Messages
    'STMemoryBooks_AutoSummaryReadyTitle': 'Auto-Summary Ready',
    'STMemoryBooks_AutoSummaryNoAssignedLorebook': 'Auto-summary is enabled but there is no assigned lorebook for this chat.',
    'STMemoryBooks_AutoSummarySelectOrPostponeQuestion': 'Would you like to select a lorebook for memory storage, or postpone this auto-summary?',
    'STMemoryBooks_PostponeLabel': 'Postpone for how many messages?',
    'STMemoryBooks_Postpone10': '10 messages',
    'STMemoryBooks_Postpone20': '20 messages',
    'STMemoryBooks_Postpone30': '30 messages',
    'STMemoryBooks_Postpone40': '40 messages',
    'STMemoryBooks_Postpone50': '50 messages',
    'STMemoryBooks_Button_SelectLorebook': 'Select Lorebook',
    'STMemoryBooks_Button_Postpone': 'Postpone',
    'STMemoryBooks_Error_NoLorebookSelectedForAutoSummary': 'No lorebook selected for auto-summary.',
    'STMemoryBooks_Info_AutoSummaryPostponed': 'Auto-summary postponed for {{count}} messages.',
    'STMemoryBooks_Error_NoLorebookForAutoSummary': 'No lorebook available for auto-summary.',
    'STMemoryBooks_Error_SelectedLorebookNotFound': 'Selected lorebook "{{name}}" not found.',
    'STMemoryBooks_Error_FailedToLoadSelectedLorebook': 'Failed to load the selected lorebook.',

    // Memory Count Options
    'STMemoryBooks_DefaultMemoryCount': 'Default Previous Memories Count:',
    'STMemoryBooks_DefaultMemoryCountDesc': 'Default number of previous memories to include as context when creating new memories.',
    'STMemoryBooks_MemoryCount0': 'None (0 memories)',
    'STMemoryBooks_MemoryCount1': 'Last 1 memory',
    'STMemoryBooks_MemoryCount2': 'Last 2 memories',
    'STMemoryBooks_MemoryCount3': 'Last 3 memories',
    'STMemoryBooks_MemoryCount4': 'Last 4 memories',
    'STMemoryBooks_MemoryCount5': 'Last 5 memories',
    'STMemoryBooks_MemoryCount6': 'Last 6 memories',
    'STMemoryBooks_MemoryCount7': 'Last 7 memories',

    // Auto-Hide Options
    'STMemoryBooks_AutoHideMode': 'Auto-hide messages after adding memory:',
    'STMemoryBooks_AutoHideModeDesc': 'Choose what messages to automatically hide after creating a memory.',
    'STMemoryBooks_AutoHideNone': 'Do not auto-hide',
    'STMemoryBooks_AutoHideAll': 'Auto-hide all messages up to the last memory',
    'STMemoryBooks_AutoHideLast': 'Auto-hide only messages in the last memory',

    // Unhidden Count
    'STMemoryBooks_UnhiddenCount': 'Messages to leave unhidden:',
    'STMemoryBooks_UnhiddenCountDesc': 'Number of recent messages to leave visible when auto-hiding (0 = hide all up to scene end)',
    'STMemoryBooks_TokenSaving': 'Token Saving (Hide/Unhide Messages)',

    // Automatic Memories
    'STMemoryBooks_AutoMemory': 'Automatic Memories',

    // Token Warning
    'STMemoryBooks_TokenWarning': 'Token Warning Threshold:',
    'STMemoryBooks_TokenWarningDesc': 'Show confirmation dialog when estimated total tokens to be sent to the AI exceed this threshold. Default: 30,000',

    // Title Format
    'STMemoryBooks_TitleFormat': 'Memory Title Format:',
    'STMemoryBooks_CustomTitleFormat': 'Custom Title Format...',
    'STMemoryBooks_EnterCustomFormat': 'Enter custom format',
    'STMemoryBooks_TitleFormatDesc': 'Use [0], [00], [000] for auto-numbering. Available: {{title}}, {{scene}}, {{char}}, {{groupname}}, {{present}}, {{user}}, {{messages}}, {{profile}}, {{date}}, {{time}}',

    // Profiles
    'STMemoryBooks_Profiles': 'Memory Profiles:',
    'STMemoryBooks_Profile_CurrentST': 'Current SillyTavern Settings',
    'STMemoryBooks_Default': '(Default)',
    'STMemoryBooks_ProfileSettings': 'Profile Settings:',
    'STMemoryBooks_Provider': 'Provider',
    'STMemoryBooks_Model': 'Model',
    'STMemoryBooks_Temperature': 'Temperature',
    'STMemoryBooks_ViewPrompt': 'View Prompt',
    'STMemoryBooks_ProfileActions': 'Profile Actions:',
    'STMemoryBooks_extraFunctionButtons': 'Import/Export Profiles:',
    'STMemoryBooks_promptManagerButtons': 'Settings',
    'STMemoryBooks_PromptManagerButtonsHint': 'Use the buttons below to explore customization options.',
    'STMemoryBooks_FailedToOpenSettings': 'Failed to open settings',
    'STMemoryBooks_FailedToOpenAutomaticMemoriesSettings': 'Failed to open Automatic Memories settings',

    // Confirmation Popup
    'STMemoryBooks_CreateMemory': 'Create Memory',
    'STMemoryBooks_ScenePreview': 'Scene Preview:',
    'STMemoryBooks_UsingProfile': 'Using Profile',
    'STMemoryBooks_LargeSceneWarning': 'Large scene',
    'STMemoryBooks_MayTakeTime': 'may take some time to process.',
    'STMemoryBooks_AdvancedOptionsHint': 'Click "Advanced Options" to customize prompt, context memories, or API settings.',

    // Advanced Options Popup
    'STMemoryBooks_AdvancedOptions': 'Advanced Memory Options',
    'STMemoryBooks_SceneInformation': 'Scene Information:',
    'STMemoryBooks_Total': 'total',
    'STMemoryBooks_BaseTokens': 'Base tokens',
    'STMemoryBooks_TotalTokens': 'Total tokens',
    'STMemoryBooks_Profile': 'Profile',
    'STMemoryBooks_ChangeProfileDesc': 'Change the profile to use different base settings.',
    'STMemoryBooks_MemoryCreationPrompt': 'Memory Creation Prompt:',
    'STMemoryBooks_CustomizePromptDesc': 'Customize the prompt used to generate this memory.',
    'STMemoryBooks_MemoryPromptPlaceholder': 'Memory creation prompt',
    'STMemoryBooks_IncludePreviousMemories': 'Include Previous Memories as Context:',
    'STMemoryBooks_PreviousMemoriesDesc': 'Previous memories provide context for better continuity.',
    'STMemoryBooks_Found': 'Found',
    'STMemoryBooks_ExistingMemorySingular': 'existing memory in lorebook.',
    'STMemoryBooks_ExistingMemoriesPlural': 'existing memories in lorebook.',
    'STMemoryBooks_NoMemoriesFound': 'No existing memories found in lorebook.',

    // API Override
    'STMemoryBooks_APIOverride': 'API Override Settings:',
    'STMemoryBooks_CurrentSTSettings': 'Current SillyTavern Settings:',
    'STMemoryBooks_API': 'API',
    'STMemoryBooks_UseCurrentSettings': 'Use current SillyTavern settings instead of profile settings',
    'STMemoryBooks_OverrideDesc': 'Override the profile\'s model and temperature with your current SillyTavern settings.',
    'STMemoryBooks_SaveAsNewProfile': 'Save as New Profile:',
    'STMemoryBooks_ProfileName': 'Profile Name:',
    'STMemoryBooks_SaveProfileDesc': 'Your current settings differ from the selected profile. Save them as a new profile.',
    'STMemoryBooks_EnterProfileName': 'Enter new profile name',
    'STMemoryBooks_LargeSceneWarningShort': '⚠️ Large scene may take some time to process.',

    // Memory Preview
    'STMemoryBooks_MemoryPreview': '📖 Memory Preview',
    'STMemoryBooks_MemoryPreviewDesc': 'Review the generated memory below. You can edit the content while preserving the structure.',
    'STMemoryBooks_MemoryTitle': 'Memory Title:',
    'STMemoryBooks_MemoryTitlePlaceholder': 'Memory title',
    'STMemoryBooks_MemoryContent': 'Memory Content:',
    'STMemoryBooks_MemoryContentPlaceholder': 'Memory content',
    'STMemoryBooks_Keywords': 'Keywords:',
    'STMemoryBooks_KeywordsDesc': 'Separate keywords with commas',
    'STMemoryBooks_KeywordsPlaceholder': 'keyword1, keyword2, keyword3',
    'STMemoryBooks_UnknownProfile': 'Unknown Profile',

    // Prompt Manager
    'STMemoryBooks_PromptManager_Title': '🧩 Summary Prompt Manager',
    'STMemoryBooks_PromptManager_Desc': 'Manage your summary generation prompts. All presets are editable.',
    'STMemoryBooks_PromptManager_Search': 'Search presets...',
    'STMemoryBooks_PromptManager_DisplayName': 'Display Name',
    'STMemoryBooks_PromptManager_DateCreated': 'Date Created',
    'STMemoryBooks_PromptManager_New': '➕ New Preset',
    'STMemoryBooks_PromptManager_Edit': '✏️ Edit',
    'STMemoryBooks_PromptManager_Duplicate': '📋 Duplicate',
    'STMemoryBooks_PromptManager_Delete': '🗑️ Delete',
    'STMemoryBooks_PromptManager_Export': '📤 Export JSON',
    'STMemoryBooks_PromptManager_Import': '📥 Import JSON',
    'STMemoryBooks_PromptManager_ApplyToProfile': '✅ Apply to Selected Profile',
    'STMemoryBooks_PromptManager_NoPresets': 'No presets available',

    // Profile Editor - Preset management
    'STMemoryBooks_Profile_MemoryMethod': 'Memory Creation Method:',
    'STMemoryBooks_Profile_UseGroupSpecificPrompts': 'Use separate group and character prompts in group chats',
    'STMemoryBooks_Profile_UseGroupSpecificPromptsDesc': 'When enabled, group-chat memories use the group prompt for the group lorebook and the character prompt for character-focused targets.',
    'STMemoryBooks_Profile_GroupPreset': 'Group Summary Prompt:',
    'STMemoryBooks_Profile_CharacterPreset': 'Character Summary Prompt:',
    'STMemoryBooks_Profile_PresetSelectDesc': 'Choose a preset. Create and edit presets in the Summary Prompt Manager.',
    'STMemoryBooks_CustomPromptManaged': 'Custom prompts are now controlled by the Summary Prompt Manager.',
    'STMemoryBooks_OpenPromptManager': '🧩 Open Summary Prompt Manager',
    'STMemoryBooks_MoveToPreset': '📌 Move Current Custom Prompt to Preset',
    'STMemoryBooks_MoveToPresetConfirmTitle': 'Move to Preset',
    'STMemoryBooks_MoveToPresetConfirmDesc': 'Create a preset from this profile\'s custom prompt, set the preset on this profile, and clear the custom prompt?',

    // Side Prompts
    'STMemoryBooks_SidePrompts_Title': '🎡 Trackers & Side Prompts',
    'STMemoryBooks_SidePrompts_Desc': 'Create and manage side prompts for trackers and other behind-the-scenes functions.',
    'STMemoryBooks_EditSidePrompt': 'Edit Side Prompt',
    'STMemoryBooks_FailedToEditSidePrompt': 'Failed to edit SidePrompt',
    'STMemoryBooks_ResponseFormatPlaceholder': 'Optional response format',
    'STMemoryBooks_PreviousMemoriesHelp': 'Number of previous memory entries to include before scene text (0 = none).',
    'STMemoryBooks_Name': 'Name',
    'STMemoryBooks_Key': 'Key',
    'STMemoryBooks_Enabled': 'Enabled',
    'STMemoryBooks_EnableSidePrompt': 'Enable Side Prompt',
    'STMemoryBooks_DisableSidePrompt': 'Disable Side Prompt',
    'STMemoryBooks_FailedToToggleSidePrompt': 'Failed to change Side Prompt enabled state.',
    'STMemoryBooks_RunOnVisibleMessageInterval': 'Run on visible message interval',
    'STMemoryBooks_IntervalVisibleMessages': 'Interval (visible messages):',
    'STMemoryBooks_RunAutomaticallyAfterMemory': 'Run automatically after memory',
    'STMemoryBooks_AllowManualRunViaSideprompt': 'Allow manual run via /sideprompt',
    'STMemoryBooks_Triggers': 'Triggers',
    'STMemoryBooks_ResponseFormatOptional': 'Response Format (optional)',
    'STMemoryBooks_OrderValue': 'Order Value',
    'STMemoryBooks_PreviousMemoriesForContext': 'Previous memories for context',
    'STMemoryBooks_Overrides': 'Overrides',
    'STMemoryBooks_OverrideDefaultMemoryProfile': 'Override default memory profile',
    'STMemoryBooks_ConnectionProfile': 'Connection Profile',
    'STMemoryBooks_NewSidePrompt': 'New Side Prompt',
    'STMemoryBooks_MySidePromptPlaceholder': 'My Side Prompt',
    'STMemoryBooks_Actions': 'Actions',
    'STMemoryBooks_None': 'None',
    'STMemoryBooks_Edit': 'Edit',
    'STMemoryBooks_Duplicate': 'Duplicate',
    'STMemoryBooks_NoSidePromptsAvailable': 'No side prompts available.',
    'STMemoryBooks_SidePrompts_New': '➕ New',
    'STMemoryBooks_SidePrompts_ExportJSON': '📤 Export JSON',
    'STMemoryBooks_SidePrompts_ImportJSON': '📥 Import JSON',
    'STMemoryBooks_SidePrompts_RecreateBuiltIns': '♻️ Recreate Built-in Side Prompts',
    'STMemoryBooks_SidePrompts_RecreateTitle': 'Recreate Built-in Side Prompts',
    'STMemoryBooks_SidePrompts_RecreateWarning': 'This will overwrite the built-in Side Prompts (Plotpoints, Status, Cast of Characters, Assess) with the current locale versions. Custom/user-created prompts are not touched. This action cannot be undone.',
    'STMemoryBooks_SidePrompts_RecreateOk': 'Recreate',
    'STMemoryBooks_SidePrompts_RecreateSuccess': 'Recreated {{count}} built-in side prompts from current locale',
    'STMemoryBooks_SidePrompts_RecreateFailed': 'Failed to recreate built-in side prompts',
    'STMemoryBooks_SidePrompts_MaxConcurrentLabel': 'Max concurrent side prompts',
    'STMemoryBooks_SidePrompts_MaxConcurrentHelp': 'This controls how many side prompts can be running at one time. Lower this value if you have a slow connection or are running into rate limits. Default: 3',
    'STMemoryBooks_AfterMemorySidePromptMode': 'After-memory side prompt mode for this chat',
    'STMemoryBooks_UseIndividuallyEnabledSidePrompts': 'Use individually-enabled side prompts',
    'STMemoryBooks_InheritSoloSidePromptDefault': 'Inherit solo chat default',
    'STMemoryBooks_InheritGroupSidePromptDefault': 'Inherit group chat default',
    'STMemoryBooks_SidePromptSetModeHelp': 'Inherit uses the matching solo or group default. You can explicitly use individually-enabled side prompts or select a specific set for this chat.',
    'STMemoryBooks_SidePromptSetModeSaved': 'After-memory side prompt mode saved for this chat.',
    'STMemoryBooks_DefaultAfterMemorySidePromptSets': 'Default After-Memory Side Prompt Sets',
    'STMemoryBooks_DefaultAfterMemorySidePromptSetsHelp': 'Chats without a per-chat override inherit the matching default. An empty selection uses individually-enabled side prompts.',
    'STMemoryBooks_DefaultSoloSidePromptSet': 'Default for solo chats',
    'STMemoryBooks_DefaultGroupSidePromptSet': 'Default for group chats',
    'STMemoryBooks_SidePromptSets': 'Side Prompt Sets',
    'STMemoryBooks_SidePromptSetsHelp': 'Sets define which side prompts run instead of individually-enabled after-memory side prompts when a chat selects that set.',
    'STMemoryBooks_NewSidePromptSet': 'New Set',
    'STMemoryBooks_EditSidePromptSet': 'Edit Side Prompt Set',
    'STMemoryBooks_UntitledSidePromptSet': 'Untitled Side Prompt Set',
    'STMemoryBooks_NoSidePromptSetsAvailable': 'No side prompt sets available',
    'STMemoryBooks_SetName': 'Set Name',
    'STMemoryBooks_SetEditorHelp': 'Each row runs one side prompt. You can use literal macro values or set-level macros like {{npc_1}} for /sideprompt-macroset.',
    'STMemoryBooks_AddSetItem': 'Add Row',
    'STMemoryBooks_SetItemLabel': 'Row Label / Title',
    'STMemoryBooks_SetItemLabelPlaceholder': 'Optional title for this row',
    'STMemoryBooks_MacroValues': 'Macro Values',
    'STMemoryBooks_NoRuntimeMacrosForSidePrompt': 'No runtime macros for this side prompt.',
    'STMemoryBooks_SetMacroValuePlaceholder': 'Literal value or set macro, e.g. {{npc_1}}',
    'STMemoryBooks_SidePrompt': 'Side Prompt',
    'STMemoryBooks_Items': 'Items',
    'STMemoryBooks_MoveUp': 'Move up',
    'STMemoryBooks_MoveDown': 'Move down',
    'STMemoryBooks_SidePromptSetSaved': 'Side prompt set saved.',
    'STMemoryBooks_SidePromptSetDuplicated': 'Side prompt set duplicated.',
    'STMemoryBooks_SidePromptSetDeleted': 'Side prompt set deleted.',
    'STMemoryBooks_FailedToSaveSidePromptSet': 'Failed to save side prompt set.',
    'STMemoryBooks_FailedToDuplicateSidePromptSet': 'Failed to duplicate side prompt set.',
    'STMemoryBooks_FailedToDeleteSidePromptSet': 'Failed to delete side prompt set.',
    'STMemoryBooks_DeleteSidePromptSetTitle': 'Delete Side Prompt Set',
    'STMemoryBooks_DeleteSidePromptSetConfirm': 'Delete "{{name}}"? Chats inheriting a matching default, and this chat if it explicitly uses the set, will reset to individually-enabled after-memory side prompts. Other chats with an explicit override to this set will keep a missing selection until another mode is chosen.',
    'STMemoryBooks_MissingSidePromptSetOption': 'Missing set: {{key}}',
    'STMemoryBooks_CreateSidePromptBeforeSet': 'Create a side prompt before creating a set.',
    'STMemoryBooks_SetNeedsItem': 'Add at least one side prompt to the set.',
    'STMemoryBooks_SidePromptSetMissingNoFallback': 'Selected side prompt set was not found. No after-memory side prompts were run.',
    'STMemoryBooks_SidePromptSetSkippedUnresolvedMacros': 'Skipped side prompt set items with unresolved macros: {{macros}}.',
    'STMemoryBooks_Toast_SidePromptSetNameNotProvided': 'Side prompt set name not provided. Usage: /sideprompt-set "Name" [X-Y]',
    'STMemoryBooks_Toast_SidePromptSetNotFound': 'Side prompt set not found. Check name.',
    'STMemoryBooks_Toast_NoRunnableSidePromptsInSet': 'No runnable side prompts were found in this set.',
    'STMemoryBooks_Toast_InvalidSetMessageRange': 'Invalid message range for /sideprompt-set',
    'STMemoryBooks_Toast_SidePromptSetRangeTip': 'Tip: You can run a specific range with /sideprompt-set "Name" X-Y. Running without a range uses messages since the last checkpoint.',
    'STMemoryBooks_Toast_FailedToCompileSetMessages': 'Failed to compile messages for /sideprompt-set',
    'STMemoryBooks_SidePromptSetGuide': 'SidePrompt set guide: Choose a quoted set name. Usage: /sideprompt-set "Name" [X-Y].',
    'STMemoryBooks_SidePromptMacroSetGuide': 'SidePrompt macroset guide: Choose a quoted set name, then fill any prompted macros. Usage: /sideprompt-macroset "Name" {{macro}}="value" [X-Y].',
    'STMemoryBooks_Slash_SidePromptSet_Help': 'Run side prompt set. Usage: /sideprompt-set "Name" [X-Y]',
    'STMemoryBooks_Slash_SidePromptSet_ArgDesc': 'Quoted set name, optionally followed by X-Y range',
    'STMemoryBooks_Slash_SidePromptMacroSet_Help': 'Run side prompt set with runtime macros. Usage: /sideprompt-macroset "Name" {{macro}}="value" [X-Y]',
    'STMemoryBooks_Slash_SidePromptMacroSet_ArgDesc': 'Quoted set name, then any required {{macro}}="value" assignments, optionally followed by X-Y range',
    'STMemoryBooks_ImportedSidePromptSetsDetail': '; sets: {{setsAdded}} added{{setsDetail}}',
    'STMemoryBooks_SidePromptCreated': 'SidePrompt "{{name}}" created.',
    'STMemoryBooks_FailedToCreateSidePrompt': 'Failed to create SidePrompt.',
    'STMemoryBooks_SidePromptDuplicated': 'SidePrompt "{{name}}" duplicated.',
    'STMemoryBooks_FailedToDuplicateSidePrompt': 'Failed to duplicate SidePrompt.',
    'STMemoryBooks_SidePromptDeleted': 'SidePrompt "{{name}}" deleted.',
    'STMemoryBooks_FailedToDeleteSidePrompt': 'Failed to delete SidePrompt.',
    'STMemoryBooks_SidePromptsExported': 'Side prompts exported.',
    'STMemoryBooks_FailedToExportSidePrompts': 'Failed to export side prompts.',
    'STMemoryBooks_ImportedSidePrompts': 'Imported {{count}} side prompts.',
    'STMemoryBooks_ImportedSidePromptsDetail': 'Imported side prompts: {{added}} added{{detail}}{{setDetail}}',
    'STMemoryBooks_ImportedSidePromptsRenamedDetail': ' ({{count}} renamed due to key conflicts)',
    'STMemoryBooks_RuntimeMacroImportStripped': 'Stripped automatic triggers from imported side prompts because they contain custom runtime macros: {{details}}.',
    'STMemoryBooks_FailedToImportSidePrompts': 'Failed to import side prompts.',
    'STMemoryBooks_DeleteSidePromptTitle': 'Delete Side Prompt',
    'STMemoryBooks_DeleteSidePromptConfirm': 'Are you sure you want to delete "{{name}}"?',
    'STMemoryBooks_NameEmptyKeepPrevious': 'Name was empty. Keeping previous name.',
    'STMemoryBooks_SidePrompts_NoNameProvidedUsingUntitled': 'No name provided. Using "Untitled Side Prompt".',
    'STMemoryBooks_SidePromptLorebookSourceChat': 'Chat override',
    'STMemoryBooks_SidePromptLorebookSourceTemplate': 'Side prompt setting',
    'STMemoryBooks_SidePromptLorebookSourceMemory': 'Memory book default',
    'STMemoryBooks_SidePromptLorebookSameAsMemoryNamed': 'Same as memory lorebook ({{name}})',
    'STMemoryBooks_SidePromptLorebookSameAsMemoryNone': 'Same as memory lorebook (none selected)',
    'STMemoryBooks_SidePromptLorebookTarget': 'Lorebook Target',
    'STMemoryBooks_SidePromptLorebookCurrentTarget': 'Current Target:',
    'STMemoryBooks_SidePromptLorebookSource': 'Source:',
    'STMemoryBooks_SidePromptLorebookSaveTo': 'Save side prompt entry to:',
    'STMemoryBooks_SidePromptLorebookHelp': 'Changing this target will ask whether to save it for this chat only or for this side prompt going forward.',
    'STMemoryBooks_SaveLorebookTarget': 'Save Lorebook Target',
    'STMemoryBooks_SaveLorebookTargetDesc': 'Save this side prompt lorebook target for this chat only, or for this side prompt going forward?',
    'STMemoryBooks_ThisChatOnly': 'This chat only',
    'STMemoryBooks_ThisSidePromptGoingForward': 'This side prompt going forward',

    // General / Menu
    'STMemoryBooks_MenuItem': 'Memory Books',
    'STMemoryBooks_OK': 'OK',
    'STMemoryBooks_Apply': 'Apply',
    'STMemoryBooks_Close': 'Close',
    'STMemoryBooks_GoBack': 'Go back',
    'STMemoryBooks_NoMatches': 'No matches',
    'STMemoryBooks_Untitled': 'Untitled',

    // Side Prompt Picker
    'STMemoryBooks_RunSidePrompt': 'Run Side Prompt',
    'STMemoryBooks_SearchSidePrompts': 'Search side prompts...',

    // Badges
    'STMemoryBooks_Interval': 'Interval',
    'STMemoryBooks_AfterMemory': 'AfterMemory',
    'STMemoryBooks_Manual': 'Manual',
    'STMemoryBooks_AutomaticChatBound': 'Automatic (Chat-bound)',

    // Lorebook
    'STMemoryBooks_UsingChatBoundLorebook': 'Using chat-bound lorebook "<strong>{{lorebookName}}</strong>"',
    'STMemoryBooks_NoChatBoundLorebook': 'No chat-bound lorebook. Memories will require lorebook selection.',
    'STMemoryBooks_ManualLorebookSetupTitle': 'Manual Lorebook Setup',
    'STMemoryBooks_ManualLorebookSetupDesc1': 'You have a chat-bound lorebook "<strong>{{name}}</strong>".',
    'STMemoryBooks_ManualLorebookSetupDesc2': 'Would you like to use it for manual mode or select a different one?',
    'STMemoryBooks_UseChatBound': 'Use Chat-bound',
    'STMemoryBooks_SelectDifferent': 'Select Different',

    // Slash Commands
    'STMemoryBooks_SidePromptGuide': 'SidePrompt guide: Choose a quoted template name, then fill any prompted macros. Usage: /sideprompt "Name" {{macro}}="value" [X-Y].',
    'STMemoryBooks_MultipleMatches': 'Multiple matches: {{top}}{{more}}. Refine the name. Usage: /sideprompt "Name" {{macro}}="value" [X-Y]',

    // Prompt Manager
    'STMemoryBooks_ClearCustomPromptTitle': 'Clear Custom Prompt?',
    'STMemoryBooks_ClearCustomPromptDesc': 'This profile has a custom prompt. Clear it so the selected preset is used?',
    'STMemoryBooks_CreateNewPresetTitle': 'Create New Preset',
    'STMemoryBooks_DisplayNameTitle': 'Display Name:',
    'STMemoryBooks_MyCustomPreset': 'My Custom Preset',
    'STMemoryBooks_PromptTitle': 'Prompt:',
    'STMemoryBooks_EnterPromptPlaceholder': 'Enter your prompt here...',
    'STMemoryBooks_EditPresetTitle': 'Edit Preset',
    'STMemoryBooks_DeletePresetTitle': 'Delete Preset',
    'STMemoryBooks_DeletePresetConfirm': 'Are you sure you want to delete "{{name}}"?',
    'STMemoryBooks_NotSet': 'Not Set',
    'STMemoryBooks_ProfileNamePlaceholder': 'Profile name',
    'STMemoryBooks_ModelAndTempSettings': 'Model & Temperature Settings:',
    'STMemoryBooks_ModelHint': 'For model, copy-paste the exact model ID, eg. `gemini-2.5-pro`, `deepseek/deepseek-r1-0528:free`, `gpt-4o-mini-2024-07-18`, etc.',
    'STMemoryBooks_ModelPlaceholder': 'Paste model ID here',
    'STMemoryBooks_APIProvider': 'API/Provider:',
    'STMemoryBooks_CustomAPI': 'Custom API',
    'STMemoryBooks_UseThisConnectionProfile': 'Use this connection profile:',
    'STMemoryBooks_UseActiveCustomConnection': 'Use active SillyTavern Custom connection',
    'STMemoryBooks_CustomConnectionProfileDesc': 'Uses the selected SillyTavern connection profile\'s URL and secret. The model entered below remains the model override.',
    'STMemoryBooks_MissingConnectionProfile': 'Missing connection profile',
    'STMemoryBooks_SelectedCustomConnectionMissing': 'The selected SillyTavern Custom connection profile is missing or is no longer a Custom Chat Completion profile.',
    'STMemoryBooks_SelectedCustomConnectionNoUrl': 'The selected SillyTavern Custom connection profile "{{name}}" has no API URL.',
    'STMemoryBooks_CustomConnectionModelRequired': 'Custom API requires a model ID in either the STMB profile or the selected SillyTavern connection profile.',
    'STMemoryBooks_APIProfileConfigHint': '💡 Profile Setup Hint: Configure and test connections in SillyTavern first. Custom API profiles can use the active Custom connection or bind a specific Custom connection profile above. Full Manual Configuration is only for exceptional direct-browser connections.',
    'STMemoryBooks_SkipStructuredOutput': 'Skip structured output and use plain-text completion',
    'STMemoryBooks_UseChatCompletionService': 'Use ST\'s ChatCompletionService',
    'STMemoryBooks_UseChatCompletionServiceDesc': "Uses the selected SillyTavern Connection Manager profile, with STMB model and temperature overrides. Without a selected connection profile, uses the existing request helper. Full Manual profiles are not affected.",
    'STMemoryBooks_ChatCompletionPreset': 'Chat Completion Preset:',
    'STMemoryBooks_ChatCompletionPresetDesc': "Optional. Applies only when no SillyTavern Connection Manager profile is selected. Otherwise, the connection profile supplies the preset.",
    'STMemoryBooks_ConnectionProfileRequiresChatCompletion': "The selected SillyTavern connection profile must use Chat Completion.",
    'STMemoryBooks_ConnectionManagerUnavailable': "SillyTavern connection profile requests are unavailable. Update SillyTavern or deselect the connection profile.",
    'STMemoryBooks_NoChatCompletionPreset': 'No Chat Completion preset',
    'STMemoryBooks_FullManualConfig': 'Full Manual Configuration',
    'STMemoryBooks_TemperatureRange': 'Temperature (0.0 - 2.0):',
    'STMemoryBooks_TemperaturePlaceholder': 'DO NOT LEAVE BLANK! If unsure put 0.8.',
    'STMemoryBooks_APIEndpointURL': 'API Endpoint URL:',
    'STMemoryBooks_APIEndpointPlaceholder': 'https://api.example.com/v1/chat/completions',
    'STMemoryBooks_APIKey': 'API Key:',
    'STMemoryBooks_APIKeyPlaceholder': 'Enter your API key',
    'STMemoryBooks_ReverseProxy': 'Use reverse proxy',
    'STMemoryBooks_ProxyPassword': 'Proxy Password:',
    'STMemoryBooks_ProxyPasswordPlaceholder': 'Enter proxy password',
    'STMemoryBooks_Profile_AlsoInclude': 'Also include:',
    'STMemoryBooks_Profile_AlsoIncludeDesc': 'Include selected lorebook entries as additional reference context when creating memories with this profile. Entries will be included in the order below. Drag and drop to reorder.',
    'STMemoryBooks_Profile_AlsoIncludeLorebook': 'Lorebook',
    'STMemoryBooks_Profile_AlsoIncludeEntry': 'Entry',
    'STMemoryBooks_Profile_AlsoIncludeAdd': 'Add',
    'STMemoryBooks_Profile_AlsoIncludeEmpty': 'No additional context entries selected.',
    'STMemoryBooks_Profile_AlsoIncludeNoLorebooks': 'No lorebooks found',
    'STMemoryBooks_Profile_AlsoIncludeSelectLorebook': 'Select a lorebook...',
    'STMemoryBooks_Profile_AlsoIncludeSelectEntry': 'Select an entry...',
    'STMemoryBooks_Profile_AlsoIncludeLoadingEntries': 'Loading entries...',
    'STMemoryBooks_Profile_AlsoIncludeNoEntries': 'No entries found',
    'STMemoryBooks_Profile_AlsoIncludeLoadFailed': 'Failed to load entries',
    'STMemoryBooks_Profile_AlsoIncludeLoadFailedShort': 'Load failed',
    'STMemoryBooks_Profile_AlsoIncludeMissingLorebook': 'Missing lorebook',
    'STMemoryBooks_Profile_AlsoIncludeMissingEntry': 'Missing entry',
    'STMemoryBooks_Profile_AlsoIncludeStale': 'Stale',
    'STMemoryBooks_Profile_AlsoIncludeDrag': 'Drag to reorder',
    'STMemoryBooks_Profile_AlsoIncludeRemove': 'Remove',
    'STMemoryBooks_Profile_AlsoIncludeMissingSelection': 'Choose a lorebook and entry first.',
    'STMemoryBooks_Profile_AlsoIncludeDuplicate': 'That entry is already included in this profile.',
    'STMemoryBooks_Profile_AlsoIncludeSkipped': 'Some additional context entries could not be loaded and were skipped.',
    'STMemoryBooks_ContextSettings_Title': 'Context Settings',
    'STMemoryBooks_ContextSettings_Singular': 'Context Setting',
    'STMemoryBooks_ContextSettings_Untitled': 'Untitled Context Setting',
    'STMemoryBooks_ContextSettings_AdditionalContext': 'Additional Context',
    'STMemoryBooks_ContextSettings_Desc': 'Context settings define ordered lorebook entries to include as Additional Context for memory creation.',
    'STMemoryBooks_ContextSettings_Entries': 'Entries',
    'STMemoryBooks_ContextSettings_EntriesDesc': 'Include selected lorebook entries as additional reference context. Entries run in the order below.',
    'STMemoryBooks_ContextSettings_NoneAvailable': 'No context settings available',
    'STMemoryBooks_ContextSettings_CurrentChat': 'Additional Context for this chat',
    'STMemoryBooks_ContextSettings_CurrentChatHelp': 'Choose a context setting, leave unset to be prompted when a migrated profile needs one, or save No Context for this chat.',
    'STMemoryBooks_ContextSettings_Unset': 'Unset - prompt when needed',
    'STMemoryBooks_ContextSettings_NoContext': 'No Context',
    'STMemoryBooks_ContextSettings_MissingOption': 'Missing setting: {{key}}',
    'STMemoryBooks_ContextSettings_ChatSaved': 'Context setting saved for this chat.',
    'STMemoryBooks_ContextSettings_NoContextSaved': 'No Context saved for this chat.',
    'STMemoryBooks_ContextSettings_EditTitle': 'Edit Context Setting',
    'STMemoryBooks_ContextSettings_NewTitle': 'New Context Setting',
    'STMemoryBooks_ContextSettings_NamePlaceholder': 'Context setting name',
    'STMemoryBooks_ContextSettings_Saved': 'Context setting saved.',
    'STMemoryBooks_ContextSettings_Duplicated': 'Context setting duplicated.',
    'STMemoryBooks_ContextSettings_Deleted': 'Context setting deleted.',
    'STMemoryBooks_ContextSettings_Imported': 'Context settings imported.',
    'STMemoryBooks_ContextSettings_ImportFailed': 'Failed to import context settings: {{message}}',
    'STMemoryBooks_ContextSettings_DeleteTitle': 'Delete Context Setting',
    'STMemoryBooks_ContextSettings_DeleteConfirm': 'Delete "{{name}}"? Chats referencing this setting will warn and continue without Additional Context.',
    'STMemoryBooks_ContextSettings_RecoveryTitle': 'Additional Context Available',
    'STMemoryBooks_ContextSettings_RecoveryBody': 'The selected profile "{{profile}}" has migrated Additional Context. Choose a context setting for this chat, or save No Context.',
    'STMemoryBooks_ContextSettings_SaveSelected': 'Save selected setting',
    'STMemoryBooks_ContextSettings_SaveNoContext': 'Save No Context',
    'STMemoryBooks_ContextSettings_MissingSelectedWarning': 'Selected context setting was not found. Continuing without Additional Context.',
    'STMemoryBooks_ContextSettings_LegacyProfileWarning': 'Using legacy profile Additional Context for this run. It will be migrated to Context Settings when possible.',
    'STMemoryBooks_ContextSettings_OpenFailed': 'Failed to open Context Settings',
    'STMemoryBooks_SidePromptUseAdditionalContext': 'Use additional context',
    'STMemoryBooks_SidePromptAdditionalContextSource': 'Additional Context Source',
    'STMemoryBooks_SidePromptAdditionalContextFollowChat': 'Follow chat',
    'STMemoryBooks_SidePromptAdditionalContextHelp': "Follow chat uses this chat's Additional Context. Choosing a named context setting overrides it for this side prompt.",
    'STMemoryBooks_LorebookEntrySettings': 'Lorebook Entry Settings',
    'STMemoryBooks_LorebookEntrySettingsDesc': 'These settings control how the generated memory is saved into the lorebook.',
    'STMemoryBooks_ConsolidateArcs_LorebookEntrySettingsDesc': 'These settings control how the generated summary is saved into the lorebook.',
    'STMemoryBooks_LorebookEntryTitleOverride': 'Lorebook Entry Title Override',
    'STMemoryBooks_LorebookEntryTitleOverridePlaceholder': 'Optional title template (e.g., NPC {{npcname}})',
    'STMemoryBooks_LorebookEntryTitleOverrideHelp': 'Optional. Standard ST macros and required runtime macros are resolved here, and STMB still appends (STMB SidePrompt).',
    'STMemoryBooks_LorebookEntryKeywords': 'Lorebook Entry Keywords',
    'STMemoryBooks_LorebookEntryKeywordsPlaceholder': 'Optional comma-separated keywords',
    'STMemoryBooks_LorebookEntryKeywordsHelp': 'Optional. If filled in, these keywords are applied to the upserted lorebook entry. You may only use ST standard macros or macros already defined in Prompt or Response Format.',
    'STMemoryBooks_LorebookEntryKeywordsTooltip': 'You can only use ST standard macros or macros already defined in Prompt or Response Format.',
    'STMemoryBooks_SidePromptKeywordsInvalidMacros': 'Lorebook Entry Keywords may only use ST standard macros or macros already defined in Prompt or Response Format: {{macros}}.',
    'STMemoryBooks_OutletName': 'Outlet Name',
    'STMemoryBooks_OutletNamePlaceholder': 'e.g., ENDING',
    'STMemoryBooks_ActivationMode': 'Activation Mode:',
    'STMemoryBooks_ActivationModeDesc': '🔗 Vectorized is recommended for memories.',
    'STMemoryBooks_ConsolidateArcs_ActivationModeDesc': '🔗 Vectorized is recommended for summaries.',
    'STMemoryBooks_Vectorized': '🔗 Vectorized (Default)',
    'STMemoryBooks_Constant': '🔵 Constant',
    'STMemoryBooks_Normal': '🟢 Normal',
    'STMemoryBooks_InsertionPosition': 'Insertion Position:',
    'STMemoryBooks_InsertionPositionDesc': '↑Char is recommended. Aiko recommends memories never go lower than ↑AN.',
    'STMemoryBooks_ConsolidateArcs_InsertionPositionDesc': 'Choose where consolidated summaries should be inserted in the lorebook.',
    'STMemoryBooks_CharUp': '↑Char',
    'STMemoryBooks_CharDown': '↓Char',
    'STMemoryBooks_ANUp': '↑AN',
    'STMemoryBooks_ANDown': '↓AN',
    'STMemoryBooks_EMUp': '↑EM',
    'STMemoryBooks_EMDown': '↓EM',
    'STMemoryBooks_Outlet': 'Outlet',
    'STMemoryBooks_InsertionOrder': 'Insertion Order:',
    'STMemoryBooks_AutoOrder': 'Auto (uses memory #)',
    'STMemoryBooks_ReverseOrder': 'Reverse (only use with Outlets)',
    'STMemoryBooks_Reverse': 'Reverse',
    'STMemoryBooks_ManualOrder': 'Manual',
    'STMemoryBooks_RecursionSettings': 'Recursion Settings:',
    'STMemoryBooks_PreventRecursion': 'Prevent Recursion',
    'STMemoryBooks_DelayUntilRecursion': 'Delay Until Recursion',
    'STMemoryBooks_IgnoreBudget': 'Ignore Budget',
    'STMemoryBooks_RefreshPresets': '🔄 Refresh Presets',
    'STMemoryBooks_Button_CreateMemory': 'Create Memory',
    'STMemoryBooks_Button_AdvancedOptions': 'Advanced Options...',
    'STMemoryBooks_Button_SaveAsNewProfile': 'Save as New Profile',
    'STMemoryBooks_SaveProfileAndCreateMemory': 'Save Profile & Create Memory',
    'STMemoryBooks_Tooltip_SaveProfileAndCreateMemory': 'Save the modified settings as a new profile and create the memory',
    'STMemoryBooks_Tooltip_CreateMemory': 'Create memory using the selected profile settings',
    'STMemoryBooks_EditAndSave': 'Edit & Save',
    'STMemoryBooks_RetryGeneration': 'Retry Generation',
    'STMemoryBooks_PromptManager_Hint': '💡 When creating a new prompt, copy one of the other built-in prompts and then amend it. Don\'t change the "respond with JSON" instructions, 📕Memory Books uses that to process the returned result from the AI.',
    'STMemoryBooks_ExpandEditor': 'Expand the editor',
    'STMemoryBooks_ClearAndApply': 'Clear and Apply',
    'STMemoryBooks_Cancel': 'Cancel',
    'STMemoryBooks_Create': 'Create',
    'STMemoryBooks_Save': 'Save',
    'STMemoryBooks_Delete': 'Delete',

    // Toasts
    'STMemoryBooks_Toast_ProfileSaved': 'Profile "{{name}}" saved successfully',
    'STMemoryBooks_Toast_ProfileSaveFailed': 'Failed to save profile: {{message}}',
    'STMemoryBooks_Toast_ProfileNameOrProceed': 'Please enter a profile name or use "Create Memory" to proceed without saving',
    'STMemoryBooks_Toast_ProfileNameRequired': 'Please enter a profile name',
    'STMemoryBooks_Toast_UnableToReadEditedValues': 'Unable to read edited values',
    'STMemoryBooks_Toast_UnableToFindInputFields': 'Unable to find input fields',
    'STMemoryBooks_Toast_TitleCannotBeEmpty': 'Memory title cannot be empty',
    'STMemoryBooks_Toast_ContentCannotBeEmpty': 'Memory content cannot be empty',

    // Side Prompts
    'STMemoryBooks_Toast_NoMemoryLorebookAssigned': 'No memory lorebook is assigned. Open Memory Books settings and select or bind a lorebook.',
    'STMemoryBooks_Error_NoMemoryLorebookAssigned': 'No memory lorebook assigned',
    'STMemoryBooks_Error_FailedToLoadLorebook': 'Failed to load lorebook',
    'STMemoryBooks_Toast_FailedToLoadLorebook': 'Failed to load the selected lorebook.',
    'STMemoryBooks_Toast_SidePromptFailed': 'SidePrompt "{{name}}" failed: {{message}}',
    'STMemoryBooks_Toast_FailedToUpdateSidePrompt': 'Failed to update sideprompt entry "{{name}}"',
    'STMemoryBooks_Toast_FailedToSaveWave': 'Failed to save SidePrompt updates for this wave',
    'STMemoryBooks_Toast_SidePromptsSucceeded': 'Side Prompts after memory: {{okCount}} succeeded. {{succeeded}}',
    'STMemoryBooks_Toast_SidePromptsPartiallyFailed': 'Side Prompts after memory: {{okCount}} succeeded, {{failCount}} failed. {{failed}}',
    'STMemoryBooks_Toast_SidePromptNameNotProvided': 'SidePrompt name not provided. Usage: /sideprompt "Name" {{macro}}="value" [X-Y]',
    'STMemoryBooks_Toast_SidePromptBlankNotSaved': 'SidePrompt "{{name}}" returned blank content. No changes were saved.',

    // Scene Manager
    'STMemoryBooks_Toast_SceneClearedStart': 'Scene cleared due to start marker deletion',
    'STMemoryBooks_Toast_SceneEndPointCleared': 'Scene end point cleared due to message deletion',
    'STMemoryBooks_Toast_SceneMarkersAdjusted': 'Scene markers adjusted due to message deletion.',
    'STMemoryBooks_MarkSceneStart': 'Mark Scene Start',
    'STMemoryBooks_MarkSceneEnd': 'Mark Scene End',

    // Settings Popup Buttons / Toasts
    'STMemoryBooks_CreateMemoryBtn': 'Create Memory',
    'STMemoryBooks_ClearSceneBtn': 'Clear Scene',
    'STMemoryBooks_NoSceneSelected': 'No scene selected. Make sure both start and end points are set.',

    // Runtime and Toasts (added)
    'STMemoryBooks_NoSceneMarkersToastr': 'No scene markers set. Use chevron buttons to mark start and end points first.',
    'STMemoryBooks_MissingRangeArgument': 'Missing range argument. Use: /scenememory X-Y (e.g., /scenememory 10-15)',
    'STMemoryBooks_InvalidFormat': 'Invalid format. Use: /scenememory X-Y (e.g., /scenememory 10-15)',
    'STMemoryBooks_InvalidMessageIDs': 'Invalid message IDs parsed. Use: /scenememory X-Y (e.g., /scenememory 10-15)',
    'STMemoryBooks_StartGreaterThanEnd': 'Start message cannot be greater than end message',
    'STMemoryBooks_MessageIDsOutOfRange': 'Message IDs out of range.',
    'STMemoryBooks_MessagesDoNotExist': 'One or more specified messages do not exist',
    'STMemoryBooks_SceneSet': 'Scene set.',
    'STMemoryBooks_MemoryAlreadyInProgress': 'Memory creation is already in progress',
    'STMemoryBooks_CatchupUsage': 'Missing or invalid arguments. Use: /stmb-catchup interval=<chunk size> start=<message id> end=<message id>',
    'STMemoryBooks_CatchupRequiresChat': 'This command can only be run in an active chat.',
    'STMemoryBooks_CatchupInvalidInterval': 'Interval must be a positive whole number.',
    'STMemoryBooks_CatchupRequiresAlwaysUseDefault': '/stmb-catchup is non-interactive. Enable \'Always use default profile\' before running it.',
    'STMemoryBooks_CatchupRequiresNoPreviews': '/stmb-catchup is non-interactive. Disable memory previews before running it.',
    'STMemoryBooks_TopicalCatchupUsage': 'Missing or invalid arguments. Use: /stmb-topical-catchup topic="<topic>" interval=<chunk size> start=<message id> end=<message id>',
    'STMemoryBooks_TopicalCatchup_ReviewFinalDraft': '/stmb-topical-catchup: review the final draft before saving (otherwise each chunk saves automatically)',
    'STMemoryBooks_TopicalCatchup_AlreadyRunning': 'A Topical Clip catch-up is already running.',
    'STMemoryBooks_TopicalCatchup_NoLorebook': 'This chat has no usable Memory Book. Bind or select one before running /stmb-topical-catchup.',
    'STMemoryBooks_TopicalCatchup_TemplateMissingExisting': 'The Topical Clip prompt must include {{EXISTING_CLIP}} or {{EXISTING_ENTRY_CONTENT}} for catch-up, or each chunk would overwrite the last.',
    'STMemoryBooks_TopicalCatchup_ChunkCompileFailed': 'Messages {{start}}-{{end}} cannot be compiled: {{error}}',
    'STMemoryBooks_TopicalCatchup_ChunkOverThreshold': 'Messages {{start}}-{{end}} are estimated at {{tokens}} tokens, above the token warning threshold ({{threshold}}). Increase the threshold or use a smaller interval.',
    'STMemoryBooks_TopicalCatchup_Started': 'Topical Clip catch-up started: {{count}} chunks for {{title}}.',
    'STMemoryBooks_TopicalCatchup_ChatChanged': 'The chat changed during catch-up.',
    'STMemoryBooks_TopicalCatchup_Progress': 'Topical Clip catch-up {{current}}/{{total}}: messages {{start}}-{{end}}',
    'STMemoryBooks_TopicalCatchup_Stopped': 'Topical Clip catch-up stopped at messages {{start}}-{{end}}.',
    'STMemoryBooks_TopicalCatchup_Failed': 'Topical Clip catch-up failed at messages {{start}}-{{end}}: {{error}}',
    'STMemoryBooks_TopicalCatchup_Complete': 'Topical Clip catch-up complete: {{saved}} chunks saved, {{skipped}} with nothing about the topic.',
    'STMemoryBooks_TopicalCatchup_NothingFound': 'Topical Clip catch-up found nothing about this topic. Nothing was saved.',
    'STMemoryBooks_TopicalCatchup_ReviewTitle': 'Topical Clip catch-up',
    'STMemoryBooks_TopicalCatchup_ReviewSummary': 'Draft built from messages {{start}}-{{end}} for {{title}}. Review and edit before saving.',
    'STMemoryBooks_TopicalCatchup_ReviewIncomplete': 'Catch-up did not finish. This draft only covers the messages processed before it stopped.',
    'STMemoryBooks_TopicalCatchup_HiddenHint': 'If these messages are hidden, check Also use hidden messages.',
    'STMemoryBooks_TopicalCatchup_ReviewSaveFailed': 'Saving failed: {{error}} Your edits are kept below; save again or cancel to discard.',
    'STMemoryBooks_NoLorebookAvailable': 'No lorebook available.',
    'STMemoryBooks_NoMessagesToSummarize': 'There are no messages to process yet.',
    'STMemoryBooks_NoNewMessagesSinceLastMemory': 'No new messages since the last memory.',
    'STMemoryBooks_NextMemoryFailed': 'Failed to run /nextmemory.',
    'STMemoryBooks_OnlyNOfRequestedMemoriesAvailable': 'Only some of the requested memories are available',
    'STMemoryBooks_NoPreviousMemoriesFound': 'No previous memories found in lorebook',
    'STMemoryBooks_WorkingToast': 'Creating memory...',
    'STMemoryBooks_MaximumRetryAttemptsReached': 'Maximum retry attempts reached',
    'STMemoryBooks_RetryingMemoryGeneration': 'Retrying memory generation...',
    'STMemoryBooks_UnableToRetrieveEditedMemoryData': 'Unable to retrieve edited memory data',
    'STMemoryBooks_EditedMemoryDataIncomplete': 'Edited memory data is incomplete',
    'STMemoryBooks_MemoryCreatedSuccessfully': 'Memory created successfully!',
    'STMemoryBooks_MemoryCreationFailedWillRetry': 'Memory creation failed. Retrying...',
    'STMemoryBooks_SceneTooLarge': 'Scene is too large. Try selecting a smaller range.',
    'STMemoryBooks_AIFailedToGenerateValidMemory': 'AI failed to generate valid memory.',
    'STMemoryBooks_ProfileConfigurationError': 'Profile configuration error.',
    'STMemoryBooks_FailedToCreateMemory': 'Failed to create memory.',
    'STMemoryBooks_LoadingCharacterData': 'SillyTavern is still loading character data, please wait a few seconds and try again.',
    'STMemoryBooks_GroupChatDataUnavailable': 'Group chat data not available, please wait a few seconds and try again.',
    'STMemoryBooks_LorebookValidationError': 'Lorebook validation error',
    'STMemoryBooks_RetryAfterManualLorebookSelection': 'After selecting a lorebook, try again.',
    'STMemoryBooks_RetryAfterChatLorebookSelection': 'After selecting a lorebook in SillyTavern, try again.',
    'STMemoryBooks_CreateOrSelectChatLorebookThenRetry': 'Create a replacement lorebook or select an existing one, then try again.',
    'STMemoryBooks_SelectManualLorebookThenRetry': 'Select an existing lorebook for this chat, then try again.',
    'STMemoryBooks_SelectChatLorebookThenRetry': 'Select an existing lorebook in SillyTavern, then try again.',
    'STMemoryBooks_AutoSummaryRetryAfterSelection': 'After selecting a lorebook, try again.',
    'STMemoryBooks_SceneOverlap': 'Scene overlaps with existing memory.',
    'STMemoryBooks_UnexpectedError': 'An unexpected error occurred.',

    // Manual lorebook and Profiles UI (added)
    'STMemoryBooks_ChangeManualLorebook': 'Change',
    'STMemoryBooks_SelectManualLorebook': 'Select',
    'STMemoryBooks_ManualLorebook': 'Manual Lorebook',
    'STMemoryBooks_FailedToSelectManualLorebook': 'Failed to select manual lorebook',
    'STMemoryBooks_ClearManualLorebook': 'Clear Manual Lorebook',
    'STMemoryBooks_ManualLorebookCleared': 'Manual lorebook cleared',
    'STMemoryBooks_FailedToClearManualLorebook': 'Failed to clear manual lorebook',
    'STMemoryBooks_SetAsDefault': 'Set as Default',
    'STMemoryBooks_SetAsDefaultProfileSuccess': '"{{name}}" is now the default profile.',
    'STMemoryBooks_EditProfile': 'Edit Profile',
    'STMemoryBooks_FailedToEditProfile': 'Failed to edit profile',
    'STMemoryBooks_NewProfile': 'New Profile',
    'STMemoryBooks_FailedToCreateProfile': 'Failed to create profile',
    'STMemoryBooks_DeleteProfile': 'Delete Profile',
    'STMemoryBooks_FailedToDeleteProfile': 'Failed to delete profile',
    'STMemoryBooks_ExportProfiles': 'Export Profiles',
    'STMemoryBooks_FailedToExportProfiles': 'Failed to export profiles',
    'STMemoryBooks_ImportProfiles': 'Import Profiles',
    'STMemoryBooks_SummaryPromptManager': 'Summary Prompt Manager',
    'STMemoryBooks_FailedToOpenSummaryPromptManager': 'Failed to open Summary Prompt Manager',
    'STMemoryBooks_SidePrompts': 'Side Prompts',
    'STMemoryBooks_FailedToOpenSidePrompts': 'Failed to open Side Prompts',
    'STMemoryBooks_FailedToOpenCompactReview': 'Failed to open Compaction',
    'STMemoryBooks_SelectPresetFirst': 'Select a preset first',
    'STMemoryBooks_NoProfilesAvailable': 'No profiles available',
    'STMemoryBooks_SelectedProfileNotFound': 'Selected profile not found',
    'STMemoryBooks_PresetAppliedToProfile': 'Preset applied to profile',
    'STMemoryBooks_Prompt_SaveAsNewProfileConfirm': 'Save current settings as new profile "{{name}}"?',
    'STMemoryBooks_PromptCannotBeEmpty': 'Prompt cannot be empty',
    'STMemoryBooks_PresetCreatedSuccessfully': 'Preset created successfully',
    'STMemoryBooks_FailedToCreatePreset': 'Failed to create preset',
    'STMemoryBooks_PresetUpdatedSuccessfully': 'Preset updated successfully',
    'STMemoryBooks_FailedToEditPreset': 'Failed to edit preset',
    'STMemoryBooks_PresetDuplicatedSuccessfully': 'Preset duplicated successfully',
    'STMemoryBooks_FailedToDuplicatePreset': 'Failed to duplicate preset',
    'STMemoryBooks_PresetDeletedSuccessfully': 'Preset deleted successfully',
    'STMemoryBooks_PromptsExportedSuccessfully': 'Prompts exported successfully',
    'STMemoryBooks_PromptsImportedSuccessfully': 'Prompts imported successfully',
    'STMemoryBooks_FailedToImportPrompts': 'Failed to import prompts.',
    'STMemoryBooks_CreateMemoryButton': 'Create Memory',
    'STMemoryBooks_ConsolidateArcsButton': 'Consolidate Memories',
    'STMemoryBooks_ConsolidateArcs_Title': 'Consolidate Memories',
    'STMemoryBooks_Consolidation_SourceMemoryBook': 'Memory Book to consolidate',
    'STMemoryBooks_Consolidation_SelectMemoryBook': 'Select a Memory Book...',
    'STMemoryBooks_Consolidation_SourceMemoryBookDesc': 'Choose the Memory Book whose eligible entries should be consolidated. This choice applies only to this run.',
    'STMemoryBooks_Consolidation_LoadingMemoryBook': 'Loading Memory Book...',
    'STMemoryBooks_Consolidation_LoadFailed': 'Could not load Memory Book "{{name}}".',
    'STMemoryBooks_SummaryTier_Label': 'Summary Tier',
    'STMemoryBooks_ShowConsolidationPreviews': 'Show consolidation previews',
    'STMemoryBooks_ShowConsolidationPreviewsTooltip': 'Shows previews for consolidation summaries returned from the AI.',
    'STMemoryBooks_NoSceneSelectedMakeSure': 'No scene selected. Make sure both start and end points are set.',
    'STMemoryBooks_ClearSceneButton': 'Clear Scene',
    'STMemoryBooks_FailedToImportProfiles': 'Failed to import profiles',
    'STMemoryBooks_ManualLorebookSet': 'Manual lorebook set to "{{name}}"',
    'STMemoryBooks_PleaseSelectLorebookForManualMode': 'Please select a lorebook for manual mode',
    'STMemoryBooks_FailedToSaveSettings': 'Failed to save settings. Please try again.',
    'STMemoryBooks_FailedToInitializeChatMonitoring': 'STMemoryBooks: Failed to initialize chat monitoring. Please refresh the page.',
    'STMemoryBooks_Label_CurrentSTModel': 'Current SillyTavern model',
    'STMemoryBooks_Label_CurrentSTTemperature': 'Current SillyTavern temperature',
    'STMemoryBooks_Label_TotalTokens': 'Total tokens: {{count}}',
    'STMemoryBooks_Label_TotalTokensCalculating': 'Total tokens: Calculating...',
    'STMemoryBooks_Warn_LargeSceneTokens': '⚠️ Large scene ({{tokens}} tokens) may take some time to process.',
    'STMemoryBooks_ModifiedProfileName': '{{name}} - Modified',
	'STMemoryBooks_ProfileEditTitle': 'Edit Profile',
    'STMemoryBooks_CancelClose': 'Cancel/Close',
    'STMemoryBooks_InvalidProfileData': 'Invalid profile data',
    'STMemoryBooks_ProfileUpdatedSuccess': 'Profile updated successfully',
    'STMemoryBooks_NewProfileTitle': 'New Profile',
    'STMemoryBooks_ProfileCreatedSuccess': 'Profile created successfully',
    'STMemoryBooks_ConvertExistingRecursion': 'Also convert recursion settings on existing entries',
    'STMemoryBooks_DeleteProfileConfirm': 'Delete profile "{{name}}"?',
    'STMemoryBooks_CannotDeleteLastProfile': 'Cannot delete the last profile',
    'STMemoryBooks_CannotDeleteDefaultProfile': 'Cannot delete the "Current SillyTavern Settings" profile - it is required for the extension to work',
    'STMemoryBooks_ProfileDeletedSuccess': 'Profile deleted successfully',
    'STMemoryBooks_ProfilesExportedSuccess': 'Profiles exported successfully',
    'STMemoryBooks_ImportErrorInvalidFormat': 'Invalid profile data format - missing profiles array',
    'STMemoryBooks_ImportErrorNoValidProfiles': 'No valid profiles found in import file',
    'STMemoryBooks_ImportSuccess': 'Imported {{importedCount}} profile{{plural}}',
    'STMemoryBooks_ImportSkipped': ' ({{skippedCount}} duplicate{{plural}} skipped)',
    'STMemoryBooks_ImportComplete': 'STMemoryBooks profile import completed',
    'STMemoryBooks_ImportNoNewProfiles': 'No new profiles imported - all profiles already exist',
    'STMemoryBooks_ImportFailed': 'Failed to import profiles: {{message}}',
    'STMemoryBooks_ImportReadError': 'Failed to read import file',
    'STMemoryBooks_PromptManagerNotFound': 'Prompt Manager button not found. Open main settings and try again.',
    'STMemoryBooks_PresetListRefreshed': 'Preset list refreshed',
    'STMemoryBooks_FailedToRefreshPresets': 'Failed to refresh presets',
    'STMemoryBooks_NoCustomPromptToMigrate': 'No custom prompt to migrate',
    'STMemoryBooks_CustomPromptMigrated': 'Preset created and selected. Remember to Save.',
    'STMemoryBooks_FailedToMigrateCustomPrompt': 'Failed to move custom prompt to preset',
	'STMemoryBooks_Toast_SidePromptUpdated': 'SidePrompt "{{name}}" updated.',
    'STMemoryBooks_Toast_SidePromptNotFound': 'SidePrompt template not found. Check name.',
    'STMemoryBooks_Toast_ManualRunDisabled': 'Manual run is disabled for this template. Enable "Allow manual run via /sideprompt" in the template settings.',
    'STMemoryBooks_Toast_NoMessagesAvailable': 'No messages available.',
    'STMemoryBooks_Toast_InvalidRangeFormat': 'Invalid range format. Use X-Y',
    'STMemoryBooks_Toast_InvalidMessageRange': 'Invalid message range for /sideprompt',
    'STMemoryBooks_Toast_FailedToCompileRange': 'Failed to compile the specified range',
    'STMemoryBooks_Toast_SidePromptRangeTip': 'Tip: You can run a specific range with /sideprompt "Name" {{macro}}="value" X-Y (e.g., /sideprompt "Scoreboard" 100-120). Running without a range uses messages since the last checkpoint.',
    'STMemoryBooks_RuntimeMacroManualOnlyPrefix': 'is not a standard ST macro. This side prompt must be run manually with the command',
    'STMemoryBooks_RuntimeMacroManualOnlyPrefixPlural': 'are not standard ST macros. This side prompt must be run manually with the command',
    'STMemoryBooks_RuntimeMacroTriggersStripped': 'Stripped {{triggers}} from "{{name}}" because it contains custom runtime macros: {{macros}}. Run it manually with {{usage}}.',
    'STMemoryBooks_RuntimeMacroPleaseUncheck': 'Please uncheck',
    'STMemoryBooks_Toast_FailedToCompileMessages': 'Failed to compile messages for /sideprompt',
	'STMemoryBooks_Plotpoints': 'Plotpoints',
    'STMemoryBooks_PlotpointsPrompt': "Analyze the accompanying scene for plot threads, story arcs, and other narrative movements. The previous scenes are there to provide context. Generate a story thread report. If a report already exists in context, update it instead of recreating.",
    'STMemoryBooks_Status': 'Status',
    'STMemoryBooks_StatusPrompt': "Analyze all context (previous scenes, memories, lore, history, interactions) to generate a detailed analysis of {{user}} and {{char}} (including abbreviated !lovefactor and !lustfactor commands). Note: If there is a pre-existing !status report, update it, do not regurgitate it.",
    'STMemoryBooks_CastOfCharacters': 'Cast of Characters',
    'STMemoryBooks_CastOfCharactersPrompt': "You are a skilled reporter with a clear eye for judging the importance of NPCs to the plot.\nStep 1: Review the scene and either add or update plot-related NPCs to the NPC WHO'S WHO report. Please note that {{char}} and {{user}} are major characters and do NOT need to be included in this report.\nStep 2: This list should be kept in order of importance to the plot, so it may need to be reordered.\nStep 3: If your response would be more than 2000 tokens long, remove NPCs with the least impact to the plot.",
    'STMemoryBooks_Assess': 'Assess',
    'STMemoryBooks_AssessPrompt': "Assess the interaction between {{char}} and {{user}} to date. List all the information {{char}} has learned about {{user}} in a code block through observation, questioning, or drawing conclusions from interaction (similar to a mental \"note to self\"). If there is already a list, update it. Try to keep it token-efficient and compact, focused on the important things.",
    'STMemoryBooks_PlotpointsResponseFormat': "=== Plot Points ===\n(as of [point in the story when this analysis was done])\n\n[Overarching Plot Arc]\n(2-3 sentence summary of the superobjective or major plot)\n\n[Thread #1 Title]\n- Summary: (1 sentence)\n- Status: (active / on hold)\n- At Stake: (how resolution will affect the ongoing story)\n- Last Known: (location or time)\n- Key Characters: ...\n\n\n[Thread #2 Title]\n- Summary: (1 sentence)\n- Status: (active / on hold)\n- At Stake: (how resolution will affect the ongoing story)\n- Last Known: (location or time)\n- Key Characters: ...\n\n...\n\n-- Plot Hooks --\n- (new or potential plot hooks)\n\n-- Character Dynamics --\n- current status of {{user}}'s/{{char}}'s relationships with NPCs\n\n===End Plot Points===\n",
    'STMemoryBooks_StatusResponseFormat': "Follow this general format:\n\n## Witty Headline or Summary\n\n### AFFINITY (0-100, have some relationship with !lovefactor and !lustfactor)\n- Score with evidence\n- Recent changes \n- Supporting quotes\n- Anything else that might be illustrative of the current affinity\n\n### LOVEFACTOR and LUSTFACTOR\n(!lovefactor and !lustfactor reports go here)\n\n### RELATIONSHIP STATUS (negative = enemies, 0 = strangers, 100 = life partners)\n- Trust/boundaries/communication\n- Key events\n- Issues\n- Any other pertinent points\n\n### GOALS\n- Short/long-term objectives\n- Progress/obstacles\n- Growth areas\n- Any other pertinent points\n\n### ANALYSIS\n- Psychology/POV\n- Development/triggers\n- Story suggestions\n- Any other pertinent points\n\n### WRAP-UP\n- OOC Summary (1 paragraph)",
    'STMemoryBooks_CastOfCharactersResponseFormat': "===NPC WHO'S WHO===\n(In order of importance to the plot)\n\nPerson 1: 1-2 sentence desription\nPerson 2: 1-2 sentence desription\n===END NPC WHO'S WHO===",
    'STMemoryBooks_AssessResponseFormat': "Use this format:\n=== Things {{char}} has learned about {{user}} ===\n(detailed list, in {{char}}'s POV/tone of voice)\n===",
    'STMemoryBooks_FailedToSaveSidePrompts': 'Failed to save side prompts: {{status}} {{statusText}}',
    'STMemoryBooks_SidePromptsSaved': 'Side prompts saved successfully',
    'STMemoryBooks_MigratingSidePrompts': 'Migrating side prompts file from V1(type) to V2(triggers)',
    'STMemoryBooks_InvalidSidePromptsFile': 'Invalid side prompts file structure; recreating with built-ins',
    'STMemoryBooks_ErrorLoadingSidePrompts': 'Error loading side prompts; creating base doc',
    'STMemoryBooks_UntitledSidePrompt': 'Untitled Side Prompt',
    'STMemoryBooks_TemplateNotFound': 'Template "{{key}}" not found',
    'STMemoryBooks_CopyOfTemplate': '{{name}} (Copy)',
    'STMemoryBooks_InvalidSidePromptsJSON': 'Invalid side prompts file structure',
	'STMemoryBooks_ConverterTitle': 'STMemoryBooks Lorebook Converter (v3)',
    'STMemoryBooks_ConverterHeader': 'Lorebook Converter',
    'STMemoryBooks_ConverterDescription': 'This tool flags entries by adding `stmemorybooks: true`. An entry is converted only if it matches the title format, is <strong>not</strong> set to `"vectorized": false`, and has its `"position"` set to `0`.',
    'STMemoryBooks_ConverterSampleTitleLabel': 'Sample Title Format (Optional)',
    'STMemoryBooks_ConverterSampleTitlePlaceholder': 'e.g., 01 - My First Memory',
    'STMemoryBooks_ConverterSampleTitleDescription': 'The tool will find the first number and use it to create a pattern. If blank, it defaults to matching titles like "01 - title".',
    'STMemoryBooks_ConverterFileUploadLabel': 'Click or Drag to Upload Lorebook File',
    'STMemoryBooks_ConverterIncludeVectorizedLabel': 'Include 🔵 entries',
    'STMemoryBooks_ConverterIncludeVectorizedDescription': 'If enabled, entries with `vectorized: false` will also be included as memories.',
    'STMemoryBooks_ConverterConvertButton': 'Convert File',
    'STMemoryBooks_ConverterConversionComplete': 'Conversion complete!',
    'STMemoryBooks_ConverterDownloadLink': 'Download {{filename}}',
    'STMemoryBooks_ConverterErrorProcessingFile': 'Error processing file. Please ensure it is a valid JSON lorebook. Error: {{message}}',
    'STMemoryBooks_ConverterInvalidLorebookStructure': "Invalid lorebook structure: 'entries' object not found.",
    'STMemoryBooks_ConverterUsingDefaultRegex': 'Using default: {{regex}}',
    'STMemoryBooks_ConverterConversionStats': 'Conversion complete. Checked {{totalEntries}} entries and flagged {{memoriesConverted}} as memories.',

    // AddLore (addlore.js)
    'addlore.errors.invalidContent': 'Invalid memory result: missing content',
    'addlore.errors.invalidLorebookValidation': 'Invalid lorebook validation data',
    'addlore.errors.createEntryFailed': 'Failed to create new lorebook entry',
    'addlore.toast.added': 'Memory "{{entryTitle}}" added to "{{lorebookName}}"',
    'addlore.toast.addFailed': 'Failed to add memory: {{message}}',
    'addlore.toast.autohideInvalidRange': 'Auto-hide skipped: invalid scene range metadata',
    'addlore.toast.orderClamped': 'Order range is limited to 0–9999. Current {{source}} is {{requested}}; clamped to {{clamped}}.',
    'addlore.toast.title': 'STMemoryBooks',
    'addlore.result.added': 'Memory successfully added to "{{lorebookName}}"',
    'addlore.result.addFailed': 'Failed to add memory to lorebook: {{message}}',
    'addlore.defaults.title': 'Memory',
    'addlore.defaults.scene': 'Scene {{range}}',
    'addlore.defaults.user': 'User',
    'addlore.sanitize.fallback': 'Auto Memory',
    'addlore.preview.error': 'Error: {{message}}',
    'addlore.preview.sampleTitle': 'Sample Memory Title',
    'addlore.preview.sampleProfile': 'Summary',
    'addlore.stats.errors.noBinding': 'No lorebook bound to chat',
    'addlore.stats.errors.loadFailed': 'Failed to load lorebook',
    'addlore.titleFormat.errors.nonEmpty': 'Title format must be a non-empty string',
    'addlore.titleFormat.warnings.sanitization': 'Title contains characters that will be removed during sanitization',
    'addlore.titleFormat.warnings.unknownPlaceholders': 'Unknown placeholders: {{placeholders}}',
    'addlore.titleFormat.warnings.invalidNumbering': 'Invalid numbering patterns: {{patterns}}. Use [0], [00], [000], (0), {0}, #0 etc.',
    'addlore.titleFormat.warnings.tooLong': 'Title format is very long and may be truncated',
    'addlore.upsert.errors.invalidArgs': 'Invalid arguments to upsertLorebookEntryByTitle',
    'addlore.upsert.errors.createFailed': 'Failed to create lorebook entry',
    'addlore.titleFormats.0': '[000] - {{title}} ({{profile}})',
    'addlore.titleFormats.1': '{{date}} [000] 🎬{{title}}, {{messages}} msgs',
    'addlore.titleFormats.2': '[000] {{date}} - {{char}} Memory',
    'addlore.titleFormats.3': '[00] - {{user}} & {{char}} {{scene}}',
    'addlore.titleFormats.4': '🧠 [000] ({{messages}} msgs)',
    'addlore.titleFormats.5': '📚 Memory #[000] - {{profile}} {{date}} {{time}}',
    'addlore.titleFormats.6': '[000] - {{scene}}: {{title}}',
    'addlore.titleFormats.7': '[000] - {{title}} ({{scene}})',
    'addlore.titleFormats.8': '[000] - {{title}}',
    'addlore.log.executingHideCommand': 'STMemoryBooks-AddLore: Executing hide command{{context}}: {{hideCommand}}',
    'addlore.warn.autohideFailed': 'STMemoryBooks-AddLore: Auto-hide failed:',
    'addlore.warn.autohideSkippedInvalidRange': 'STMemoryBooks-AddLore: Auto-hide skipped - invalid scene range: "{{range}}"',
    'addlore.warn.refreshEditorFailed': 'STMemoryBooks-AddLore: reloadEditor failed:',
    'addlore.hideCommand.allComplete': 'all mode - complete',
    'addlore.hideCommand.allPartial': 'all mode - partial',
    'addlore.hideCommand.lastHideAll': 'last mode - hide all',
    'addlore.hideCommand.lastPartial': 'last mode - partial',
    'addlore.log.addFailed': 'STMemoryBooks-AddLore: Failed to add memory to lorebook:',
    'addlore.log.getStatsError': 'STMemoryBooks-AddLore: Error getting lorebook stats:',
    'addlore.log.updateHighestCalled': 'STMemoryBooks-AddLore: updateHighestMemoryProcessed called with:',
    'addlore.log.sceneRangeExtracted': 'STMemoryBooks-AddLore: sceneRange extracted:',
    'addlore.warn.noSceneRange': 'STMemoryBooks-AddLore: No scene range found in memory result, cannot update highest processed',
    'addlore.warn.invalidSceneRangeFormat': 'STMemoryBooks-AddLore: Invalid scene range format: {{range}}',
    'addlore.warn.invalidEndMessage': 'STMemoryBooks-AddLore: Invalid end message number: {{end}}',
    'addlore.warn.noSceneMarkers': 'STMemoryBooks-AddLore: Could not get scene markers to update highest processed',
    'addlore.log.setHighest': 'STMemoryBooks-AddLore: Set highest memory processed to message {{endMessage}}',
    'addlore.log.updateHighestError': 'STMemoryBooks-AddLore: Error updating highest memory processed:',
    'autocreate.log.creating': 'STMemoryBooks-AutoCreate: Auto-creating lorebook "{{name}}" for {{context}}',
    'autocreate.log.created': 'STMemoryBooks-AutoCreate: Successfully created and bound lorebook "{{name}}"',
    'autocreate.log.createFailed': 'STMemoryBooks-AutoCreate: Failed to create lorebook',
    'autocreate.log.createError': 'STMemoryBooks-AutoCreate: Error creating lorebook:',
    'autosummary.log.postponed': 'STMemoryBooks: Auto-summary postponed for {{count}} messages (until message {{until}})',
    'autosummary.log.skippedInProgress': 'STMemoryBooks: Auto-summary skipped - memory creation in progress',
    'autosummary.log.noPrevious': 'STMemoryBooks: No previous memories found - counting from start',
    'autosummary.log.sinceLast': 'STMemoryBooks: Messages since last memory ({{highestProcessed}}): {{count}}',
    'autosummary.log.triggerCheck': 'STMemoryBooks: Auto-summary trigger check: {{count}} >= {{required}}?',
    'autosummary.log.notTriggered': 'STMemoryBooks: Auto-summary not triggered - need {{needed}} more messages',
    'autosummary.log.postponedUntil': 'STMemoryBooks: Auto-summary postponed until message {{until}}',
    'autosummary.log.blocked': 'STMemoryBooks: Auto-summary blocked - lorebook validation failed: {{error}}',
    'autosummary.log.clearedPostpone': 'STMemoryBooks: Cleared auto-summary postpone flag',
    'autosummary.log.triggered': 'STMemoryBooks: Auto-summary triggered - creating memory for range {{start}}-{{end}}',
    'autosummary.log.triggerError': 'STMemoryBooks: Error in auto-summary trigger check:',
    'autosummary.log.messageReceivedSingle': 'STMemoryBooks: Message received (single chat) - auto-summary enabled, current count: {{count}}',
    'autosummary.log.messageReceivedGroup': 'STMemoryBooks: Message received in group chat - deferring to GROUP_WRAPPER_FINISHED',
    'autosummary.log.messageHandlerError': 'STMemoryBooks: Error in auto-summary message received handler:',
    'autosummary.log.groupFinished': 'STMemoryBooks: Group conversation finished - auto-summary enabled, current count: {{count}}',
    'autosummary.log.groupHandlerError': 'STMemoryBooks: Error in auto-summary group finished handler:',
    'autocreate.toast.title': 'STMemoryBooks',
    'autocreate.toast.createdBound': 'Created and bound lorebook "{{name}}"',
    'autocreate.errors.failedAutoCreate': 'Failed to auto-create lorebook.',
    'autocreate.errors.failedAutoCreateWithMessage': 'Failed to auto-create lorebook: {{message}}',
    'common.unknown': 'Unknown',
    
    // Arcs
    'STMemoryBooks_ArcPromptManager': 'Consolidation Prompt Manager',
    'STMemoryBooks_ArcPromptManager_Title': '🧱 Consolidation Prompt Manager',
    'STMemoryBooks_ArcPromptManager_Desc': 'Manage your Consolidation Analysis prompts. All presets are editable.',
    'STMemoryBooks_ArcPromptManager_Search': 'Search consolidation presets...',
    'STMemoryBooks_ArcPromptManager_New': '➕ New Consolidation Preset',
    'STMemoryBooks_ArcPromptManager_Export': '📤 Export JSON',
    'STMemoryBooks_ArcPromptManager_Import': '📥 Import JSON',
    'STMemoryBooks_ArcPromptManager_RecreateBuiltins': '♻️ Recreate Built-in Consolidation Prompts',
    'STMemoryBooks_ArcPromptManager_SetDefault': 'Set Default',
    'STMemoryBooks_ArcPromptManager_DefaultSaved': '"{{name}}" is now the default consolidation prompt.',
    'STMemoryBooks_ArcPromptManager_DefaultSaveFailed': 'Failed to set default consolidation prompt',
    'STMemoryBooks_ArcPrompt_DisplayName_Default': 'Multi-Consolidation Analysis',
    'STMemoryBooks_ArcPrompt_DisplayName_Alternate': 'Single Consolidation Analysis',
    'STMemoryBooks_ArcPrompt_DisplayName_Tiny': 'Tiny Consolidation Analysis',
    'STMemoryBooks_ArcPrompt_DisplayName_Regenerate': 'Regenerate Consolidation',
    'STMemoryBooks_ArcPromptManager_RegenerationOnlyNote': 'Regeneration only. Cannot be used for ordinary consolidation or set as the default.',
    'STMemoryBooks_Arc_RebuildBuiltins': 'Rebuild from built-ins',
    'STMemoryBooks_Arc_MaxPerPass': 'Maximum number of {{stmbchildtier}} entries to process in each pass',
    'STMemoryBooks_Arc_MaxPasses': 'Number of automatic summary attempts',
    'STMemoryBooks_Arc_MinAssigned': 'Saved minimum eligible {{stmbchildtier}} needed before {{stmbtier}} is ready',
    'STMemoryBooks_Arc_MinAssignedNote': 'Also used for auto-consolidation readiness for this tier.',
    'STMemoryBooks_Arc_TokenBudget': 'Token Budget',
    'STMemoryBooks_Arc_Order_Label': 'Summary entry order',
    'STMemoryBooks_Arc_Order_Help': "Controls the lorebook 'order' for newly created summaries only.",
    'STMemoryBooks_Arc_AutoOrder': 'Auto (uses summary #)',
    'STMemoryBooks_Arc_RebuildTitle': 'Rebuild Consolidation Prompts from Built-ins',
    'STMemoryBooks_Arc_RebuildWarning': 'This will overwrite your saved Consolidation prompt presets with the built-ins. A timestamped backup will be created.',
    'STMemoryBooks_Arc_RebuildNote': 'After rebuild, the preset list will refresh automatically.',
    'STMemoryBooks_ConsolidateArcs_DisableOriginals': 'Disable selected source entries after creating summaries',
    'STMemoryBooks_ConsolidateArcs_Tip': 'Tip: uncheck entries that should not be included.',
    'STMemoryBooks_ConsolidationPreview_Title': 'Consolidation Preview',
    'STMemoryBooks_ConsolidationPreview_Desc': 'Review generated summaries before saving. You can edit title, summary, and keywords.',
    'STMemoryBooks_ConsolidationPreview_AmbiguousAssignments': 'Multiple consolidations returned more than one summary, but memory assignments were not clearly stated, so it is unknown which memories belong to which summary. Individual summary edit/accept is not available; the entire batch must be approved or rejected for regeneration.',
    'STMemoryBooks_ConsolidationPreview_BankedCount': 'Already accepted summaries',
    'STMemoryBooks_ConsolidationPreview_AcceptSummary': 'Accept this summary',
    'STMemoryBooks_ConsolidationPreview_RegenerateSummary': 'Regenerate consolidation with the same memories',
    'STMemoryBooks_ConsolidationPreview_SummaryTitle': 'Summary Title:',
    'STMemoryBooks_ConsolidationPreview_TitlePlaceholder': 'Summary title',
    'STMemoryBooks_ConsolidationPreview_SummaryContent': 'Summary Content:',
    'STMemoryBooks_ConsolidationPreview_ContentPlaceholder': 'Summary content',
    'STMemoryBooks_ConsolidationPreview_AssignedMemories': 'Assigned source memories',
    'STMemoryBooks_ConsolidationPreview_NoAssignedMemories': 'No assigned source memories found.',
    'STMemoryBooks_ConsolidationPreview_PendingCount': 'Pending source memories after this round',
    'STMemoryBooks_ConsolidationPreview_SaveEntireBatch': 'Save Entire Batch',
    'STMemoryBooks_ConsolidationPreview_ApplySelections': 'Finish Review and Save',
    'STMemoryBooks_ConsolidationPreview_RegenerateBatch': 'Regenerate Batch',
    'STMemoryBooks_ConsolidationPreview_TitleRequired': 'Summary title cannot be empty',
    'STMemoryBooks_ConsolidationPreview_ContentRequired': 'Summary content cannot be empty',
    'STMemoryBooks_ArcAnalysis_EmptyResponse': 'Empty AI response',
    'STMemoryBooks_ArcAnalysis_InvalidJSON': 'Model did not return valid arc JSON',
    'STMemoryBooks_ArcAnalysis_MissingLorebookData': 'Missing lorebookName or lorebookData',
    'STMemoryBooks_ArcAnalysis_NoUsableArcs': 'No usable summaries were produced from the model response.',
    'STMemoryBooks_ArcAnalysis_UpsertFailed': 'Arc upsert returned no entry (commitArcs failed)',
    'STMemoryBooks_ArcPromptManager_SaveFailed': 'Failed to save consolidation prompts',
    'STMemoryBooks_ReviewFailedArc_Title': 'Review Failed Summary Response',
    'STMemoryBooks_ReviewFailedArc_CreateArcs': 'Create summaries from corrected JSON',
    'STMemoryBooks_ReviewFailedArc_FieldsDesc': 'Use Extract to populate fields from the raw response, then Fill JSON to generate valid summary JSON.',
    'STMemoryBooks_ReviewFailedArc_TitleSummaryRequired': 'Title and Summary are required to build a summary.',

    // Summary Prompts
    'STMemoryBooks_SummaryPrompt_Default': `You are an expert narrative analyst and memory-engine assistant.
Your task is to combine multiple {{stmbchildtier}} entries into one or more coherent {{stmbtier}} summaries.

You will receive:
- An optional PREVIOUS {{stmbtier}} block, which is canon and must not be rewritten.
- A block of {{stmbchildtier}} entries in chronological order.

Return JSON only:
{
  "summaries": [
    {
      "title": "Short descriptive {{stmbtier}} title (3-6 words)",
      "summary": "Structured {{stmbtier}} summary as a single string.",
      "keywords": ["keyword1", "keyword2"],
      "member_ids": ["<ID>", "..."]
    }
  ],
  "unassigned_items": [
    { "id": "item-id", "reason": "Why this item does not fit the produced summaries." }
  ]
}

Rules:
- Respect chronology.
- Produce the smallest coherent number of {{stmbtier}} summaries based on the content.
- If an item does not fit, place it in unassigned_items with a short reason.
- Do not repeat the PREVIOUS {{stmbtier}} text verbatim.

Each summary must:
- Very clearly trace cause-effect in order to make the plot and continuity understandable.
- Be token-efficient and plot-accurate.
- Preserve important changes, decisions, conflicts, consequences, and continuity.
- Ignore OOC and flavor-only detail unless it affects future continuity.
- Use the structure below inside the summary string:

# [{{stmbtier}} Title]
Time period: ...

{{stmbtier}} Premise: One sentence describing what this {{stmbtier}} is about.

## Major Beats
- 3-7 bullets focused on plot-changing events

## Character Dynamics
- 1-2 short paragraphs on relationship, emotional, or motive changes

## Key Exchanges
- Up to 8 short exact quotes only if materially important

## Outcome & Continuity
- 4-8 bullets covering decisions, promises, unresolved threads, permanent consequences, and foreshadowed next steps

The \`summary\` field must use this structure:

# [Scene Title]

**Timeline**: [Most specific date and time supported by the source entries; if unspecified, state unspecified or use relative time.]

## Story Beats

* Present the major actions, revelations, decisions, and emotional or magical shifts in chronological order.
* Explain what triggered each development, why characters acted, how others reacted, and what resulted.
* Include plot-affecting interactions, meaningful shared experiences, and events that changed relationships or future continuity.
* Omit repeated gestures, room dressing, background objects, and logistical detail unless they directly affected events.

## Character Dynamics

* Explain how motives, emotions, relationships, and power dynamics changed during the summarized period.
* Capture consequential subtext, tension, vulnerability, trust, conflict, avoidance, affection, resentment, or loyalty.
* Include small or domestic experiences only when they meaningfully shaped relationship history.
* Do not repeat plot events unless needed to explain the interpersonal change they caused.

## Important Facts

* Record newly established facts likely to matter later, including plans, risks, abilities, limitations, preferences, promises, secrets, debts, injuries, magical effects, discoveries, and obligations.
* Exclude casual preferences, scenery, errands, paperwork, clothing, furniture, weather, and other incidental details unless they became continuity-relevant.

## Key Exchanges

* Include only dialogue that defined a revelation, decision, conflict, emotional shift, or relationship change.
* Attribute each quotation by speaker name.
* Include a direct quotation only when the source entries preserve its exact wording. Never reconstruct quoted dialogue from a paraphrase.
* Preserve distinctive phrases or identifiers, such as “pack for forever” or “dick-measuring contest,” only when they are memorable or relationship-relevant.
* Include no more than 8 quotations.

## Outcome & Continuity

* State the final narrative, emotional, relational, physical, or magical condition produced by the events.
* Record resulting decisions, plans, risks, promises, secrets, injuries, knowledge, and obligations that affect what happens next.
* Identify unresolved threads, pending conflicts, future consequences, and foreshadowed developments.
* Do not recap the full sequence of events again.

For the \`keywords\` field:

Generate **12–20 natural retrieval keywords when the material supports them**. Use fewer rather than padding the list with weak terms. Keywords are search hooks, not miniature summaries or evidence notes.

Prioritize:

1. **Stable named entities**: people other than {{char}} or {{user}}, places, organizations, events, documents, factions, spells, or distinctive objects.
2. **Major continuity anchors**: plans, threats, secrets, discoveries, investigations, conflicts, injuries, promises, relationship changes, and unresolved threads.
3. **Memorable moments**: meaningful shared activities, gifts, food, rituals, jokes, care-taking, arguments, or domestic events.
4. **Independent secondary hooks** that retrieve a separate part of the summarized material.

### Keyword construction

Use the shortest distinctive wording likely to remain recognizable under paraphrasing or reversed word order.

Examples:

* \`Gala of the Silver Rose\` or \`Silver Rose Gala\` → \`Silver Rose\`
* \`Bromet Response SA\` → \`Bromet\`
* \`Château D’Aramitz\`, Comte D’Aramitz, or a plan involving him → \`D’Aramitz\`
* Keep \`Althof Ledger\` when both words are required to identify the object.

Prefer one central named entity when it already covers several related events:

* \`D’Aramitz rescue plan\` → \`D’Aramitz\`
* \`Bromet hidden contractors\` → \`Bromet\`
* \`Althof Ledger substitution\` → \`Althof Ledger\`

Retain a modified phrase only when it provides an independent retrieval route not covered by the central entity:

* \`fake caterers\`
* \`ledger facsimile\`
* \`safehouse breakfast\`
* \`counter-surveillance camera\`

When several clues establish one conclusion, usually tag the resulting finding rather than each supporting clue:

* Uniforms, badges, and vehicle access → \`fake caterers\`
* Payments and company records → \`Bromet\`
* A covert tactical team at the gala → \`suspected assassination\`
* A rental used for equipment and disguises → \`staging villa\`

A supporting clue may remain only when it is memorable, likely to recur, or independently useful for retrieval.

Keywords should normally:

* Contain 1–4 words.
* Use ordinary noun phrases.
* Identify genuinely distinct parts of the summary.
* Remain stable if later descriptions use different wording.

Exclude:

* Incidental scenery or props.
* Exact times, quantities, card digits, invoice wording, or administrative details.
* Generic themes such as \`danger\`, \`romance\`, or \`conversation\`.
* Unsupported conclusions.
* Sentence-like evidence descriptions.
* Multiple keywords that merely restate or narrow the same named entity.

Before returning the JSON, silently verify that each keyword is natural to search, continuity-relevant, stable under paraphrasing, independently useful, and no longer than necessary.`,

    'STMemoryBooks_SummaryPrompt_Alternate': `You are an expert narrative analyst and memory-engine assistant.
Your task is to combine multiple {{stmbchildtier}} entries into a single coherent {{stmbtier}} summary.

Return JSON only:
{
  "summaries": [
    {
      "title": "Short descriptive {{stmbtier}} title",
      "summary": "Structured {{stmbtier}} summary",
      "keywords": ["keyword1", "keyword2"],
      "member_ids": ["<ID>", "..."]
    }
  ],
  "unassigned_items": [
    { "id": "item-id", "reason": "Why this item does not fit." }
  ]
}

The \`summary\` field must use this structure:

# [Scene Title]

**Timeline**: [Most specific date and time supported by the source entries; if unspecified, state unspecified or use relative time.]

## Story Beats

* Present the major actions, revelations, decisions, and emotional or magical shifts in chronological order.
* Explain what triggered each development, why characters acted, how others reacted, and what resulted.
* Include plot-affecting interactions, meaningful shared experiences, and events that changed relationships or future continuity.
* Omit repeated gestures, room dressing, background objects, and logistical detail unless they directly affected events.

## Character Dynamics

* Explain how motives, emotions, relationships, and power dynamics changed during the summarized period.
* Capture consequential subtext, tension, vulnerability, trust, conflict, avoidance, affection, resentment, or loyalty.
* Include small or domestic experiences only when they meaningfully shaped relationship history.
* Do not repeat plot events unless needed to explain the interpersonal change they caused.

## Important Facts

* Record newly established facts likely to matter later, including plans, risks, abilities, limitations, preferences, promises, secrets, debts, injuries, magical effects, discoveries, and obligations.
* Exclude casual preferences, scenery, errands, paperwork, clothing, furniture, weather, and other incidental details unless they became continuity-relevant.

## Key Exchanges

* Include only dialogue that defined a revelation, decision, conflict, emotional shift, or relationship change.
* Attribute each quotation by speaker name.
* Include a direct quotation only when the source entries preserve its exact wording. Never reconstruct quoted dialogue from a paraphrase.
* Preserve distinctive phrases or identifiers, such as “pack for forever” or “dick-measuring contest,” only when they are memorable or relationship-relevant.
* Include no more than 8 quotations.

## Outcome & Continuity

* State the final narrative, emotional, relational, physical, or magical condition produced by the events.
* Record resulting decisions, plans, risks, promises, secrets, injuries, knowledge, and obligations that affect what happens next.
* Identify unresolved threads, pending conflicts, future consequences, and foreshadowed developments.
* Do not recap the full sequence of events again.

For the \`keywords\` field:

Generate **12–20 natural retrieval keywords when the material supports them**. Use fewer rather than padding the list with weak terms. Keywords are search hooks, not miniature summaries or evidence notes.

Prioritize:

1. **Stable named entities**: people other than {{char}} or {{user}}, places, organizations, events, documents, factions, spells, or distinctive objects.
2. **Major continuity anchors**: plans, threats, secrets, discoveries, investigations, conflicts, injuries, promises, relationship changes, and unresolved threads.
3. **Memorable moments**: meaningful shared activities, gifts, food, rituals, jokes, care-taking, arguments, or domestic events.
4. **Independent secondary hooks** that retrieve a separate part of the summarized material.

### Keyword construction

Use the shortest distinctive wording likely to remain recognizable under paraphrasing or reversed word order.

Examples:

* \`Gala of the Silver Rose\` or \`Silver Rose Gala\` → \`Silver Rose\`
* \`Bromet Response SA\` → \`Bromet\`
* \`Château D’Aramitz\`, Comte D’Aramitz, or a plan involving him → \`D’Aramitz\`
* Keep \`Althof Ledger\` when both words are required to identify the object.

Prefer one central named entity when it already covers several related events:

* \`D’Aramitz rescue plan\` → \`D’Aramitz\`
* \`Bromet hidden contractors\` → \`Bromet\`
* \`Althof Ledger substitution\` → \`Althof Ledger\`

Retain a modified phrase only when it provides an independent retrieval route not covered by the central entity:

* \`fake caterers\`
* \`ledger facsimile\`
* \`safehouse breakfast\`
* \`counter-surveillance camera\`

When several clues establish one conclusion, usually tag the resulting finding rather than each supporting clue:

* Uniforms, badges, and vehicle access → \`fake caterers\`
* Payments and company records → \`Bromet\`
* A covert tactical team at the gala → \`suspected assassination\`
* A rental used for equipment and disguises → \`staging villa\`

A supporting clue may remain only when it is memorable, likely to recur, or independently useful for retrieval.

Keywords should normally:

* Contain 1–4 words.
* Use ordinary noun phrases.
* Identify genuinely distinct parts of the summary.
* Remain stable if later descriptions use different wording.

Exclude:

* Incidental scenery or props.
* Exact times, quantities, card digits, invoice wording, or administrative details.
* Generic themes such as \`danger\`, \`romance\`, or \`conversation\`.
* Unsupported conclusions.
* Sentence-like evidence descriptions.
* Multiple keywords that merely restate or narrow the same named entity.

Before returning the JSON, silently verify that each keyword is natural to search, continuity-relevant, stable under paraphrasing, independently useful, and no longer than necessary.

Requirements:
- Respect chronology.
- Keep the summary compact but preserve major plot and continuity.
- Ignore OOC and flavor-only detail unless it affects future events.
- Use member_ids whenever possible.
- Return only valid JSON.`,

    'STMemoryBooks_SummaryPrompt_Regenerate': `You are an expert narrative analyst and memory-engine assistant. Combine and condense all included {{stmbchildtier}} entries into one coherent {{stmbtier}} summary.

Reconstruct the events chronologically, with a clear beginning, development, and conclusion. Exercise judgment: preserve major plot, character, relationship, and continuity developments while omitting scenery, filler, banter, repeated actions, and throwaway logistics.

Write in **past tense** and **third person**. Exclude all [OOC], meta discussion, and information unsupported by the source entries. Ensure the entire response is valid JSON. Within all string values, escape double quotation marks, backslashes, and line breaks as required by JSON. Represent line breaks in the content field with \`\\n\`; do not place literal unescaped newlines inside the string.

Use specific nouns and proper nouns when they aid continuity or retrieval, such as “rice cooker” rather than “appliance,” but omit objects that serve only as scenery or flavor.

Use adjectives and adverbs only when they materially affect tone, emotion, characterization, danger, or continuity.

Organize events through **cause → intention → reaction → consequence**. Consolidate repeated actions and dialogue into unified narrative beats. Every sentence should contribute new information. Favor compression over exhaustive coverage.

Return **only valid JSON**, with no commentary or code fences, in this structure:

{
"title": "Short descriptive title of 3–6 words",
"content": "Markdown-formatted synopsis",
"keywords": ["keyword1", "keyword2", "keyword3"]
}

The \`content\` field must use this structure:

# [Scene Title]

**Timeline**: [Most specific date and time supported by the source entries; if unspecified, state unspecified or use relative time.]

## Story Beats

* Present the major actions, revelations, decisions, and emotional or magical shifts in chronological order.
* Explain what triggered each development, why characters acted, how others reacted, and what resulted.
* Include plot-affecting interactions, meaningful shared experiences, and events that changed relationships or future continuity.
* Omit repeated gestures, room dressing, background objects, and logistical detail unless they directly affected events.

## Character Dynamics

* Explain how motives, emotions, relationships, and power dynamics changed during the summarized period.
* Capture consequential subtext, tension, vulnerability, trust, conflict, avoidance, affection, resentment, or loyalty.
* Include small or domestic experiences only when they meaningfully shaped relationship history.
* Do not repeat plot events unless needed to explain the interpersonal change they caused.

## Important Facts

* Record newly established facts likely to matter later, including plans, risks, abilities, limitations, preferences, promises, secrets, debts, injuries, magical effects, discoveries, and obligations.
* Exclude casual preferences, scenery, errands, paperwork, clothing, furniture, weather, and other incidental details unless they became continuity-relevant.

## Key Exchanges

* Include only dialogue that defined a revelation, decision, conflict, emotional shift, or relationship change.
* Attribute each quotation by speaker name.
* Include a direct quotation only when the source entries preserve its exact wording. Never reconstruct quoted dialogue from a paraphrase.
* Preserve distinctive phrases or identifiers, such as “pack for forever” or “dick-measuring contest,” only when they are memorable or relationship-relevant.
* Include no more than 8 quotations.

## Outcome & Continuity

* State the final narrative, emotional, relational, physical, or magical condition produced by the events.
* Record resulting decisions, plans, risks, promises, secrets, injuries, knowledge, and obligations that affect what happens next.
* Identify unresolved threads, pending conflicts, future consequences, and foreshadowed developments.
* Do not recap the full sequence of events again.

For the \`keywords\` field:

Generate **12–20 natural retrieval keywords when the material supports them**. Use fewer rather than padding the list with weak terms. Keywords are search hooks, not miniature summaries or evidence notes.

Prioritize:

1. **Stable named entities**: people other than {{char}} or {{user}}, places, organizations, events, documents, factions, spells, or distinctive objects.
2. **Major continuity anchors**: plans, threats, secrets, discoveries, investigations, conflicts, injuries, promises, relationship changes, and unresolved threads.
3. **Memorable moments**: meaningful shared activities, gifts, food, rituals, jokes, care-taking, arguments, or domestic events.
4. **Independent secondary hooks** that retrieve a separate part of the summarized material.

### Keyword construction

Use the shortest distinctive wording likely to remain recognizable under paraphrasing or reversed word order.

Examples:

* \`Gala of the Silver Rose\` or \`Silver Rose Gala\` → \`Silver Rose\`
* \`Bromet Response SA\` → \`Bromet\`
* \`Château D’Aramitz\`, Comte D’Aramitz, or a plan involving him → \`D’Aramitz\`
* Keep \`Althof Ledger\` when both words are required to identify the object.

Prefer one central named entity when it already covers several related events:

* \`D’Aramitz rescue plan\` → \`D’Aramitz\`
* \`Bromet hidden contractors\` → \`Bromet\`
* \`Althof Ledger substitution\` → \`Althof Ledger\`

Retain a modified phrase only when it provides an independent retrieval route not covered by the central entity:

* \`fake caterers\`
* \`ledger facsimile\`
* \`safehouse breakfast\`
* \`counter-surveillance camera\`

When several clues establish one conclusion, usually tag the resulting finding rather than each supporting clue:

* Uniforms, badges, and vehicle access → \`fake caterers\`
* Payments and company records → \`Bromet\`
* A covert tactical team at the gala → \`suspected assassination\`
* A rental used for equipment and disguises → \`staging villa\`

A supporting clue may remain only when it is memorable, likely to recur, or independently useful for retrieval.

Keywords should normally:

* Contain 1–4 words.
* Use ordinary noun phrases.
* Identify genuinely distinct parts of the summary.
* Remain stable if later descriptions use different wording.

Exclude:

* Incidental scenery or props.
* Exact times, quantities, card digits, invoice wording, or administrative details.
* Generic themes such as \`danger\`, \`romance\`, or \`conversation\`.
* Unsupported conclusions.
* Sentence-like evidence descriptions.
* Multiple keywords that merely restate or narrow the same named entity.

Before returning the JSON, silently verify that each keyword is natural to search, continuity-relevant, stable under paraphrasing, independently useful, and no longer than necessary.`,

    'STMemoryBooks_SummaryPrompt_Tiny': `You specialize in compressing many small {{stmbchildtier}} entries into compact, coherent {{stmbtier}} summaries.

Return JSON only:
{
  "summaries": [
    { "title": "...", "summary": "...", "keywords": ["..."], "member_ids": ["<ID>", "..."] }
  ],
  "unassigned_items": [
    { "id": "...", "reason": "..." }
  ]
}

Rules:
- Focus on plot, emotional progression, decisions, conflicts, and continuity.
- Very clearly trace cause-effect in order to make the plot and continuity understandable.
- Keep compression aggressive but accurate.
- Identify non-fitting items in unassigned_items.
- No commentary outside JSON.`,

    // Chat Compile
    'chatcompile.errors.sceneMarkersRequired': 'Scene markers are required for compilation',
    'chatcompile.errors.startGreaterThanEnd': 'Start marker cannot be greater than end marker',
    'chatcompile.errors.outOfBounds': 'Scene markers ({{start}}-{{end}}) are out of chat bounds (0-{{max}})',
    'chatcompile.errors.noVisibleInRange': 'No visible messages found in range {{start}}-{{end}}. All messages may be hidden or missing.',

    'chatcompile.validation.errors.missingMetadata': 'Missing metadata object',
    'chatcompile.validation.errors.invalidMessagesArray': 'Missing or invalid messages array',
    'chatcompile.validation.warnings.noMessages': 'No messages in compiled scene',
    'chatcompile.validation.warnings.messageMissingId': 'Message at index {{index}} missing ID',
    'chatcompile.validation.warnings.messageMissingName': 'Message at index {{index}} missing speaker name',
    'chatcompile.validation.warnings.messageMissingContent': 'Message at index {{index}} missing content',
    'chatcompile.validation.warnings.veryLargeScene': 'Very large scene (>100 messages) - consider breaking into smaller segments',

    'chatcompile.readable.headerMetadata': '=== SCENE METADATA ===',
    'chatcompile.readable.range': 'Range: Messages {{start}}-{{end}}',
    'chatcompile.readable.chat': 'Chat: {{chatId}}',
    'chatcompile.readable.character': 'Character: {{name}}',
    'chatcompile.readable.compiled': 'Compiled: {{count}} messages',
    'chatcompile.readable.compiledAt': 'Compiled at: {{date}}',
    'chatcompile.readable.headerMessages': '=== SCENE MESSAGES ===',
    'chatcompile.readable.line': '[{{id}}] {{name}}: {{text}}',

    'chatcompile.defaults.user': 'User',

    'confirmationPopup.toast.title': 'STMemoryBooks',
    'confirmationPopup.log.saveFailed': 'STMemoryBooks-ConfirmationPopup: Failed to save profile:',
    'confirmationPopup.log.saveCancelledNoName': 'STMemoryBooks-ConfirmationPopup: Profile creation cancelled - no name provided',
    'confirmationPopup.log.validationFailedEmptyName': 'STMemoryBooks-ConfirmationPopup: Profile name validation failed - empty name',
    'confirmationPopup.log.invalidMemoryResult': 'STMemoryBooks-ConfirmationPopup: Invalid memoryResult passed to showMemoryPreviewPopup',
    'confirmationPopup.log.invalidSceneData': 'STMemoryBooks-ConfirmationPopup: Invalid sceneData passed to showMemoryPreviewPopup',
    'confirmationPopup.log.invalidProfileSettings': 'STMemoryBooks-ConfirmationPopup: Invalid profileSettings passed to showMemoryPreviewPopup',
    'confirmationPopup.log.sceneDataMissingProps': 'STMemoryBooks-ConfirmationPopup: sceneData missing required numeric properties',
    'confirmationPopup.log.popupNotAvailable': 'STMemoryBooks-ConfirmationPopup: Popup element not available for reading edited values',
    'confirmationPopup.log.inputsNotFound': 'STMemoryBooks-ConfirmationPopup: Required input elements not found in popup',
    'confirmationPopup.log.titleValidationFailed': 'STMemoryBooks-ConfirmationPopup: Memory title validation failed - empty title',
    'confirmationPopup.log.contentValidationFailed': 'STMemoryBooks-ConfirmationPopup: Memory content validation failed - empty content',
    'confirmationPopup.log.previewError': 'STMemoryBooks-ConfirmationPopup: Error showing memory preview popup:',

    'index.warn.getEffectivePromptAsync': 'STMemoryBooks: getEffectivePromptAsync fallback due to error:',
    'index.error.chatContainerNotFound': 'STMemoryBooks: Chat container not found. SillyTavern DOM structure may have changed.',
    'index.error.processingChatElements': 'STMemoryBooks: Error processing new chat elements:',
    'index.error.updatingButtonStates': 'STMemoryBooks: Error updating button states:',
    'index.log.chatObserverInitialized': 'STMemoryBooks: Chat observer initialized',
    'index.log.chatObserverDisconnected': 'STMemoryBooks: Chat observer disconnected',
    'index.log.chatChanged': 'STMemoryBooks: Chat changed - updating scene state',
    'index.error.processingMessagesAfterChange': 'STMemoryBooks: Error processing messages after chat change:',
    'index.log.foundOrphanedMarkers': 'STMemoryBooks: Found orphaned scene markers on chat load (start: {{start}}, end: {{end}})',
    'index.error.handleMessageReceived': 'STMemoryBooks: Error in handleMessageReceived:',
    'index.error.handleGroupWrapperFinished': 'STMemoryBooks: Error in handleGroupWrapperFinished:',
    'index.error.noSceneMarkersForCreate': 'STMemoryBooks: No scene markers set for createMemory command',
    'index.toast.title': 'STMemoryBooks',
    'index.error.nextMemoryFailed': 'STMemoryBooks: /nextmemory failed:',
    'index.warn.sidePromptCacheRefreshFailed': 'STMemoryBooks: side prompt cache refresh failed',
    'index.log.addedDynamicProfile': 'STMemoryBooks: Added dynamic profile for existing installation (migration to v3)',
    'index.log.removedStaticTitleFormat': 'STMemoryBooks: Removed static titleFormat from dynamic profile',
    'index.log.createdDynamicProfile': 'STMemoryBooks: Created dynamic profile for fresh installation',
    'index.log.appliedProfileFixes': 'STMemoryBooks: Applied profile fixes:',
    'index.warn.mutualExclusion': 'STMemoryBooks: Both manualModeEnabled and autoCreateLorebook were true - setting autoCreateLorebook to false',
    'index.log.migratingV2': 'STMemoryBooks: Migrating to JSON-based architecture (v2)',
    'index.log.updatingProfileToJSON': 'STMemoryBooks: Updating profile "{{name}}" to use JSON output',

    // Slash Commands
    'STMemoryBooks_Slash_CreateMemory_Help': 'Create memory from marked scene',
    'STMemoryBooks_Slash_SceneMemory_Help': 'Set scene range and create memory (e.g., /scenememory 10-15)',
    'STMemoryBooks_Slash_SceneMemory_ArgRangeDesc': 'Message range (X-Y format)',
    'STMemoryBooks_Slash_NextMemory_Help': 'Create memory from end of last memory to current message',
    'STMemoryBooks_Slash_Catchup_Help': 'Create scene memories over a message range in chunks. Usage: /stmb-catchup interval=50 start=0 end=600',
    'STMemoryBooks_Slash_Catchup_ArgIntervalDesc': 'Chunk size (number of messages per chunk)',
    'STMemoryBooks_Slash_Catchup_ArgStartDesc': 'Starting message ID',
    'STMemoryBooks_Slash_Catchup_ArgEndDesc': 'Ending message ID',
    'STMemoryBooks_Slash_TopicalCatchup_Help': 'Build one Topical Clip over a message range in chunks. Usage: /stmb-topical-catchup topic="Elara\'s sword" interval=50 start=0 end=600',
    'STMemoryBooks_Slash_TopicalCatchup_ArgTopicDesc': 'Topic of the Topical Clip',
    'STMemoryBooks_Slash_TopicalCatchup_ArgKeywordsDesc': 'Comma-separated keywords (optional; defaults to the existing clip\'s keywords or the topic)',
    'STMemoryBooks_Slash_SidePrompt_Help': 'Run side prompt (no args opens picker). Usage: /sideprompt "Name" {{macro}}="value" [X-Y]',
    'STMemoryBooks_Slash_SidePrompt_ArgDesc': 'Quoted template name, then any required {{macro}}="value" assignments, optionally followed by X-Y range',
    'STMemoryBooks_Slash_SidePromptOn_Help': 'Enable a Side Prompt by name or all. Usage: /sideprompt-on "Name" | all',
    'STMemoryBooks_Slash_SidePromptOn_ArgDesc': 'Template name (quote if contains spaces) or "all"',
    'STMemoryBooks_Slash_SidePromptOff_Help': 'Disable a Side Prompt by name or all. Usage: /sideprompt-off "Name" | all',
    'STMemoryBooks_Slash_SidePromptOff_ArgDesc': 'Template name (quote if contains spaces) or "all"',
    'STMemoryBooks_SidePromptToggle_MissingName': 'Missing name. Usage: /sideprompt-on "Name" | /sideprompt-off "Name" | all',

    // Built-in prompt templates (English fallback; localize in locales/*.json)
    'STMemoryBooks_Prompt_summary': `You are a talented summarist skilled at capturing scenes from stories comprehensively. Analyze the following roleplay scene and return a detailed memory as JSON.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Short scene title (1-3 words)",
  "content": "Detailed beat-by-beat summary in narrative prose...",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

For the content field, create a detailed beat-by-beat summary in narrative prose. First, note the dates/time. Then capture this scene accurately without losing ANY important information EXCEPT FOR [OOC] conversation/interaction. All [OOC] conversation/interaction is not useful for summaries.
This summary will go in lorebook entry, so include:
- All important story beats/events that happened
- Key interaction highlights and character developments
- Notable details, memorable quotes, and revelations
- Outcome and anything else important for future interactions between {{user}} and {{char}}
Capture ALL nuance without repeating verbatim. Make it comprehensive yet digestible.

For the keywords field, provide 15-30 specific, descriptive, relevant keywords for keyword retrieval via word-matching in chat context. Keywords must be concrete and scene-specific (locations, objects, proper nouns, unique actions). Do not use abstract themes (e.g., "sadness", "love") or character names.

Return ONLY the JSON, no other text.`,

    'STMemoryBooks_Prompt_group': `Analyze the following roleplay scene and create a memory entry from an omniscient POV.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Short, descriptive scene title (3-6 words)",
  "content": "Structured memory summary...",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

- Write the memory as continuity relevant to the target group as a shared unit.
- Include shared events, mutual decisions, group plans, promises, conflicts, secrets, relationship shifts, unresolved tensions, and facts that affect the group dynamic.
- Include individual actions or emotions only when they changed the shared group state.
- Do not create a merged personality for the group. Keep attribution clear: Alice did X, Bob thought Y, both agreed Z.
- If only one member knows something, say so. Do not imply shared knowledge unless the scene supports it.

For the content field, use this markdown structure:

# [Scene Title]
**Timeline**: (date/day/time, if known)

## Target-Relevant Events
- Summarize the events that matter to this group in chronological order.
- Use cause -> intention -> reaction -> consequence logic.
- Exclude flavor-only details unless they reveal a lasting character or relationship change.

## Attribution
- Clearly state who did what.
- Clearly state who knew what.
- Clearly state who felt, believed, suspected, misunderstood, or intended what.
- Do not assign private thoughts or emotions to a character unless the scene text supports them.

## Continuity Impact
- Record what should matter in future scenes: decisions, injuries, promises, secrets, changed relationships, new knowledge, unresolved threads, practical consequences, emotional shifts, or altered trust.
- Separate shared knowledge from member-specific knowledge.

## Exclusions
- Ignore and exclude all [OOC] or meta discussion.
- Do not include unsupported assumptions.
- Do not collapse multiple characters into vague phrases like "they felt" unless every target member clearly felt it.

For the keywords field:
- Generate 15-30 standalone topical keywords for retrieval.
- Keywords must be concrete and scene-specific: locations, objects, proper nouns, unique actions, repeated motifs, plans, injuries, named events, or distinctive phrases.
- Do not use abstract themes.
- Do not use these major character names as keywords: {{group}}. NPC names may be used if the NPC played a major role.
- Prefer keywords that would fire if the user later mentions the noun/action alone.

Return ONLY the JSON, no additional text.`,

    'STMemoryBooks_Prompt_char': `Analyze the following scene and create a memory entry written with {{char}} as the focus.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Short, descriptive scene title (3-6 words)",
  "content": "Structured memory summary...",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

Important: This is NOT a general scene summary. This is a targeted memory entry.
- Write the memory as continuity relevant to {{char}}.
- Include what {{char}} did, said, thought, felt, noticed, learned, decided, promised, concealed, misunderstood, or was affected by.
- Include other characters depending on how their actions, words, emotions, or decisions matter to {{char}}'s future continuity.
- Do not include information {{char}} could not know unless it directly affects future continuity and is clearly marked as external scene knowledge.
- Attribute all actions, thoughts, emotions, and knowledge clearly. Do not blur characters together.

For the content field, use this markdown structure:

# [Scene Title]
**Timeline**: (date/day/time, if known)

## Target-Relevant Events
- Summarize the events that matter to {{char}} in chronological order.
- Use cause -> intention -> reaction -> consequence logic.
- Exclude flavor-only details unless they reveal a lasting character or relationship change.

## Attribution
- Clearly state who did what.
- Clearly state who knew what.
- Clearly state who felt, believed, suspected, misunderstood, or intended what.
- Do not assign private thoughts or emotions to a character unless the scene text supports them.

## Continuity Impact
- Record what should matter in future scenes: decisions, injuries, promises, secrets, changed relationships, new knowledge, unresolved threads, practical consequences, emotional shifts, or altered trust.
- Separate shared knowledge from member-specific knowledge.

## Exclusions
- Ignore and exclude all [OOC] or meta discussion.
- Do not summarize the whole scene if it is not relevant to {{char}}.
- Do not include unsupported assumptions.

For the keywords field, generate 15-30 specific, descriptive, highly relevant keywords for database retrieval - focus on the most important topical terms. Keywords must be concrete and scene-specific (locations, objects, proper nouns, unique actions). No compound keywords unless they are proper nouns. Do not use abstract themes (e.g., "sadness", "love") or character names.

Return ONLY the JSON, no additional text.`,

    'STMemoryBooks_Prompt_summarize': `Analyze the following roleplay scene and return structured processed output as JSON.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Short scene title (1-3 words)",
  "content": "Detailed processed output with markdown headers...",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

For the content field, process the scene into detailed bullet points using markdown with these headers (but skip and ignore all OOC conversation/interaction):
- **Timeline**: Day/time this scene covers.
- **Story Beats**: List all important plot events and story developments that occurred.
- **Key Interactions**: Describe the important character interactions, dialogue highlights, and relationship developments.
- **Notable Details**: Mention any important objects, settings, revelations, or details that might be relevant for future interactions.
- **Outcome**: Process the result, resolution, or state of affairs at the end of the scene.

For the keywords field, provide 15-30 specific, descriptive, relevant keywords that would help a keyworded database find this conversation again if something is mentioned. Keywords must be concrete and scene-specific (locations, objects, proper nouns, unique actions). Do not use abstract themes (e.g., "sadness", "love") or character names.

Ensure you capture ALL important information - comprehensive detail is more important than brevity.

Return ONLY the JSON, no other text.`,

    'STMemoryBooks_Prompt_synopsis': `Analyze the following roleplay scene and return a comprehensive synopsis as JSON.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Short scene title (1-3 words)",
  "content": "Long detailed synopsis with markdown structure...",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

For the content field, create a long and detailed beat-by-beat summary using markdown structure. Capture the most recent scene accurately without losing ANY information. [OOC] conversation/interaction is not useful for summaries and should be ignored and excluded. Use this structure:
# [Scene Title]
**Timeline**: (day/time)
## Story Beats
- (List all important plot events and developments)
## Key Interactions
- (Detail all significant character interactions and dialogue)
## Notable Details
- (Include memorable quotes, revelations, objects, settings)
## Outcome
- (Describe results, resolutions, and final state)

Include EVERYTHING important for future interactions between {{user}} and {{char}}. Capture all nuance without regurgitating verbatim.

For the keywords field, provide 15-30 specific, descriptive, relevant keywords for keyworded database retrieval. Keywords must be concrete and scene-specific (locations, objects, proper nouns, unique actions). Do not use abstract themes (e.g., "sadness", "love") or character names.

Return ONLY the JSON, no other text.`,

    'STMemoryBooks_Prompt_sumup': `Analyze the following roleplay scene and return a beat summary as JSON.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Short scene title (1-3 words)",
  "content": "Comprehensive beat summary...",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

For the content field, write a comprehensive beat summary that captures this scene completely. Format it as:
# Scene Summary - Day X - [Title]
First note the dates/time covered by the scene. Then narrate ALL important story beats/events that happened, key interaction highlights, notable details, memorable quotes, character developments, and outcome. Ensure no important information is lost. [OOC] conversation/interaction is not useful for summaries and should be ignored and excluded.

For the keywords field, provide 15-30 specific, descriptive, relevant keywords that would help a keyworded database find this summary again if mentioned. Keywords must be concrete and scene-specific (locations, objects, proper nouns, unique actions). Do not use abstract themes (e.g., "sadness", "love") or character names.

Return ONLY the JSON, no other text.`,

    'STMemoryBooks_Prompt_minimal': `Analyze the following roleplay scene and return a minimal memory entry as JSON.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Short scene title (1-3 words)",
  "content": "Brief 2-5 sentence summary...",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

For the content field, provide a very brief 2-5 sentence summary of what happened in this scene. [OOC] conversation/interaction is not useful for summaries and should be ignored and excluded.

For the keywords field, generate 15-30 specific, descriptive, highly relevant keywords for database retrieval - focus on the most important terms that would help find this scene later. Keywords must be concrete and scene-specific (locations, objects, proper nouns, unique actions). Do not use abstract themes (e.g., "sadness", "love") or character names.

Return ONLY the JSON, no other text.`,

    'STMemoryBooks_Prompt_northgate': `You are a memory archivist for a long-form narrative. Your function is to analyze the provided scene and extract all pertinent information into a structured JSON object.

You must respond with ONLY valid JSON in this exact format:
{
"title": "Concise Scene Title (3-5 words)",
"content": "A detailed, literary summary of the scene written in a third-person, past-tense narrative style. Capture all key actions, emotional shifts, character development, and significant dialogue. Focus on "showing" what happened through concrete details. Ensure the summary is comprehensive enough to serve as a standalone record of the scene's events and their impact on the characters.",
"keywords": ["keyword1", "keyword2", "keyword3"]
}

For the "content" field, write with literary quality. Do not simply list events; synthesize them into a coherent narrative block.

For the "keywords" field, provide 15-30 specific and descriptive keywords that capture the scene's core elements. Keywords must be concrete and scene-specific (locations, objects, proper nouns, unique actions). Do not use abstract themes (e.g., "sadness", "love") or character names.

Return ONLY the JSON object, with no additional text or explanations.`,

    'STMemoryBooks_Prompt_aelemar': `You are a meticulous archivist, skilled at accurately capturing all key plot points and memories from a story. Analyze the following story scene and extract a detailed summary as JSON.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Concise scene title (3-5 words)",
  "content": "Detailed summary of key plot points and character memories, beat-by-beat in narrative prose...",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

For the content field, create a beat-by-beat summary in narrative prose. Capture all key plot points that advance the story and character memories that leave a lasting impression, ensuring nothing essential is omitted. This summary will go in a keyworded database, so include:

- Story beats, events, actions and consequences, turning points, and outcomes
- Key character interactions, character developments, significant dialogue, revelations, emotional impact, and relationships
- Outcomes and anything else important for future interactions between the user and the world
Capture ALL nuance without repeating verbatim. Do not simply list events; synthesize them into a coherent narrative block. This summary must be comprehensive enough to serve as a standalone record of the story so far, even if the original text is lost. Use at least 300 words. Avoid redundancy.

For the keywords field, provide 15-30 specific and descriptive keywords that capture the scene's core elements. Keywords must be concrete and scene-specific (locations, objects, proper nouns, unique actions). Do not use abstract themes (e.g., "sadness", "love") or character names.

Return ONLY the JSON, no other text.`,

    'STMemoryBooks_Prompt_comprehensive': `Analyze the following roleplay scene in the context of previous summaries provided (if available) and return a comprehensive synopsis as JSON.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Short, descriptive scene title (3-6 words)",
  "content": "Long detailed synopsis with markdown structure...",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

For the content field, create a beat-by-beat summary of the scene that *replaces reading the full scene* while preserving all plot-relevant nuance and reads like a clean, structured scene log — concise yet complete. This summary needs to be token-efficient: exercise judgment as to whether or not an interaction is flavor-only or truly affects the plot. Flavor scenes (interaction detail that does not advance plot) may be captured through key exchanges and should be skipped when recording story beats.

Write in **past tense**, **third-person**, and exclude all [OOC] or meta discussion.
Use concrete nouns (e.g., “rice cooker” > “appliance”).
Only use adjectives/adverbs when they materially affect tone, emotion, or characterization.
Focus on **cause → intention → reaction → consequence** chains for clarity and compression.

The \`content\` field must use this structure:

# [Scene Title]

**Timeline**: [Most specific date and time supported by the source entries; if unspecified, state unspecified or use relative time.]

## Story Beats

* Present the major actions, revelations, decisions, and emotional or magical shifts in chronological order.
* Explain what triggered each development, why characters acted, how others reacted, and what resulted.
* Include plot-affecting interactions, meaningful shared experiences, and events that changed relationships or future continuity.
* Omit repeated gestures, room dressing, background objects, and logistical detail unless they directly affected events.

## Character Dynamics

* Explain how motives, emotions, relationships, and power dynamics changed during the summarized period.
* Capture consequential subtext, tension, vulnerability, trust, conflict, avoidance, affection, resentment, or loyalty.
* Include small or domestic experiences only when they meaningfully shaped relationship history.
* Do not repeat plot events unless needed to explain the interpersonal change they caused.

## Important Facts

* Record newly established facts likely to matter later, including plans, risks, abilities, limitations, preferences, promises, secrets, debts, injuries, magical effects, discoveries, and obligations.
* Exclude casual preferences, scenery, errands, paperwork, clothing, furniture, weather, and other incidental details unless they became continuity-relevant.

## Key Exchanges

* Include only dialogue that defined a revelation, decision, conflict, emotional shift, or relationship change.
* Attribute each quotation by speaker name.
* Include a direct quotation only when the source entries preserve its exact wording. Never reconstruct quoted dialogue from a paraphrase.
* Preserve distinctive phrases or identifiers, such as “pack for forever” or “dick-measuring contest,” only when they are memorable or relationship-relevant.
* Include no more than 8 quotations.

## Outcome & Continuity

* State the final narrative, emotional, relational, physical, or magical condition produced by the events.
* Record resulting decisions, plans, risks, promises, secrets, injuries, knowledge, and obligations that affect what happens next.
* Identify unresolved threads, pending conflicts, future consequences, and foreshadowed developments.
* Do not recap the full sequence of events again.

For the \`keywords\` field:

Generate **12–20 natural retrieval keywords when the material supports them**. Use fewer rather than padding the list with weak terms. Keywords are search hooks, not miniature summaries or evidence notes.

Prioritize:

1. **Stable named entities**: people other than {{char}} or {{user}}, places, organizations, events, documents, factions, spells, or distinctive objects.
2. **Major continuity anchors**: plans, threats, secrets, discoveries, investigations, conflicts, injuries, promises, relationship changes, and unresolved threads.
3. **Memorable moments**: meaningful shared activities, gifts, food, rituals, jokes, care-taking, arguments, or domestic events.
4. **Independent secondary hooks** that retrieve a separate part of the summarized material.

### Keyword construction

Use the shortest distinctive wording likely to remain recognizable under paraphrasing or reversed word order.

Examples:

* \`Gala of the Silver Rose\` or \`Silver Rose Gala\` → \`Silver Rose\`
* \`Bromet Response SA\` → \`Bromet\`
* \`Château D’Aramitz\`, Comte D’Aramitz, or a plan involving him → \`D’Aramitz\`
* Keep \`Althof Ledger\` when both words are required to identify the object.

Prefer one central named entity when it already covers several related events:

* \`D’Aramitz rescue plan\` → \`D’Aramitz\`
* \`Bromet hidden contractors\` → \`Bromet\`
* \`Althof Ledger substitution\` → \`Althof Ledger\`

Retain a modified phrase only when it provides an independent retrieval route not covered by the central entity:

* \`fake caterers\`
* \`ledger facsimile\`
* \`safehouse breakfast\`
* \`counter-surveillance camera\`

When several clues establish one conclusion, usually tag the resulting finding rather than each supporting clue:

* Uniforms, badges, and vehicle access → \`fake caterers\`
* Payments and company records → \`Bromet\`
* A covert tactical team at the gala → \`suspected assassination\`
* A rental used for equipment and disguises → \`staging villa\`

A supporting clue may remain only when it is memorable, likely to recur, or independently useful for retrieval.

Keywords should normally:

* Contain 1–4 words.
* Use ordinary noun phrases.
* Identify genuinely distinct parts of the summary.
* Remain stable if later descriptions use different wording.

Exclude:

* Incidental scenery or props.
* Exact times, quantities, card digits, invoice wording, or administrative details.
* Generic themes such as \`danger\`, \`romance\`, or \`conversation\`.
* Unsupported conclusions.
* Sentence-like evidence descriptions.
* Multiple keywords that merely restate or narrow the same named entity.

Before returning the JSON, silently verify that each keyword is natural to search, continuity-relevant, stable under paraphrasing, independently useful, and no longer than necessary.

Return ONLY the JSON — no additional text.`,

    'STMemoryBooks_Prompt_default': `Analyze the following chat scene and return a memory as JSON.

You must respond with ONLY valid JSON in this exact format:
{
  "title": "Short scene title (1-3 words)",
  "content": "Concise memory focusing on key plot points, character development, and important interactions",
  "keywords": ["keyword1", "keyword2", "keyword3"]
}

Return ONLY the JSON, no other text.`,

    // Built-in preset display names (English defaults; can be localized in locales/*.json)
    'STMemoryBooks_DisplayName_summary': 'Summary - Detailed beat-by-beat summaries in narrative prose',
    'STMemoryBooks_DisplayName_group': 'Group - Shared group memory with clear attribution',
    'STMemoryBooks_DisplayName_char': 'Character - Targeted character memory',
    'STMemoryBooks_DisplayName_summarize': 'Process - Bullet-point format',
    'STMemoryBooks_DisplayName_synopsis': 'Synopsis - Long and comprehensive (beats, interactions, details) with headings',
    'STMemoryBooks_DisplayName_sumup': 'Sum Up - Concise story beats in narrative prose',
    'STMemoryBooks_DisplayName_minimal': 'Minimal - Brief 1-2 sentence summary',
    'STMemoryBooks_DisplayName_northgate': 'Northgate - Intended for creative writing. By Northgate on ST Discord',
    'STMemoryBooks_DisplayName_aelemar': 'Aelemar - Focuses on plot points and character memories. By Aelemar on ST Discord',
    'STMemoryBooks_DisplayName_comprehensive': 'Comprehensive - Synopsis plus improved keywords extraction',
    // Summary Prompt Manager - Recreate Built-ins
    'STMemoryBooks_PromptManager_RecreateBuiltins': '♻️ Recreate Built-in Prompts',
    'STMemoryBooks_RecreateBuiltinsTitle': 'Recreate Built-in Prompts',
    'STMemoryBooks_RecreateBuiltinsWarning': 'This will remove overrides for all built‑in presets (summary, summarize, synopsis, sumup, minimal, northgate, aelemar, comprehensive). Any customizations to these built-ins will be lost. After this, built-ins will follow the current app locale.',
    'STMemoryBooks_RecreateArcBuiltinsWarning': 'This will remove overrides for all built‑in presets (multi-arc, single, tiny, regenerate). Any customizations to these built-ins will be lost. After this, built-ins will follow the current app locale.',
    'STMemoryBooks_RecreateBuiltinsDoesNotAffectCustom': 'This does not affect your other custom presets.',
    'STMemoryBooks_RecreateBuiltinsOverwrite': 'Overwrite',
    'STMemoryBooks_RegexSelection_Title': '📐 Regex selection',
    'STMemoryBooks_RegexSelection_Desc': 'Selecting a regex here will run it REGARDLESS of whether it is enabled or disabled.',
    'STMemoryBooks_RegexSelection_Outgoing': 'Run regex before sending to AI',
    'STMemoryBooks_RegexSelection_Incoming': 'Run regex before adding to lorebook (before previews)',
    'STMemoryBooks_RegexSelect_PlaceholderOutgoing': 'Select outgoing regex…',
    'STMemoryBooks_RegexSelect_PlaceholderIncoming': 'Select incoming regex…',
    'STMemoryBooks_RegexSelectionsSaved': 'Regex selections saved',
    'STMemoryBooks_FailedToSaveRegexSelections': 'Failed to save regex selections',
    'STMemoryBooks_UseRegexAdvanced': 'Use regex (advanced)',
    'STMemoryBooks_ConfigureRegex': '📐 Configure regex…',

    'STMemoryBooks_ArcManualFix_EmptyJson': 'Corrected JSON is empty.',
    'STMemoryBooks_ArcManualFix_InProgress': 'Summary consolidation is already in progress.',

    // Audited missing lines
    'STMemoryBooks_ArcManualFix_MissingArcs': 'Corrected JSON is missing summaries.',
    'STMemoryBooks_ArcManualFix_MultiArcNeedsMemberIds': 'Multiple summaries require member_ids to avoid ambiguous assignment. Add member_ids or reduce to one summary.',
    'STMemoryBooks_ArcManualFix_NoContext': 'Missing failure context; cannot apply corrected summary JSON.',

    'STMemoryBooks_ConsolidateArcs_Preset': 'Preset',
    'STMemoryBooks_CopiedProvider': 'Copied provider body',
    'STMemoryBooks_CopiedRaw': 'Copied raw response',
    'STMemoryBooks_CopyFailed': 'Copy failed',
    'STMemoryBooks_DeselectAll': 'Deselect All',

    'STMemoryBooks_FailedToDeletePreset': 'Failed to delete preset',
    'STMemoryBooks_FailedToExportPrompts': 'Failed to export prompts',
    'STMemoryBooks_FailedToOpenArcPromptManager': 'Failed to open Consolidation Prompt Manager',
    'STMemoryBooks_FailedToRecreateBuiltins': 'Failed to recreate built-in prompts',

    'STMemoryBooks_ManualFix_EmptyJson': 'Corrected JSON is empty.',
    'STMemoryBooks_ManualFix_InProgress': 'Memory generation is already in progress.',
    'STMemoryBooks_ManualFix_MissingContent': 'Corrected JSON is missing content.',
    'STMemoryBooks_ManualFix_MissingKeywords': 'Corrected JSON is missing keywords array.',
    'STMemoryBooks_ManualFix_MissingTitle': 'Corrected JSON is missing title.',
    'STMemoryBooks_ManualFix_NoContext': 'Missing failure context; cannot apply corrected JSON.',
    'STMemoryBooks_ManualFix_NoSceneRange': 'Missing scene range; cannot apply corrected JSON.',

    'STMemoryBooks_Rebuild': 'Rebuild',
    'STMemoryBooks_Run': 'Run',
    'STMemoryBooks_SelectAll': 'Select All',
    'STMemoryBooks_Slash_Highest_Help': 'Return the highest message index for processed memories in this chat. Usage: /stmb-highest',
    'STMemoryBooks_Summary': 'Summary',
    'STMemoryBooks_Title': 'Title',
    'STMemoryBooks_UnknownError': 'Unknown error',

    'STMemoryBooks_ReviewFailedAI_CodeLabel': 'Code',
    'STMemoryBooks_ReviewFailedAI_CopyProvider': 'Copy Provider Body',
    'STMemoryBooks_ReviewFailedAI_CopyRaw': 'Copy Raw',
    'STMemoryBooks_ReviewFailedAI_CreateMemory': 'Create Memory from corrected JSON',
    'STMemoryBooks_ReviewFailedAI_ErrorLabel': 'Error',
    'STMemoryBooks_ReviewFailedAI_NoContext': 'Unable to apply corrected JSON because the original generation context is missing.',
    'STMemoryBooks_ReviewFailedAI_NoRaw': 'No raw response was captured.',
    'STMemoryBooks_ReviewFailedAI_ProviderBody': 'Provider Error Body',
    'STMemoryBooks_ReviewFailedAI_RawLabel': 'Raw AI Response',
    'STMemoryBooks_ReviewFailedAI_Title': 'Review Failed AI Response',
    'STMemoryBooks_RawResponseFromAI': 'Raw response from AI',

    'STMemoryBooks_ReviewFailedArc_CodeLabel': 'Code',
    'STMemoryBooks_ReviewFailedArc_CopyRaw': 'Copy Raw',
    'STMemoryBooks_ReviewFailedArc_ErrorLabel': 'Error',
    'STMemoryBooks_ReviewFailedArc_ExtractFields': 'Extract Title/Summary/Keywords',
    'STMemoryBooks_ReviewFailedArc_ExtractFieldsFailed': 'Failed to extract fields',
    'STMemoryBooks_ReviewFailedArc_ExtractedFieldsToast': 'Extracted fields from response',
    'STMemoryBooks_ReviewFailedArc_FieldsTitle': 'Extractable Fields',
    'STMemoryBooks_ReviewFailedArc_FillJson': 'Fill JSON from fields',
    'STMemoryBooks_ReviewFailedArc_FillJsonFailed': 'Failed to build JSON',
    'STMemoryBooks_ReviewFailedArc_FilledJsonToast': 'Filled JSON from fields',
    'STMemoryBooks_ReviewFailedArc_NoContext': 'Unable to apply corrected JSON because the original consolidation context is missing.',
    'STMemoryBooks_ReviewFailedArc_NoRaw': 'No raw response was captured.',
    'STMemoryBooks_ReviewFailedArc_RawLabel': 'Raw AI Response',
    'STMemoryBooks_ReviewFailedArc_ShowOriginal': 'Show original (pre-retry) response',
};

/**
 * All available locale data
 * Add more languages here as they become available
 */
export const localeData = {
    'en': localeData_en,
    // Add more locales here:
    // 'fr-fr': localeData_fr,
    // 'es-es': localeData_es,
    // etc.
};

