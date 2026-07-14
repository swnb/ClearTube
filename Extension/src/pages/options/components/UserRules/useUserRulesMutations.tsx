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
    type Dispatch,
    type MutableRefObject,
    type SetStateAction,
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';

import { debounce } from 'lodash-es';

import { translator } from '../../../../common/translators/translator';
import { messenger } from '../../../services/messenger';
import { logger } from '../../../../common/logger';
import { type NotificationParams, NotificationType } from '../../../common/types';

import {
    type RuleLineGroup,
    deleteLinesFromRules,
    setRuleDisabled,
} from './rule-parser';

import styles from './UserRulesList.module.pcss';

/**
 * Debounce delay in milliseconds for persisting a rule enable/disable toggle
 * to the background storage.
 */
const TOGGLE_SAVE_DEBOUNCE_MS = 300;

/**
 * Props accepted by {@link useUserRulesMutations}.
 */
type UseUserRulesMutationsProps = {
    /**
     * Ref mirroring the latest `userRules` value. Kept in sync on every
     * render by the owning component, so deferred callbacks (e.g. the undo
     * button onClick) read the actual current state instead of a stale
     * closure value.
     */
    userRulesRef: MutableRefObject<string>;

    /**
     * Setter for the component's `userRules` state. Optimistic updates are
     * pushed through this setter so the list re-renders immediately, before
     * the background save resolves.
     */
    setUserRules: Dispatch<SetStateAction<string>>;

    /**
     * Updates the shared "rules export available" flag (consumed by the header
     * menu) after every mutation that changes whether rules are present.
     */
    setUserRulesExportAvailableState: (state: boolean) => void;

    /**
     * Optional callback used to show a snackbar notification (e.g. the undo
     * snackbar shown after deleting a rule). When omitted, no notifications
     * are shown.
     */
    addNotification?: (params: NotificationParams) => string | null;
};

/**
 * Return value of {@link useUserRulesMutations}.
 */
type UseUserRulesMutationsResult = {
    /**
     * `true` while at least one mutation is in flight. Row action buttons stay
     * disabled until the last in-flight mutation settles.
     */
    isSaving: boolean;

    /**
     * Monotonic mutation sequence counter, bumped on every mutation. Exposed so
     * the owning component's background-sync effect can capture the value
     * before an async refetch and skip applying a stale result if a newer
     * mutation started meanwhile (otherwise the refetch would briefly revert
     * the optimistic update).
     *
     * Consumers should treat this as read-only; only the hook mutates it.
     */
    mutationSeqRef: MutableRefObject<number>;

    /**
     * Optimistically toggles a single rule's disabled state and persists the
     * change. On save failure the UI reverts to the previous text and the
     * error is logged.
     *
     * @param lineIndex Zero-based index of the raw line within the rules text.
     * @param disabled Whether the rule should be disabled (marker added).
     */
    handleToggleRuleDisabled: (lineIndex: number, disabled: boolean) => void;

    /**
     * Deletes a rule (or comment block) immediately and shows a snackbar
     * notification with an "Undo" button that restores the previous rules.
     *
     * @param group The rule line group to delete.
     */
    handleDeleteRequest: (group: RuleLineGroup) => Promise<void>;
};

/**
 * Encapsulates the optimistic mutation logic for the user rules list:
 * toggling, deleting and undoing deletes of rules, plus the concurrency
 * bookkeeping that prevents in-flight saves/refetches from clobbering newer
 * optimistic updates.
 *
 * The hook owns the mutation sequence/in-flight counters and the `isSaving`
 * flag so the component can stay focused on search, virtualization and
 * rendering. All handlers keep stable identities (via `useCallback`) so
 * memoized {@link RuleRow}s do not re-render unnecessarily.
 *
 * The owning component passes the `userRulesRef` (which it keeps in sync on
 * every render) so mutations read the latest rules text without adding a
 * dependency that would destabilise the callback identities.
 *
 * @param props See {@link UseUserRulesMutationsProps}.
 *
 * @returns See {@link UseUserRulesMutationsResult}.
 */
export const useUserRulesMutations = ({
    userRulesRef,
    setUserRules,
    setUserRulesExportAvailableState,
    addNotification,
}: UseUserRulesMutationsProps): UseUserRulesMutationsResult => {
    const [isSaving, setIsSaving] = useState(false);

    // Monotonic counter identifying the latest mutation. Each persistRules call
    // captures its own sequence number; a save/refetch round-trip only applies
    // its result if no newer mutation has started meanwhile. This prevents an
    // in-flight refetch from clobbering a more recent optimistic update (e.g.
    // rapid successive deletes).
    const mutationSeqRef = useRef(0);
    // Number of persistRules calls currently in flight. isSaving stays true
    // until the last one settles, keeping row buttons disabled throughout.
    const inFlightCountRef = useRef(0);

    // Stable debounced setter — intentionally lives for the component's
    // lifetime via empty deps to avoid re-creating the debounce timer on
    // every render.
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
                    '[ext.useUserRulesMutations]: Failed to save toggled user rules; reverting:',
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

    useEffect(() => {
        return () => {
            saveToggleDebounced.cancel();
        };
    }, [saveToggleDebounced]);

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
            logger.error('[ext.useUserRulesMutations]: Failed to save user rules:', error);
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
    }, [setUserRules]);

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
    }, [persistRules, addNotification, userRulesRef, setUserRules]);

    /**
     * Optimistically toggles a single rule's disabled state and persists the
     * change. On save failure the UI reverts to the previous text and the
     * error is logged.
     *
     * Reads `userRules` via the ref (not the closure) so this callback keeps a
     * stable identity across mutations — otherwise every toggle/delete would
     * recreate it and force every memoized {@link RuleRow} (incl. WASM
     * highlighting) to re-render. The ref mirrors `userRules` synchronously on
     * each render.
     *
     * @param lineIndex Zero-based index of the raw line within the rules text.
     * @param disabled Whether the rule should be disabled (marker added).
     */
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
        [saveToggleDebounced, setUserRulesExportAvailableState, userRulesRef, setUserRules],
    );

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
    }, [persistRules, addNotification, handleUndoDelete, userRulesRef, setUserRules]);

    return {
        isSaving,
        mutationSeqRef,
        handleToggleRuleDisabled,
        handleDeleteRequest,
    };
};
