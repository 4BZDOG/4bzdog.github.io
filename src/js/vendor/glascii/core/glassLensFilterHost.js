// Shared document <svg><defs> host and per-lens <filter> variant switcher.
import { HostBakes } from './hostBakes.js';
import { glassLensFilterVariantMarkup, patchDispersion, } from './glassLensSvg.js';
export { supportsGlassLensBackdrop } from './glassLensMapCache.js';
const SVG_NS = 'http://www.w3.org/2000/svg';
const HOST_ID = 'glascii-lens-defs';
const GLASS_LENS_FILTER_VARIANTS = [
    'full',
    'lens',
    'refraction',
    'frost',
];
function parseFilter(input, variant, id, template = document.createElementNS(SVG_NS, 'svg')) {
    template.innerHTML = glassLensFilterVariantMarkup(input, variant);
    const element = template.firstElementChild;
    if (!(element instanceof SVGFilterElement))
        throw new Error('glass lens: filter markup did not parse');
    element.id = id;
    return element;
}
function lensDefs(root = document) {
    const existing = root.querySelector(`svg[data-glascii-internal] > defs#${HOST_ID}`);
    if (existing)
        return existing;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('data-glascii-internal', 'true');
    svg.style.position = 'absolute';
    svg.style.width = '0';
    svg.style.height = '0';
    svg.style.overflow = 'hidden';
    svg.style.pointerEvents = 'none';
    const defs = document.createElementNS(SVG_NS, 'defs');
    defs.id = HOST_ID;
    svg.appendChild(defs);
    const container = 'host' in root ? root : (root.body ?? root.documentElement);
    container.appendChild(svg);
    return defs;
}
export class GlassLensFilter {
    id;
    options;
    bakes;
    mountedVariants;
    elements = null;
    svgInput = null;
    tier = null;
    preserveGradients;
    slices = null;
    bakedBox = null;
    disposed = false;
    constructor(id, options) {
        this.id = id;
        this.options = options;
        this.preserveGradients = options.preserveGradients === true;
        this.bakes = new HostBakes('svg', id, options);
        this.mountedVariants =
            options.variants && options.variants.length > 0
                ? Array.from(new Set(options.variants))
                : GLASS_LENS_FILTER_VARIANTS;
    }
    /** Installed blobs remain leased while a live preview reprojects them. */
    getBakedImages() {
        return this.bakes.getBakedImages();
    }
    async update(input, preview) {
        if (this.disposed)
            return false;
        return await this.bakes.svg(input, (maps) => {
            const svgInput = {
                // Assign the current variant id directly on the parsed element.
                id: '',
                x: 0,
                y: 0,
                width: input.width,
                height: input.height,
                ...maps,
                preserveGradients: this.preserveGradients,
                dispersion: input.lens.dispersion,
                // Frost stays in CSS backdrop-filter blur() so edges mirror instead of ringing dark.
                frost: 0,
                margin: 0,
            };
            const active = this.resolveMountedVariant(this.tier);
            const elements = {};
            const template = document.createElementNS(SVG_NS, 'svg');
            for (const variant of this.mountedVariants) {
                const id = variant === active ? this.id : this.variantId(variant);
                elements[variant] = parseFilter(svgInput, variant, id, template);
            }
            const defs = lensDefs(this.options.root);
            const previous = this.elements;
            // Replace in place so `this.id` never briefly dangles.
            for (const variant of this.mountedVariants) {
                const next = elements[variant];
                if (!next)
                    continue;
                const anchor = previous?.[variant];
                if (anchor?.parentNode === defs)
                    anchor.replaceWith(next);
                else
                    defs.appendChild(next);
            }
            this.svgInput = svgInput;
            this.elements = elements;
            this.slices = maps.slices ?? null;
            this.bakedBox = { width: input.width, height: input.height };
        }, preview);
    }
    resolveMountedVariant(tier) {
        const wanted = tier ?? 'full';
        if (this.mountedVariants.includes(wanted))
            return wanted;
        return this.mountedVariants[0] ?? 'full';
    }
    getActiveElement() {
        return this.elements?.[this.resolveMountedVariant(this.tier)] ?? null;
    }
    getSlices() {
        return this.slices;
    }
    getBakedBox() {
        return this.bakedBox;
    }
    setPreserveGradients(value, width, height) {
        if (this.disposed || this.preserveGradients === value)
            return;
        this.preserveGradients = value;
        const input = this.svgInput;
        const elements = this.elements;
        const full = elements?.full;
        if (!input || !elements || !full)
            return;
        input.preserveGradients = value;
        const element = parseFilter({ ...input, width, height }, 'full', full.id);
        full.replaceWith(element);
        elements.full = element;
    }
    /** Only the full filter uses dispersion. Rebuild it only when the tap count changes. */
    setOptics({ dispersion }, width, height) {
        const input = this.svgInput;
        const elements = this.elements;
        const full = elements?.full;
        if (!input || !elements || !full || input.dispersion === dispersion)
            return;
        if (!patchDispersion(full, input.maxOffset, dispersion)) {
            const element = parseFilter({ ...input, width, height, dispersion }, 'full', full.id);
            full.replaceWith(element);
            elements.full = element;
        }
        input.dispersion = dispersion;
    }
    setMotion(tier) {
        if (tier === this.tier)
            return;
        const from = this.resolveMountedVariant(this.tier);
        const to = this.resolveMountedVariant(tier);
        this.tier = tier;
        if (!this.elements || from === to)
            return;
        const fromEl = this.elements[from];
        const toEl = this.elements[to];
        if (!fromEl || !toEl)
            return;
        // Release the active id before assigning it to the target variant.
        fromEl.id = this.variantId(from);
        toEl.id = this.id;
    }
    variantId(variant) {
        return `${this.id}--${variant}`;
    }
    cancelPendingUpdate() {
        this.bakes.cancel();
    }
    dispose() {
        if (this.disposed)
            return;
        this.disposed = true;
        const defs = this.getActiveElement()?.parentNode;
        for (const element of Object.values(this.elements ?? {}))
            element.remove();
        const container = defs?.parentElement;
        if (defs && !defs.childElementCount && container?.hasAttribute('data-glascii-internal')) {
            container.remove();
        }
        this.elements = null;
        this.slices = null;
        this.svgInput = null;
        this.bakedBox = null;
        this.bakes.dispose();
    }
}
