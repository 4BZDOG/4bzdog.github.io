import { resolveCssCornerRadii } from '../core/cornerRadii.js';
import { GLASS_PRESETS, isGlassPreset, resolveGlassParams } from '../presets.js';
import { InlineStyles, isTransparentCssColor } from '../core/inlineStyles.js';
const WHITESPACE_RE = /\s+/;
function defaultDensity(element) {
    const dpr = element.ownerDocument.defaultView?.devicePixelRatio ?? 1;
    return Math.min(2, Math.max(1, Number.isFinite(dpr) && dpr > 0 ? dpr : 1));
}
function parseCssCornerToken(raw, width, height) {
    const token = raw.trim().split(WHITESPACE_RE)[0];
    if (!token)
        return 0;
    if (token.endsWith('%')) {
        const pct = Number.parseFloat(token);
        return Number.isFinite(pct) && pct > 0 ? (pct / 100) * Math.min(width, height) : 0;
    }
    const px = Number.parseFloat(token);
    return Number.isFinite(px) && px > 0 ? px : 0;
}
function readElementCorners(element, width, height, explicit, ellipse) {
    if (ellipse) {
        const r = Math.min(width, height) * 0.5;
        return { topLeft: r, topRight: r, bottomRight: r, bottomLeft: r };
    }
    if (typeof explicit === 'number') {
        const r = Number.isFinite(explicit) && explicit > 0 ? explicit : 0;
        return resolveCssCornerRadii({ topLeft: r, topRight: r, bottomRight: r, bottomLeft: r }, { width, height });
    }
    if (explicit) {
        return resolveCssCornerRadii(explicit, { width, height });
    }
    const view = element.ownerDocument.defaultView;
    const computed = view?.getComputedStyle(element);
    if (!computed) {
        return { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 };
    }
    return resolveCssCornerRadii({
        topLeft: parseCssCornerToken(computed.borderTopLeftRadius, width, height),
        topRight: parseCssCornerToken(computed.borderTopRightRadius, width, height),
        bottomRight: parseCssCornerToken(computed.borderBottomRightRadius, width, height),
        bottomLeft: parseCssCornerToken(computed.borderBottomLeftRadius, width, height),
    }, { width, height });
}
export function measureBox(element) {
    const w = element.offsetWidth;
    const h = element.offsetHeight;
    const rect = w && h ? null : element.getBoundingClientRect();
    const width = w || Math.round(rect?.width ?? 0);
    const height = h || Math.round(rect?.height ?? 0);
    return width > 0 && height > 0 ? { width: Math.max(2, width), height: Math.max(2, height) } : null;
}
export function measureInput(element, opts, width, height, safari) {
    const params = resolveGlassParams(opts);
    const density = opts.density && Number.isFinite(opts.density) && opts.density > 0
        ? opts.density
        : defaultDensity(element);
    const corners = readElementCorners(element, width, height, opts.radius, opts.ellipse);
    return {
        lens: params,
        width,
        height,
        corners,
        density,
        cornerShape: opts.cornerShape,
        ellipse: opts.ellipse,
        orientation: opts.orientation,
        ...(opts.sliceMaps && opts.displacementStrips && !safari ? { displacementStrips: true } : {}),
        innerShadows: safari ? undefined : opts.innerShadows,
    };
}
export function createSurfaceStyles(element, backdropHost) {
    // Remember author styles before the overlay or our own tint can affect a computed read.
    const style = element.style;
    const styles = new InlineStyles(style);
    const view = element.ownerDocument.defaultView;
    const initialStyle = view?.getComputedStyle(element);
    let lastColor = style.getPropertyValue('background-color');
    let lastPriority = style.getPropertyPriority('background-color');
    let authorColor = initialStyle?.backgroundColor || style.backgroundColor;
    let authorImage = initialStyle?.backgroundImage || style.backgroundImage;
    let lastClass = element.className;
    let lastImage = style.backgroundImage;
    function syncTint(opts, force) {
        const changed = style.getPropertyValue('background-color') !== lastColor ||
            style.getPropertyPriority('background-color') !== lastPriority;
        if (changed ||
            force ||
            lastClass !== element.className ||
            lastImage !== style.backgroundImage) {
            // Uncover class-based paint before reading it. Never undo a newer author write.
            styles.restore('background-color');
            lastClass = element.className;
            lastImage = style.backgroundImage;
            const computed = view?.getComputedStyle(element);
            authorColor = computed?.backgroundColor || style.backgroundColor;
            authorImage = computed?.backgroundImage || style.backgroundImage;
        }
        const hasColor = !isTransparentCssColor(authorColor);
        const preset = !hasColor && (!authorImage || authorImage === 'none') && isGlassPreset(opts.preset)
            ? GLASS_PRESETS[opts.preset].tint
            : null;
        const tint = opts.tint === undefined ? preset : opts.tint;
        let backdropTint = null;
        if (backdropHost) {
            // Own transparency here so the same restoration contract covers all renderers.
            styles.set('background-color', 'transparent');
            backdropTint = tint ?? (hasColor ? authorColor : null);
            if (!backdropHost.isAttached())
                backdropHost.attach(element, backdropTint);
        }
        else if (tint === null) {
            styles.restore('background-color');
        }
        else {
            styles.set('background-color', tint);
        }
        lastColor = style.getPropertyValue('background-color');
        lastPriority = style.getPropertyPriority('background-color');
        return backdropTint;
    }
    return { styles, syncTint };
}
