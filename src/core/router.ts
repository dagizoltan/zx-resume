
import { component } from "./component.ts";
import { html } from "../render/ssr.ts";

export const Link = component("Link", (props: { to: string, children: any, class?: string, style?: string }) => {
    return html`<a href="${props.to}" data-link="true" class="${props.class || ''}" style="${props.style || ''}">${props.children}</a>`;
});
