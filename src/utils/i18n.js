const id = require("../locales/id.json");
const en = require("../locales/en.json");

const LOCALES = { id, en };

function getNestedValue(obj, key) {
    return key
        .split(".")
        .reduce(
            (acc, part) =>
                acc && acc[part] !== undefined ? acc[part] : undefined,
            obj,
        );
}

function interpolate(text, vars = {}) {
    return text.replace(/\{\{(\w+)\}\}/g, (_, name) =>
        vars[name] !== undefined ? String(vars[name]) : `{{${name}}}`,
    );
}

/**
 * Retrieves a localized string by dot-notation key from src/locales/<lang>.json.
 */
function t(lang, key, vars = {}) {
    const dict = LOCALES[lang] || LOCALES.en;
    const raw =
        getNestedValue(dict, key) ?? getNestedValue(LOCALES.en, key) ?? key;
    return interpolate(raw, vars);
}

/**
 * Formats a bilingual INDONESIAN / ENGLISH message block with consistent
 * uppercase labels and spacing across all panels and replies.
 */
function bilingual(idText, enText) {
    return `🇮🇩 **INDONESIAN**\n${idText}\n\n🇬🇧 **ENGLISH**\n${enText}`;
}

/**
 * Formats a bilingual block directly from dot-notation keys in id.json and en.json.
 */
function bilingualKey(key, vars = {}) {
    return bilingual(t("id", key, vars), t("en", key, vars));
}

module.exports = {
    t,
    bilingual,
    bilingualKey,
};
