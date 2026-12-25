#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { decryptNcmFile } from "./ncm.js";

const HELP = `ncm-kit - decrypt NetEase Cloud Music .ncm files to .mp3 with embedded cover art

Usage:
  ncm-kit [INPUT ...] [-o OUTPUT_DIR]

Arguments:
  INPUT              .ncm file(s) or directory/directories (default: input/)

Options:
  -o, --output DIR   output directory for .mp3 files (default: output/)
      --no-embed-cover  skip embedding cover art via ffmpeg
  -h, --help         show this help
  -v, --version      show version

Examples:
  ncm-kit                       decrypt all input/*.ncm to output/
  ncm-kit song.ncm              decrypt one file to output/
  ncm-kit input/ -o out/        specify input directory and output directory`;

function readVersion() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(here, "..", "package.json"), "utf8"));
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

async function collectInputs(inputs, warn) {
  const files = [];
  for (const item of inputs) {
    const p = path.resolve(item);
    let stat;
    try {
      stat = await fs.promises.stat(p);
    } catch {
      warn(`[WARN] Not found: ${item}`);
      continue;
    }
    if (stat.isDirectory()) {
      const entries = await fs.promises.readdir(p);
      for (const name of entries.filter((n) => n.toLowerCase().endsWith(".ncm")).sort()) {
        files.push(path.join(p, name));
      }
    } else if (stat.isFile()) {
      files.push(p);
    }
  }
  return files;
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        output: { type: "string", short: "o", default: "output" },
        "no-embed-cover": { type: "boolean", default: false },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (err) {
    console.error(`${err.message}\n\n${HELP}`);
    return 2;
  }

  const { values, positionals } = parsed;
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (values.version) {
    console.log(readVersion());
    return 0;
  }

  const inputs = positionals.length > 0 ? positionals : ["input"];
  const files = await collectInputs(inputs, (msg) => console.error(msg));
  if (files.length === 0) {
    console.error("No .ncm files found");
    return 1;
  }

  const outputDir = path.resolve(values.output);
  let failed = 0;
  for (const file of files) {
    try {
      const { outputPath } = await decryptNcmFile(file, outputDir, {
        embedCover: !values["no-embed-cover"],
      });
      console.log(`[OK] ${path.basename(file)} -> ${outputPath}`);
    } catch (err) {
      failed++;
      console.error(`[FAIL] ${path.basename(file)}: ${err.message}`);
    }
  }
  return failed > 0 ? 1 : 0;
}

process.exitCode = await main();
