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
    vi,
} from 'vitest';

import {
    BackendUpdateChecker,
} from '../../../../../Extension/src/background/services/extension-update/backend-update-checker-mv3';
import { UpdateCheckStatus } from '../../../../../Extension/src/background/services/extension-update/types';

describe('BackendUpdateChecker', () => {
    describe('checkUpdate', () => {
        it('returns a stable no-update result without network access', async () => {
            const fetchSpy = vi.spyOn(globalThis, 'fetch');

            const result = await BackendUpdateChecker.checkUpdate();

            expect(result).toStrictEqual({ status: UpdateCheckStatus.NoUpdate });
            expect(fetchSpy).not.toHaveBeenCalled();
        });
    });
});
