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

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MAX_PNPM_OUTPUT_BYTES = 64 * 1024 * 1024;

/**
 * Parses the fixed generator interface.
 *
 * @returns Resolved lockfile and modules directory paths.
 *
 * @throws If the command-line interface is incomplete or malformed.
 */
const parseArguments = () => {
    const values = new Map();
    const args = process.argv.slice(2);

    for (let index = 0; index < args.length; index += 2) {
        const flag = args[index];
        const value = args[index + 1];

        if (!['--lockfile', '--modules-dir'].includes(flag) || !value || values.has(flag)) {
            throw new Error(
                'usage: generate-production-inventory.mjs '
                + '--lockfile <pnpm-lock.yaml> --modules-dir <node_modules>',
            );
        }
        values.set(flag, value);
    }

    if (values.size !== 2) {
        throw new Error(
            'usage: generate-production-inventory.mjs '
            + '--lockfile <pnpm-lock.yaml> --modules-dir <node_modules>',
        );
    }

    return {
        lockfilePath: path.resolve(values.get('--lockfile')),
        modulesDir: path.resolve(values.get('--modules-dir')),
    };
};

/**
 * Checks that a required path is of the expected kind.
 *
 * @param targetPath Path to inspect.
 * @param expectedKind Expected filesystem entry kind.
 * @param description Human-readable evidence description.
 *
 * @throws If the required path is missing or has the wrong kind.
 */
const requirePath = (targetPath, expectedKind, description) => {
    let stats;
    try {
        stats = fs.statSync(targetPath);
    } catch (error) {
        throw new Error(`${description} is unavailable at ${targetPath}: ${error.message}`);
    }

    const isExpectedKind = expectedKind === 'file' ? stats.isFile() : stats.isDirectory();
    if (!isExpectedKind) {
        throw new Error(`${description} at ${targetPath} must be a ${expectedKind}`);
    }
};

/**
 * Ensures pnpm's installed graph was created from the requested lockfile.
 *
 * pnpm maintains an exact lockfile copy under node_modules/.pnpm. Comparing
 * bytes lets pnpm remain the graph parser while preventing a stale install
 * from being reported as evidence for a newer root lockfile.
 *
 * @param lockfilePath Requested root lockfile.
 * @param modulesDir Installed modules directory.
 *
 * @throws If the installed graph does not match the requested lockfile.
 */
const requireMatchingInstalledLockfile = (lockfilePath, modulesDir) => {
    const installedLockfilePath = path.join(modulesDir, '.pnpm', 'lock.yaml');
    requirePath(installedLockfilePath, 'file', 'pnpm installed lockfile');

    const requested = fs.readFileSync(lockfilePath);
    const installed = fs.readFileSync(installedLockfilePath);
    if (!requested.equals(installed)) {
        throw new Error(
            `installed graph lockfile ${installedLockfilePath} does not match ${lockfilePath}`,
        );
    }
};

/**
 * Obtains the installed production dependency closure from pnpm.
 *
 * @param projectDir Project directory containing the requested lockfile.
 *
 * @returns Parsed pnpm list result.
 *
 * @throws If pnpm cannot provide a valid production dependency tree.
 */
const listProductionDependencies = (projectDir) => {
    const result = spawnSync(
        'pnpm',
        ['list', '--prod', '--json', '--depth', 'Infinity'],
        {
            cwd: projectDir,
            encoding: 'utf8',
            maxBuffer: MAX_PNPM_OUTPUT_BYTES,
        },
    );

    if (result.error) {
        throw new Error(`cannot run pnpm production list: ${result.error.message}`);
    }
    if (result.status !== 0) {
        const detail = (result.stderr || result.stdout || '').trim();
        throw new Error(`pnpm production list failed with exit ${result.status}: ${detail}`);
    }

    try {
        return JSON.parse(result.stdout);
    } catch (error) {
        throw new Error(`pnpm production list returned invalid JSON: ${error.message}`);
    }
};

/**
 * Resolves a legacy or current package.json license field.
 *
 * @param manifest Package manifest.
 * @param packageLabel Package name and version used in diagnostics.
 *
 * @returns Manifest-provided license identifier.
 *
 * @throws If the manifest does not provide a supported license identifier.
 */
const readLicense = (manifest, packageLabel) => {
    const license = typeof manifest.license === 'string'
        ? manifest.license.trim()
        : manifest.license?.type?.trim();

    if (!license) {
        throw new Error(`${packageLabel} manifest has no supported non-empty license field`);
    }
    if (/^unknown$/i.test(license)) {
        throw new Error(`${packageLabel} manifest reports an unknown license`);
    }
    return license;
};

/**
 * Reads canonical package facts from one installed pnpm list node.
 *
 * @param node Installed dependency node returned by pnpm list.
 * @param edgeName Dependency edge name used in diagnostics.
 * @param realModulesDir Canonical modules directory boundary.
 *
 * @returns Canonical package record.
 *
 * @throws If the installed package path or manifest is invalid.
 */
const readPackage = (node, edgeName, realModulesDir) => {
    if (!node || typeof node !== 'object' || typeof node.path !== 'string') {
        throw new Error(`production dependency ${edgeName} has no installed package path`);
    }

    let packageDir;
    try {
        packageDir = fs.realpathSync(node.path);
    } catch (error) {
        throw new Error(`production dependency ${edgeName} is unavailable at ${node.path}: ${error.message}`);
    }

    const modulesPrefix = `${realModulesDir}${path.sep}`;
    if (packageDir !== realModulesDir && !packageDir.startsWith(modulesPrefix)) {
        throw new Error(`production dependency ${edgeName} resolves outside ${realModulesDir}: ${packageDir}`);
    }

    const manifestPath = path.join(packageDir, 'package.json');
    let manifest;
    try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (error) {
        throw new Error(`cannot read production manifest ${manifestPath}: ${error.message}`);
    }

    if (typeof manifest.name !== 'string' || manifest.name.length === 0
        || typeof manifest.version !== 'string' || manifest.version.length === 0) {
        throw new Error(`production manifest ${manifestPath} has no non-empty name/version`);
    }

    const packageLabel = `${manifest.name}@${manifest.version}`;
    return {
        name: manifest.name,
        version: manifest.version,
        license: readLicense(manifest, packageLabel),
    };
};

/**
 * Builds a unique canonical inventory from pnpm's recursive dependency tree.
 *
 * @param roots Parsed pnpm list roots.
 * @param modulesDir Installed modules directory.
 *
 * @returns Sorted canonical package records.
 *
 * @throws If the dependency tree is empty, malformed, or contradictory.
 */
const buildInventory = (roots, modulesDir) => {
    if (!Array.isArray(roots) || roots.length === 0) {
        throw new Error('pnpm production list must contain at least one project root');
    }

    const realModulesDir = fs.realpathSync(modulesDir);
    const packagesByKey = new Map();

    const visitDependencies = (dependencies) => {
        if (!dependencies) {
            return;
        }
        if (typeof dependencies !== 'object' || Array.isArray(dependencies)) {
            throw new Error('pnpm production list contains an invalid dependencies object');
        }

        for (const [edgeName, node] of Object.entries(dependencies)) {
            const pkg = readPackage(node, edgeName, realModulesDir);
            const key = `${pkg.name}\0${pkg.version}`;
            const existing = packagesByKey.get(key);
            if (existing && existing.license !== pkg.license) {
                throw new Error(
                    `${pkg.name}@${pkg.version} has conflicting manifest licenses: `
                    + `${existing.license} and ${pkg.license}`,
                );
            }
            packagesByKey.set(key, pkg);
            visitDependencies(node.dependencies);
        }
    };

    roots.forEach((root) => visitDependencies(root?.dependencies));
    const packages = [...packagesByKey.values()];
    if (packages.length === 0) {
        throw new Error('pnpm production dependency closure is empty');
    }

    return packages.sort((left, right) => (
        left.name.localeCompare(right.name)
        || left.version.localeCompare(right.version)
        || left.license.localeCompare(right.license)
    ));
};

try {
    const { lockfilePath, modulesDir } = parseArguments();
    requirePath(lockfilePath, 'file', 'root lockfile');
    requirePath(modulesDir, 'directory', 'modules directory');
    requireMatchingInstalledLockfile(lockfilePath, modulesDir);

    const roots = listProductionDependencies(path.dirname(lockfilePath));
    const packages = buildInventory(roots, modulesDir);
    process.stdout.write(`${JSON.stringify({ schemaVersion: 1, packages }, null, 2)}\n`);
} catch (error) {
    process.stderr.write(`license inventory error: ${error.message}\n`);
    process.exitCode = 1;
}
