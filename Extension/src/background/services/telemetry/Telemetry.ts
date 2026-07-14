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
    type TelemetryActionToScreenMap,
    type TelemetryEventName,
    type TelemetryScreenName,
} from '../../../common/telemetry';

import { TelemetryPageTracker } from './TelemetryPageTracker';

/**
 * Local compatibility facade for the upstream telemetry call sites.
 *
 * ClearTube does not register telemetry listeners, create identifiers, assign
 * experiments, or send requests. The facade remains so UI workflows can call
 * the upstream hooks without carrying privacy-specific branches throughout the
 * application.
 */
export class Telemetry {
    /**
     * Local page tracker used only to keep popup connection bookkeeping stable.
     */
    public static pageTracker: TelemetryPageTracker = new TelemetryPageTracker();

    /**
     * Resets local bookkeeping without registering listeners or sending data.
     */
    public static async init(): Promise<void> {
        this.pageTracker = new TelemetryPageTracker();
    }

    /**
     * Records no page-view data.
     *
     * @param screenName Screen that the upstream caller would have reported.
     * @param pageId Local page identifier.
     */
    public static async sendPageViewEvent(
        screenName: TelemetryScreenName,
        pageId: string,
    ): Promise<void> {
        // eslint-disable-next-line no-void -- Telemetry payloads are intentionally discarded by the privacy boundary.
        void screenName;
        // eslint-disable-next-line no-void -- Telemetry payloads are intentionally discarded by the privacy boundary.
        void pageId;
    }

    /**
     * Records no custom-event data.
     *
     * @param screenName Screen that the upstream caller would have reported.
     * @param eventName Event that the upstream caller would have reported.
     */
    public static async sendCustomEvent<T extends TelemetryEventName>(
        screenName: TelemetryActionToScreenMap[T],
        eventName: T,
    ): Promise<void> {
        // eslint-disable-next-line no-void -- Telemetry payloads are intentionally discarded by the privacy boundary.
        void screenName;
        // eslint-disable-next-line no-void -- Telemetry payloads are intentionally discarded by the privacy boundary.
        void eventName;
    }

    /**
     * Keeps local popup connection state for existing lifecycle callers.
     *
     * @param portName Name of the connected popup port.
     */
    public static handlePopupConnect = (portName: string): void => {
        this.pageTracker.addOpenedPage(portName);
    };

    /**
     * Removes a popup from local connection bookkeeping.
     *
     * @param portName Name of the disconnected popup port.
     */
    public static handlePopupDisconnect = (portName: string): void => {
        this.pageTracker.removeOpenedPage(portName);
    };
}
