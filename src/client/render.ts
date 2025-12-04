
import htm from "https://esm.sh/htm@3.1.1";

// Minimal h function for Client (Direct DOM)
function h(tag: string, props: Record<string, any> | null, ...children: any[]): HTMLElement | Text | DocumentFragment {
    if (typeof tag === 'function') {
        // It's a component (like For/Show) running on client?
        // We shouldn't really be running components on client except for templates.
        // For templates, they might just return VNodes or DOM.
        // Let's assume tag is string for now.
        return (tag as any)(props, children);
    }

    const el = document.createElement(tag);

    if (props) {
        for (const [key, val] of Object.entries(props)) {
            if (key.startsWith('on')) {
                // Event listeners - usually handled by global delegation,
                // but for dynamic items we might need to attach if they don't have IDs?
                // Phase 1 relied on data-handler IDs.
                // Dynamic items won't have pre-generated IDs from server!
                // We need to generate IDs on client or attach listeners directly.
                // Attaching directly is easier for "No VDOM".
                const eventName = key.slice(2).toLowerCase();
                el.addEventListener(eventName, val);
            } else if (key === 'style' && typeof val === 'object') {
                Object.assign(el.style, val);
            } else {
                el.setAttribute(key, String(val));
            }
        }
    }

    children.flat().forEach(child => {
        if (child instanceof Node) {
            el.appendChild(child);
        } else if (child !== null && child !== undefined && child !== false) {
             // Handle signals?
             // If child is a signal, we should bind it.
             if (child && typeof child.get === 'function') {
                 // Create text node and bind
                 const text = document.createTextNode(String(child.get()));
                 child.subscribe({ update: () => text.textContent = String(child.get()) });
                 el.appendChild(text);
             } else {
                 el.appendChild(document.createTextNode(String(child)));
             }
        }
    });

    return el;
}

export const html = htm.bind(h);
