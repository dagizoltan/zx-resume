
import { component } from "../core/component.ts";
import { html } from "../render/ssr.ts";

export const Card = component("Card", (props: { title?: string, children: any, style?: string }) => {
    return html`
        <div style="border: 1px solid #ddd; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1); ${props.style || ''}">
            ${props.title ? html`<div style="background: #f7f7f7; padding: 10px 15px; border-bottom: 1px solid #ddd; font-weight: bold;">${props.title}</div>` : null}
            <div style="padding: 15px;">
                ${props.children}
            </div>
        </div>
    `;
});
