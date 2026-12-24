const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const redact = require('./redact');
const pageops = require('./pageops');

// Valid minimal 1x1 black JPEG (verified with pdfjs-dist)
function makeTinyJpeg() {
  return new Uint8Array(Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64'
  ));
}

async function inspectPagesWithPdfJs(pdfjsLib, bytes, pagesToCheck) {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    standardFontDataUrl: path.resolve(__dirname, 'node_modules/pdfjs-dist/standard_fonts/') + '/',
    cMapUrl: path.resolve(__dirname, 'node_modules/pdfjs-dist/cmaps/') + '/',
    cMapPacked: true
  });
  const doc = await loadingTask.promise;

  const summary = [];
  for (const p of pagesToCheck) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const textLen = (tc.items || []).map(i => i.str || '').join('').trim().length;
    const ops = await page.getOperatorList();
    const hasImage = ops && Array.isArray(ops.fnArray) && ops.fnArray.some(
      fn => fn === pdfjsLib.OPS.paintImageXObject || fn === pdfjsLib.OPS.paintInlineImageXObject
    );
    summary.push({ page: p, textLen, hasImage });
  }
  const numPages = doc.numPages;
  await loadingTask.destroy();
  return { numPages, summary };
}

async function main() {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const testDir = path.resolve(__dirname, 'test-pdfs');
  const tinyJpeg = makeTinyJpeg();

  console.log('=== HurufReader Phase 6B Headless Redact Check ===\n');

  // 1. CIO: redact page 1
  const cioBytes = pageops.trimJunkBytes(
    fs.readFileSync(path.join(testDir, 'CIO NATIONAL SCIENCE OLYMPIAD 2026_18-09-2026.pdf'))
  );
  const cioRedacted = await redact.redactPages(cioBytes, [
    { pageNumber: 1, jpegBytes: tinyJpeg, widthPt: 595, heightPt: 842 }
  ]);
  const cioSelfCheck = await redact.selfCheckRedactedPdf(cioRedacted, [1]);
  const cioInspect = await inspectPagesWithPdfJs(pdfjsLib, cioRedacted, [1, 2, 3]);
  console.log(`CIO redact(page 1): pages=${cioInspect.numPages}, selfCheck=${cioSelfCheck.ok}`);
  for (const s of cioInspect.summary) {
    console.log(`  page ${s.page}: textLen=${s.textLen}, hasImage=${s.hasImage} (${s.textLen === 0 && s.hasImage ? 'image page' : 'unchanged vector/text'})`);
  }

  // 2. Dream_Textbook: redact pages 7 and 300
  const dreamBytes = pageops.trimJunkBytes(
    fs.readFileSync(path.join(testDir, 'Dream_Textbook.pdf'))
  );
  const dreamRedacted = await redact.redactPages(dreamBytes, [
    { pageNumber: 7, jpegBytes: tinyJpeg, widthPt: 595, heightPt: 842 },
    { pageNumber: 300, jpegBytes: tinyJpeg, widthPt: 595, heightPt: 842 }
  ]);
  const dreamSelfCheck = await redact.selfCheckRedactedPdf(dreamRedacted, [7, 300]);
  const dreamInspect = await inspectPagesWithPdfJs(pdfjsLib, dreamRedacted, [6, 7, 8, 299, 300, 301]);
  console.log(`\nDream_Textbook redact(pages 7, 300): pages=${dreamInspect.numPages}, selfCheck=${dreamSelfCheck.ok}`);
  for (const s of dreamInspect.summary) {
    console.log(`  page ${s.page}: textLen=${s.textLen}, hasImage=${s.hasImage} (${s.textLen === 0 && s.hasImage ? 'image page' : 'unchanged vector/text'})`);
  }

  // 3. Self-check failure on unredacted original
  console.log('\n--- Self-Check Failure Test (feed original CIO page 1) ---');
  try {
    await redact.selfCheckRedactedPdf(cioBytes, [1]);
    console.log('  selfCheck(original): UNEXPECTEDLY PASSED');
  } catch (err) {
    console.log(`  selfCheck(original): FAILED as expected -> ${err.message}`);
  }

  // 4. Regions validator tests
  console.log('\n--- Regions Validator Tests (totalPages = 5) ---');
  const validatorCases = [
    ['valid input', [{ page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.4 }]],
    ['page 0', [{ page: 0, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }]],
    ['page above count (6)', [{ page: 6, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }]],
    ['negative x', [{ page: 1, x: -0.1, y: 0.1, w: 0.2, h: 0.2 }]],
    ['w of 0', [{ page: 1, x: 0.1, y: 0.1, w: 0, h: 0.2 }]],
    ['x+w above 1', [{ page: 1, x: 0.8, y: 0.1, w: 0.3, h: 0.2 }]],
    ['string instead of number', [{ page: 1, x: '0.1', y: 0.1, w: 0.2, h: 0.2 }]],
    ['501 regions', Array.from({ length: 501 }, () => ({ page: 1, x: 0.1, y: 0.1, w: 0.1, h: 0.1 }))]
  ];

  for (const [label, regions] of validatorCases) {
    try {
      const res = redact.validateRegions(regions, 5);
      console.log(`  [${label}] ACCEPTED -> markedPages=${JSON.stringify(res.markedPages)}`);
    } catch (err) {
      console.log(`  [${label}] REJECTED -> ${err.message}`);
    }
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
