import { LensMapSet, resolveSupportedGlassCornerShape, } from './glassLensMapCache.js';
function fieldInput(input, kind) {
    const cornerShape = kind === 'svg' ? input.cornerShape : resolveSupportedGlassCornerShape(input.cornerShape);
    // The CSS overlay keeps native box shadows in all three motion modes.
    const shadows = kind === 'safari' ? undefined : input.innerShadows;
    return {
        width: input.width,
        height: input.height,
        corners: input.corners,
        ...(cornerShape ? { cornerShape } : {}),
        ...(input.ellipse ? { ellipse: true } : {}),
        ...(input.orientation ? { orientation: input.orientation } : {}),
        ...(shadows?.length ? { innerShadows: shadows } : {}),
        params: input.lens,
        density: input.density,
        ...(input.displacementStrips ? { displacementStrips: true } : {}),
    };
}
let nextSlot = 1;
/** One host owns one baker slot. Ignore stale results even if a custom baker
 * cannot abort, then let LensMapSet own decoding and atomic replacement. */
export class HostBakes {
    kind;
    options;
    slot;
    maps = new LensMapSet();
    images = null;
    generation = 0;
    constructor(kind, id, options) {
        this.kind = kind;
        this.options = options;
        const prefix = kind === 'svg' ? id : `${kind}/${id}`;
        this.slot = `${prefix}/${nextSlot++}`;
    }
    begin() {
        this.maps.cancel();
        return ++this.generation;
    }
    /** Installed blobs remain leased while a live preview reprojects them. */
    getBakedImages() {
        return this.images;
    }
    async svg(input, install, preview) {
        const generation = this.begin();
        if (preview)
            this.options.baker.cancel(this.slot);
        const maps = preview ??
            (await this.options.baker.bake(this.slot, fieldInput(input, this.kind), {
                slice: this.options.sliceMaps === true,
            }));
        if (!maps || generation !== this.generation)
            return false;
        let decoded = false;
        const replace = (extra) => this.maps.replace(this.options.mapUrls, [maps.displacement, maps.displacementY, maps.light, maps.shade, ...extra], ([displacementHref, displacementYHref, lightHref, shadeHref, ...urls]) => {
            decoded = true;
            const [xCol, xRow, xCenter, yCol, yRow, yCenter] = urls;
            install({
                displacementHref,
                displacementYHref,
                ...(xCol && xRow && xCenter && yCol && yRow && yCenter
                    ? { strips: { x: [xCol, xRow, xCenter], y: [yCol, yRow, yCenter] } }
                    : {}),
                lightHref,
                shadeHref,
                slices: maps.slices,
                maxOffset: maps.maxOffset,
                lightMax: maps.lightMax,
                shadeMax: maps.shadeMax,
                shadowShade: maps.shadowShade,
            });
            this.images = maps;
        });
        if (!maps.strips)
            return replace([]);
        try {
            return await replace([...maps.strips.x, ...maps.strips.y]);
        }
        catch (error) {
            // A failed strip decode must not displace the last good lens.
            if (decoded)
                throw error;
            if (generation !== this.generation)
                return false;
            return replace([]);
        }
    }
    async safari(input, install) {
        const generation = this.begin();
        const images = await this.options.baker.bakeSafari(this.slot, fieldInput(input, this.kind));
        if (!images || generation !== this.generation)
            return false;
        return this.maps.replace(this.options.mapUrls, [images.light, images.bevelMask, images.bevelBg], install);
    }
    cancel() {
        this.generation++;
        this.options.baker.cancel(this.slot);
        this.maps.cancel();
    }
    dispose() {
        this.cancel();
        this.images = null;
        this.maps.dispose();
    }
}
