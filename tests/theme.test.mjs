// Run with: node --experimental-strip-types tests/theme.test.mjs
import assert from "node:assert/strict";

const saved = new Map();
const style = {
    colorScheme: "",
    removeProperty(name) {
        assert.equal(name, "color-scheme");
        this.colorScheme = "";
    },
};
let systemChange;
globalThis.localStorage = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
    removeItem: (key) => saved.delete(key),
};
globalThis.document = { documentElement: { style } };
globalThis.matchMedia = (query) => {
    assert.equal(query, "(prefers-color-scheme: dark)");
    return {
        matches: true,
        addEventListener(event, listener) {
            assert.equal(event, "change");
            systemChange = listener;
        },
    };
};

const { theme, effectiveTheme, setTheme } = await import("../src/theme.ts");
const originalSystemChange = systemChange;
assert.equal(theme.value, "system");
assert.equal(effectiveTheme.value, "dark");
assert.equal(style.colorScheme, "");

systemChange({ matches: false });
assert.equal(effectiveTheme.value, "light", "Follow system changes");

setTheme("light");
systemChange({ matches: true });
assert.equal(effectiveTheme.value, "light", "Keep an explicit override");
assert.equal(style.colorScheme, "light");
assert.equal(saved.get("bnbnav-theme"), "light");

setTheme("dark");
assert.equal(effectiveTheme.value, "dark");
assert.equal(style.colorScheme, "dark");
const restored = await import("../src/theme.ts?restore");
assert.equal(restored.theme.value, "dark", "Restore the saved preference");

setTheme("system");
assert.equal(style.colorScheme, "");
assert.equal(saved.has("bnbnav-theme"), false);
originalSystemChange({ matches: false });
assert.equal(effectiveTheme.value, "light", "Resume following the system after an override");
systemChange = undefined;
const reset = await import("../src/theme.ts?reset");
assert.equal(reset.theme.value, "system", "System remains the default after reload");
systemChange({ matches: false });
assert.equal(reset.effectiveTheme.value, "light");

console.log("Theme preference checks passed");
