import { computed, signal } from "@preact/signals";

export type Theme = "light" | "dark";
export type ThemePreference = Theme | "system";

const savedTheme = localStorage.getItem("bnbnav-theme");
export const theme = signal<ThemePreference>(savedTheme === "light" || savedTheme === "dark" ? savedTheme : "system");

const systemPreference = matchMedia("(prefers-color-scheme: dark)");
const systemTheme = signal<Theme>(systemPreference.matches ? "dark" : "light");
export const effectiveTheme = computed(() => {
    if (theme.value === "system") {
        return systemTheme.value;
    }
    return theme.value;
});

systemPreference.addEventListener("change", (event) => {
    systemTheme.value = event.matches ? "dark" : "light";
});

function applyTheme(value: ThemePreference) {
    if (value === "system") {
        document.documentElement.style.removeProperty("color-scheme");
    } else {
        document.documentElement.style.colorScheme = value;
    }
}

applyTheme(theme.value);

export function setTheme(value: ThemePreference) {
    applyTheme(value);
    theme.value = value;
    if (value === "system") {
        localStorage.removeItem("bnbnav-theme");
    } else {
        localStorage.setItem("bnbnav-theme", value);
    }
}
