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
 * A logical grouping of one or more parsed lines rendered as a single list item.
 *
 * A group consists of zero or more comment lines followed by an optional rule
 * line. If `ruleLine` is `null`, the group represents standalone comments not
 * associated with any rule.
 */
export interface RuleGroup {
    /**
     * Unique identifier for React key derivation, based on the `lineIndex` of
     * the first line in the group.
     */
    id: string;

    /**
     * Consecutive comment lines preceding the rule (may be empty).
     */
    commentLines: ParsedRuleLine[];

    /**
     * The actual rule line, or `null` for standalone comment blocks.
     */
    ruleLine: ParsedRuleLine | null;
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
 * Parses a raw user rules string into an array of {@link RuleGroup}s suitable
 * for list rendering.
 *
 * Splitting is performed on `\n`, `\r\n`, and `\r` line endings. Blank lines are
 * skipped. Consecutive comment lines immediately preceding a rule are grouped
 * with that rule. Trailing comments (not followed by a rule) form a standalone
 * comment group.
 *
 * @param rulesText Raw user rules string (newline-separated).
 *
 * @returns Array of rule groups. Returns an empty array when the input contains
 * no non-blank lines.
 */
export function groupRuleLines(rulesText: string): RuleGroup[] {
    if (!rulesText.trim()) {
        return [];
    }

    const rawLines = rulesText.split(/\r\n|\r|\n/);
    const parsedLines = rawLines.map((line, index) => parseLine(line, index));

    const groups: RuleGroup[] = [];
    let pendingComments: ParsedRuleLine[] = [];

    for (const line of parsedLines) {
        if (line.isBlank) {
            if (pendingComments.length > 0) {
                groups.push({
                    id: `group-${pendingComments[0]!.lineIndex}`,
                    commentLines: pendingComments,
                    ruleLine: null,
                });
                pendingComments = [];
            }
            continue;
        }

        if (line.isComment) {
            pendingComments.push(line);
            continue;
        }

        groups.push({
            id: `group-${pendingComments.length > 0 ? pendingComments[0]!.lineIndex : line.lineIndex}`,
            commentLines: pendingComments,
            ruleLine: line,
        });
        pendingComments = [];
    }

    if (pendingComments.length > 0) {
        groups.push({
            id: `group-${pendingComments[0]!.lineIndex}`,
            commentLines: pendingComments,
            ruleLine: null,
        });
    }

    return groups;
}
