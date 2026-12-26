// Serialized worker bake queue with LRU blob caching and cooperative page fallback.
import { opticalKey } from './mapKey.js';
const CANVAS_UNAVAILABLE_RE = /OffscreenCanvas|2D canvas unavailable/i;
const BAKE_DEADLINE_MS = 10_000;
const CACHE_BYTES = 16 * 1024 * 1024;
const CACHE_ENTRIES = 64;
const CACHE_DELIVERIES_PER_TASK = 4;
function signature(kind, input, slice) {
    return `${kind}/${slice}/${input.width}/${input.height}/${opticalKey(input, input.params, kind === 'safari')}`;
}
function payloadBytes(payload) {
    if (payload.kind === 'svg') {
        const { images } = payload;
        const strips = images.strips;
        const extra = strips ? [...strips.x, ...strips.y].reduce((total, blob) => total + blob.size, 0) : 0;
        return extra + images.displacement.size + (images.displacementY?.size ?? 0) + (images.light?.size ?? 0) + (images.shade?.size ?? 0);
    }
    const { images } = payload;
    return (images.light?.size ?? 0) + (images.bevelMask?.size ?? 0) + (images.bevelBg?.size ?? 0);
}
function snapshotInput(input) {
    return {
        ...input,
        corners: { ...input.corners },
        params: { ...input.params },
        ...(input.orientation ? { orientation: { ...input.orientation } } : {}),
        ...(input.innerShadows
            ? {
                innerShadows: input.innerShadows.map((shadow) => ({
                    ...shadow,
                    amount: [shadow.amount[0], shadow.amount[1], shadow.amount[2]],
                })),
            }
            : {}),
    };
}
export function createGlassLensBaker(options = {}) {
    const fallback = options.fallback ??
        (async (input, signal, slice) => {
            const { bakeGlassLensImagesOnPage } = await import('./glassLensBake.js');
            return bakeGlassLensImagesOnPage(input, signal, slice);
        });
    const safariFallback = options.safariFallback ??
        (async (input, signal) => {
            const { bakeGlassLensSafariImagesOnPage } = await import('./glassLensBake.js');
            return bakeGlassLensSafariImagesOnPage(input, signal);
        });
    const deadlineMs = options.deadlineMs ?? BAKE_DEADLINE_MS;
    const pending = new Map();
    // Hits should not wait for the current PNG encode. Conversely, throttling
    // their DOM installations must not idle a free worker.
    const cached = new Map();
    const cache = new Map();
    let cacheBytes = 0;
    let inFlight = null;
    let nextKey = 1;
    let worker = null;
    let disposed = false;
    let deadline = null;
    let delivery = null;
    let delivered = 0;
    const clearDeadline = () => {
        if (deadline !== null)
            clearTimeout(deadline);
        deadline = null;
    };
    const abortInFlight = () => {
        if (!inFlight || inFlight.cancelled)
            return;
        inFlight.cancelled = true;
        inFlight.abort.abort();
        inFlight.resolve(null);
    };
    const remember = (entry, payload) => {
        const bytes = payloadBytes(payload);
        if (bytes > CACHE_BYTES)
            return;
        const existing = cache.get(entry.signature);
        if (existing) {
            cache.delete(entry.signature);
            cacheBytes -= existing.bytes;
        }
        cache.set(entry.signature, { payload, bytes });
        cacheBytes += bytes;
        while (cacheBytes > CACHE_BYTES || cache.size > CACHE_ENTRIES) {
            const oldest = cache.entries().next();
            if (oldest.done)
                break;
            cache.delete(oldest.value[0]);
            cacheBytes -= oldest.value[1].bytes;
        }
    };
    const settle = (key, payload, error) => {
        if (!inFlight || inFlight.key !== key)
            return;
        const entry = inFlight;
        inFlight = null;
        clearDeadline();
        if (payload && !entry.cancelled)
            remember(entry, payload);
        if (!entry.cancelled) {
            if (error !== undefined)
                entry.reject(error);
            else
                entry.resolve(payload);
        }
        pump();
    };
    const pageBake = (entry) => {
        void Promise.resolve().then(async () => {
            if (entry.cancelled || disposed)
                return null;
            if (entry.kind === 'safari') {
                return { kind: 'safari', images: await safariFallback(entry.input, entry.abort.signal) };
            }
            return { kind: 'svg', images: await fallback(entry.input, entry.abort.signal, entry.slice) };
        }).then((payload) => settle(entry.key, payload), (error) => settle(entry.key, null, error));
    };
    const detachWorker = () => {
        if (worker && worker !== 'dead') {
            worker.onmessage = null;
            worker.onerror = null;
            worker.terminate();
        }
        worker = 'dead';
    };
    const retireWorker = (target) => {
        if (worker !== target || disposed)
            return;
        clearDeadline();
        detachWorker();
        if (!inFlight)
            return;
        inFlight.key = nextKey++;
        if (inFlight.cancelled)
            settle(inFlight.key, null);
        else
            pageBake(inFlight);
    };
    const postRequest = (targetWorker, entry) => {
        if (entry.kind === 'safari') {
            targetWorker.postMessage({ type: 'bake-safari', key: entry.key, input: entry.input });
        }
        else {
            targetWorker.postMessage({ type: 'bake', key: entry.key, input: entry.input, ...(entry.slice ? { slice: true } : {}) });
        }
    };
    const ensureWorker = () => {
        if (worker === 'dead')
            return null;
        if (worker)
            return worker;
        if (!options.workerFactory) {
            worker = 'dead';
            return null;
        }
        let target;
        try {
            target = options.workerFactory();
        }
        catch {
            worker = 'dead';
            return null;
        }
        worker = target;
        target.onmessage = (event) => {
            if (worker !== target || disposed)
                return;
            const response = event.data;
            if (response.type === 'ready') {
                // WebKit can drop messages posted before async worker startup installs onmessage.
                if (inFlight?.cancelled) {
                    settle(inFlight.key, null);
                }
                else if (inFlight) {
                    try {
                        postRequest(target, inFlight);
                    }
                    catch {
                        retireWorker(target);
                    }
                }
                return;
            }
            if (!inFlight || response.key !== inFlight.key)
                return;
            if (response.type === 'baked')
                settle(response.key, { kind: 'svg', images: response.images });
            else if (response.type === 'baked-safari')
                settle(response.key, { kind: 'safari', images: response.images });
            else if (CANVAS_UNAVAILABLE_RE.test(response.message))
                retireWorker(target);
            else
                settle(response.key, null, new Error(response.message));
        };
        target.onerror = () => retireWorker(target);
        return target;
    };
    const scheduleDelivery = () => {
        let finished = false;
        let frame = null;
        const run = () => {
            if (finished)
                return;
            finished = true;
            clearTimeout(timer);
            if (frame !== null)
                cancelAnimationFrame(frame);
            delivery = null;
            delivered = 0;
            for (const [slot, entry] of cached) {
                cached.delete(slot);
                // An entry may have been evicted since we yielded.
                if (!serveCached(slot, entry))
                    pending.set(slot, entry);
                if (delivery)
                    break;
            }
            pump();
        };
        const frames = typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function';
        const timer = setTimeout(run, frames ? 100 : 0);
        if (frames)
            frame = requestAnimationFrame(run);
        delivery = () => {
            finished = true;
            clearTimeout(timer);
            if (frame !== null)
                cancelAnimationFrame(frame);
        };
    };
    function serveCached(slot, entry) {
        const hit = cache.get(entry.signature);
        if (!hit)
            return false;
        if (delivery) {
            cached.set(slot, entry);
            return true;
        }
        cache.delete(entry.signature);
        cache.set(entry.signature, hit);
        entry.resolve(hit.payload);
        delivered += 1;
        if (delivered >= CACHE_DELIVERIES_PER_TASK)
            scheduleDelivery();
        return true;
    }
    function pump() {
        if (inFlight || disposed)
            return;
        for (const [slot, entry] of pending) {
            pending.delete(slot);
            if (serveCached(slot, entry))
                continue;
            const key = nextKey++;
            const running = { ...entry, slot, key, cancelled: false, abort: new AbortController() };
            inFlight = running;
            const target = ensureWorker();
            if (!target) {
                pageBake(running);
                return;
            }
            deadline = setTimeout(() => {
                deadline = null;
                if (inFlight?.key === key)
                    retireWorker(target);
            }, deadlineMs);
            try {
                postRequest(target, running);
            }
            catch {
                retireWorker(target);
            }
            return;
        }
    }
    const cancel = (slot) => {
        const waiting = pending.get(slot) ?? cached.get(slot);
        pending.delete(slot);
        cached.delete(slot);
        waiting?.resolve(null);
        if (inFlight?.slot === slot)
            abortInFlight();
    };
    const enqueue = (slot, kind, input, slice) => {
        if (disposed)
            return Promise.resolve(null);
        cancel(slot);
        const snapshot = snapshotInput(input);
        return new Promise((resolve, reject) => {
            const entry = { kind, input: snapshot, slice, signature: signature(kind, snapshot, slice), resolve, reject };
            if (serveCached(slot, entry))
                return;
            pending.set(slot, entry);
            pump();
        });
    };
    return {
        bake(slot, input, bakeOptions) {
            return enqueue(slot, 'svg', input, bakeOptions?.slice === true).then((payload) => payload?.kind === 'svg' ? payload.images : null);
        },
        bakeSafari(slot, input) {
            return enqueue(slot, 'safari', input, false).then((payload) => payload?.kind === 'safari' ? payload.images : null);
        },
        cancel,
        dispose() {
            if (disposed)
                return;
            disposed = true;
            clearDeadline();
            delivery?.();
            delivery = null;
            detachWorker();
            for (const entry of pending.values())
                entry.resolve(null);
            pending.clear();
            for (const entry of cached.values())
                entry.resolve(null);
            cached.clear();
            abortInFlight();
            inFlight = null;
            cache.clear();
            cacheBytes = 0;
        },
    };
}
