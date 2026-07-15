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

vi.mock('../../../../Extension/src/common/translators/translator', () => ({
    translator: {
        getMessage: (key: string) => key,
    },
}));

vi.mock('../../../../Extension/src/pages/popup/state-machines/app-state-machine', () => ({
    isTransitionAppState: () => false,
}));

vi.mock('../../../../Extension/src/pages/popup/components/Actions', () => ({
    Actions: () => React.createElement('div', null, 'actions-panel'),
    ACTIONS_TAB_ID: 'actions-tab',
    ACTIONS_PANEL_ID: 'actions-panel',
}));

vi.mock('../../../../Extension/src/pages/popup/components/Stats/StatsTable', () => ({
    StatsTable: () => React.createElement('div', null, 'stats-panel'),
    STATS_TAB_ID: 'stats-tab',
    STATS_PANEL_ID: 'stats-panel',
}));

vi.mock('../../../../Extension/src/common/telemetry', () => ({
    TelemetryEventName: { StatisticsClick: 'statistics-click' },
    TelemetryScreenName: { MainPage: 'main-page' },
}));

describe('M3 product shell keyboard contract', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    const renderTabs = async () => {
        const setViewState = vi.fn();
        const store = {
            viewState: 'actions',
            appState: 'enabled',
            hasUserRulesToReset: false,
            setViewState,
            telemetryStore: {
                sendCustomEvent: vi.fn(),
            },
        };

        vi.doMock('../../../../Extension/src/pages/popup/stores/PopupStore', () => ({
            popupStore: createContext(store),
        }));

        const { Tabs } = await import(
            '../../../../Extension/src/pages/popup/components/Tabs/Tabs'
        );
        render(React.createElement(Tabs));

        const tabs = screen.getAllByRole('tab');
        const actionsTab = tabs[0] as HTMLButtonElement;
        const statsTab = tabs[1] as HTMLButtonElement;

        return {
            actionsTab,
            statsTab,
            setViewState,
        };
    };

    it.each([
        ['ArrowLeft', 'stats'],
        ['ArrowRight', 'stats'],
        ['Home', 'actions'],
        ['End', 'stats'],
    ])('supports %s tab navigation with native buttons', async (key, expectedView) => {
        const {
            actionsTab,
            statsTab,
            setViewState,
        } = await renderTabs();
        actionsTab.focus();
        setViewState.mockClear();

        fireEvent.keyDown(actionsTab, { key });

        expect(actionsTab.tagName).toBe('BUTTON');
        expect(statsTab.tagName).toBe('BUTTON');
        expect(setViewState).toHaveBeenLastCalledWith(expectedView);
        expect(document.activeElement).toBe(expectedView === 'stats' ? statsTab : actionsTab);
    });

    it('leaves Tab traversal to the browser', async () => {
        const { actionsTab, setViewState } = await renderTabs();
        actionsTab.focus();
        setViewState.mockClear();

        const eventWasNotCancelled = fireEvent.keyDown(actionsTab, { key: 'Tab' });

        expect(eventWasNotCancelled).toBe(true);
        expect(setViewState).not.toHaveBeenCalled();
    });

    it('uses a native skip button and focuses the first enabled control', async () => {
        const rootStoreValue = {
            uiStore: { isSidebarOpen: false },
        };
        vi.doMock('../../../../Extension/src/pages/options/stores/RootStore', () => ({
            rootStore: createContext(rootStoreValue),
        }));

        const { SkipToContentButton } = await import(
            '../../../../Extension/src/pages/options/components/SkipToContentButton/SkipToContentButton'
        );
        const main = document.createElement('main');
        const disabledButton = document.createElement('button');
        disabledButton.disabled = true;
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        main.append(disabledButton, checkbox);
        document.body.append(main);

        render(React.createElement(SkipToContentButton, {
            mainRef: { current: main },
        }));
        const skipButton = screen.getByRole('button', {
            name: 'options_skip_to_main_content',
        });

        fireEvent.click(skipButton);

        expect(skipButton.tagName).toBe('BUTTON');
        expect(skipButton.getAttribute('type')).toBe('button');
        expect(document.activeElement).toBe(checkbox);
    });
});
