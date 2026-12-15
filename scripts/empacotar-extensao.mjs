#!/usr/bin/env node
// Gera o pacote ZIP da extensão MW Certidões para instalação local (chrome://extensions → Carregar sem compactação).
// Saídas: public/extensoes/mw-certidoes.zip (servido pela Central em /extensoes/mw-certidoes.zip)
//         public/extensoes/mw-certidoes-<versão>.zip
// O ZIP é determinístico (datas fixas, ordem alfabética): o mesmo código gera o mesmo arquivo.
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const origem = join(raiz, "extensions", "mw-certidoes");
const destino = join(raiz, "public", "extensoes");
const IGNORAR = new Set(["test", "node_modules", ".DS_Store"]);

async function listar(dir) {
  const out = [];
  for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (IGNORAR.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listar(p))); else out.push(p);
  }
  return out;
}

const manifest = JSON.parse(await readFile(join(origem, "manifest.json"), "utf8"));
const zip = new JSZip();
const data = new Date("2026-01-01T00:00:00Z");
for (const arquivo of await listar(origem)) {
  zip.file("mw-certidoes/" + relative(origem, arquivo).split(sep).join("/"), await readFile(arquivo), { date: data, createFolders: false });
}
const bytes = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 } });
await mkdir(destino, { recursive: true });
await writeFile(join(destino, "mw-certidoes.zip"), bytes);
await writeFile(join(destino, `mw-certidoes-${manifest.version}.zip`), bytes);
console.log(`MW Certidões v${manifest.version}: ${Object.keys(zip.files).length} arquivos, ${Math.round(bytes.length / 1024)} KB → public/extensoes/mw-certidoes.zip`);
