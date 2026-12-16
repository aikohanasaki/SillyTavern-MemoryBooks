// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import { saveSettingsDebounced } from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';
import { Popup, POPUP_TYPE, POPUP_RESULT } from '../../../popup.js';
import { escapeHtml, getSortableDelay } from '../../../utils.js';
import { translate } from '../../../i18n.js';
import { DEFAULT_PROMPT_BLOCK_ORDERS, resolvePromptBlockOrder } from './promptBlockOrder.js';

export const advancedPromptOrderButton = () => `
    <button type="button" class="menu_button whitespacenowrap" data-stmb-prompt-order>
        ${escapeHtml(translate('Advanced', 'STMemoryBooks_PromptOrder_Advanced'))}
    </button>`;

export function bindPromptBlockOrderButton(popup, type) {
    popup.dlg?.querySelector('[data-stmb-prompt-order]')?.addEventListener('click', () => showPromptBlockOrderPopup(type));
}

async function showPromptBlockOrderPopup(type) {
    const defaults = DEFAULT_PROMPT_BLOCK_ORDERS[type];
    const settings = extension_settings.STMemoryBooks.moduleSettings;
    const initial = resolvePromptBlockOrder(type, settings.promptBlockOrders?.[type]);
    const labels = {
        instructions: translate('Instructions', 'STMemoryBooks_PromptOrder_Instructions'),
        additionalContext: translate('Additional Context', 'STMemoryBooks_ContextSettings_AdditionalContext'),
        previousMemories: translate('Previous Memories', 'STMemoryBooks_PromptOrder_PreviousMemories'),
        sceneTranscript: translate('Scene Transcript', 'STMemoryBooks_PromptOrder_SceneTranscript'),
        priorEntry: translate('Prior Entry', 'STMemoryBooks_PromptOrder_PriorEntry'),
        sceneText: translate('Scene Text', 'STMemoryBooks_PromptOrder_SceneText'),
        responseFormat: translate('Response Format', 'STMemoryBooks_PromptOrder_ResponseFormat'),
        acceptedSummaries: translate('Accepted Summaries', 'STMemoryBooks_PromptOrder_AcceptedSummaries'),
        previousSummary: translate('Previous Summary', 'STMemoryBooks_PromptOrder_PreviousSummary'),
        sourceEntries: translate('Source Entries', 'STMemoryBooks_PromptOrder_SourceEntries'),
    };
    const content = `
        <h3>${escapeHtml(translate('Prompt Block Order', 'STMemoryBooks_PromptOrder_Title'))}</h3>
        <p>${escapeHtml(translate('This order applies to every prompt of this type.', 'STMemoryBooks_PromptOrder_Help'))}</p>
        <div data-stmb-prompt-blocks></div>
        <button type="button" class="menu_button whitespacenowrap" data-stmb-prompt-order-reset>
            ${escapeHtml(translate('Reset to Default', 'STMemoryBooks_Compaction_ResetPrompt'))}
        </button>`;
    const popup = new Popup(content, POPUP_TYPE.CONFIRM, '', {
        okButton: translate('Save', 'STMemoryBooks_Save'),
        cancelButton: translate('Cancel', 'STMemoryBooks_Cancel'),
    });
    const list = popup.dlg.querySelector('[data-stmb-prompt-blocks]');
    const dragLabel = escapeHtml(translate('Drag to reorder', 'STMemoryBooks_Profile_AlsoIncludeDrag'));
    const renderRows = order => {
        list.innerHTML = order.map(block => `
            <div class="flex-container alignitemscenter gap10px marginTop5" data-block="${block}">
                <span class="fa-solid fa-grip-lines drag-handle" title="${dragLabel}" aria-hidden="true"></span>
                <span>${escapeHtml(labels[block])}</span>
            </div>`).join('');
    };
    renderRows(initial);
    popup.dlg.querySelector('[data-stmb-prompt-order-reset]').addEventListener('click', () => renderRows(defaults));

    // Showing the popup attaches the cloned dialog to the document before jQuery UI measures the list.
    const showPromise = popup.show();
    const sortable = $(list).sortable({ delay: getSortableDelay(), handle: '.drag-handle' });
    const result = await showPromise;
    sortable.sortable('destroy');
    if (result !== POPUP_RESULT.AFFIRMATIVE) return;

    const order = Array.from(list.children, row => row.dataset.block);
    const overrides = { ...settings.promptBlockOrders };
    if (order.every((block, index) => block === defaults[index])) {
        delete overrides[type];
    } else {
        overrides[type] = order;
    }
    if (Object.keys(overrides).length) settings.promptBlockOrders = overrides;
    else delete settings.promptBlockOrders;
    saveSettingsDebounced();
}
