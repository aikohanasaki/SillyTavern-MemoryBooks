// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Split an inclusive message range into consecutive chunks of at most `interval` messages.
 * Returns null when the arguments cannot describe a valid range.
 */
export function buildTopicalCatchupChunks(start, end, interval) {
    if (![start, end, interval].every(Number.isInteger)) return null;
    if (interval <= 0 || start < 0 || start > end) return null;
    const chunks = [];
    for (let chunkStart = start; chunkStart <= end; chunkStart += interval) {
        chunks.push({ start: chunkStart, end: Math.min(chunkStart + interval - 1, end) });
    }
    return chunks;
}

/**
 * The default Topical Clip prompt asks the model to answer `[INSUFFICIENT DATA: ...]`
 * when the source has nothing about the topic. During catch-up most chunks may not
 * mention the topic, so such a reply means "no change" rather than new clip content.
 */
export function isInsufficientTopicalDraft(text) {
    // Prefix match: models often add a period, a sentence, or a "]" inside the reason.
    // Saving any of those variants would replace the whole accumulated clip with the marker.
    return /^\[\s*INSUFFICIENT[\s_-]+DATA\b/i.test(String(text || '').trim());
}

/**
 * Catch-up builds the clip cumulatively: each chunk updates what the previous chunk produced.
 * A prompt without an existing-content placeholder would make every chunk overwrite the last.
 */
export function topicalTemplateCarriesExistingClip(template) {
    const value = String(template || '');
    return value.includes('{{EXISTING_CLIP}}') || value.includes('{{EXISTING_ENTRY_CONTENT}}');
}
