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

import React, {
    type FC,
    useMemo,
    useRef,
    useCallback,
    useEffect,
    useState,
} from 'react';

import classNames from 'classnames';
import { useVirtualizer } from '@tanstack/react-virtual';

import { translator } from '../../../../common/translators/translator';
import { Icon } from '../../../common/components/ui/Icon';
import { messenger } from '../../../services/messenger';
import { logger } from '../../../../common/logger';

import { groupRuleLines } from './rule-parser';
import { RuleRow } from './RuleRow';

import styles from './UserRulesList.module.pcss';

/**
 * Estimated height (px) of a single rule row, used by the virtualizer as an
 * initial guess before actual measurements are available.
 */
const ESTIMATED_ROW_HEIGHT_PX = 44;

/**
 * Read-only user rules list with a (non-functional) search box and "Create
 * rule" button. Rules are parsed into groups and rendered as a virtualized
 * list; an empty rules set shows a placeholder.
 *
 * @param props Component props.
 * @param props.disabled Whether the list is disabled (grayed out) when user rules are toggled off.
 */
export const UserRulesList: FC<{ disabled?: boolean }> = ({ disabled = false }) => {
    const [userRules, setUserRules] = useState('');

    useEffect(() => {
        // FIXME (AG-54949): Make sure we can handle big amount of rules e.g. 100k+ rules.
        // This would require chunk fetch from background and possibly other optimizations.
        const fetchUserRules = async () => {
            try {
                const { userRules: rules } = await messenger.getUserRulesEditorData();
                setUserRules(rules);
            } catch (error) {
                logger.error('[ext.UserRulesList]: Failed to fetch user rules data:', error);
            }
        };

        fetchUserRules();
    }, []);

    const ruleGroups = useMemo(() => groupRuleLines(userRules), [userRules]);

    const scrollAreaRef = useRef<HTMLDivElement>(null);

    const virtualizer = useVirtualizer({
        count: ruleGroups.length,
        getScrollElement: () => scrollAreaRef.current,
        estimateSize: useCallback(() => ESTIMATED_ROW_HEIGHT_PX, []),
    });

    const renderBody = () => {
        if (ruleGroups.length === 0) {
            return (
                <div className={styles.placeholder}>
                    {translator.getMessage('options_user_rules_empty_placeholder')}
                </div>
            );
        }

        const virtualItems = virtualizer.getVirtualItems();

        return (
            <div
                ref={scrollAreaRef}
                className={styles.scrollArea}
            >
                <div
                    className={styles.virtualList}
                    // Total size is computed by the virtualizer at runtime.
                    style={{ height: `${virtualizer.getTotalSize()}px` }}
                >
                    {virtualItems.map((virtualItem) => {
                        const group = ruleGroups[virtualItem.index];
                        if (!group) {
                            return null;
                        }
                        return (
                            <div
                                key={group.id}
                                data-index={virtualItem.index}
                                ref={virtualizer.measureElement}
                                className={styles.virtualRow}
                                // Per-item offset is computed by the virtualizer at runtime.
                                style={{ transform: `translateY(${virtualItem.start}px)` }}
                            >
                                <RuleRow group={group} />
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <div className={classNames(styles.container, disabled && styles.disabled)}>
            <div className={styles.toolbar}>
                <input
                    type="text"
                    className={styles.search}
                    placeholder={translator.getMessage('options_user_rules_search_placeholder')}
                    aria-label={translator.getMessage('options_user_rules_search_placeholder')}
                />
            </div>
            <button
                type="button"
                className={styles.createRule}
            >
                <Icon
                    id="#plus"
                    className={styles.createRuleIcon}
                    aria-hidden="true"
                />
                {translator.getMessage('options_user_rules_create_rule')}
            </button>
            {renderBody()}
        </div>
    );
};
