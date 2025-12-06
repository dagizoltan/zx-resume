
import { component, handler } from "../core/component.ts";
import { html } from "../render/ssr.ts";
import { Signal } from "../core/signals.ts";
import { Show } from "../core/structure.ts";

export const Modal = component("Modal", (props: { isOpen: Signal<boolean>, onClose: any, title: string, children: any }) => {
    return html`
        <${Show} when=${props.isOpen}>
            ${() => html`
                <div style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;">
                    <div style="background: white; border-radius: 8px; min-width: 300px; max-width: 500px; width: 100%;">
                        <div style="padding: 15px; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; align-items: center;">
                            <h3 style="margin: 0;">${props.title}</h3>
                            <button onClick=${props.onClose} style="background: none; border: none; font-size: 20px; cursor: pointer;">&times;</button>
                        </div>
                        <div style="padding: 20px;">
                            ${props.children}
                        </div>
                    </div>
                </div>
            `}
        <//>
    `;
});
