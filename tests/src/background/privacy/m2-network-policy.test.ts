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

import { readFileSync } from 'node:fs';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { FiltersDownloader } from '@adguard/filters-downloader/browser';

import { ADGUARD_FILTERS_IDS } from '../../../../constants';
import { CustomFilterLoader } from '../../../../Extension/src/background/api/filters/custom/loader';
import { network } from '../../../../Extension/src/background/api/network';
import { appContext, AppContextKey } from '../../../../Extension/src/background/storages';
import { FiltersStoragesAdapter } from '../../../../Extension/src/background/storages/filters-adapter';
import { UserAgent } from '../../../../Extension/src/common/user-agent';
import { filterTextWithMetadataFixture, mockLocalStorage } from '../../../helpers';

const mockSyncRuleSetWithIdbByFilterId = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock('@adguard/tswebextension/mv3', async () => ({
    ...(await vi.importActual('@adguard/tswebextension/mv3')),
    TsWebExtension: class extends (
        await import('../../../helpers/mocks/tswebextensionMv3')
    ).MockedTsWebExtensionMV3 {
        static syncRuleSetWithIdbByFilterId = mockSyncRuleSetWithIdbByFilterId;
    },
}));

const PUBLIC_FILTER_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 16, 17, 18, 19, 20, 21, 22, 23, 224];
const MAX_CUSTOM_SUBSCRIPTION_BYTES = 20 * 1024 * 1024;
const FILTER_BODY = '! Title: Test filter\n||example.com^';
const EDGE_FILTER_ORIGIN = 'https://filters.adtidy.org';
const EDGE_FILTER_BASE_PATH = '/extension/edge';

type EdgePatchFixture = {
    diffPath: string;
    filterId: number;
    filterVariant: string;
    patchUrl: URL;
    useOptimizedFilters: boolean;
};

const readEdgePatchFixture = (
    filterPath: string,
    filterId: number,
    useOptimizedFilters: boolean,
): EdgePatchFixture => {
    const rawFilter = readFileSync(filterPath, 'utf8');
    const diffPathMatch = rawFilter.match(/^! Diff-Path:\s*([^\r\n]+)$/m);
    if (!diffPathMatch) {
        throw new Error(`${filterPath} must contain a Diff-Path header`);
    }

    const filterVariant = `${filterId}${useOptimizedFilters ? '_optimized' : ''}`;
    const filterUrl = `${EDGE_FILTER_ORIGIN}${EDGE_FILTER_BASE_PATH}/filters/${filterVariant}.txt`;
    const diffPath = diffPathMatch[1]!.trim();

    return {
        diffPath,
        filterId,
        filterVariant,
        patchUrl: new URL(diffPath, filterUrl),
        useOptimizedFilters,
    };
};

const EDGE_PATCH_FIXTURES = [
    // Edge publishes the optimized filter 1 payload as filter_mobile_1.txt;
    // these checked-in headers are the source of truth for patch naming.
    readEdgePatchFixture('Extension/filters/edge/filter_1.txt', 1, false),
    readEdgePatchFixture('Extension/filters/edge/filter_mobile_1.txt', 1, true),
];

const createResponse = (url: string, body = FILTER_BODY, contentType = 'text/plain'): Response => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    url,
    headers: new Headers({ 'Content-Type': contentType }),
    text: async () => body,
}) as Response;

const expectRejected = async (promise: Promise<unknown>): Promise<void> => {
    let rejected = false;
    try {
        await promise;
    } catch {
        rejected = true;
    }
    expect(rejected).toBe(true);
};

const expectExactRequestPolicy = (
    url: URL,
    expectedPath: string,
    allowedQueryKeys: string[] = [],
): void => {
    expect(url.protocol).toBe('https:');
    expect(url.origin).toBe(EDGE_FILTER_ORIGIN);
    expect(url.pathname).toBe(expectedPath);
    expect([...url.searchParams.keys()].sort()).toStrictEqual([...allowedQueryKeys].sort());
    expect(url.searchParams.has('cid')).toBe(false);
};

const expectExactPatchRequestPolicy = (
    url: URL,
    fixture: EdgePatchFixture,
): void => {
    expectExactRequestPolicy(url, fixture.patchUrl.pathname);
    expect(url.pathname).toMatch(new RegExp(
        `^${EDGE_FILTER_BASE_PATH}/patches/${fixture.filterVariant}/${fixture.filterVariant}-s-\\d+-\\d+\\.patch$`,
    ));
    expect(url.search).toBe('');
    expect(url.hash).toBe('');
};

describe('M2 automatic filter network policy', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        mockSyncRuleSetWithIdbByFilterId.mockClear();
    });

    it('keeps the approved public filter id set exact', () => {
        expect(ADGUARD_FILTERS_IDS).toStrictEqual(PUBLIC_FILTER_IDS);
    });

    it.skipIf(__IS_MV3__)('ignores a malicious legacy base URL and builds every approved Edge URL', async () => {
        mockLocalStorage({
            ag_filters_base_url: 'https://attacker.example/extension',
        });
        vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
        await network.init();

        for (const filterId of PUBLIC_FILTER_IDS) {
            const regular = new URL(network.getUrlForDownloadFilterRules(filterId, false));
            const optimized = new URL(network.getUrlForDownloadFilterRules(filterId, true));
            expectExactRequestPolicy(regular, `${EDGE_FILTER_BASE_PATH}/filters/${filterId}.txt`);
            expectExactRequestPolicy(optimized, `${EDGE_FILTER_BASE_PATH}/filters/${filterId}_optimized.txt`);
        }
    });

    it.skipIf(__IS_MV3__)('requests Edge metadata and i18n with an exact GET query allowlist', async () => {
        mockLocalStorage();
        vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
        appContext.set(AppContextKey.ClientId, 'must-not-leave-the-device');
        await network.init();

        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
            const url = String(input);
            const body = url.includes('filters_i18n.js')
                ? JSON.stringify({ filters: {}, groups: {}, tags: {} })
                : JSON.stringify({ filters: [], groups: [], tags: [] });
            return createResponse(url, body, 'application/json');
        });

        await network.downloadMetadataFromBackend();
        await network.downloadI18nMetadataFromBackend();

        expect(fetchSpy).toHaveBeenCalledTimes(2);
        const requests = fetchSpy.mock.calls.map(([input, init]) => ({
            url: new URL(String(input)),
            method: init?.method ?? 'GET',
        }));
        expect(requests.map(({ method }) => method)).toStrictEqual(['GET', 'GET']);
        expectExactRequestPolicy(
            requests[0]!.url,
            `${EDGE_FILTER_BASE_PATH}/filters.js`,
            ['v', 'lang', 'id'],
        );
        expectExactRequestPolicy(
            requests[1]!.url,
            `${EDGE_FILTER_BASE_PATH}/filters_i18n.js`,
            ['v', 'lang', 'id'],
        );
    });

    it.skipIf(__IS_MV3__)('passes every approved Edge rules and optimized URL to the downloader', async () => {
        mockLocalStorage();
        vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
        await network.init();
        const downloadSpy = vi.spyOn(FiltersDownloader, 'downloadWithRaw').mockResolvedValue({
            filter: FILTER_BODY.split('\n'),
            rawFilter: FILTER_BODY,
        });

        for (const filterId of PUBLIC_FILTER_IDS) {
            await network.downloadFilterRules({
                filterUpdateOptions: { filterId, ignorePatches: true },
                forceRemote: true,
                useOptimizedFilters: false,
            });
            await network.downloadFilterRules({
                filterUpdateOptions: { filterId, ignorePatches: true },
                forceRemote: true,
                useOptimizedFilters: true,
            });
        }

        expect(downloadSpy).toHaveBeenCalledTimes(PUBLIC_FILTER_IDS.length * 2);
        const requestedUrls = downloadSpy.mock.calls.map(([url]) => new URL(url));
        for (const filterId of PUBLIC_FILTER_IDS) {
            expect(requestedUrls.map((url) => url.toString())).toContain(
                `${EDGE_FILTER_ORIGIN}${EDGE_FILTER_BASE_PATH}/filters/${filterId}.txt`,
            );
            expect(requestedUrls.map((url) => url.toString())).toContain(
                `${EDGE_FILTER_ORIGIN}${EDGE_FILTER_BASE_PATH}/filters/${filterId}_optimized.txt`,
            );
        }
        requestedUrls.forEach((url) => expectExactRequestPolicy(url, url.pathname));
    });

    it.skipIf(__IS_MV3__)(
        'resolves checked-in regular and optimized Edge Diff-Path headers to same-variant patches',
        async () => {
            mockLocalStorage();
            vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
            await network.init();
            const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (
                createResponse(String(input), '', 'text/plain')
            ));

            for (const fixture of EDGE_PATCH_FIXTURES) {
                const rawFilter = `! Diff-Path: ${fixture.diffPath}\n${FILTER_BODY}`;

                await network.downloadFilterRules({
                    filterUpdateOptions: { filterId: fixture.filterId, ignorePatches: false },
                    forceRemote: true,
                    useOptimizedFilters: fixture.useOptimizedFilters,
                    rawFilter,
                });
            }

            const requests = fetchSpy.mock.calls
                .map(([input, init]) => ({
                    url: new URL(String(input)),
                    method: init?.method ?? 'GET',
                    body: init?.body,
                }));
            const patchRequests = requests
                .filter(({ url }) => url.pathname.includes('/patches/'));
            const headRequests = requests
                .filter(({ method }) => method === 'HEAD');
            expect(patchRequests).toHaveLength(EDGE_PATCH_FIXTURES.length);
            expect(headRequests).toHaveLength(EDGE_PATCH_FIXTURES.length);
            patchRequests.forEach(({ method }) => expect(method).toBe('GET'));
            EDGE_PATCH_FIXTURES.forEach((fixture, index) => {
                expectExactPatchRequestPolicy(patchRequests[index]!.url, fixture);
                expectExactRequestPolicy(
                    headRequests[index]!.url,
                    `${EDGE_FILTER_BASE_PATH}/filters/${fixture.filterVariant}.txt`,
                );
                expect(headRequests[index]!.body).toBeUndefined();
            });
        },
    );

    const [regularPatch, optimizedPatch] = EDGE_PATCH_FIXTURES;
    const regularPatchName = regularPatch!.patchUrl.pathname.split('/').at(-1)!;
    const optimizedPatchName = optimizedPatch!.patchUrl.pathname.split('/').at(-1)!;
    it.skipIf(__IS_MV3__).each([
        [`https://attacker.example${regularPatch!.patchUrl.pathname}`, false],
        [`http://filters.adtidy.org${regularPatch!.patchUrl.pathname}`, false],
        [`../patches/2/${regularPatchName}`, false],
        [`../patches/1/${regularPatchName.replace(/^1-/, '2-')}`, false],
        [`../patches/1_optimized/${regularPatchName}`, true],
        [`../patches/1/${optimizedPatchName}`, false],
        [`../patches/1/../../escape/${regularPatchName}`, false],
        [`${regularPatch!.diffPath}?cache=unknown`, false],
    ] as const)(
        'rejects an unapproved built-in Diff-Path before the patch request: %s',
        async (diffPath, useOptimizedFilters) => {
            mockLocalStorage();
            vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
            await network.init();
            const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
                createResponse(diffPath, '', 'text/plain'),
            );
            const rawFilter = `! Diff-Path: ${diffPath}\n${FILTER_BODY}`;

            await expectRejected(network.downloadFilterRules({
                filterUpdateOptions: { filterId: 1, ignorePatches: false },
                forceRemote: true,
                useOptimizedFilters,
                rawFilter,
            }));
            expect(fetchSpy).not.toHaveBeenCalled();
        },
    );

    it.skipIf(__IS_MV3__)(
        'rejects a canonical malicious Diff-Path hidden behind a loose safe header',
        async () => {
            mockLocalStorage();
            vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
            await network.init();
            const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (
                createResponse(String(input), '', 'text/plain')
            ));
            const rawFilter = [
                `! diff-path: ${regularPatch!.diffPath}`,
                `! Diff-Path: https://attacker.example${regularPatch!.patchUrl.pathname}`,
                FILTER_BODY,
            ].join('\n');

            await expectRejected(network.downloadFilterRules({
                filterUpdateOptions: { filterId: 1, ignorePatches: false },
                forceRemote: true,
                useOptimizedFilters: false,
                rawFilter,
            }));
            expect(fetchSpy).not.toHaveBeenCalled();
        },
    );

    it.skipIf(__IS_MV3__)('rejects duplicate canonical Diff-Path headers before network access', async () => {
        mockLocalStorage();
        vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
        await network.init();
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (
            createResponse(String(input), '', 'text/plain')
        ));
        const rawFilter = [
            `! Diff-Path: ${regularPatch!.diffPath}`,
            `! Diff-Path: https://attacker.example${regularPatch!.patchUrl.pathname}`,
            FILTER_BODY,
        ].join('\n');

        await expectRejected(network.downloadFilterRules({
            filterUpdateOptions: { filterId: 1, ignorePatches: false },
            forceRemote: true,
            useOptimizedFilters: false,
            rawFilter,
        }));
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it.skipIf(__IS_MV3__).each([
        `! diff-path: https://attacker.example${regularPatch!.patchUrl.pathname}`,
        `! Diff-Path:https://attacker.example${regularPatch!.patchUrl.pathname}`,
        `!  Diff-Path: https://attacker.example${regularPatch!.patchUrl.pathname}`,
    ])('ignores a non-canonical Diff-Path header like the downloader: %s', async (header) => {
        mockLocalStorage();
        vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
        await network.init();
        const downloadSpy = vi.spyOn(FiltersDownloader, 'downloadWithRaw').mockResolvedValue({
            filter: filterTextWithMetadataFixture.split('\n'),
            rawFilter: filterTextWithMetadataFixture,
        });

        await expect(network.downloadFilterRules({
            filterUpdateOptions: { filterId: 1, ignorePatches: false },
            forceRemote: true,
            useOptimizedFilters: false,
            rawFilter: `${header}\n${FILTER_BODY}`,
        })).resolves.toBeDefined();
        expect(downloadSpy).toHaveBeenCalledTimes(1);
        const [url, options] = downloadSpy.mock.calls[0]!;
        expect(url).toBe(`${EDGE_FILTER_ORIGIN}${EDGE_FILTER_BASE_PATH}/filters/1.txt`);
        expect(options).toEqual(expect.objectContaining({
            force: true,
            validateChecksum: true,
            validateChecksumStrict: true,
        }));
        expect(options).not.toHaveProperty('rawFilter');
    });

    it.skipIf(__IS_MV3__)('rejects a checksumless response on an ignored Diff-Path full-list fallback', async () => {
        mockLocalStorage();
        vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
        await network.init();
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (
            createResponse(String(input), FILTER_BODY)
        ));

        await expect(network.downloadFilterRules({
            filterUpdateOptions: { filterId: 1, ignorePatches: false },
            forceRemote: true,
            useOptimizedFilters: false,
            rawFilter: `! diff-path: ${regularPatch!.diffPath}\n${FILTER_BODY}`,
        })).rejects.toThrow();
    });

    it.skipIf(__IS_MV3__)('accepts a valid checksum on an ignored Diff-Path full-list fallback', async () => {
        mockLocalStorage();
        vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
        await network.init();
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (
            createResponse(String(input), filterTextWithMetadataFixture)
        ));

        await expect(network.downloadFilterRules({
            filterUpdateOptions: { filterId: 1, ignorePatches: false },
            forceRemote: true,
            useOptimizedFilters: false,
            rawFilter: `! diff-path: ${regularPatch!.diffPath}\n${FILTER_BODY}`,
        })).resolves.toMatchObject({
            rawFilter: filterTextWithMetadataFixture,
        });
    });

    it.skipIf(__IS_MV3__)('rejects a canonical Diff-Path on line 50 before network access', async () => {
        mockLocalStorage();
        vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
        await network.init();
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (
            createResponse(String(input))
        ));
        const rawFilter = [
            ...Array.from({ length: 49 }, (_, index) => `! filler ${index + 1}`),
            `! Diff-Path: https://attacker.example${regularPatch!.patchUrl.pathname}`,
            FILTER_BODY,
        ].join('\n');

        await expectRejected(network.downloadFilterRules({
            filterUpdateOptions: { filterId: 1, ignorePatches: false },
            forceRemote: true,
            useOptimizedFilters: false,
            rawFilter,
        }));
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it.skipIf(__IS_MV3__)('ignores a canonical Diff-Path on line 51 like the downloader', async () => {
        mockLocalStorage();
        vi.spyOn(UserAgent, 'isEdge', 'get').mockReturnValue(true);
        await network.init();
        const downloadSpy = vi.spyOn(FiltersDownloader, 'downloadWithRaw').mockResolvedValue({
            filter: filterTextWithMetadataFixture.split('\n'),
            rawFilter: filterTextWithMetadataFixture,
        });
        const rawFilter = [
            ...Array.from({ length: 50 }, (_, index) => `! filler ${index + 1}`),
            `! Diff-Path: https://attacker.example${regularPatch!.patchUrl.pathname}`,
            FILTER_BODY,
        ].join('\n');

        await expect(network.downloadFilterRules({
            filterUpdateOptions: { filterId: 1, ignorePatches: false },
            forceRemote: true,
            useOptimizedFilters: false,
            rawFilter,
        })).resolves.toBeDefined();
        expect(downloadSpy).toHaveBeenCalledTimes(1);
        const [url, options] = downloadSpy.mock.calls[0]!;
        expect(url).toBe(`${EDGE_FILTER_ORIGIN}${EDGE_FILTER_BASE_PATH}/filters/1.txt`);
        expect(options).toEqual(expect.objectContaining({
            force: true,
            validateChecksum: true,
            validateChecksumStrict: true,
        }));
        expect(options).not.toHaveProperty('rawFilter');
    });

    it.skipIf(!__IS_MV3__)('loads a built-in MV3 list without any network download', async () => {
        vi.spyOn(FiltersStoragesAdapter, 'getFilterContent').mockResolvedValue(FILTER_BODY);
        const downloadSpy = vi.spyOn(FiltersDownloader, 'downloadWithRaw');
        const fetchSpy = vi.spyOn(globalThis, 'fetch');

        await network.downloadFilterRules({
            filterUpdateOptions: { filterId: 1, ignorePatches: false },
            useOptimizedFilters: false,
        });

        expect(mockSyncRuleSetWithIdbByFilterId).toHaveBeenCalledWith(1, 'filters/declarative');
        expect(downloadSpy).not.toHaveBeenCalled();
        expect(fetchSpy).not.toHaveBeenCalled();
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
    ])('rejects an unsafe URL before downloader access: %s', async (url) => {
        const downloadSpy = vi.spyOn(FiltersDownloader, 'downloadWithRaw').mockResolvedValue({
            filter: FILTER_BODY.split('\n'),
            rawFilter: FILTER_BODY,
        });

        await expectRejected(CustomFilterLoader.downloadRulesWithTimeout(url));
        expect(downloadSpy).not.toHaveBeenCalled();
    });

    it.each([
        'https://other.example/filter.txt',
        'http://filters.example/filter.txt',
    ])('rejects an unsafe redirect target: %s', async (responseUrl) => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(responseUrl));

        await expectRejected(CustomFilterLoader.downloadRulesWithTimeout(
            'https://filters.example/filter.txt',
        ));
        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('disables redirects at fetch and never reads a 3xx response body', async () => {
        const url = 'https://filters.example/filter.txt';
        const text = vi.fn(async () => FILTER_BODY);
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: false,
            status: 302,
            statusText: 'Found',
            url,
            headers: new Headers({
                Location: 'https://other.example/filter.txt',
                'Content-Type': 'text/plain',
            }),
            text,
        } as unknown as Response);

        await expectRejected(CustomFilterLoader.downloadRulesWithTimeout(url));
        expect(fetchSpy).toHaveBeenCalledWith(url, expect.objectContaining({
            method: 'GET',
            redirect: 'error',
        }));
        expect(text).not.toHaveBeenCalled();
    });

    it.each([
        'text/html',
        'application/octet-stream',
        'text/javascript',
        'application/javascript',
        'application/wasm',
    ])('rejects the response content type %s', async (contentType) => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(
            'https://filters.example/filter.txt',
            FILTER_BODY,
            contentType,
        ));

        await expectRejected(CustomFilterLoader.downloadRulesWithTimeout(
            'https://filters.example/filter.txt',
        ));
    });

    it('rejects an HTML document disguised as text/plain', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(
            'https://filters.example/filter.txt',
            '<!doctype html><html><body>not a filter</body></html>',
            'text/plain',
        ));

        await expectRejected(CustomFilterLoader.downloadRulesWithTimeout(
            'https://filters.example/filter.txt',
        ));
    });

    it.each([
        'This is ordinary prose, not an ad-blocking filter.',
        '{"message":"not a filter list","rules":[]}',
    ])('rejects text/plain without a filter header or valid rule: %s', async (body) => {
        const url = 'https://filters.example/filter.txt';
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(url, body));

        await expectRejected(CustomFilterLoader.downloadRulesWithTimeout(url));
        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('rejects responses larger than 20 MiB', async () => {
        const oversizedBody = `!${'a'.repeat(MAX_CUSTOM_SUBSCRIPTION_BYTES)}`;
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(
            'https://filters.example/filter.txt',
            oversizedBody,
        ));

        await expectRejected(CustomFilterLoader.downloadRulesWithTimeout(
            'https://filters.example/filter.txt',
        ));
    });

    it('cancels an oversized stream before reading it to the end', async () => {
        const url = 'https://filters.example/filter.txt';
        const chunk = new Uint8Array(1024 * 1024).fill('a'.charCodeAt(0));
        const cancel = vi.fn();
        let chunksRead = 0;
        let reachedEnd = false;
        const stream = new ReadableStream<Uint8Array>({
            pull(controller) {
                if (chunksRead <= 21) {
                    controller.enqueue(chunk);
                    chunksRead += 1;
                    return;
                }
                reachedEnd = true;
                controller.close();
            },
            cancel,
        });
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/plain' },
        }));

        await expectRejected(CustomFilterLoader.downloadRulesWithTimeout(url));
        expect(cancel).toHaveBeenCalledTimes(1);
        expect(reachedEnd).toBe(false);
    });

    it('aborts the underlying fetch when the custom subscription timeout expires', async () => {
        vi.useFakeTimers();
        const url = 'https://timeout.filters.example/filter.txt';
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));

        try {
            const downloadPromise = CustomFilterLoader.downloadRulesWithTimeout(url);
            const expectedRejection = expect(downloadPromise).rejects.toThrow('Fetch timeout is over');
            await vi.advanceTimersByTimeAsync(3_000);
            await expectedRejection;

            const signal = fetchSpy.mock.calls[0]?.[1]?.signal;
            expect(signal).toBeInstanceOf(AbortSignal);
            expect(signal?.aborted).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it('aborts a stalled response body and reports the unified timeout error', async () => {
        vi.useFakeTimers();
        const url = 'https://timeout.filters.example/stalled-body.txt';
        let requestSignal: AbortSignal | undefined;
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
            requestSignal = init?.signal ?? undefined;
            if (!requestSignal) {
                throw new Error('Expected the custom subscription request to carry an AbortSignal');
            }

            const stream = new ReadableStream<Uint8Array>({
                start(controller) {
                    requestSignal!.addEventListener('abort', () => {
                        // jsdom's DOMException is not an Error instance, so use
                        // the same fetch-abort name on Error to preserve its message.
                        const abortError = new Error('Body stream aborted');
                        abortError.name = 'AbortError';
                        controller.error(abortError);
                    }, { once: true });
                },
            });

            return new Response(stream, {
                status: 200,
                headers: { 'Content-Type': 'text/plain' },
            });
        });

        try {
            const downloadPromise = CustomFilterLoader.downloadRulesWithTimeout(url);
            const rejection = downloadPromise.catch((error: unknown) => error);
            await vi.advanceTimersByTimeAsync(3_000);
            const error = await rejection;

            expect(fetchSpy).toHaveBeenCalledTimes(1);
            expect(requestSignal).toBeInstanceOf(AbortSignal);
            expect(requestSignal?.aborted).toBe(true);
            expect(error).toBeInstanceOf(Error);
            expect((error as Error).message).toBe('Fetch timeout is over');
        } finally {
            vi.useRealTimers();
        }
    });

    it('rejects active include directives', async () => {
        const rawFilter = '!#include child.txt\n||example.com^';
        vi.spyOn(FiltersDownloader, 'downloadWithRaw').mockResolvedValue({
            filter: rawFilter.split('\n'),
            rawFilter,
        });

        await expectRejected(CustomFilterLoader.downloadRulesWithTimeout(
            'https://filters.example/filter.txt',
        ));
    });

    it('keeps checksums optional for an explicit HTTPS text/plain custom subscription', async () => {
        const url = 'https://filters.example/filter.txt';
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(createResponse(url));

        await expect(CustomFilterLoader.downloadRulesWithTimeout(url)).resolves.toMatchObject({
            rawFilter: FILTER_BODY,
        });
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        const [request, init] = fetchSpy.mock.calls[0]!;
        expect(String(request)).toBe(url);
        expect(init?.method ?? 'GET').toBe('GET');
    });
});
