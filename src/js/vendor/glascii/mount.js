import { createGlassLensBaker } from './core/glassLensBakeQueue.js';
import { supportsGlassLensBackdrop, } from './core/glassLensFilterHost.js';
import { nextResourceId } from './core/lensRoot.js';
import { whenNearViewport } from './core/visibility.js';
import { mountRenderer } from './mount/renderer.js';
let sharedBaker = null;
/** Return the lazy singleton `GlassLensBaker` shared across `mountGlassLens` calls. */
export function getSharedGlassLensBaker() {
    if (!sharedBaker) {
        sharedBaker = createGlassLensBaker();
    }
    return sharedBaker;
}
/** Dispose and clear the default shared baker (useful in tests or SPA teardown). */
export function disposeSharedGlassLensBaker() {
    if (!sharedBaker)
        return;
    sharedBaker.dispose();
    sharedBaker = null;
}
function resolveRenderer(opts) {
    if (opts.renderer && opts.renderer !== 'auto')
        return opts.renderer;
    if (supportsGlassLensBackdrop())
        return 'svg';
    return opts.backdrop || opts.backdropScene ? 'backdrop' : 'safari';
}
/**
 * Mount a refractive Liquid Glass lens onto any DOM element.
 *
 * Automatically selects:
 * - Chromium: native `backdrop-filter: url(#filter)` SVG optical refraction + 5-tap dispersion
 * - Safari & Firefox (with `backdrop` / `backdropScene`): inline-SVG refraction over the backdrop
 * - Safari & Firefox (general DOM): zero-child-DOM masked curved bevels + specular rim + live frost
 */
export function mountGlassLens(element, initialOptions = {}) {
    let opts = { ...initialOptions };
    let renderer = resolveRenderer(opts);
    const defaultId = `glascii-lens-${nextResourceId()}`;
    let disposed = false;
    let mounted = null;
    let stopWaiting = null;
    function start(autoBake = true) {
        stopWaiting?.();
        stopWaiting = null;
        mounted = mountRenderer(element, opts, renderer, opts.id ?? defaultId, autoBake, opts.baker ?? getSharedGlassLensBaker());
        return mounted;
    }
    if (opts.lazy)
        stopWaiting = whenNearViewport(element, () => start());
    if (!stopWaiting)
        start();
    return {
        get id() {
            return opts.id ?? defaultId;
        },
        get renderer() {
            return renderer;
        },
        update(next) {
            if (disposed)
                return;
            const previous = opts;
            opts = { ...opts, ...next };
            const nextRenderer = previous.renderer === opts.renderer &&
                Boolean(previous.backdrop || previous.backdropScene) ===
                    Boolean(opts.backdrop || opts.backdropScene)
                ? renderer
                : resolveRenderer(opts);
            if (!mounted) {
                renderer = nextRenderer;
                if (!opts.lazy)
                    start();
                return;
            }
            if (renderer !== nextRenderer ||
                previous.id !== opts.id ||
                previous.baker !== opts.baker ||
                previous.mapUrls !== opts.mapUrls ||
                previous.sliceMaps !== opts.sliceMaps ||
                (renderer === 'svg' && previous.variants?.join() !== opts.variants?.join())) {
                mounted.dispose();
                renderer = nextRenderer;
                start();
            }
            else {
                mounted.update(opts);
            }
        },
        setMotion(tier) {
            if (disposed)
                return;
            opts.motion = tier;
            mounted?.setMotion(tier);
        },
        refresh: () => (disposed ? Promise.resolve(false) : (mounted ?? start(false)).refresh()),
        syncBackdrop: () => mounted?.syncBackdrop(),
        dispose() {
            if (disposed)
                return;
            disposed = true;
            stopWaiting?.();
            stopWaiting = null;
            mounted?.dispose();
            mounted = null;
        },
    };
}
