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

import {
    type RuleGroup,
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
     * The rule group to render.
     */
    group: RuleGroup;
}

/**
 * Renders a single rule group as a list row.
 *
 * A group may contain a merged comment block (one comment icon plus one line per
 * comment) and/or a single rule line (a non-functional checkbox, a rule-type
 * icon, and the trimmed rule text). Standalone comment groups render only the
 * comment block and no checkbox.
 *
 * @param props Component props.
 *
 * @returns React element representing the rule row.
 */
export const RuleRow: React.FC<RuleRowProps> = ({ group }) => {
    const { commentLines, ruleLine } = group;
    const ruleIconType = ruleLine ? classifyRule(ruleLine.trimmedText) : null;

    return (
        <div className={styles.row}>
            {commentLines.length > 0 && (
                <div className={styles.comment}>
                    <Icon
                        id={RULE_ICON_ID[RuleIconType.Comment]}
                        className={styles.icon}
                        aria-hidden="true"
                    />
                    <div className={styles.commentText}>
                        {commentLines.map((comment) => (
                            <span
                                key={comment.lineIndex}
                                className={styles.commentLine}
                            >
                                {comment.trimmedText}
                            </span>
                        ))}
                    </div>
                </div>
            )}
            {ruleLine && ruleIconType && (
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
                        {ruleLine.trimmedText}
                    </span>
                </div>
            )}
        </div>
    );
};
