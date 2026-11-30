// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Side prompt lanes.
 *
 * A side prompt that updates the same lorebook entry run after run (a tracker) is cumulative:
 * each run reads the previous run's report. Runs that write the same entry therefore share a
 * "lane" and must run one at a time, in the order they were queued. Different lanes may still
 * run concurrently up to the side prompt concurrency limit.
 */

export const LANE_HOLD_STATES = new Set(['failed', 'blocked', 'canceled']);
export const AUTO_RETRY_MAX = 5;
const AUTO_RETRY_DELAY_MS = 5000;

/**
 * Returns the lane key for a job, or '' when the job is not part of a lane.
 * @param {object} job
 * @returns {string}
 */
export function getSidePromptLaneKey(job) {
    if (String(job?.type || '') !== 'sidePrompt') return '';
    const lorebookName = String(job?.payload?.lorebookName || job?.lorebookName || '').trim();
    const title = String(job?.payload?.unifiedTitle || '').trim();
    if (!lorebookName || !title) return '';
    return `${lorebookName}\u0000${title}`;
}

/**
 * Picks the queued jobs that may start now, in queue order.
 *
 * - A non-concurrent job (e.g. a memory) starts only when nothing else is running, and it is a
 *   barrier: nothing queued after it starts ahead of it.
 * - A concurrent job never starts beside a running non-concurrent job.
 * - A side prompt never starts while another run of the same lane is running or was picked;
 *   it is skipped (not a barrier), so other lanes queued behind it can still start.
 * - Each concurrent type is limited by limitFor(type). A type at its limit is skipped, not a
 *   barrier, so other concurrent types queued behind it can still start; every later job of that
 *   type is skipped too, so each type keeps its own order.
 * - A job waiting for its notBefore time is skipped and keeps its lane busy, so later runs of
 *   that lane stay behind it.
 *
 * @param {object[]} queue
 * @param {object[]} running
 * @param {{ isConcurrent: (job: object) => boolean, limitFor: (type: string) => number, now?: number }} options
 * @returns {object[]}
 */
export function selectStartableJobs(queue = [], running = [], { isConcurrent, limitFor, now = Date.now() }) {
    const picked = [];
    const active = [...running];
    const busyLanes = new Set(running.map(getSidePromptLaneKey).filter(Boolean));

    for (const job of queue) {
        if (!isConcurrent(job)) {
            if (active.length === 0) picked.push(job);
            break;
        }
        if (active.some(item => !isConcurrent(item))) break;

        const lane = getSidePromptLaneKey(job);
        if (lane && busyLanes.has(lane)) continue;
        if (Number(job?.notBefore || 0) > now) {
            if (lane) busyLanes.add(lane);
            continue;
        }

        const type = String(job?.type || '');
        const sameType = active.filter(item => String(item?.type || '') === type).length;
        if (sameType >= limitFor(type)) continue;

        picked.push(job);
        active.push(job);
        if (lane) busyLanes.add(lane);
    }
    return picked;
}

/**
 * Splits the queued jobs of a lane out of the queue.
 * @param {object[]} queue
 * @param {string} lane
 * @returns {{ held: object[], remaining: object[] }}
 */
export function takeLaneJobs(queue = [], lane = '') {
    if (!lane) return { held: [], remaining: [...queue] };
    const held = [];
    const remaining = [];
    for (const job of queue) {
        (getSidePromptLaneKey(job) === lane ? held : remaining).push(job);
    }
    return { held, remaining };
}

/**
 * Automatic retries a side prompt allows for one failed run (0 = off).
 * @param {object} job
 * @returns {number}
 */
export function getAutoRetryLimit(job) {
    return normalizeAutoRetryLimit(job?.payload?.tpl?.settings?.autoRetryLimit);
}

/** Clamps a side prompt's automatic retry setting to 0..AUTO_RETRY_MAX. */
export function normalizeAutoRetryLimit(value) {
    const raw = Number(value ?? 0);
    if (!Number.isFinite(raw)) return 0;
    return Math.max(0, Math.min(AUTO_RETRY_MAX, Math.floor(raw)));
}

export function autoRetryDelayMs(attempt) {
    return AUTO_RETRY_DELAY_MS * Math.max(1, Number(attempt) || 1);
}

/**
 * Builds the next automatic retry of a failed side prompt run, or null when it has none left.
 * @param {object} job
 * @param {(job: object) => object} buildRetryJobInput
 * @param {number} now
 * @returns {object|null}
 */
export function buildAutoRetryInput(job, buildRetryJobInput, now = Date.now()) {
    if (String(job?.type || '') !== 'sidePrompt' || String(job?.state || '') !== 'failed') return null;
    const attempt = Math.max(0, Number(job?.payload?.autoRetryAttempt || 0));
    if (attempt >= getAutoRetryLimit(job)) return null;
    const input = buildRetryJobInput(job);
    input.payload = { ...(input.payload || {}), autoRetryAttempt: attempt + 1 };
    input.notBefore = now + autoRetryDelayMs(attempt + 1);
    return input;
}

/**
 * Where a job goes so it runs before the queued runs of its lane.
 * @param {object[]} queue
 * @param {object} job
 * @returns {number}
 */
export function laneFrontIndex(queue = [], job) {
    const lane = getSidePromptLaneKey(job);
    if (!lane) return queue.length;
    const index = queue.findIndex(item => getSidePromptLaneKey(item) === lane);
    return index === -1 ? queue.length : index;
}
