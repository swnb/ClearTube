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

import { Icon } from '../../../common/components/ui/Icon';
import { Highlight } from '../../../common/components/ui/Highlight';

import {
    type RuleLineGroup,
    RuleIconType,
    classifyRule,
} from './rule-parser';

import styles from './RuleRow.module.pcss';

/**
 * Maps a {@link RuleIconType} to its sprite symbol id.
 */
const RULE_ICON_ID: Record<RuleIconType, string> = {
    [RuleIconType.Blocking]: '#blocking-rule',
    [RuleIconType.Exclusion]: '#exclusion-rule',
    [RuleIconType.Custom]: '#custom-rule',
    [RuleIconType.Comment]: '#comment',
};

/**
 * Props for the {@link RuleRow} component.
 */
interface RuleRowProps {
    /**
     * The rule line group to render.
     */
    group: RuleLineGroup;

    /**
     * Search term for highlighting (optional).
     */
    searchTerm?: string;
}

/**
 * Renders a single rule or comment block as a list row.
 *
 * Comment groups render a comment icon and all comment lines stacked vertically.
 * Rule groups render a non-functional checkbox, a rule-type icon, and the rule text.
 *
 * @param props Component props.
 *
 * @returns React element representing the row.
 */
export const RuleRow: React.FC<RuleRowProps> = ({ group, searchTerm = '' }) => {
    const { isComment, lines } = group;
    const term = searchTerm.trim();

    if (isComment) {
        return (
            <div className={styles.row}>
                <div className={styles.comment}>
                    <Icon
                        id={RULE_ICON_ID[RuleIconType.Comment]}
                        className={styles.icon}
                        aria-hidden="true"
                    />
                    <div className={styles.commentText}>
                        {lines.map((line) => (
                            <span key={line.lineIndex} className={styles.commentLine}>
                                <Highlight
                                    text={line.trimmedText}
                                    term={term}
                                    highlightClassName={styles.highlight}
                                />
                            </span>
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    // Non-comment groups always contain exactly one line.
    const ruleLine = lines[0];
    if (!ruleLine) {
        return null;
    }
    const ruleIconType = classifyRule(ruleLine.trimmedText);

    return (
        <div className={styles.row}>
            <div className={styles.rule}>
                <input
                    type="checkbox"
                    defaultChecked
                    className={styles.checkbox}
                    aria-label={ruleLine.trimmedText}
                />
                <Icon
                    id={RULE_ICON_ID[ruleIconType]}
                    className={styles.icon}
                    aria-hidden="true"
                />
                <span className={styles.ruleText}>
                    <Highlight
                        text={ruleLine.trimmedText}
                        term={term}
                        highlightClassName={styles.highlight}
                    />
                </span>
            </div>
        </div>
    );
};
