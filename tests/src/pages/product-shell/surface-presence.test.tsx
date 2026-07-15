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
import React, { createContext } from 'react';
import { MemoryRouter } from 'react-router-dom';

import {
    cleanup,
    fireEvent,
    render,
    screen,
} from '@testing-library/react';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

const messengerMock = vi.hoisted(() => ({
    openFilteringLog: vi.fn(),
}));

vi.mock('../../../../Extension/src/common/translators/translator', () => ({
    translator: {
        getMessage: (key: string) => key,
    },
}));

vi.mock('../../../../Extension/src/pages/services/messenger', () => ({
    messenger: messengerMock,
}));

vi.mock('../../../../Extension/src/pages/common/telemetry', () => ({
    useTelemetryPageViewEvent: vi.fn(),
}));

describe('M3 product shell surface presence', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    it('renders independent global and current-site protection controls with site status', async () => {
        const pauseApplicationFiltering = vi.fn();
        const toggleAllowlisted = vi.fn();
        const popupStoreValue = {
            applicationFilteringPaused: false,
            pauseApplicationFiltering,
            resumeApplicationFiltering: vi.fn(),
            currentSite: 'example.test',
            currentEnabledTitle: 'site-protection-enabled',
            currentDisabledTitle: 'site-protection-disabled',
            totalBlocked: 12,
            specificPopupState: null,
            showInfoAboutFullVersion: false,
            appState: 'Enabled',
            hasUserRulesToReset: false,
            toggleAllowlisted,
            showAlternativeProtectionButton: false,
            telemetryStore: {
                sendCustomEvent: vi.fn(),
            },
        };
        vi.doMock('../../../../Extension/src/pages/popup/stores/PopupStore', () => ({
            popupStore: createContext(popupStoreValue),
        }));

        const [{ ProtectionSwitch }, { Main }] = await Promise.all([
            import('../../../../Extension/src/pages/popup/components/Header/Buttons/ProtectionSwitch'),
            import('../../../../Extension/src/pages/popup/components/Main/Main'),
        ]);
        render(React.createElement(
            React.Fragment,
            null,
            React.createElement(ProtectionSwitch),
            React.createElement(Main),
        ));

        const switches = screen.getAllByRole('switch');
        expect(switches).toHaveLength(2);
        expect(screen.getByText('example.test')).toBeTruthy();
        expect(screen.getByText('site-protection-enabled')).toBeTruthy();

        const [applicationSwitch, siteSwitch] = switches;
        if (!applicationSwitch || !siteSwitch) {
            throw new Error('Expected global and current-site protection switches');
        }

        fireEvent.click(applicationSwitch);
        fireEvent.click(siteSwitch);

        expect(pauseApplicationFiltering).toHaveBeenCalledOnce();
        expect(toggleAllowlisted).toHaveBeenCalledOnce();
    });

    it('renders the real filter-list navigation entry', async () => {
        const { Nav } = await import(
            '../../../../Extension/src/pages/options/components/Nav/Nav'
        );
        render(<MemoryRouter><Nav onLinkClick={vi.fn()} /></MemoryRouter>);

        const filtersEntry = screen.getByRole('link', { name: 'options_filters' });
        expect(filtersEntry.getAttribute('href')).toBe('/filters');
    });

    it('renders the real filtering-log action and keeps it wired to messenger', async () => {
        const popupStoreValue = {
            telemetryStore: {
                sendCustomEvent: vi.fn(),
            },
        };
        vi.doMock('../../../../Extension/src/pages/popup/stores/PopupStore', () => ({
            popupStore: createContext(popupStoreValue),
        }));
        vi.spyOn(window, 'close').mockImplementation(() => undefined);

        const { OpenFilteringLogAction } = await import(
            '../../../../Extension/src/pages/popup/components/Actions/SingleActions/OpenFilteringLogAction'
        );
        render(<OpenFilteringLogAction className="action" />);

        fireEvent.click(screen.getByRole('button', { name: 'popup_open_filtering_log' }));

        expect(messengerMock.openFilteringLog).toHaveBeenCalledOnce();
    });

    it('renders local app and filtering-library version diagnostics in About', async () => {
        const rootStoreValue = {
            settingsStore: {
                appVersion: '5.4.3.1',
                libVersions: {
                    tswebextension: '1.0.0',
                    tsurlfilter: '2.0.0',
                    scriptlets: '3.0.0',
                    extendedCss: '4.0.0',
                    dnrRulesets: '5.0.0',
                },
            },
            telemetryStore: {},
        };
        vi.doMock('../../../../Extension/src/pages/options/stores/RootStore', () => ({
            rootStore: createContext(rootStoreValue),
        }));

        const { About } = await import(
            '../../../../Extension/src/pages/options/components/About/About'
        );
        render(<About />);

        expect(screen.getByText('options_about_version 5.4.3.1')).toBeTruthy();
        expect(screen.getByText(/TSWebExtension v1\.0\.0/)).toBeTruthy();
        expect(screen.getByText(/TSUrlFilter v2\.0\.0/)).toBeTruthy();
        expect(screen.getByText(/DNR rulesets v5\.0\.0/)).toBeTruthy();
    });
});
