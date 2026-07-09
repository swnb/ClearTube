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
    useContext,
    useMemo,
    useRef,
    useCallback,
    useEffect,
    useState,
} from 'react';

import classNames from 'classnames';
import { useVirtualizer } from '@tanstack/react-virtual';
import { debounce } from 'lodash-es';

import { translator } from '../../../../common/translators/translator';
import { Icon } from '../../../common/components/ui/Icon';
import { CloseIcon } from '../../../common/components/ui/CloseIcon';
import { messenger } from '../../../services/messenger';
import { logger } from '../../../../common/logger';
import { NotifierType } from '../../../../common/constants';
import { NoSearchMatch } from '../common/NoSearchMatch';
import { userRulesEditorStore } from '../../../common/components/UserRulesEditor/UserRulesEditorStore';

import {
    filterGroups,
    groupLines,
    parseRuleLines,
} from './rule-parser';
import {
    ESTIMATED_ROW_HEIGHT_PX,
    ICON_HEIGHT_PX,
    LINE_HEIGHT_PX,
    ROW_PADDING_PX,
} from './rule-row-constants';
import { RuleRow } from './RuleRow';
import { HighlighterStatus, useRuleHighlighter } from './rule-highlighter';

import styles from './UserRulesList.module.pcss';

/**
 * Debounce delay in milliseconds for search input before applying the filter.
 */
const SEARCH_DEBOUNCE_MS = 150;

/**
 * Read-only user rules list with a functional search box and "Create
 * rule" button. Rules are parsed into groups and rendered as a virtualized
 * list; an empty rules set shows a placeholder.
 *
 * @param props Component props.
 * @param props.disabled Whether the list is disabled (grayed out) when user rules are toggled off.
 * @param props.initialRules Optional preloaded rules string. When provided, it is used as the
 * initial content instead of fetching from the background, enabling optimistic
 * rendering after the Edit → View toggle without waiting for the save to complete.
 */
export const UserRulesList: FC<{ disabled?: boolean; initialRules?: string }> = ({
    disabled = false,
    initialRules,
}) => {
    const [userRules, setUserRules] = useState(initialRules ?? '');
    const { setUserRulesExportAvailableState } = useContext(userRulesEditorStore);
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
    const { renderer: highlightHtml, status: highlighterStatus } = useRuleHighlighter();

    // Stable debounced setter — intentionally lives for the component's
    // lifetime via empty deps to avoid re-creating the debounce timer on
    // every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const setSearchTermDebounced = useCallback(
        debounce((value: string) => {
            setDebouncedSearchTerm(value);
        }, SEARCH_DEBOUNCE_MS),
        [],
    );

    useEffect(() => {
        return () => {
            setSearchTermDebounced.cancel();
        };
    }, [setSearchTermDebounced]);

    useEffect(() => {
        // When initial rules are provided (optimistic Edit → View transition),
        // skip the background fetch — the content is already the latest.
        if (initialRules !== undefined) {
            return;
        }

        // FIXME (AG-54949): Make sure we can handle big amount of rules e.g. 100k+ rules.
        // This would require chunk fetch from background and possibly other optimizations.
        const fetchUserRules = async () => {
            try {
                const { userRules: rules } = await messenger.getUserRulesEditorData();
                setUserRules(rules);
                setUserRulesExportAvailableState(rules.trim().length > 0);
            } catch (error) {
                logger.error('[ext.UserRulesList]: Failed to fetch user rules data:', error);
            }
        };

        fetchUserRules();
        // One-shot signal on mount to skip the background fetch.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Keep the list in sync with the background user filter so it refreshes
    // after imports/deletes performed from the header UserRulesMenu.
    useEffect(() => {
        let cancelled = false;

        const removeListenerRef: { current?: () => void } = {};

        const refetch = async () => {
            try {
                const { userRules: rules } = await messenger.getUserRulesEditorData();
                if (!cancelled) {
                    setUserRules(rules);
                    setUserRulesExportAvailableState(rules.trim().length > 0);
                }
            } catch (error) {
                if (!cancelled) {
                    logger.error('[ext.UserRulesList]: Failed to refresh user rules:', error);
                }
            }
        };

        (async () => {
            const cleanup = await messenger.createEventListener(
                [NotifierType.UserFilterUpdated],
                refetch,
            );
            if (!cancelled) {
                removeListenerRef.current = cleanup;
            } else {
                cleanup();
            }
        })();

        return () => {
            cancelled = true;
            removeListenerRef.current?.();
        };
    }, [setUserRulesExportAvailableState]);
    const lines = useMemo(() => parseRuleLines(userRules), [userRules]);
    const groups = useMemo(() => groupLines(lines), [lines]);
    const ruleGroups = useMemo(
        () => filterGroups(groups, debouncedSearchTerm),
        [groups, debouncedSearchTerm],
    );

    const scrollAreaRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    const virtualizer = useVirtualizer({
        count: ruleGroups.length,
        getScrollElement: () => scrollAreaRef.current,
        estimateSize: useCallback(
            (index: number) => {
                const group = ruleGroups[index];
                if (!group) {
                    return ESTIMATED_ROW_HEIGHT_PX;
                }
                if (group.isComment) {
                    // Comment: icon (24px) + lineCount * lineHeight (20px each) + padding (16px)
                    // The icon sits alongside the first line; total height is driven
                    // by the text block height, capped at icon height.
                    const commentTextHeight = Math.max(
                        group.lines.length * LINE_HEIGHT_PX,
                        ICON_HEIGHT_PX,
                    );
                    return commentTextHeight + ROW_PADDING_PX;
                }
                return ESTIMATED_ROW_HEIGHT_PX;
            },
            [ruleGroups],
        ),
    });

    /**
     * Force the virtualizer to remeasure all rows whenever the filtered rule
     * groups change. Uses {@link requestAnimationFrame} inside
     * {@link useEffect} so that {@code measureElement} refs (backed by
     * {@code ResizeObserver}) have time to capture real DOM sizes before we
     * recalculate positions.
     */
    useEffect(() => {
        const raf = requestAnimationFrame(() => {
            virtualizer.measure();
        });
        return () => cancelAnimationFrame(raf);
    }, [ruleGroups, virtualizer]);

    const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const { value } = event.target;
        setSearchTerm(value);
        setSearchTermDebounced(value);
    };

    const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Escape') {
            handleClearSearch();
        }
    };

    const handleClearSearch = () => {
        setSearchTerm('');
        setSearchTermDebounced.cancel();
        setDebouncedSearchTerm('');
        searchInputRef.current?.focus();
    };

    const renderBody = () => {
        if (ruleGroups.length === 0) {
            // Only show "no match" when the unfiltered list had rules that
            // were filtered out; otherwise there were never any rules.
            if (groups.length > 0 && searchTerm.trim()) {
                return (
                    <NoSearchMatch
                        message={translator.getMessage('options_user_rules_no_match')}
                    />
                );
            }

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
                                key={group.lineIndex}
                                data-index={virtualItem.index}
                                ref={virtualizer.measureElement}
                                className={styles.virtualRow}
                                // Per-item offset is computed by the virtualizer at runtime.
                                style={{ transform: `translateY(${virtualItem.start}px)` }}
                            >
                                <RuleRow
                                    group={group}
                                    searchTerm={searchTerm}
                                    highlightHtml={highlightHtml ?? undefined}
                                />
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <div className={classNames(styles.container, disabled && styles.disabled)}>
            {highlighterStatus === HighlighterStatus.Loading
                && ruleGroups.length > 0
                && searchTerm.trim().length === 0 && (
                <div className={styles.highlightLoading} role="status">
                    {translator.getMessage('options_user_rules_highlight_loading')}
                </div>
            )}
            <div className={styles.toolbar}>
                <div className={styles.searchWrapper}>
                    <input
                        ref={searchInputRef}
                        type="text"
                        className={styles.search}
                        placeholder={translator.getMessage('options_user_rules_search_placeholder')}
                        aria-label={translator.getMessage('options_user_rules_search_placeholder')}
                        value={searchTerm}
                        onChange={handleSearchChange}
                        onKeyDown={handleSearchKeyDown}
                    />
                    {searchTerm && (
                        <button
                            type="button"
                            className={styles.clearButton}
                            onClick={handleClearSearch}
                            aria-label={translator.getMessage('options_user_rules_clear_search')}
                            aria-keyshortcuts="Escape"
                        >
                            <CloseIcon className={styles.clearIcon} />
                        </button>
                    )}
                </div>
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
