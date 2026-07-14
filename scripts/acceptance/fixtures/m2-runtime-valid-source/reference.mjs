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

/* global ExtensionUpdateService, HitStatsApi, onUpdateAvailable */

// A source reference to a JavaScript file is documentation, not execution.
export const sourceReference = 'https://github.com/example/project/blob/main/source.js';

// Local update listeners and local hit counters are required product capabilities.
ExtensionUpdateService.init();
HitStatsApi.init();
chrome.runtime.onUpdateAvailable.addListener(onUpdateAvailable);
