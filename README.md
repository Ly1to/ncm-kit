# 🎵 NCM Decryptor

Decrypt NetEase Cloud Music `.ncm` files into standard `.mp3` files, with cover art embedded (audio is never re-encoded).

## 📁 Project Structure

```
.
├── README.md
├── .gitignore
├── input/    # Raw encrypted files (*.ncm, not tracked)
├── src/      # Decryption source code
│   └── ncmdump.py
└── output/   # Decrypted audio only (*.mp3, not tracked)
```

> Cover images are only embedded into the MP3; they are not saved as separate files.

## 🚀 Usage

Requirements: Python 3, [`cryptography`](https://pypi.org/project/cryptography/), and `ffmpeg` / `ffprobe`.

```bash
pip install cryptography

# Decrypt all input/*.ncm into output/
python3 src/ncmdump.py

# Decrypt specific files/directories
python3 src/ncmdump.py "path/to/song.ncm" -o output/
```

Each `.ncm` produces `<name>.mp3` in the output directory with ID3 cover art (`attached_pic`) and title/artist tags.

## 📄 License

[MIT](LICENSE)
