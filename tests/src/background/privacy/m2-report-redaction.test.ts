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
import browser from 'webextension-polyfill';

import { FiltersApi } from '../../../../Extension/src/background/api/filters';
import { CustomFilterApi } from '../../../../Extension/src/background/api/filters/custom';
import { SettingsApi } from '../../../../Extension/src/background/api/settings';
import { configurationExportApi } from '../../../../Extension/src/background/api/settings/configuration-export';
import { pagesApi } from '../../../../Extension/src/background/api/ui/pages';
import { PagesApiCommon } from '../../../../Extension/src/background/api/ui/pages/pages-common';
import { FilterStateStorage } from '../../../../Extension/src/background/storages/filter-state';
import { GroupStateStorage } from '../../../../Extension/src/background/storages/group-state';
import { FilterUpdateService } from '../../../../Extension/src/background/services/filter-update';
import { ForwardFrom } from '../../../../Extension/src/common/forward';

vi.mock('../../../../Extension/src/background/storages/metadata');
vi.mock('../../../../Extension/src/common/user-agent');

const SENSITIVE_PAGE_URL = 'https://example.com/private/account?token=top-secret#statement';
const SENSITIVE_PAGE_BODY = 'private-page-body-sentinel';
const SENSITIVE_USER_RULE = '||private-rule.example^';
const SENSITIVE_CUSTOM_FILTER_URL = 'https://user:password@private.example/filter.txt?token=subscription-secret';
const SENSITIVE_HIT_DETAIL = 'private-hit-detail-sentinel';
const SENSITIVE_FILTER_TITLE = 'private-filter-title-sentinel';

const SENSITIVE_VALUES = [
    SENSITIVE_PAGE_URL,
    '/private/account',
    'top-secret',
    'statement',
    SENSITIVE_PAGE_BODY,
    SENSITIVE_USER_RULE,
    SENSITIVE_CUSTOM_FILTER_URL,
    'subscription-secret',
    SENSITIVE_HIT_DETAIL,
];

const expectNoSensitiveValues = (value: string): void => {
    const decoded = decodeURIComponent(decodeURIComponent(value));
    SENSITIVE_VALUES.forEach((sensitiveValue) => {
        expect.soft(decoded).not.toContain(sensitiveValue);
    });
};

const mockEnabledSensitiveCustomFilter = (): void => {
    vi.spyOn(GroupStateStorage.prototype, 'get').mockReturnValue({ enabled: true, touched: true });
    vi.spyOn(CustomFilterApi, 'getFiltersData').mockReturnValue([{
        title: SENSITIVE_FILTER_TITLE,
        customUrl: SENSITIVE_CUSTOM_FILTER_URL,
        enabled: true,
        pageBody: SENSITIVE_PAGE_BODY,
        userRules: [SENSITIVE_USER_RULE],
        hitDetails: SENSITIVE_HIT_DETAIL,
    }] as ReturnType<typeof CustomFilterApi.getFiltersData>);
};

describe('M2 diagnostic and report redaction', () => {
    beforeEach(async () => {
        vi.spyOn(FilterStateStorage.prototype, 'getEnabledFilters').mockReturnValue([]);
        vi.spyOn(FilterStateStorage.prototype, 'get').mockReturnValue(undefined);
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
        const reportUrl = await pagesApi.getIssueReportUrl(SENSITIVE_PAGE_URL, ForwardFrom.Popup);

        expectNoSensitiveValues(reportUrl);
        const params = new URL(reportUrl).searchParams;
        expect(params.has('url')).toBe(false);
        expect(params.has('body')).toBe(false);
        expect(params.has('content')).toBe(false);
        expect(params.has('rules')).toBe(false);
        expect(params.has('hit_details')).toBe(false);
    });

    it('omits custom subscription data from issue reports', async () => {
        mockEnabledSensitiveCustomFilter();

        const reportUrl = await pagesApi.getIssueReportUrl(SENSITIVE_PAGE_URL, ForwardFrom.Popup);

        expectNoSensitiveValues(reportUrl);
        expect(new URL(reportUrl).searchParams.has('custom_filters')).toBe(false);
    });

    it('omits custom subscriptions, rules, body, and hit details from shared settings', () => {
        mockEnabledSensitiveCustomFilter();

        const shareParams = configurationExportApi.collectShareParams();
        const serializedParams = JSON.stringify(shareParams);

        expectNoSensitiveValues(serializedParams);
        expect(shareParams).not.toHaveProperty('custom_filters');
        expect(shareParams).not.toHaveProperty('user_rules');
        expect(shareParams).not.toHaveProperty('body');
        expect(shareParams).not.toHaveProperty('hit_details');
    });

    it('opens a site report with the hostname only', async () => {
        const createTabSpy = vi.spyOn(browser.tabs, 'create').mockResolvedValue({} as browser.Tabs.Tab);

        await PagesApiCommon.openSiteReportPage(SENSITIVE_PAGE_URL, ForwardFrom.Popup);

        expect(createTabSpy).toHaveBeenCalledTimes(1);
        const [{ url }] = createTabSpy.mock.calls[0]!;
        expect(typeof url).toBe('string');
        expectNoSensitiveValues(String(url));
        const reportParams = new URL(String(url)).searchParams;
        expect(reportParams.get('domain')).toBe('example.com');
        expect(reportParams.has('url')).toBe(false);
    });
});
