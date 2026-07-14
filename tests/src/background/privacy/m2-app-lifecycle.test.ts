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

import { type Storage } from 'webextension-polyfill';
import browser from 'webextension-polyfill';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { HitStatsApi, network } from '../../../../Extension/src/background/api';
import { App } from '../../../../Extension/src/background/app';
import { SettingOption } from '../../../../Extension/src/background/schema';
import { SafebrowsingService } from '../../../../Extension/src/background/services/safebrowsing';
import { Telemetry } from '../../../../Extension/src/background/services';
import { PromoNotificationService } from '../../../../Extension/src/background/services/ui/promo-notification';
import {
    ADGUARD_SETTINGS_KEY,
    APP_VERSION_KEY,
    CLIENT_ID_KEY,
    SCHEMA_VERSION_KEY,
    TELEMETRY_SYNTHETIC_ID_KEY,
} from '../../../../Extension/src/common/constants';
import { defaultSettings } from '../../../../Extension/src/common/settings';
import { mockLocalStorage } from '../../../helpers';

vi.mock('../../../../Extension/src/background/engine');
vi.mock('../../../../Extension/src/background/api/ui/icons');
vi.mock('../../../../Extension/src/background/storages/notification');

type ExtensionUpdateServiceLike = {
    init: () => Promise<void>;
    handleExtensionReloadOnUpdate: () => Promise<void>;
};

const extensionUpdateModulePath = [
    '../../../../Extension/src/background/services/extension-update',
    'extension-update-service-mv3',
].join('/');
const ExtensionUpdateService = __IS_MV3__
    ? (await import(extensionUpdateModulePath) as {
        ExtensionUpdateService: ExtensionUpdateServiceLike;
    }).ExtensionUpdateService
    : null;

type HistoryStub = {
    resetHistory: () => void;
    getCalls: () => Array<{ args: unknown[] }>;
};

const PRIVACY_STORAGE_KEYS = [
    CLIENT_ID_KEY,
    TELEMETRY_SYNTHETIC_ID_KEY,
    'ab_test_manager.variants',
    'filters-hit-count',
    'sb-lru-cache',
    'safebrowsing-suspended-from',
    'viewed-notifications',
    'viewed-notification-time',
];

const getHistoryStub = (value: unknown): HistoryStub => value as HistoryStub;

const resetBrowserEffects = (): void => {
    getHistoryStub(browser.runtime.setUninstallURL).resetHistory();
    getHistoryStub(browser.tabs.create).resetHistory();
    getHistoryStub(browser.tabs.update).resetHistory();
    getHistoryStub(chrome.runtime.onUpdateAvailable.addListener).resetHistory();
};

const getNavigationUrls = (): string[] => [
    ...getHistoryStub(browser.tabs.create).getCalls(),
    ...getHistoryStub(browser.tabs.update).getCalls(),
]
    .flatMap(({ args }) => args)
    .flatMap((arg) => {
        if (typeof arg === 'string') {
            return [arg];
        }
        if (arg && typeof arg === 'object' && 'url' in arg && typeof arg.url === 'string') {
            return [arg.url];
        }
        return [];
    });

const expectLocalOrApprovedFilterUrl = (rawUrl: string): void => {
    const url = new URL(rawUrl);
    if (url.protocol === 'chrome-extension:') {
        return;
    }
    expect.soft(__IS_MV3__, `${rawUrl} must only be reachable by the Edge MV2 target`).toBe(false);
    expect.soft(url.protocol, `${rawUrl} must use HTTPS`).toBe('https:');
    expect.soft(url.origin, `${rawUrl} must use the approved filter origin`).toBe('https://filters.adtidy.org');
    expect.soft(
        url.pathname.startsWith('/extension/edge/'),
        `${rawUrl} must stay inside the approved Edge filter path`,
    ).toBe(true);
    expect.soft(url.searchParams.has('cid'), `${rawUrl} must not carry a persistent client id`).toBe(false);
};

const expectPrivacySettingsDisabled = (settings: Record<string, unknown>): void => {
    expect.soft(settings[SettingOption.AllowAnonymizedUsageData]).toBe(false);
    expect.soft(settings[SettingOption.DisableSafebrowsing]).toBe(true);
    expect.soft(settings[SettingOption.DisableCollectHits]).toBe(true);
    expect.soft(settings[SettingOption.DisableShowAdguardPromoInfo]).toBe(true);
    expect.soft(settings[SettingOption.DisableShowAppUpdatedNotification]).toBe(true);
};

const expectLifecyclePrivacyContract = async (
    storage: Storage.StorageArea,
    requestStartIndex: number,
    fetchSpy: ReturnType<typeof vi.spyOn>,
    serviceSpies: {
        telemetry: ReturnType<typeof vi.spyOn>;
        hitStatsInit: ReturnType<typeof vi.spyOn>;
        promo: ReturnType<typeof vi.spyOn>;
        safebrowsing: ReturnType<typeof vi.spyOn>;
        extensionUpdate: ReturnType<typeof vi.spyOn> | null;
        extensionReloadUpdate: ReturnType<typeof vi.spyOn> | null;
    },
): Promise<void> => {
    const data = await storage.get(null);
    expect.soft(PRIVACY_STORAGE_KEYS.filter((key) => key in data)).toStrictEqual([]);
    expectPrivacySettingsDisabled(data[ADGUARD_SETTINGS_KEY] as Record<string, unknown>);

    expect.soft(serviceSpies.telemetry).not.toHaveBeenCalled();
    expect.soft(serviceSpies.hitStatsInit).toHaveBeenCalledTimes(1);
    expect.soft((network as unknown as Record<string, unknown>).sendHitStats).toBeUndefined();
    expect.soft(serviceSpies.promo).not.toHaveBeenCalled();
    const updateListenerCalls = getHistoryStub(chrome.runtime.onUpdateAvailable.addListener).getCalls();
    if (__IS_MV3__) {
        expect.soft(serviceSpies.extensionUpdate).toHaveBeenCalledTimes(1);
        expect.soft(serviceSpies.extensionReloadUpdate).toHaveBeenCalledTimes(1);
        expect.soft(updateListenerCalls).toHaveLength(1);
        expect.soft(typeof updateListenerCalls[0]?.args[0]).toBe('function');
    } else {
        expect.soft(serviceSpies.extensionUpdate).toBeNull();
        expect.soft(serviceSpies.extensionReloadUpdate).toBeNull();
        expect.soft(updateListenerCalls).toHaveLength(0);
        expect.soft(serviceSpies.safebrowsing).not.toHaveBeenCalled();
    }

    const uninstallCalls = getHistoryStub(browser.runtime.setUninstallURL).getCalls();
    expect.soft(uninstallCalls).toHaveLength(1);
    expect.soft(uninstallCalls.map(({ args }) => args)).toStrictEqual([['']]);
    getNavigationUrls().forEach(expectLocalOrApprovedFilterUrl);

    const fetchUrls = fetchSpy.mock.calls.map((call: Parameters<typeof fetch>) => String(call[0]));
    const fakeServer = (globalThis as unknown as { sinonFakeServer: sinon.SinonFakeServer }).sinonFakeServer;
    const xhrUrls = fakeServer.requests
        .slice(requestStartIndex)
        .map((request) => request.url);
    const requestUrls = [...fetchUrls, ...xhrUrls];
    expect.soft(requestUrls.filter((rawUrl) => {
        try {
            return new URL(rawUrl).hostname === 'chrome.adtidy.org';
        } catch {
            return false;
        }
    })).toStrictEqual([]);
    requestUrls.forEach(expectLocalOrApprovedFilterUrl);
};

const runAppInit = async (storage: Storage.StorageArea) => {
    resetBrowserEffects();
    const fakeServer = (globalThis as unknown as { sinonFakeServer: sinon.SinonFakeServer }).sinonFakeServer;
    const requestStartIndex = fakeServer.requests.length;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const serviceSpies = {
        telemetry: vi.spyOn(Telemetry, 'init'),
        hitStatsInit: vi.spyOn(HitStatsApi, 'init'),
        promo: vi.spyOn(PromoNotificationService, 'init'),
        safebrowsing: vi.spyOn(SafebrowsingService, 'init'),
        extensionUpdate: ExtensionUpdateService ? vi.spyOn(ExtensionUpdateService, 'init') : null,
        extensionReloadUpdate: ExtensionUpdateService
            ? vi.spyOn(ExtensionUpdateService, 'handleExtensionReloadOnUpdate')
            : null,
    };

    await App.init();
    await expectLifecyclePrivacyContract(storage, requestStartIndex, fetchSpy, serviceSpies);
};

describe('M2 real App.init privacy lifecycle', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        resetBrowserEffects();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('keeps a fresh install local and identifier-free', async () => {
        const storage = mockLocalStorage();

        await runAppInit(storage);
    });

    it('applies the schema 14 privacy cleanup through the real upgrade lifecycle', async () => {
        const legacyPrivacyData = Object.fromEntries(PRIVACY_STORAGE_KEYS.map((key) => [key, 'legacy-value']));
        const storage = mockLocalStorage({
            ...legacyPrivacyData,
            [APP_VERSION_KEY]: '5.4.2',
            [SCHEMA_VERSION_KEY]: 14,
            [ADGUARD_SETTINGS_KEY]: {
                ...defaultSettings,
                [SettingOption.AllowAnonymizedUsageData]: true,
                [SettingOption.DisableSafebrowsing]: false,
                [SettingOption.DisableCollectHits]: false,
                [SettingOption.DisableShowAdguardPromoInfo]: false,
                [SettingOption.DisableShowAppUpdatedNotification]: false,
            },
        });

        await runAppInit(storage);
    });

    it('does not recreate privacy state after a background restart', async () => {
        const storage = mockLocalStorage({
            [APP_VERSION_KEY]: '0.0.0',
            [SCHEMA_VERSION_KEY]: 15,
            [ADGUARD_SETTINGS_KEY]: {
                ...defaultSettings,
                [SettingOption.AllowAnonymizedUsageData]: false,
                [SettingOption.DisableSafebrowsing]: true,
                [SettingOption.DisableCollectHits]: true,
                [SettingOption.DisableShowAdguardPromoInfo]: true,
                [SettingOption.DisableShowAppUpdatedNotification]: true,
            },
        });

        await runAppInit(storage);
        vi.restoreAllMocks();
        await runAppInit(storage);
    });
});
