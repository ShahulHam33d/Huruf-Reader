# HurufReader — Architecture

## Stack & Pinned Dependencies
- Electron 44.7.0 (Chromium 134, Node 24.16.0), plain JavaScript, pdfjs-dist 6.4.299, pdf-lib 1.17.1 (main process only).
- Security: contextIsolation true, nodeIntegration false, sandbox true, strict CSP, no network.

## Multi-Document Tab Architecture
- **Tab Management**: One Electron `WebContentsView` per document tab. Each view loads `viewer.html` hosting an independent PDF.js viewer instance.
- **Main Window (`index.html`)**: Renders native tab strip (title, unsaved dot, close button, `+` button) and empty state ("Open a PDF with Ctrl+O").
- **View Switching**: `mainWindow.contentView.addChildView()` / `removeChildView()`, bounds pegged to window content below tab bar (y: 40).
- **Navigation Shortcuts**: `Ctrl+O` (open), `Ctrl+W` (close), `Ctrl+Tab` / `Ctrl+Shift+Tab` (cycle tabs). Duplicate file opens switch to existing tab.

## IPC Flow
- **Tabs**: `tabBarAPI` sends `tab-switch`, `tab-close`, `tab-open-dialog`. Main broadcasts `tabs-updated`.
- **Viewer**: `viewerAPI` receives `load-document` (buffer + theme). Sends `tab-set-modified` and `save-pdf-bytes`.
- **Save As**: Main triggers `request-save-pdf`. Viewer serializes via `pdfDocument.saveDocument()`. Main displays `showSaveDialog()`, blocks overwrite of original file, and writes bytes.

## Unsaved Changes Tracking
- Monitored via PDF.js `pdfDocument.annotationStorage.onSetModified` and `onResetModified`.
- Modified tabs display a dot indicator on the tab bar.
- Tab/window close with unsaved changes shows native dialog with 3 choices: [Save As, Discard, Cancel].

## Dark Mode & Invert Page Colors
- `View > Dark Mode` (`Ctrl+Shift+D`): toggles `.dark-theme` on tab bar and viewer interface.
- `View > Invert Page Colors`: toggles `.invert-page-colors` applying CSS filter (`invert(0.9) hue-rotate(180deg)`) on page rendering. PDF data remains unaltered.
- State saved to `%APPDATA%/hurufreader/settings.json` and restored on startup.

## Error Handling
- **Corrupted / Invalid**: Missing `%PDF-` header or unparseable PDF triggers native error dialog with plain-language message without opening a tab; technical errors logged to console.
- **Password Protected**: Captured via PDF.js `loadingTask.onPassword`, prompting in-viewer password dialog with retry on failure and clean tab closure on cancel.
- **Missing / Inaccessible**: Native error dialog shown on file read failure.

## Known PDF Quirks
- **Leading Junk Bytes**: Files with junk bytes before `%PDF-` break xref resolution during Save As. Main trims initial bytes before `%PDF-` in memory for every file opened.

## Command Layer (`commands.js`)
- Centralized dispatch in the main process with typed parameters: `openFile`, `closeTab`, `switchTab`, `saveAs`, `setDarkMode`, `setInvertColors`, `setAnnotationMode`, `undo`, `redo`.
- Context callbacks supplied by `main.js` via `initCommands(ctx)`. Menu items, shortcuts, and IPC calls route through this module.
- Validates annotation editor modes against supported types (`NONE`, `HIGHLIGHT`, `FREETEXT`, `INK`, `STAMP`).

## Annotation Tools & Editor Integration
- Uses PDF.js built-in `AnnotationEditorType` (Highlight, FreeText, Ink, Stamp). Each tab tracks its own active mode.
- **Tool Options (`AnnotationEditorParamsType`)**:
  - Controls shown beside toolbar, visible only for the active mode.
  - Highlight: color (`#ffff00` default).
  - FreeText: color (`#000000` default) and size (12pt default).
  - Ink: color (`#ff0000` default) and thickness (3 default).
  - Synced bidirectionally via `switchannotationeditorparams` and `annotationeditorparamschanged`.
- **Image Stamp**:
  - Stamp button switches to stamp mode and opens native file dialog (`PNG` or `JPEG` only, capped at 10 MB with native error dialog).
  - Bytes passed over IPC to tab, instantiated as an in-memory `File`, and placed via `AnnotationEditorParamsType.CREATE`. Never loads from URLs.
- **Commit & Save Pipeline**:
  - `commitAndSaveDocument` temporarily switches mode to `NONE` to flush active drawing sessions into `annotationStorage` before `saveDocument()` serializes, then restores previous mode.
  - Close-tab and close-app checks invoke tab commit before evaluating `tab.modified` state so uncommitted drawings trigger the save prompt.

## Undo / Redo Architecture
- **PDF.js Editor Integration**: Reuses `AnnotationEditorUIManager.undo()` and `redo()`. Each tab's viewer instance maintains its own isolated command history stack.
- **Button State Tracking**: `editingstateschanged` event on `eventBus` provides `details.hasSomethingToUndo` and `details.hasSomethingToRedo`, keeping toolbar Undo/Redo buttons accurately enabled or disabled without polling.
- **Single Command Path**: Toolbar buttons, shortcuts (`Ctrl+Z`, `Ctrl+Y`, `Ctrl+Shift+Z`), and application menu items (`Edit > Undo`, `Edit > Redo`) route through `commands.undo(tabId)` / `commands.redo(tabId)` over IPC.
- **Text-Field Undo Safety**: Focused inputs (find bar, page number input) and editable FreeText boxes bypass annotation undo to preserve native browser text editing undo.

## Autosave & Crash Recovery
- **Storage**: Strictly writes to `%APPDATA%/hurufreader/recovery/`. Never writes to the user's original PDF or chosen file path.
- **Trigger**: Every 30s max, only if unsaved changes exist and user is idle for >= 5s. Skips if typing inside text inputs.
- **Safe Writes**: Atomic write to `<id>.tmp.pdf` / `<id>.tmp.json`, then renamed over `<id>.pdf` / `<id>.json`. JSON stores only `originalFilePath`, `originalFileName`, and `timestamp` (ISO string).
- **Cleanup**: Recovery files deleted on successful Save As, on Discard (close tab / close app), and on clean close of unmodified tabs. Retained on Cancel. Startup purges files older than 14 days.
- **Startup Restore**: Prompts user (`[Restore, Discard, Ask Me Later]`). Restored tabs open with `(recovered) <name>`, marked modified, and open through standard probe and junk-byte trim pipeline.

## Page Operations (Phase 3A)
- **Main-Process Engine (`pageops.js`)**: Uses `pdf-lib 1.17.1` exclusively in the main process for `extractPages`, `deletePages`, `rotatePages`, and `splitPdf`, plus a shared 1-based range parser (`"1-3, 5, 8-10"`, sorted and deduplicated) and leading junk-byte trim.
- **Non-Destructive Flow**: Operations read committed bytes from the source tab via `commitAndSaveDocument()` (preserving unsaved annotations), never modify the source tab or original file, and open Extract/Delete/Rotate results in a new `(edited) <name>` tab marked unsaved.
- **Split**: Supports "every N pages" or range lists, capped at 200 files, prompting for an output folder and writing `<original>_partN.pdf` (appending `_1`, `_2`, ... to avoid overwriting).
- **Commands & UI**: Exposed via `commands.js` (`extractPages`, `deletePages`, `rotatePages`, `splitPdf`). The `Pages` menu opens a plain-HTML modal inside `viewer.html` with inline validation, `Cancel`, and `Esc` support.
- **Known Limits**: Extracting pages into a new `PDFDocument` drops document-level `/Outlines` (bookmarks); deleting pages preserves `/Outlines` on the remaining document, though targets pointing to deleted pages become invalid. Page-level `/Annots` (such as links) on copied pages are preserved.

## Merge & Reorder (Phase 3B)
- **Merge (`mergePdfs`)**: Copies pages from 2–20 inputs (300 MB total cap) into a new `(merged)` tab marked unsaved. Probed on add so password-protected, damaged, or unreadable files are named in an inline error and excluded.
- **Reorder & Move (`reorderPages`, `movePages`)**: `reorderPages` validates a full 1-based permutation of every page; `movePages` builds that order from the range parser (`toPosition = total + 1` appends to end) and opens `(edited) <name>`.
- **Known Limits**: Merging and moving build a new `PDFDocument` via `copyPages`, which preserves page-level annotations/links but drops document-level `/Outlines` (bookmarks).

## Interactive Forms (Phase 4A)
- **PDF.js Form Layer**: `PDFViewer` uses `annotationMode: AnnotationMode.ENABLE_FORMS` so stock PDF.js widgets (text, multi-line text, checkbox, radio, dropdown, list box) render interactively, support `Tab`/`Shift+Tab`, and respect read-only flags.
- **Highlight Form Fields**: `View > Highlight Form Fields` (off by default, persisted in `settings.json`) toggles a display-only `.highlight-form-fields` CSS class shading fillable fields without altering PDF bytes.
- **Commit, Unsaved & Undo Safety**: Form edits write to `annotationStorage` and trigger the sticky unsaved flag and recovery tracking. `commitAnnotations()` blurs any focused `.annotationLayer` form element before `saveDocument()`. Text-like form inputs bypass annotation undo/redo (`document.execCommand('undo'/'redo')`).
- **Commands**: `listFormFields(tabId)` and `setFormField(tabId, fieldName, value)` in `commands.js` validate field types/options over IPC and reject ambiguous names with an id prompt.
- **Known Limits**: `enableScripting` remains `false` — JavaScript-based calculations, formatting, and validation do not run. XFA forms are not supported.

## Signatures & XFA Notice (Phase 4B)
- **Visual Signatures (`AnnotationEditorType.SIGNATURE`)**: Uses PDF.js's built-in `SignatureEditor` with a custom in-memory `signatureManager` in `viewer.js` supporting Draw, Type, and Image (native main-process PNG/JPEG picker with 10 MB cap and magic-byte validation).
- **No Persistent Storage**: Saved signatures are disabled; nothing is written to `localStorage` or `IndexedDB`. Signatures exist only in the open document, serialize as `/Subtype /Stamp` with a vector Form XObject appearance stream, and support selection, move, resize, delete, undo/redo, unsaved flag, autosave, and Save As.
- **XFA Banner**: When `pdfDocument.isPureXfa` is `true`, a non-blocking banner informs the user that XFA forms cannot be filled and suggests the Text box tool.
- **Known Limits**: Visual signature only — not a certificate-based digital signature.

## AI Reading Assistant (Phase 5A)
- **Main-Process Only (`ai-providers.js`)**: Uses Node's built-in `fetch` with a unified `chat({messages, signal, onToken})` interface for Ollama (`/api/chat`, `keep_alive: '2m'`), OpenAI-compatible (`/chat/completions` for Groq, Google Gemini, Custom), and Anthropic (`/v1/messages`). Viewer tabs remain strictly offline.
- **Settings & Key Storage**: Non-secret AI settings (`provider`, `baseUrl`, `model`) are stored in `settings.json` (default `provider: 'none'`). API keys are encrypted only via Electron `safeStorage` into `ai-key.bin` and never written to `settings.json`, logs, or renderer state.
- **Context & Read-Only Rule**: Document text is extracted via `pdf.js getTextContent()` only when the user submits an AI request, capped at 6000 chars (Ollama) or 12000 chars (cloud), and wrapped in `<document_text>` with an untrusted-data system instruction. AI is strictly read-only and has no access to `commands.js`, file I/O, or document mutation.

## AI Actions & Confirmation Flow (Phase 5B)
- **Proposal-Only Protocol (`ai-actions.js`)**: In `Do` mode, the model replies with one JSON object `{"say": ..., "action": null | {"name": ..., "args": ...}}` (using Ollama `format: 'json'` / OpenAI `json_object` when available). Defensive parsing rejects multiple objects, broken JSON, unknown actions, extra keys (including `path` or `tabId`), wrong types, and out-of-range values.
- **Allowlist**: Only `extractPages`, `deletePages`, `rotatePages`, `movePages`, `setDarkMode`, `setInvertColors`, `switchTab`, and `listFormFields` (read-only) are permitted. File-system/destructive commands (`openFile`, `saveAs`, `closeTab`, `splitPdf`, `mergePdfs`, `setFormField`) are excluded.
- **Confirmation & Staleness**: Code-generated descriptions and exact arguments appear in a confirmation card; nothing executes without clicking `Apply` (no auto-run). If the active tab changes or closes before `Apply`, the card rejects with `"The document changed. Ask again."`
- **Audit Log**: Proposals and outcomes (`proposed`, `applied`, `cancelled`, `rejected`) are appended to `%APPDATA%/hurufreader/ai-actions.log` (last 500 lines, no document text or keys) and viewable read-only via `AI > Open Action Log`.

## Content Redaction (Phase 6B)
- **Raster Replacement (`redact.js`)**: Marked pages are rendered in the tab from committed bytes (including unsaved annotations/forms) at ~200 dpi (capped at 16M pixels), burned in pure `#000000` (expanded by 1 px, pixel-verified), and encoded as JPEG 0.92 (caps: 100 marked pages, 60 MB total). Main builds a fresh `PDFDocument.create()` (`Producer: HurufReader`), replacing marked pages with raster-only pages and copying unmarked pages.
- **What Is Lost**: Redacted pages lose all selectable/searchable text, fonts, and annotations permanently. Copied documents also drop `/Outlines`, document-level AcroForm fields, and source metadata (`pdf-lib` `copyPages` behavior). Keep original files separate.
- **Fail-Closed Self-Check**: Before opening `(redacted) <name>` (unsaved), `selfCheckRedactedPdf` confirms every redacted page has no `/Annots`, no `/Font`, no `/Contents` text operators, and exactly one `/Image` XObject; any failure aborts with a native error dialog. `commands.redactPages` is not in the AI allowlist.

## Home Screen, Design Tokens & Recent Files (Phase 7A)
- **Design Tokens (`index.html`)**: CSS custom properties define dark (default) and light themes with a system `Segoe UI` font stack and crimson accent derived from `assets/icon.png`, applied across the tab bar, Home view, modals, and AI panel.
- **Fixed Home Tab**: A non-closable first tab (`__home__`) renders the plain-HTML Home view in the main window with left sidebar (`Open file`, `Recent`, `Starred`), search, list/grid toggle, and responsive collapse (`<= 1000 px`). Closing the last document returns to Home; document menus (`Save As`, `Close Tab`, `Pages`, `Tools`) are disabled on Home.
- **Recent Files Store (`recent-store.js`)**: Stores up to 50 entries (`{path, name, size, lastOpened, starred}`) locally in `%APPDATA%/hurufreader/recent.json` using atomic temp+rename writes. Recent paths are never sent anywhere and can be removed individually or cleared with `Clear recent`. Only disk opens are recorded (not recovered/edited/redacted tabs); starred entries are exempt from the 50-entry cap.
- **Commands & Icon**: Added `openRecent`, `clearRecent`, `removeRecent`, and `toggleStar` in `commands.js` (not in AI allowlist). `BrowserWindow` uses `assets/icon.png` (or `icon.ico` if present) and title `"HurufReader"`.


## Packaging for Windows (Phase 7B)
- **Tooling & Commands**: Uses `electron-builder 26.18.0` (`devDependencies`). `npm run pack` builds `dist/win-unpacked` (`dir`); `npm run dist` builds the per-user NSIS installer (`oneClick: false`, selectable install directory).
- **Test Identity & Data Isolation**: Packaged builds use `appId: "com.huruf.reader.test"`, `productName: "HurufReader Test"`, and `app.setPath('userData', .../HurufReader Test)` when `app.isPackaged` is true so dev data is never shared.
- **Explicit Allowlist & Asar**: `package.json` `"build.files"` includes only runtime JS/HTML files, `assets/icon.png` + `assets/icon.ico` (`asarUnpack: ["assets/**"]`), `node_modules/pdf-lib/**`, and the required `pdfjs-dist` build/legacy/web/cmaps/standard_fonts/wasm files. Secrets, test PDFs, `*-check.js`, and `.git` are excluded. `THIRD_PARTY_LICENSES.txt` is copied beside the executable via `extraFiles` and referenced by `Help > About`.
- **Known Limits**: Builds are unsigned (Windows SmartScreen warning expected); auto-updater and crash reporting are not included.

## Printing (Phase 7A2)
- **Raster Print Pipeline (`print.js`)**: `File > Print...` (`Ctrl+P`, enabled only on document tabs) opens a modal with `All` / `Current page` / `Range` (using `pageops.parsePageRange`), `Auto` orientation, and `Fit to page` / `Actual size` scale. Selected pages are rendered one at a time at 150 dpi from committed bytes in a temporary `pdfjs-dist` document (capturing unsaved annotations, forms, and signatures) as JPEG 0.9, capped at 200 pages and 150 MB.
- **Hidden Print Window & Security**: Main builds a temp HTML file with `@page` per-page size/orientation, strict CSP (`default-src 'none'; img-src data: blob:; style-src 'unsafe-inline';`), no preload, and no network, calls `webContents.print({ silent: false, printBackground: true })` for the native Windows dialog, and destroys the window + deletes the temp HTML in `finally`.
- **Command & Known Limit**: `commands.printDocument(tabId, pages, options)` validates pages/options (excluded from AI allowlist). Printed pages are raster images, so text in Print-to-PDF output is not selectable.

## Microsoft Store Packaging (Phase 7C)
- **Separate Store Config (`electron-builder.store.json`)**: Built via `npm run dist:store` into `dist-store/` using `electron-builder` `appx` target (unsigned; Microsoft Store signs on submission). Uses `identityName: "ShahulHameed.HurufReader"`, `publisher: "CN=AE970466-E78B-4ADB-A493-65D11C05F175"`, `publisherDisplayName: "ShahulHameed"`, `displayName: "Huruf Reader"`, and version `1.0.0.0`.
- **Tile Assets (`build/appx/`)**: Scaled PNGs (`StoreLogo`, `Square44x44Logo`, `Square150x150Logo`, `Wide310x150Logo`, `LargeTile` at `100`–`400` scales) compiled into `resources.pri` by `makepri.exe`.
- **Data Isolation & Capabilities**: Store build uses `userData` folder `HurufReader` (distinct from `HurufReader Test`), requests only `runFullTrust`, and keeps the strict `"files"` allowlist.

