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

import { HitStatsApi } from '../../../../../Extension/src/background/api/filters/hit-stats';
import { type FilterVersionData } from '../../../../../Extension/src/background/schema';
import {
    AntiBannerFiltersId,
    CUSTOM_FILTERS_START_ID,
    HIT_STATISTIC_KEY,
} from '../../../../../Extension/src/common/constants';
import { filterVersionStorage, hitStatsStorage } from '../../../../../Extension/src/background/storages';
import { mockLocalStorage } from '../../../../helpers';

describe('Hit Stats local-only API', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('keeps supported hit counters in memory without storage or upload', async () => {
        const storage = mockLocalStorage();
        const version: FilterVersionData = {
            version: '1',
            expires: Date.now() + 1_000,
            lastScheduledCheckTime: Date.now(),
            lastUpdateTime: Date.now(),
            lastCheckTime: Date.now(),
        };
        vi.spyOn(filterVersionStorage, 'get').mockReturnValue(version);

        await HitStatsApi.init();
        HitStatsApi.addRuleHit(AntiBannerFiltersId.EnglishFilterId, 4);

        expect(hitStatsStorage.getData()).toStrictEqual({
            stats: {
                filters: {
                    [AntiBannerFiltersId.EnglishFilterId]: { 4: 1 },
                },
            },
            versions: {
                [AntiBannerFiltersId.EnglishFilterId]: '1',
            },
            totalHits: 1,
        });
        expect(await storage.get(HIT_STATISTIC_KEY)).toStrictEqual({});
    });

    it.each([
        AntiBannerFiltersId.UserFilterId,
        AntiBannerFiltersId.AllowlistFilterId,
        AntiBannerFiltersId.StealthModeFilterId,
        CUSTOM_FILTERS_START_ID + 1,
    ])('ignores unsupported filter %s', async (filterId) => {
        mockLocalStorage();
        await HitStatsApi.init();

        HitStatsApi.addRuleHit(filterId, 1);

        expect(hitStatsStorage.getData()).toStrictEqual({});
    });

    it('clears only the in-memory counters', async () => {
        const storage = mockLocalStorage({ [HIT_STATISTIC_KEY]: 'legacy' });
        hitStatsStorage.setCache({ totalHits: 3 });

        await HitStatsApi.cleanup();

        expect(hitStatsStorage.getData()).toStrictEqual({});
        expect(await storage.get(HIT_STATISTIC_KEY)).toStrictEqual({ [HIT_STATISTIC_KEY]: 'legacy' });
    });
});
