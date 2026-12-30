import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as tiers from './summaryTiers.js';

test('all tier macros count independently including disabled summaries', () => {
    const handlers = new Map();
    const source = readFileSync(new URL('./memoryTierMacros.js', import.meta.url), 'utf8')
        .replace(/^import .*$/gm, '').replace(/^export /gm, '');
    const api = new Function('deps', `const { STMB_SUMMARY_TIERS, getEntrySummaryTier, macros, MacroCategory,
        MacroValueType, extension_settings, chat_metadata, METADATA_KEY, isClipEntryTitle,
        isSidePromptEntryTitle } = deps;
        ${source}
        return { registerMemoryTierMacros, updateMemoryTierMacroCache };`)({
        ...tiers, macros: { registry: { registerMacro: (name, config) => handlers.set(name, config.handler) } },
        MacroCategory: {}, MacroValueType: {}, extension_settings: {}, chat_metadata: { book: 'A' },
        METADATA_KEY: 'book', isClipEntryTitle: () => false, isSidePromptEntryTitle: () => false,
    });
    api.registerMemoryTierMacros();
    const entries = tiers.STMB_SUMMARY_TIERS.flatMap(({ tier }) => Array.from({ length: tier + 1 }, () => ({
        stmemorybooks: true, stmbSummary: tier > 0, stmbSummaryTier: tier, disable: true,
    })));
    api.updateMemoryTierMacroCache('A', { entries });
    for (let tier = 0; tier <= 17; tier++) {
        assert.equal(handlers.get('memtier' + tier)(), String(tier + 1));
    }
    assert.equal(handlers.has('memtier18'), false);
    assert.equal(handlers.get('memclips')(), '0');
    assert.equal(handlers.get('memside')(), '0');
});

test('base memory types and missing types resolve to numeric tier zero', () => {
    for (const type of [undefined, null, '', 'memory']) {
        assert.equal(tiers.getSummaryTypeTier(type), 0, `type: ${String(type)}`);
    }
});

test('legacy summary types ignore surrounding whitespace and case', () => {
    assert.equal(tiers.getSummaryTypeTier(' Chapter '), 2);
});

test('registered targets and irregular plurals', () => {
    assert.equal(tiers.SUMMARY_TARGETS.length, 17);
    for (const { tier, key } of tiers.SUMMARY_TARGETS) {
        assert.equal(tiers.getSummaryTypeTier(key), tier);
        assert.equal(tiers.getSourceTierForTarget(tier), tier - 1);
    }
    assert.throws(() => tiers.requireSummaryTarget(18), RangeError);
    assert.throws(() => tiers.requireSummaryTarget(0), RangeError);
    for (const plural of ['Series', 'Odysseys', 'Mythoi', 'Dynasties', 'Cosmogonies']) {
        const singular = { Series: 'Series', Odysseys: 'Odyssey', Mythoi: 'Mythos', Dynasties: 'Dynasty', Cosmogonies: 'Cosmogony' }[plural];
        assert.equal(tiers.pluralizeSummaryLabel(singular), plural);
    }
});
