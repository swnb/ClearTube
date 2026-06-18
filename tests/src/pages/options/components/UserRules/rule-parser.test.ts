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
    describe,
    it,
    expect,
} from 'vitest';

import {
    groupRuleLines,
    classifyRule,
    RuleIconType,
} from '../../../../../../Extension/src/pages/options/components/UserRules/rule-parser';

describe('groupRuleLines', () => {
    it('returns no groups for empty or whitespace-only input', () => {
        expect(groupRuleLines('')).toHaveLength(0);
        expect(groupRuleLines('  \n  \n\t')).toHaveLength(0);
    });

    it('trims leading/trailing whitespace before display', () => {
        const [group] = groupRuleLines('   ||example.org^   ');
        expect(group!.ruleLine?.trimmedText).toBe('||example.org^');
    });

    it('splits on \\n, \\r\\n and \\r', () => {
        const groups = groupRuleLines('||a.com^\r\n||b.com^\r||c.com^');
        expect(groups).toHaveLength(3);
    });

    it('groups consecutive comment lines with the following rule', () => {
        const input = ['! one', '! two', '||example.org^'].join('\n');
        const groups = groupRuleLines(input);
        expect(groups).toHaveLength(1);
        expect(groups[0]!.commentLines).toHaveLength(2);
        expect(groups[0]!.ruleLine?.trimmedText).toBe('||example.org^');
    });

    it('treats trailing comments (no following rule) as a standalone group', () => {
        const groups = groupRuleLines('! standalone');
        expect(groups).toHaveLength(1);
        expect(groups[0]!.ruleLine).toBeNull();
        expect(groups[0]!.commentLines).toHaveLength(1);
    });

    it('flushes pending comments as standalone group on blank line', () => {
        const input = ['! header', '', '||example.org^'].join('\n');
        const groups = groupRuleLines(input);
        expect(groups).toHaveLength(2);
        expect(groups[0]!.ruleLine).toBeNull();
        expect(groups[1]!.commentLines).toHaveLength(0);
        expect(groups[1]!.ruleLine?.trimmedText).toBe('||example.org^');
    });

    it('handles 1000 rules without error', () => {
        const rules = Array.from({ length: 1000 }, (_, i) => `||r-${i}.com^`).join('\n');
        expect(groupRuleLines(rules)).toHaveLength(1000);
    });

    it('produces stable unique ids', () => {
        const groups = groupRuleLines('||a.com^\n||b.com^');
        expect(groups[0]!.id).not.toBe(groups[1]!.id);
    });
});

describe('classifyRule', () => {
    it('classifies exclusion rules (starting with @@) even with caret content', () => {
        expect(classifyRule('@@||example.org^')).toBe(RuleIconType.Exclusion);
        expect(classifyRule('@@||example.org^$third-party')).toBe(RuleIconType.Exclusion);
    });

    it('classifies custom rules (characters after ^)', () => {
        expect(classifyRule('||example.org^$dnsrewrite=example1.org')).toBe(RuleIconType.Custom);
    });

    it('classifies blocking rules (caret is last char or no caret)', () => {
        expect(classifyRule('||example.org^')).toBe(RuleIconType.Blocking);
        expect(classifyRule('||example.org')).toBe(RuleIconType.Blocking);
    });
});
