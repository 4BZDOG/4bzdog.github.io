/** CSS rules and SVG fragment references are local to a document or shadow tree. */
export function lensRoot(element) {
    const root = element.getRootNode?.();
    return root?.nodeType === 11 && 'host' in root ? root : element.ownerDocument;
}
// Independently bundled copies can share a document and its fragment namespace.
const sequence = Symbol.for('glascii.resourceSequence');
export function nextResourceId() {
    const realm = globalThis;
    realm[sequence] = (realm[sequence] ?? 0) + 1;
    return realm[sequence];
}
