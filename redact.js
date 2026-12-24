const zlib = require('zlib');
const { PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, PDFRef, decodePDFRawStream } = require('pdf-lib');
const pageops = require('./pageops');

const MAX_REGIONS = 500;
const MAX_REDACTED_PAGES = 100;
const MAX_IMAGE_BYTES = 60 * 1024 * 1024; // 60 MB

/**
 * Validate an array of redaction regions:
 * { page, x, y, w, h } where page is 1-based integer, x/y/w/h in [0,1], w>0, h>0, x+w<=1, y+h<=1.
 * @param {Array} regions
 * @param {number} [totalPages]
 * @returns {{ valid: boolean, regions: Array, markedPages: number[] }}
 */
function validateRegions(regions, totalPages) {
  if (!Array.isArray(regions) || regions.length === 0) {
    throw new Error('At least one redaction region is required.');
  }
  if (regions.length > MAX_REGIONS) {
    throw new Error(`Too many redaction regions (${regions.length}; maximum is ${MAX_REGIONS}).`);
  }

  const markedPageSet = new Set();
  const cleaned = [];

  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      throw new Error(`Region #${i + 1} must be an object.`);
    }
    const { page, x, y, w, h } = r;
    if (typeof page !== 'number' || !Number.isInteger(page) || page < 1) {
      throw new Error(`Region #${i + 1} has invalid page "${page}".`);
    }
    if (typeof totalPages === 'number' && page > totalPages) {
      throw new Error(`Region #${i + 1} page ${page} is out of range (document has ${totalPages} page(s)).`);
    }
    for (const [k, v] of [['x', x], ['y', y], ['w', w], ['h', h]]) {
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        throw new Error(`Region #${i + 1} "${k}" must be a finite number.`);
      }
      if (v < 0 || v > 1) {
        throw new Error(`Region #${i + 1} "${k}" (${v}) must be between 0 and 1.`);
      }
    }
    if (w <= 0 || h <= 0) {
      throw new Error(`Region #${i + 1} width and height must be greater than 0.`);
    }
    if (x + w > 1 + 1e-9 || y + h > 1 + 1e-9) {
      throw new Error(`Region #${i + 1} extends beyond page bounds (x+w=${x + w}, y+h=${y + h}).`);
    }
    markedPageSet.add(page);
    cleaned.push({ page, x, y, w, h });
  }

  if (markedPageSet.size > MAX_REDACTED_PAGES) {
    throw new Error(`Too many marked pages (${markedPageSet.size}; maximum is ${MAX_REDACTED_PAGES}).`);
  }

  return {
    valid: true,
    regions: cleaned,
    markedPages: Array.from(markedPageSet).sort((a, b) => a - b)
  };
}

/**
 * Assemble a brand-new PDFDocument where marked pages are replaced by fresh raster-only
 * JPEG pages (rotation 0) and unmarked pages are copied from sourceBytes.
 * Metadata is not copied; Producer is set to "HurufReader".
 * @param {Buffer|Uint8Array} sourceBytes
 * @param {Array<{pageNumber: number, jpegBytes: Uint8Array|Buffer, widthPt: number, heightPt: number}>} pageImages
 * @returns {Promise<Uint8Array>}
 */
async function redactPages(sourceBytes, pageImages) {
  if (!Array.isArray(pageImages) || pageImages.length === 0) {
    throw new Error('No redacted page images supplied.');
  }
  if (pageImages.length > MAX_REDACTED_PAGES) {
    throw new Error(`Too many marked pages (${pageImages.length}; maximum is ${MAX_REDACTED_PAGES}).`);
  }

  let totalImageBytes = 0;
  const imageMap = new Map();
  for (const item of pageImages) {
    if (!item || typeof item.pageNumber !== 'number' || !Number.isInteger(item.pageNumber) || item.pageNumber < 1) {
      throw new Error('Invalid page image entry.');
    }
    if (!item.jpegBytes || typeof item.jpegBytes.length !== 'number' || item.jpegBytes.length === 0) {
      throw new Error(`Missing JPEG bytes for page ${item.pageNumber}.`);
    }
    if (typeof item.widthPt !== 'number' || item.widthPt <= 0 || typeof item.heightPt !== 'number' || item.heightPt <= 0) {
      throw new Error(`Invalid page dimensions for page ${item.pageNumber}.`);
    }
    totalImageBytes += item.jpegBytes.length;
    if (totalImageBytes > MAX_IMAGE_BYTES) {
      throw new Error('Redacted image data exceeds the 60 MB limit.');
    }
    imageMap.set(item.pageNumber, item);
  }

  const trimmed = pageops.trimJunkBytes(sourceBytes);
  const srcDoc = await PDFDocument.load(trimmed);
  const totalPages = srcDoc.getPageCount();

  for (const pageNum of imageMap.keys()) {
    if (pageNum > totalPages) {
      throw new Error(`Redacted page ${pageNum} exceeds document page count (${totalPages}).`);
    }
  }

  const newDoc = await PDFDocument.create();
  newDoc.setProducer('HurufReader');

  const unmarkedIndices = [];
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    if (!imageMap.has(pageNum)) {
      unmarkedIndices.push(pageNum - 1);
    }
  }

  const copiedMap = new Map();
  if (unmarkedIndices.length > 0) {
    const copiedPages = await newDoc.copyPages(srcDoc, unmarkedIndices);
    for (let i = 0; i < unmarkedIndices.length; i++) {
      copiedMap.set(unmarkedIndices[i] + 1, copiedPages[i]);
    }
  }

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const imgEntry = imageMap.get(pageNum);
    if (imgEntry) {
      const jpg = await newDoc.embedJpg(new Uint8Array(imgEntry.jpegBytes));
      const freshPage = newDoc.addPage([imgEntry.widthPt, imgEntry.heightPt]);
      freshPage.node.delete(PDFName.of('Annots'));
      const freshRes = resolveObj(newDoc.context, freshPage.node.get(PDFName.of('Resources')));
      if (freshRes instanceof PDFDict) {
        freshRes.delete(PDFName.of('Font'));
      }
      freshPage.drawImage(jpg, {
        x: 0,
        y: 0,
        width: imgEntry.widthPt,
        height: imgEntry.heightPt
      });
    } else {
      newDoc.addPage(copiedMap.get(pageNum));
    }
  }

  return await newDoc.save();
}

function resolveObj(context, obj) {
  if (obj instanceof PDFRef) {
    return context.lookup(obj);
  }
  return obj;
}

function decodeStreamBytes(streamObj) {
  if (!(streamObj instanceof PDFRawStream)) return '';
  try {
    const decoded = decodePDFRawStream(streamObj).decode();
    return Buffer.from(decoded).toString('latin1');
  } catch (_) {
    try {
      return Buffer.from(zlib.inflateSync(streamObj.contents)).toString('latin1');
    } catch (_) {
      return Buffer.from(streamObj.contents).toString('latin1');
    }
  }
}

/**
 * Fail-closed self-check: for every redacted page, confirm:
 * - no /Annots
 * - no /Font resource
 * - no /Contents text operators (BT, ET, Tj, TJ, ', ")
 * - exactly one image XObject
 * @param {Buffer|Uint8Array} redactedBytes
 * @param {number[]} redactedPageNumbers
 * @returns {Promise<{ok: boolean, checkedPages: number[]}>}
 */
async function selfCheckRedactedPdf(redactedBytes, redactedPageNumbers) {
  if (!Array.isArray(redactedPageNumbers) || redactedPageNumbers.length === 0) {
    throw new Error('Self-check requires at least one redacted page number.');
  }

  const doc = await PDFDocument.load(redactedBytes);
  const totalPages = doc.getPageCount();
  const context = doc.context;

  for (const pageNum of redactedPageNumbers) {
    if (pageNum < 1 || pageNum > totalPages) {
      throw new Error(`Self-check failed: page ${pageNum} out of range (1..${totalPages}).`);
    }
    const page = doc.getPage(pageNum - 1);
    const pageDict = page.node;

    // 1. No /Annots (or empty array)
    const annots = resolveObj(context, pageDict.get(PDFName.of('Annots')));
    if (annots !== undefined && !(annots instanceof PDFArray && annots.size() === 0)) {
      throw new Error(`Self-check failed on page ${pageNum}: /Annots entry is still present.`);
    }

    // 2. Resources: no /Font, exactly one image XObject
    const resources = resolveObj(context, pageDict.get(PDFName.of('Resources')));
    if (!(resources instanceof PDFDict)) {
      throw new Error(`Self-check failed on page ${pageNum}: missing /Resources dictionary.`);
    }
    const fontRes = resolveObj(context, resources.get(PDFName.of('Font')));
    if (fontRes !== undefined && !(fontRes instanceof PDFDict && fontRes.keys().length === 0)) {
      throw new Error(`Self-check failed on page ${pageNum}: /Font resource is still present.`);
    }

    const xobjects = resolveObj(context, resources.get(PDFName.of('XObject')));
    if (!(xobjects instanceof PDFDict)) {
      throw new Error(`Self-check failed on page ${pageNum}: missing /XObject dictionary.`);
    }
    const xobjKeys = xobjects.keys();
    if (xobjKeys.length !== 1) {
      throw new Error(`Self-check failed on page ${pageNum}: expected 1 XObject, found ${xobjKeys.length}.`);
    }
    const xobj = resolveObj(context, xobjects.get(xobjKeys[0]));
    if (!(xobj instanceof PDFRawStream)) {
      throw new Error(`Self-check failed on page ${pageNum}: XObject is not a stream.`);
    }
    const subtype = xobj.dict.get(PDFName.of('Subtype'));
    if (subtype !== PDFName.of('Image')) {
      throw new Error(`Self-check failed on page ${pageNum}: XObject Subtype is not /Image.`);
    }

    // 3. No text operators in /Contents
    const contents = resolveObj(context, pageDict.get(PDFName.of('Contents')));
    const contentStreams = [];
    if (contents instanceof PDFArray) {
      for (let i = 0; i < contents.size(); i++) {
        contentStreams.push(resolveObj(context, contents.get(i)));
      }
    } else if (contents) {
      contentStreams.push(contents);
    }
    if (contentStreams.length === 0) {
      throw new Error(`Self-check failed on page ${pageNum}: missing /Contents.`);
    }
    for (const cs of contentStreams) {
      const text = decodeStreamBytes(cs);
      if (/(?:^|\s)(BT|ET|Tj|TJ)(?:\s|$)|[\)\]]\s*['"]/.test(text)) {
        throw new Error(`Self-check failed on page ${pageNum}: text operators found in /Contents.`);
      }
    }
  }

  return { ok: true, checkedPages: redactedPageNumbers };
}

module.exports = {
  MAX_REGIONS,
  MAX_REDACTED_PAGES,
  MAX_IMAGE_BYTES,
  validateRegions,
  redactPages,
  selfCheckRedactedPdf
};
