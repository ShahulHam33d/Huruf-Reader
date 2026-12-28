const printHelper = require('./print');

console.log('=== HurufReader Phase 7A2 Headless Print Check ===\n');

// 1. Page-range, orientation, no-ceiling & threshold checks
const cases = [
  ['valid pages + fit + auto', () => printHelper.validatePrintRequest([1, 2, 3], { scale: 'fit', orientation: 'auto' }, 5)],
  ['valid actual + portrait', () => printHelper.validatePrintRequest([2], { scale: 'actual', orientation: 'portrait' }, 5)],
  ['valid fit + landscape', () => printHelper.validatePrintRequest([1], { scale: 'fit', orientation: 'landscape' }, 5)],
  ['201 pages (above 200 confirm threshold)', () => printHelper.validatePrintRequest(Array.from({ length: 201 }, (_, i) => i + 1), { scale: 'fit', orientation: 'auto' }, 250)],
  ['1200 pages (no hard page ceiling)', () => printHelper.validatePrintRequest(Array.from({ length: 1200 }, (_, i) => i + 1), { scale: 'fit', orientation: 'auto' }, 1500)],
  ['empty pages', () => printHelper.validatePrintRequest([], { scale: 'fit' }, 5)],
  ['page 0', () => printHelper.validatePrintRequest([0], { scale: 'fit' }, 5)],
  ['page above count', () => printHelper.validatePrintRequest([6], { scale: 'fit' }, 5)],
  ['invalid scale', () => printHelper.validatePrintRequest([1], { scale: 'stretch' }, 5)],
  ['invalid orientation', () => printHelper.validatePrintRequest([1], { orientation: 'upside-down' }, 5)]
];

for (const [label, fn] of cases) {
  try {
    const res = fn();
    const needsConfirm = res.pages.length > printHelper.LARGE_PRINT_THRESHOLD;
    console.log(`  [${label}] ACCEPTED -> pages=${res.pages.length}, scale=${res.scale}, orientation=${res.orientation}, largeJobConfirm=${needsConfirm}`);
  } catch (err) {
    console.log(`  [${label}] REJECTED -> ${err.message}`);
  }
}

// 2. Job orientation choice for mixed pages
console.log('\n--- Job Orientation Choice ---');
const mixedMostlyLandscape = [
  { widthPt: 792, heightPt: 612 },
  { widthPt: 792, heightPt: 612 },
  { widthPt: 612, heightPt: 792 }
];
const mixedMostlyPortrait = [
  { widthPt: 612, heightPt: 792 },
  { widthPt: 612, heightPt: 792 },
  { widthPt: 792, heightPt: 612 }
];
console.log(`  auto (2L, 1P)  -> ${printHelper.chooseJobOrientation(mixedMostlyLandscape, 'auto')}`);
console.log(`  auto (2P, 1L)  -> ${printHelper.chooseJobOrientation(mixedMostlyPortrait, 'auto')}`);
console.log(`  forced portrait -> ${printHelper.chooseJobOrientation(mixedMostlyLandscape, 'portrait')}`);
console.log(`  forced landscape -> ${printHelper.chooseJobOrientation(mixedMostlyPortrait, 'landscape')}`);

// 3. Disk space check logic
console.log('\n--- Disk Space Check ---');
const diskLow = printHelper.checkDiskSpaceSufficient(200 * 1024 * 1024, 600);
const diskOk = printHelper.checkDiskSpaceSufficient(2 * 1024 * 1024 * 1024, 600);
console.log(`  200 MB free for 600 pages -> ok=${diskLow.ok}, msg="${diskLow.message}"`);
console.log(`  2048 MB free for 600 pages -> ok=${diskOk.ok}, estMB=${(diskOk.estimatedBytes / (1024 * 1024)).toFixed(1)}`);

// 4. HTML builder check (single @page rule matching job orientation, strict CSP, zero external URLs)
console.log('\n--- HTML Builder Checks ---');
for (const orient of ['auto', 'portrait', 'landscape']) {
  const html = printHelper.buildPrintHtml([
    { pageNumber: 1, fileName: 'page_1.jpg', widthPt: 612, heightPt: 792 },
    { pageNumber: 2, fileName: 'page_2.jpg', widthPt: 792, heightPt: 612 }
  ], { scale: 'fit', orientation: orient });
  const imgs = (html.match(/<img\b/g) || []).length;
  const pageRule = (html.match(/@page\s*\{[^}]+\}/) || ['none'])[0];
  const ext = (html.match(/https?:\/\//gi) || []).length;
  const hasCsp = html.includes("default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline';");
  console.log(`  [orientation=${orient}] imgs=${imgs}, ${pageRule}, csp=${hasCsp}, externalUrls=${ext}`);
}

// 5. Decision logic for a page with /Rotate 90 (e.g. 595x842 MediaBox -> 842x595 displayed)
console.log('\n--- /Rotate 90 Decision Logic Check ---');
const rotated90Page = { widthPt: 841.89, heightPt: 595.28, pdfRotate: 90 };
for (const reqOrient of ['auto', 'portrait', 'landscape']) {
  const jobOrient = printHelper.chooseJobOrientation([rotated90Page], reqOrient);
  const canvasRotate90Count = printHelper.shouldRotatePageImage(rotated90Page.widthPt, rotated90Page.heightPt, jobOrient) ? 1 : 0;
  console.log(
    `  [req=${reqOrient}] displayed=${rotated90Page.widthPt}x${rotated90Page.heightPt} -> ` +
    `jobOrient=${jobOrient}, canvasRotate90Count=${canvasRotate90Count}, printOpts.landscape=${jobOrient === 'landscape'}`
  );
}
