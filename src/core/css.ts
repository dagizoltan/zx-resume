
import { getRenderContext } from "./component.ts";

// Simple hash function (djb2)
function hash(str: string) {
    let hash = 5381;
    let i = str.length;
    while(i) {
      hash = (hash * 33) ^ str.charCodeAt(--i);
    }
    return hash >>> 0;
}

export function css(strings: TemplateStringsArray, ...values: any[]) {
    let str = "";
    strings.forEach((string, i) => {
        str += string + (values[i] || "");
    });

    // Generate class name
    const className = `cls-${hash(str).toString(36)}`;
    const rule = `.${className} { ${str} }`;

    // Register style
    const ctx = getRenderContext();
    if (ctx) {
        if (!ctx.styles) ctx.styles = new Set();
        ctx.styles.add(rule);
    }

    return className;
}
