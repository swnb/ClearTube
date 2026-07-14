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
import { AntiBannerFiltersId, CUSTOM_FILTERS_START_ID } from '../../../common/constants';
import { logger } from '../../../common/logger';
import { hitStatsStorageDataValidator } from '../../schema';
import { hitStatsStorage } from '../../storages';
import { getZodErrorMessage } from '../../../common/error';

/**
 * This API is used to store and track ad filters usage stats.
 * It is used if user has enabled "Send statistics for ad filters usage" option.
 * More info about ad filters stats: http://adguard.com/en/filter-rules-statistics.html.
 */
export class HitStatsApi {
    /**
     * Init hit stats storage.
     */
    public static async init(): Promise<void> {
        try {
            const storageData = await hitStatsStorage.read();
            if (typeof storageData === 'string') {
                const data = hitStatsStorageDataValidator.parse(JSON.parse(storageData));
                hitStatsStorage.setCache(data);
            } else {
                hitStatsStorage.setCache({});
            }
        } catch (e) {
            logger.error(`[ext.HitStatsApi.init]: cannot parse data from "${hitStatsStorage.key}" storage, set default states. Origin error:`, getZodErrorMessage(e));
            hitStatsStorage.setCache({});
        }
    }

    /**
     * Add 1 rule hit to stats.
     *
     * @param filterId Filter id.
     * @param ruleIndex Rule index.
     */
    public static addRuleHit(
        filterId: number,
        ruleIndex: number,
    ): void {
        // We collect hit stats only for own predefined filter lists
        if (!HitStatsApi.shouldCollectHitStats(filterId)) {
            return;
        }

        hitStatsStorage.addRuleHitToCache(filterId, ruleIndex);
    }

    /**
     * Cleanup stats.
     *
     * @returns Promise, resolved when storage is cleaned.
     */
    public static async cleanup(): Promise<void> {
        hitStatsStorage.setCache({});
    }

    /**
     * Checks if hit stats should be collected.
     *
     * We collect statistics only for own predefined filter lists.
     *
     * @param filterId Filter list id.
     *
     * @returns True, if hit stats should be collected.
     */
    private static shouldCollectHitStats(filterId: number): boolean {
        return filterId < CUSTOM_FILTERS_START_ID
            && filterId !== AntiBannerFiltersId.UserFilterId
            && filterId !== AntiBannerFiltersId.AllowlistFilterId
            && filterId !== AntiBannerFiltersId.StealthModeFilterId;
    }
}
