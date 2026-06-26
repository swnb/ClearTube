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
    fireEvent,
} from '@testing-library/react';
import {
    afterEach,
    describe,
    it,
    expect,
    vi,
} from 'vitest';
import { type DebouncedFunc } from 'lodash-es';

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

vi.mock('lodash-es', async () => {
    const actual = await vi.importActual('lodash-es');
    type Debounced = DebouncedFunc<(...args: unknown[]) => unknown>;
    const { debounce: actualDebounce } = actual as { debounce: (...args: unknown[]) => Debounced };
    return {
        ...actual,
        debounce: (fn: (...args: unknown[]) => unknown) => {
            const debounced = actualDebounce(fn as () => void, 0);
            const mock = vi
                .fn(fn)
                .mockImplementation((...args: unknown[]) => fn(...args)) as unknown as Debounced;
            mock.cancel = debounced.cancel;
            mock.flush = debounced.flush;
            return mock;
        },
    };
});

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
        measure: () => undefined,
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

    it('filters rules by search term', async () => {
        getUserRulesEditorData.mockResolvedValue({
            userRules: '||example.com^\n||other.com^\n! comment',
        });
        render(<UserRulesList />);

        await waitFor(() => {
            expect(screen.getByText('||example.com^')).toBeTruthy();
        });

        const searchInput = screen.getByPlaceholderText('options_user_rules_search_placeholder');
        fireEvent.change(searchInput, { target: { value: 'example' } });

        // When searching, the text is split into chunks, so we check for the highlighted "example"
        expect(screen.getByText('example')).toBeTruthy();
        expect(screen.queryByText('||other.com^')).toBeNull();
    });

    it('shows no-match placeholder with image and text when search yields zero results', async () => {
        getUserRulesEditorData.mockResolvedValue({
            userRules: '||example.com^',
        });
        render(<UserRulesList />);

        await waitFor(() => {
            expect(screen.getByText('||example.com^')).toBeTruthy();
        });

        const searchInput = screen.getByPlaceholderText('options_user_rules_search_placeholder');
        fireEvent.change(searchInput, { target: { value: 'nonexistent' } });

        expect(screen.getByText('options_user_rules_no_match')).toBeTruthy();
    });

    it('clears search when clear button is clicked', async () => {
        getUserRulesEditorData.mockResolvedValue({
            userRules: '||example.com^\n||other.com^',
        });
        render(<UserRulesList />);

        await waitFor(() => {
            expect(screen.getByText('||example.com^')).toBeTruthy();
        });

        const searchInput = screen.getByPlaceholderText('options_user_rules_search_placeholder') as HTMLInputElement;
        fireEvent.change(searchInput, { target: { value: 'example' } });

        expect(screen.queryByText('||other.com^')).toBeNull();

        const clearButton = screen.getByTestId('icon-#cross').closest('button');
        fireEvent.click(clearButton!);

        expect(searchInput.value).toBe('');
        expect(screen.getByText('||other.com^')).toBeTruthy();
    });
});
