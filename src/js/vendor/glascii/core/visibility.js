function sharedObserver(create, options) {
    const groups = new WeakMap();
    return (element, listener) => {
        const doc = element.ownerDocument;
        const view = doc.defaultView;
        if (!view)
            return null;
        let group = groups.get(doc);
        if (!group) {
            const targets = new WeakMap();
            const observer = create(view, (target) => {
                const listeners = targets.get(target);
                if (!listeners)
                    return;
                for (const run of listeners) {
                    try {
                        run();
                    }
                    catch (error) {
                        // A failed custom scene must not block the remaining notifications.
                        view.reportError(error);
                    }
                }
            });
            if (!observer)
                return null;
            group = { observer, targets, size: 0 };
            groups.set(doc, group);
        }
        const { targets, observer } = group;
        let listeners = targets.get(element);
        if (!listeners) {
            listeners = new Set();
            targets.set(element, listeners);
            group.size++;
            observer.observe(element, options);
        }
        listeners.add(listener);
        return () => {
            if (!listeners.delete(listener) || listeners.size)
                return;
            observer.unobserve(element);
            targets.delete(element);
            if (--group.size === 0) {
                observer.disconnect();
                groups.delete(doc);
            }
        };
    };
}
export const whenNearViewport = sharedObserver((view, notify) => {
    if (!view.IntersectionObserver)
        return null;
    return new view.IntersectionObserver((entries) => {
        for (const entry of entries)
            if (entry.isIntersecting)
                notify(entry.target);
    }, { rootMargin: '256px' });
});
export const watchSize = sharedObserver((view, notify) => {
    if (!view.ResizeObserver)
        return null;
    return new view.ResizeObserver((entries) => {
        for (const entry of entries)
            notify(entry.target);
    });
}, { box: 'border-box' });
