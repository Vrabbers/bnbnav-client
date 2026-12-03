import { useRef, useState } from "preact/hooks";
import { useTranslation } from "react-i18next";
import { Settings as SettingsIcon } from "lucide-preact";
import { languages } from "../i18n";
import { setTheme, theme } from "../theme";
import type { ThemePreference } from "../theme";

export function Settings() {
    const { t, i18n } = useTranslation();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [chosenLanguage, setChosenLanguage] = useState("en");
    const [chosenTheme, setChosenTheme] = useState<ThemePreference>("system");
    const [saving, setSaving] = useState(false);
    const [languageError, setLanguageError] = useState(false);
    const displayNames = new Intl.DisplayNames([i18n.language], {
        type: "language",
    });

    function openSettings() {
        setChosenLanguage(i18n.language);
        setChosenTheme(theme.value);
        setLanguageError(false);
        dialogRef.current?.showModal();
    }

    async function saveSettings() {
        setSaving(true);
        setLanguageError(false);
        try {
            await i18n.loadLanguages(chosenLanguage);
            if (!i18n.hasResourceBundle(chosenLanguage, "translation")) {
                throw new Error(`Missing translations: ${chosenLanguage}`);
            }
            await i18n.changeLanguage(chosenLanguage);
            setTheme(chosenTheme);
            // A query-string override must not undo the saved choice on reload.
            const url = new URL(location.href);
            if (url.searchParams.has("lng")) {
                url.searchParams.delete("lng");
                history.replaceState(null, "", url);
            }
            dialogRef.current?.close();
        } catch (error) {
            console.error("Unable to change language", error);
            setLanguageError(true);
        } finally {
            setSaving(false);
        }
    }

    return (
        <>
            <button
                type="button"
                class="iconButton"
                onClick={openSettings}
                aria-label={t("SETTINGS")}
                title={t("SETTINGS")}
                aria-haspopup="dialog"
            >
                <SettingsIcon aria-hidden="true" />
            </button>
            <dialog
                ref={dialogRef}
                aria-labelledby="settings-title"
                onCancel={(event) => {
                    if (saving) {
                        event.preventDefault();
                    }
                }}
            >
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        void saveSettings();
                    }}
                    aria-busy={saving}
                >
                    <h2 id="settings-title">{t("SETTINGS")}</h2>
                    <div class="formFields">
                        <div class="formField">
                            <label for="language-select">{t("LANG_CHANGE")}</label>
                            <select
                                id="language-select"
                                value={chosenLanguage}
                                disabled={saving}
                                onChange={(event) => {
                                    setChosenLanguage(event.currentTarget.value);
                                }}
                                autoFocus
                            >
                                {languages.map((language) => {
                                    const nativeName = new Intl.DisplayNames([language], {
                                        type: "language",
                                    }).of(language);
                                    return (
                                        <option key={language} value={language} lang={language}>
                                            {language} – {nativeName} ({displayNames.of(language)})
                                        </option>
                                    );
                                })}
                            </select>
                        </div>
                        <div class="formField">
                            <label for="theme-select">{t("THEME")}</label>
                            <select
                                id="theme-select"
                                value={chosenTheme}
                                disabled={saving}
                                onChange={(event) => {
                                    setChosenTheme(event.currentTarget.value as ThemePreference);
                                }}
                            >
                                <option value="system">{t("THEME_SYSTEM")}</option>
                                <option value="light">{t("THEME_LIGHT")}</option>
                                <option value="dark">{t("THEME_DARK")}</option>
                            </select>
                        </div>
                        {languageError && <p role="alert">{t("LANG_CHANGE_ERROR")}</p>}
                    </div>
                    <div class="dialogActions">
                        <button type="button" disabled={saving} onClick={() => dialogRef.current?.close()}>
                            {t("CANCEL")}
                        </button>
                        <button type="submit" disabled={saving}>
                            {t("OK")}
                        </button>
                    </div>
                </form>
            </dialog>
        </>
    );
}
