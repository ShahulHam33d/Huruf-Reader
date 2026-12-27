const LARGE_PRINT_THRESHOLD = 200;
const DISK_BUFFER_BYTES = 500 * 1024 * 1024; // 500 MB safety buffer
const EST_BYTES_PER_PAGE_LARGE = 180 * 1024; // ~180 KB per 110 dpi JPEG page
const EST_BYTES_PER_PAGE_NORMAL = 300 * 1024; // ~300 KB per 150 dpi JPEG page
const ALLOWED_SCALES = new Set(['fit', 'actual']);
const ALLOWED_ORIENTATIONS = new Set(['auto', 'portrait', 'landscape']);

/**
 * Validate print pages list and options (no hard page ceiling).
 * @param {number[]} pages
 * @param {{scale?: string, orientation?: string}} options
 * @param {number} [totalPages]
 */
function validatePrintRequest(pages, options, totalPages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('Select at least one page to print.');
  }
  for (const p of pages) {
    if (typeof p !== 'number' || !Number.isInteger(p) || p < 1) {
      throw new Error(`Invalid page number "${p}".`);
    }
    if (typeof totalPages === 'number' && p > totalPages) {
      throw new Error(`Page ${p} is out of range (document has ${totalPages} page(s)).`);
    }
  }

  const opts = options && typeof options === 'object' ? options : {};
  const scale = opts.scale || 'fit';
  const orientation = opts.orientation || 'auto';
  if (!ALLOWED_SCALES.has(scale)) {
    throw new Error(`Invalid print scale "${scale}". Allowed: fit, actual.`);
  }
  if (!ALLOWED_ORIENTATIONS.has(orientation)) {
    throw new Error(`Invalid print orientation "${orientation}". Allowed: auto, portrait, landscape.`);
  }

  return { pages, scale, orientation };
}

/**
 * Estimate temp disk space needed for a print job.
 * @param {number} pageCount
 * @returns {number} bytes
 */
function estimateTempDiskBytes(pageCount) {
  const perPage = pageCount > LARGE_PRINT_THRESHOLD ? EST_BYTES_PER_PAGE_LARGE : EST_BYTES_PER_PAGE_NORMAL;
  return Math.max(0, Math.ceil(pageCount * perPage));
}

/**
 * Check whether free disk space in temp dir satisfies estimate + 500 MB.
 * @param {number} freeBytes
 * @param {number} pageCount
 * @returns {{ ok: boolean, estimatedBytes: number, requiredBytes: number, freeBytes: number, message?: string }}
 */
function checkDiskSpaceSufficient(freeBytes, pageCount) {
  const estimatedBytes = estimateTempDiskBytes(pageCount);
  const requiredBytes = estimatedBytes + DISK_BUFFER_BYTES;
  if (typeof freeBytes !== 'number' || !Number.isFinite(freeBytes)) {
    return { ok: true, estimatedBytes, requiredBytes, freeBytes: 0 };
  }
  if (freeBytes < requiredBytes) {
    const freeMB = (freeBytes / (1024 * 1024)).toFixed(0);
    const reqMB = (requiredBytes / (1024 * 1024)).toFixed(0);
    const estMB = (estimatedBytes / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      estimatedBytes,
      requiredBytes,
      freeBytes,
      message: `Not enough free disk space in the temp folder (${freeMB} MB free; need at least ${reqMB} MB including ~${estMB} MB for ${pageCount} pages plus 500 MB buffer). Print in smaller page ranges.`
    };
  }
  return { ok: true, estimatedBytes, requiredBytes, freeBytes };
}

/**
 * Choose a single orientation ('portrait' | 'landscape') for the whole print job.
 * For 'auto', chooses whichever orientation matches the majority of selected pages.
 * @param {Array<{widthPt: number, heightPt: number}>} pageDims
 * @param {string} requestedOrientation
 * @returns {'portrait' | 'landscape'}
 */
function chooseJobOrientation(pageDims, requestedOrientation) {
  if (requestedOrientation === 'landscape') return 'landscape';
  if (requestedOrientation === 'portrait') return 'portrait';
  let landscapeCount = 0;
  let portraitCount = 0;
  for (const d of pageDims || []) {
    if (d && d.widthPt > d.heightPt) landscapeCount++;
    else portraitCount++;
  }
  return landscapeCount > portraitCount ? 'landscape' : 'portrait';
}

function getPageTargetDimensions(widthPt, heightPt, jobOrientation) {
  if (jobOrientation === 'landscape') {
    return {
      wPt: Number(Math.max(widthPt, heightPt).toFixed(2)),
      hPt: Number(Math.min(widthPt, heightPt).toFixed(2))
    };
  }
  return {
    wPt: Number(Math.min(widthPt, heightPt).toFixed(2)),
    hPt: Number(Math.max(widthPt, heightPt).toFixed(2))
  };
}

function shouldRotatePageImage(widthPt, heightPt, jobOrientation) {
  const pageIsLandscape = widthPt > heightPt;
  const jobIsLandscape = jobOrientation === 'landscape';
  return pageIsLandscape !== jobIsLandscape;
}

/**
 * Build self-contained print HTML with "@page { margin: 0; }" (no size rule so
 * Electron's landscape option is honored by the Windows print dialog), strict CSP,
 * and one <img> per page inside a sheet-sized container. Zero external URLs.
 * @param {Array<{pageNumber: number, fileName?: string, jpegBytes?: Uint8Array|Buffer, widthPt: number, heightPt: number}>} pageImages
 * @param {{scale?: string, orientation?: string, jobOrientation?: string}} options
 * @returns {string}
 */
function buildPrintHtml(pageImages, options = {}) {
  if (!Array.isArray(pageImages) || pageImages.length === 0) {
    throw new Error('No page images provided for printing.');
  }
  const scale = ALLOWED_SCALES.has(options.scale) ? options.scale : 'fit';

  const pageDivs = [];
  for (let i = 0; i < pageImages.length; i++) {
    const item = pageImages[i];
    if (!item || typeof item.widthPt !== 'number' || item.widthPt <= 0 || typeof item.heightPt !== 'number' || item.heightPt <= 0) {
      throw new Error(`Invalid dimensions for print page ${i + 1}.`);
    }

    let imgSrc;
    if (typeof item.fileName === 'string' && item.fileName.length > 0) {
      imgSrc = item.fileName;
    } else if (item.jpegBytes && typeof item.jpegBytes.length === 'number' && item.jpegBytes.length > 0) {
      imgSrc = `data:image/jpeg;base64,${Buffer.from(item.jpegBytes).toString('base64')}`;
    } else {
      throw new Error(`Missing image data for print page ${i + 1}.`);
    }

    const isLast = i === pageImages.length - 1;
    const imgClass = scale === 'actual' ? 'img-actual' : 'img-fit';
    pageDivs.push(
      `<div class="print-page" style="page-break-after: ${isLast ? 'auto' : 'always'};">` +
      `<img class="${imgClass}" src="${imgSrc}" alt="Page ${item.pageNumber}">` +
      `</div>`
    );
  }

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' data: blob:; style-src \'unsafe-inline\';">',
    '<title>Print</title>',
    '<style>',
    '@page { margin: 0; }',
    'html, body { margin: 0; padding: 0; background: #ffffff; overflow: hidden; }',
    '.print-page { width: 100vw; height: 100vh; overflow: hidden; margin: 0; padding: 0; box-sizing: border-box; display: flex; align-items: center; justify-content: center; }',
    '.img-fit { width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: contain; display: block; }',
    '.img-actual { width: auto; height: auto; max-width: 100%; max-height: 100%; display: block; }',
    '</style>',
    '</head>',
    '<body>',
    ...pageDivs,
    '</body>',
    '</html>'
  ].join('\n');
}

module.exports = {
  LARGE_PRINT_THRESHOLD,
  DISK_BUFFER_BYTES,
  ALLOWED_SCALES,
  ALLOWED_ORIENTATIONS,
  validatePrintRequest,
  estimateTempDiskBytes,
  checkDiskSpaceSufficient,
  chooseJobOrientation,
  getPageTargetDimensions,
  shouldRotatePageImage,
  buildPrintHtml
};
