#!/usr/bin/env python3
"""NCM to MP3 decryptor.

Usage:
    python3 src/ncmdump.py [INPUT ...] [-o OUTPUT_DIR]

INPUT may be .ncm files or directories (default: input/).
Outputs <name>.mp3 with embedded cover; cover images are not saved.
"""

from __future__ import annotations

import argparse
import base64
import json
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

MAGIC = b"CTENFDAM"
CORE_KEY = b"hzHRAmso5kInbaxW"
META_KEY = bytes.fromhex("2331346c6a6b5f215c5d2630553c2728")
KEY_PREFIX = b"neteasecloudmusic"
META_PREFIX = b"163 key(Don't modify):"


def aes_ecb_decrypt(data: bytes, key: bytes) -> bytes:
    """AES-128-ECB decrypt and unpad PKCS7."""
    cipher = Cipher(algorithms.AES(key), modes.ECB())
    decryptor = cipher.decryptor()
    plain = decryptor.update(data) + decryptor.finalize()
    unpadder = padding.PKCS7(128).unpadder()
    return unpadder.update(plain) + unpadder.finalize()


def xor_bytes(data: bytes, key: int) -> bytes:
    return bytes(b ^ key for b in data)


def parse_meta(meta_data: bytes) -> dict:
    if not meta_data:
        return {}
    raw = xor_bytes(meta_data, 0x63)
    if raw.startswith(META_PREFIX):
        raw = raw[len(META_PREFIX):]
    try:
        plain = aes_ecb_decrypt(base64.b64decode(raw), META_KEY)
        if plain.startswith(b"music:"):
            plain = plain[len(b"music:"):]
        return json.loads(plain.decode("utf-8"))
    except Exception:
        return {}


def build_rc4_box(key: bytes) -> list[int]:
    """Initialize the 256-byte box with NCM's RC4 KSA."""
    box = list(range(256))
    last_byte = 0
    key_offset = 0
    for i in range(256):
        swap = box[i]
        c = (swap + last_byte + key[key_offset]) & 0xFF
        key_offset = (key_offset + 1) % len(key)
        box[i] = box[c]
        box[c] = swap
        last_byte = c
    return box


def build_keystream(box: list[int]) -> bytes:
    """Build the 256-byte repeating keystream."""
    mask = bytearray(256)
    for i in range(256):
        index = (i + 1) % 256
        a = box[index]
        mask[i] = box[(a + box[(a + index) % 256]) % 256]
    return bytes(mask)


def guess_cover_ext(cover: bytes) -> str:
    if cover.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    return ".jpg"


def decrypt_ncm(path: Path, output_dir: Path) -> None:
    data = path.read_bytes()
    pos = 0

    def take(n: int) -> bytes:
        nonlocal pos
        chunk = data[pos:pos + n]
        if len(chunk) != n:
            raise ValueError(f"Truncated file: cannot read {n} bytes at {pos}")
        pos += n
        return chunk

    if take(8) != MAGIC:
        raise ValueError("Invalid NCM file (bad magic)")
    take(2)  # gap

    key_len = struct.unpack("<I", take(4))[0]
    audio_key = aes_ecb_decrypt(xor_bytes(take(key_len), 0x64), CORE_KEY)
    if audio_key.startswith(KEY_PREFIX):
        audio_key = audio_key[len(KEY_PREFIX):]

    meta_len = struct.unpack("<I", take(4))[0]
    meta = parse_meta(take(meta_len))

    take(4)  # CRC32
    take(5)  # gap

    cover_len = struct.unpack("<I", take(4))[0]
    cover = take(cover_len) if cover_len else b""

    mask = build_keystream(build_rc4_box(audio_key))
    audio = bytes(b ^ mask[i % 256] for i, b in enumerate(data[pos:]))

    output_dir.mkdir(parents=True, exist_ok=True)
    mp3_path = output_dir / f"{path.stem}.mp3"

    temp_cover: Path | None = None
    if cover:
        with tempfile.NamedTemporaryFile(
            dir=output_dir, suffix=guess_cover_ext(cover), delete=False
        ) as tc:
            tc.write(cover)
            temp_cover = Path(tc.name)

    # Write decrypted audio to a temp file, then remux with cover.
    with tempfile.NamedTemporaryFile(
        dir=output_dir, suffix=".mp3", delete=False
    ) as tmp:
        tmp.write(audio)
        tmp_path = Path(tmp.name)

    try:
        if temp_cover is not None and shutil.which("ffmpeg"):
            cmd = [
                "ffmpeg", "-y", "-loglevel", "error",
                "-i", str(tmp_path),
                "-i", str(temp_cover),
                "-map", "0:a", "-map", "1:v",
                "-c", "copy",
                "-id3v2_version", "3",
                "-metadata:s:v", "title=Album cover",
                "-metadata:s:v", "comment=Cover (front)",
                "-disposition:v", "attached_pic",
            ]
            title = meta.get("musicName")
            artist = meta.get("artist")
            if isinstance(artist, list):
                artist = "/".join(a[0] if isinstance(a, list) else str(a) for a in artist)
            if title:
                cmd += ["-metadata", f"title={title}"]
            if artist:
                cmd += ["-metadata", f"artist={artist}"]
            cmd.append(str(mp3_path))
            subprocess.run(cmd, check=True)
        else:
            shutil.move(str(tmp_path), mp3_path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink()
        if temp_cover is not None and temp_cover.exists():
            temp_cover.unlink()

    print(f"[OK] {path.name} -> {mp3_path}")


def collect_inputs(inputs: list[str]) -> list[Path]:
    files: list[Path] = []
    for item in inputs:
        p = Path(item)
        if p.is_dir():
            files.extend(sorted(p.glob("*.ncm")))
        elif p.is_file():
            files.append(p)
        else:
            print(f"[WARN] Not found: {p}", file=sys.stderr)
    return files


def main() -> int:
    parser = argparse.ArgumentParser(
        prog="ncmdump.py",
        description="Decrypt NetEase Cloud Music .ncm files to .mp3 with embedded cover art.",
        epilog=(
            "examples:\n"
            "  python3 src/ncmdump.py                     decrypt all input/*.ncm to output/\n"
            "  python3 src/ncmdump.py song.ncm            decrypt one file to output/\n"
            "  python3 src/ncmdump.py input/ -o out/      specify input directory and output directory"
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(
        "inputs", nargs="*", default=["input"], metavar="INPUT",
        help="NCM file(s) or directory/directories to decrypt (default: input/)",
    )
    parser.add_argument(
        "-o", "--output", default="output", metavar="DIR",
        help="output directory for .mp3 files (default: output/)",
    )
    args = parser.parse_args()

    files = collect_inputs(args.inputs)
    if not files:
        print("No .ncm files found", file=sys.stderr)
        return 1

    output_dir = Path(args.output)
    failed = 0
    for f in files:
        try:
            decrypt_ncm(f, output_dir)
        except Exception as e:
            failed += 1
            print(f"[FAIL] {f.name}: {e}", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
