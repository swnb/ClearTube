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

import {
    describe,
    expect,
    it,
} from 'vitest';

import { IMPORT_CONFIGURATION_HOSTNAMES, IMPORT_CONFIGURATION_OUTPUT } from '../../../constants';
import { commonManifest } from '../../../tools/bundle/manifest.common';

describe('common manifest content scripts', () => {
    it('does not emit content scripts without match patterns', () => {
        commonManifest.content_scripts.forEach(({ matches }) => {
            expect(matches.length).toBeGreaterThan(0);
        });
    });

    it('omits the configuration importer when its hostname allowlist is empty', () => {
        expect(IMPORT_CONFIGURATION_HOSTNAMES).toHaveLength(0);

        const importConfigurationScript = `${IMPORT_CONFIGURATION_OUTPUT}.js`;
        const importerIsDeclared = commonManifest.content_scripts.some(({ js }) => (
            js.includes(importConfigurationScript)
        ));

        expect(importerIsDeclared).toBe(false);
    });
});
