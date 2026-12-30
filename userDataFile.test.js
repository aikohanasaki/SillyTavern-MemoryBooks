// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as constants from './constants.js';
import * as arcPolicy from './consolidationPromptPolicy.js';

function loadModule(file, exports, deps) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
        .replace(/^(import|export \{)[\s\S]*?;\r?\n/gm, '').replace(/^export /gm, '');
    return vm.runInNewContext(`(function () { ${source}\nreturn { ${exports} }; })()`, deps);
}

const ok = text => ({ ok: true, status: 200, statusText: 'OK', text: async () => text });
const failed = (status, statusText) => ({ ok: false, status, statusText, text: async () => '' });

const FILES = {
    summary: {
        name: constants.FILE_NAMES.PROMPTS_FILE,
        module: './summaryPromptManager.js',
        exports: 'load: listPresets, edit: () => upsertPreset(null, "New prompt", "New")',
        content: { version: 1, overrides: { mine: { displayName: 'Mine', prompt: 'Custom', createdAt: '2026-01-01' } } },
        entries: doc => doc.overrides,
    },
    consolidation: {
        name: constants.FILE_NAMES.ARC_PROMPTS_FILE,
        module: './arcAnalysisPromptManager.js',
        exports: 'load: listPresets, edit: () => upsertPreset(null, "New prompt", "New"), rebuild: rebuildFromBuiltIns',
        content: { version: 1, overrides: { mine: { displayName: 'Mine', prompt: 'Custom', createdAt: '2026-01-01' } } },
        entries: doc => doc.overrides,
    },
    side: {
        name: constants.FILE_NAMES.SIDE_PROMPTS_FILE,
        module: './sidePromptsManager.js',
        exports: 'load: listTemplates, edit: () => upsertTemplate({ name: "New", prompt: "New prompt" })',
        content: {
            version: 3,
            prompts: { mine: { key: 'mine', name: 'Mine', enabled: true, prompt: 'Custom', settings: {}, triggers: {} } },
            sets: {},
        },
        entries: doc => doc.prompts,
    },
    context: {
        name: constants.FILE_NAMES.CONTEXT_SETTINGS_FILE,
        module: './contextSettingsManager.js',
        exports: 'load: listContextSettings, edit: () => upsertContextSetting({ name: "New", entries: [] })',
        content: {
            version: 1,
            settings: { mine: { key: 'mine', name: 'Mine', entries: [], createdAt: '2026-01-01', updatedAt: '2026-01-01' } },
            migration: { additionalContextByProfileKey: {} },
        },
        entries: doc => doc.settings,
    },
};

/** Loads a prompt manager with a server that stores files in memory */
function harness(file, stored) {
    const files = new Map(stored === undefined ? [] : [[file.name, stored]]);
    const server = { files, read: null, failUploads: false };
    const translate = value => value;
    const deps = {
        ...constants, ...arcPolicy,
        btoa, unescape,
        console: { log() {}, warn() {}, error() {} },
        window: { dispatchEvent() {} }, CustomEvent: class {},
        getRequestHeaders: () => ({}), translate,
        __st_t_tag: String.raw,
        getBuiltInPresetPrompts: () => ({ builtin: 'Built-in' }), getDefaultPrompt: () => 'Built-in',
        getBuiltInArcPrompts: () => ({ arc_default: 'Built-in' }), getDefaultArcPrompt: () => 'Built-in',
        collectTemplateRuntimeMacros: () => [], hasTemplateRuntimeMacros: () => false,
        DEFAULT_CLIP_REVIEW_PROMPT: 'Review', DEFAULT_CLIP_SUGGESTIONS_PROMPT: 'Suggest',
        CLIP_REVIEW_TEMPLATE_KEY: 'clip-review',
        normalizeAdditionalContextEntries: value => Array.isArray(value) ? value : [],
        fetch: async (url, options) => {
            if (options.method === 'POST') {
                if (server.failUploads) return failed(500, 'Internal Server Error');
                const { name, data } = JSON.parse(options.body);
                files.set(name, Buffer.from(data, 'base64').toString('utf8'));
                return ok('');
            }
            if (server.read) return server.read();
            const name = url.replace('/user/files/', '');
            return files.has(name) ? ok(files.get(name)) : failed(404, 'Not Found');
        },
    };
    const reader = existsSync(new URL('./userDataFile.js', import.meta.url))
        ? loadModule('./userDataFile.js', 'readUserDataFile, backupUserDataFile, parseJsonOrNull', deps) : {};
    return { server, manager: loadModule(file.module, file.exports, { ...deps, ...reader }) };
}

const FAILED_READS = {
    'a network error': async () => { throw new TypeError('Failed to fetch'); },
    'a server error': async () => failed(500, 'Internal Server Error'),
};

for (const [title, file] of Object.entries(FILES)) {
    const stored = JSON.stringify(file.content);

    for (const [reason, read] of Object.entries(FAILED_READS)) {
        test(`${title}: ${reason} while reading does not change the file`, async () => {
            const { server, manager } = harness(file, stored);
            server.read = read;
            await assert.rejects(manager.load());
            await assert.rejects(manager.edit());
            assert.deepEqual([...server.files], [[file.name, stored]]);

            // the next attempt reads the file again
            server.read = null;
            await manager.edit();
            const entries = Object.values(file.entries(JSON.parse(server.files.get(file.name))));
            assert.ok(entries.some(entry => (entry.displayName ?? entry.name) === 'Mine'));
            assert.ok(entries.some(entry => (entry.displayName ?? entry.name) === 'New'));
        });
    }

    test(`${title}: creates the file if it does not exist`, async () => {
        const { server, manager } = harness(file);
        await manager.load();
        assert.deepEqual([...server.files.keys()], [file.name]);
    });

    for (const invalid of ['{"version": 1, "over', 'null']) {
        test(`${title}: keeps a copy of a file with the content ${invalid}`, async () => {
            const { server, manager } = harness(file, invalid);
            await manager.load();
            const backups = [...server.files].filter(([name]) => name !== file.name);
            assert.equal(backups.length, 1);
            assert.match(backups[0][0], /^stmb-[\w-]+\.backup-[\w-]+\.json$/);
            assert.equal(backups[0][1], invalid);
            assert.notEqual(server.files.get(file.name), invalid);
        });
    }

    test(`${title}: does not replace an invalid file if the copy can't be saved`, async () => {
        const { server, manager } = harness(file, '{');
        server.failUploads = true;
        await assert.rejects(manager.load());
        assert.deepEqual([...server.files], [[file.name, '{']]);
    });

    test(`${title}: replaces an empty file`, async () => {
        const { server, manager } = harness(file, '');
        await manager.load();
        assert.deepEqual([...server.files.keys()], [file.name]);
        assert.notEqual(server.files.get(file.name), '');
    });
}

for (const invalid of ['[]', '{"version":1,"settings":[{"name":"Mine","entries":[]}]}']) {
    test(`context: keeps a copy of a file with the content ${invalid}`, async () => {
        const { server, manager } = harness(FILES.context, invalid);
        await manager.load();
        assert.ok([...server.files].some(([name, text]) => name !== FILES.context.name && text === invalid));
    });
}

test('context: a file without settings or migration is still accepted', async () => {
    const { server, manager } = harness(FILES.context, '{"version":1}');
    await manager.load();
    assert.deepEqual([...server.files.keys()], [FILES.context.name]);
});

const V1_PROMPT = { type: 'tracker', name: 'Mine', enabled: true, prompt: 'Custom' };

test('side: migrates a V1 file', async () => {
    const { server, manager } = harness(FILES.side, JSON.stringify({ version: 1, prompts: { mine: V1_PROMPT } }));
    await manager.load();
    assert.deepEqual([...server.files.keys()], [FILES.side.name]);
    const { mine } = JSON.parse(server.files.get(FILES.side.name)).prompts;
    assert.equal(mine.prompt, 'Custom');
    assert.equal(mine.triggers.onInterval.visibleMessages, 50);
});

test('side: keeps a copy of a V1 file that cannot be migrated', async () => {
    const stored = JSON.stringify({ version: 1, prompts: { mine: V1_PROMPT, broken: null } });
    const { server, manager } = harness(FILES.side, stored);
    await manager.load();
    assert.ok([...server.files].some(([name, text]) => name !== FILES.side.name && text === stored));
});

test('the settings popup shows an error if a file could not be read', async () => {
    const source = readFileSync(new URL('./index.js', import.meta.url), 'utf8')
        .match(/^async function showSettingsPopup\(\) \{[\s\S]*?^\}/m)[0];
    const errors = [];
    const showSettingsPopup = vm.runInNewContext(`(${source})`, {
        initializeSettings: () => ({}),
        reconcileCurrentManualGroupStloFilters: async () => {},
        buildSettingsTemplateData: async () => { throw new TypeError('Failed to fetch'); },
        translate: value => value,
        toastr: { error: message => errors.push(message) },
        console: { error() {} },
    });
    await showSettingsPopup();
    assert.deepEqual(errors, ['Failed to open settings']);
});

test('consolidation: rebuilding does not replace a file that could not be read', async () => {
    const file = FILES.consolidation;
    const { server, manager } = harness(file, JSON.stringify(file.content));
    server.read = FAILED_READS['a network error'];
    await assert.rejects(manager.rebuild());
    assert.deepEqual([...server.files.keys()], [file.name]);
    assert.equal(server.files.get(file.name), JSON.stringify(file.content));
});
