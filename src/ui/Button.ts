
import { component } from "../core/component.ts";
import { html } from "../render/ssr.ts";
import { css } from "../core/css.ts";

export const Button = component("Button", (props: { onClick?: any, children: any, variant?: 'primary'|'secondary', style?: string }) => {
    const baseClass = css`
        padding: 8px 16px;
        border: none;
        border-radius: 4px;
        cursor: pointer;
        font-size: 14px;
        transition: opacity 0.2s;
        &:hover { opacity: 0.9; }
    `;

    const primaryClass = css`background: #007bff; color: white;`;
    const secondaryClass = css`background: #6c757d; color: white;`;

    const variantClass = props.variant === 'secondary' ? secondaryClass : primaryClass;

    return html`<button onClick=${props.onClick} class="${baseClass} ${variantClass}" style="${props.style || ''}">${props.children}</button>`;
});
