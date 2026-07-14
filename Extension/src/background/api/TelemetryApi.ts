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

import { type TelemetryApiEventData } from '../services/telemetry/types';
import { type SessionStartRequest, type SessionStartResponse } from '../services/telemetry/abtest/types';

/**
 * Compatibility API that deliberately performs no telemetry network requests.
 */
export class TelemetryApi {
    /**
     * Discards an upstream telemetry event.
     *
     * @param data Event payload retained only for source compatibility.
     */
    static async sendEvent(data: TelemetryApiEventData): Promise<void> {
        // eslint-disable-next-line no-void -- The privacy boundary intentionally discards the compatibility payload.
        void data;
    }

    /**
     * Returns an empty experiment assignment without network access.
     *
     * @param data Session payload retained only for source compatibility.
     *
     * @returns Empty experiment assignment.
     */
    static async sendSessionStart(data: SessionStartRequest): Promise<SessionStartResponse> {
        // eslint-disable-next-line no-void -- The privacy boundary intentionally discards the compatibility payload.
        void data;
        return { versions: {} };
    }
}
