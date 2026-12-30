<!--
Copyright (C) 2024–2026 Aiko Hanasaki
SPDX-License-Identifier: AGPL-3.0-only
-->

# 📕 Memory Books - Version History

← [Back to README](readme.md)

## v9.7.0 (December 29, 2026)
- STMB consolidation tiers are now: Memory → Arc → Chapter → Book → Legend → Series → Epic → Odyssey → Saga → Annal → Chronicle → Era → Dynasty → Age → Mythos → Canon → Pantheon → Cosmogony. 

## v9.6.1 (December 13, 2026)
- Token warning bypass properly runs generation.

## v9.6.0 (December 10, 2026)
- Memory Books prompts can now be re-ordered via the Advanced button.

## v9.5.0 (November 25, 2026)
- Memory Books now remembers profiles per chat. Added a consolidation connection override (including regeneration) and clarified Single/Multi default prompt selection.

## v9.4.0 (November 4, 2026)
- Added configurable timeout to constants.js.

## v9.3.13 (November 1, 2026)
- Rollback protection tweaks.

## v9.3.12 (October 31, 2026)
- Added sorting to prompt manager lists.

## v9.3.11 (October 29, 2026)
- Additional regex processing added to Topical Clips creation and/or updates manually and/or with Memory Assistance.

## v9.3.10 (October 28, 2026)
- Memory Assist now uses regex.

## v9.3.9 (October 23, 2026)
- Memory Assist manual trigger added: `/memory-assist x-y` (defaults to current scene if x-y is not specified)

## v9.3.8 (October 16, 2026)
- Topical Clips: hidden message checkbox, start/end auto-populate. 

## v9.3.7 (October 12, 2026)
- Combine Clip enhancements including format edits.

## v9.3.6 (October 7, 2026)
- Refactor pending actions popup.
- Fix narrator cast stamping bug.

## v9.3.5 (October 5, 2026)
- Fix chat icon bound status bug.

## v9.3.4 (October 3, 2026)
- UI improvement for "Extract" function.
- New feature: Combine Clips to combine multiple related STMB Clips into one. 

## v9.3.3 (September 29, 2026)
- Added memory reminders to ~~nag~~ remind you to make memories.

## v9.3.2 (September 28, 2026)
- Fixed: branch rollback now unhides retained messages from deleted memories after the Memory Books save successfully.

## v9.3.1 (September 27, 2026)
- Fix **Use ST's ChatCompletionService** to use the selected SillyTavern Connection Manager profile, including its credentials, provider, and preset, while retaining STMB's model and temperature overrides. Existing behavior is preserved when no connection profile is selected.
- Stop retrying failed connection-profile requests through the direct request path, preserving the original provider error and avoiding duplicate requests after rate-limit failures.

## v9.3.0 (September 23, 2026)
- Add Side Prompt versioning.
- Fix auto-rollback for branches and checkpoints.
- Add Suggest mode to Memory Assistance for discovering Topical Clip topics without updating existing Clips.
- Add Extract/Find to build Topical Clips from noncontiguous messages in the loaded chat, with checks for changed selections and messages.
- Keep Topical Clip keywords in sync when switching the selected update target.
- Add recoverable consolidation checkpoints with lorebook readback, safe retry handling, and review of uncertain saves after reload.

## v9.2.3 (September 16, 2026)
- Fix Topical Clip keyword fill.

## v9.2.2 (September 16, 2026)
- Automatic summary settings move to correct tab.

## v9.2.1 (September 15, 2026)
- Pending queue popup bugfix.

## v9.2.0 (September 14, 2026)
- Add automatic summaries by tokens. 

## v9.1.0 (September 14, 2026)
- Add ability to disable character-aware memories and side prompts.
- Add Topical Clips position/order overrides.

## v9.0.3 (September 13, 2026)
- Slight rewrite to stale-chat handling.

## v9.0.2 (September 3, 2026)
- Fix formatting.

## v9.0.1 (September 3, 2026)
- Fix narrator mode lorebook edit bug.

## v9.0.0 (August 29, 2026)
- **Breaking:** Added opt-in Memory Auto-Rollback for deleted or truncated messages, covering checkpoints, Memories and consolidations, linked copies, and Side Prompts. Side Prompt rollback snapshots now use v2; legacy snapshots remain regeneration-only.
- Tweak: Non-narrator group chats now allow reselecting a lorebook for character use.

## v8.6.10 (August 27, 2026)
- Add {{groupname}} and {{present}} title macros.

## v8.6.9 (August 26, 2026)
- Truncation guard for side prompts.

## v8.6.8 (August 25, 2026)
- Consolidation UI lorebook info display/enhancements

## v8.6.7 (August 24, 2026)
- change auto-summary minimum interval to 5.

## v8.6.6 (August 22, 2026)
- Add translated manuals.
- Remove Gemini interactive guide link.

## v8.6.5 (August 21, 2026)
- Add message ranges to job queue display.

## v8.6.4 (August 18, 2026)
- Add raw response to empty/invalid error.

## v8.6.3 (August 15, 2026)
- Support OpenRouter routing order.
- Multiple group chat bugfixes.

## v8.6.2 (August 11, 2026)
- Tweak memory assistance flow.

## v8.6.1 (August 9, 2026)
- Add interactive guide and download to UI.
- Fix regeneration skipping job queue.

## v8.6.0 (August 8, 2026)
- Memory Assistance: Added an after-memory Clip review workflow with Off, Update, Update and Suggest, and Automatic modes. It can propose reviewable updates to existing Clips, automatically apply validated updates, and suggest new Topical Clip topics.
- Topical Clip Sources: Topical Clips can now use saved Memories, a selected range of chat messages, or both. Temporarily unhidden messages are restored after compilation.
- Review Safety and Scaling: Added token-based batching, structured-response validation, stale-Clip detection, editable topic suggestions, and a dedicated Memory Assistance Suggestions screen.
- Customization: Memory Assistance update and topic-suggestion prompts can be edited and assigned a connection-profile override from the Side Prompt manager.

## v8.5.2 (August 7, 2026)
- Tweak: Reword hidden message error toasts and UI indicators. 

## v8.5.1 (August 2, 2026)
- Tweak: Added on/off toggle in side prompt manager to make enable/disable easy and fast.

## v8.5.0 (August 1, 2026)
- Narrator Mode: Added multi-character memory routing for normal chats where one Narrator card writes several fictional characters.
- Active Cast: Added a movable per-chat cast selector. STMB snapshots the selected cast at generation start, stores stable cast-member IDs on messages and swipes, merges cast metadata across continuations, and restores the selector from the active timeline.
- Narrator Memory Books: Narrator Mode requires one omniscient manual Memory Book plus one unique Memory Book per declared character. Selected character books are made available during Narrator generation, while scene memories save canonically to the omniscient book and copy only to participating character books.
- Narrator Prompt Routing: Existing separate group/character prompt support now produces omniscient and character-focused Narrator memories. Narrator ownership and participant metadata are preserved through regeneration and consolidation.
- Narrator Branching: Native chat branches copy the omniscient book and all declared cast books, then rewrite the child chat's Narrator bindings and canonical links to the copies.
- Legacy Safety: Scenes containing Narrator messages without cast metadata require participant review; non-interactive catch-up refuses those ranges.

## v8.4.0 (July 31, 2026)
- Branching: Optionally copy and bind independent Memory Books when creating a chat branch. Locked character Memory Books remain shared.
- Side Prompt Regeneration: Side Prompt entries can now be regenerated from the lorebook editor using their saved run information.
- Character Memory Book Locks: Lock a character to one Memory Book across compatible Manual Mode chats.

## v8.3.3 (July 29, 2026)
- Enhancement: Added job-queue retry controls. Non-memory jobs can be retried directly; memory jobs provide Retry All and Retry Memory so canceled after-memory Side Prompt work can be included or skipped deliberately.
- Added Portuguese localization.

## v8.3.2 (July 28, 2026)
- Tweak: Treat group chat overall consolidation as timeline rather than summary.

## v8.3.1 (July 27, 2026)
- Enhancement: Custom OpenAI-compatible STMB profiles can now bind a specific SillyTavern Custom connection profile instead of relying only on the active Custom connection.

## v8.3.0 (July 25, 2026)
- Enhancement: Added review-first regeneration for eligible scene memories and consolidated summaries from the lorebook editor.
- Tweak: Update arc keywords.

## v8.2.3 (July 24, 2026)
- Bugfix: Fix STLO detection.
- Bugfix: Expose GC checkbox.
- Various small tweak bugfixes.

## v8.2.2 (July 16, 2026)
- Bugfix: Fix STLO metadata writes.

## v8.2.1 (July 15, 2026)
- Bugfix: Fix re-setting scene markers after message deletion.

## v8.2.0 (July 14, 2026)
- Enhancement: Now you can set default Side Prompt sets for groups and solo chats in Memory Books > General Settings. 
- Bugfix: Side Prompts outside the selected set no longer trigger when a set is active, including interval-triggered Side Prompts. 

## v8.1.0 (July 12, 2026)
- Enhancement: Added `{{memtier0}}` (Memory), `{{memtier1}}` (Arc), `{{memtier2}}` (Chapter), `{{memtier3}}` (Book), `{{memtier4}}` (Legend), `{{memtier5}}` (Series), `{{memtier6}}` (Epic), `{{memclips}}` (Clips), and `{{memside}}` (Side Prompts) macros. They return entry counts from the effective main Memory Book: chat-bound in Automatic Mode or the resolved manual Memory Book in Manual Mode.

## v8.0.0 (July 8, 2026)
- MAJOR NEW FEATURE: Multi-character memories in group chats.
- Bugfix: useChatCompletionService now reads streaming value from oai_settings.stream_openai.
- Tweak: Refactored settings layouts.

## v7.2.1 (June 27, 2026)
- Fixed STMB demanding 0 memories in catchup.

## v7.2.0 (June 18, 2026)
- Added Memory Books boundary and chat jump button.

## v7.1.0 (June 14, 2026)
- Added side prompt additional context selection. 

## v7.0.1 (June 14, 2026)
- Added Topical Clip memory selection.
- Fixed selection appearance.

## v7.0.0 (June 13, 2026)
- BREAKING/MIGRATION: Additional Context has moved from profiles to reusable Context Settings with per-chat selection. Existing profile Additional Context is migrated automatically.

## v6.12.0 (June 10, 2026)
- NEW FEATURE: Additional Context allows you to add context to memories. You must create a profile (you cannot add them to "Current SillyTavern Settings".)

## v6.11.2 (June 8, 2026)
- Tweak: Compaction layout tweaks.

## v6.11.1 (June 6, 2026)
- Tweak: Add Chat Top Bar install info.

## v6.11.0 (June 2, 2026)
- Enhancement: Optional per-profile SillyTavern ChatCompletionService routing.
- Tweak: Fix profile save normalization.

## v6.10.2 (May 31, 2026)
- Enhancement/Bugfix: SSE streaming format support (AT LAST).

## v6.10.1 (May 29, 2026)
- Bugfix: Consolidation manual lorebook fix.

## v6.10.0 (May 29, 2026)
- NEW FEATURE: Topical Clip extracts and creates topical entries from existing confirmed STMB memory entries. Clip and Side Prompt entries are not source memories.
- Tweak: json_schema request toggle per profile.
- Bugfix: auto-prompting with job queue.

## v6.9.3 (May 27, 2026)
- Bugfix: Memory title formats now consistently use selected profile setting.
- Tweak: Add Chutes provider.
- Bugfix: Reverse proxy checkbox added.

## v6.9.2 (May 25, 2026)
- Enhancement: Google Vertex added (thank you @TwinkleStar1029 on Github!).

## v6.9.1 (May 24, 2026)
- Bugfix: Group chat processing fixed.

## v6.9.0 (May 20, 2026)
- Enhancement: Added consolidation previews. 
- Bugfix: Side Prompt batch processing fixed.

## v6.8.1 (May 18, 2026)
- Tweak: Added back button. :D 
- Tweak: Added default consolidation prompt selector.
- Bugfix: Side Prompt batching with job queue.
- Bugfix: Autohide with job queue.

## v6.8.0 (May 17, 2026)
- NEW FEATURE: Job Queue allows for better control and visibility into what is currently processing. This feature requires the extension Chat Top Bar (Extension-TopInfoBar) to work. STMB will continue to function without it, but I recommend that you install it (it's an amazing extension).

## v6.7.0 (May 17, 2026)
- Enhancement: Reverse proxy support now added (thank you @siberys (Discord) for the explanation on how reverse proxies should work in STMB 💖) Please note that this works the same way as ST's current reverse proxying works--I cannot diagnose your proxies unless you give me proxy information (please don't). 

## v6.6.2 (May 15, 2026)
- Tweak: Switched "summarize" to "process".

## v6.6.1 (May 6, 2026)
- Bugfix: Flex row on buttons.
- Tweak: Z.ai now picks up choice of endpoint from ST base.

## v6.6.0 (May 5, 2026)
New Feature: Clip to Memory Book
You can now highlight chat text and use the floating scissors button to save it as a bullet in a Memory Book entry marked with `[STMB Clip]`. Clip entries can be created, renamed, keyword-triggered or always active, and reviewed/compacted when they get long.

New Feature: Compaction
Clip entries and Side Prompt entries can grow over time. Compaction sends the selected entry to the AI with instructions to make it more token-efficient while preserving as much useful information as possible.

## v6.5.0 (May 2, 2026)
- Add side prompt sets. 
- Add specific side prompt documentation.

## v6.4.0 (May 1, 2026)
- Add per-side prompt lorebook overrides.
- Add `/stmb-catchup interval=x start=y end=y` for converting existing long chats into STMB memories in interval-sized chunks.

## v6.3.5 (April 22, 2026)
- Updated WI saving to match 1.17.0 defaults.
- Updated group chat metadata wording to match SillyTavern's current chat-file metadata format.

## v6.3.4 (April 17, 2026)
- Bugfix: Max tokens ignored 0. Now fixed.

## v6.3.3 (April 8, 2026)
- Bugfix: Side Prompt interval runs now use message range correctly.

## v6.3.2 (April 6, 2026)
- Bugfix: Custom title formats save properly on edit.

## v6.3.1 (March 31, 2026)
- `/sideprompt` autocomplete now only suggests side prompts with manual run enabled.
- Bugfix: Side Prompt manual enable setting bug fixed
- Bugfix: Side Prompt regex path fixed

## v6.3.0 (March 29, 2026)
- Consolidated summaries can now save their own lorebook entry settings, including insertion and recursion controls, with dedicated localization keys.

## v6.2.1 (March 27, 2026)
- Changed wording in prompts from "vectorized database" to "keyworded database".
- If the chat-bound or manual lorebook was deleted or unbound and you try to make memories, STMB now prompts for a lorebook instead of only returning an error.

## v6.1.1 (March 25, 2026)
- Bugfix: fixed Side Prompt interval run save path.

## v6.1.0 (March 23, 2026)
- Improve auto-consolidation settings with multi-select target tiers.
- Reorganized main settings popup for readability.
- Update README, User Guide, and localized README copies to reflect the current consolidation, regex, and settings behavior.

## v6.0.0 (March 23, 2026)
- Breaking Change: Arc consolidation has been refactored into a summary-tier system.
- `Consolidate Memories into Arcs` is now `Consolidate Memories`, with tiered generation for Arc, Chapter, Book, Legend, Series, and Epic.
- Legacy arc metadata will be migrated to the new summary schema on first use per lorebook.
- Arc analysis prompts and locale strings were updated for the new summary-tier flow.
- Added an optional auto-consolidation readiness prompt that can open the consolidation popup when any selected tier reaches its minimum source count.

## v5.2.2 (March 22, 2026)
- Fix lorebookconverter.html to read conversion titles better.
- Fix side prompts to throw error on blank response instead of overwriting with a blank entry.
- Fix side prompts to use `/unhide` command as well so they can be run on hidden ranges.
- Fix manual side prompts to re-hide messages that were originally hidden after a temporary `/unhide`.

## v5.2.1 (March 20, 2026)
- Reorganized main settings popup for clarity.
- Added some tooltips for clarity.
- Made Max Tokens default to 4000 unless other values are entered. 

## v5.2.0 (March 20, 2026)
- Add keyword field for side prompts.

## v5.1.0 (March 20, 2026)
- Improve save behavior on settings popup.
- Add title override for side prompts.

## v5.0.0 (March 19, 2026)
- Breaking Change: `/sideprompt` now requires a quoted side prompt name and uses the new syntax `/sideprompt "Name" {{macro}}="value" [X-Y]`.
- New: Side prompts now expand standard SillyTavern macros in both the main prompt and response format.
- New: Custom non-standard `{{macro}}` placeholders are now recognized as required runtime macros for manual `/sideprompt` runs.
- Improved: `/sideprompt` autocomplete now suggests required runtime macros after a side prompt is selected.
- Validation: Side prompts containing custom runtime macros are now manual-run-only and cannot be configured with automatic interval or after-memory triggers.
- UX: Saving a side prompt with invalid automatic triggers now shows a sticky warning toast listing all exact custom macros that require manual invocation.

## v4.18.5 (March 13, 2026)
- change "delay until recursion" to default to "false".

## v4.18.4 (March 13, 2026)
- fix side prompts treating regeneration as cancel.

## v4.18.3 (March 10, 2026)
Enhancements:
- Add `/stmb-stop` to stop all STMB generations (includes side prompts in flight)
- Add "ignore budget" checkbox to side prompt entry settings

Bugfix: #{{value}} in `/stmb-set-highest` toast fixed.

Tweaks: 
- Consolidated translation helper functions.
- Made checkboxes aligned in side prompt popup.

## v4.18.2 (February 23, 2026)
- change minimum memories per arc default to 10
- change "disable arced memories" to default to "true" (can still uncheck)
- change maximum arc token budget available to 150000 (defaults did not change)
- change maximum memories per pass to 100 (defaults did not change)

## v4.18.1 (February 15, 2026)
- add max_tokens exception for Claude Opus 4.6
- fix /creatememory not doing /unhide correctly

## v4.18.0 (January 29, 2026)
- Add max tokens to main settings popup, serving as an override for chat completion tokens.
- Add order settings to arcs.

## v4.17.0 (January 27, 2026)
- Add ability to manually set highest processed message for chats with `/stmb-set-highest x`.
- Add reverse sort for Outlets.

## v4.16.7 (January 18, 2026)
- Fixed arc analysis profile information not being fetched from STMB settings.

## v4.16.6 (January 16, 2026)
- Fixed `max_tokens` not passing to Anthropic during Side Prompts.

## v4.16.5 (January 13, 2026)
- Tweaks: 
  - Correct alignment for arc memory hide-originals checkbox.
  - Rearrange connection profile settings dropdown.
  - Make Full Manual settings warning more prominent.

## v4.16.4 (January 13, 2026)
- Fixed "Current SillyTavern Settings" profile naming bug.

## v4.16.3 (January 13, 2026)
- FINALLY fixed /unhide not working (always check the sequence of events, Aiko...)

## v4.16.2 (January 12, 2026)
- Fix arc undefined URL in Full Manual configuration

## v4.16.1 (January 11, 2026)
- Fix warning message for arc built in recreation
- fix template name recreate
- Force raw response presentation after arc analysis

## v4.16.0 (January 10, 2026)
- Enhancements: 
  - Add raw JSON response viewer so bad JSON can be corrected manually.
- Contributor PRs:
  - bundle with BUN, add dirtyJSON parser
  - German/French localization tweaks
  - fix custom arc prompt recognition
  - JSON response control char strip
  - edit popup buttons

## v4.15.0 (January 9, 2026)
- Add `/stmb-highest` to output highest memory processed.

## v4.14.4 (January 6, 2026)
- Add missing translations for arcs

## v4.14.3 (January 4, 2026)
- Bugfix: Replace || with ?? where necessary
- Tweak: Remove unused imports

## v4.14.2 (January 4, 2026)
- Bugfix: Fix popup buttons not wrapping.
- Tweaks:
  - Prompt Manager buttons broken out into their own section.
  - Renamed "Side Prompts" to "Trackers & Side Prompts"

## v4.14.1 (January 3, 2026)
- Bugfix: Fix not passing max_tokens for arc requests.

## v4.14.0 (January 2, 2026)
- Enhancement: Arcs now in international beta (localized into all STMB languages).

## v4.13.7 (December 21, 2025)
- Fix "no new arcs" error

## v4.13.6 (December 19, 2025)
- Readme, user guide, howSTMBworks documents all translated to French and German.

## v4.13.5 (December 17, 2025)
- Readme translations updated
- GPT-5 models now use `max_completion_tokens`
- German and French translations added (I'm sorry it took so long)

## v4.13.4 (December 15, 2025)
- Tweaks: 
  - Readme changes for FAQ
  - Made various default settings changes (no effect on existing users, should affect new installs only)

## v4.13.3 (December 4, 2025)
- Tweak: Popup button resize

## v4.13.2 (December 3, 2025)
- Bugfix: Write exception for Deepseek connection URL.

## v4.13.1 (November 29, 2025)
- Bugfix: Change WI positions based on new position numbers in ST v1.14.0.

## v4.13.0 (November 22, 2025)
- Enhancement: Add new "comprehensive" summary preset.

## v4.12.2 (November 10, 2025)
- Bugfix: Fix copy raw button on "Review Failed AI Response Popup".

## v4.12.1 (November 8, 2025)
- Tweak: 
  - Switched default for "preventRecursion" to `false`
  - Switched default for "delayuntilRecursion" to `true`
- Enhancements: 
  - added stmb-toggle.html to resources for manually converting lorebooks to follow these defaults
  - added conversion checkbox to profiles

## v4.12.0 (October 31, 2025)
- Enhancements: 
  - Add `/sideprompt-on` and `/sideprompt-off` for side prompts
  - Add outlet position to lorebook entry settings.

## v4.11.0 (October 29, 2025)
- Enhancement: Add generation delay for auto-summaries.

## v4.10.0 (October 21, 2025)
- Enhancement: Error raw code popup window allows clearer insight on AI memory failure.

## v4.9.0 (October 21, 2025)
- Enhancement: Aggressive JSON parse recovery 
  - clearer errors (recoverable vs unrecoverable)
  - mitigate and build in better attempts to internally fix trivial formatting errors eg fences, comments, trailing commas
  - identify refusals and cut-off/incomplete responses clearly
  - add Google AI Studio envelope unwrapper
- Tweak: Rewrote message deletion handling.

## v4.8.2 (October 20, 2025)
- Tweak: Remove minimum token requirement completely. The attempt at resolving cut-off responses has completely backfired... :P Oops.

## v4.8.1 (October 20, 2025)
- Bugfix: Regex disables with checkbox now.

## v4.8.0 (October 20, 2025)
- Enhancement/rewrite ⚠️*BREAKING CHANGE*: Regex rework (multi-select).

## v4.7.1 (October 19, 2025)
- Bugfix: Remove math calculating context to take away "available context is zero" problems. Too many APIs, too many ways to declare max tokens.

## v4.7.0 (October 19, 2025)
- Regex: Added regex functions (uses existing regex extension)

## v4.6.12 (October 19, 2025)
- Internationalization: Finished translating remaining UI text

## v4.6.11 (October 19, 2025)
- Bugfix: oai_settings.max_tokens reads better

## v4.6.10 (October 19, 2025)
- Localized Prompts: 
  - The English prompts have been localized to return memories in YOUR language.
  - Language locale is determined via your ST general language settings.
  - New users: No action required, STMB detects your language and does it automatically.
  - Existing users: to switch to localized built-in prompts, delete `SillyTavern/data/(yourusername)/user/files/stmb-summary-prompts.json` and then reopen the Summary Prompt Manager. It will re-create with localized built-in prompts. Note: Save a backup first if you made any changes!

## v4.6.9 (October 16, 2025)
- Tweak: change PromptManager to SummaryPromptManager to avoid confusion w ST base prompt manager

## v4.6.8 (October 16, 2025)
- Enhancement: Add previews to side prompts
- Bugfix: Interval checkbox fixed

## v4.6.7 (October 16, 2025)
- Housekeeping: Doc rewrite, reorganizing files
  - reorganized resources into a `/resources` folder
  - rewrote documentation for clarity
  - reran translations
- Internationalization: Added Korean, Malay, Indonesian
- Bugfix: Localisation broke auto-create (SORRY)--fixed

## v4.6.6 (October 15, 2025)
- Internationalization: Added Japanese, Russian, Spanish
- Bugfix: Fix bad-end on "finish-reason: stop"

## v4.6.5 (October 15, 2025)
- Internationalization: Added simplified/traditional Chinese

## v4.6.4 (October 14, 2025)
- Bugfix: Chevron broke, fixed

## v4.6.3 (October 14, 2025)
- Side Prompts Import is Now Additive: Importing merges side prompts into your current set instead of replacing them. Existing prompts are preserved and only new prompts are added. If an imported prompt’s key conflicts with an existing one, the imported prompt is renamed using its display name (with a numeric suffix if needed).
- Import UI Feedback Improved: The import dialog now displays how many prompts were added and how many were renamed due to key conflicts.
- Manual /sideprompt Name Lookup Greatly Improved: The `/sideprompt` command now matches side prompts by key, display name, or slug (hyphen/underscore/space-insensitive, case-insensitive). For example, `/sideprompt cast-of-characters`, `/sideprompt cast`, and `/sideprompt "Cast of Characters"` will all run the same prompt if it exists.
- Bugfix: Resolves issues where built-in prompts could not be run by slug or key, or where imports previously overwrote existing side prompts.
- Feature: Side Prompts now support including previous memories for context (up to 7, matching main memory popup).
  - Added per-template "Previous memories for context" option to Side Prompt editor and new prompt dialog.
  - When set, up to 7 previous memories are fetched from the active lorebook and included in the side prompt input (in the same block format as main memory context).
  - Cap enforced in both UI and runtime.
  - Fully backward compatible; existing prompts default to 0.

## v4.6.2 (October 14, 2025)
- Side Prompts Bugfix: Swapped EM/AN

## v4.6.1 (October 13, 2025)
- Better Errors: Added "increase max tokens" hints for truncated JSON.

## v4.6.0 (October 13, 2025)
- Side Prompts Enhancements: Major improvements to the Side Prompts system
  - Template System: Added comprehensive template library for side prompts with pre-built, reusable prompt snippets
  - Template Management: Enhanced side prompts manager with improved template handling and organization
  - Bug Fixes: Fixed issue with dropping prompts that lack names, improving reliability of prompt management
  - Stabilization Work: Multiple rounds of stabilization improvements to the Side Prompts feature
  - User Experience: Improved template selection and management workflow for better usability
- Code Quality: Enhanced error handling and validation in side prompts functionality
- Feature Maturation: Side Prompts feature moved from alpha status toward production readiness

## v4.5.1 (October 12, 2025)
- Unicode & Title Handling Overhaul:
  - Title and entry sanitization now matches SillyTavern’s behavior. Only Unicode control characters are stripped; all printable Unicode (including emoji, CJK, etc.) is allowed.
  - Consistent Template Substitution: Title generation and preview support all common numbering tokens, with template logic and extraction fully aligned.
- Documentation & Policy Alignment:
  - charset.md: Updated documentation to reflect the new permissive sanitization policy, with examples and migration notes. Fixed malformed emoji headings.
- Code Quality & Review:
  - Reviewed and cleaned up all uncommitted changes.
  - Removed an outdated “invalid characters” comment in addlore.js.
  - Confirmed no runtime TODOs remain (only in .git sample hook).
- Side Prompt & Lorebook Stability:
  - Side prompt UI and connection logic reviewed for parameter handling, concurrency limits, and error reporting.
- Readiness: All changes vetted and ready for release.

## v4.5.0 (October 11, 2025)
- Internationalization Work: i18n tagging proceeding.
- Cleanup: Removed unused functions.

## v4.4.2 (October 11, 2025)
- Add maximize buttons: added to prompt editors.

## v4.4.1 (October 11, 2025)
- Summarize Prompt Fix: fixed prompt missing bullet-point instructions.

## v4.4.0 (October 2025)
- New Feature: Side Prompts (ALPHA, UNDER DEVELOPMENT)
  - Define reusable, supplemental prompt snippets that augment memory/summary generation without modifying global presets
  - Per‑context overrides: enable/disable and customize prompts for the current chat/context while keeping global defaults intact
  - New Side Prompts popup with quick toggles, inline editing, and clear visibility of active prompts
  - Side Prompts Manager for organizing prompts (create, duplicate, rename, delete, import/export)
  - Fully integrated into the generation pipeline; behavior remains unchanged unless Side Prompts are explicitly enabled

- Enhancements / Refactors:
  - Consolidated LLM generation code paths for maintainability and reduced duplication (utils.js, stmemory.js)
  - Dynamic Profile handling refactor (profile lookup/location and related flows)
  - Functional enhancement: Auto‑unhide during scene compilation — when creating a scene, the extension issues “/unhide x‑y” so previously hidden messages are included and can be recompiled

- Bug Fixes: 
  - Fixed `current_st` locking issue in profile management
  - Re‑implemented `/scenememory` handling to restore expected range‑based memory creation

## v4.3.2 (October 2025)
- Bug Fixes: 
  - introduced new bug to /scenememory that I had to fix

## v4.3.1 (October 2025)
- Bug Fixes: 
  - fix custom prompt manager not reading from stmb-summary-prompts.json
  - trying to fix scene memory AGAIN.

## v4.3.0 (October 2025)
- Feature: Added "Summary Prompt Manager" — a UI and backend system to create, edit, duplicate, delete, import, and export summary prompt presets. Presets control summary generation and can be assigned per profile.
    - Access via settings (“🧩 Summary Prompt Manager” button).
    - Presets are editable, exportable/importable as JSON, and can be applied to profiles.
- Enhancement: Improved “Dynamic Profile” and migration logic for backward compatibility.
- Fix: Resolved race condition in scene memory creation.
- Other: Minor logic tweaks and UI polish.

## v4.2.5 (October 2025)
- Fix: Eliminated “EventEmitter: Cannot listen to undefined event” by removing the nonexistent `CHAT_LOADED` subscription and consolidating initialization into `CHAT_CHANGED` and `init()`.
- Cleanup: Removed legacy API compatibility gating (`checkApiCompatibility`, `isExtensionEnabled`, and API change listener). The extension is now always active and profile-driven.
- Cleanup: Removed dead code (`handleChatLoaded`) and related wiring.

## v4.2.4 (September 2025)
- Tweak: Add back isMemoryProcessing flag to prevent double-memory in auto-create situations.
- Tweaked prompts: Slightly tweaked included prompts for better summaries.

## v4.2.3 (September 2025)
- Bug Fixes:
  - Fixed profile edit dialog not displaying the correct API/Provider selection
  - Google AI Studio (makersuite) now correctly shows as selected when editing saved profiles

## v4.2.2 (September 2025)
- Bug Fixes:
  - Fixed critical auto-hide bug where memories wouldn't save if scene range metadata was invalid
  - Fixed manual lorebook mode not showing selection popup when enabled
- Code Quality Improvements:
  - Removed excessive DEBUG logging (~35 console.log statements per memory creation)
  - Simplified null checking patterns for better readability
  - Added warning when token estimation falls back to simple char/4 calculation
  - Removed unused variables and dead code

## v4.2.1 (September 2025)
- Skip Dry Run: Skips lorebook checking on dry run (loading chat for token counting).

## v4.2.0 (September 2025)
- Auto-Create Lorebook Feature: Intelligent automatic lorebook creation and binding when none exists
  - New checkbox in settings: "Auto-create lorebook if none exists"
  - Bidirectional mutual exclusion with manual lorebook mode (only one can be active)
  - Seamless integration with existing chat binding and auto-summary workflows
  - Works in both automatic and manual mode configurations
- Customizable Lorebook Naming: Flexible template system for auto-created lorebook names
  - User-configurable naming template with default: "LTM - {{char}} - {{chat}}"
  - Support for dynamic placeholders: {{char}}, {{user}}, {{chat}}
  - Intelligent auto-numbering for duplicate names (2, 3, 4... up to 999, then timestamp fallback)
  - Template input automatically disabled when auto-create is unchecked
- Unicode-Friendly Filesystem Support: Enhanced international character support
  - Improved sanitization allowing Chinese, Japanese, Cyrillic, emoji, and all Unicode characters
  - Only blocks filesystem-reserved characters: `\/\\:*?"<>|`
  - Proper length limits (60 chars) with space reservation for auto-numbering suffixes
  - Fallback to default template if user clears the naming template completely
- Code Modularization: Significant architectural improvements for maintainability
  - autocreate.js (66 lines): Isolated auto-creation logic with `generateLorebookName()` and `autoCreateLorebook()`
  - autosummary.js (256 lines): Complete auto-summary system extracted from main module
  - Reduced index.js complexity by ~300 lines while maintaining full functionality
  - Clean ES6 module pattern with proper import/export dependencies
  - Dynamic imports used strategically to avoid circular dependencies
- Enhanced Auto-Summary Integration: Seamless auto-create integration with auto-summary workflow
  - Auto-summary now automatically creates lorebooks when needed using the naming template
  - Improved lorebook validation with user-friendly popup prompts
  - Postpone functionality enhanced with auto-create awareness
  - Better error handling and fallback mechanisms throughout the process
- Robust Error Handling: Comprehensive edge case management and validation
  - Null safety checks for world_names array and undefined states
  - Graceful handling of empty templates with fallback to defaults
  - Enhanced collision detection algorithm with proper bounds checking
  - Improved async/await chain consistency across all new modules
- Developer Experience: Better debugging and maintenance capabilities
  - Modular architecture enables easier testing and feature development
  - Clear separation of concerns between auto-creation and auto-summary
  - Comprehensive logging throughout auto-creation and naming processes
  - Clean removal of duplicate code and legacy validation functions

## v4.1.0 (September 2025)
- Enhanced AI Compatibility: Added support for Claude's new structured response format
  - Memory generation now handles both legacy text responses and modern structured content arrays
  - Backward compatible with all existing AI providers and response formats

## v4.0.3 (September 2025)
- Critical Bug Fix: Resolved auto-summary failure in group chats
  - Fixed early return in auto-hide validation that prevented `updateHighestMemoryProcessed()` from being called
  - Auto-summary now properly tracks processed messages in group chats and triggers correctly
  - Memory status display now updates correctly after memory creation in group chats
- Auto-Hide Logic Improvements: Enhanced mathematical correctness and edge case handling
  - Fixed 'last' mode formula to properly hide from scene start while preserving last X messages
  - Fixed 'all' mode logic to correctly handle post-memory message calculations
  - Added comprehensive bounds checking to prevent invalid hide commands referencing non-existent messages
  - Enhanced validation for scene ranges with negative indices and malformed data
- Code Quality Enhancements: Major refactoring for maintainability and reliability
  - Extracted `parseSceneRange()` and `executeHideCommand()` helper functions to eliminate code duplication
  - Reduced auto-hide logic from 120+ lines to ~50 lines while maintaining full functionality
  - Consolidated debug logging from 25+ statements to strategic essential logs
  - Improved error handling and edge case management throughout auto-hide system
- GROUP_WRAPPER_FINISHED Integration: Enhanced group chat auto-summary timing
  - Auto-summary now correctly waits for all group members to finish speaking before triggering
  - Prevents premature auto-summary execution during ongoing group conversations

## v4.0.2 (September 2025)
- Claude API Compatibility Fix: Added proper `max_tokens` parameter support for Claude connections
  - Memory generation requests now include `max_tokens` from SillyTavern's OpenAI settings
  - Fallback to no `max_tokens` parameter when not configured for backward compatibility
  - Resolves Claude API errors requiring the `max_tokens` parameter for completion requests

## v4.0.1 (September 2025)
- Critical Bug Fix: Resolved zombie scene markers issue in auto-summary functionality
  - Fixed destructive initialization that overwrote `highestMemoryProcessed` values
  - Auto-summary now correctly recognizes previously created memories and doesn't reset to beginning
  - Prevents scene markers from reappearing after being cleared
- Range Validation Logic Fixes: Corrected off-by-one errors in memory range validation
  - Fixed `>=` vs `>` comparisons to properly allow single-message memories (start = end is valid)
- Metadata Persistence Improvements: Enhanced data integrity across all operations
  - Eliminated all destructive object initialization patterns
- Code Quality: Comprehensive defensive programming implementation
  - Replaced destructive `{sceneStart: null, sceneEnd: null, ...}` patterns with safe `{}` initialization

## v4.0.0 (September 2025)
- BREAKING CHANGE: Complete removal of bookmark functionality
  - Deleted `bookmarkManager.js` module (793 lines) containing all bookmark-related features
  - Removed bookmark UI components, navigation, and storage systems
  - Eliminated bookmark templates and associated CSS styling (1,069 total lines removed)
  - Migration Note: Users relying on bookmark features should backup their data before upgrading
  - Rationale: Bookmark functionality has been split into a separate extension for better modularity
- Codebase Simplification: Significant reduction in complexity and maintenance overhead
  - Streamlined core functionality to focus on memory book creation and management
  - Reduced bundle size and improved loading performance
  - Cleaner separation of concerns between memory management and navigation features

## v3.7.3 (September 2025)
- UI Standardization: Major CSS consolidation for better SillyTavern integration
  - Replaced custom `.stmb-menu-button` classes with standard SillyTavern `.menu_button` classes
  - Updated all button styling to use native SillyTavern design system
  - Improved bookmark button visual consistency and positioning across all UI components
  - Standardized flex container layouts using SillyTavern's `.flex-container` and `.marginTop5` classes
- Template Enhancement: Added user-contributed preset templates
  - Northgate Template: Literary-style summaries with narrative prose for creative writing
  - Aelemar Template: Focuses on plot points and character memories with comprehensive 300+ word summaries
  - Improved template descriptions and display names for better user understanding
  - Updated existing template prompts for better timeline handling and content structure
- Code Quality: Enhanced template rendering and CSS maintainability
  - Removed redundant CSS rules in favor of SillyTavern's built-in styling
  - Better separation between custom styling and framework integration
  - Improved button accessibility and interaction consistency

## v3.7.2 (September 2025)
- Enhancement: Improved AI response parsing with think tag removal
  - AI responses containing `<think>` tags are now automatically cleaned during JSON parsing
  - Removes `<think>...</think>` blocks and their content from memory generation responses
  - Ensures cleaner, more focused memory entries without AI reasoning artifacts
  - Implementation in `parseAIJsonResponse()` function in stmemory.js:240

## v3.7.1 (September 2025)
- Bug Fix: Fixed manual lorebook display issue where Mode and Active Lorebook would not display correctly after changing manual lorebook selection
  - Resolved template data synchronization issue in `refreshPopupContent()` function
  - Mode and Active Lorebook information now properly updates after manual lorebook selection
  - Ensures consistent UI display when switching between different manual lorebooks

## v3.7.0 (September 2025)
- Enhanced Manual/Chat Lorebook Controls: Complete UI overhaul for lorebook management
  - New lorebook status display with mode badges and active lorebook information
  - Improved manual mode setup flow with automatic lorebook selection prompts
  - Visual indicators for chat-bound vs manual lorebook configurations
  - One-click lorebook selection and clearing for manual mode
  - Contextual help text and status messages throughout the interface
  - Automatic UI refresh after lorebook selection or mode changes
  - Better visual feedback for manual vs automatic mode operation

## v3.6.3 (September 2025)
- Memory Preview Feature: Added comprehensive memory preview system allowing users to review and edit memories before adding to lorebook
  - Preview popup shows generated memory with editable title, content, and keywords
  - "Edit & Save", "Accept & Add", "Retry Generation", and "Cancel" options
  - Preserves all original memory metadata while allowing user modifications
  - Includes scene information display for context
- Robust Error Handling: Complete overhaul of error handling throughout the extension
  - Added comprehensive input validation for all popup functions
  - Null-safe DOM element access with proper cleanup
  - Improved array handling for keywords with type checking
  - Retry logic with infinite loop prevention (max 3 user retries)
  - Consistent error logging with console.error() for debugging
- UI/UX Improvements: Major notification system consolidation
  - Reduced ~7 intermediate toast notifications down to 2 (start + success)
  - Single working toast with context-aware messaging
  - Removed notification spam during memory generation
  - Cleaner, less intrusive user experience
- Template Safety: Enhanced template rendering with defensive programming
  - Handlebars templates now use null-safe conditionals
  - Default fallback values for all template variables
  - Proper HTML escaping and sanitization
- Code Quality: Extensive code review and cleanup
  - Fixed potential race conditions in popup handling
  - Improved data validation and type checking
  - Better separation of concerns in error handling
  - Enhanced debugging capabilities with detailed logging

## v3.6.2 (September 2025)
- Memory Processing Tracking: Added "highest memory processed" field to track progress per chat
  - Each chat now displays "Memory Status: Processed up to message #X" in settings
  - Shows "No memories processed yet" for new chats
  - Enables better management of aggregate lorebooks across multiple chats
  - Backwards compatible - existing chats automatically get the new field
- Bug Fixes: Fixed highest memory processing logic for better reliability
- Auto-Summary Improvements: Auto-summary now properly activates for first memory in chat

## v3.6.1 (September 2025)
- Bug Fixes: Various stability improvements and fixes
- Code Refinements: Minor code improvements and optimizations

## v3.6.0 (September 2025)
- Dynamic Profile System: Added dynamic profile functionality that uses current SillyTavern settings
- Completion Sources: Updated completion source handling and configuration
- Auto-Summary Enhancements: Added postpone functionality for auto-summary feature
- Documentation: Updated changelog and README with latest changes

## v3.5.3 (September 2025)
- Auto-Summary Feature: Automatically create memory summaries at specified intervals
  - Set a message interval (10-200 messages) to trigger automatic `/nextmemory` execution
  - Configurable in settings with enable/disable toggle
  - Helps maintain continuous memory creation without manual intervention
  - Default interval: 100 messages after the last memory
  - Postpone auto-summary functionality
- UI Improvements: Changed extension menu text from "Create Memory" to "Memory Books"
- Code Cleanup: Various formatting fixes and optimizations

## v3.5.2 (September 2025)
- Manual Direct API Calling: Draft implementation for enhanced API handling
- Stability Improvements: Various tweaks and cleanup

## v3.5.x Series (August-September 2025)
- Chat Bookmarks: Set up to 75 bookmarks per chat
  - The memory lorebook is also used to save the bookmarks
  - "STMB Bookmarks" entry is invisible and is NOT sent to the LLM
  - If "STMB Bookmarks" is deleted all bookmarks for that chat will disappear
  - Implemented background loading of large chats (more than 1000 messages)
- Auto-Hide Function: Added functionality to automatically hide memory entries
- UI Enhancements: Multiple rounds of UI tweaks and improvements
- Popup Refresh Issues: Fixed bugs related to popup refreshing

## v3.4.x Series (2025)
- `/nextmemory` Command: Added slash command to create memories with all messages since the last memory
- Manual Lorebook Mode: Enable to select lorebooks per chat, ignoring main chat-bound lorebook
- Scene Overlap Prevention: Added option to permit or prevent overlapping memory ranges
- Custom Prompt Improvements: Better handling of custom prompt text
- Group Chat Enhancements: Various fixes and improvements for group chat functionality

## v3.3.x Series (2025)
- Profile Management System: Advanced profile creation and management
  - Import/Export profiles as JSON
  - Per-profile API, model, temperature, prompt/preset settings
  - Profile-specific title formats and lorebook settings
- Enhanced DOM Handling: Fixed various DOM-related issues for group chats
- Metadata Improvements: Better handling of chat metadata for single and group chats

## v3.2.x Series (2025)
- Title Formatting System: Comprehensive title customization
  - Placeholders for title, scene, character, user, messages, profile, date, time
  - Auto-numbering with multiple formats: `[0]`, `(0)`, `{0}`, `#0`
  - Custom format validation and character filtering
- Recursion Control: Added delay recursion options for better memory management
- API Stability: Major improvements to API handling and error recovery

## v3.1.x Series (2025)
- Group Chat Support: Full implementation of group chat functionality
  - Scene markers, memory creation, and lorebook integration for groups
  - Chat metadata storage and management for group chats
  - Specialized group chat DOM handling
- Scene Memory Command: Added `/scenememory x-y` command for creating memories from specific message ranges
- Token Estimation: Enhanced token counting for better memory size management

## v3.0.x Series (2025)
- JSON-Based Architecture: Complete rewrite to JSON-based memory system
- Lorebook Integration: Flag-based detection using `stmemorybooks` flag
- Sequential Numbering: Auto-numbering system with zero-padding
- Context Memories: Include up to 7 previous memories as context
- Visual Feedback System: Complete button state system (inactive, active, valid selection, in-scene, processing)
- Accessibility Features: Keyboard navigation, focus indicators, ARIA attributes, reduced motion support

## v2.x Series (Early 2025)
- Migration System: Automated migration from v1.x to v2.x architecture
- Profile System Foundation: Initial implementation of profile management
- Settings Validation: Comprehensive settings validation and default handling
- Error Recovery: Enhanced error handling and recovery mechanisms

## v1.x Series (2024)
- Initial Release: Basic memory creation functionality
- Scene Selection: Start and end message marker system
- Basic Lorebook Integration: Simple lorebook entry creation
- SillyTavern Integration: Core extension framework implementation

---

## Development Notes

### Key Architectural Changes
- v3.0+: Complete JSON-based rewrite for reliability and structure
- v2.0+: Introduction of profile system and advanced configuration
- v1.0: Initial proof-of-concept and basic functionality

### Compatibility Notes
- Current requirement: SillyTavern 1.14.0 or later; the latest compatible release is recommended.
- API Support: OpenAI, Anthropic/Claude, OpenRouter, Gemini/Google, Custom OpenAI-compatible endpoints, and other supported Chat Completion providers.
- Local/Text Completion backends: KoboldCpp, llama.cpp, TextGen, Ollama, and similar backends can be used when exposed through an OpenAI-compatible Chat Completion endpoint. A SillyTavern Chat Completion preset must be available even if normal roleplay uses Text Completion.

### Migration Tools
- [Lorebook Converter](resources/lorebookconverter.html) available for upgrading from older versions
- Automatic settings migration between major versions

---

← [Back to README](readme.md)

---

*This version history is maintained alongside the main development. For the most up-to-date features, see the main [README](readme.md).*
