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
} from '@testing-library/react';
import {
    afterEach,
    describe,
    it,
    expect,
    vi,
} from 'vitest';

import { RuleRow } from '../../../../../../Extension/src/pages/options/components/UserRules/RuleRow';
import { groupRuleLines } from '../../../../../../Extension/src/pages/options/components/UserRules/rule-parser';

vi.mock(
    '../../../../../../Extension/src/pages/options/components/UserRules/RuleRow.module.pcss',
    () => ({
        default: {
            row: 'row',
            comment: 'comment',
            commentText: 'commentText',
            commentLine: 'commentLine',
            rule: 'rule',
            ruleText: 'ruleText',
            icon: 'icon',
            checkbox: 'checkbox',
        },
    }),
);

vi.mock('../../../../../../Extension/src/pages/common/components/ui/Icon', () => ({
    Icon: ({ id }: { id: string }) => React.createElement('svg', { 'data-testid': `icon-${id}` }),
}));

const firstGroup = (text: string) => groupRuleLines(text)[0]!;

describe('RuleRow', () => {
    afterEach(() => {
        cleanup();
    });

    it('renders a blocking rule with checkbox and blocking icon', () => {
        render(<RuleRow group={firstGroup('||example.org^')} />);
        expect(screen.getByText('||example.org^')).toBeTruthy();
        expect(screen.getByTestId('icon-#blocking-rule')).toBeTruthy();
        expect(screen.getByRole('checkbox')).toBeTruthy();
    });

    it('renders an exclusion icon for @@ rules', () => {
        render(<RuleRow group={firstGroup('@@||example.org^')} />);
        expect(screen.getByTestId('icon-#exclusion-rule')).toBeTruthy();
    });

    it('renders a custom icon for rules with content after ^', () => {
        render(<RuleRow group={firstGroup('||example.org^$dnsrewrite=example1.org')} />);
        expect(screen.getByTestId('icon-#custom-rule')).toBeTruthy();
    });

    it('renders a standalone comment with comment icon and no checkbox', () => {
        render(<RuleRow group={firstGroup('! just a comment')} />);
        expect(screen.getByText('! just a comment')).toBeTruthy();
        expect(screen.getByTestId('icon-#comment')).toBeTruthy();
        expect(screen.queryByRole('checkbox')).toBeNull();
    });

    it('merges multiple comment lines into one block above the rule', () => {
        render(<RuleRow group={firstGroup('! line one\n! line two\n||example.org^')} />);
        expect(screen.getByText('! line one')).toBeTruthy();
        expect(screen.getByText('! line two')).toBeTruthy();
        expect(screen.getByText('||example.org^')).toBeTruthy();
        // comment block icon + rule icon both present
        expect(screen.getByTestId('icon-#comment')).toBeTruthy();
        expect(screen.getByTestId('icon-#blocking-rule')).toBeTruthy();
        expect(screen.getByRole('checkbox')).toBeTruthy();
    });
});
