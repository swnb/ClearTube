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

import fs from 'node:fs';
import path from 'node:path';

import { type Compiler, type RspackPluginInstance } from '@rspack/core';

import { ASSISTANT_INJECT_OUTPUT } from '../../constants';

/**
 * Removes vendor navigation URLs embedded in the third-party assistant bundle.
 *
 * The assistant remains packaged for manual element blocking, but its optional
 * reputation and report links must not bypass ClearTube's endpoint policy.
 */
export class DisabledVendorLinksPlugin implements RspackPluginInstance {
    /**
     * Applies the output sanitization after rspack emits the assistant chunk.
     *
     * @param compiler Rspack compiler instance.
     */
    // eslint-disable-next-line class-methods-use-this -- Rspack requires an apply method even for stateless plugins.
    apply(compiler: Compiler): void {
        compiler.hooks.afterEmit.tap('DisabledVendorLinksPlugin', (compilation) => {
            const outputPath = compilation.outputOptions.path;
            if (!outputPath) {
                throw new Error('Output path is not defined');
            }

            const assistantPath = path.join(outputPath, `${ASSISTANT_INJECT_OUTPUT}.js`);
            const source = fs.readFileSync(assistantPath, 'utf8');
            const sanitized = source.replaceAll(
                'https://link.adtidy.org/forward.html',
                'about:blank#disabled-vendor-link',
            );
            fs.writeFileSync(assistantPath, sanitized);
        });
    }
}
