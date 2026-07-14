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
    it,
    expect,
    vi,
    beforeEach,
    afterEach,
} from 'vitest';

import { FilterUpdateApi } from '../../../../../Extension/src/background/api/filters/update/update-mv3';
import {
    ManualUpdateHandler,
} from '../../../../../Extension/src/background/services/extension-update/manual-update-handler-mv3';
import {
    AutoUpdateStateManager,
} from '../../../../../Extension/src/background/services/extension-update/auto-update-state-manager-mv3';

// Mock FilterUpdateApi
vi.mock(
    '../../../../../Extension/src/background/api/filters/update/update-mv3',
    () => ({
        FilterUpdateApi: {
            updateCustomFilters: vi.fn(),
        },
    }),
);

// Mock sleepIfNecessary to avoid real delays in tests
vi.mock(
    '../../../../../Extension/src/common/sleep-utils',
    () => ({
        sleepIfNecessary: vi.fn(),
    }),
);

// Mock getRunInfo
vi.mock(
    '../../../../../Extension/src/background/utils/run-info',
    () => ({
        getRunInfo: vi.fn().mockResolvedValue({ currentAppVersion: '5.2.0.1' }),
    }),
);

// Mock browserStorage
vi.mock(
    '../../../../../Extension/src/background/storages',
    () => ({
        browserStorage: {
            set: vi.fn().mockResolvedValue(undefined),
            remove: vi.fn().mockResolvedValue(undefined),
        },
    }),
);

// Mock ContentScriptInjector
vi.mock(
    '../../../../../Extension/src/background/content-script-injector',
    () => ({
        ContentScriptInjector: {
            setUpdateFlag: vi.fn().mockResolvedValue(undefined),
        },
    }),
);

// Mock chrome.runtime.requestUpdateCheck and chrome.runtime.reload
const mockRequestUpdateCheck = vi.fn();
const mockReload = vi.fn();
const globalChrome = (global as Record<string, unknown>).chrome;
if (globalChrome && typeof globalChrome === 'object') {
    const runtime = (globalChrome as Record<string, unknown>).runtime;
    if (runtime && typeof runtime === 'object') {
        Object.defineProperty(runtime, 'requestUpdateCheck', {
            value: mockRequestUpdateCheck,
            writable: true,
            configurable: true,
        });
        Object.defineProperty(runtime, 'reload', {
            value: mockReload,
            writable: true,
            configurable: true,
        });
    }
}

describe('ManualUpdateHandler', () => {
    let handler: ManualUpdateHandler;
    let stateManager: AutoUpdateStateManager;
    const onUpdateCheckStart = vi.fn();
    const onUpdateCheckComplete = vi.fn();
    const onUpdateApplyStart = vi.fn();
    const onUpdateApplyFailed = vi.fn();

    beforeEach(async () => {
        vi.clearAllMocks();
        mockRequestUpdateCheck.mockResolvedValue({ status: 'no_update' });
        vi.mocked(FilterUpdateApi.updateCustomFilters).mockResolvedValue(undefined);

        stateManager = new AutoUpdateStateManager();
        await stateManager.init();

        handler = new ManualUpdateHandler({
            stateManager,
            onUpdateCheckStart,
            onUpdateCheckComplete,
            onUpdateApplyStart,
            onUpdateApplyFailed,
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe.skipIf(!__IS_MV3__)('check() — browser-native update check', () => {
        it('waits for the browser update event when a newer version is available', async () => {
            mockRequestUpdateCheck.mockResolvedValue({
                status: 'update_available',
                version: '5.3.0.18',
            });

            await handler.check();

            expect(mockRequestUpdateCheck).toHaveBeenCalledTimes(1);
            expect(FilterUpdateApi.updateCustomFilters).not.toHaveBeenCalled();
            expect(onUpdateCheckComplete).not.toHaveBeenCalled();
        });

        it('updates custom filters when the browser reports no extension update', async () => {
            mockRequestUpdateCheck.mockResolvedValue({ status: 'no_update' });

            await handler.check();

            expect(mockRequestUpdateCheck).toHaveBeenCalledTimes(1);
            expect(FilterUpdateApi.updateCustomFilters).toHaveBeenCalledTimes(1);
            expect(onUpdateCheckComplete).toHaveBeenCalledWith(false);
        });

        it('completes locally when the browser update check fails', async () => {
            mockRequestUpdateCheck.mockRejectedValue(new Error('Browser update check failed'));

            await handler.check();

            expect(mockRequestUpdateCheck).toHaveBeenCalledTimes(1);
            expect(FilterUpdateApi.updateCustomFilters).toHaveBeenCalledTimes(1);
            expect(onUpdateCheckComplete).toHaveBeenCalledWith(false);
        });
    });

    describe.skipIf(!__IS_MV3__)('check() — custom filters update when no extension update', () => {
        it('calls updateCustomFilters when no extension update is found', async () => {
            vi.spyOn(FilterUpdateApi, 'updateCustomFilters').mockResolvedValue(undefined);
            mockRequestUpdateCheck.mockResolvedValue({ status: 'no_update' });

            await handler.check();

            expect(FilterUpdateApi.updateCustomFilters).toHaveBeenCalledTimes(1);
            expect(onUpdateCheckComplete).toHaveBeenCalledWith(false);
        });

        it('still completes check when updateCustomFilters fails', async () => {
            vi.spyOn(FilterUpdateApi, 'updateCustomFilters').mockRejectedValue(new Error('network'));
            mockRequestUpdateCheck.mockResolvedValue({ status: 'no_update' });

            await handler.check();

            expect(onUpdateCheckComplete).toHaveBeenCalledWith(false);
        });
    });

    describe('onUpdateAvailable()', () => {
        it('saves state and notifies completion without a backend call', async () => {
            const saveSpy = vi.spyOn(stateManager, 'save');

            await handler.onUpdateAvailable();

            expect(saveSpy).toHaveBeenCalledTimes(1);
            expect(onUpdateCheckComplete).toHaveBeenCalledWith(true);
        });
    });
});
