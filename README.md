# PDF Unlocker

> **Disclaimer:** This project is vibe coded and just for fun.

PDF Unlocker is a web tool that removes the password from PDF files and redacts private details. All work happens in your browser. Your files never leave your device.

**Open the app: [windmark.github.io/pdfunlocker](https://windmark.github.io/pdfunlocker/)**

## Use

1. Drop PDF files or folders on the page, or click to select files.
2. Enter the password, if a file needs one. Turn off **Same for all** to enter a different password for each file.
   The app tries passwords that worked on the next files. It forgets them when you tap **Clear all** or close the page.
3. Download the files one by one, all together or as a ZIP.

Some files open without a password but block printing or copying. The app removes these restrictions at once.

You need to know the password. The app does not guess or crack it.

### Redact

Tap **Redact** at the top to black out private details. The PDF does not need a password for this.

1. Add your files. A single file opens at once. With more files, tap one in the list.
2. Tap a type to redact all details of that type. The app looks for names, addresses, IBANs, emails, phone numbers, reference numbers, amounts and dates. Nothing is redacted at first.
3. Tap any text to redact it. Then select the line, the block, the same text everywhere or numbers with the same format.
4. Use **Find text** to redact a text in the whole file. Use **Draw box** for pictures, signatures and scans.
5. Tap **Check** to look at each place in large size. You can skip this.
6. Save or share the copy. Tap **Edit** or any text to change it.

### Payslips

The app recognises a German payslip. Tap **German payslip** and pick who gets it:

- **Landlord**: keeps your name, employer, gross and net pay visible.
- **Housing benefit**: hides only what the office does not need.
- **New employer**: keeps gross pay visible, but no net pay.
- **Loan** and **parental allowance**: redact nothing, because these offices need the original. You can still turn on single fields.

Each choice shows a short reason with a source, and the fields that the app did not find. The advice is from December 2026 and is not legal advice.

### Check the result

Names and addresses are guesses. Always check the result before you share it.

The app keeps your work on each file until you tap **Clear all** or close the page.

## How it works

[MuPDF](https://mupdf.com/) runs as WebAssembly in a web worker, so the page stays responsive. It opens the file with your password and saves it again without encryption. Text, fonts and layout stay the same. The browser downloads about 5 MB on the first visit.

To redact, MuPDF deletes the text, picture parts and lines under a box from the file. The black box is only what you see. The app also removes the author, attachments, scripts, bookmarks and older versions. Then it opens the copy again and makes sure that no text is left under the boxes.

A digital signature is not valid after the file changes. The app warns you when this happens. It returns a file without encryption unchanged.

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

CI runs all these checks on each pull request. A push to `main` deploys `dist/` to GitHub Pages.

## Documentation

[AGENTS.md](AGENTS.md) has the project map and the rules for contributors and coding agents.

## License

[AGPL-3.0](LICENSE). MuPDF uses the same license.
