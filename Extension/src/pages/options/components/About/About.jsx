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

import React, { useContext } from 'react';
import { observer } from 'mobx-react';

import { useTelemetryPageViewEvent } from '../../../common/telemetry';
import { TelemetryScreenName } from '../../../../common/telemetry';
import { rootStore } from '../../stores/RootStore';
import { translator } from '../../../../common/translators/translator';

import './about-page.pcss';

const About = observer(() => {
    const { settingsStore, telemetryStore } = useContext(rootStore);

    useTelemetryPageViewEvent(telemetryStore, TelemetryScreenName.AboutScreen);

    const { appVersion, libVersions } = settingsStore;

    if (!appVersion) {
        return null;
    }

    return (
        <>
            <div className="title__container title__container--about">
                <h2 className="title">
                    {translator.getMessage('options_about')}
                </h2>
            </div>
            <div className="about">
                <div className="about__title">
                    {translator.getMessage('options_about_title')}
                </div>
                <div className="about__version">
                    {`${translator.getMessage('options_about_version')} ${appVersion}`}
                    <p>
                        {`TSWebExtension v${libVersions.tswebextension}`}
                        <br />
                        {`TSUrlFilter v${libVersions.tsurlfilter}`}
                        <br />
                        {`Scriptlets v${libVersions.scriptlets}`}
                        <br />
                        {`ExtendedCss v${libVersions.extendedCss}`}
                        {libVersions.dnrRulesets && (
                            <>
                                <br />
                                {`DNR rulesets v${libVersions.dnrRulesets}`}
                            </>
                        )}
                    </p>
                </div>
                <div className="about__provenance">
                    {translator.getMessage('options_about_upstream_disclosure')}
                </div>
            </div>
        </>
    );
});

export { About };
