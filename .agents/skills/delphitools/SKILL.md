---
name: delphitools
description: Measure colour contrast and colour blindness, and make favicons, image crops, conversions, QR codes and meta tags with the offline delphitools CLI (dt). Use when a LifeOS screen, token or asset needs a measured colour check or a small image job.
---

# delphitools

`dt` is one offline program for small design jobs. It is a tool for agents, not part of the app: never add it to `package.json`, the Docker image or the PWA.

Check first: `dt --version` must print `delphi 0.2.0`. If `dt` is missing, say so and go on without it. Install it only when the owner agreed. On the host: `infrastructure/scripts/server.sh install-delphitools`. Anywhere else:

```bash
cargo install --git https://github.com/1612elphi/delphitools-cli --rev cf3dad90a205465d8a8a35d9defc150fb75d4936 --locked
```

The pinned revision is v0.2.0 (license 0BSD). crates.io only has 0.1.0. The build downloads ONNX Runtime from `cdn.pyke.io` for the background remover.

## Contrast

`dt contrast` ends with exit code 0 even when the colours fail. Read the JSON:

```bash
dt contrast '#171a1b' '#ffffff' -j | jq -e '.aa_normal'   # exit 1 = below 4.5:1
```

- Text needs `aa_normal` (4.5:1). Large text, from 24 px or bold from 18.66 px, needs `aa_large` (3:1).
- Icons, borders that carry meaning and focus rings need a `ratio` of at least 3.
- Check light and dark, and every accent in `projectdashboardv1/src/launch.css` that the screen can use.
- Test the real background: accent text often sits on `--accent-soft`, not on `--surface`.
- `rgba()` and `color-mix()` are rejected. Mix them with the background first, or read the colour from the running screen.

## Colour blindness

```bash
dt colorblind screen.png --cb-type deuteranopia -o screen-deuteranopia.png
dt colorblind '#6c927a' --colour -j
```

Colour must not be the only sign. Compare `--success` with `--danger` and keep a label or an icon.

## Images

```bash
dt favicon icon.png --sizes 16,32,180,512 --ico -o favicons/
dt convert photo.png --to webp -o photo.webp
dt crop photo.png --ratio 9:16 --position center -o story.png
dt qr 'https://example.com' --size 512 -o qr.png
dt meta --title 'LifeOS' --description 'Text' --url 'https://example.com'
```

- WebP is lossless only and can be larger than the source. Compare file sizes and keep the smaller file.
- `dt qr --size` is approximate: 512 gave 495 px.
- `dt svgo` only removes comments and white space. It does not shorten paths.
- `dt trace` suits flat logos. Traced files can be larger than the PNG.
- Do not run `dt rmbg` without the owner's consent: it downloads a model of about 170 MB. The build on the host leaves it out.

Everything else: `dt agent`, or `dt <command> --help`.

## Rules

- Write to a scratch folder with `-o`. Move only the chosen file into the repository.
- The repository is public: no private photos, screenshots with personal entries or QR codes with tokens, also not as test files.
- Look at every generated image before using it.
- Report the measured value with both colours, for example "2.68:1, #5ea9b8 on #ffffff".

Not in the CLI, only on https://delphi.tools in the browser: subtitles, audio and video, PDF compression, metadata removal.
