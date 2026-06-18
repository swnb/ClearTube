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

import React from 'react';

import {
    render,
    screen,
    cleanup,
    waitFor,
} from '@testing-library/react';
import {
    afterEach,
    describe,
    it,
    expect,
    vi,
} from 'vitest';

import { UserRulesList } from '../../../../../../Extension/src/pages/options/components/UserRules/UserRulesList';

const { getUserRulesEditorData } = vi.hoisted(() => ({ getUserRulesEditorData: vi.fn() }));

vi.mock('../../../../../../Extension/src/pages/services/messenger', () => ({
    messenger: {
        getUserRulesEditorData: (...args: unknown[]) => getUserRulesEditorData(...args),
    },
}));

vi.mock('../../../../../../Extension/src/common/translators/translator', () => ({
    translator: {
        getMessage: (key: string) => key,
    },
}));

vi.mock(
    '../../../../../../Extension/src/pages/options/components/UserRules/UserRulesList.module.pcss',
    () => ({
        default: new Proxy({}, { get: (_t, prop) => String(prop) }),
    }),
);

vi.mock('../../../../../../Extension/src/pages/common/components/ui/Icon', () => ({
    Icon: ({ id }: { id: string }) => React.createElement('svg', { 'data-testid': `icon-${id}` }),
}));

// Render all items synchronously (no real measurement needed for assertions).
vi.mock('@tanstack/react-virtual', () => ({
    useVirtualizer: ({ count }: { count: number }) => ({
        getTotalSize: () => count * 44,
        getVirtualItems: () => Array.from({ length: count }, (_, index) => ({
            index,
            key: index,
            start: index * 44,
        })),
        measureElement: () => undefined,
    }),
}));

describe('UserRulesList', () => {
    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });

    it('renders the non-functional toolbar (search + Create rule)', async () => {
        getUserRulesEditorData.mockResolvedValue({ userRules: '' });
        render(<UserRulesList />);

        await waitFor(() => {
            expect(screen.getByPlaceholderText('options_user_rules_search_placeholder')).toBeTruthy();
        });
        expect(screen.getByText('options_user_rules_create_rule')).toBeTruthy();
        expect(screen.getByTestId('icon-#plus')).toBeTruthy();
    });

    it('shows the placeholder when there are no rules', async () => {
        getUserRulesEditorData.mockResolvedValue({ userRules: '   ' });
        render(<UserRulesList />);

        await waitFor(() => {
            expect(screen.getByText('options_user_rules_empty_placeholder')).toBeTruthy();
        });
    });

    it('renders a row per rule for non-empty input', async () => {
        getUserRulesEditorData.mockResolvedValue({
            userRules: '||a.com^\n@@||b.com^\n! c',
        });
        render(<UserRulesList />);

        await waitFor(() => {
            expect(screen.getByText('||a.com^')).toBeTruthy();
        });
        expect(screen.getByText('@@||b.com^')).toBeTruthy();
        expect(screen.getByText('! c')).toBeTruthy();
        expect(screen.queryByText('options_user_rules_empty_placeholder')).toBeNull();
    });
});
