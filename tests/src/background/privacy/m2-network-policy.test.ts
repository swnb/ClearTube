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

import { FiltersDownloader } from '@adguard/filters-downloader/browser';
import { TsWebExtension } from '@adguard/tswebextension/mv3';

import { ADGUARD_FILTERS_IDS } from '../../../../constants';
import { CustomFilterLoader } from '../../../../Extension/src/background/api/filters/custom/loader';
import { network } from '../../../../Extension/src/background/api/network';
import { FiltersStoragesAdapter } from '../../../../Extension/src/background/storages/filters-adapter';
import { mockLocalStorage } from '../../../helpers';

const PUBLIC_FILTER_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 16, 17, 18, 19, 20, 21, 22, 23, 224];
const MAX_CUSTOM_SUBSCRIPTION_BYTES = 20 * 1024 * 1024;
const FILTER_BODY = '! Title: Test filter\n||example.com^';

const createResponse = (url: string, body = FILTER_BODY, contentType = 'text/plain'): Response => ({
    status: 200,
    statusText: 'OK',
    url,
    headers: new Headers({ 'Content-Type': contentType }),
    text: async () => body,
}) as Response;

const isRejected = async (promise: Promise<unknown>): Promise<boolean> => {
    try {
        await promise;
        return false;
    } catch {
        return true;
    }
};

describe('M2 automatic filter network policy', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('keeps the approved public filter id set exact', () => {
        expect(ADGUARD_FILTERS_IDS).toStrictEqual(PUBLIC_FILTER_IDS);
    });

    it.skipIf(__IS_MV3__)('ignores a malicious legacy MV2 filter base URL', async () => {
        const storage = mockLocalStorage({
            ag_filters_base_url: 'https://attacker.example/extension',
        });

        await network.init();

        const updateHosts = PUBLIC_FILTER_IDS.map((filterId) => {
            const url = network.getUrlForDownloadFilterRules(filterId, false);
            return new URL(url).hostname;
        });

        expect(new Set(updateHosts)).toStrictEqual(new Set(['filters.adtidy.org']));
        await storage.clear();
    });

    it.skipIf(!__IS_MV3__)('loads a built-in MV3 list without a network download', async () => {
        Object.defineProperty(TsWebExtension, 'syncRuleSetWithIdbByFilterId', {
            configurable: true,
            value: vi.fn().mockResolvedValue(undefined),
        });
        vi.spyOn(FiltersStoragesAdapter, 'getFilterContent').mockResolvedValue(FILTER_BODY);
        const downloadSpy = vi.spyOn(FiltersDownloader, 'downloadWithRaw');

        await network.downloadFilterRules({
            filterUpdateOptions: { filterId: 1, ignorePatches: false },
            useOptimizedFilters: false,
        });

        Reflect.deleteProperty(TsWebExtension, 'syncRuleSetWithIdbByFilterId');
        expect(downloadSpy).not.toHaveBeenCalled();
    });

    it.skipIf(__IS_MV3__).each([
        'https://attacker.example/patch-s-0-1.patch',
        'http://filters.adtidy.org/patch-s-0-1.patch',
    ])('does not fetch an unsafe built-in filter patch: %s', async (diffPath) => {
        mockLocalStorage();
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(diffPath, '', 'text/plain'));
        await network.init();

        const rawFilter = `! Title: Test filter\n! Diff-Path: ${diffPath}\n||example.com^`;
        await network.downloadFilterRules({
            filterUpdateOptions: { filterId: 1, ignorePatches: false },
            forceRemote: true,
            useOptimizedFilters: false,
            rawFilter,
        });

        const requestedUrls = fetchSpy.mock.calls.map(([request]) => new URL(String(request)));
        expect(requestedUrls.every((url) => url.protocol === 'https:'
            && url.origin === 'https://filters.adtidy.org')).toBe(true);
    });
});

describe('M2 explicit custom subscription policy', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        'http://example.com/filter.txt',
        'https://user:password@example.com/filter.txt',
        'https://127.0.0.1/filter.txt',
        'https://10.0.0.1/filter.txt',
        'https://169.254.1.1/filter.txt',
        'https://192.168.1.1/filter.txt',
        'https://[::1]/filter.txt',
        'https://[fc00::1]/filter.txt',
    ])('rejects an unsafe URL before network access: %s', async (url) => {
        const downloadSpy = vi.spyOn(network, 'downloadFilterRulesBySubscriptionUrl').mockResolvedValue({
            filter: FILTER_BODY.split('\n'),
            rawFilter: FILTER_BODY,
        });

        expect(await isRejected(CustomFilterLoader.downloadRulesWithTimeout(url))).toBe(true);
        expect(downloadSpy).not.toHaveBeenCalled();
    });

    it.each([
        'https://other.example/filter.txt',
        'http://filters.example/filter.txt',
    ])('rejects an unsafe redirect target: %s', async (responseUrl) => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(responseUrl));

        expect(await isRejected(CustomFilterLoader.downloadRulesWithTimeout(
            'https://filters.example/filter.txt',
        ))).toBe(true);
    });

    it('rejects unsupported response content types', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(
            'https://filters.example/filter.txt',
            '<html></html>',
            'application/json',
        ));

        expect(await isRejected(CustomFilterLoader.downloadRulesWithTimeout(
            'https://filters.example/filter.txt',
        ))).toBe(true);
    });

    it('rejects responses larger than 20 MiB', async () => {
        const oversizedBody = `!${'a'.repeat(MAX_CUSTOM_SUBSCRIPTION_BYTES)}`;
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(
            'https://filters.example/filter.txt',
            oversizedBody,
        ));

        expect(await isRejected(CustomFilterLoader.downloadRulesWithTimeout(
            'https://filters.example/filter.txt',
        ))).toBe(true);
    });

    it('rejects active include directives', async () => {
        const rawFilter = '!#include child.txt\n||example.com^';
        vi.spyOn(network, 'downloadFilterRulesBySubscriptionUrl').mockResolvedValue({
            filter: rawFilter.split('\n'),
            rawFilter,
        });

        expect(await isRejected(CustomFilterLoader.downloadRulesWithTimeout(
            'https://filters.example/filter.txt',
        ))).toBe(true);
    });
});
