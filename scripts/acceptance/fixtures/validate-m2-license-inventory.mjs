#!/usr/bin/env node

import fs from 'node:fs';

const [generatedPath, expectedPath, noticesPath] = process.argv.slice(2);
if (!generatedPath || !expectedPath || !noticesPath) {
    console.error(
        'usage: validate-m2-license-inventory.mjs <generated.json> <expected.json> <third-party-notices.md>',
    );
    process.exit(2);
}

const errors = [];

const readJson = (file, description) => {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        errors.push(`cannot read ${description} ${file}: ${error.message}`);
        return null;
    }
};

const normalizePackage = (name, version, license, context) => {
    if (typeof name !== 'string' || name.length === 0
        || typeof version !== 'string' || version.length === 0
        || typeof license !== 'string' || license.length === 0) {
        errors.push(`${context} must provide non-empty name, version, and license strings`);
        return null;
    }
    if (/^unknown$/i.test(license)) {
        errors.push(`${context} has an unknown license`);
    }
    return { name, version, license };
};

const normalizeCanonicalInventory = (document) => {
    if (document?.schemaVersion !== 1 || !Array.isArray(document.packages)) {
        errors.push('canonical inventory must have schemaVersion 1 and a packages array');
        return [];
    }
    return document.packages
        .map((item, index) => normalizePackage(
            item?.name,
            item?.version,
            item?.license,
            `packages[${index}]`,
        ))
        .filter(Boolean);
};

const normalizePnpmInventory = (document) => {
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
        errors.push('pnpm inventory must be an object grouped by license');
        return [];
    }
    if (document.error) {
        errors.push(`pnpm inventory contains an error: ${JSON.stringify(document.error)}`);
        return [];
    }

    const packages = [];
    for (const [license, items] of Object.entries(document)) {
        if (!Array.isArray(items)) {
            errors.push(`pnpm inventory group ${license} must be an array`);
            continue;
        }
        items.forEach((item, itemIndex) => {
            if (!Array.isArray(item?.versions) || item.versions.length === 0) {
                errors.push(`pnpm inventory ${license}[${itemIndex}] must provide versions`);
                return;
            }
            item.versions.forEach((version, versionIndex) => {
                const normalized = normalizePackage(
                    item.name,
                    version,
                    license,
                    `pnpm inventory ${license}[${itemIndex}].versions[${versionIndex}]`,
                );
                if (normalized) {
                    packages.push(normalized);
                }
            });
        });
    }
    return packages;
};

const sortPackages = (packages) => packages.sort((left, right) => (
    left.name.localeCompare(right.name)
    || left.version.localeCompare(right.version)
    || left.license.localeCompare(right.license)
));

const requireUniquePackages = (packages, description) => {
    const keys = packages.map(({ name, version }) => `${name}@${version}`);
    if (new Set(keys).size !== keys.length) {
        errors.push(`${description} contains duplicate package name/version entries`);
    }
};

const generatedDocument = readJson(generatedPath, 'generated inventory');
const expectedDocument = readJson(expectedPath, 'committed inventory');
const generatedPackages = generatedDocument?.schemaVersion === 1
    ? normalizeCanonicalInventory(generatedDocument)
    : normalizePnpmInventory(generatedDocument);
const expectedPackages = normalizeCanonicalInventory(expectedDocument);

requireUniquePackages(generatedPackages, 'generated inventory');
requireUniquePackages(expectedPackages, 'committed inventory');

const generatedCanonical = JSON.stringify(sortPackages(generatedPackages));
const expectedCanonical = JSON.stringify(sortPackages(expectedPackages));
if (generatedCanonical !== expectedCanonical) {
    errors.push('generated production inventory does not match docs/production-license-inventory.json');
}

let notices = '';
try {
    notices = fs.readFileSync(noticesPath, 'utf8');
} catch (error) {
    errors.push(`cannot read third-party notices ${noticesPath}: ${error.message}`);
}
if (!notices.includes('docs/production-license-inventory.json')) {
    errors.push('third-party notices must reference docs/production-license-inventory.json');
}
for (const license of new Set(expectedPackages.map((item) => item.license))) {
    if (!notices.includes(license)) {
        errors.push(`third-party notices do not cover production license identifier ${license}`);
    }
}

if (expectedPackages.length === 0) {
    errors.push('production license inventory must not be empty');
}

if (errors.length > 0) {
    errors.forEach((error) => console.error(`license inventory error: ${error}`));
    process.exit(1);
}

console.log(`license inventory valid: ${expectedPackages.length} production package versions`);
