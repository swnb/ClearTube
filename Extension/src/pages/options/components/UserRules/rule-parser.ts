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

/**
 * Visual icon type for a rule list item.
 */
export enum RuleIconType {
    /**
     * Standard blocking rule (e.g. `||example.org^`).
     */
    Blocking = 'blocking',

    /**
     * Exclusion (allowlist) rule starting with `@@`.
     */
    Exclusion = 'exclusion',

    /**
     * Custom rule with modifiers/content after the `^` separator.
     */
    Custom = 'custom',

    /**
     * Comment block.
     */
    Comment = 'comment',
}

/**
 * A single line parsed from the raw user rules text.
 */
export interface ParsedRuleLine {
    /**
     * Raw line content (untrimmed).
     */
    text: string;

    /**
     * Whitespace-trimmed text for display.
     */
    trimmedText: string;

    /**
     * Lowercased version of {@link trimmedText}, cached at parse time
     * to avoid repeated allocations during case-insensitive filtering.
     */
    lowerTrimmedText: string;

    /**
     * Whether the line starts with `!` (comment marker).
     */
    isComment: boolean;

    /**
     * Whether the line is empty or contains only whitespace.
     */
    isBlank: boolean;

    /**
     * 0-based position in the original text.
     */
    lineIndex: number;
}

/**
 * A group of one or more consecutive lines of the same kind.
 *
 * Rules are always single-line groups. Comment blocks are groups of
 * one or more consecutive comment lines — the block is displayed
 * together and filtered as one unit.
 */
export interface RuleLineGroup {
    /**
     * All lines in this group. For rules, exactly one line. For comment
     * groups, one or more consecutive comment lines in document order.
     */
    lines: ParsedRuleLine[];

    /**
     * Whether this group is a comment block (true) or a rule (false).
     */
    isComment: boolean;

    /**
     * 0-based position of the first line in the group (used as React key).
     */
    lineIndex: number;
}

/**
 * Comment line marker prefix.
 */
const COMMENT_MARKER = '!';

/**
 * Exclusion (allowlist) rule marker prefix.
 */
const EXCLUSION_MARKER = '@@';

/**
 * Rule separator character.
 */
const SEPARATOR = '^';

/**
 * Parses a single raw text line into a {@link ParsedRuleLine}.
 *
 * Note: This is very basic parsing and will be improved when syntax highlighting will be available.
 *
 * @param text Raw line content.
 * @param lineIndex 0-based position in the original text.
 *
 * @returns Parsed line descriptor.
 */
export function parseLine(text: string, lineIndex: number): ParsedRuleLine {
    const trimmedText = text.trim();
    const isBlank = trimmedText.length === 0;
    const isComment = !isBlank && trimmedText.startsWith(COMMENT_MARKER);

    return {
        text,
        trimmedText,
        lowerTrimmedText: trimmedText.toLowerCase(),
        isComment,
        isBlank,
        lineIndex,
    };
}

/**
 * Classifies a rule line into a {@link RuleIconType} for icon selection.
 *
 * Order matters: exclusion (`@@`) is checked before the custom/blocking
 * distinction so that allowlist rules with modifiers are still exclusion.
 *
 * @param ruleText Trimmed rule text.
 *
 * @returns The icon type for the rule.
 */
export function classifyRule(ruleText: string): RuleIconType {
    if (ruleText.startsWith(EXCLUSION_MARKER)) {
        return RuleIconType.Exclusion;
    }

    const separatorIndex = ruleText.indexOf(SEPARATOR);
    const hasContentAfterSeparator = separatorIndex !== -1
        && separatorIndex < ruleText.length - 1;

    if (hasContentAfterSeparator) {
        return RuleIconType.Custom;
    }

    return RuleIconType.Blocking;
}

/**
 * Parses a raw user rules string into a flat array of {@link ParsedRuleLine}s
 * suitable for list rendering.
 *
 * Splitting is performed on `\n`, `\r\n`, and `\r` line endings. Blank lines are
 * skipped.
 *
 * @param rulesText Raw user rules string (newline-separated).
 *
 * @returns Array of parsed lines. Returns an empty array when the input contains
 * no non-blank lines.
 */
export function parseRuleLines(rulesText: string): ParsedRuleLine[] {
    if (!rulesText.trim()) {
        return [];
    }

    const rawLines = rulesText.split(/\r\n|\r|\n/);
    return rawLines
        .map((line, index) => parseLine(line, index))
        .filter((line) => !line.isBlank);
}

/**
 * Groups consecutive comment lines from a flat {@link ParsedRuleLine} array
 * into {@link RuleLineGroup} items.
 *
 * Each rule line becomes its own single-line group. Consecutive comment lines
 * are merged into a single group so that the whole comment block is displayed
 * together and filtered as one unit.
 *
 * @param lines Flat array of parsed lines (as returned by {@link parseRuleLines}).
 *
 * @returns Array of line groups.
 */
export function groupLines(lines: ParsedRuleLine[]): RuleLineGroup[] {
    if (lines.length === 0) {
        return [];
    }

    const groups: RuleLineGroup[] = [];
    let pendingCommentLines: ParsedRuleLine[] = [];

    const flushComments = () => {
        const firstCommentLineIndex = pendingCommentLines[0]?.lineIndex;
        if (firstCommentLineIndex === undefined) {
            return;
        }
        groups.push({
            lines: [...pendingCommentLines],
            isComment: true,
            lineIndex: firstCommentLineIndex,
        });
        pendingCommentLines = [];
    };

    for (const line of lines) {
        if (line.isComment) {
            pendingCommentLines.push(line);
        } else {
            flushComments();
            groups.push({
                lines: [line],
                isComment: false,
                lineIndex: line.lineIndex,
            });
        }
    }

    flushComments();
    return groups;
}

/**
 * Filters rule line groups by a search term (case-insensitive substring match).
 *
 * A group is kept if **any** of its lines contains the search term. This means
 * a multi-line comment block is shown in its entirety whenever at least one
 * of its lines matches.
 *
 * @param groups Array of rule line groups.
 * @param searchTerm Search term (empty string returns all groups).
 *
 * @returns Filtered array of rule line groups.
 */
export function filterGroups(
    groups: RuleLineGroup[],
    searchTerm: string,
): RuleLineGroup[] {
    const lowerSearch = searchTerm.trim().toLowerCase();
    if (!lowerSearch) {
        return groups;
    }

    return groups.filter((group) => group.lines.some(
        (line) => line.lowerTrimmedText.includes(lowerSearch),
    ));
}
