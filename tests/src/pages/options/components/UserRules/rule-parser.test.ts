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
    deleteLinesFromRules,
} from '../../../../../../Extension/src/pages/options/components/UserRules/rule-parser';

/**
 * Mirrors the `displayText` computation in `parseLine`: strips the `!off`
 * disabled marker or the leading comment marker (`!`/`#`) so tests build
 * `ParsedRuleLine` fixtures the same way the parser does.
 */
const computeDisplayText = (text: string, isComment: boolean) => {
    if (text.startsWith('!off')) {
        return text.replace(/^!off\s*/, '');
    }
    if (isComment) {
        return text.replace(/^[!#]\s*/, '');
    }
    return text;
};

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

    it('marks disabled (!off) rules as disabled', () => {
        const input = ['!off ||example.org^', '! a normal comment', '||example.com^', '!offer special'].join('\n');
        const lines = parseRuleLines(input);
        // A disabled rule is a rule, not a comment, and the marker is stripped for display.
        expect(lines[0]!.isDisabled).toBe(true);
        expect(lines[0]!.isComment).toBe(false);
        expect(lines[0]!.displayText).toBe('||example.org^');
        expect(lines[1]!.isDisabled).toBe(false);
        expect(lines[1]!.isComment).toBe(true);
        expect(lines[2]!.isDisabled).toBe(false);
        // `!offer` must not be treated as a disabled rule (boundary check).
        expect(lines[3]!.isDisabled).toBe(false);
        expect(lines[3]!.isComment).toBe(true);
    });

    it('recognizes a disabled rule even with whitespace after the `!`', () => {
        const input = ['! off ||example.org^', '!  off ||example.com^'].join('\n');
        const lines = parseRuleLines(input);
        expect(lines[0]!.isDisabled).toBe(true);
        expect(lines[0]!.isComment).toBe(false);
        expect(lines[0]!.displayText).toBe('||example.org^');
        expect(lines[1]!.isDisabled).toBe(true);
        expect(lines[1]!.displayText).toBe('||example.com^');
    });

    it('strips the leading marker from comment display text', () => {
        const lines = parseRuleLines(['! a regular comment', '#  a hosts comment'].join('\n'));
        expect(lines[0]!.isComment).toBe(true);
        expect(lines[0]!.displayText).toBe('a regular comment');
        expect(lines[1]!.isComment).toBe(true);
        expect(lines[1]!.displayText).toBe('a hosts comment');
    });

    it('treats a `#` line as a comment only when it is not a cosmetic rule', () => {
        const input = [
            '# this is a hosts-style comment',
            'example.org##.banner',
            '##.ad',
            '#@#.ad',
            '#%#//scriptlet("set-constant", "foo", "true")',
        ].join('\n');
        const lines = parseRuleLines(input);
        // Hashmark comment.
        expect(lines[0]!.isComment).toBe(true);
        expect(lines[0]!.displayText).toBe('this is a hosts-style comment');
        // Cosmetic rules must not be treated as comments.
        expect(lines[1]!.isComment).toBe(false);
        expect(lines[2]!.isComment).toBe(false);
        expect(lines[3]!.isComment).toBe(false);
        expect(lines[4]!.isComment).toBe(false);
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
    const makeLine = (text: string, lineIndex = 0, isComment = false) => {
        const displayText = computeDisplayText(text, isComment);
        return {
            text,
            trimmedText: text,
            displayText,
            lowerDisplayText: displayText.toLowerCase(),
            isComment,
            isDisabled: text.startsWith('!off'),
            isBlank: false,
            lineIndex,
        };
    };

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

    it('splits a comment block around a disabled (!off) rule', () => {
        const lines = [
            makeLine('! header', 0, true),
            makeLine('!off ||example.org^', 1),
            makeLine('! footer', 2, true),
        ];
        const groups = groupLines(lines);
        expect(groups).toHaveLength(3);
        expect(groups[0]!.isComment).toBe(true);
        expect(groups[1]!.isComment).toBe(false);
        expect(groups[1]!.lines[0]!.isDisabled).toBe(true);
        expect(groups[1]!.lines).toHaveLength(1);
        expect(groups[2]!.isComment).toBe(true);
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

    it('groups consecutive `!` and `#` comments into a single block', () => {
        const lines = [
            makeLine('! regular comment', 0, true),
            makeLine('# hosts comment', 1, true),
            makeLine('||example.org^', 2),
        ];
        const groups = groupLines(lines);
        expect(groups).toHaveLength(2);
        expect(groups[0]!.isComment).toBe(true);
        expect(groups[0]!.lines).toHaveLength(2);
        expect(groups[1]!.isComment).toBe(false);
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
        lines: texts.map((t, i) => {
            const displayText = computeDisplayText(t, isComment);
            return {
                text: t,
                trimmedText: t,
                displayText,
                lowerDisplayText: displayText.toLowerCase(),
                isComment,
                isDisabled: t.startsWith('!off'),
                isBlank: false,
                lineIndex: lineIndex + i,
            };
        }),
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

    it('does not match the stripped `!off` marker of a disabled rule', () => {
        // The `!off` marker is hidden in the row, so a search for `off` must not
        // match a disabled rule (otherwise the row shows no visible highlight).
        const groups = [makeGroup(['!off ||example.org^'], false)];
        expect(filterGroups(groups, 'off')).toHaveLength(0);
        // The visible content is still searchable.
        expect(filterGroups(groups, 'example')).toHaveLength(1);
    });

    it('does not match the stripped comment marker of a comment line', () => {
        // The `!`/`#` markers are hidden in the row, so searching for them must
        // not match comments that only contain the marker as matching text.
        const regularComment = [makeGroup(['! comment'], true)];
        const hostsComment = [makeGroup(['# comment'], true)];
        expect(filterGroups(regularComment, '!')).toHaveLength(0);
        expect(filterGroups(hostsComment, '#')).toHaveLength(0);
        // The visible content is still searchable.
        expect(filterGroups(regularComment, 'comment')).toHaveLength(1);
    });
});

describe('deleteLinesFromRules', () => {
    it('removes a single line by index and rejoins with \\n', () => {
        expect(deleteLinesFromRules('||a.com^\n||b.com^\n||c.com^', [1]))
            .toBe('||a.com^\n||c.com^');
    });

    it('removes multiple lines (a comment block) as a unit', () => {
        expect(deleteLinesFromRules('! c1\n! c2\n||a.com^', [0, 1]))
            .toBe('||a.com^');
    });

    it('preserves blank lines that are not targeted', () => {
        expect(deleteLinesFromRules('||a.com^\n\n||b.com^', [0]))
            .toBe('\n||b.com^');
    });

    it('preserves original CRLF/CR terminators of the kept lines', () => {
        expect(deleteLinesFromRules('||a.com^\r\n||b.com^\r||c.com^', [1]))
            .toBe('||a.com^\r\n||c.com^');
    });

    it('returns the input unchanged when no indices are given', () => {
        expect(deleteLinesFromRules('||a.com^\n||b.com^', [])).toBe('||a.com^\n||b.com^');
    });

    it('removing the only line yields an empty string', () => {
        expect(deleteLinesFromRules('||a.com^', [0])).toBe('');
    });
});
