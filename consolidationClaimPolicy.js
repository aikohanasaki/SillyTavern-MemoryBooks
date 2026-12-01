// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Source entries a queued or running consolidation job has already claimed.
 *
 * Until a queued consolidation runs, its source entries are still enabled and still look eligible.
 * Counting them again makes every later memory re-prompt for the same consolidation, and listing
 * them again lets a second consolidation include them twice.
 *
 * @param {Array<{ type?: string, lorebookName?: string, selectedEntryUids?: unknown[] }>} activeJobs
 * @param {string} lorebookName
 * @returns {Set<string>}
 */
export function collectClaimedSourceUids(activeJobs = [], lorebookName = '') {
    const name = String(lorebookName || '').trim();
    const claimed = new Set();
    if (!name) return claimed;
    for (const job of Array.isArray(activeJobs) ? activeJobs : []) {
        if (String(job?.type || '') !== 'consolidation') continue;
        if (String(job?.lorebookName || '').trim() !== name) continue;
        for (const uid of Array.isArray(job?.selectedEntryUids) ? job.selectedEntryUids : []) {
            if (uid !== undefined && uid !== null && String(uid) !== '') claimed.add(String(uid));
        }
    }
    return claimed;
}

/**
 * @param {object[]} entries
 * @param {Set<string>} claimed
 * @returns {object[]}
 */
export function withoutClaimedEntries(entries = [], claimed = new Set()) {
    if (!claimed?.size) return [...entries];
    return entries.filter(entry => !claimed.has(String(entry?.uid)));
}

/**
 * Identifies one auto-consolidation prompt: the tier, how many unclaimed entries are eligible, and
 * the newest of them. A count alone repeats after a consolidation consumes its sources, which would
 * suppress the next prompt; the newest entry changes whenever a new memory arrives.
 *
 * @param {number} targetTier
 * @param {object[]} unclaimedEntries
 * @returns {string}
 */
export function buildAutoConsolidationPromptKey(targetTier, unclaimedEntries = []) {
    let newest = '';
    let newestNumber = -Infinity;
    for (const entry of unclaimedEntries) {
        const number = Number(entry?.uid);
        if (Number.isFinite(number) && number > newestNumber) {
            newestNumber = number;
            newest = String(entry.uid);
        }
    }
    return `${targetTier}:${unclaimedEntries.length}:${newest}`;
}
