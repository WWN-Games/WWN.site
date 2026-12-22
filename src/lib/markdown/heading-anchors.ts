/* ============================================================================
   WWN — hast-плагин: якорные ссылки у заголовков.
   Работает после satteriHeadingIdsPlugin(): id уже проставлен, добавляем
   ссылку .article__anchor с иконкой.
   ============================================================================ */

import { defineHastPlugin } from "satteri";

export const headingAnchorsPlugin = defineHastPlugin({
  name: "heading-anchors",
  element: {
    filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
    visit(node, ctx) {
      const id = node.properties?.id;
      if (typeof id !== "string" || id === "") return;
      ctx.appendChild(node, {
        type: "element",
        tagName: "a",
        properties: { className: ["article__anchor"], tabIndex: 0, href: `#${id}` },
        children: [
          {
            type: "element",
            tagName: "span",
            properties: { className: ["icon", "icon-link"] },
            children: [],
          },
        ],
      });
    },
  },
});
