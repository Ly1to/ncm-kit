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

## 🚀 Usage

Requires Node.js >= 18.3. There are no runtime dependencies to install. [`ffmpeg`](https://ffmpeg.org/) is optional — if present on `PATH`, cover art is embedded into the MP3.

### ✅ Recommended: link locally with pnpm

From the project directory, register the checkout so `ncm-kit` is available on your `PATH`:

```bash
cd /path/to/ncm-kit
pnpm link --global
```

Then run it from anywhere:

```bash
ncm-kit                              # decrypt all input/*.ncm into output/
ncm-kit "path/to/song.ncm" -o out/   # decrypt one file
ncm-kit input/ -o out/               # specify input/output directories
ncm-kit input/ --no-embed-cover      # skip cover embedding
ncm-kit --help
ncm-kit --version
```

Because this is a symlink to your working copy, code changes take effect immediately. To remove the link:

```bash
pnpm unlink --global
```

If `ncm-kit` is not found, make sure pnpm's global bin directory is on your `PATH` (run `pnpm setup` and restart your terminal).

### Run directly inside the project (no linking)

`src/cli.js` is executable and can be invoked straight from the repository:

```bash
./src/cli.js                              # input/ -> output/
./src/cli.js "input/ヨルシカ - 夜行.ncm"   # single file
./src/cli.js input/ -o out/
./src/cli.js --help
```

Or via Node:

```bash
node src/cli.js input/ -o out/
```

Each `.ncm` produces `<name>.mp3` in the output directory with ID3 cover art (`attached_pic`) and title/artist tags.

## 🛠 Development

```bash
pnpm test
```

## 📄 License

[MIT](LICENSE)
