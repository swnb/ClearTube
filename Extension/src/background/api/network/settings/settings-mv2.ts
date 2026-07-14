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
import { NetworkSettingsCommon } from './settings-common';

/**
 * NetworkSettings contains a bunch of url's which are using by extension.
 */
export class NetworkSettings extends NetworkSettingsCommon {
    /**
     * Returns the audited filter origin. Runtime storage must not be able to
     * redirect built-in updates to an arbitrary host.
     *
     * @returns The fixed filter base URL.
     */
    protected override async getFilterRulesBaseUrl(): Promise<string> {
        return this.DEFAULT_FILTER_RULES_BASE_URL;
    }

    /**
     * @inheritdoc
     */
    override get filtersUrl(): string {
        return `${this.filtersRulesBaseUrl}/edge`;
    }
}
