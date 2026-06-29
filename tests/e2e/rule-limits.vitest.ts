/**
 * Copyright (c) 2015-2026 Adguard Software Ltd.
 *
 * @file E2E test for rule limits exceeded notification (MV3 only).
 *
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
    afterAll,
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';

import { type Configuration } from '@adguard/tswebextension/mv3';

import { logInfo, logSection } from '../../tools/browser-test/logger';
import { unpackE2EArtifact } from '../../tools/browser-test/e2e/artifacts';
import {
    type E2ESession,
    closeE2ESession,
    launchE2ESession,
    openE2ESurface,
} from '../../tools/browser-test/e2e/session';
import { E2ESurfaceId } from '../../tools/browser-test/e2e/types';
import { DEFAULT_EXTENSION_CONFIG } from '../../tools/browser-test/test-constants';

import {
    expectNoErrors,
    getE2EEnv,
    getE2EMatrix,
    getE2ESession,
    getSurface,
} from './helpers/e2e-helpers';
import { applyOversizedRulesets } from './helpers/rule-limits-fixture';

const e2eEnv = getE2EEnv();
const e2eMatrix = getE2EMatrix();

/**
 * Timeout for waiting for a DOM element to appear, in milliseconds.
 *
 * The "before oversized rulesets" session launches with `RULE_LIMITS_CONFIG`
 * (`staticFiltersIds: [2, 10]`), which enables the English filter ruleset
 * (`ruleset_2`, ~18 MB / hundreds of thousands of DNR rules) at startup.
 * Registering such a large ruleset keeps the MV3 service worker busy, so the
 * popup's protection switch (`button[role="switch"]`) may not render for well
 * over 10 s on a slow CI host (headless Chrome in Docker). 30 s gives enough
 * headroom while staying well under the 120 s test timeout; it also aligns
 * with the Chromium config-hook / engine-start timeouts
 * (`CHROMIUM_CONFIG_HOOK_TIMEOUT_MS` / `CHROMIUM_ENGINE_START_TIMEOUT_MS`).
 *
 * The "with oversized rulesets" sessions inject `config: null` (no ruleset
 * enable) and therefore render the UI in a few seconds.
 */
const SELECTOR_WAIT_TIMEOUT_MS = 30_000;

/**
 * Locale-independent selector for the rule-limits notification button.
 *
 * Both popup and options pages render the notification button inside a
 * `.notifications` → `.notification` → `.notification__content` container.
 * Using a structural selector avoids dependence on the browser locale, which
 * determines the button's `title` text (e.g. "Rule limits" in English,
 * "Лимит правил" in Russian).
 *
 * Note: the popup wraps buttons in `.notification__buttons`, while the
 * options page places them directly in `.notification__content`. Using
 * `.notification__content button` matches both structures.
 */
const RULE_LIMITS_NOTIFICATION_BUTTON_SELECTOR = '.notifications .notification .notification__content button';

/**
 * Locale-independent selector for the rule-limits notification container.
 * Used for negative checks — verifying the notification does NOT appear.
 */
const RULE_LIMITS_NOTIFICATION_SELECTOR = '.notifications .notification';

/**
 * Short timeout for negative checks — verifying an element does NOT appear.
 */
const ABSENT_SELECTOR_TIMEOUT_MS = 2000;

/**
 * Timeout for beforeAll hooks, in milliseconds.
 * Must not exceed vitest.config.ts hookTimeout (120_000).
 */
const BEFORE_ALL_TIMEOUT_MS = 120_000;

/**
 * Test configuration that enables the English filter (2) and the Search &
 * Self-Promo filter (10). These correspond to ruleset_2 and ruleset_10 — the
 * rulesets that will be replaced with oversized versions.
 *
 * The default test config (DEFAULT_EXTENSION_CONFIG) sets staticFiltersIds: [],
 * which disables all rulesets. Without any enabled rulesets the rule-limits
 * detection can never trigger, so we must explicitly enable the filters whose
 * rulesets will be oversized.
 */
const RULE_LIMITS_CONFIG: Configuration = {
    ...DEFAULT_EXTENSION_CONFIG,
    staticFiltersIds: [2, 10],
};

logSection(`E2E rule limits tests (${e2eEnv})`);
logInfo(`Selected matrix: ${e2eMatrix.map((entry) => entry.id).join(', ')}`);

const mv3Entries = e2eMatrix.filter((entry) => entry.isMv3);

if (mv3Entries.length === 0) {
    logInfo('[rule-limits] No MV3 entries in matrix — skipping');
}

mv3Entries.forEach((entry) => {
    let extensionPath: string;

    beforeAll(async () => {
        logInfo(`[rule-limits] Unpacking ${e2eEnv} artifact for ${entry.id}`);
        extensionPath = await unpackE2EArtifact(entry, e2eEnv);
    }, BEFORE_ALL_TIMEOUT_MS);

    describe(`[rule-limits] ${entry.id} — before oversized rulesets`, () => {
        let e2eSession: E2ESession | undefined;

        beforeAll(async () => {
            logInfo('[rule-limits] Launching Chromium session (clean extension)');
            e2eSession = await launchE2ESession(entry, extensionPath, {
                config: RULE_LIMITS_CONFIG,
            });
        }, BEFORE_ALL_TIMEOUT_MS);

        afterAll(async () => {
            if (e2eSession) {
                await closeE2ESession(e2eSession);
            }
        });

        it('does not show rule limits warning with normal rulesets', async () => {
            const session = getE2ESession(e2eSession);

            // Popup
            {
                const surface = getSurface(E2ESurfaceId.Popup);
                const page = await openE2ESurface(session, entry, surface);

                try {
                    // Wait for the popup to finish loading — the protection
                    // switch is always visible once the UI is ready.
                    await page.waitForSelector('button[role="switch"]', SELECTOR_WAIT_TIMEOUT_MS);
                    await expect(
                        page.waitForSelector(
                            RULE_LIMITS_NOTIFICATION_SELECTOR,
                            ABSENT_SELECTOR_TIMEOUT_MS,
                        ),
                    ).rejects.toThrow();
                } finally {
                    await page.close();
                }
            }

            // Options
            {
                const surface = getSurface(E2ESurfaceId.Options);
                const page = await openE2ESurface(session, entry, surface);

                try {
                    await page.waitForSelector('#root .page', SELECTOR_WAIT_TIMEOUT_MS);
                    await expect(
                        page.waitForSelector(
                            RULE_LIMITS_NOTIFICATION_SELECTOR,
                            ABSENT_SELECTOR_TIMEOUT_MS,
                        ),
                    ).rejects.toThrow();
                } finally {
                    await page.close();
                }
            }
        });
    });

    /**
     * Test strategy:
     *
     * The dev build does not ship text-rule filter files (only DNR rulesets),
     * so the extension's initDefaultFilters() cannot load filters on first
     * install — no filters end up enabled in the extension's filter-state
     * storage. Without enabled filters in state, areFilterLimitsExceeded()
     * always returns false because both expected and actual enabled filters
     * are empty.
     *
     * To work around this, we use a two-session approach:
     *
     * 1. First session (setup): Launch with config: null (clean profile).
     *    App initializes normally (isInstall=true), writes app-version to
     *    storage, runs engine.start() with empty staticFiltersIds
     *    (no rulesets enabled).
     *
     * 2. After first session init, write filter-state {2, 10 enabled} and
     *    rules-limits [2, 10] to chrome.storage.local. Also write app-version
     *    to ensure isInstall=false on the next session.
     *
     * 3. Close the first session to terminate the SW.
     *
     * 4. Second session: Launch with config: null, cleanProfile: false (reuses
     *    the persistent profile with injected state). The new SW reads:
     *      - app-version → isInstall=false, isUpdate=false
     *      - filters-state → filters 2 and 10 are enabled
     *      - rules-limits → [2, 10]
     *    Then engine.start() reads staticFiltersIds [2, 10] from
     *    FiltersApi.getEnabledFilters(). TsWebExtension.configure() tries to
     *    enable ruleset_2 and ruleset_10 (both oversized, 200K rules each,
     *    400K total > Chrome's ~330K budget). Chrome's
     *    updateEnabledRulesets() fails → no rulesets enabled. The mismatch
     *    between expected [2, 10] and actual [] triggers
     *    areFilterLimitsExceeded() = true → notification shown.
     */
    describe(`[rule-limits] ${entry.id} — with oversized rulesets`, () => {
        let e2eSession: E2ESession | undefined;

        beforeAll(async () => {
            // --- Session 1: Setup ---
            logInfo('[rule-limits] Injecting oversized rulesets (before launch)');
            await applyOversizedRulesets(extensionPath);

            logInfo('[rule-limits] Launching setup session (clean profile)');
            const setupSession = await launchE2ESession(entry, extensionPath, {
                config: null,
            });
            // This test is MV3-only (filtered via mv3Entries), so the session
            // is always a Chromium session with a backgroundTarget.
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const setupTarget = (setupSession as any).session.backgroundTarget;

            // Wait for any post-init tasks (filterUpdateService, Telemetry,
            // etc.) to finish so their debounced storage saves don't
            // overwrite our injected data.
            await new Promise<void>((resolve) => {
                setTimeout(resolve, 2_000);
            });

            // Write filter-state and rules-limits to chrome.storage.local.
            logInfo('[rule-limits] Writing filter state to storage');
            await setupTarget.evaluate(async () => {
                const filterState = JSON.stringify({
                    2: { enabled: true, installed: true, loaded: true },
                    10: { enabled: true, installed: true, loaded: true },
                });

                const result = await chrome.storage.local.get('adguard-settings');
                const settings = result['adguard-settings'] ?? {};
                settings['filters-state'] = filterState;

                await chrome.storage.local.set({
                    'adguard-settings': settings,
                    'rules-limits': JSON.stringify([2, 10]),
                });
            });

            logInfo('[rule-limits] Closing setup session');
            await closeE2ESession(setupSession);

            // --- Session 2: Verify notification ---
            logInfo('[rule-limits] Launching test session (reusing profile)');
            e2eSession = await launchE2ESession(entry, extensionPath, {
                config: null,
                cleanProfile: false,
            });
        }, BEFORE_ALL_TIMEOUT_MS);

        afterAll(async () => {
            if (e2eSession) {
                await closeE2ESession(e2eSession);
            }
        });

        it('shows rule limits exceeded notification in popup', async () => {
            const session = getE2ESession(e2eSession);
            const surface = getSurface(E2ESurfaceId.Popup);
            const page = await openE2ESurface(session, entry, surface);

            try {
                // Wait for the popup to fully load
                await page.waitForSelector('button[role="switch"]', SELECTOR_WAIT_TIMEOUT_MS);
                // Then check for rule limits notification
                await page.waitForSelector(
                    RULE_LIMITS_NOTIFICATION_BUTTON_SELECTOR,
                    SELECTOR_WAIT_TIMEOUT_MS,
                );

                expect(
                    await page.querySelectorCount(RULE_LIMITS_NOTIFICATION_BUTTON_SELECTOR),
                ).toBeGreaterThan(0);

                const bgErrors = await page.getBackgroundErrors();
                expectNoErrors(bgErrors, `${entry.id}/popup background errors`);
            } finally {
                await page.close();
            }
        });

        it('shows rule limits exceeded notification on options page', async () => {
            const session = getE2ESession(e2eSession);
            const surface = getSurface(E2ESurfaceId.Options);
            const page = await openE2ESurface(session, entry, surface);

            try {
                await page.waitForSelector('#root .page', SELECTOR_WAIT_TIMEOUT_MS);
                await page.waitForSelector(
                    RULE_LIMITS_NOTIFICATION_BUTTON_SELECTOR,
                    SELECTOR_WAIT_TIMEOUT_MS,
                );

                await page.clickSelector(RULE_LIMITS_NOTIFICATION_BUTTON_SELECTOR);
                await page.waitForSelector('.rules-limits', SELECTOR_WAIT_TIMEOUT_MS);

                const bgErrors = await page.getBackgroundErrors();
                expectNoErrors(bgErrors, `${entry.id}/options background errors`);
            } finally {
                await page.close();
            }
        });
    });
});
