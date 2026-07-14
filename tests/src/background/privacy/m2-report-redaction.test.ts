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
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { FiltersApi } from '../../../../Extension/src/background/api/filters';
import { SettingsApi } from '../../../../Extension/src/background/api/settings';
import { pagesApi } from '../../../../Extension/src/background/api/ui/pages';
import { FilterStateStorage } from '../../../../Extension/src/background/storages/filter-state';
import { GroupStateStorage } from '../../../../Extension/src/background/storages/group-state';
import { FilterUpdateService } from '../../../../Extension/src/background/services/filter-update';
import { ForwardFrom } from '../../../../Extension/src/common/forward';

vi.mock('../../../../Extension/src/background/storages/metadata');
vi.mock('../../../../Extension/src/common/user-agent');

describe('M2 diagnostic and report redaction', () => {
    beforeEach(async () => {
        vi.spyOn(FilterStateStorage.prototype, 'getEnabledFilters').mockReturnValue([]);
        vi.spyOn(GroupStateStorage.prototype, 'getEnabledGroups').mockReturnValue([]);
        vi.spyOn(GroupStateStorage.prototype, 'get').mockReturnValue({ enabled: false, touched: false });
        vi.spyOn(FiltersApi, 'getEnabledFilters').mockReturnValue([]);
        vi.spyOn(FilterUpdateService, 'getLastUpdateTimeMs').mockResolvedValue(null);
        await SettingsApi.init();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('does not include a complete page URL in an issue report', async () => {
        const pageUrl = 'https://example.com/private/account?token=top-secret#statement';
        const reportUrl = await pagesApi.getIssueReportUrl(pageUrl, ForwardFrom.Popup);
        const decodedReportUrl = decodeURIComponent(decodeURIComponent(reportUrl));

        expect(decodedReportUrl).not.toContain(pageUrl);
        expect(decodedReportUrl).not.toContain('/private/account');
        expect(decodedReportUrl).not.toContain('top-secret');
    });
});
