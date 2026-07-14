#!/usr/bin/env node
/**
 * Copyright (c) 2015-2026 Adguard Software Ltd.
 *
 * @file
 * This file is part of AdGuard Browser Extension (https://github.com/AdguardTeam/AdguardBrowserExtension).
 *
 * AdGuard Browser Extension is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * AdGuard Browser Extension is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
 * See the GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with AdGuard Browser Extension. If not, see <http://www.gnu.org/licenses/>.
 */

import fs from 'node:fs';
import path from 'node:path';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.json', '.html']);
const BUILD_EXTENSIONS = new Set(['.js', '.mjs', '.json', '.html']);
const FORBIDDEN_ENDPOINT_MARKERS = [
    'api.agrd-tm.com',
    'telemetry.service.agrd.dev',
    'sb.adtidy.org',
    'chrome.adtidy.org',
    'link.adtidy.org/forward.html',
    'reports.adguard.com',
    'reports.adguard.info',
    'reports.adguard.app',
    '/api/1.0/rulestats.html',
    'thank_you_page',
    'adguard_uninstal_ext',
];
const SOURCE_RUNTIME_PATTERNS = [
    ['telemetry initialization', /\bTelemetry\.init\s*\(/],
    ['telemetry data collection', /\bTelemetryDataCollector\.init\s*\(/],
    ['A-B test execution', /\bABTestManager\s*\./],
    ['promo initialization', /\bPromoNotificationService\.init\s*\(/],
    ['safe browsing initialization', /\bSafebrowsingService\.init\s*\(/],
    ['filter hit statistics upload', /\bnetwork\.sendHitStats\s*\(/],
    ['vendor backend extension update check', /\bBackendUpdateChecker\.checkUpdate\s*\(/],
];
const BUILD_RUNTIME_MARKERS = [
    'TelemetryDataCollector',
    'ABTestManager',
    'PromoNotificationService',
    'SafebrowsingService',
    'sendHitStats',
    'BackendUpdateChecker',
];

const failures = [];

const walkFiles = (root, extensions) => {
    const files = [];
    const visit = (current) => {
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const fullPath = path.join(current, entry.name);
            if (entry.isDirectory()) {
                visit(fullPath);
            } else if (extensions.has(path.extname(entry.name))) {
                files.push(fullPath);
            }
        }
    };
    visit(root);
    return files;
};

const isAllowedFilterMetadataUrl = (rawUrl) => {
    try {
        const url = new URL(rawUrl);
        return url.origin === 'https://filters.adtidy.org'
            && (url.pathname.endsWith('/filters.js') || url.pathname.endsWith('/filters_i18n.js'));
    } catch {
        return false;
    }
};

const scanRemoteExecution = (file, content) => {
    const directExecutionPatterns = [
        ['dynamic import', /\bimport\s*\(\s*["']https?:\/\//],
        ['importScripts', /\bimportScripts\s*\(\s*["']https?:\/\//],
        ['remote worker', /\bnew\s+(?:Shared)?Worker\s*\(\s*["']https?:\/\//],
        [
            'streaming WebAssembly',
            /\bWebAssembly\.(?:instantiateStreaming|compileStreaming)\s*\(\s*fetch\s*\(\s*["']https?:\/\//,
        ],
        ['script src assignment', /\b(?:src|script\.src)\s*=\s*["']https?:\/\/[^"']+\.js(?:[?#][^"']*)?["']/i],
    ];

    for (const [description, pattern] of directExecutionPatterns) {
        if (pattern.test(content)) {
            failures.push(`${file}: direct remote execution entrypoint (${description})`);
        }
    }

    const remoteFetchPattern = /\bfetch\s*\(\s*["'](https?:\/\/[^"']+\.(?:js|mjs|cjs|wasm)(?:[?#][^"']*)?)["']/gi;
    for (const match of content.matchAll(remoteFetchPattern)) {
        const rawUrl = match[1];
        if (!isAllowedFilterMetadataUrl(rawUrl)) {
            failures.push(`${file}: fetches remote executable payload ${rawUrl}`);
        }
    }
};

const isBuildFilterData = (root, file) => {
    const relativePath = path.relative(root, file);
    return relativePath === 'filters' || relativePath.startsWith(`filters${path.sep}`);
};

const isBackgroundBundle = (file) => file.endsWith(`${path.sep}pages${path.sep}background.js`);

const scanSource = (root) => {
    for (const file of walkFiles(root, SOURCE_EXTENSIONS)) {
        const content = fs.readFileSync(file, 'utf8');
        for (const marker of FORBIDDEN_ENDPOINT_MARKERS) {
            if (content.includes(marker)) {
                failures.push(`${file}: forbidden vendor endpoint marker ${marker}`);
            }
        }
        for (const [description, pattern] of SOURCE_RUNTIME_PATTERNS) {
            if (pattern.test(content)) {
                failures.push(`${file}: active ${description}`);
            }
        }
        scanRemoteExecution(file, content);
    }
};

const scanManifest = (root) => {
    const manifestPath = path.join(root, 'manifest.json');
    let manifest;
    try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (error) {
        failures.push(`${manifestPath}: cannot parse manifest: ${error.message}`);
        return;
    }

    const contentScripts = Array.isArray(manifest.content_scripts) ? manifest.content_scripts : [];
    for (const [index, script] of contentScripts.entries()) {
        const matches = Array.isArray(script.matches) ? script.matches : [];
        for (const match of matches) {
            if (/adguard\.(?:com|info|app)|reports\.adguard\./i.test(match)) {
                failures.push(`${manifestPath}: content_scripts[${index}] has vendor match ${match}`);
            }
        }
    }
};

const scanBuild = (root) => {
    scanManifest(root);
    for (const file of walkFiles(root, BUILD_EXTENSIONS)) {
        // Built-in lists describe third-party requests to block. Their URL-like
        // strings are filter data, not code loaded or executed by the extension.
        if (isBuildFilterData(root, file)) {
            continue;
        }
        const content = fs.readFileSync(file, 'utf8');
        for (const marker of FORBIDDEN_ENDPOINT_MARKERS) {
            if (content.includes(marker)) {
                failures.push(`${file}: forbidden vendor endpoint marker ${marker}`);
            }
        }
        if (isBackgroundBundle(file)) {
            for (const marker of BUILD_RUNTIME_MARKERS) {
                if (content.includes(marker)) {
                    failures.push(`${file}: bundled disabled runtime marker ${marker}`);
                }
            }
        }
        scanRemoteExecution(file, content);
    }
};

const [mode, ...roots] = process.argv.slice(2);
if (!['source', 'build'].includes(mode) || roots.length === 0) {
    process.stderr.write('usage: scan-m2-runtime.mjs <source|build> <root> [root...]\n');
    process.exit(2);
}

for (const root of roots) {
    if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
        failures.push(`${root}: scan root is missing`);
        continue;
    }
    if (mode === 'source') {
        scanSource(root);
    } else {
        scanBuild(root);
    }
}

if (failures.length > 0) {
    failures.forEach((failure) => process.stderr.write(`runtime policy error: ${failure}\n`));
    process.exit(1);
}

process.stdout.write(`runtime policy valid: ${roots.join(', ')}\n`);
