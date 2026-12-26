import { GLASS_DEFAULTS, normalizeGlassParams } from './params.js';
/** Built-in optical material presets matching the glascii playground. */
export const GLASS_PRESETS = Object.freeze({
    clear: Object.freeze({
        params: Object.freeze(normalizeGlassParams({
            ...GLASS_DEFAULTS,
            refraction: 0.85,
            depth: 22,
            dispersion: 0.4,
            frost: 1,
            splay: 0,
            lightAngle: -45,
            lightIntensity: 0.88,
        })),
        tint: 'rgba(255, 255, 255, 0.05)',
    }),
    prism: Object.freeze({
        params: Object.freeze(normalizeGlassParams({
            refraction: 1,
            depth: 30,
            dispersion: 0.95,
            frost: 0,
            splay: 0,
            lightAngle: -42,
            lightIntensity: 0.95,
        })),
        tint: 'rgba(255, 255, 255, 0.03)',
    }),
    frost: Object.freeze({
        params: Object.freeze(normalizeGlassParams({
            refraction: 0.72,
            depth: 22,
            dispersion: 0.3,
            frost: 14,
            splay: 0,
            lightAngle: -45,
            lightIntensity: 0.76,
        })),
        tint: 'rgba(255, 255, 255, 0.16)',
    }),
});
export function isGlassPreset(value) {
    return value === 'clear' || value === 'prism' || value === 'frost';
}
/** Resolve optical parameters by layering explicit overrides onto an optional preset. */
export function resolveGlassParams(options) {
    const base = options?.preset && isGlassPreset(options.preset)
        ? GLASS_PRESETS[options.preset].params
        : GLASS_DEFAULTS;
    if (!options)
        return { ...base };
    const merged = { ...base };
    if (options.lightAngle !== undefined)
        merged.lightAngle = options.lightAngle;
    if (options.lightIntensity !== undefined)
        merged.lightIntensity = options.lightIntensity;
    if (options.refraction !== undefined)
        merged.refraction = options.refraction;
    if (options.depth !== undefined)
        merged.depth = options.depth;
    if (options.dispersion !== undefined)
        merged.dispersion = options.dispersion;
    if (options.frost !== undefined)
        merged.frost = options.frost;
    if (options.splay !== undefined)
        merged.splay = options.splay;
    return normalizeGlassParams(merged);
}
