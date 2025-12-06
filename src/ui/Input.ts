
import { component } from "../core/component.ts";
import { html } from "../render/ssr.ts";
import { Signal } from "../core/signals.ts";

export const Input = component("Input", (props: { value: Signal<string> | string, onInput: any, placeholder?: string }) => {
    return html`
        <input
            value="${props.value}"
            onInput=${props.onInput}
            placeholder="${props.placeholder || ''}"
            style="padding: 8px; border: 1px solid #ccc; border-radius: 4px; width: 100%; box-sizing: border-box;"
        />
    `;
});
