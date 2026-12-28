/**
 * HurufReader Command Layer
 *
 * Plain named command functions with typed parameters for operations:
 * - openFile(filePath?: string)
 * - closeTab(tabId?: string)
 * - switchTab(tabId: string)
 * - saveAs(tabId?: string)
 * - setDarkMode(enabled?: boolean)
 * - setInvertColors(enabled?: boolean)
 * - setAnnotationMode(tabId: string, mode: number)
 */

const redact = require('./redact');
const printHelper = require('./print');

let ctx = null;

// Supported annotation editor modes (NONE: 0 plus the five active modes)
let supportedModes = new Set([0, 3, 9, 13, 15, 101]);

// Dynamically resolve against pdfjs-dist
import('pdfjs-dist/legacy/build/pdf.mjs').then((pdfjsLib) => {
  if (pdfjsLib && pdfjsLib.AnnotationEditorType) {
    const types = pdfjsLib.AnnotationEditorType;
    supportedModes = new Set([
      types.NONE,
      types.HIGHLIGHT,
      types.FREETEXT,
      types.INK,
      types.STAMP,
      types.SIGNATURE
    ]);
  }
}).catch(() => {});

/**
 * Initialize commands module with application context callbacks.
 * @param {object} context
 */
function initCommands(context) {
  ctx = context;
}

/**
 * Open a PDF file. If filePath is provided, opens directly; otherwise prompts with native file dialog.
 * @param {string} [filePath]
 * @returns {Promise<boolean>}
 */
async function openFile(filePath) {
  if (!ctx) return false;
  if (typeof filePath === 'string' && filePath.trim().length > 0) {
    return await ctx.openPDFPath(filePath.trim());
  }
  return await ctx.handleOpenFile();
}

/**
 * Close a tab. Prompts if unsaved changes exist.
 * @param {string} [tabId]
 * @returns {Promise<boolean>}
 */
async function closeTab(tabId) {
  if (!ctx) return false;
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return false;
  return await ctx.closeTab(targetId);
}

/**
 * Switch active tab.
 * @param {string} tabId
 * @returns {boolean}
 */
function switchTab(tabId) {
  if (!ctx || typeof tabId !== 'string' || !tabId) return false;
  return ctx.switchTab(tabId);
}

/**
 * Trigger Save As for a tab.
 * @param {string} [tabId]
 * @returns {Promise<boolean>}
 */
async function saveAs(tabId) {
  if (!ctx) return false;
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return false;
  return await ctx.triggerSaveAs(targetId);
}

/**
 * Set or toggle Dark Mode.
 * @param {boolean} [enabled]
 * @returns {boolean}
 */
function setDarkMode(enabled) {
  if (!ctx) return false;
  const value = typeof enabled === 'boolean' ? enabled : undefined;
  return ctx.toggleDarkMode(value);
}

/**
 * Set or toggle Invert Page Colors.
 * @param {boolean} [enabled]
 * @returns {boolean}
 */
function setInvertColors(enabled) {
  if (!ctx) return false;
  const value = typeof enabled === 'boolean' ? enabled : undefined;
  return ctx.toggleInvertColors(value);
}

/**
 * Set or toggle Highlight Form Fields.
 * @param {boolean} [enabled]
 * @returns {boolean}
 */
function setHighlightFormFields(enabled) {
  if (!ctx || !ctx.toggleHighlightFormFields) return false;
  const value = typeof enabled === 'boolean' ? enabled : undefined;
  return ctx.toggleHighlightFormFields(value);
}

/**
 * Set annotation editor mode for a tab.
 * @param {string} [tabId]
 * @param {number} mode - pdfjs AnnotationEditorType value
 * @returns {boolean}
 */
function setAnnotationMode(tabId, mode) {
  if (!ctx) return false;
  if (typeof mode !== 'number' || !supportedModes.has(mode)) {
    return false;
  }
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return false;
  return ctx.setTabAnnotationMode(targetId, mode);
}

/**
 * Undo last annotation action in a tab.
 * @param {string} [tabId]
 * @returns {boolean}
 */
function undo(tabId) {
  if (!ctx || !ctx.undo) return false;
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return false;
  return ctx.undo(targetId);
}

/**
 * Redo last undone annotation action in a tab.
 * @param {string} [tabId]
 * @returns {boolean}
 */
function redo(tabId) {
  if (!ctx || !ctx.redo) return false;
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return false;
  return ctx.redo(targetId);
}

/**
 * Extract pages from a tab into a new edited tab.
 * @param {string} [tabId]
 * @param {string} rangeStr
 * @returns {Promise<{success: boolean, validationError?: string, error?: string}>}
 */
async function extractPages(tabId, rangeStr) {
  if (!ctx || !ctx.extractPages) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  if (typeof rangeStr !== 'string' || rangeStr.trim().length === 0) {
    return { success: false, validationError: 'Page selection cannot be empty.' };
  }
  return await ctx.extractPages(targetId, rangeStr.trim());
}

/**
 * Delete pages from a tab into a new edited tab.
 * @param {string} [tabId]
 * @param {string} rangeStr
 * @returns {Promise<{success: boolean, validationError?: string, error?: string}>}
 */
async function deletePages(tabId, rangeStr) {
  if (!ctx || !ctx.deletePages) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  if (typeof rangeStr !== 'string' || rangeStr.trim().length === 0) {
    return { success: false, validationError: 'Page selection cannot be empty.' };
  }
  return await ctx.deletePages(targetId, rangeStr.trim());
}

/**
 * Rotate pages in a tab into a new edited tab.
 * @param {string} [tabId]
 * @param {string} rangeStr
 * @param {number} degrees
 * @returns {Promise<{success: boolean, validationError?: string, error?: string}>}
 */
async function rotatePages(tabId, rangeStr, degrees) {
  if (!ctx || !ctx.rotatePages) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  if (typeof rangeStr !== 'string' || rangeStr.trim().length === 0) {
    return { success: false, validationError: 'Page selection cannot be empty.' };
  }
  if (typeof degrees !== 'number' || !Number.isInteger(degrees) || ![90, 180, 270, -90].includes(degrees)) {
    return { success: false, validationError: 'Rotation must be 90, 180, 270, or -90 degrees.' };
  }
  return await ctx.rotatePages(targetId, rangeStr.trim(), degrees);
}

/**
 * Split a tab's PDF into separate files in a chosen folder.
 * @param {string} [tabId]
 * @param {object} spec
 * @returns {Promise<{success: boolean, validationError?: string, error?: string, count?: number}>}
 */
async function splitPdf(tabId, spec) {
  if (!ctx || !ctx.splitPdf) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  if (!spec || typeof spec !== 'object') {
    return { success: false, validationError: 'Split specification is required.' };
  }
  if (spec.mode === 'every') {
    if (typeof spec.every !== 'number' || !Number.isInteger(spec.every) || spec.every < 1) {
      return { success: false, validationError: 'Pages per part must be a positive integer (>= 1).' };
    }
  } else if (spec.mode === 'ranges') {
    const validStr = typeof spec.ranges === 'string' && spec.ranges.trim().length > 0;
    const validArr = Array.isArray(spec.ranges) && spec.ranges.length > 0;
    if (!validStr && !validArr) {
      return { success: false, validationError: 'Split ranges cannot be empty.' };
    }
  } else {
    return { success: false, validationError: 'Invalid split mode.' };
  }
  return await ctx.splitPdf(targetId, spec);
}

/**
 * Merge 2 or more PDF byte buffers into a new "(merged)" tab.
 * @param {Array<Buffer|Uint8Array|number[]>} listOfBytes
 * @returns {Promise<{success: boolean, validationError?: string, error?: string}>}
 */
async function mergePdfs(listOfBytes) {
  if (!ctx || !ctx.mergePdfs) return { success: false, error: 'Not initialized' };
  if (!Array.isArray(listOfBytes) || listOfBytes.length < 2) {
    return { success: false, validationError: 'Select at least 2 PDF files to merge.' };
  }
  if (listOfBytes.length > 20) {
    return { success: false, validationError: 'Cannot merge more than 20 files at once.' };
  }
  let totalBytes = 0;
  for (const item of listOfBytes) {
    if (!item || typeof item.length !== 'number') {
      return { success: false, validationError: 'Invalid PDF data in merge list.' };
    }
    totalBytes += item.length;
  }
  if (totalBytes > 300 * 1024 * 1024) {
    return { success: false, validationError: 'Total input size exceeds the 300 MB limit.' };
  }
  return await ctx.mergePdfs(listOfBytes);
}

/**
 * Reorder all pages of a tab's PDF into a new "(edited)" tab.
 * @param {string} [tabId]
 * @param {number[]} order
 * @returns {Promise<{success: boolean, validationError?: string, error?: string}>}
 */
async function reorderPages(tabId, order) {
  if (!ctx || !ctx.reorderPages) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  if (!Array.isArray(order) || order.length === 0) {
    return { success: false, validationError: 'Page order cannot be empty.' };
  }
  for (const p of order) {
    if (typeof p !== 'number' || !Number.isInteger(p) || p < 1) {
      return { success: false, validationError: 'Page order must contain positive integers.' };
    }
  }
  return await ctx.reorderPages(targetId, order);
}

/**
 * Move selected pages before toPosition (or to end if total+1) into a new "(edited)" tab.
 * @param {string} [tabId]
 * @param {string} rangeStr
 * @param {number} toPosition
 * @returns {Promise<{success: boolean, validationError?: string, error?: string}>}
 */
async function movePages(tabId, rangeStr, toPosition) {
  if (!ctx || !ctx.movePages) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  if (typeof rangeStr !== 'string' || rangeStr.trim().length === 0) {
    return { success: false, validationError: 'Page selection cannot be empty.' };
  }
  if (typeof toPosition !== 'number' || !Number.isInteger(toPosition) || toPosition < 1) {
    return { success: false, validationError: '"Move before page" must be a positive integer.' };
  }
  return await ctx.movePages(targetId, rangeStr.trim(), toPosition);
}

/**
 * List form fields in a tab's PDF.
 * @param {string} [tabId]
 * @returns {Promise<{success: boolean, fields?: Array, error?: string}>}
 */
async function listFormFields(tabId) {
  if (!ctx || !ctx.listFormFields) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  return await ctx.listFormFields(targetId);
}

/**
 * Set a form field's value in a tab's PDF after validating type/options.
 * @param {string} [tabId]
 * @param {string} fieldName
 * @param {string|boolean} value
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function setFormField(tabId, fieldName, value) {
  if (!ctx || !ctx.setFormField) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  if (typeof fieldName !== 'string' || fieldName.trim().length === 0) {
    return { success: false, error: 'Field name or id is required.' };
  }
  if (value === undefined) {
    return { success: false, error: 'Field value is required.' };
  }
  return await ctx.setFormField(targetId, fieldName.trim(), value);
}

/**
 * Redact marked regions in a tab's PDF into a new "(redacted) <name>" tab.
 * @param {string} [tabId]
 * @param {Array<{page: number, x: number, y: number, w: number, h: number}>} regions
 * @param {Array<{pageNumber: number, jpegBytes: Uint8Array|Buffer, widthPt: number, heightPt: number}>} [pageImages]
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function redactPages(tabId, regions, pageImages) {
  if (!ctx || !ctx.redactPages) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  try {
    redact.validateRegions(regions);
  } catch (err) {
    return { success: false, error: err.message };
  }
  return await ctx.redactPages(targetId, regions, pageImages);
}

/**
 * Open a file from the recent-files list (verifies path is in recent list first).
 * @param {string} filePath
 * @returns {Promise<boolean>}
 */
async function openRecent(filePath) {
  if (!ctx || !ctx.isRecentPath) return false;
  if (typeof filePath !== 'string' || !filePath.trim()) return false;
  if (!ctx.isRecentPath(filePath)) return false;
  return await openFile(filePath);
}

/**
 * Clear all entries from the recent-files list.
 * @returns {boolean}
 */
function clearRecent() {
  if (!ctx || !ctx.clearRecent) return false;
  return ctx.clearRecent();
}

/**
 * Remove a single path from the recent-files list.
 * @param {string} filePath
 * @returns {boolean}
 */
function removeRecent(filePath) {
  if (!ctx || !ctx.removeRecent || typeof filePath !== 'string' || !filePath.trim()) return false;
  return ctx.removeRecent(filePath);
}

/**
 * Toggle the starred flag on a recent-files entry.
 * @param {string} filePath
 * @returns {boolean}
 */
function toggleStar(filePath) {
  if (!ctx || !ctx.toggleStar || typeof filePath !== 'string' || !filePath.trim()) return false;
  return ctx.toggleStar(filePath);
}

/**
 * Print selected pages of a tab's PDF via the native print dialog.
 * @param {string} [tabId]
 * @param {number[]} pages
 * @param {{scale?: string, orientation?: string}} options
 * @param {Array} [pageImages]
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function printDocument(tabId, pages, options, pageImages) {
  if (!ctx || !ctx.printDocument) return { success: false, error: 'Not initialized' };
  const targetId = typeof tabId === 'string' && tabId ? tabId : ctx.getActiveTabId();
  if (!targetId) return { success: false, error: 'No active tab' };
  try {
    printHelper.validatePrintRequest(pages, options);
  } catch (err) {
    return { success: false, error: err.message };
  }
  return await ctx.printDocument(targetId, pages, options, pageImages);
}

module.exports = {
  initCommands,
  openFile,
  closeTab,
  switchTab,
  saveAs,
  setDarkMode,
  setInvertColors,
  setHighlightFormFields,
  setAnnotationMode,
  undo,
  redo,
  extractPages,
  deletePages,
  rotatePages,
  splitPdf,
  mergePdfs,
  reorderPages,
  movePages,
  listFormFields,
  setFormField,
  redactPages,
  openRecent,
  clearRecent,
  removeRecent,
  toggleStar,
  printDocument
};

