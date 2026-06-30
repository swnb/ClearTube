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
    useContext,
    useCallback,
    useEffect,
    useState,
} from 'react';
import { observer } from 'mobx-react';

import { useTelemetryPageViewEvent } from '../../../common/telemetry';
import { TelemetryScreenName } from '../../../../common/telemetry';
import { SettingsSection } from '../Settings/SettingsSection';
import { translator } from '../../../../common/translators/translator';
import { Icon } from '../../../common/components/ui/Icon';
import { rootStore } from '../../stores/RootStore';
import { messenger } from '../../../services/messenger';
import { DynamicRulesLimitsWarning, ClipboardPermissionWarning } from '../Warnings';
import { UserAgent } from '../../../../common/user-agent';
import { SidebarMenuId } from '../../stores/UiStore';
import { UserRulesEditor, UserRulesMenuKey } from '../../../common/components/UserRulesEditor';

import { UserRulesSwitcher } from './UserRulesSwitcher';
import { UserScriptsApiWarningForUserRules } from './UserScriptsApiWarningForUserRules';
import { UserRulesList } from './UserRulesList';

import './styles.pcss';

/**
 * Maps UserRulesEditor menu option keys to sidebar menu IDs.
 */
const SIDEBAR_MENU_KEY_TO_ID = {
    [UserRulesMenuKey.Import]: SidebarMenuId.ImportUserRules,
    [UserRulesMenuKey.Export]: SidebarMenuId.ExportUserRules,
};

// FIXME: Implement the full functionality of switching between the list and editor views in AG-54947.
const UserRules = observer(() => {
    const { settingsStore, uiStore, telemetryStore } = useContext(rootStore);

    useTelemetryPageViewEvent(telemetryStore, TelemetryScreenName.UserRulesScreen);

    // Toggles between the user rules list view and the editor view. Switching
    // to the editor will be replaced by a full-featured switcher in AG-54947.
    const [showEditor, setShowEditor] = useState(false);

    const handleGoToEditorClick = async () => {
        await messenger.openFullscreenUserRules();
    };

    const switchId = settingsStore.userFilterEnabledSettingId;
    const switchTitleId = `${switchId}-title`;

    // When we close fullscreen editor we should update limits warning message.
    useEffect(() => {
        const updateLimits = async () => {
            if (!settingsStore.isFullscreenUserRulesEditorOpen) {
                await settingsStore.checkLimitations();
            }
        };

        updateLimits();
    }, [settingsStore, settingsStore.isFullscreenUserRulesEditorOpen]);

    /**
     * Wraps the editor's sidebar menu options with the correct IDs
     * before passing them to uiStore.
     */
    const setSidebarMenuOptions = useCallback((options) => {
        const optionsWithIds = options.map((option) => ({
            id: SIDEBAR_MENU_KEY_TO_ID[option.key],
            ...option,
        }));
        uiStore.setSidebarMenuOptions(optionsWithIds);
    }, [uiStore]);

    const switchLabel = showEditor
        ? translator.getMessage('options_user_rules_switch_to_list')
        : translator.getMessage('options_user_rules_switch_to_editor');

    const switchToEditorButton = (
        <button
            type="button"
            className="user-rules__switch-editor"
            title={switchLabel}
            aria-label={switchLabel}
            onClick={() => setShowEditor((prev) => !prev)}
        >
            <Icon id="#switch-editors" className="icon--24" aria-hidden="true" />
        </button>
    );

    const fullscreenStub = () => (
        <div className="editor__open">
            <div className="editor__open-text">
                <div className="editor__open-title">
                    {translator.getMessage('options_user_rules_editor_stub_title')}
                </div>
                <div className="editor__open-subtitle">
                    {translator.getMessage('options_user_rules_editor_stub_subtitle')}
                </div>
            </div>
            <button
                type="button"
                className="button button--l button--green-bg actions__btn"
                onClick={handleGoToEditorClick}
                title={translator.getMessage('options_user_rules_editor_stub_go_to_editor_button')}
            >
                {translator.getMessage('options_user_rules_editor_stub_go_to_editor_button')}
            </button>
        </div>
    );

    let mainContent;
    if (settingsStore.isFullscreenUserRulesEditorOpen) {
        mainContent = fullscreenStub();
    } else if (showEditor) {
        mainContent = (
            <UserRulesEditor
                setShowLoader={uiStore.setShowLoader}
                addNotification={uiStore.addNotification}
                updateSetting={settingsStore.updateSetting}
                checkLimitations={settingsStore.checkLimitations}
                sendTelemetryCustomEvent={telemetryStore.sendCustomEvent}
                setSidebarMenuOptions={setSidebarMenuOptions}
            />
        );
    } else {
        mainContent = <UserRulesList disabled={!settingsStore.userFilterEnabled} />;
    }

    return (
        <>
            <SettingsSection
                title={translator.getMessage('options_userfilter')}
                description={translator.getMessage('options_user_rules_description_key')}
                actions={switchToEditorButton}
            />
            <SettingsSection
                id={switchId}
                titleId={switchTitleId}
                titleIcon={(<Icon id="#user-rules" className="icon--24" aria-hidden="true" />)}
                title={translator.getMessage('options_userfilter')}
                mode="smallContainer"
                className="user-rules__switch-row"
                inlineControl={(<UserRulesSwitcher labelId={switchTitleId} />)}
            />
            <DynamicRulesLimitsWarning />
            <UserScriptsApiWarningForUserRules />
            {UserAgent.isFirefoxMobile && <ClipboardPermissionWarning />}
            {mainContent}
        </>
    );
});

export { UserRules };
