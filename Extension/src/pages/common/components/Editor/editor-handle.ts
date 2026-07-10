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

import { type Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { isolateHistory } from '@codemirror/commands';

/**
 * CodeMirror compartments owned by the {@link Editor} component and toggled by
 * the {@link EditorHandle}.
 */
export interface EditorCompartments {
    /**
     * Controls line wrapping ({@link EditorView.lineWrapping}).
     */
    wrap: Compartment;

    /**
     * Controls read-only / non-editable state.
     */
    readOnly: Compartment;
}

/**
 * Cursor position.
 */
export interface EditorCursor {
    /**
     * 1-based line number.
     */
    line: number;

    /**
     * 0-based character offset within the line.
     */
    ch: number;
}

/**
 * Imperative facade exposed via `editorRef.current`, replacing the former Ace
 * editor object.
 */
export interface EditorHandle {
    /**
     * Returns the entire document content as a single string.
     *
     * @returns Current editor value.
     */
    getValue(): string;

    /**
     * Replaces the entire document content with the given value.
     *
     * @param value The new content to set.
     */
    setValue(value: string): void;

    /**
     * Returns the current cursor position.
     *
     * @returns Cursor position with 1-based line and 0-based character offset.
     */
    getCursor(): EditorCursor;

    /**
     * Moves the cursor to the given position.
     *
     * @param cursor Target cursor position with 1-based line
     * and 0-based character offset.
     */
    setCursor(cursor: EditorCursor): void;

    /**
     * Toggles line wrapping mode.
     *
     * @param enabled Whether line wrapping should be enabled.
     */
    setWrap(enabled: boolean): void;

    /**
     * Toggles read-only mode.
     *
     * @param enabled Whether the editor should be read-only.
     */
    setReadOnly(enabled: boolean): void;

    /**
     * Focuses the editor, moving keyboard input to it.
     */
    focus(): void;
}

/**
 * Builds the imperative handle around a CodeMirror {@link EditorView}.
 *
 * Returns an object literal (not a class) whose methods close over `view`
 * rather than `this`, so they stay bound when passed around detached
 * (e.g. `editorRef.current.setValue`) without manual binding.
 *
 * @param view The editor view to wrap.
 * @param compartments Compartments used for wrap/read-only reconfiguration.
 *
 * @returns The imperative editor handle.
 */
export const createEditorHandle = (
    view: EditorView,
    compartments: EditorCompartments,
): EditorHandle => ({
    /**
     * Returns the entire document content as a single string.
     *
     * @returns Current editor value.
     */
    getValue() {
        return view.state.doc.toString();
    },

    /**
     * Replaces the entire document content with the given value and inserts
     * a full history barrier so the user cannot undo past this replacement.
     *
     * @param value The new content to set.
     */
    setValue(value: string) {
        view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: value },
            selection: { anchor: value.length },
            annotations: isolateHistory.of('full'),
        });
    },

    /**
     * Returns the current cursor position.
     *
     * @returns Cursor position with 1-based line and 0-based character offset.
     */
    getCursor() {
        const { head } = view.state.selection.main;
        const line = view.state.doc.lineAt(head);
        return { line: line.number, ch: head - line.from };
    },

    /**
     * Moves the cursor to the given position and scrolls it into view.
     * Line and character offsets are clamped to valid document bounds.
     *
     * @param cursor Target cursor position with 1-based line
     * and 0-based character offset.
     */
    setCursor({ line, ch }: EditorCursor) {
        const { doc } = view.state;
        const targetLine = doc.line(Math.min(Math.max(line, 1), doc.lines));
        const anchor = targetLine.from + Math.min(Math.max(ch, 0), targetLine.length);
        view.dispatch({
            selection: {
                anchor,
            },
            scrollIntoView: true,
        });
    },

    /**
     * Toggles line wrapping mode via the wrap compartment.
     *
     * @param enabled Whether line wrapping should be enabled.
     */
    setWrap(enabled: boolean) {
        view.dispatch({
            effects: compartments.wrap.reconfigure(enabled ? EditorView.lineWrapping : []),
        });
    },

    /**
     * Toggles read-only mode via the readOnly compartment. When enabled,
     * the editor is both non-editable and prevents cursor blinking.
     *
     * @param enabled Whether the editor should be read-only.
     */
    setReadOnly(enabled: boolean) {
        view.dispatch({
            effects: compartments.readOnly.reconfigure(
                enabled
                    ? [EditorState.readOnly.of(true), EditorView.editable.of(false)]
                    : [],
            ),
        });
    },

    /**
     * Focuses the editor, moving keyboard input to it.
     */
    focus() {
        view.focus();
    },
});

/**
 * A {@link EditorHandle} whose underlying {@link EditorView} is attached
 * asynchronously. Methods called before the view exists are buffered and
 * replayed on {@link DeferredEditorHandle.attach}.
 */
export interface DeferredEditorHandle {
    /**
     * The stable handle exposed to consumers. Safe to use immediately, before
     * the underlying view is created.
     */
    handle: EditorHandle;

    /**
     * Attaches the underlying view, replaying any buffered state.
     *
     * @param view The created editor view.
     * @param compartments Compartments used for wrap/read-only reconfiguration.
     */
    attach(view: EditorView, compartments: EditorCompartments): void;

    /**
     * Detaches the underlying view. After this, the handle is inert: all
     * methods become no-ops (writes are dropped rather than buffered, since
     * there is no subsequent `attach` to replay them). Used on unmount.
     */
    detach(): void;
}

/**
 * Builds a stable {@link EditorHandle} that can be exposed synchronously,
 * before the asynchronous {@link EditorView} is ready.
 *
 * `initEditor` resolves only after the WASM grammar is loaded, so the real
 * handle is unavailable for a tick after mount. Without buffering, async
 * consumers that fetch content over IPC and call `setValue` during that window
 * would silently drop it (the previous Ace editor applied values
 * synchronously). This handle buffers such writes and replays them in order
 * once {@link DeferredEditorHandle.attach} is called.
 *
 * Like {@link createEditorHandle}, the handle is an object literal whose methods
 * close over the surrounding scope rather than `this`, so they remain bound when
 * passed around detached (e.g. `editorRef.current.setValue`).
 *
 * @returns The deferred handle together with `attach`/`detach` controls.
 */
export const createDeferredEditorHandle = (): DeferredEditorHandle => {
    let real: EditorHandle | null = null;

    // Once detached (on unmount), the handle is dead: there is no second
    // `attach` to replay buffered state, so writes must be dropped rather than
    // captured in pending vars that would never be flushed.
    let detached = false;

    // State captured before the underlying view exists, replayed on attach.
    let pendingValue: string | undefined;
    let pendingCursor: EditorCursor | undefined;
    let pendingWrap: boolean | undefined;
    let pendingReadOnly: boolean | undefined;
    let pendingFocus = false;

    const handle: EditorHandle = {
        getValue() {
            return real ? real.getValue() : (pendingValue ?? '');
        },
        setValue(value: string) {
            if (real) {
                real.setValue(value);
            } else if (!detached) {
                pendingValue = value;
            }
        },
        getCursor() {
            return real ? real.getCursor() : (pendingCursor ?? { line: 1, ch: 0 });
        },
        setCursor(cursor: EditorCursor) {
            if (real) {
                real.setCursor(cursor);
            } else if (!detached) {
                pendingCursor = cursor;
            }
        },
        setWrap(enabled: boolean) {
            if (real) {
                real.setWrap(enabled);
            } else if (!detached) {
                pendingWrap = enabled;
            }
        },
        setReadOnly(enabled: boolean) {
            if (real) {
                real.setReadOnly(enabled);
            } else if (!detached) {
                pendingReadOnly = enabled;
            }
        },
        focus() {
            if (real) {
                real.focus();
            } else if (!detached) {
                pendingFocus = true;
            }
        },
    };

    return {
        handle,
        attach(view: EditorView, compartments: EditorCompartments) {
            real = createEditorHandle(view, compartments);

            // Replay buffered state. `setValue` moves the cursor to the end, so
            // it must run before `setCursor` to preserve the requested position.
            if (pendingValue !== undefined) {
                real.setValue(pendingValue);
            }
            if (pendingWrap !== undefined) {
                real.setWrap(pendingWrap);
            }
            if (pendingReadOnly !== undefined) {
                real.setReadOnly(pendingReadOnly);
            }
            if (pendingCursor !== undefined) {
                real.setCursor(pendingCursor);
            }
            if (pendingFocus) {
                real.focus();
            }

            pendingValue = undefined;
            pendingCursor = undefined;
            pendingWrap = undefined;
            pendingReadOnly = undefined;
            pendingFocus = false;
        },
        detach() {
            real = null;
            detached = true;
        },
    };
};
