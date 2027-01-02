// Font sizes and fonts come from app/type.css, corners from app/shape.css and
// colours from app/colors.css
// (page surfaces, paper and controls have their own shared files).
// Exceptions: text inside artwork may use container units, because it has to
// scale with the picture. Pure white and black, gradients and shadows may be
// written out. Mark a colour that belongs to one drawing with /* art */.
import { readFileSync, readdirSync } from "node:fs";
import postcss from "postcss";

const SHARED = new Set(["type", "colors", "globals", "materials", "controls"].map((n) => `app/${n}.css`));
const LOCAL = /^--(fs|sub|small|xs|u|h2|big|sz|s)$/;
const SIZE = /(?<![\w.-])[\d.]*\d(px|rem|em|vw|vh|dvh|svh)\b/;
const FONT = /"(DM Sans|Nunito Sans|Fragment Mono|Portal Switzer)"|'(DM Sans|Nunito Sans)'|\bSwitzer\b|\b(sans-serif|monospace)\b/;
const COLOUR = /#[\da-f]{3,8}\b|\brgba?\([^()]*\)/gi;
const NEUTRAL = /^(#fff[\da-f]?|#000[\da-f]?|#ffffff([\da-f]{2})?|#000000([\da-f]{2})?|rgba?\((255[ ,]+255[ ,]+255|0[ ,]+0[ ,]+0)\b.*)$/i;
const PICTURE = /shadow|filter|mask/;
// Each of these once had its own value on eight or nine pages.
const PALETTE = /^--(amber|amberbg|amber-bg|mint|blue|bluebg|violet|violetbg|violet-bg|lime|hover-lime|soft|base-green|black-ink|seg|wash|low|shade|green|positive|meter|groove|red|red-bg|title|ui)$/;
const TSX = [
  [/text-\[[\d.]+(px|rem|em)\]|fontSize: *["']?\d[^,}]*/g, "size"],
  [/\brounded(-[a-z]{1,2})?-\[[\d.]+(px|rem)\]|borderRadius: *["']?\d[^,}]*|\b(radius|rounded)=\{\d+\}/g, "corner"],
  [/\b(text|bg|border|fill|stroke)-\[(#|rgb)[^\]]*\]/g, "colour"],
];

const bad = { size: [], font: [], corner: [], colour: [] };

for (const root of ["app", "components"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = `${root}/${name}`;
    if (/\.tsx?$/.test(file)) {
      readFileSync(file, "utf8").split("\n").forEach((line, i) => {
        for (const [pattern, kind] of TSX) {
          if (kind !== "size" && (file.startsWith("components/art/") || line.includes("/* art */"))) continue;
          for (const [found] of line.matchAll(pattern)) bad[kind].push(`${file}:${i + 1} ${found}`);
        }
      });
      continue;
    }
    if (!file.endsWith(".css") || file === "app/type.css" || file === "app/shape.css") continue;
    postcss.parse(readFileSync(file, "utf8")).walkDecls((d) => {
      const where = `${file}:${d.source.start.line} ${d.prop}: ${d.value.slice(0, 80)}`;

      if (d.prop === "font-size" || d.prop === "font" || LOCAL.test(d.prop)) {
        // In the shorthand, the part after the slash is the line height.
        const size = d.prop === "font" ? d.value.replace(/\/\s*[\d.]+(px)?/, "") : d.value;
        if (!/cq[wihb]/.test(size) && size !== "1em" && SIZE.test(size)) bad.size.push(where);
      }

      if (d.parent.name !== "font-face" && FONT.test(d.value)) bad.font.push(where);

      // The parser may leave a trailing comment outside the declaration.
      const art = d.source.input.css.slice(d.source.start.offset, d.source.end.offset + 14).includes("/* art */");
      if (/^border(-[a-z]+)*-radius$|^--radius/.test(d.prop) && /\d(px|rem)/.test(d.value) && !art) bad.corner.push(where);

      if (art || SHARED.has(file) || PICTURE.test(d.prop) || /gradient/.test(d.value)) return;
      if (d.prop.startsWith("--") && !PALETTE.test(d.prop)) return;
      const value = d.value.replace(/url\([^)]*\)/g, "");
      if ((value.match(COLOUR) ?? []).some((c) => !NEUTRAL.test(c))) bad.colour.push(where);
    });
  }

const HELP = {
  size: "Use a --text-* variable from app/type.css",
  font: "Use a --font-* variable from app/type.css",
  corner: "Use a --radius-* variable from app/shape.css, or mark artwork with /* art */",
  colour: "Use a --color-* variable from app/colors.css, or mark artwork with /* art */",
};
for (const [kind, found] of Object.entries(bad))
  if (found.length) console.error(`${HELP[kind]}:\n${found.join("\n")}\n`);
if (Object.values(bad).some((found) => found.length)) process.exit(1);
