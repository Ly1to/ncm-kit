import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  aesEcbDecrypt,
  buildKeystream,
  buildRc4Box,
  xorByte,
  xorKeystream,
} from "./crypto.js";

export const MAGIC = Buffer.from("CTENFDAM");
const CORE_KEY = Buffer.from("hzHRAmso5kInbaxW");
const META_KEY = Buffer.from("2331346c6a6b5f215c5d2630553c2728", "hex");
const KEY_PREFIX = Buffer.from("neteasecloudmusic");
const META_PREFIX = Buffer.from("163 key(Don't modify):");

class Reader {
  constructor(buf) {
    this.buf = buf;
    this.pos = 0;
  }

  take(n) {
    if (this.pos + n > this.buf.length) {
      throw new Error(`Truncated file: cannot read ${n} bytes at ${this.pos}`);
    }
    const chunk = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return chunk;
  }

  u32() {
    return this.take(4).readUInt32LE(0);
  }
}

export function parseMeta(metaData) {
  if (!metaData || metaData.length === 0) return {};
  let raw = xorByte(metaData, 0x63);
  if (raw.subarray(0, META_PREFIX.length).equals(META_PREFIX)) {
    raw = raw.subarray(META_PREFIX.length);
  }
  try {
    const encrypted = Buffer.from(raw.toString("latin1"), "base64");
    let plain = aesEcbDecrypt(encrypted, META_KEY);
    if (plain.subarray(0, 6).equals(Buffer.from("music:"))) {
      plain = plain.subarray(6);
    }
    return JSON.parse(plain.toString("utf8"));
  } catch {
    return {};
  }
}

export function guessCoverExt(cover) {
  if (cover.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return ".png";
  }
  return ".jpg";
}

/** Decrypt an in-memory NCM buffer into audio, metadata and cover. */
export function decryptNcmBuffer(data) {
  const reader = new Reader(data);
  if (!reader.take(8).equals(MAGIC)) {
    throw new Error("Invalid NCM file (bad magic)");
  }
  reader.take(2); // gap

  const keyLen = reader.u32();
  let audioKey = aesEcbDecrypt(xorByte(reader.take(keyLen), 0x64), CORE_KEY);
  if (audioKey.subarray(0, KEY_PREFIX.length).equals(KEY_PREFIX)) {
    audioKey = audioKey.subarray(KEY_PREFIX.length);
  }

  const metaLen = reader.u32();
  const meta = parseMeta(reader.take(metaLen));

  reader.take(4); // CRC32
  reader.take(5); // gap

  const coverLen = reader.u32();
  const cover = coverLen ? reader.take(coverLen) : Buffer.alloc(0);

  const mask = buildKeystream(buildRc4Box(audioKey));
  const audio = xorKeystream(data.subarray(reader.pos), mask);

  return { audio, meta, cover, coverExt: guessCoverExt(cover) };
}

export function extractTags(meta) {
  let artist = meta?.artist;
  if (Array.isArray(artist)) {
    artist = artist
      .map((a) => (Array.isArray(a) ? String(a[0] ?? "") : String(a)))
      .filter(Boolean)
      .join("/");
  }
  const title = typeof meta?.musicName === "string" && meta.musicName ? meta.musicName : undefined;
  return {
    title,
    artist: typeof artist === "string" && artist ? artist : undefined,
  };
}

let ffmpegChecked = false;
let ffmpegAvailable = false;

export function hasFfmpeg() {
  if (!ffmpegChecked) {
    const res = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
    ffmpegAvailable = !res.error && res.status === 0;
    ffmpegChecked = true;
  }
  return ffmpegAvailable;
}

function buildFfmpegArgs({ audioTmp, coverTmp, outputPath, meta }) {
  const { title, artist } = extractTags(meta);
  const args = [
    "-y",
    "-loglevel", "error",
    "-i", audioTmp,
    "-i", coverTmp,
    "-map", "0:a",
    "-map", "1:v",
    "-c", "copy",
    "-id3v2_version", "3",
    "-metadata:s:v", "title=Album cover",
    "-metadata:s:v", "comment=Cover (front)",
    "-disposition:v", "attached_pic",
  ];
  if (title) args.push("-metadata", `title=${title}`);
  if (artist) args.push("-metadata", `artist=${artist}`);
  args.push(outputPath);
  return args;
}

/**
 * Decrypt an NCM file to <outputDir>/<name>.mp3.
 * Cover art is embedded via ffmpeg when available and embedCover is true.
 */
export async function decryptNcmFile(inputPath, outputDir, { embedCover = true } = {}) {
  const data = await fs.promises.readFile(inputPath);
  const { audio, meta, cover, coverExt } = decryptNcmBuffer(data);

  await fs.promises.mkdir(outputDir, { recursive: true });
  const outputPath = path.join(outputDir, `${path.parse(inputPath).name}.mp3`);

  const useFfmpeg = embedCover && cover.length > 0 && hasFfmpeg();
  if (!useFfmpeg) {
    await fs.promises.writeFile(outputPath, audio);
    return { outputPath, meta, embedded: false };
  }

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "ncm-kit-"));
  try {
    const audioTmp = path.join(tmpDir, "audio.mp3");
    const coverTmp = path.join(tmpDir, `cover${coverExt}`);
    await fs.promises.writeFile(audioTmp, audio);
    await fs.promises.writeFile(coverTmp, cover);

    const res = spawnSync("ffmpeg", buildFfmpegArgs({ audioTmp, coverTmp, outputPath, meta }), {
      encoding: "utf8",
    });
    if (res.error) throw res.error;
    if (res.status !== 0) {
      throw new Error(`ffmpeg failed (exit ${res.status}): ${(res.stderr || "").trim()}`);
    }
    return { outputPath, meta, embedded: true };
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
}
