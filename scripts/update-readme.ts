import { readFileSync, writeFileSync } from "node:fs";
import { dependencies, devDependencies, engines } from "../package.json";

const technologies = [
  ["Mantine", dependencies["@mantine/core"], "339AF0", "mantine"],
  ["Node.js", engines.node, "44883E", "nodedotjs"],
  ["Electron", devDependencies.electron, "E73D2F", "electron"],
  [
    "Electron Builder",
    devDependencies["electron-builder"],
    "blue",
    "electronbuilder",
  ],
  ["TypeScript", devDependencies.typescript, "blue", "typescript"],
  ["React", dependencies.react, "61DAFB", "react"],
  ["Vite", devDependencies.vite, "9135FF", "vite"],
];

const badges = technologies.map(([name, version, color, logo]) => {
  const label = encodeURIComponent(name);
  const message = encodeURIComponent(version.replace(/^\^/, "v"));
  const url = `https://img.shields.io/badge/${label}-${message}-${color}?logo=${logo}&logoColor=${color}`;
  return `  <img alt="${name}" src="${url}">`;
});

const readmePath = new URL("../readme.md", import.meta.url);
const readme = readFileSync(readmePath, "utf8");
const start = "<!-- Badge Start -->";
const end = "<!-- Badge End -->";
const block = new RegExp(`${start}[\\s\\S]*?${end}`);
if (!block.test(readme)) {
  throw new Error("O bloco de badges não foi encontrado em readme.md.");
}

const newline = readme.includes("\r\n") ? "\r\n" : "\n";
const badgeBlock = [start, '<div align="center">', ...badges, "</div>", end];
const updatedReadme = readme.replace(block, badgeBlock.join(newline));
if (updatedReadme !== readme) {
  writeFileSync(readmePath, updatedReadme, "utf8");
}
