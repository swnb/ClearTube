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
import browser from 'webextension-polyfill';
import { NetworkSettings } from 'network-api-settings';
import Base64 from 'crypto-js/enc-base64';
import MD5 from 'crypto-js/md5';

import {
    FiltersDownloader,
    type DefinedExpressions,
    type DownloadResult,
} from '@adguard/filters-downloader/browser';

import { type FilterUpdateOptions } from '../../filters/update';
import { LOCAL_I18N_METADATA_FILE_NAME } from '../../../../../../constants';
import { NEWLINE_CHAR_REGEX } from '../../../../common/constants';
import { UserAgent } from '../../../../common/user-agent';
import {
    type Metadata,
    type I18nMetadata,
    type LocalScriptRules,
    metadataValidator,
    i18nMetadataValidator,
    localScriptRulesValidator,
} from '../../../schema';

export type ExtensionXMLHttpRequest = XMLHttpRequest & { mozBackgroundRequest: boolean };

export type ResponseLikeXMLHttpRequest = Pick<
    ExtensionXMLHttpRequest,
    'status' | 'statusText' | 'responseText' | 'mozBackgroundRequest'
>;

/**
 * Options for downloading filter rules.
 */
export interface DownloadFilterRulesOptions {
    /**
     * Filter update detail containing filterId and other update info.
     */
    filterUpdateOptions: FilterUpdateOptions;
    /**
     * Download optimized filters flag.
     */
    useOptimizedFilters: boolean;
    /**
     * Raw filter rules for patch updates.
     */
    rawFilter?: string;

    /**
     * Force download filter rules from remote server.
     */
    forceRemote?: boolean;
}

/**
 * Api for working with our backend server.
 * All requests sent by this class are covered in the privacy policy:
 * http://adguard.com/en/privacy.html#browsers.
 */
export abstract class NetworkCommon {
    /** Maximum accepted size for an explicit custom subscription. */
    private static readonly MAX_CUSTOM_SUBSCRIPTION_BYTES = 20 * 1024 * 1024;

    /** Downloader-compatible checksum header syntax. */
    private static readonly CHECKSUM_PATTERN = /^\s*!\s*checksum[\s-:]+([\w+/=]+).*[\r\n]+/i;

    /** Downloader-compatible prefix length inspected for a checksum header. */
    private static readonly CHECKSUM_SEARCH_LIMIT = 200;

    protected settings = new NetworkSettings();

    /**
     * FiltersDownloader constants.
     */
    protected filterCompilerConditionsConstants: DefinedExpressions = {
        adguard: true,
        adguard_ext_chromium: UserAgent.isChromium,
        adguard_ext_firefox: UserAgent.isFirefox,
        adguard_ext_edge: UserAgent.isEdge,
        adguard_ext_safari: false,
        adguard_ext_opera: UserAgent.isOpera,
    };

    /**
     * Loading subscriptions map.
     */
    private loadingSubscriptions: Record<string, boolean> = {};

    /**
     * Initializes the network settings.
     *
     * @returns A promise that resolves when the settings are initialized.
     */
    public async init(): Promise<void> {
        await this.settings.init();
    }

    /**
     * Checks if filter has local copy in the extension resources or not.
     *
     * @param filterId Filter id.
     *
     * @returns True if filter has local copy, false otherwise.
     */
    public isFilterHasLocalCopy(filterId: number): boolean {
        return this.settings.localFilterIds.includes(filterId);
    }

    /**
     * Downloads filter rules by url. Needed for custom filter lists.
     *
     * @param url Subscription url.
     * @param rawFilter Raw filter rules.
     * @param force Boolean flag to download filter fully or by patches.
     * @param timeoutMs Optional request timeout in milliseconds.
     *
     * @returns Downloaded filter rules.
     */
    public async downloadFilterRulesBySubscriptionUrl(
        url: string,
        // Custom subscriptions are always fetched in full. This keeps their
        // redirect and response validation independent from built-in patches.
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        rawFilter?: string,
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        force?: boolean,
        timeoutMs?: number,
    ): Promise<DownloadResult | undefined> {
        const subscriptionUrl = NetworkCommon.validateCustomSubscriptionUrl(url);
        const subscriptionKey = subscriptionUrl.toString();

        if (subscriptionKey in this.loadingSubscriptions) {
            return;
        }

        this.loadingSubscriptions[subscriptionKey] = true;
        const abortController = new AbortController();
        let timeoutId: ReturnType<typeof setTimeout> | undefined;
        let timeoutPromise: Promise<never> | undefined;

        try {
            const fetchPromise = fetch(subscriptionKey, {
                method: 'GET',
                redirect: 'error',
                signal: abortController.signal,
            });
            if (timeoutMs !== undefined) {
                timeoutPromise = new Promise<never>((resolve, reject) => {
                    timeoutId = globalThis.setTimeout(() => {
                        // Settle the timeout branch before aborting. Fetch and
                        // stream abort handlers may reject synchronously, but
                        // callers must always observe the timeout contract.
                        reject(new Error('Fetch timeout is over'));
                        abortController.abort();
                    }, timeoutMs);
                });
            }

            const response = timeoutPromise === undefined
                ? await fetchPromise
                : await Promise.race([
                    fetchPromise,
                    timeoutPromise,
                ]);
            NetworkCommon.validateCustomSubscriptionResponse(subscriptionUrl, response);

            const responseTextPromise = NetworkCommon.readCustomSubscriptionBody(response, abortController);
            const responseText = timeoutPromise === undefined
                ? await responseTextPromise
                : await Promise.race([
                    responseTextPromise,
                    timeoutPromise,
                ]);
            NetworkCommon.validateCustomSubscriptionContent(responseText);
            NetworkCommon.validateCustomSubscriptionChecksum(responseText);

            const lastModified = response.headers.get('Last-Modified') ?? undefined;
            const rawRules = responseText.split(NEWLINE_CHAR_REGEX);

            const downloadData: DownloadResult = {
                // Active includes were rejected above, so condition resolution
                // preserves the previous custom-filter semantics without
                // opening an unvalidated secondary network request.
                filter: FiltersDownloader.resolveConditions(
                    rawRules,
                    this.filterCompilerConditionsConstants,
                ).filter((rule) => rule.trim().length > 0),
                rawFilter: responseText,
                headers: lastModified ? { lastModified } : undefined,
            };

            // Get the first rule to check if it is an adblock agent (like [Adblock Plus 2.0]). If so, ignore it.
            const firstRule = downloadData.filter[0]?.trim();

            if (firstRule && firstRule.startsWith('[') && firstRule.endsWith(']')) {
                downloadData.filter.shift();
            }

            return downloadData;
        } catch (e: unknown) {
            abortController.abort();
            const message = e instanceof Error
                ? e.message
                : 'Unknown error while filter downloading by subscription url';

            throw new Error(message, { cause: e });
        } finally {
            if (timeoutId !== undefined) {
                globalThis.clearTimeout(timeoutId);
            }
            delete this.loadingSubscriptions[subscriptionKey];
        }
    }

    /**
     * Reads a custom subscription while enforcing the byte limit before EOF.
     * `Content-Length` is not trusted as the sole size signal because it can be
     * absent or incorrect. Cancelling the reader and aborting fetch prevents an
     * oversized response from continuing in the network stack.
     *
     * @param response Validated subscription response.
     * @param abortController Controller for the underlying fetch.
     *
     * @returns Decoded response body.
     *
     * @throws Error if the streamed body exceeds the 20 MiB limit.
     */
    private static async readCustomSubscriptionBody(
        response: Response,
        abortController: AbortController,
    ): Promise<string> {
        const body = response.body as ReadableStream<Uint8Array> | null | undefined;
        if (body === null) {
            abortController.abort();
            throw new Error('Custom subscription response does not expose a readable body');
        }
        if (body === undefined) {
            // Existing Response-like adapters may omit the body property. A
            // standards-compliant Fetch Response always exposes it, so real
            // network responses never use this whole-text compatibility path.
            const responseText = await response.text();
            if (new TextEncoder().encode(responseText).byteLength
                > NetworkCommon.MAX_CUSTOM_SUBSCRIPTION_BYTES) {
                abortController.abort();
                throw new Error('Custom subscription exceeds the 20 MiB limit');
            }
            return responseText;
        }

        // Do not use instanceof here: jsdom, undici, and extension globals can
        // provide standards-compliant streams from different JavaScript realms.
        const getReader = (body as { getReader?: () => ReadableStreamDefaultReader<Uint8Array> }).getReader;
        if (typeof getReader !== 'function') {
            abortController.abort();
            throw new Error('Custom subscription response body is not a readable byte stream');
        }

        const decoder = new TextDecoder();
        const decodedChunks: string[] = [];
        let bytesRead = 0;
        let cancelAttempted = false;
        let streamDone = false;

        const reader = getReader.call(body);
        try {
            do {
                // Reading one chunk at a time preserves backpressure, so an
                // oversized producer can be cancelled before it reaches EOF.
                // eslint-disable-next-line no-await-in-loop
                const { done, value } = await reader.read();
                if (done) {
                    streamDone = true;
                    break;
                }

                const chunkByteLength = value.byteLength;
                if (typeof chunkByteLength !== 'number'
                    || !Number.isSafeInteger(chunkByteLength)
                    || chunkByteLength < 0) {
                    throw new Error('Custom subscription response contained an invalid byte-stream chunk');
                }
                bytesRead += chunkByteLength;
                if (bytesRead > NetworkCommon.MAX_CUSTOM_SUBSCRIPTION_BYTES) {
                    const limitError = new Error('Custom subscription exceeds the 20 MiB limit');
                    cancelAttempted = true;
                    try {
                        // eslint-disable-next-line no-await-in-loop
                        await reader.cancel(limitError.message);
                    } catch (cancelError) {
                        throw new Error(limitError.message, { cause: cancelError });
                    } finally {
                        abortController.abort();
                    }
                    throw limitError;
                }
                decodedChunks.push(decoder.decode(value, { stream: true }));
            } while (!streamDone);
            decodedChunks.push(decoder.decode());
            return decodedChunks.join('');
        } catch (error) {
            if (!cancelAttempted) {
                cancelAttempted = true;
                try {
                    await reader.cancel(error);
                } catch {
                    // Preserve the read/validation error; abort below is the
                    // authoritative cleanup when stream cancellation fails.
                }
            }
            abortController.abort();
            throw error;
        } finally {
            try {
                reader.releaseLock();
            } catch {
                // A foreign-realm reader may throw while releasing an errored
                // lock. The request has already been aborted in that path.
                abortController.abort();
            }
        }
    }

    /**
     * Validates a user-provided subscription URL before network access.
     * Domain names are allowed because browser fetch does not expose DNS
     * resolution; DNS rebinding therefore remains a documented residual risk.
     *
     * @param rawUrl User-provided subscription URL.
     *
     * @returns Parsed safe URL.
     *
     * @throws Error if the URL violates the custom subscription policy.
     */
    private static validateCustomSubscriptionUrl(rawUrl: string): URL {
        const url = new URL(rawUrl);
        if (url.protocol !== 'https:') {
            throw new Error('Custom subscriptions must use HTTPS');
        }
        if (url.username || url.password) {
            throw new Error('Custom subscription URLs must not contain credentials');
        }
        if (NetworkCommon.isUnsafeIpLiteral(url.hostname)) {
            throw new Error('Custom subscription URLs must not target local, private, or reserved IP addresses');
        }
        return url;
    }

    /**
     * Checks whether an IP-literal hostname belongs to a non-public range.
     * Public DNS names are intentionally not classified here because the
     * extension cannot observe their resolved addresses before browser fetch.
     *
     * @param hostname URL hostname, with or without IPv6 brackets.
     *
     * @returns True for local, private, reserved, multicast or documentation literals.
     */
    private static isUnsafeIpLiteral(hostname: string): boolean {
        const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
        const ipv4Parts = host.split('.');
        if (ipv4Parts.length === 4 && ipv4Parts.every((part) => /^\d{1,3}$/.test(part))) {
            const octets = ipv4Parts.map(Number);
            if (octets.some((octet) => octet > 255)) {
                return true;
            }
            const [first, second, third] = octets;
            return first === 0
                || first === 10
                || first === 127
                || (first === 100 && second! >= 64 && second! <= 127)
                || (first === 169 && second === 254)
                || (first === 172 && second! >= 16 && second! <= 31)
                || (first === 192 && second === 168)
                || (first === 192 && second === 0 && third === 0)
                || (first === 192 && second === 0 && third === 2)
                || (first === 198 && (second === 18 || second === 19))
                || (first === 198 && second === 51 && third === 100)
                || (first === 203 && second === 0 && third === 113)
                || first! >= 224;
        }

        if (!host.includes(':')) {
            return false;
        }

        if (host.startsWith('::ffff:')) {
            return NetworkCommon.isUnsafeIpLiteral(host.slice('::ffff:'.length));
        }

        return host === '::'
            || host === '::1'
            || host.startsWith('fc')
            || host.startsWith('fd')
            || /^fe[89ab]/.test(host)
            || host.startsWith('ff')
            || host.startsWith('2001:db8:');
    }

    /**
     * Validates redirect, status, and MIME policy before reading a response.
     *
     * @param requestedUrl Original validated request URL.
     * @param response Fetch response.
     *
     * @throws Error if the response status, redirect, type, or declared size is unsafe.
     */
    private static validateCustomSubscriptionResponse(requestedUrl: URL, response: Response): void {
        if (!response.ok) {
            throw new Error(`Custom subscription returned HTTP ${response.status}`);
        }

        const responseUrl = NetworkCommon.validateCustomSubscriptionUrl(response.url || requestedUrl.toString());
        if (response.redirected || responseUrl.toString() !== requestedUrl.toString()) {
            throw new Error('Custom subscription redirects are not allowed');
        }

        const contentType = response.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
        if (contentType !== 'text/plain' && contentType !== 'text/x-adblock') {
            throw new Error(`Unsupported custom subscription content type: ${contentType || 'missing'}`);
        }

        const contentLength = Number(response.headers.get('Content-Length'));
        if (Number.isFinite(contentLength) && contentLength > NetworkCommon.MAX_CUSTOM_SUBSCRIPTION_BYTES) {
            throw new Error('Custom subscription exceeds the 20 MiB limit');
        }
    }

    /**
     * Validates response size and rejects active content inclusion or ordinary
     * text masquerading as a filter list.
     *
     * @param body Downloaded response text.
     *
     * @throws Error if the response body is too large or is not a passive filter list.
     */
    private static validateCustomSubscriptionContent(body: string): void {
        if (new TextEncoder().encode(body).byteLength > NetworkCommon.MAX_CUSTOM_SUBSCRIPTION_BYTES) {
            throw new Error('Custom subscription exceeds the 20 MiB limit');
        }
        if (/^\s*!#include(?:\s|$)/mi.test(body)) {
            throw new Error('Custom subscriptions must not contain active include directives');
        }
        if (/^\s*(?:<!doctype\s+html|<html\b)/i.test(body)) {
            throw new Error('Custom subscription response is an HTML document');
        }

        const lines = body.split(NEWLINE_CHAR_REGEX).map((line) => line.trim()).filter(Boolean);
        const hasFilterHeader = lines.some((line) => (
            /^\[Adblock(?:\s+Plus)?/i.test(line)
            || /^!\s*(?:Title|Name|Description|Homepage|Expires|Version|TimeUpdated|Checksum|Diff-Path):/i.test(line)
        ));
        const hasFilterRule = lines.some((line) => (
            !line.startsWith('!')
            && (
                /^(?:@@)?\|\|/.test(line)
                || /(?:##|#@#|#\?#|#\$#|#%#)/.test(line)
                || /^\/(?:[^/\\]|\\.)+\/[\w-]*$/.test(line)
                || /^(?:0\.0\.0\.0|127\.0\.0\.1)\s+\S+/.test(line)
            )
        ));
        if (!hasFilterHeader && !hasFilterRule) {
            throw new Error('Custom subscription does not contain a filter header or valid rule');
        }
    }

    /**
     * Verifies an embedded Adblock Plus checksum when one is present.
     * Custom subscriptions may omit checksums, matching the downloader's
     * non-strict checksum mode.
     *
     * @param body Downloaded response text.
     *
     * @throws Error if an embedded checksum does not match the response body.
     */
    private static validateCustomSubscriptionChecksum(body: string): void {
        const prefix = body.substring(0, NetworkCommon.CHECKSUM_SEARCH_LIMIT);
        const match = prefix.match(NetworkCommon.CHECKSUM_PATTERN);
        const expectedChecksum = match?.[1];
        if (!match || !expectedChecksum) {
            return;
        }

        const normalizedBody = body
            .replace(match[0], '')
            .replace(/\r/g, '')
            .replace(/\n+/g, '\n');
        const actualChecksum = Base64.stringify(MD5(normalizedBody)).trim().replace(/=+$/g, '');
        if (actualChecksum !== expectedChecksum) {
            throw new Error('Invalid checksum');
        }
    }

    /**
     * Loads filter groups metadata from local file.
     *
     * @returns Object of {@link I18nMetadata}.
     *
     * @throws Error if metadata is invalid.
     */
    public async getLocalFiltersI18nMetadata(): Promise<I18nMetadata> {
        const url = browser.runtime.getURL(`${this.settings.localFiltersFolder}/${LOCAL_I18N_METADATA_FILE_NAME}`);

        let response: ExtensionXMLHttpRequest | ResponseLikeXMLHttpRequest;

        try {
            response = await NetworkCommon.fetchJson(url);
        } catch (e: unknown) {
            const exMessage = e instanceof Error ? e.message : 'could not load local filters i18n metadata';
            throw NetworkCommon.createError(exMessage, url);
        }

        if (!response?.responseText) {
            throw NetworkCommon.createError('empty response', url, response);
        }

        try {
            const metadata = JSON.parse(response.responseText);
            return i18nMetadataValidator.parse(metadata);
        } catch (e: unknown) {
            // TODO: Return regular error
            // TODO: Zod error doesn't display
            throw NetworkCommon.createError('invalid response', url, response, e instanceof Error ? e : undefined);
        }
    }

    /**
     * Loads script rules from local file.
     * This method should be called only in the Firefox AMO.
     *
     * @returns Array of string script rules.
     *
     * @throws Error if metadata is invalid.
     */
    public async getLocalScriptRules(): Promise<LocalScriptRules> {
        const url = browser.runtime.getURL(`${this.settings.localFiltersFolder}/local_script_rules.json`);

        let response: ExtensionXMLHttpRequest | ResponseLikeXMLHttpRequest;

        try {
            response = await NetworkCommon.fetchJson(url);
        } catch (e: unknown) {
            const exMessage = e instanceof Error ? e.message : 'could not load local script rules';
            throw NetworkCommon.createError(exMessage, url);
        }

        if (!response?.responseText) {
            throw NetworkCommon.createError('empty response', url, response);
        }

        try {
            const localScriptRules = JSON.parse(response.responseText);

            return localScriptRulesValidator.parse(localScriptRules);
        } catch (e: unknown) {
            throw NetworkCommon.createError('invalid response', url, response, e instanceof Error ? e : undefined);
        }
    }

    /**
     * Downloads metadata from backend.
     *
     * @returns Object of {@link Metadata}.
     *
     * @throws Error if metadata is invalid.
     */
    public async downloadMetadataFromBackend(): Promise<Metadata> {
        const url = this.settings.filtersMetadataUrl;
        const response = await NetworkCommon.fetchJson(url);
        if (!response?.responseText) {
            throw new Error(`Empty response: ${response}`);
        }

        try {
            const metadata = JSON.parse(response.responseText);
            return metadataValidator.parse(metadata);
        } catch (e: unknown) {
            throw NetworkCommon.createError('invalid response', url, response, e instanceof Error ? e : undefined);
        }
    }

    /**
     * Downloads i18n metadata from backend and returns it.
     *
     * @returns Object of {@link I18nMetadata}.
     *
     * @throws Error if metadata is invalid.
     */
    public async downloadI18nMetadataFromBackend(): Promise<I18nMetadata> {
        const response = await NetworkCommon.fetchJson(this.settings.filtersI18nMetadataUrl);

        if (!response?.responseText) {
            throw new Error(`Empty response: ${response}`);
        }

        try {
            const metadata = JSON.parse(response.responseText);
            return i18nMetadataValidator.parse(metadata);
        } catch (e) {
            throw new Error(`Invalid response: ${response}`, { cause: e });
        }
    }

    /**
     * Checks specified host hashes with our safebrowsing service.
     *
     * @param hashes Host hashes.
     *
     * @returns Response from the safebrowsing service.
     */
    // eslint-disable-next-line class-methods-use-this -- This compatibility API deliberately has no instance state.
    public async lookupSafebrowsing(hashes: string[]): Promise<ExtensionXMLHttpRequest | ResponseLikeXMLHttpRequest> {
        // The upstream API is kept for MV2 compatibility, but ClearTube never
        // performs vendor safe-browsing lookups. Returning a local empty
        // response keeps callers fail-open without exposing browsing history.
        // eslint-disable-next-line no-void -- Host hashes are intentionally discarded without processing.
        void hashes;
        return {
            status: 204,
            statusText: 'No Content',
            mozBackgroundRequest: true,
            responseText: '',
        };
    }

    /**
     * URL for downloading AG filter.
     *
     * @param filterId Filter identifier.
     * @param useOptimizedFilters If true, download optimized filters.
     *
     * @returns Url for filter downloading.
     *
     * @throws Error if filter rules URL is not defined.
     */
    public getUrlForDownloadFilterRules(filterId: number, useOptimizedFilters: boolean): string {
        if (!this.settings.filterRulesUrl
            || !this.settings.optimizedFilterRulesUrl) {
            throw new Error('Filter rules URL is not defined');
        }

        const url = useOptimizedFilters ? this.settings.optimizedFilterRulesUrl : this.settings.filterRulesUrl;
        return url.replaceAll('{filter_id}', String(filterId));
    }

    /**
     * Makes a request for json.
     *
     * @param url Url.
     *
     * @returns Response with type {@link ResponseLikeXMLHttpRequest} to be
     * compatible with XMLHttpRequest.
     */
    protected static async fetchJson(url: string): Promise<ResponseLikeXMLHttpRequest> {
        const response = await fetch(url, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' },
        });

        const responseText = await response.text();

        return {
            status: response.status,
            statusText: response.statusText,
            mozBackgroundRequest: true,
            responseText,
        };
    }

    /**
     * Creates a custom network error to throw it to a higher level.
     *
     * @param message Error message.
     * @param url Url where the error occurred.
     * @param response Network response information {@link ExtensionXMLHttpRequest}.
     * @param originError Original error.
     *
     * @returns Error "wrapper".
     */
    protected static createError(
        message: string,
        url: string,
        response?: ExtensionXMLHttpRequest | ResponseLikeXMLHttpRequest,
        originError?: Error,
    ): Error {
        let errorMessage = `
            error:                    ${message}
            requested url:            ${url}`;

        if (response) {
            errorMessage = `
            error:                    ${message}
            requested url:            ${url}
            request status text:      ${response.statusText}`;
        }

        return new Error(errorMessage, { cause: originError });
    }
}
