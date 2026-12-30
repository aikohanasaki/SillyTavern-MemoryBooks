// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

import { getRequestHeaders } from '../../../../script.js';

/**
 * Read a file from the user's files.
 * Throws if the file could not be read, so that callers don't replace a file that may still exist.
 * @param {string} name
 * @returns {Promise<string|null>} The text of the file, or null if it does not exist
 */
export async function readUserDataFile(name) {
    const response = await fetch(`/user/files/${name}`, {
        method: 'GET',
        credentials: 'include',
        headers: getRequestHeaders(),
    });
    if (response.status === 404) return null;
    if (!response.ok) {
        throw new Error(`Failed to load ${name}: ${response.status} ${response.statusText}`);
    }
    return await response.text();
}

/**
 * Keep a copy of a file with invalid content before it is replaced.
 * Throws if the copy could not be saved.
 * @param {string} name
 * @param {string} text
 * @returns {Promise<string|null>} The name of the copy, or null if the file was empty
 */
export async function backupUserDataFile(name, text) {
    if (!text.trim()) return null;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupName = `${name.replace(/\.json$/i, '')}.backup-${timestamp}.json`;
    const response = await fetch('/api/files/upload', {
        method: 'POST',
        credentials: 'include',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            name: backupName,
            data: btoa(unescape(encodeURIComponent(text))),
        }),
    });
    if (!response.ok) {
        throw new Error(`Failed to back up ${name}: ${response.status} ${response.statusText}`);
    }
    return backupName;
}

/**
 * Parse JSON without throwing.
 * @param {string} text
 * @returns {any} The parsed value, or null if the text is not valid JSON
 */
export function parseJsonOrNull(text) {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}
