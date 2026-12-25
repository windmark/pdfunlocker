# PDF Unlocker

> **Disclaimer:** This project is vibe coded and just for fun.

PDF Unlocker is a web tool that removes the password from PDF files. All work happens in your browser. Your files never leave your device.

**Open the app: [windmark.github.io/pdfunlocker](https://windmark.github.io/pdfunlocker/)**

## Use

1. Drop PDF files or folders on the page, or click to select files.
2. Enter the password, if a file needs one. Turn off **Same for all** to enter a different password for each file.
3. Download the files one by one, all together or as a ZIP.

Some files open without a password but block printing or copying. The app removes these restrictions at once.

You need to know the password. The app does not guess or crack it.

## How it works

[MuPDF](https://mupdf.com/) runs as WebAssembly in a web worker, so the page stays responsive. It opens the file with your password and saves it again without encryption. Text, fonts and layout stay the same. The browser downloads about 5 MB on the first visit.

A digital signature in a PDF is not valid after the file changes.

## Develop

You need Node.js 22.

```sh
npm ci
npm run dev        # start a local server
npm run lint       # ESLint
npm run typecheck  # TypeScript
npm test           # Vitest
npm run build      # production build in dist/
```

CI runs all these checks on each pull request. A push to `main` deploys `dist/` to GitHub Pages and publishes the Docker image.

## Run it with Docker

```sh
docker run -d -p 8080:80 ghcr.io/windmark/pdfunlocker:latest
```

Then open `http://localhost:8080`. Each image also has the short commit hash as a tag.

## Documentation

[AGENTS.md](AGENTS.md) has the project map and the rules for contributors and coding agents.

## License

[AGPL-3.0](LICENSE). MuPDF uses the same license.
