# HurufReader

HurufReader is a Windows PDF reader built with Electron and PDF.js, featuring multi-document tabs, text highlighting, PDF.js stock viewer controls, dark mode, display page inversion, and native error handling.

## Prerequisites
- Node.js (v20+ or v24)
- npm

## Installation & Launch

```bash
# Install pinned dependencies
npm install

# Start the application
npm start
```

## Automated Verification

```bash
# Run headless verification across all test-suite PDFs
node headless-verify.js

# Verify specific PDF annotations and PDF structure
node verify.js sample_saved.pdf
node verify.js test-pdfs/Dream_Textbook.pdf
```

## Manual Test Checklist

### 1. Tabs (Step 1)
- [ ] **Open Multiple PDFs**: Open 2 or more PDFs using `Ctrl+O` or the `+` button in the tab bar. Confirm each opens in a new tab with its own scroll and view state.
- [ ] **Duplicate Prevention**: Try opening a PDF that is already open. Verify HurufReader switches to the existing tab instead of opening a duplicate.
- [ ] **Tab Switching**: Switch tabs by clicking tab headers, pressing `Ctrl+Tab` (next), and pressing `Ctrl+Shift+Tab` (previous).
- [ ] **Tab Closing**: Close active tab using `Ctrl+W` or clicking `×` on the tab header.
- [ ] **Empty State**: Close all open tabs. Confirm an empty window appears displaying: `Open a PDF with Ctrl+O`.

### 2. Unsaved Changes (Step 2)
- [ ] **Dot Indicator**: Select text and add a highlight. Verify a dot indicator appears on the tab header.
- [ ] **Prompt on Tab Close**: Click `×` or press `Ctrl+W` on a modified tab. Confirm native dialog displays with `[Save As, Discard, Cancel]`.
- [ ] **Cancel Choice**: Choose `Cancel`. Confirm the tab remains open and unclosed.
- [ ] **Save As Choice**: Choose `Save As`. Confirm `showSaveDialog` opens. Verify attempting to overwrite original file is blocked. Save to new name and confirm tab closes.
- [ ] **Discard Choice**: Choose `Discard`. Confirm tab closes without saving.
- [ ] **Prompt on Window Close**: Close window while multiple tabs have unsaved changes. Confirm each modified tab prompts sequentially; cancelling halts window closure.

### 3. Stock Viewer Features (Step 3)
- [ ] **Sidebar (Outline & Thumbnails)**: Click the sidebar toggle icon. Switch between "Thumbnails" and "Outline" tabs. Click a thumbnail to jump to page. Click an outline item to jump to section destination.
- [ ] **Find Bar**: Press `Ctrl+F` or click search icon. Type a search term, verify match count (e.g. `1 of 12`), use Next/Previous buttons and Enter/Shift+Enter. Toggle "Highlight All". Press `Escape` to close find bar.
- [ ] **Zoom Controls**: Use Zoom In (`+`), Zoom Out (`-`), and preset scale options (Page Width, Page Fit, 100%, 150%). Use `Ctrl + Mouse Wheel` to zoom smoothly.
- [ ] **Page Navigation & Go-to-Page**: Use Page Up/Down buttons. Type a page number into the input box and press Enter to jump to that page.

### 4. Dark Mode & Page Inversion (Step 4)
- [ ] **Dark Mode**: Toggle `View > Dark Mode` (`Ctrl+Shift+D`). Confirm the tab bar, toolbar, sidebar, and container darken.
- [ ] **Invert Page Colors**: Toggle `View > Invert Page Colors`. Confirm page content colors invert via CSS filter without modifying PDF data.
- [ ] **Persistence**: Quit the application and restart. Confirm Dark Mode and Invert Page Colors choices are restored from `%APPDATA%/hurufreader/settings.json`.

### 5. Clean Errors (Step 5)
- [ ] **Corrupted / Invalid File**: Attempt to open a text or corrupted file. Confirm native error dialog appears with file name and plain-language message, console logs error, and no tab opens.
- [ ] **Password-Protected File**: Open a password-protected PDF. Confirm the viewer's password modal displays. Enter invalid password to view retry error. Click Cancel to confirm the tab closes cleanly.
- [ ] **Missing / Permission File**: Attempt to open a deleted or locked file. Confirm native error dialog appears without blank screen or crash.

### 6. Annotation Tools (Phase 2A)
- [ ] **Mode Switching**: Click Highlight, Text box, Draw, and Stamp buttons on the toolbar. Confirm the active button highlights and the tab enters that mode. Click the active button again to return to normal mode.
- [ ] **Tool Options**: Verify option controls appear beside the toolbar only for the active mode:
  - Highlight: color picker (default yellow).
  - Text box: color picker (default black) and font size (default 12).
  - Draw: color picker (default red) and stroke thickness (default 3).
- [ ] **Highlighting**: Enter Highlight mode, select text, and verify text is highlighted in the selected color.
- [ ] **FreeText Box**: Enter Text box mode, click on page, type text. Verify font size and color controls affect new and selected text boxes.
- [ ] **Freehand Draw (Ink)**: Enter Draw mode, sketch freehand strokes in chosen color and thickness.
- [ ] **Image Stamp**: Click Image stamp button. Confirm native file dialog opens for PNG/JPEG. Select image under 10 MB and verify it is placed as a stamp on the page. Confirm files >10 MB or unreadable files trigger a native error dialog and are rejected.
- [ ] **Select, Move & Delete**: Select a placed annotation (Text, Ink, Stamp). Drag to move. Press `Delete` key and confirm annotation is deleted.
- [ ] **Unsaved Changes & Persistence**: Confirm adding any of the four annotation types displays the unsaved dot indicator. Save As to a new file, reopen, and confirm all annotations persist and verify cleanly.

### 7. Undo / Redo (Phase 2B-1)
- [ ] **Initial State**: On opening a PDF or new tab, verify Undo and Redo toolbar buttons are both disabled.
- [ ] **Undo Placement**: Add an annotation (Highlight, FreeText, Draw, or Stamp). Confirm the Undo button enables and Redo remains disabled.
- [ ] **Execute Undo**: Click the Undo button (or press `Ctrl+Z`, or select `Edit > Undo`). Confirm the annotation is removed, Redo enables, and if no prior actions exist, Undo disables.
- [ ] **Execute Redo**: Click the Redo button (or press `Ctrl+Y` / `Ctrl+Shift+Z`, or select `Edit > Redo`). Confirm the undone annotation reappears, Undo enables, and Redo disables.
- [ ] **Multiple Steps**: Add multiple strokes or annotations. Verify repeatedly undoing walks backward through each step and redoing walks forward.
- [ ] **Safety in Text Inputs**: Open the find bar (`Ctrl+F`), type text, and press `Ctrl+Z`. Confirm only typed text inside the input is undone without triggering annotation undo. Verify the same in the page-number input and while editing text inside a FreeText box.
- [ ] **Tab Isolation**: Open two tabs. Add an annotation in Tab 1 and another in Tab 2. Confirm undoing in Tab 2 only affects Tab 2 without altering Tab 1's state.

### 8. Autosave & Crash Recovery (Phase 2B-2)
- [ ] **Idle Autosave Trigger**: Open a PDF, add an annotation (dot indicator appears). Wait 5 seconds idle. Check `%APPDATA%/hurufreader/recovery/` and confirm `<id>.pdf` and `<id>.json` are created safely.
- [ ] **Typing Suppression**: In a modified tab, focus inside a text box (e.g. FreeText box, find bar, or page input) and type continuously. Confirm autosave is postponed until 5 seconds after typing ceases.
- [ ] **Save As Cleanup**: Perform `Save As` on the modified tab to a new file. Verify the corresponding recovery `.pdf` and `.json` in the recovery folder are immediately deleted.
- [ ] **Clean Close & Discard Cleanup**: Open a PDF, modify it, then close the tab and choose `Discard`. Verify recovery files are deleted. Close an unmodified tab and verify no orphaned recovery files remain.
- [ ] **Cancel Safety**: Modify a tab, attempt to close the tab or window, and click `Cancel`. Confirm recovery files in `%APPDATA%/hurufreader/recovery/` remain intact.
- [ ] **Crash Simulation & Restore**: Open a PDF, add annotations, wait >= 5 seconds for autosave to write to disk. Simulate an unexpected crash by killing the process in PowerShell:
  ```powershell
  taskkill /F /IM electron.exe
  ```
  Restart HurufReader (`npm start`). Confirm native recovery prompt appears: `Restore unsaved documents? HurufReader closed unexpectedly.` with buttons `[Restore, Discard, Ask Me Later]`.
- [ ] **Restore Flow**: Click `Restore`. Confirm the tab reopens titled `(recovered) <filename>`, displays the unsaved-changes dot, and contains all annotations intact. Verify Save As works and blocks overwriting the original file.
- [ ] **Discard Flow**: Crash or leave recovery files, restart, click `Discard`. Confirm recovery files are deleted and app starts with an empty window.
- [ ] **Ask Me Later Flow**: Restart with recovery files, click `Ask Me Later`. Confirm recovery files are preserved on disk and app starts with an empty window.
- [ ] **Corrupted Recovery Resilience**: Corrupt a recovery `.pdf` file in the recovery folder. Restart and click `Restore`. Confirm a native error dialog appears, the corrupt file is skipped gracefully, and the app does not crash.

### 9. Page Operations (Phase 3A)
- [ ] **Pages Menu & Modal**: Open a PDF and click `Pages > Extract Pages...`, `Delete Pages...`, `Rotate Pages...`, and `Split Document...`. Confirm each opens the modal showing the total page count, has `Cancel`, and closes on `Esc`.
- [ ] **Inline Validation**: Enter an empty range, bad syntax (`1-abc`), out-of-range page (`999`), or all pages for Delete. Confirm inline error messages appear without closing the modal or opening a tab.
- [ ] **Extract Pages**: Add an annotation to page 2, then run `Pages > Extract Pages...` with `2-3`. Confirm a new tab `(edited) <name>` opens with the unsaved dot, contains 2 pages including the annotation, and leaves the source tab and file on disk unchanged.
- [ ] **Delete Pages**: Run `Pages > Delete Pages...` with `1`. Confirm a new `(edited) <name>` tab opens with 1 fewer page, marked unsaved.
- [ ] **Rotate Pages**: Run `Pages > Rotate Pages...` on `1-2` by `90`. Confirm a new `(edited) <name>` tab opens with pages 1–2 rotated +90° relative to their prior rotation.
- [ ] **Split Document**: Run `Pages > Split Document...` with "Every 2 pages" (and again with ranges). Choose a folder, confirm `<name>_part1.pdf`, etc. are written, re-running in the same folder appends `_1` instead of overwriting, and a completion dialog shows the file count.
- [ ] **Save As & Autosave on Edited Tab**: Confirm `Save As` works on an `(edited)` tab (still blocking overwrite of the original file) and autosave/recovery protects it if modified.
- [ ] **Encrypted / Damaged File Error**: Attempt a page operation on a password-protected or damaged PDF. Confirm a native error dialog appears with the file name and no tab opens.

### 10. Merge & Move Pages (Phase 3B)
- [ ] **Merge Documents Modal**: Open `Pages > Merge Documents...`. Confirm the modal lists added files with name and page count, and Merge is disabled until at least 2 files are present.
- [ ] **Add Files & Current Tab**: Click `Add files...` (PDF multi-select) and `Add current tab`. Confirm files appear in order and `Move Up`, `Move Down`, and `Remove` update the list without drag-and-drop.
- [ ] **Merge Limits & Bad Files**: Try adding a password-protected/damaged PDF, > 20 files, or > 300 MB total. Confirm an inline error names the problem and leaves invalid files out without crashing.
- [ ] **Merge Result Tab**: Merge 2+ files. Confirm a new `(merged)` tab opens with the unsaved dot, source tabs/files are untouched, and `Save As` writes the merged PDF.
- [ ] **Move Pages**: Open `Pages > Move Pages...`, enter a range and `"Move before page"` (including `total + 1` for end). Confirm `(edited) <name>` opens with pages in the new order and inline validation rejects bad ranges or positions (`Cancel` / `Esc` closes).

### 11. Interactive Forms (Phase 4A)
- [ ] **Fillable Widgets & Keyboard Navigation**: Open a fillable PDF form. Confirm text, multi-line text, checkboxes, radio buttons, dropdowns, and list boxes are editable, `Tab` / `Shift+Tab` moves between fields, and read-only fields cannot be edited.
- [ ] **Highlight Form Fields**: Toggle `View > Highlight Form Fields` (off by default). Confirm fillable fields are shaded on screen, the setting persists across restart, and saved PDFs are unchanged.
- [ ] **Unsaved Dot, Commit & Undo**: Edit a form field and confirm the red unsaved dot appears. Press `Ctrl+Z` / `Ctrl+Y` inside a focused text field and confirm it undoes/redoes typing rather than annotations. Leave the cursor inside a focused field and run `Save As`; reopen the saved file and confirm the typed value is preserved.
- [ ] **Known limits**: JavaScript-dependent calculations, formatting, and validation do not run (`enableScripting: false`), and XFA forms are not supported.

### 12. Visual Signatures & XFA Notice (Phase 4B)
- [ ] **Signature Tool**: Click the Signature toolbar button, then click on a page. Confirm Draw, Type, and Image (PNG/JPEG) tabs work, and the dialog/tooltip states `"Visual signature only. Not a certificate-based digital signature."`
- [ ] **No Saved Signatures**: Place a signature, close/reopen the app, and confirm no signature is persisted between sessions.
- [ ] **Edit, Undo, Save**: Confirm a placed signature can be selected, moved, resized, and deleted, triggers the unsaved dot, supports Undo/Redo, and persists after `Save As`.
- [ ] **Cancel / Failed Image Clean State**: Cancel the signature dialog (or pick an invalid image) and confirm the tab returns to normal mode with the toolbar button unmarked.
- [ ] **XFA Notice**: Open a pure XFA form and confirm the non-blocking XFA banner appears.
- [ ] **Known limits**: Visual signature only — not a certificate-based digital signature.

### 13. AI Reading Assistant (Phase 5A)
- [ ] **Default State**: Open `AI > Open Panel` (`Ctrl+Shift+A`) before configuring a provider. Confirm it shows `"Choose an AI provider in AI > Settings."` and sends nothing.
- [ ] **AI Settings & Key Storage**: Open `AI > Settings...`, test presets (Ollama, Groq, Google Gemini, Anthropic, Custom), confirm cloud providers show `"Page text will be sent to this provider."`, save an API key, reopen Settings and confirm `"key saved"` is shown without exposing the key.
- [ ] **Test Connection**: Click `Test connection` and confirm a short reply or plain error message appears.
- [ ] **Context Modes & Quick Actions**: Test `Use current page`, `Use page range` (e.g. `1-3`), `Search document` (shows top 3 matched pages), `Summarize page(s)`, `Explain this selection`, `Stop`, and `Clear`.
- [ ] **Truncation & Scanned Pages**: Test a long range (> 6000 / 12000 chars) and confirm truncation notice; test a page with no selectable text and confirm `"no selectable text; OCR is not available yet"`.

### 14. AI Actions & Confirmation (Phase 5B)
- [ ] **Panel Controls**: Switch providers from the top panel dropdown without opening Settings and verify the model name updates. Toggle between `Ask` and `Do`, and test `"Answer from the document only"` (default on) on an off-topic question (one-sentence refusal, no lecturing).
- [ ] **Do Mode Context**: In `Do` mode, send a command without pressing a context button and confirm no document text is sent; press `Use current page` and confirm context is included.
- [ ] **Confirm Card & Apply**: Ask to rotate pages `1-2` by `90` degrees. Confirm the card shows the code-generated description, arguments, and `AI says:` separately; click `Apply` and confirm a new `(edited)` tab opens and the result is posted.
- [ ] **Cancel & Stale Card**: Ask for an action, switch or close tabs before clicking `Apply`, and confirm `"The document changed. Ask again."` Click `Cancel` on another proposal and confirm nothing runs.
- [ ] **Audit Log**: Open `AI > Open Action Log` and confirm `proposed`, `applied`, `cancelled`, and `rejected` entries appear read-only with no document text or keys.

### 15. Content Redaction (Phase 6B)
- [ ] **Redact Mode**: Open `Tools > Redact Content`. Confirm the redaction bar appears, annotation tools/text selection are disabled, and dragging on a page draws red boxes that scale/scroll accurately and can be deleted with `Delete` or `×`.
- [ ] **Exit Confirmation**: Mark a box and click `Exit`. Confirm the prompt asks `Discard marks` / `Keep editing`, and marks do not set the unsaved dot.
- [ ] **Apply & Fail-Closed Result**: Mark sensitive text and click `Apply Redactions`. Confirm the native warning dialog appears, then a new `(redacted) <name>` tab opens marked unsaved, leaving the original file and source tab unchanged.
- [ ] **Verify No Underlying Text**: Save the redacted PDF with `Save As` and run `node redact-verify.js <original.pdf> <redacted.pdf> "<redacted text>"`; confirm `REDACTION OK` and that redacted pages cannot be selected or searched.

### 16. Home Screen & UI Refresh (Phase 7A)
- [ ] **Default Dark Theme & Icon**: Launch HurufReader; confirm dark theme loads by default with `HurufReader` title and `assets/icon.png` window icon. Toggle `View > Dark Mode` (`Ctrl+Shift+D`) and verify light/dark contrast.
- [ ] **Fixed Home Tab**: Confirm Home is the first tab and cannot be closed, `Pages`/`Tools`/`Save As`/`Close Tab` are disabled on Home, `Ctrl+Tab` cycles through Home, and closing the last document returns to Home.
- [ ] **Recent & Starred Files**: Open PDFs from disk and confirm they appear in `Recent` with relative timestamps and sizes (recovered/edited/redacted tabs do not). Test search filter, list/grid toggle, star toggle, `Remove from list`, and `Clear recent`.
- [ ] **Missing File & Narrow Window**: Move/delete a recent file and confirm it shows greyed with `"File not found"` and can be removed. Resize to `900 px` wide and confirm sidebar collapses to icons, Size column hides, and there is no horizontal scroll.
- [ ] **Keyboard Accessibility**: Navigate tabs and Home controls with `Tab` and verify visible focus rings on every control.

### 18. Windows Packaging (Phase 7B)
- [ ] **Pack & Installer**: Run `npm run pack` and `npm run dist`. Confirm `dist/win-unpacked` and the per-user NSIS installer (with install directory prompt) are produced in `dist/`.
- [ ] **Isolated Test Identity**: Launch the packaged app and confirm its `userData` path uses `HurufReader Test`, separate from dev `HurufReader`.
- [ ] **Licenses & About**: Open `Help > About HurufReader` and confirm version `0.1.0` and reference to `THIRD_PARTY_LICENSES.txt`, and verify `THIRD_PARTY_LICENSES.txt` exists in the install folder.
- [ ] **Runtime Verification**: Open a PDF, test annotations, Home logo, and verify no dev/test files or secrets are present in `app.asar`.
### 17. Printing (Phase 7A2)
- [ ] **Menu & Modal**: Verify `File > Print...` (`Ctrl+P`) is disabled on Home and enabled on document tabs. Test `All`, `Current page`, `Range`, `Scale` (`Fit to page` / `Actual size`), and `Esc` / `Cancel`.
- [ ] **Progress & Cancel**: Start printing a multi-page PDF and click `Cancel` during `"Preparing page X of Y"`; confirm preparation stops cleanly.
- [ ] **Print Output**: Print a PDF containing unsaved highlights, text boxes, form values, and signatures to Microsoft Print to PDF. Confirm all annotations appear and note that printed pages are raster images (text is not selectable).

### 19. Microsoft Store Submission Checklist (Phase 7C)
- [ ] **Package**: Build `dist-store/Huruf Reader 1.0.0.appx` via `npm run dist:store` (unsigned; Store signs on ingestion). Confirm `userData` uses `HurufReader`, not `HurufReader Test`.
- [ ] **Partner Center Metadata**: Category `Productivity`; provide a valid **Privacy Policy URL** (note local storage of `recent.json`, `settings.json`, `recovery/`, encrypted `ai-key.bin`, and optional user-triggered AI text sending to configured provider).
- [ ] **Age Rating Questionnaire**: Complete IARC questionnaire (no violence, sexual content, gambling, or user-generated social feeds; note optional user-configured AI chat).
- [ ] **Known Limits Text (Listing Notes)**: Visual signatures only (not certificate-based digital signatures); XFA forms cannot be filled; JavaScript form calculations/scripting disabled (`enableScripting: false`); printed pages are raster images (non-selectable text in Print-to-PDF); redaction replaces marked pages with raster images and drops bookmarks/outlines.
- [ ] **Screenshots**: Capture clean 16:9 desktop screenshots (1366x768 or 1920x1080) showing Home/Recent view, PDF reading + annotations, and Dark Mode.
