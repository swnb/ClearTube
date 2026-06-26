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

vi.mock(
    '../../../../../../Extension/src/pages/options/components/UserRules/RuleRow.module.pcss',
    () => ({
        default: {
            row: 'row',
            comment: 'comment',
            commentLine: 'commentLine',
            rule: 'rule',
            ruleText: 'ruleText',
            icon: 'icon',
            checkbox: 'checkbox',
            highlight: 'highlight',
        },
    }),
);

vi.mock('../../../../../../Extension/src/pages/common/components/ui/Icon', () => ({
    Icon: ({ id }: { id: string }) => React.createElement('svg', { 'data-testid': `icon-${id}` }),
}));

const makeLine = (
    text: string,
    { lineIndex = 0, isComment = false }: { lineIndex?: number; isComment?: boolean } = {},
) => ({
    text,
    trimmedText: text,
    lowerTrimmedText: text.toLowerCase(),
    isComment,
    isBlank: false,
    lineIndex,
});

const makeGroup = (
    texts: string[],
    { isComment = false, lineIndex = 0 }: { isComment?: boolean; lineIndex?: number } = {},
) => ({
    lines: texts.map((t, i) => makeLine(t, { lineIndex: lineIndex + i, isComment })),
    isComment,
    lineIndex,
});

describe('RuleRow', () => {
    afterEach(() => {
        cleanup();
    });

    it('renders a blocking rule with checkbox and blocking icon', () => {
        render(<RuleRow group={makeGroup(['||example.org^'])} />);
        expect(screen.getByText('||example.org^')).toBeTruthy();
        expect(screen.getByTestId('icon-#blocking-rule')).toBeTruthy();
        expect(screen.getByRole('checkbox')).toBeTruthy();
    });

    it('renders an exclusion icon for @@ rules', () => {
        render(<RuleRow group={makeGroup(['@@||example.org^'])} />);
        expect(screen.getByTestId('icon-#exclusion-rule')).toBeTruthy();
    });

    it('renders a custom icon for rules with content after ^', () => {
        render(<RuleRow group={makeGroup(['||example.org^$dnsrewrite=example1.org'])} />);
        expect(screen.getByTestId('icon-#custom-rule')).toBeTruthy();
    });

    it('renders a comment with comment icon and no checkbox', () => {
        render(<RuleRow group={makeGroup(['! just a comment'], { isComment: true })} />);
        expect(screen.getByText('! just a comment')).toBeTruthy();
        expect(screen.getByTestId('icon-#comment')).toBeTruthy();
        expect(screen.queryByRole('checkbox')).toBeNull();
    });

    it('renders all lines in a multi-line comment block', () => {
        render(<RuleRow group={makeGroup(['! header', '! description'], { isComment: true })} />);
        expect(screen.getByText('! header')).toBeTruthy();
        expect(screen.getByText('! description')).toBeTruthy();
        expect(screen.getByTestId('icon-#comment')).toBeTruthy();
    });

    it('highlights matching text in rule', () => {
        render(<RuleRow group={makeGroup(['||example.com^'])} searchTerm="example" />);
        const highlighted = screen.getByText('example');
        expect(highlighted).toBeTruthy();
        expect(highlighted.className).toContain('highlight');
    });

    it('highlights matching text in comments', () => {
        render(<RuleRow group={makeGroup(['! Block ads'], { isComment: true })} searchTerm="ads" />);
        const highlighted = screen.getByText('ads');
        expect(highlighted).toBeTruthy();
        expect(highlighted.className).toContain('highlight');
    });

    it('highlights match in any line of a multi-line comment', () => {
        render(
            <RuleRow
                group={makeGroup(['! header', '! match here', '! footer'], { isComment: true })}
                searchTerm="match"
            />,
        );
        const highlighted = screen.getByText('match');
        expect(highlighted).toBeTruthy();
        expect(highlighted.className).toContain('highlight');
        // All lines still rendered
        expect(screen.getByText('! header')).toBeTruthy();
        expect(screen.getByText('! footer')).toBeTruthy();
    });

    it('renders without highlighting when searchTerm is empty', () => {
        render(<RuleRow group={makeGroup(['||example.com^'])} searchTerm="" />);
        expect(screen.getByText('||example.com^')).toBeTruthy();
    });
});
