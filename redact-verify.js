const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const pageops = require('./pageops');

function normalizeText(str) {
  return String(str || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function toUtf16BeHex(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes.push((code >> 8) & 0xff, code & 0xff);
  }
  return Buffer.from(bytes).toString('hex');
}

function toUtf16LeHex(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes.push(code & 0xff, (code >> 8) & 0xff);
  }
  return Buffer.from(bytes).toString('hex');
}

function searchBufferForNeedle(buf, needle) {
  const hits = [];
  if (!needle) return hits;

  const asciiLower = Buffer.from(needle.toLowerCase(), 'latin1');
  const bufLower = Buffer.from(buf.toString('latin1').toLowerCase(), 'latin1');
  if (bufLower.includes(asciiLower)) hits.push('ascii');

  const utf16le = Buffer.from(needle, 'utf16le');
  if (buf.includes(utf16le)) hits.push('utf16le');

  const utf16be = Buffer.from(utf16le);
  for (let i = 0; i + 1 < utf16be.length; i += 2) {
    const tmp = utf16be[i];
    utf16be[i] = utf16be[i + 1];
    utf16be[i + 1] = tmp;
  }
  if (buf.includes(utf16be)) hits.push('utf16be');

  const asciiHex = Buffer.from(needle, 'latin1').toString('hex').toLowerCase();
  const rawHex = bufLower.toString('latin1');
  if (rawHex.includes(asciiHex)) hits.push('hex-ascii');
  if (rawHex.includes(toUtf16BeHex(needle))) hits.push('hex-utf16be');
  if (rawHex.includes(toUtf16LeHex(needle))) hits.push('hex-utf16le');

  return hits;
}

function collectInflatedStreams(rawBuf) {
  const latin = rawBuf.toString('latin1');
  const streams = [];
  let pos = 0;
  while (true) {
    const sIdx = latin.indexOf('stream', pos);
    if (sIdx === -1) break;
    let dataStart = sIdx + 6;
    if (latin[dataStart] === '\r' && latin[dataStart + 1] === '\n') dataStart += 2;
    else if (latin[dataStart] === '\n' || latin[dataStart] === '\r') dataStart += 1;
    else {
      pos = sIdx + 6;
      continue;
    }
    const eIdx = latin.indexOf('endstream', dataStart);
    if (eIdx === -1) break;
    const slice = rawBuf.subarray(dataStart, eIdx);
    try {
      streams.push(zlib.inflateSync(slice));
    } catch (_) {
      streams.push(slice);
    }
    pos = eIdx + 9;
  }
  return streams;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 3) {
    console.error('Usage: node redact-verify.js <original.pdf> <redacted.pdf> "<text 1>" ["<text 2>" ...]');
    process.exit(1);
  }

  const [origPath, redactedPath, ...needles] = args;
  const origBytes = pageops.trimJunkBytes(fs.readFileSync(path.resolve(origPath)));
  const redactedRaw = fs.readFileSync(path.resolve(redactedPath));
  const redactedBytes = pageops.trimJunkBytes(redactedRaw);

  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const origTask = pdfjsLib.getDocument({ data: new Uint8Array(origBytes), isEvalSupported: false });
  const origDoc = await origTask.promise;
  const origPageCount = origDoc.numPages;
  await origTask.destroy();

  const redTask = pdfjsLib.getDocument({
    data: new Uint8Array(redactedBytes),
    isEvalSupported: false,
    standardFontDataUrl: path.resolve(__dirname, 'node_modules/pdfjs-dist/standard_fonts/') + '/',
    cMapUrl: path.resolve(__dirname, 'node_modules/pdfjs-dist/cmaps/') + '/',
    cMapPacked: true
  });
  const redDoc = await redTask.promise;
  const redPageCount = redDoc.numPages;

  let imagePages = 0;
  const pageTexts = [];
  for (let p = 1; p <= redPageCount; p++) {
    const page = await redDoc.getPage(p);
    const tc = await page.getTextContent();
    const text = normalizeText((tc.items || []).map(i => i.str || '').join(' '));
    pageTexts.push({ page: p, text });

    const ops = await page.getOperatorList();
    const hasImageOp = ops && Array.isArray(ops.fnArray) && ops.fnArray.some(
      fn => fn === pdfjsLib.OPS.paintImageXObject || fn === pdfjsLib.OPS.paintInlineImageXObject
    );
    if (!text && hasImageOp) {
      imagePages++;
      console.log(`Page ${p}: image page`);
    }
  }
  await redTask.destroy();

  let anyFailure = false;
  const streams = collectInflatedStreams(redactedRaw);

  console.log(`\nOriginal pages: ${origPageCount}`);
  console.log(`Redacted pages: ${redPageCount}`);
  console.log(`Image pages:    ${imagePages}\n`);

  for (const rawNeedle of needles) {
    const normNeedle = normalizeText(rawNeedle);
    const textPages = pageTexts
      .filter(pt => normNeedle && pt.text.includes(normNeedle))
      .map(pt => pt.page);

    const rawHits = searchBufferForNeedle(redactedRaw, rawNeedle);
    const streamHitIndices = [];
    streams.forEach((sBuf, idx) => {
      const hits = searchBufferForNeedle(sBuf, rawNeedle);
      if (hits.length > 0) streamHitIndices.push(`stream#${idx + 1}(${hits.join(',')})`);
    });

    if (textPages.length > 0 || rawHits.length > 0 || streamHitIndices.length > 0) {
      anyFailure = true;
    }
    console.log(`String "${rawNeedle}":`);
    console.log(`  Extracted text hits: ${textPages.length > 0 ? 'pages ' + textPages.join(', ') : 'none'}`);
    console.log(`  Raw bytes hits:      ${rawHits.length > 0 ? rawHits.join(', ') : 'none'}`);
    console.log(`  Inflated stream hits:${streamHitIndices.length > 0 ? ' ' + streamHitIndices.join(', ') : ' none'}`);
  }

  console.log(anyFailure ? '\nREDACTION FAILED' : '\nREDACTION OK');
  process.exit(anyFailure ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  console.log('REDACTION FAILED');
  process.exit(1);
});
