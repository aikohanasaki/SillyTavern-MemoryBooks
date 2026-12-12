// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE } from './clipPromptDefaults.js';
import {
    buildTopicalCatchupChunks,
    isInsufficientTopicalDraft,
    topicalTemplateCarriesExistingClip,
} from './topicalCatchupPolicy.js';

test('chunks cover the inclusive range in order with a short final chunk', () => {
    assert.deepEqual(buildTopicalCatchupChunks(0, 245, 100), [
        { start: 0, end: 99 },
        { start: 100, end: 199 },
        { start: 200, end: 245 },
    ]);
    assert.deepEqual(buildTopicalCatchupChunks(5, 5, 50), [{ start: 5, end: 5 }]);
    assert.deepEqual(buildTopicalCatchupChunks(0, 9, 1).length, 10);
});

test('invalid chunk arguments are rejected', () => {
    assert.equal(buildTopicalCatchupChunks(0, 10, 0), null);
    assert.equal(buildTopicalCatchupChunks(0, 10, -5), null);
    assert.equal(buildTopicalCatchupChunks(11, 10, 5), null);
    assert.equal(buildTopicalCatchupChunks(-1, 10, 5), null);
    assert.equal(buildTopicalCatchupChunks(0, 10, 2.5), null);
    assert.equal(buildTopicalCatchupChunks(0, NaN, 5), null);
});

test('insufficient-data replies are recognized and real content is not', () => {
    assert.equal(isInsufficientTopicalDraft('[INSUFFICIENT DATA: the sword is not mentioned]'), true);
    assert.equal(isInsufficientTopicalDraft('  [insufficient data]  '), true);
    assert.equal(isInsufficientTopicalDraft('Sword: [INSUFFICIENT DATA: x]'), false);
    assert.equal(isInsufficientTopicalDraft('[INSUFFICIENT DATA: no mention of the sword].'), true);
    assert.equal(isInsufficientTopicalDraft('[INSUFFICIENT DATA: the [sword] is absent] Nothing else to add.'), true);
    assert.equal(isInsufficientTopicalDraft('[INSUFFICIENT DATA: nothing here]\n\nThe chunk only covers travel.'), true);
    assert.equal(isInsufficientTopicalDraft('[INSUFFICIENT_DATA]'), true);
    assert.equal(isInsufficientTopicalDraft('[Insufficient detail on origin] Elara found it in a cave.'), false);
    assert.equal(isInsufficientTopicalDraft('- Elara carries Dawnbreaker.'), false);
    assert.equal(isInsufficientTopicalDraft(''), false);
});

test('only templates that carry the existing clip can build cumulatively', () => {
    assert.equal(topicalTemplateCarriesExistingClip(DEFAULT_TOPICAL_CLIP_PROMPT_TEMPLATE), true);
    assert.equal(topicalTemplateCarriesExistingClip('{{SOURCE_MESSAGES}} {{EXISTING_ENTRY_CONTENT}}'), true);
    assert.equal(topicalTemplateCarriesExistingClip('{{SOURCE_MESSAGES}} only'), false);
});
