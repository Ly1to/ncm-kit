import { createCipheriv } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildKeystream, buildRc4Box, xorByte, xorKeystream } from "../src/crypto.js";
import { decryptNcmBuffer, extractTags, parseMeta } from "../src/ncm.js";

const CORE_KEY = Buffer.from("hzHRAmso5kInbaxW");
const META_KEY = Buffer.from("2331346c6a6b5f215c5d2630553c2728", "hex");
const KEY_PREFIX = Buffer.from("neteasecloudmusic");
const META_PREFIX = Buffer.from("163 key(Don't modify):");
const MAGIC = Buffer.from("CTENFDAM");

function aesEcbEncrypt(data, key) {
  const cipher = createCipheriv("aes-128-ecb", key, null);
  return Buffer.concat([cipher.update(data), cipher.final()]);
}

function buildSyntheticNcm({ audio, rc4Key, meta, cover }) {
  const keyPlain = Buffer.concat([KEY_PREFIX, rc4Key]);
  const keyData = xorByte(aesEcbEncrypt(keyPlain, CORE_KEY), 0x64);

  const metaJson = Buffer.from(JSON.stringify(meta), "utf8");
  const metaPlain = Buffer.concat([Buffer.from("music:"), metaJson]);
  const metaEnc = Buffer.from(aesEcbEncrypt(metaPlain, META_KEY).toString("base64"), "latin1");
  const metaData = xorByte(Buffer.concat([META_PREFIX, metaEnc]), 0x63);

  const mask = buildKeystream(buildRc4Box(rc4Key));
  const encryptedAudio = xorKeystream(audio, mask);

  const parts = [MAGIC, Buffer.alloc(2)];
  const keyLen = Buffer.alloc(4);
  keyLen.writeUInt32LE(keyData.length);
  parts.push(keyLen, keyData);
  const metaLen = Buffer.alloc(4);
  metaLen.writeUInt32LE(metaData.length);
  parts.push(metaLen, metaData, Buffer.alloc(4), Buffer.alloc(5));
  const coverLen = Buffer.alloc(4);
  coverLen.writeUInt32LE(cover.length);
  parts.push(coverLen, cover, encryptedAudio);
  return Buffer.concat(parts);
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test("decrypts synthetic NCM audio, metadata and cover", () => {
  const rc4Key = Buffer.from("0123456789abcdef");
  const audio = Buffer.concat([Buffer.from("ID3"), Buffer.from("fake audio payload ".repeat(50))]);
  const meta = {
    musicName: "Test Song",
    artist: [["Artist A", 1], ["Artist B", 2]],
    format: "mp3",
  };
  const cover = Buffer.concat([PNG_MAGIC, Buffer.from("png")]);
  const ncm = buildSyntheticNcm({ audio, rc4Key, meta, cover });

  const result = decryptNcmBuffer(ncm);
  assert.deepEqual(result.audio, audio);
  assert.deepEqual(result.meta, meta);
  assert.deepEqual(result.cover, cover);
  assert.equal(result.coverExt, ".png");
  assert.deepEqual(extractTags(result.meta), { title: "Test Song", artist: "Artist A/Artist B" });
});

test("parseMeta tolerates missing or malformed metadata", () => {
  assert.deepEqual(parseMeta(Buffer.alloc(0)), {});
  assert.deepEqual(parseMeta(Buffer.from("garbage")), {});
});

test("rejects bad magic", () => {
  assert.throws(() => decryptNcmBuffer(Buffer.alloc(64)), /bad magic/);
});

test("CLI writes decrypted mp3 without ffmpeg", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ncm-kit-test-"));
  try {
    const audio = Buffer.concat([Buffer.from("ID3"), Buffer.from("payload")]);
    const ncm = buildSyntheticNcm({
      audio,
      rc4Key: Buffer.from("keykeykeykeykey1"),
      meta: { musicName: "CLI Song", artist: [["Singer", 1]] },
      cover: Buffer.concat([PNG_MAGIC, Buffer.from("png")]),
    });
    const inputDir = path.join(tmp, "in");
    const outputDir = path.join(tmp, "out");
    fs.mkdirSync(inputDir);
    fs.writeFileSync(path.join(inputDir, "song.ncm"), ncm);

    const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
    const res = spawnSync(process.execPath, [cli, inputDir, "-o", outputDir, "--no-embed-cover"], {
      encoding: "utf8",
    });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /\[OK\] song\.ncm/);
    assert.deepEqual(fs.readFileSync(path.join(outputDir, "song.mp3")), audio);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
