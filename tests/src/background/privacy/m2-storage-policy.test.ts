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
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { InstallApi } from '../../../../Extension/src/background/api/install';
import { SettingsApi } from '../../../../Extension/src/background/api/settings';
import { UpdateApi } from '../../../../Extension/src/background/api/update';
import { SettingOption } from '../../../../Extension/src/background/schema';
import {
    ADGUARD_SETTINGS_KEY,
    APP_SCHEMA_VERSION,
    CLIENT_ID_KEY,
} from '../../../../Extension/src/common/constants';
import { defaultSettings } from '../../../../Extension/src/common/settings';
import { mockLocalStorage } from '../../../helpers';

const LEGACY_PRIVACY_KEYS = [
    'telemetry-synthetic-id',
    'ab_test_manager.variants',
    'filters-hit-count',
    'sb-lru-cache',
    'safebrowsing-suspended-from',
    'viewed-notifications',
    'viewed-notification-time',
    'manual-extension-update',
    'auto-update-state-mv3',
    'auto-update-config-mv3',
];

const FILTER_CACHE = {
    filterContent_1: '||example.com^',
    conversionData_1: { convertedCount: 0 },
};

describe('M2 privacy lifecycle policy', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('uses schema 15 for the privacy cleanup migration', () => {
        expect(APP_SCHEMA_VERSION).toBe(15);
    });

    it('does not generate a persistent client id on fresh install', async () => {
        const storage = mockLocalStorage();

        await InstallApi.install({
            clientId: null,
            currentAppVersion: '5.4.3.1',
            previousAppVersion: null,
            currentSchemaVersion: 15,
            previousSchemaVersion: 0,
        });

        expect(await storage.get(CLIENT_ID_KEY)).toStrictEqual({});
    });

    it('cleans privacy state during a schema 14 upgrade and preserves filter caches', async () => {
        const legacyData = Object.fromEntries(LEGACY_PRIVACY_KEYS.map((key) => [key, 'malicious-legacy-value']));
        const storage = mockLocalStorage({
            ...legacyData,
            ...FILTER_CACHE,
            [CLIENT_ID_KEY]: 'legacy-client-id',
            [ADGUARD_SETTINGS_KEY]: {
                ...defaultSettings,
                [SettingOption.AllowAnonymizedUsageData]: true,
                [SettingOption.DisableSafebrowsing]: false,
                [SettingOption.DisableCollectHits]: false,
            },
        });

        await UpdateApi.update({
            clientId: 'legacy-client-id',
            currentAppVersion: '5.4.3.1',
            previousAppVersion: '5.4.2',
            currentSchemaVersion: 15,
            previousSchemaVersion: 14,
        });

        const data = await storage.get(null);
        expect(LEGACY_PRIVACY_KEYS.filter((key) => key in data)).toStrictEqual([]);
        expect(data[CLIENT_ID_KEY]).toBeUndefined();
        expect(data.filterContent_1).toBe(FILTER_CACHE.filterContent_1);
        expect(data.conversionData_1).toStrictEqual(FILTER_CACHE.conversionData_1);
    });

    it('does not restore a malicious legacy opt-in after a service worker restart', async () => {
        mockLocalStorage({
            [ADGUARD_SETTINGS_KEY]: {
                ...defaultSettings,
                [SettingOption.AllowAnonymizedUsageData]: true,
                [SettingOption.DisableSafebrowsing]: false,
                [SettingOption.DisableCollectHits]: false,
            },
        });

        await SettingsApi.init();
        await SettingsApi.init();

        expect(SettingsApi.getSetting(SettingOption.AllowAnonymizedUsageData)).toBe(false);
        expect(SettingsApi.getSetting(SettingOption.DisableSafebrowsing)).toBe(true);
        expect(SettingsApi.getSetting(SettingOption.DisableCollectHits)).toBe(true);
    });
});
