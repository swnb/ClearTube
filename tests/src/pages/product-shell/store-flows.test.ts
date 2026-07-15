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
import { SettingsStore } from 'settings-store';

import { PopupStoreCommon } from '../../../../Extension/src/pages/popup/stores/PopupStore/PopupStore-common';

const messengerMock = vi.hoisted(() => ({
    changeApplicationFilteringPaused: vi.fn(),
    addAllowlistDomainForTabId: vi.fn(),
    removeAllowlistDomain: vi.fn(),
    enableFilter: vi.fn(),
    disableFilter: vi.fn(),
}));

vi.mock('../../../../Extension/src/pages/services/messenger', () => ({
    messenger: messengerMock,
}));

const createSettingsStore = () => {
    const rootStore = {
        uiStore: {
            setStaticFiltersLimitsWarning: vi.fn(),
            setDynamicRulesLimitsWarning: vi.fn(),
            addRuleLimitsNotification: vi.fn(),
            dynamicRulesLimitsWarning: null,
        },
        telemetryStore: {
            setIsAnonymizedUsageDataAllowed: vi.fn(),
        },
    };

    return new SettingsStore(
        rootStore as unknown as ConstructorParameters<typeof SettingsStore>[0],
    );
};

const setSingleFilter = (store: SettingsStore, enabled: boolean) => {
    const filter = {
        filterId: 42,
        groupId: 1,
        enabled,
    } as unknown as Parameters<typeof store.setFilters>[0][number];

    store.setFilters([filter]);
    store.setVisibleFilters([filter]);
};

describe('M3 product shell store flows', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        messengerMock.changeApplicationFilteringPaused.mockResolvedValue(undefined);
        messengerMock.addAllowlistDomainForTabId.mockResolvedValue(undefined);
        messengerMock.removeAllowlistDomain.mockResolvedValue(undefined);
        messengerMock.enableFilter.mockResolvedValue(1);
        messengerMock.disableFilter.mockResolvedValue(1);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('routes the global pause action through messenger', async () => {
        const store = new PopupStoreCommon();

        await store.pauseApplicationFiltering();

        expect(messengerMock.changeApplicationFilteringPaused).toHaveBeenCalledOnce();
        expect(messengerMock.changeApplicationFilteringPaused).toHaveBeenCalledWith(true);
        expect(store.applicationFilteringPaused).toBe(true);
    });

    it('routes the current-site allowlist action through messenger', async () => {
        const store = new PopupStoreCommon();
        store.currentTabId = 7;
        store.applicationFilteringPaused = false;
        store.documentAllowlisted = false;

        await store.toggleAllowlisted();

        expect(messengerMock.addAllowlistDomainForTabId).toHaveBeenCalledOnce();
        expect(messengerMock.addAllowlistDomainForTabId).toHaveBeenCalledWith(7);
        expect(messengerMock.removeAllowlistDomain).not.toHaveBeenCalled();
        expect(store.documentAllowlisted).toBe(true);
    });

    it('routes filter enable and disable actions through messenger', async () => {
        const store = createSettingsStore();
        setSingleFilter(store, false);

        await store.updateFilterSetting(42, true);

        expect(messengerMock.enableFilter).toHaveBeenCalledWith(42);
        expect(store.filters[0]?.enabled).toBe(true);

        await store.updateFilterSetting(42, false);

        expect(messengerMock.disableFilter).toHaveBeenCalledWith(42);
        expect(store.filters[0]?.enabled).toBe(false);
    });

    it('rolls back the filter state when messenger rejects the change', async () => {
        const store = createSettingsStore();
        setSingleFilter(store, false);
        messengerMock.enableFilter.mockRejectedValueOnce(new Error('backend rejected update'));

        await store.updateFilterSetting(42, true);

        expect(messengerMock.enableFilter).toHaveBeenCalledWith(42);
        expect(store.filters[0]?.enabled).toBe(false);
    });
});
