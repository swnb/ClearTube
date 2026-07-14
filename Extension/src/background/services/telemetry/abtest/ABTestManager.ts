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
    type ExperimentSlot,
    type SessionStartResponse,
    type VariantCache,
} from './types';

/**
 * Stable no-experiment policy used by ClearTube.
 *
 * Variant assignments are neither requested nor restored from legacy storage.
 * The methods remain as compatibility hooks for upstream modules and tests.
 */
export class ABTestManager {
    /**
     * Returns no experiments to request.
     *
     * @returns Empty request map.
     */
    public static async getTestsPayload(): Promise<Partial<Record<ExperimentSlot, string>>> {
        return {};
    }

    /**
     * Ignores any legacy experiment response.
     *
     * @param response Assignment response retained for source compatibility.
     */
    public static async processResponse(response: SessionStartResponse): Promise<void> {
        // eslint-disable-next-line no-void -- Experiment responses are intentionally discarded by the privacy boundary.
        void response;
    }

    /**
     * Returns no active variants.
     *
     * @returns Empty variant map.
     */
    public static async getVariantsForProps(): Promise<VariantCache> {
        return {};
    }

    /**
     * Reports every experiment variant as inactive.
     *
     * @param versionName Variant name retained for source compatibility.
     *
     * @returns Always false.
     */
    public static async hasVariant(versionName: string): Promise<boolean> {
        // eslint-disable-next-line no-void -- Variant names are intentionally ignored because experiments are disabled.
        void versionName;
        return false;
    }

    /**
     * Compatibility no-op because no variant cache exists.
     */
    public static resetCache(): void {}
}
