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
    parseRuleLines,
    classifyRule,
    RuleIconType,
    groupLines,
    filterGroups,
} from '../../../../../../Extension/src/pages/options/components/UserRules/rule-parser';

describe('parseRuleLines', () => {
    it('returns no lines for empty or whitespace-only input', () => {
        expect(parseRuleLines('')).toHaveLength(0);
        expect(parseRuleLines('  \n  \n\t')).toHaveLength(0);
    });

    it('trims leading/trailing whitespace before display', () => {
        const [line] = parseRuleLines('   ||example.org^   ');
        expect(line!.trimmedText).toBe('||example.org^');
    });

    it('splits on \\n, \\r\\n and \\r', () => {
        const lines = parseRuleLines('||a.com^\r\n||b.com^\r||c.com^');
        expect(lines).toHaveLength(3);
    });

    it('parses comments and rules as independent flat items', () => {
        const input = ['! one', '! two', '||example.org^'].join('\n');
        const lines = parseRuleLines(input);
        expect(lines).toHaveLength(3);
        expect(lines[0]!.trimmedText).toBe('! one');
        expect(lines[0]!.isComment).toBe(true);
        expect(lines[1]!.trimmedText).toBe('! two');
        expect(lines[1]!.isComment).toBe(true);
        expect(lines[2]!.trimmedText).toBe('||example.org^');
        expect(lines[2]!.isComment).toBe(false);
    });

    it('skips blank lines', () => {
        const input = ['! header', '', '||example.org^'].join('\n');
        const lines = parseRuleLines(input);
        expect(lines).toHaveLength(2);
        expect(lines[0]!.trimmedText).toBe('! header');
        expect(lines[1]!.trimmedText).toBe('||example.org^');
    });

    it('handles 1000 rules without error', () => {
        const rules = Array.from({ length: 1000 }, (_, i) => `||r-${i}.com^`).join('\n');
        expect(parseRuleLines(rules)).toHaveLength(1000);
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

describe('groupLines', () => {
    const makeLine = (text: string, lineIndex = 0, isComment = false) => ({
        text,
        trimmedText: text,
        lowerTrimmedText: text.toLowerCase(),
        isComment,
        isBlank: false,
        lineIndex,
    });

    it('groups consecutive comment lines into a single block', () => {
        const lines = [
            makeLine('! header', 0, true),
            makeLine('! description', 1, true),
            makeLine('||example.org^', 2),
        ];
        const groups = groupLines(lines);
        expect(groups).toHaveLength(2);
        expect(groups[0]!.isComment).toBe(true);
        expect(groups[0]!.lines).toHaveLength(2);
        expect(groups[0]!.lines[0]!.trimmedText).toBe('! header');
        expect(groups[0]!.lines[1]!.trimmedText).toBe('! description');
        expect(groups[1]!.isComment).toBe(false);
        expect(groups[1]!.lines[0]!.trimmedText).toBe('||example.org^');
    });

    it('keeps each rule as its own single-line group', () => {
        const lines = [
            makeLine('||a.com^', 0),
            makeLine('||b.com^', 1),
            makeLine('||c.com^', 2),
        ];
        const groups = groupLines(lines);
        expect(groups).toHaveLength(3);
        groups.forEach((g) => {
            expect(g.isComment).toBe(false);
            expect(g.lines).toHaveLength(1);
        });
    });

    it('splits comment blocks separated by rules', () => {
        const lines = [
            makeLine('! block 1', 0, true),
            makeLine('||example.org^', 1),
            makeLine('! block 2', 2, true),
            makeLine('! still block 2', 3, true),
        ];
        const groups = groupLines(lines);
        expect(groups).toHaveLength(3);
        expect(groups[0]!.isComment).toBe(true);
        expect(groups[0]!.lines).toHaveLength(1);
        expect(groups[1]!.isComment).toBe(false);
        expect(groups[2]!.isComment).toBe(true);
        expect(groups[2]!.lines).toHaveLength(2);
    });

    it('returns empty array for empty input', () => {
        expect(groupLines([])).toHaveLength(0);
    });

    it('uses first comment line index as group lineIndex', () => {
        const lines = [
            makeLine('||a.com^', 5),
            makeLine('! c1', 6, true),
            makeLine('! c2', 7, true),
        ];
        const groups = groupLines(lines);
        expect(groups[1]!.lineIndex).toBe(6);
    });
});

describe('filterGroups', () => {
    const makeGroup = (
        texts: string[],
        isComment: boolean,
        lineIndex = 0,
    ) => ({
        lines: texts.map((t, i) => ({
            text: t,
            trimmedText: t,
            lowerTrimmedText: t.toLowerCase(),
            isComment,
            isBlank: false,
            lineIndex: lineIndex + i,
        })),
        isComment,
        lineIndex,
    });

    it('returns all groups when search term is empty', () => {
        const groups = [makeGroup(['||a.com^'], false)];
        expect(filterGroups(groups, '')).toHaveLength(1);
    });

    it('filters to only matching groups', () => {
        const groups = [
            makeGroup(['||example.com^'], false),
            makeGroup(['||other.com^'], false),
            makeGroup(['! example comment'], true),
        ];
        const result = filterGroups(groups, 'example');
        expect(result).toHaveLength(2);
        expect(result[0]!.lines[0]!.trimmedText).toBe('||example.com^');
        expect(result[1]!.lines[0]!.trimmedText).toBe('! example comment');
    });

    it('keeps entire comment block if any line matches', () => {
        const groups = [
            makeGroup(['! header', '! Block ads', '! footer'], true, 0),
            makeGroup(['||other.com^'], false, 3),
        ];
        const result = filterGroups(groups, 'ads');
        expect(result).toHaveLength(1);
        expect(result[0]!.isComment).toBe(true);
        expect(result[0]!.lines).toHaveLength(3);
    });

    it('performs case-insensitive matching', () => {
        const groups = [makeGroup(['||EXAMPLE.com^'], false)];
        expect(filterGroups(groups, 'example')).toHaveLength(1);
    });
});
