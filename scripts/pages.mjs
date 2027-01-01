import { cp, readFile, writeFile } from "node:fs/promises";
await cp("public", "dist", { recursive: true });
const html = await readFile("public/index.html", "utf8");
await writeFile(
  "dist/index.html",
  html.replace('<html lang="es">', '<html lang="en" data-browser-only>')
);
