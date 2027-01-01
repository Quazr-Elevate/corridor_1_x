// Every font size comes from app/type.css. Text drawn inside artwork may use
// container units, because it has to scale with the picture.
import { readFileSync, readdirSync } from "node:fs";
import postcss from "postcss";

const LOCAL = /^--(fs|sub|small|xs|u|h2|big|sz|s)$/;
const SIZE = /(?<![\w.-])[\d.]*\d(px|rem|em|vw|vh|dvh|svh)\b/;
const bad = [];

for (const root of ["app", "components"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = `${root}/${name}`;
    if (/\.tsx?$/.test(file)) {
      readFileSync(file, "utf8").split("\n").forEach((line, i) => {
        for (const [found] of line.matchAll(/text-\[[\d.]+(px|rem|em)\]|fontSize: *["']?\d[^,}]*/g))
          bad.push(`${file}:${i + 1} ${found}`);
      });
      continue;
    }
    if (!file.endsWith(".css") || file === "app/type.css") continue;
    postcss.parse(readFileSync(file, "utf8")).walkDecls((d) => {
      if (d.prop !== "font-size" && d.prop !== "font" && !LOCAL.test(d.prop)) return;
      // In the shorthand, the part after the slash is the line height.
      const size = d.prop === "font" ? d.value.replace(/\/\s*[\d.]+(px)?/, "") : d.value;
      if (/cq[wihb]/.test(size) || size === "1em" || !SIZE.test(size)) return;
      bad.push(`${file}:${d.source.start.line} ${d.prop}: ${d.value}`);
    });
  }

if (bad.length) {
  console.error(`Use a --text-* variable from app/type.css:\n${bad.join("\n")}`);
  process.exit(1);
}
