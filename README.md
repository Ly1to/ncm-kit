# 🎵 NCM Decryptor (`ncm-kit`)

Decrypt NetEase Cloud Music `.ncm` files into standard `.mp3` files, with cover art embedded (audio is never re-encoded).

## 📁 Project Structure

```
.
├── README.md
├── DECRYPTION.md     # Decryption notes (local, untracked)
├── src/
│   ├── cli.js        # CLI entry (bin: ncm-kit)
│   ├── ncm.js        # NCM parsing / decryption / ffmpeg remux
│   └── crypto.js     # AES-ECB + NCM RC4 keystream
├── test/             # node:test suite
├── input/            # Raw encrypted files (*.ncm, not tracked)
└── output/           # Decrypted audio only (*.mp3, not tracked)
```

> Cover images are only embedded into the MP3; they are not saved as separate files.

## 🚀 Install

Requires Node.js >= 18.3. [`ffmpeg`](https://ffmpeg.org/) is optional — if present on `PATH`, cover art is embedded into the MP3.

```bash
# From a Git repository
pnpm add -g github:<user>/ncm-kit
# or
pnpm add -g git+https://github.com/<user>/ncm-kit.git

# After publishing to npm
pnpm add -g ncm-kit

# Local development: link the current checkout globally
pnpm link --global
```

## 🎧 Usage

```bash
# Decrypt all input/*.ncm into output/
ncm-kit

# Decrypt specific files or directories
ncm-kit "path/to/song.ncm" -o output/
ncm-kit input/ -o out/

# Skip cover embedding (writes raw decrypted MP3)
ncm-kit input/ --no-embed-cover

# Help / version
ncm-kit --help
ncm-kit --version
```

Each `.ncm` produces `<name>.mp3` in the output directory with ID3 cover art (`attached_pic`) and title/artist tags.

## 🛠 Development

```bash
pnpm test          # run node:test suite
pnpm start -- --help
```

## 📄 License

[MIT](LICENSE)
