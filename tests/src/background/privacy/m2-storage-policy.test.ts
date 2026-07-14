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
    SCHEMA_VERSION_KEY,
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
];

const FILTER_CACHE = {
    filterContent_1: '||example.com^',
    conversionData_1: { convertedCount: 0 },
};
const PRESERVED_FILTER_UPDATE_PERIOD_MS = 24 * 60 * 60 * 1000;
const PRESERVED_LOCAL_UPDATE_STATE = {
    'manual-extension-update': { version: '5.4.4.0' },
    'auto-update-state-mv3': JSON.stringify({ nextVersion: '5.4.4.0' }),
    'auto-update-config-mv3': JSON.stringify({ iconDelayMs: 60_000 }),
};

const expectPrivacySettingsDisabled = (settings: Record<string, unknown>): void => {
    expect(settings[SettingOption.AllowAnonymizedUsageData]).toBe(false);
    expect(settings[SettingOption.DisableSafebrowsing]).toBe(true);
    expect(settings[SettingOption.DisableCollectHits]).toBe(true);
    expect(settings[SettingOption.DisableShowAdguardPromoInfo]).toBe(true);
    expect(settings[SettingOption.DisableShowAppUpdatedNotification]).toBe(true);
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
        const data = await storage.get(null);
        expectPrivacySettingsDisabled(data[ADGUARD_SETTINGS_KEY] as Record<string, unknown>);
    });

    it('cleans schema 14 privacy state while preserving filter data and update cadence', async () => {
        const legacyData = Object.fromEntries(LEGACY_PRIVACY_KEYS.map((key) => [key, 'malicious-legacy-value']));
        const storage = mockLocalStorage({
            ...legacyData,
            ...FILTER_CACHE,
            ...PRESERVED_LOCAL_UPDATE_STATE,
            [CLIENT_ID_KEY]: 'legacy-client-id',
            [ADGUARD_SETTINGS_KEY]: {
                ...defaultSettings,
                [SettingOption.AllowAnonymizedUsageData]: true,
                [SettingOption.DisableSafebrowsing]: false,
                [SettingOption.DisableCollectHits]: false,
                [SettingOption.DisableShowAdguardPromoInfo]: false,
                [SettingOption.DisableShowAppUpdatedNotification]: false,
                [SettingOption.FiltersUpdatePeriod]: PRESERVED_FILTER_UPDATE_PERIOD_MS,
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
        expect(Object.fromEntries(
            Object.keys(PRESERVED_LOCAL_UPDATE_STATE).map((key) => [key, data[key]]),
        )).toStrictEqual(PRESERVED_LOCAL_UPDATE_STATE);
        const settings = data[ADGUARD_SETTINGS_KEY] as Record<string, unknown>;
        expectPrivacySettingsDisabled(settings);
        expect(settings[SettingOption.FiltersUpdatePeriod]).toBe(PRESERVED_FILTER_UPDATE_PERIOD_MS);

        await SettingsApi.init();
        await SettingsApi.init();
        const restartedData = await storage.get(null);
        expect(LEGACY_PRIVACY_KEYS.filter((key) => key in restartedData)).toStrictEqual([]);
        expect(restartedData[CLIENT_ID_KEY]).toBeUndefined();
        expect(restartedData.filterContent_1).toBe(FILTER_CACHE.filterContent_1);
        expect(restartedData.conversionData_1).toStrictEqual(FILTER_CACHE.conversionData_1);
        expect(Object.fromEntries(
            Object.keys(PRESERVED_LOCAL_UPDATE_STATE).map((key) => [key, restartedData[key]]),
        )).toStrictEqual(PRESERVED_LOCAL_UPDATE_STATE);
        expectPrivacySettingsDisabled(restartedData[ADGUARD_SETTINGS_KEY] as Record<string, unknown>);
        expect((restartedData[ADGUARD_SETTINGS_KEY] as Record<string, unknown>)[
            SettingOption.FiltersUpdatePeriod
        ]).toBe(PRESERVED_FILTER_UPDATE_PERIOD_MS);
    });

    it('retries a schema 13 malformed-settings upgrade without stranding privacy state', async () => {
        const privacyKeys = [CLIENT_ID_KEY, ...LEGACY_PRIVACY_KEYS];
        const storage = mockLocalStorage({
            ...Object.fromEntries(privacyKeys.map((key) => [key, 'legacy-value'])),
            [SCHEMA_VERSION_KEY]: 13,
            [ADGUARD_SETTINGS_KEY]: 'malformed-settings',
        });

        await UpdateApi.update({
            clientId: 'legacy-client-id',
            currentAppVersion: '5.4.3.1',
            previousAppVersion: '5.4.2',
            currentSchemaVersion: 15,
            previousSchemaVersion: 13,
        });

        const failedUpgradeData = await storage.get(null);
        expect.soft(privacyKeys.filter((key) => key in failedUpgradeData)).toStrictEqual([]);
        expect.soft(failedUpgradeData[SCHEMA_VERSION_KEY]).toBe(13);

        // A restart retries from the last committed schema. Privacy cleanup is
        // intentionally exercised twice to lock its idempotency.
        await UpdateApi.update({
            clientId: null,
            currentAppVersion: '5.4.3.1',
            previousAppVersion: '5.4.3.1',
            currentSchemaVersion: 15,
            previousSchemaVersion: Number(failedUpgradeData[SCHEMA_VERSION_KEY]),
        });

        const restartedData = await storage.get(null);
        expect(privacyKeys.filter((key) => key in restartedData)).toStrictEqual([]);
        expect(restartedData[SCHEMA_VERSION_KEY]).toBe(15);
        expectPrivacySettingsDisabled(restartedData[ADGUARD_SETTINGS_KEY] as Record<string, unknown>);
    });

    it('does not restore a malicious legacy opt-in after a service worker restart', async () => {
        const storage = mockLocalStorage({
            [ADGUARD_SETTINGS_KEY]: {
                ...defaultSettings,
                [SettingOption.AllowAnonymizedUsageData]: true,
                [SettingOption.DisableSafebrowsing]: false,
                [SettingOption.DisableCollectHits]: false,
                [SettingOption.DisableShowAdguardPromoInfo]: false,
                [SettingOption.DisableShowAppUpdatedNotification]: false,
                [SettingOption.FiltersUpdatePeriod]: PRESERVED_FILTER_UPDATE_PERIOD_MS,
            },
        });

        await SettingsApi.init();
        await SettingsApi.init();

        expect(SettingsApi.getSetting(SettingOption.AllowAnonymizedUsageData)).toBe(false);
        expect(SettingsApi.getSetting(SettingOption.DisableSafebrowsing)).toBe(true);
        expect(SettingsApi.getSetting(SettingOption.DisableCollectHits)).toBe(true);
        expect(SettingsApi.getSetting(SettingOption.DisableShowAdguardPromoInfo)).toBe(true);
        expect(SettingsApi.getSetting(SettingOption.DisableShowAppUpdatedNotification)).toBe(true);
        expect(SettingsApi.getSetting(SettingOption.FiltersUpdatePeriod)).toBe(PRESERVED_FILTER_UPDATE_PERIOD_MS);
        expectPrivacySettingsDisabled(
            (await storage.get(ADGUARD_SETTINGS_KEY))[ADGUARD_SETTINGS_KEY] as Record<string, unknown>,
        );
    });
});
