
import { component } from "../core/component.ts";
import { html } from "../render/ssr.ts";

export const Button = component("Button", (props: { onClick?: any, children: any, variant?: 'primary'|'secondary', style?: string }) => {
    const baseStyle = "padding: 8px 16px; border: none; border-radius: 4px; cursor: pointer; font-size: 14px;";
    const variants = {
        primary: "background: #007bff; color: white;",
        secondary: "background: #6c757d; color: white;"
    };

    const style = `${baseStyle} ${variants[props.variant || 'primary']} ${props.style || ''}`;

    return html`<button onClick=${props.onClick} style=${style}>${props.children}</button>`;
});
