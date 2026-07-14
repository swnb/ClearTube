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

const CATEGORY_VALUES = new Set([
    'automatic-filter-data',
    'explicit-custom-subscription',
    'disabled-vendor-service',
    'user-navigation-or-documentation',
]);
const METHOD_VALUES = new Set(['GET', 'HEAD', 'POST', 'NAVIGATION', 'NONE']);
const TRIGGER_VALUES = new Set(['automatic', 'explicit-subscription', 'user-action', 'never']);
const MANIFEST_VALUES = new Set(['mv2', 'mv3']);
const EDGE_PATCH_PATH_TEMPLATE = '/extension/edge/patches/'
    + '{filter_id_or_filter_id_optimized}/'
    + '{same_variant_prefix}-s-{timestamp}-{period}.patch';
const EDGE_RULES_LAST_MODIFIED_PATH_TEMPLATE = '/extension/edge/filters/{filter_id_or_filter_id_optimized}.txt';
const REQUIRED_AUTOMATIC_ENDPOINTS = new Map([
    ['builtin-metadata', '/extension/edge/filters.js'],
    ['builtin-i18n', '/extension/edge/filters_i18n.js'],
    ['builtin-rules', '/extension/edge/filters/{filter_id}.txt'],
    ['builtin-optimized-rules', '/extension/edge/filters/{filter_id}_optimized.txt'],
    [
        'builtin-same-origin-patch',
        EDGE_PATCH_PATH_TEMPLATE,
    ],
    ['builtin-rules-last-modified', EDGE_RULES_LAST_MODIFIED_PATH_TEMPLATE],
]);
const REQUIRED_DISABLED_ENDPOINTS = new Map([
    ['telemetry-event-release', ['https://api.agrd-tm.com', '/api/v1/event']],
    ['telemetry-session-release', ['https://api.agrd-tm.com', '/api/v1/session_start']],
    ['telemetry-event-development', ['https://telemetry.service.agrd.dev', '/api/v1/event']],
    ['telemetry-session-development', ['https://telemetry.service.agrd.dev', '/api/v1/session_start']],
    ['safebrowsing-lookup', ['https://sb.adtidy.org', '/safebrowsing-lookup-short-hash.html']],
    ['filter-rule-statistics', ['https://chrome.adtidy.org', '/api/1.0/rulestats.html']],
    ['extension-update-check', ['https://chrome.adtidy.org', '/api/v1/{browser}/check_update']],
    ['vendor-forward', ['https://link.adtidy.org', '/forward.html']],
    ['reports-content-scope-com', ['https://reports.adguard.com', '/*']],
    ['reports-content-scope-info', ['https://reports.adguard.info', '/*']],
    ['reports-content-scope-app', ['https://reports.adguard.app', '/*']],
    ['thank-you-content-scope-com', ['https://adguard.com', '/*/thankyou.html*']],
    ['thank-you-content-scope-info', ['https://adguard.info', '/*/thankyou.html*']],
    ['thank-you-content-scope-app', ['https://adguard.app', '/*/thankyou.html*']],
]);
const TOP_LEVEL_KEYS = new Set(['schemaVersion', 'endpoints', 'residualRisks']);
const ENDPOINT_KEYS = new Set([
    'id',
    'category',
    'method',
    'origin',
    'path',
    'query',
    'trigger',
    'manifestScope',
    'description',
]);
const QUERY_KEYS = new Set(['allowedKeys', 'forbiddenKeys', 'allowUnknown']);
const RISK_KEYS = new Set(['code', 'description', 'mitigation']);

const errors = [];

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireExactKeys = (record, allowed, context) => {
    if (!isRecord(record)) {
        errors.push(`${context} must be an object`);
        return;
    }

    const actual = Object.keys(record);
    const missing = [...allowed].filter((key) => !actual.includes(key));
    const unknown = actual.filter((key) => !allowed.has(key));
    if (missing.length > 0) {
        errors.push(`${context} is missing keys: ${missing.join(', ')}`);
    }
    if (unknown.length > 0) {
        errors.push(`${context} has unknown keys: ${unknown.join(', ')}`);
    }
};

const requireUniqueStrings = (value, context, allowed) => {
    if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== 'string')) {
        errors.push(`${context} must be a non-empty string array`);
        return;
    }
    if (new Set(value).size !== value.length) {
        errors.push(`${context} must not contain duplicates`);
    }
    if (allowed && value.some((item) => !allowed.has(item))) {
        errors.push(`${context} contains unsupported values`);
    }
};

const validateQuery = (query, context) => {
    requireExactKeys(query, QUERY_KEYS, context);
    if (!isRecord(query)) {
        return;
    }
    for (const field of ['allowedKeys', 'forbiddenKeys']) {
        if (!Array.isArray(query[field]) || query[field].some((item) => typeof item !== 'string')) {
            errors.push(`${context}.${field} must be a string array`);
        } else if (new Set(query[field]).size !== query[field].length) {
            errors.push(`${context}.${field} must not contain duplicates`);
        }
    }
    if (typeof query.allowUnknown !== 'boolean') {
        errors.push(`${context}.allowUnknown must be boolean`);
    }
};

const validateEndpoint = (endpoint, index) => {
    const context = `endpoints[${index}]`;
    requireExactKeys(endpoint, ENDPOINT_KEYS, context);
    if (!isRecord(endpoint)) {
        return;
    }
    if (typeof endpoint.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(endpoint.id)) {
        errors.push(`${context}.id must be kebab-case`);
    }
    if (!CATEGORY_VALUES.has(endpoint.category)) {
        errors.push(`${context}.category is invalid`);
    }
    if (!METHOD_VALUES.has(endpoint.method)) {
        errors.push(`${context}.method is invalid`);
    }
    if (typeof endpoint.origin !== 'string' || endpoint.origin.length === 0) {
        errors.push(`${context}.origin must be a non-empty string`);
    }
    if (typeof endpoint.path !== 'string' || endpoint.path.length === 0) {
        errors.push(`${context}.path must be a non-empty string`);
    }
    validateQuery(endpoint.query, `${context}.query`);
    if (!TRIGGER_VALUES.has(endpoint.trigger)) {
        errors.push(`${context}.trigger is invalid`);
    }
    requireUniqueStrings(endpoint.manifestScope, `${context}.manifestScope`, MANIFEST_VALUES);
    if (typeof endpoint.description !== 'string' || endpoint.description.length === 0) {
        errors.push(`${context}.description must be a non-empty string`);
    }
};

const validateAutomaticPolicy = (endpointsById) => {
    for (const [id, path] of REQUIRED_AUTOMATIC_ENDPOINTS) {
        const endpoint = endpointsById.get(id);
        if (!endpoint) {
            errors.push(`missing required automatic endpoint: ${id}`);
            continue;
        }
        const expectedMethod = id === 'builtin-rules-last-modified' ? 'HEAD' : 'GET';
        if (endpoint.category !== 'automatic-filter-data'
            || endpoint.method !== expectedMethod
            || endpoint.origin !== 'https://filters.adtidy.org'
            || endpoint.path !== path
            || endpoint.trigger !== 'automatic'
            || JSON.stringify(endpoint.manifestScope) !== JSON.stringify(['mv2'])) {
            errors.push(`${id} does not match the exact Edge MV2 automatic filter policy`);
        }
        const allowedKeys = endpoint.query?.allowedKeys;
        const allowed = id === 'builtin-metadata' || id === 'builtin-i18n'
            ? ['v', 'lang', 'id']
            : [];
        if (JSON.stringify(allowedKeys) !== JSON.stringify(allowed)
            || endpoint.query?.allowUnknown !== false
            || !endpoint.query?.forbiddenKeys?.includes('cid')) {
            errors.push(`${id} query policy must forbid cid and unknown keys`);
        }
    }

    const patch = endpointsById.get('builtin-same-origin-patch');
    if (patch && patch.path !== EDGE_PATCH_PATH_TEMPLATE) {
        errors.push('builtin-same-origin-patch directory and filename prefix must use the same ID/variant tokens');
    }
};

const validateCategoryPolicy = (endpoints) => {
    for (const category of CATEGORY_VALUES) {
        if (!endpoints.some((endpoint) => endpoint.category === category)) {
            errors.push(`missing endpoint category: ${category}`);
        }
    }

    const custom = endpoints.find((endpoint) => endpoint.id === 'custom-subscription');
    if (!custom
        || custom.category !== 'explicit-custom-subscription'
        || custom.method !== 'GET'
        || custom.origin !== '<user-supplied-https-origin>'
        || custom.path !== '<user-supplied-path>'
        || custom.trigger !== 'explicit-subscription'
        || JSON.stringify(custom.manifestScope) !== JSON.stringify(['mv2', 'mv3'])) {
        errors.push('custom-subscription must describe an explicit HTTPS MV2/MV3 request');
    }

    const disabled = endpoints.filter((endpoint) => endpoint.category === 'disabled-vendor-service');
    if (disabled.length === 0 || disabled.some((endpoint) => endpoint.method !== 'NONE'
        || endpoint.trigger !== 'never'
        || JSON.stringify(endpoint.manifestScope) !== JSON.stringify(['mv2', 'mv3']))) {
        errors.push('disabled vendor services must be unreachable in both manifest variants');
    }
    const disabledById = new Map(disabled.map((endpoint) => [endpoint.id, endpoint]));
    for (const [id, [origin, path]] of REQUIRED_DISABLED_ENDPOINTS) {
        const endpoint = disabledById.get(id);
        if (!endpoint) {
            errors.push(`missing required disabled endpoint: ${id}`);
            continue;
        }
        if (endpoint.origin !== origin
            || endpoint.path !== path
            || endpoint.query?.allowUnknown !== false
            || !endpoint.query?.forbiddenKeys?.includes('cid')) {
            errors.push(`${id} does not match the exact disabled vendor endpoint policy`);
        }
    }

    const navigation = endpoints.filter((endpoint) => endpoint.category === 'user-navigation-or-documentation');
    if (navigation.length === 0 || navigation.some((endpoint) => endpoint.method !== 'NAVIGATION'
        || endpoint.trigger !== 'user-action'
        || !endpoint.origin.startsWith('https://'))) {
        errors.push('documentation endpoints must be explicit user-initiated HTTPS navigation');
    }
};

const validateDocument = (document) => {
    requireExactKeys(document, TOP_LEVEL_KEYS, 'document');
    if (!isRecord(document)) {
        return;
    }
    if (document.schemaVersion !== 1) {
        errors.push('schemaVersion must equal 1');
    }
    if (!Array.isArray(document.endpoints) || document.endpoints.length === 0) {
        errors.push('endpoints must be a non-empty array');
    } else {
        document.endpoints.forEach(validateEndpoint);
        const ids = document.endpoints.map((endpoint) => endpoint.id);
        if (new Set(ids).size !== ids.length) {
            errors.push('endpoint ids must be unique');
        }
        const endpointsById = new Map(document.endpoints.map((endpoint) => [endpoint.id, endpoint]));
        validateAutomaticPolicy(endpointsById);
        validateCategoryPolicy(document.endpoints);
    }

    if (!Array.isArray(document.residualRisks) || document.residualRisks.length === 0) {
        errors.push('residualRisks must be a non-empty array');
    } else {
        document.residualRisks.forEach((risk, index) => {
            requireExactKeys(risk, RISK_KEYS, `residualRisks[${index}]`);
            if (!isRecord(risk)
                || Object.values(risk).some((value) => typeof value !== 'string' || value.length === 0)) {
                errors.push(`residualRisks[${index}] fields must be non-empty strings`);
            }
        });
        if (!document.residualRisks.some((risk) => risk.code === 'DNS_REBINDING')) {
            errors.push('DNS_REBINDING residual risk must be documented');
        }
    }
};

const path = process.argv[2];
if (!path) {
    process.stderr.write('usage: validate-m2-network-endpoints.mjs <network-endpoints.json>\n');
    process.exit(2);
}

let document;
try {
    document = JSON.parse(fs.readFileSync(path, 'utf8'));
} catch (error) {
    process.stderr.write(`cannot read endpoint policy ${path}: ${error.message}\n`);
    process.exit(1);
}

validateDocument(document);
if (errors.length > 0) {
    for (const error of errors) {
        process.stderr.write(`endpoint policy error: ${error}\n`);
    }
    process.exit(1);
}

process.stdout.write(`endpoint policy valid: ${path}\n`);
