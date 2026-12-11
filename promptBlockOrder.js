// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

export const DEFAULT_PROMPT_BLOCK_ORDERS = Object.freeze({
    summary: Object.freeze(['instructions', 'additionalContext', 'previousMemories', 'sceneTranscript']),
    sidePrompt: Object.freeze(['instructions', 'priorEntry', 'previousMemories', 'additionalContext', 'sceneText', 'responseFormat']),
    consolidation: Object.freeze(['instructions', 'acceptedSummaries', 'previousSummary', 'sourceEntries']),
});

export function resolvePromptBlockOrder(type, savedOrder) {
    const defaults = DEFAULT_PROMPT_BLOCK_ORDERS[type];
    if (!Array.isArray(savedOrder)) return defaults;
    return [...new Set([...savedOrder.filter(block => defaults.includes(block)), ...defaults])];
}
