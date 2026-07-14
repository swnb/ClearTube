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
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { debounce } from 'lodash-es';

import { translator } from '../../../../common/translators/translator';
import { Icon } from '../../../common/components/ui/Icon';
import { CloseIcon } from '../../../common/components/ui/CloseIcon';
import { messenger } from '../../../services/messenger';
import { logger } from '../../../../common/logger';
import { type NotificationParams, NotificationType } from '../../../common/types';
import { NotifierType } from '../../../../common/constants';
import { NoSearchMatch } from '../common/NoSearchMatch';
import { userRulesEditorStore } from '../../../common/components/UserRulesEditor/UserRulesEditorStore';

import {
    type RuleLineGroup,
    deleteLinesFromRules,
    filterGroups,
    groupLines,
    parseRuleLines,
    setRuleDisabled,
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
 * Debounce delay in milliseconds for persisting a rule enable/disable toggle
 * to the background storage.
 */
const TOGGLE_SAVE_DEBOUNCE_MS = 300;

/**
 * Read-only user rules list with a functional search box and "Create
 * rule" button. Rules are parsed into groups and rendered as a virtualized
 * list; an empty rules set shows a placeholder.
 *
 * @param props Component props.
 * @param props.disabled Whether the list is disabled (grayed out) when user rules are toggled off.
 * @param props.onCreateRule Callback invoked when the "Create rule" button is clicked.
 * @param props.onEditRule Callback invoked with a 0-based line index when a rule's Edit button is clicked.
 * @param props.addNotification Callback used to show a snackbar notification (e.g. after deleting a rule).
 */
export const UserRulesList: FC<{
    disabled?: boolean;
    onCreateRule?: () => void;
    onEditRule?: (lineIndex: number) => void;
    addNotification?: (params: NotificationParams) => string | null;
}> = ({
    disabled = false,
    onCreateRule,
    onEditRule,
    addNotification,
}) => {
    const [userRules, setUserRules] = useState('');
    const { setUserRulesExportAvailableState } = useContext(userRulesEditorStore);
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const { renderer: highlightHtml, status: highlighterStatus } = useRuleHighlighter();

    // Monotonic counter identifying the latest mutation. Each persistRules call
    // captures its own sequence number; a save/refetch round-trip only applies
    // its result if no newer mutation has started meanwhile. This prevents an
    // in-flight refetch from clobbering a more recent optimistic update (e.g.
    // rapid successive deletes).
    const mutationSeqRef = useRef(0);
    // Number of persistRules calls currently in flight. isSaving stays true
    // until the last one settles, keeping row buttons disabled throughout.
    const inFlightCountRef = useRef(0);
    // Always mirrors the latest userRules. Used by deferred callbacks (e.g. the
    // notification's Undo onClick) that would otherwise capture a stale value
    // through their closure.
    const userRulesRef = useRef(userRules);
    userRulesRef.current = userRules;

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

    // eslint-disable-next-line react-hooks/exhaustive-deps
    const saveToggleDebounced = useCallback(
        debounce((value: string, revertTo: string, mutationSeq: number) => {
            // A newer local mutation supersedes this queued toggle, so only the
            // latest optimistic text may be persisted or rolled back.
            if (mutationSeq !== mutationSeqRef.current) {
                return;
            }
            messenger.saveUserRules(value).catch((error: unknown) => {
                logger.error(
                    '[ext.UserRulesList]: Failed to save toggled user rules; reverting:',
                    error,
                );
                if (mutationSeq === mutationSeqRef.current) {
                    setUserRules(revertTo);
                    setUserRulesExportAvailableState(revertTo.trim().length > 0);
                }
            });
        }, TOGGLE_SAVE_DEBOUNCE_MS),
        [],
    );

    /**
     * Optimistically toggles a single rule's disabled state and persists the
     * change. On save failure the UI reverts to the previous text and the
     * error is logged.
     *
     * @param lineIndex Zero-based index of the raw line within the rules text.
     * @param disabled Whether the rule should be disabled (marker added).
     */
    // Reads userRules via the ref (not the closure) so this callback keeps a
    // stable identity across mutations — otherwise every toggle/delete would
    // recreate it and force every memoized RuleRow (incl. WASM highlighting)
    // to re-render. The ref mirrors userRules synchronously on each render.
    const handleToggleRuleDisabled = useCallback(
        (lineIndex: number, disabled: boolean) => {
            const prev = userRulesRef.current;
            const next = setRuleDisabled(prev, lineIndex, disabled);
            const mutationSeq = mutationSeqRef.current + 1;
            mutationSeqRef.current = mutationSeq;
            setUserRules(next);
            setUserRulesExportAvailableState(next.trim().length > 0);
            saveToggleDebounced(next, prev, mutationSeq);
        },
        [saveToggleDebounced, setUserRulesExportAvailableState],
    );

    useEffect(() => {
        return () => {
            setSearchTermDebounced.cancel();
            saveToggleDebounced.cancel();
        };
    }, [setSearchTermDebounced, saveToggleDebounced]);

    useEffect(() => {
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
                // Capture the mutation sequence before the async fetch. A
                // UserFilterUpdated event can fire from our own local save; if a
                // newer toggle/delete (persistRules) supersedes it while this
                // refetch is in flight, applying the stale result here would
                // briefly revert the optimistic update — visible as UI flicker.
                const seq = mutationSeqRef.current;
                const { userRules: rules } = await messenger.getUserRulesEditorData();
                if (!cancelled && seq === mutationSeqRef.current) {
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

    const listRef = useRef<HTMLDivElement | null>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    // The options page scrolls at the document level (body.options), so the
    // list container is never a bounded scroll viewport. A window virtualizer
    // is therefore required: an element virtualizer would treat the full-height
    // container as its viewport and mount every row, freezing the page on large
    // rule sets (tens of thousands of rules).
    const [, bumpListVersion] = useState(0);
    const setListRef = useCallback((node: HTMLDivElement | null) => {
        listRef.current = node;
        // Force one re-render whenever the list element (re)mounts: the render
        // that mounted it happened before the ref was attached, so scrollMargin
        // below was computed as 0 on that render.
        if (node) {
            bumpListVersion((version) => version + 1);
        }
    }, []);

    // Document-relative top offset of the list, recomputed on every render so
    // layout changes above the list (e.g. warnings appearing) keep row offsets
    // accurate.
    const scrollMargin = listRef.current
        ? listRef.current.getBoundingClientRect().top + window.scrollY
        : 0;

    const virtualizer = useWindowVirtualizer({
        count: ruleGroups.length,
        scrollMargin,
        getItemKey: useCallback(
            (index: number) => ruleGroups[index]?.lineIndex ?? index,
            [ruleGroups],
        ),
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

    const handleEditRequest = useCallback((group: RuleLineGroup) => {
        onEditRule?.(group.lineIndex);
    }, [onEditRule]);

    /**
     * Persists the given rules string to the background and re-syncs local state
     * with the saved result. On failure, reverts to {@link fallbackRules}.
     *
     * @param nextRules Rules string to save.
     * @param fallbackRules Rules string to restore if saving fails.
     *
     * @returns `true` if the save succeeded, `false` otherwise.
     */
    const persistRules = useCallback(async (nextRules: string, fallbackRules: string): Promise<boolean> => {
        const seq = mutationSeqRef.current + 1;
        mutationSeqRef.current = seq;
        inFlightCountRef.current += 1;
        setIsSaving(true);
        try {
            await messenger.saveUserRules(nextRules);
            const { userRules: refetched } = await messenger.getUserRulesEditorData();
            // Skip the refetch result if a newer mutation superseded this one;
            // its optimistic state (and its own refetch) is now authoritative.
            if (seq === mutationSeqRef.current) {
                setUserRules(refetched);
            }
            return true;
        } catch (error) {
            logger.error('[ext.UserRulesList]: Failed to save user rules:', error);
            // Revert on failure, but only if still the latest mutation — otherwise
            // reverting would discard a newer optimistic update.
            if (seq === mutationSeqRef.current) {
                setUserRules(fallbackRules);
            }
            return false;
        } finally {
            inFlightCountRef.current -= 1;
            if (inFlightCountRef.current === 0) {
                setIsSaving(false);
            }
        }
    }, []);

    /**
     * Restores a previously deleted rule set (invoked from the "Undo" button in
     * the delete notification). Shows an error notification if the restore fails.
     *
     * @param rulesToRestore The rules string to restore.
     */
    const handleUndoDelete = useCallback(async (rulesToRestore: string) => {
        // Optimistic update.
        setUserRules(rulesToRestore);
        // Read the current rules via the ref (not the closure) so a save failure
        // reverts to the actual latest state rather than the stale pre-deletion
        // value captured when this callback was created.
        const restored = await persistRules(rulesToRestore, userRulesRef.current);
        if (!restored) {
            addNotification?.({
                type: NotificationType.Error,
                text: translator.getMessage('options_editor_save_error'),
            });
        }
    }, [persistRules, addNotification]);

    /**
     * Deletes a rule (or comment block) immediately and shows a snackbar
     * notification with an "Undo" button that restores the previous rules.
     *
     * @param group The rule line group to delete.
     */
    const handleDeleteRequest = useCallback(async (group: RuleLineGroup) => {
        const previousRules = userRulesRef.current;
        const indices = group.lines.map((line) => line.lineIndex);
        const nextRules = deleteLinesFromRules(previousRules, indices);

        // Optimistic update.
        setUserRules(nextRules);

        const saved = await persistRules(nextRules, previousRules);
        if (!saved) {
            return;
        }

        addNotification?.({
            type: NotificationType.Success,
            // Stable key so identical rapid deletes don't stack duplicate
            // snackbars — the JSX `text` below can't be compared by reference.
            dedupeKey: `deleted:${group.lines.map((line) => line.trimmedText).join('\n')}`,
            text: (
                <>
                    {translator.getMessage('options_user_rules_deleted_notification')}
                    {group.lines.map((line) => (
                        <span key={line.lineIndex} className={styles.deletedRuleText}>
                            {line.displayText}
                        </span>
                    ))}
                </>
            ),
            buttons: [{
                title: translator.getMessage('options_user_rules_undo'),
                onClick: () => handleUndoDelete(previousRules),
            }],
        });
    }, [persistRules, addNotification, handleUndoDelete]);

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
                    <Icon
                        id="#no-rules-yet"
                        className="icon--48 icon--gray-default"
                        aria-hidden="true"
                    />
                    <div>{translator.getMessage('options_user_rules_empty_placeholder')}</div>
                </div>
            );
        }

        const virtualItems = virtualizer.getVirtualItems();

        return (
            <div
                ref={setListRef}
                className={styles.listArea}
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
                                // React key mirrors the virtualizer's content key so a
                                // given rule keeps the same DOM node across mutations
                                key={String(virtualItem.key)}
                                data-index={virtualItem.index}
                                ref={virtualizer.measureElement}
                                className={styles.virtualRow}
                                // Item offsets are document-relative for a window
                                // virtualizer, so subtract the list's own offset.
                                style={{ transform: `translateY(${virtualItem.start - scrollMargin}px)` }}
                            >
                                <RuleRow
                                    group={group}
                                    searchTerm={debouncedSearchTerm}
                                    highlightHtml={highlightHtml ?? undefined}
                                    onEdit={handleEditRequest}
                                    onDelete={handleDeleteRequest}
                                    disabled={disabled || isSaving}
                                    onToggle={handleToggleRuleDisabled}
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
                onClick={onCreateRule}
                disabled={disabled}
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
