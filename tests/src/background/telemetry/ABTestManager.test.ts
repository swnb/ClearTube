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
    vi,
} from 'vitest';

import { ABTestManager } from '../../../../Extension/src/background/services/telemetry/abtest/ABTestManager';
import { browserStorage } from '../../../../Extension/src/background/storages';

describe('A/B experiment policy', () => {
    it('never loads, stores, requests, or activates a variant', async () => {
        const getSpy = vi.spyOn(browserStorage, 'get');
        const setSpy = vi.spyOn(browserStorage, 'set');

        expect(await ABTestManager.getTestsPayload()).toStrictEqual({});
        expect(await ABTestManager.getVariantsForProps()).toStrictEqual({});
        expect(await ABTestManager.hasVariant('legacy-variant')).toBe(false);
        await ABTestManager.processResponse({
            versions: {
                experiment_1: {
                    experiment_name: 'legacy-experiment',
                    version_name: 'legacy-variant',
                },
            },
        });

        expect(getSpy).not.toHaveBeenCalled();
        expect(setSpy).not.toHaveBeenCalled();
    });
});
