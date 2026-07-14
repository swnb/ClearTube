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
    beforeEach,
    describe,
    expect,
    test,
    vi,
} from 'vitest';

import {
    Telemetry,
    TelemetryEventName,
    TelemetryScreenName,
} from '../../../../Extension/src/background/services';

describe('Telemetry local compatibility facade', () => {
    beforeEach(async () => {
        vi.restoreAllMocks();
        await Telemetry.init();
    });

    test('does not send page-view or custom-event requests', async () => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch');

        await Telemetry.sendPageViewEvent(TelemetryScreenName.MainPage, 'page-1');
        await Telemetry.sendCustomEvent(
            TelemetryScreenName.MainPage,
            TelemetryEventName.CheckUpdatesClick,
        );

        expect(fetchSpy).not.toHaveBeenCalled();
    });

    test('keeps popup connection bookkeeping local', () => {
        const connectSpy = vi.spyOn(Telemetry.pageTracker, 'addOpenedPage');
        const disconnectSpy = vi.spyOn(Telemetry.pageTracker, 'removeOpenedPage');

        Telemetry.handlePopupConnect('popup-1');
        Telemetry.handlePopupDisconnect('popup-1');

        expect(connectSpy).toHaveBeenCalledWith('popup-1');
        expect(disconnectSpy).toHaveBeenCalledWith('popup-1');
    });
});

export {};
