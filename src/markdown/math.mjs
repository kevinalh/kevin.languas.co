// @ts-check
import katex from "katex";

/**
 * Renders the math Sätteri parses (`$inline$` and `$$display$$`, emitted as
 * `code.math-inline` and `pre > code.math-display`) with KaTeX at build time.
 * The output is MathML only, which browsers draw natively, so pages need no
 * KaTeX stylesheet, fonts, or JavaScript.
 *
 * @type {Extract<NonNullable<import("@astrojs/markdown-satteri").SatteriProcessorOptions["hastPlugins"]>[number], { name: string }>}
 */
export const mathPlugin = {
  name: "katex-mathml",
  element: {
    filter: ["code"],
    visit(node, ctx) {
      const classes = /** @type {unknown[]} */ (node.properties?.className ?? []);
      const displayMode = classes.includes("math-display");
      if (!displayMode && !classes.includes("math-inline")) return;
      const tex = ctx.textContent(node);
      /** @param {boolean} throwOnError */
      const render = (throwOnError) => katex.renderToString(tex, { output: "mathml", displayMode, throwOnError });
      let value;
      try {
        value = render(true);
      } catch (error) {
        // A typo shows the source in red, with the error on hover, and a
        // warning in the terminal, instead of failing the build.
        const file = ctx.fileURL ? ctx.fileURL.pathname.split("/").pop() : "Markdown";
        console.warn(`[math] ${file}: ${error instanceof Error ? error.message : error}`);
        value = render(false);
      }
      ctx.replaceNode(displayMode ? ctx.parent(node) : node, { type: "raw", value });
    },
  },
};
