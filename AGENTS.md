# AGENTS.md

Rules and a project map for coding agents and human contributors. Read this file before you change code.

## Project

PDF Unlocker is a static web app that removes the password from PDF files and redacts private details. There is no backend.

Stack: TypeScript, React, Tailwind CSS, [MuPDF.js](https://mupdfjs.readthedocs.io), JSZip, Vite, Vitest, ESLint.

## Commands

| Task | Command |
|---|---|
| Install | `npm ci` |
| Local server | `npm run dev` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Test | `npm test` |
| Build | `npm run build` |

Run lint, typecheck, test and build before you open a pull request. CI runs the same four steps.

## Project map

| Path | Contents |
|---|---|
| `src/main.tsx` | Entry point |
| `src/App.tsx` | The page, the file list, its state and the Unlock and Redact modes |
| `src/FileRow.tsx` | One file in the list |
| `src/PasswordForm.tsx` | Password field, for one file or for all files |
| `src/files.ts` | Dropped files and folders, file names, downloads, share sheet |
| `src/Redactor.tsx` | The redaction view: suggestions, tap, find, draw, check, done |
| `src/redaction.ts` | The saved work on one file, with undo |
| `src/storage.ts` | Keeps the files and redactions in IndexedDB, so a reload does not lose them |
| `src/Page.tsx`, `src/ZoomArea.tsx` | One drawn page, and scroll and pinch zoom around the pages |
| `src/details.ts` | Splits text into words and details, with the search patterns. Pure code. |
| `src/documents.ts` | The list of document types, and which one a file is |
| `src/fields.ts` | Shared by all document types: finds labelled values, rows and use cases. Pure code. |
| `src/payslip.ts`, `src/invoice.ts`, `src/statement.ts`, `src/assessment.ts`, `src/contract.ts`, `src/idcard.ts` | One document type each: its fields, and what to redact for each recipient. Pure code. |
| `src/testing.ts` | Turns a drawing of a page into words, for the tests |
| `src/redact.ts` | Reads, draws and redacts a PDF with MuPDF, and checks the result |
| `src/useEngine.ts` | Starts the worker and matches answers to requests |
| `src/worker.ts`, `src/engine.ts` | Web worker and the functions it offers |
| `src/unlock.ts` | Removes the encryption with MuPDF |
| `src/index.css` | Tailwind theme and shared button styles |
| `.github/workflows/ci.yml` | CI and GitHub Pages deploy |

## Code rules

1. Write the smallest change that fully solves the task.
2. Never send a file, a file name or a password over the network. Do not load fonts, scripts or images from other hosts.
   Never store a password. Raise `VERSION` in `src/storage.ts` when the shape of stored data changes.
3. Use what exists first: code in this repo, then the platform, then an installed dependency. Add a dependency only when it replaces much more code than a few lines.
4. Do not add options, abstractions or configuration that no task needs.
5. Keep all paths relative. GitHub Pages serves the app under `/pdfunlocker/`.
6. Free MuPDF objects with `destroy()` in a `finally` block. The browser does not free wasm memory for you.
7. Add a small test for new logic. Test `unlock.ts` and `redact.ts` with real files, not with a mock.
8. Redaction must delete content, not cover it. Never remove the check at the end of `redactPdf`. Add a test for each new place where text can hide.
9. Give a source for each use case that says what someone may ask for. Add only URLs that you opened.
10. Mark a known limit with a comment in this form: `shortcut: <the limit>, <when to upgrade>`.
11. Write comments only to explain why. The code shows what.

## Writing rules

Write documentation, UI text and commit messages in plain English with these rules:

- Use short sentences. Use a maximum of 20 words for an instruction and 25 words for a description.
- Use the active voice.
- Write one instruction in each sentence.
- Do not use semicolons.
- Use one term for one thing. Do not change between synonyms.
- Use a list for 3 or more steps.

## Git rules

- Do not commit to `main`. Make a branch with the name `type/short-description`, for example `fix/folder-drop`.
- Make small commits. Each commit contains one logical change and leaves the build green.
- Write the commit subject in the imperative mood, with a capital letter and no period. Do not use prefixes or trailers.
- Open a pull request. Keep the description short: what changed and why.
- Do not commit secrets.
