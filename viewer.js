import * as pdfjsLib from './node_modules/pdfjs-dist/build/pdf.mjs';
import * as pdfjsViewer from './node_modules/pdfjs-dist/web/pdf_viewer.mjs';

// Configure worker
pdfjsLib.GlobalWorkerOptions.workerSrc = './node_modules/pdfjs-dist/build/pdf.worker.mjs';

// DOM Elements
const container = document.getElementById('viewerContainer');
const viewer = document.getElementById('viewer');
const mainView = document.getElementById('mainView');
const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebarToggle');
const tabThumbnailsBtn = document.getElementById('tabThumbnailsBtn');
const tabOutlineBtn = document.getElementById('tabOutlineBtn');
const thumbnailView = document.getElementById('thumbnailView');
const outlineView = document.getElementById('outlineView');
const pagePrev = document.getElementById('pagePrev');
const pageNext = document.getElementById('pageNext');
const pageNumber = document.getElementById('pageNumber');
const numPages = document.getElementById('numPages');
const zoomOut = document.getElementById('zoomOut');
const zoomIn = document.getElementById('zoomIn');
const scaleSelect = document.getElementById('scaleSelect');
const findToggle = document.getElementById('findToggle');
const findBar = document.getElementById('findBar');
const findInput = document.getElementById('findInput');
const findPrev = document.getElementById('findPrev');
const findNext = document.getElementById('findNext');
const findHighlightAll = document.getElementById('findHighlightAll');
const findMsg = document.getElementById('findMsg');
const findClose = document.getElementById('findClose');

// Annotation Toolbar Elements
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const modeHighlightBtn = document.getElementById('modeHighlightBtn');
const modeFreeTextBtn = document.getElementById('modeFreeTextBtn');
const modeInkBtn = document.getElementById('modeInkBtn');
const modeStampBtn = document.getElementById('modeStampBtn');
const modeSignatureBtn = document.getElementById('modeSignatureBtn');
const xfaBanner = document.getElementById('xfaBanner');

// Annotation Parameters Elements
const paramsHighlight = document.getElementById('paramsHighlight');
const paramHighlightColor = document.getElementById('paramHighlightColor');
const paramsFreeText = document.getElementById('paramsFreeText');
const paramFreeTextColor = document.getElementById('paramFreeTextColor');
const paramFreeTextSize = document.getElementById('paramFreeTextSize');
const paramsInk = document.getElementById('paramsInk');
const paramInkColor = document.getElementById('paramInkColor');
const paramInkThickness = document.getElementById('paramInkThickness');

// Password Modal Elements
const passwordOverlay = document.getElementById('passwordOverlay');
const passwordInput = document.getElementById('passwordInput');
const passwordError = document.getElementById('passwordError');
const passwordCancelBtn = document.getElementById('passwordCancelBtn');
const passwordSubmitBtn = document.getElementById('passwordSubmitBtn');

// Setup PDF.js Viewer Components
const eventBus = new pdfjsViewer.EventBus();
const linkService = new pdfjsViewer.PDFLinkService({ eventBus });
const findController = new pdfjsViewer.PDFFindController({ linkService, eventBus });

const DEFAULT_HIGHLIGHT_COLORS = 'yellow=#fff066,green=#48da63,blue=#33bbff,pink=#ff66b2,coral=#ff8059';

let pendingSignatureEditor = null;
let signatureModalController = null;

const signatureManager = {
  async loadSignatures() {
    // No persistent storage (neither localStorage nor IndexedDB)
  },
  getSignature({ editor }) {
    if (signatureModalController) {
      signatureModalController.open(editor);
    } else if (editor) {
      editor.remove();
      resetToNormalMode();
    }
  }
};

const pdfViewer = new pdfjsViewer.PDFViewer({
  container,
  viewer,
  eventBus,
  linkService,
  findController,
  signatureManager,
  annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS,
  annotationEditorMode: pdfjsLib.AnnotationEditorType.NONE,
  annotationEditorHighlightColors: DEFAULT_HIGHLIGHT_COLORS,
  enableScripting: false,
  imageResourcesPath: './node_modules/pdfjs-dist/web/images/'
});
linkService.setViewer(pdfViewer);

let currentDoc = null;
let currentUIManager = null;
let currentAnnotationMode = pdfjsLib.AnnotationEditorType.NONE;
let shouldPromptStampPicker = false;
let shouldPromptSignatureDialog = false;

function updateModeButtonsUI(mode) {
  currentAnnotationMode = mode;
  if (modeHighlightBtn) modeHighlightBtn.classList.toggle('active', mode === pdfjsLib.AnnotationEditorType.HIGHLIGHT);
  if (modeFreeTextBtn) modeFreeTextBtn.classList.toggle('active', mode === pdfjsLib.AnnotationEditorType.FREETEXT);
  if (modeInkBtn) modeInkBtn.classList.toggle('active', mode === pdfjsLib.AnnotationEditorType.INK);
  if (modeStampBtn) modeStampBtn.classList.toggle('active', mode === pdfjsLib.AnnotationEditorType.STAMP);
  if (modeSignatureBtn) modeSignatureBtn.classList.toggle('active', mode === pdfjsLib.AnnotationEditorType.SIGNATURE);

  // Tool options visibility (visible only for active mode)
  if (paramsHighlight) paramsHighlight.classList.toggle('hidden', mode !== pdfjsLib.AnnotationEditorType.HIGHLIGHT);
  if (paramsFreeText) paramsFreeText.classList.toggle('hidden', mode !== pdfjsLib.AnnotationEditorType.FREETEXT);
  if (paramsInk) paramsInk.classList.toggle('hidden', mode !== pdfjsLib.AnnotationEditorType.INK);
}

function resetToNormalMode() {
  if (window.viewerAPI && window.viewerAPI.setAnnotationMode) {
    window.viewerAPI.setAnnotationMode(pdfjsLib.AnnotationEditorType.NONE);
  }
  applyAnnotationMode(pdfjsLib.AnnotationEditorType.NONE);
}

async function triggerStampImagePicker() {
  if (!window.viewerAPI || !window.viewerAPI.pickImageStamp) {
    resetToNormalMode();
    return;
  }
  let success = false;
  try {
    const result = await window.viewerAPI.pickImageStamp();
    if (!result || !result.bytes) {
      return;
    }

    const file = new File([result.bytes], result.name, {
      type: result.mimeType,
      lastModified: Date.now()
    });

    let testBitmap = null;
    try {
      testBitmap = await createImageBitmap(file);
    } catch (decodeErr) {
      console.error('Failed to decode stamp image:', decodeErr);
      if (window.viewerAPI.reportStampError) {
        window.viewerAPI.reportStampError({
          fileName: result.name,
          error: decodeErr.message || String(decodeErr)
        });
      }
      return;
    } finally {
      if (testBitmap) {
        testBitmap.close();
      }
    }

    eventBus.dispatch('switchannotationeditorparams', {
      type: pdfjsLib.AnnotationEditorParamsType.CREATE,
      value: { bitmapFile: file }
    });
    success = true;
    changedSinceLastRecoveryWrite = true;
    setTabUnsavedChanges(true, 'image stamp created');
  } catch (err) {
    console.error('Error in triggerStampImagePicker:', err);
    if (window.viewerAPI.reportStampError) {
      window.viewerAPI.reportStampError({
        fileName: 'stamp',
        error: err.message || String(err)
      });
    }
  } finally {
    if (!success) {
      resetToNormalMode();
    }
  }
}

function triggerSignatureCreate() {
  eventBus.dispatch('switchannotationeditorparams', {
    type: pdfjsLib.AnnotationEditorParamsType.CREATE,
    value: {}
  });
}

function handleModeButtonClick(targetMode) {
  const nextMode = (currentAnnotationMode === targetMode)
    ? pdfjsLib.AnnotationEditorType.NONE
    : targetMode;

  shouldPromptStampPicker = (targetMode === pdfjsLib.AnnotationEditorType.STAMP && nextMode === pdfjsLib.AnnotationEditorType.STAMP);
  shouldPromptSignatureDialog = (targetMode === pdfjsLib.AnnotationEditorType.SIGNATURE && nextMode === pdfjsLib.AnnotationEditorType.SIGNATURE);

  if (window.viewerAPI && window.viewerAPI.setAnnotationMode) {
    window.viewerAPI.setAnnotationMode(nextMode);
  } else {
    applyAnnotationMode(nextMode);
  }
}

function applyAnnotationMode(mode) {
  try {
    pdfViewer.annotationEditorMode = { mode };
    updateModeButtonsUI(mode);
    if (mode === pdfjsLib.AnnotationEditorType.STAMP && shouldPromptStampPicker) {
      shouldPromptStampPicker = false;
      triggerStampImagePicker();
    } else if (mode === pdfjsLib.AnnotationEditorType.SIGNATURE && shouldPromptSignatureDialog) {
      shouldPromptSignatureDialog = false;
      requestAnimationFrame(() => {
        setTimeout(() => {
          if (currentAnnotationMode === pdfjsLib.AnnotationEditorType.SIGNATURE) {
            triggerSignatureCreate();
          }
        }, 0);
      });
    }
  } catch (err) {
    console.error('Error applying annotationEditorMode:', err);
  }
}

function applyDefaultAnnotationParams() {
  if (!pdfjsLib || !pdfjsLib.AnnotationEditorParamsType) return;
  const P = pdfjsLib.AnnotationEditorParamsType;
  if (paramHighlightColor) {
    eventBus.dispatch('switchannotationeditorparams', { type: P.HIGHLIGHT_COLOR, value: paramHighlightColor.value });
  }
  if (paramFreeTextColor) {
    eventBus.dispatch('switchannotationeditorparams', { type: P.FREETEXT_COLOR, value: paramFreeTextColor.value });
  }
  if (paramFreeTextSize) {
    const val = Number(paramFreeTextSize.value);
    if (!isNaN(val) && val > 0) {
      eventBus.dispatch('switchannotationeditorparams', { type: P.FREETEXT_SIZE, value: val });
    }
  }
  if (paramInkColor) {
    eventBus.dispatch('switchannotationeditorparams', { type: P.INK_COLOR, value: paramInkColor.value });
  }
  if (paramInkThickness) {
    const val = Number(paramInkThickness.value);
    if (!isNaN(val) && val > 0) {
      eventBus.dispatch('switchannotationeditorparams', { type: P.INK_THICKNESS, value: val });
    }
  }
}

function initAnnotationParamsUI() {
  if (paramHighlightColor) {
    paramHighlightColor.addEventListener('input', () => {
      eventBus.dispatch('switchannotationeditorparams', {
        type: pdfjsLib.AnnotationEditorParamsType.HIGHLIGHT_COLOR,
        value: paramHighlightColor.value
      });
    });
  }
  if (paramFreeTextColor) {
    paramFreeTextColor.addEventListener('input', () => {
      eventBus.dispatch('switchannotationeditorparams', {
        type: pdfjsLib.AnnotationEditorParamsType.FREETEXT_COLOR,
        value: paramFreeTextColor.value
      });
    });
  }
  if (paramFreeTextSize) {
    paramFreeTextSize.addEventListener('input', () => {
      const val = Number(paramFreeTextSize.value);
      if (!isNaN(val) && val > 0) {
        eventBus.dispatch('switchannotationeditorparams', {
          type: pdfjsLib.AnnotationEditorParamsType.FREETEXT_SIZE,
          value: val
        });
      }
    });
  }
  if (paramInkColor) {
    paramInkColor.addEventListener('input', () => {
      eventBus.dispatch('switchannotationeditorparams', {
        type: pdfjsLib.AnnotationEditorParamsType.INK_COLOR,
        value: paramInkColor.value
      });
    });
  }
  if (paramInkThickness) {
    paramInkThickness.addEventListener('input', () => {
      const val = Number(paramInkThickness.value);
      if (!isNaN(val) && val > 0) {
        eventBus.dispatch('switchannotationeditorparams', {
          type: pdfjsLib.AnnotationEditorParamsType.INK_THICKNESS,
          value: val
        });
      }
    });
  }

  eventBus.on('annotationeditorparamschanged', ({ details }) => {
    if (!details || !Array.isArray(details)) return;
    for (const [type, value] of details) {
      if (type === pdfjsLib.AnnotationEditorParamsType.HIGHLIGHT_COLOR && paramHighlightColor) {
        paramHighlightColor.value = value;
      } else if (type === pdfjsLib.AnnotationEditorParamsType.FREETEXT_COLOR && paramFreeTextColor) {
        paramFreeTextColor.value = value;
      } else if (type === pdfjsLib.AnnotationEditorParamsType.FREETEXT_SIZE && paramFreeTextSize) {
        paramFreeTextSize.value = value;
      } else if (type === pdfjsLib.AnnotationEditorParamsType.INK_COLOR && paramInkColor) {
        paramInkColor.value = value;
      } else if (type === pdfjsLib.AnnotationEditorParamsType.INK_THICKNESS && paramInkThickness) {
        paramInkThickness.value = value;
      }
    }
  });
}

async function commitAnnotations() {
  const activeEl = document.activeElement;
  if (activeEl && activeEl !== document.body && activeEl.closest && activeEl.closest('.annotationLayer')) {
    if (typeof activeEl.blur === 'function') {
      activeEl.blur();
    }
  }
  if (pdfViewer && pdfjsLib && pdfjsLib.AnnotationEditorType) {
    try {
      pdfViewer.annotationEditorMode = { mode: pdfjsLib.AnnotationEditorType.NONE };
      updateModeButtonsUI(pdfjsLib.AnnotationEditorType.NONE);
    } catch (err) {
      console.error('Error leaving annotation editor mode:', err);
    }
    await new Promise((resolve) => {
      requestAnimationFrame(() => {
        setTimeout(resolve, 0);
      });
    });
  }
}

async function commitAndSaveDocument() {
  if (!currentDoc) {
    return null;
  }
  const prevMode = currentAnnotationMode;
  try {
    await commitAnnotations();
    const bytes = await currentDoc.saveDocument();
    return bytes;
  } finally {
    if (pdfViewer && pdfjsLib && pdfjsLib.AnnotationEditorType) {
      try {
        pdfViewer.annotationEditorMode = { mode: prevMode };
        updateModeButtonsUI(prevMode);
      } catch (err) {
        console.error('Error restoring annotation mode after save:', err);
        try {
          pdfViewer.annotationEditorMode = { mode: pdfjsLib.AnnotationEditorType.NONE };
        } catch (_) {}
        updateModeButtonsUI(pdfjsLib.AnnotationEditorType.NONE);
      }
    }
  }
}

if (undoBtn) {
  undoBtn.addEventListener('click', () => {
    if (window.viewerAPI && window.viewerAPI.undo) {
      window.viewerAPI.undo();
    } else if (currentUIManager) {
      currentUIManager.undo();
    }
  });
}

if (redoBtn) {
  redoBtn.addEventListener('click', () => {
    if (window.viewerAPI && window.viewerAPI.redo) {
      window.viewerAPI.redo();
    } else if (currentUIManager) {
      currentUIManager.redo();
    }
  });
}

if (modeHighlightBtn) modeHighlightBtn.addEventListener('click', () => handleModeButtonClick(pdfjsLib.AnnotationEditorType.HIGHLIGHT));
if (modeFreeTextBtn) modeFreeTextBtn.addEventListener('click', () => handleModeButtonClick(pdfjsLib.AnnotationEditorType.FREETEXT));
if (modeInkBtn) modeInkBtn.addEventListener('click', () => handleModeButtonClick(pdfjsLib.AnnotationEditorType.INK));
if (modeStampBtn) modeStampBtn.addEventListener('click', () => handleModeButtonClick(pdfjsLib.AnnotationEditorType.STAMP));
if (modeSignatureBtn) modeSignatureBtn.addEventListener('click', () => handleModeButtonClick(pdfjsLib.AnnotationEditorType.SIGNATURE));

eventBus.on('annotationeditormodechanged', ({ mode }) => {
  updateModeButtonsUI(mode);
});

eventBus.on('editingstateschanged', ({ details }) => {
  if (!details) return;
  if (details.hasSomethingToUndo) {
    changedSinceLastRecoveryWrite = true;
    setTabUnsavedChanges(true, 'editingstateschanged (undo available)');
  }
  if (typeof details.hasSomethingToUndo === 'boolean' && undoBtn) {
    undoBtn.disabled = !details.hasSomethingToUndo;
  }
  if (typeof details.hasSomethingToRedo === 'boolean' && redoBtn) {
    redoBtn.disabled = !details.hasSomethingToRedo;
  }
});

// Route keyboard shortcuts to commands when not typing in text input
window.addEventListener('keydown', (e) => {
  const isZ = e.key === 'z' || e.key === 'Z';
  const isY = e.key === 'y' || e.key === 'Y';
  if (!e.ctrlKey && !e.metaKey) return;

  if (isZ || isY) {
    const el = document.activeElement;
    const isTextInput = (el instanceof HTMLInputElement && (el.type === 'text' || el.type === 'number')) ||
                        el instanceof HTMLTextAreaElement ||
                        el?.isContentEditable;
    if (isTextInput) {
      // Normal text-field undo/redo inside input or editable text box
      return;
    }

    e.preventDefault();
    if (isY || (isZ && e.shiftKey)) {
      if (window.viewerAPI && window.viewerAPI.redo) {
        window.viewerAPI.redo();
      } else if (currentUIManager) {
        currentUIManager.redo();
      }
    } else if (isZ) {
      if (window.viewerAPI && window.viewerAPI.undo) {
        window.viewerAPI.undo();
      } else if (currentUIManager) {
        currentUIManager.undo();
      }
    }
  }
});

// Expose PDFViewerApplication for compatibility
window.PDFViewerApplication = {
  pdfDocument: null,
  pdfViewer,
  eventBus,
  linkService,
  findController,
  uiManager: null,

  async saveDocument() {
    if (!this.pdfDocument) throw new Error('No PDF document loaded.');
    return await commitAndSaveDocument();
  }
};

eventBus.on('annotationeditoruimanager', ({ uiManager }) => {
  currentUIManager = uiManager;
  window.PDFViewerApplication.uiManager = uiManager;
});

initAnnotationParamsUI();

eventBus.on('pagesinit', () => {
  pdfViewer.currentScaleValue = 'page-width';
  numPages.textContent = pdfViewer.pagesCount;
  pageNumber.max = pdfViewer.pagesCount;
  try {
    pdfViewer.annotationEditorMode = { mode: currentAnnotationMode };
    applyDefaultAnnotationParams();
  } catch (e) {
    console.error('Error setting annotationEditorMode:', e);
  }
});

eventBus.on('pagechanging', (evt) => {
  pageNumber.value = evt.pageNumber;
  updateActiveThumbnail(evt.pageNumber);
});

// Sidebar Toggle & Tabs
sidebarToggle.addEventListener('click', () => {
  const isHidden = sidebar.classList.toggle('hidden');
  mainView.classList.toggle('sidebar-open', !isHidden);
  sidebarToggle.classList.toggle('active', !isHidden);
  if (!isHidden) {
    renderVisibleThumbnails();
  }
});

tabThumbnailsBtn.addEventListener('click', () => {
  tabThumbnailsBtn.classList.add('active');
  tabOutlineBtn.classList.remove('active');
  thumbnailView.style.display = 'flex';
  outlineView.style.display = 'none';
  renderVisibleThumbnails();
});

tabOutlineBtn.addEventListener('click', () => {
  tabOutlineBtn.classList.add('active');
  tabThumbnailsBtn.classList.remove('active');
  outlineView.style.display = 'block';
  thumbnailView.style.display = 'none';
});

// Page Navigation
pagePrev.addEventListener('click', () => {
  if (pdfViewer.currentPageNumber > 1) {
    pdfViewer.currentPageNumber--;
  }
});

pageNext.addEventListener('click', () => {
  if (pdfViewer.currentPageNumber < pdfViewer.pagesCount) {
    pdfViewer.currentPageNumber++;
  }
});

pageNumber.addEventListener('change', () => {
  const val = parseInt(pageNumber.value, 10);
  if (val >= 1 && val <= pdfViewer.pagesCount) {
    pdfViewer.currentPageNumber = val;
  } else {
    pageNumber.value = pdfViewer.currentPageNumber;
  }
});

// Zoom Controls
zoomIn.addEventListener('click', () => {
  pdfViewer.currentScale = Math.min(10.0, (pdfViewer.currentScale || 1.0) * 1.15);
  scaleSelect.value = 'custom';
});

zoomOut.addEventListener('click', () => {
  pdfViewer.currentScale = Math.max(0.25, (pdfViewer.currentScale || 1.0) / 1.15);
  scaleSelect.value = 'custom';
});

scaleSelect.addEventListener('change', () => {
  if (scaleSelect.value !== 'custom') {
    pdfViewer.currentScaleValue = scaleSelect.value;
  }
});

// Ctrl + Scroll Zoom
container.addEventListener('wheel', (e) => {
  if (e.ctrlKey) {
    e.preventDefault();
    if (e.deltaY < 0) {
      pdfViewer.currentScale = Math.min(10.0, (pdfViewer.currentScale || 1.0) * 1.1);
    } else if (e.deltaY > 0) {
      pdfViewer.currentScale = Math.max(0.25, (pdfViewer.currentScale || 1.0) / 1.1);
    }
    scaleSelect.value = 'custom';
  }
}, { passive: false });

// Find Bar
function openFindBar() {
  findBar.classList.remove('hidden');
  findInput.focus();
  findInput.select();
}

function closeFindBar() {
  findBar.classList.add('hidden');
  eventBus.dispatch('findbarclose', { source: window });
}

findToggle.addEventListener('click', () => {
  if (findBar.classList.contains('hidden')) {
    openFindBar();
  } else {
    closeFindBar();
  }
});

findClose.addEventListener('click', closeFindBar);

function executeFind(type, findPrevious = false) {
  const query = findInput.value;
  if (!query) {
    findMsg.textContent = '';
    return;
  }
  eventBus.dispatch('find', {
    source: window,
    type,
    query,
    phraseSearch: true,
    caseSensitive: false,
    entireWord: false,
    highlightAll: findHighlightAll.checked,
    findPrevious
  });
}

findInput.addEventListener('input', () => {
  executeFind('');
});

findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    executeFind('again', e.shiftKey);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeFindBar();
  }
});

findNext.addEventListener('click', () => executeFind('again', false));
findPrev.addEventListener('click', () => executeFind('again', true));

findHighlightAll.addEventListener('change', () => {
  eventBus.dispatch('findhighlightallchange', {
    source: window,
    highlightAll: findHighlightAll.checked
  });
});

eventBus.on('updatefindmatchescount', ({ matchesCount }) => {
  if (matchesCount && matchesCount.total > 0) {
    findMsg.textContent = `${matchesCount.current} of ${matchesCount.total}`;
  } else {
    findMsg.textContent = '0 of 0';
  }
});

eventBus.on('updatefindcontrolstate', ({ state }) => {
  if (state === pdfjsViewer.FindState.NOT_FOUND) {
    findMsg.textContent = 'Phrase not found';
  }
});

// Keyboard shortcuts inside viewer
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    openFindBar();
  }
});

// Outline and Thumbnails Rendering
async function loadOutline(doc) {
  outlineView.innerHTML = '';
  try {
    const outline = await doc.getOutline();
    if (!outline || outline.length === 0) {
      outlineView.innerHTML = '<div style="padding: 10px; color: var(--text-color); opacity: 0.7;">No outline / bookmarks in document.</div>';
      return;
    }

    function appendOutlineNodes(items, parentEl) {
      for (const item of items) {
        const node = document.createElement('div');
        node.className = 'outline-node';

        const row = document.createElement('div');
        row.className = 'outline-item-row';

        const hasChildren = Array.isArray(item.items) && item.items.length > 0;
        let childContainer = null;
        let toggleBtn = null;

        if (hasChildren) {
          toggleBtn = document.createElement('span');
          toggleBtn.className = 'outline-toggle';
          toggleBtn.textContent = '▼';
          toggleBtn.title = 'Expand / Collapse';
          row.appendChild(toggleBtn);
        } else {
          const placeholder = document.createElement('span');
          placeholder.className = 'outline-toggle-placeholder';
          row.appendChild(placeholder);
        }

        const link = document.createElement('a');
        link.className = 'outline-item';
        link.textContent = item.title;
        link.title = item.title;
        if (item.bold) link.style.fontWeight = 'bold';
        if (item.italic) link.style.fontStyle = 'italic';
        if (item.color) {
          link.style.color = `rgb(${item.color[0]}, ${item.color[1]}, ${item.color[2]})`;
        }

        const toggleExpansion = () => {
          if (!childContainer || !toggleBtn) return;
          const isCollapsed = childContainer.classList.toggle('hidden');
          toggleBtn.textContent = isCollapsed ? '▶' : '▼';
        };

        if (item.dest) {
          link.href = '#';
          link.addEventListener('click', (e) => {
            e.preventDefault();
            linkService.goToDestination(item.dest);
          });
        } else if (item.url) {
          link.href = item.url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        } else {
          link.classList.add('no-dest');
          if (hasChildren) {
            link.style.cursor = 'pointer';
            link.addEventListener('click', (e) => {
              e.preventDefault();
              toggleExpansion();
            });
          }
        }

        row.appendChild(link);
        node.appendChild(row);

        if (hasChildren) {
          toggleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleExpansion();
          });

          childContainer = document.createElement('div');
          childContainer.className = 'outline-children';
          appendOutlineNodes(item.items, childContainer);

          if (typeof item.count === 'number' && item.count < 0) {
            childContainer.classList.add('hidden');
            toggleBtn.textContent = '▶';
          }

          node.appendChild(childContainer);
        }

        parentEl.appendChild(node);
      }
    }
    appendOutlineNodes(outline, outlineView);
  } catch (err) {
    console.error('Error loading outline:', err);
  }
}

// Lazy Thumbnail Rendering
const renderedThumbnails = new Set();
const renderingThumbnails = new Set();
const thumbnailQueue = [];
let isProcessingThumbnailQueue = false;
let thumbnailObserver = null;

function cleanupThumbnails() {
  if (thumbnailObserver) {
    thumbnailObserver.disconnect();
    thumbnailObserver = null;
  }
  thumbnailQueue.length = 0;
  renderedThumbnails.clear();
  renderingThumbnails.clear();
  isProcessingThumbnailQueue = false;
}

function enqueueThumbnailRender(pageNum, itemEl) {
  if (renderedThumbnails.has(pageNum) || renderingThumbnails.has(pageNum)) {
    return;
  }
  thumbnailQueue.push({ pageNum, itemEl });
  processThumbnailQueue();
}

async function processThumbnailQueue() {
  if (isProcessingThumbnailQueue || thumbnailQueue.length === 0) {
    return;
  }
  isProcessingThumbnailQueue = true;

  while (thumbnailQueue.length > 0) {
    const task = thumbnailQueue.shift();
    const { pageNum, itemEl } = task;
    if (!currentDoc || renderedThumbnails.has(pageNum)) {
      continue;
    }

    renderingThumbnails.add(pageNum);
    try {
      const page = await currentDoc.getPage(pageNum);
      if (!currentDoc) break;
      const canvas = itemEl.querySelector('canvas');
      if (canvas) {
        const viewport = page.getViewport({ scale: 0.15 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport }).promise;
        renderedThumbnails.add(pageNum);
        if (thumbnailObserver) {
          thumbnailObserver.unobserve(itemEl);
        }
      }
    } catch (e) {
      console.error(`Thumbnail render error for page ${pageNum}:`, e);
    } finally {
      renderingThumbnails.delete(pageNum);
    }
  }

  isProcessingThumbnailQueue = false;
}

function renderVisibleThumbnails() {
  if (!currentDoc || sidebar.classList.contains('hidden') || thumbnailView.style.display === 'none') {
    return;
  }
  const sidebarContentEl = document.getElementById('sidebarContent');
  if (!sidebarContentEl) return;
  const containerRect = sidebarContentEl.getBoundingClientRect();
  if (containerRect.height === 0) return;

  const items = thumbnailView.querySelectorAll('.thumbnail-item');
  for (const item of items) {
    const pageNum = parseInt(item.dataset.page, 10);
    if (renderedThumbnails.has(pageNum) || renderingThumbnails.has(pageNum)) continue;
    const rect = item.getBoundingClientRect();
    if (rect.bottom >= containerRect.top - 300 && rect.top <= containerRect.bottom + 300) {
      enqueueThumbnailRender(pageNum, item);
    }
  }
}

function initThumbnails(numPagesTotal) {
  cleanupThumbnails();
  thumbnailView.innerHTML = '';

  const sidebarContentEl = document.getElementById('sidebarContent');
  thumbnailObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        const pageNum = parseInt(entry.target.dataset.page, 10);
        if (!renderedThumbnails.has(pageNum) && !renderingThumbnails.has(pageNum)) {
          enqueueThumbnailRender(pageNum, entry.target);
        }
      }
    }
  }, {
    root: sidebarContentEl,
    rootMargin: '300px 0px'
  });

  for (let i = 1; i <= numPagesTotal; i++) {
    const item = document.createElement('div');
    item.className = 'thumbnail-item' + (i === 1 ? ' selected' : '');
    item.dataset.page = i;

    const canvas = document.createElement('canvas');
    canvas.className = 'thumbnail-canvas';
    canvas.width = 80;
    canvas.height = 110;
    item.appendChild(canvas);

    const label = document.createElement('span');
    label.className = 'thumbnail-label';
    label.textContent = String(i);
    item.appendChild(label);

    item.addEventListener('click', () => {
      pdfViewer.scrollPageIntoView({ pageNumber: i });
    });

    thumbnailView.appendChild(item);
    thumbnailObserver.observe(item);
  }
}

function updateActiveThumbnail(activePage) {
  const items = thumbnailView.querySelectorAll('.thumbnail-item');
  items.forEach(el => {
    if (parseInt(el.dataset.page, 10) === activePage) {
      el.classList.add('selected');
      el.scrollIntoView({ block: 'nearest' });
    } else {
      el.classList.remove('selected');
    }
  });
}

// Track Unsaved Changes (Sticky flag)
let tabHasUnsavedChanges = false;
let changedSinceLastRecoveryWrite = false;

function setTabUnsavedChanges(value, reason) {
  const nextVal = Boolean(value);
  if (tabHasUnsavedChanges !== nextVal) {
    tabHasUnsavedChanges = nextVal;
    if (nextVal) {
      console.log(`[modified] Flag set: ${reason}`);
      if (window.viewerAPI) {
        window.viewerAPI.setModified(true);
      }
    } else {
      console.log(`[modified] Flag cleared: ${reason}`);
      if (window.viewerAPI) {
        window.viewerAPI.setModified(false);
      }
    }
  }
}

function attachModifiedTracking(doc) {
  if (doc && doc.annotationStorage) {
    doc.annotationStorage.onSetModified = () => {
      changedSinceLastRecoveryWrite = true;
      setTabUnsavedChanges(true, 'annotationStorage.onSetModified');
    };
    doc.annotationStorage.onResetModified = () => {
      // Step 2: Ignore onResetModified and any reset caused by autosave, the commit helper, or leaving a mode.
    };
  }
}

// Autosave & Recovery Tracking
let lastUserActivityTime = Date.now();
let lastRecoverySaveTime = 0;
let isRecoverySaveInProgress = false;

function recordUserActivity() {
  lastUserActivityTime = Date.now();
}

window.addEventListener('pointerdown', recordUserActivity, { passive: true });
window.addEventListener('pointermove', recordUserActivity, { passive: true });
window.addEventListener('keydown', recordUserActivity, { passive: true });
window.addEventListener('wheel', recordUserActivity, { passive: true });

function isUserTypingInTextBox() {
  const el = document.activeElement;
  if (!el) return false;
  return (el instanceof HTMLInputElement && (el.type === 'text' || el.type === 'number' || el.type === 'search' || !el.type)) ||
         el instanceof HTMLTextAreaElement ||
         el.isContentEditable ||
         Boolean(el.closest && el.closest('.freeTextEditor, .annotationEditor'));
}

setInterval(async () => {
  if (!currentDoc || isRecoverySaveInProgress || !tabHasUnsavedChanges || !changedSinceLastRecoveryWrite) {
    return;
  }
  const now = Date.now();
  if (now - lastRecoverySaveTime < 30000) {
    return;
  }
  if (now - lastUserActivityTime < 5000) {
    return;
  }
  if (isUserTypingInTextBox()) {
    return;
  }

  isRecoverySaveInProgress = true;
  try {
    const bytes = await commitAndSaveDocument();
    if (bytes && window.viewerAPI && window.viewerAPI.saveRecoveryBytes) {
      const res = await window.viewerAPI.saveRecoveryBytes(bytes);
      if (res && res.success) {
        changedSinceLastRecoveryWrite = false;
        lastRecoverySaveTime = Date.now();
      }
    }
  } catch (err) {
    console.error('Autosave recovery error:', err);
  } finally {
    isRecoverySaveInProgress = false;
  }
}, 1000);

// Load Document Function
async function openDocument(bufferData) {
  if (currentDoc) {
    cleanupThumbnails();
    await currentDoc.destroy();
    currentDoc = null;
  }

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(bufferData),
    enableScripting: false,
    isEvalSupported: false,
    cMapUrl: './node_modules/pdfjs-dist/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: './node_modules/pdfjs-dist/standard_fonts/'
  });

  // Password Prompt Handling
  loadingTask.onPassword = (updatePassword, reason) => {
    passwordOverlay.classList.remove('hidden');
    passwordInput.value = '';
    passwordInput.focus();
    if (reason === 2) {
      passwordError.textContent = 'Invalid password. Please try again.';
    } else {
      passwordError.textContent = '';
    }

    const submit = () => {
      const pwd = passwordInput.value;
      passwordOverlay.classList.add('hidden');
      updatePassword(pwd);
    };

    passwordSubmitBtn.onclick = submit;
    passwordInput.onkeydown = (e) => {
      if (e.key === 'Enter') submit();
      else if (e.key === 'Escape') cancel();
    };

    const cancel = () => {
      passwordOverlay.classList.add('hidden');
      updatePassword(new Error('Password cancelled'));
      if (window.viewerAPI) {
        window.viewerAPI.closeCurrentTab();
      }
    };

    passwordCancelBtn.onclick = cancel;
  };

  const doc = await loadingTask.promise;
  currentDoc = doc;
  window.PDFViewerApplication.pdfDocument = doc;
  if (xfaBanner) {
    xfaBanner.classList.toggle('hidden', !doc.isPureXfa);
  }
  pdfViewer.setDocument(doc);
  linkService.setDocument(doc, null);
  findController.setDocument(doc);

  attachModifiedTracking(doc);
  loadOutline(doc);
  initThumbnails(doc.numPages);

  return doc;
}

// Theme Application
function applyTheme({ darkMode, invertColors, highlightFormFields }) {
  if (darkMode) {
    document.documentElement.classList.add('dark-theme');
  } else {
    document.documentElement.classList.remove('dark-theme');
  }

  if (invertColors) {
    document.documentElement.classList.add('invert-page-colors');
  } else {
    document.documentElement.classList.remove('invert-page-colors');
  }

  document.documentElement.classList.toggle('highlight-form-fields', Boolean(highlightFormFields));
}

function classifyWidgetFieldType(annot) {
  if (annot.fieldType === 'Tx') return 'text';
  if (annot.fieldType === 'Btn') {
    if (annot.checkBox) return 'checkbox';
    if (annot.radioButton) return 'radio';
    return 'button';
  }
  if (annot.fieldType === 'Ch') {
    return annot.combo ? 'dropdown' : 'listbox';
  }
  return annot.fieldType || 'unknown';
}

function isTextEditingElement(el) {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || el.isContentEditable) return true;
  if (el instanceof HTMLInputElement) {
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color'].includes(el.type);
  }
  return false;
}

if (container) {
  const onFormWidgetEdited = (e) => {
    if (e.target && e.target.closest && e.target.closest('.annotationLayer')) {
      changedSinceLastRecoveryWrite = true;
      setTabUnsavedChanges(true, `form field ${e.type}`);
    }
  };
  container.addEventListener('input', onFormWidgetEdited);
  container.addEventListener('change', onFormWidgetEdited);
}

// Wire IPC from Preload
if (window.viewerAPI) {
  window.viewerAPI.onLoadDocument(async (payload) => {
    try {
      if (payload.theme) {
        applyTheme(payload.theme);
      }
      if (payload.hasUnsavedChanges) {
        changedSinceLastRecoveryWrite = true;
        setTabUnsavedChanges(true, 'restored or edited document');
      } else {
        tabHasUnsavedChanges = false;
        changedSinceLastRecoveryWrite = false;
      }
      await openDocument(payload.buffer);
    } catch (err) {
      console.error('Error loading PDF in tab view:', err);
    }
  });

  window.viewerAPI.onRequestSave(async () => {
    if (!currentDoc) {
      return;
    }
    try {
      const bytes = await commitAndSaveDocument();
      if (!bytes) return;
      const res = await window.viewerAPI.savePDFBytes(bytes);
      if (res && res.success) {
        currentDoc.annotationStorage.resetModified();
        changedSinceLastRecoveryWrite = false;
        setTabUnsavedChanges(false, 'Save As completed successfully');
      }
    } catch (err) {
      console.error('Error saving PDF in tab:', err);
    }
  });

  window.viewerAPI.onThemeUpdated((theme) => {
    applyTheme(theme);
  });

  if (window.viewerAPI.onSetAnnotationMode) {
    window.viewerAPI.onSetAnnotationMode((mode) => {
      applyAnnotationMode(mode);
    });
  }

  if (window.viewerAPI.onRequestCommit) {
    window.viewerAPI.onRequestCommit(async () => {
      await commitAnnotations();
    });
  }

  if (window.viewerAPI.onUndo) {
    window.viewerAPI.onUndo(() => {
      if (isTextEditingElement(document.activeElement)) {
        document.execCommand('undo');
        return;
      }
      if (currentUIManager) {
        changedSinceLastRecoveryWrite = true;
        setTabUnsavedChanges(true, 'undo action');
        currentUIManager.undo();
      }
    });
  }

  if (window.viewerAPI.onRedo) {
    window.viewerAPI.onRedo(() => {
      if (isTextEditingElement(document.activeElement)) {
        document.execCommand('redo');
        return;
      }
      if (currentUIManager) {
        changedSinceLastRecoveryWrite = true;
        setTabUnsavedChanges(true, 'redo action');
        currentUIManager.redo();
      }
    });
  }

  if (window.viewerAPI.onRequestBytes) {
    window.viewerAPI.onRequestBytes(async () => {
      if (!currentDoc) {
        throw new Error('No document loaded.');
      }
      return await commitAndSaveDocument();
    });
  }

  const pageOpsOverlay = document.getElementById('pageOpsOverlay');
  const pageOpsTitle = document.getElementById('pageOpsTitle');
  const pageOpsTotal = document.getElementById('pageOpsTotal');
  const pageOpsSplitModeGroup = document.getElementById('pageOpsSplitModeGroup');
  const pageOpsSplitMode = document.getElementById('pageOpsSplitMode');
  const pageOpsSplitEveryGroup = document.getElementById('pageOpsSplitEveryGroup');
  const pageOpsSplitEvery = document.getElementById('pageOpsSplitEvery');
  const pageOpsRangeGroup = document.getElementById('pageOpsRangeGroup');
  const pageOpsRangeLabel = document.getElementById('pageOpsRangeLabel');
  const pageOpsRangeInput = document.getElementById('pageOpsRangeInput');
  const pageOpsRotateGroup = document.getElementById('pageOpsRotateGroup');
  const pageOpsRotateSelect = document.getElementById('pageOpsRotateSelect');
  const pageOpsMoveToGroup = document.getElementById('pageOpsMoveToGroup');
  const pageOpsMoveToInput = document.getElementById('pageOpsMoveToInput');
  const pageOpsError = document.getElementById('pageOpsError');
  const pageOpsCancelBtn = document.getElementById('pageOpsCancelBtn');
  const pageOpsSubmitBtn = document.getElementById('pageOpsSubmitBtn');

  const mergeOpsOverlay = document.getElementById('mergeOpsOverlay');
  const mergeFileList = document.getElementById('mergeFileList');
  const mergeFileError = document.getElementById('mergeFileError');
  const mergeAddFilesBtn = document.getElementById('mergeAddFilesBtn');
  const mergeAddCurrentBtn = document.getElementById('mergeAddCurrentBtn');
  const mergeRemoveBtn = document.getElementById('mergeRemoveBtn');
  const mergeMoveUpBtn = document.getElementById('mergeMoveUpBtn');
  const mergeMoveDownBtn = document.getElementById('mergeMoveDownBtn');
  const mergeCancelBtn = document.getElementById('mergeCancelBtn');
  const mergeSubmitBtn = document.getElementById('mergeSubmitBtn');

  let activePageOp = null;
  let mergeItems = [];
  let selectedMergeIndex = -1;
  const MAX_MERGE_FILES = 20;
  const MAX_MERGE_BYTES = 300 * 1024 * 1024;

  function syncSplitModalFields() {
    if (activePageOp !== 'split') {
      pageOpsSplitModeGroup.classList.add('hidden');
      pageOpsSplitEveryGroup.classList.add('hidden');
      pageOpsRangeGroup.classList.remove('hidden');
      pageOpsRangeLabel.textContent = 'Pages (e.g. 1-3, 5, 8-10):';
      return;
    }
    pageOpsSplitModeGroup.classList.remove('hidden');
    if (pageOpsSplitMode.value === 'every') {
      pageOpsSplitEveryGroup.classList.remove('hidden');
      pageOpsRangeGroup.classList.add('hidden');
    } else {
      pageOpsSplitEveryGroup.classList.add('hidden');
      pageOpsRangeGroup.classList.remove('hidden');
      pageOpsRangeLabel.textContent = 'Ranges (e.g. 1-3; 4-6):';
    }
  }

  function closePageOpsModal() {
    activePageOp = null;
    if (pageOpsOverlay) {
      pageOpsOverlay.classList.add('hidden');
    }
  }

  function openPageOpsModal(op) {
    if (!currentDoc || !pageOpsOverlay) return;
    if (op === 'merge') {
      openMergeModal();
      return;
    }
    activePageOp = op;
    const titles = {
      extract: 'Extract Pages',
      delete: 'Delete Pages',
      rotate: 'Rotate Pages',
      move: 'Move Pages',
      split: 'Split Document'
    };
    pageOpsTitle.textContent = titles[op] || 'Page Operation';
    pageOpsTotal.textContent = String(currentDoc.numPages);
    pageOpsError.textContent = '';
    pageOpsRangeInput.value = '';
    pageOpsSplitEvery.value = '2';
    pageOpsSplitMode.value = 'every';
    pageOpsRotateSelect.value = '90';
    pageOpsMoveToInput.value = '1';
    pageOpsMoveToInput.max = String(currentDoc.numPages + 1);
    pageOpsRotateGroup.classList.toggle('hidden', op !== 'rotate');
    pageOpsMoveToGroup.classList.toggle('hidden', op !== 'move');
    syncSplitModalFields();
    pageOpsOverlay.classList.remove('hidden');
    if (op === 'split' && pageOpsSplitMode.value === 'every') {
      pageOpsSplitEvery.focus();
    } else {
      pageOpsRangeInput.focus();
    }
  }

  async function submitPageOpsModal() {
    if (!activePageOp || !window.viewerAPI.executePageOp) return;
    pageOpsError.textContent = '';
    pageOpsSubmitBtn.disabled = true;
    try {
      let payload;
      if (activePageOp === 'split') {
        if (pageOpsSplitMode.value === 'every') {
          payload = { op: 'split', spec: { mode: 'every', every: Number(pageOpsSplitEvery.value) } };
        } else {
          payload = { op: 'split', spec: { mode: 'ranges', ranges: pageOpsRangeInput.value } };
        }
      } else if (activePageOp === 'rotate') {
        payload = { op: 'rotate', range: pageOpsRangeInput.value, degrees: Number(pageOpsRotateSelect.value) };
      } else if (activePageOp === 'move') {
        const toPos = Number(pageOpsMoveToInput.value);
        if (!Number.isInteger(toPos) || toPos < 1 || toPos > currentDoc.numPages + 1) {
          pageOpsError.textContent = `"Move before page" must be between 1 and ${currentDoc.numPages + 1}.`;
          return;
        }
        payload = { op: 'move', range: pageOpsRangeInput.value, toPosition: toPos };
      } else {
        payload = { op: activePageOp, range: pageOpsRangeInput.value };
      }

      const res = await window.viewerAPI.executePageOp(payload);
      if (res && res.validationError) {
        pageOpsError.textContent = res.validationError;
        return;
      }
      closePageOpsModal();
    } catch (err) {
      pageOpsError.textContent = err.message || String(err);
    } finally {
      pageOpsSubmitBtn.disabled = false;
    }
  }

  if (pageOpsSplitMode) {
    pageOpsSplitMode.addEventListener('change', syncSplitModalFields);
  }
  if (pageOpsCancelBtn) {
    pageOpsCancelBtn.addEventListener('click', closePageOpsModal);
  }
  if (pageOpsSubmitBtn) {
    pageOpsSubmitBtn.addEventListener('click', submitPageOpsModal);
  }
  if (pageOpsOverlay) {
    pageOpsOverlay.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePageOpsModal();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        submitPageOpsModal();
      }
    });
  }

  if (window.viewerAPI.onOpenPageOpsModal) {
    window.viewerAPI.onOpenPageOpsModal((op) => {
      openPageOpsModal(op);
    });
  }

  function renderMergeList() {
    if (!mergeFileList) return;
    mergeFileList.innerHTML = '';
    if (mergeItems.length === 0) {
      const empty = document.createElement('div');
      empty.style.padding = '8px';
      empty.style.fontSize = '12px';
      empty.style.opacity = '0.7';
      empty.textContent = 'No files added yet.';
      mergeFileList.appendChild(empty);
    } else {
      mergeItems.forEach((item, idx) => {
        const row = document.createElement('div');
        row.className = 'merge-file-item' + (idx === selectedMergeIndex ? ' selected' : '');
        const nameSpan = document.createElement('span');
        nameSpan.textContent = item.name;
        nameSpan.style.overflow = 'hidden';
        nameSpan.style.textOverflow = 'ellipsis';
        nameSpan.style.whiteSpace = 'nowrap';
        const pagesSpan = document.createElement('span');
        pagesSpan.className = 'merge-file-pages';
        pagesSpan.textContent = `${item.pageCount} page${item.pageCount === 1 ? '' : 's'}`;
        row.appendChild(nameSpan);
        row.appendChild(pagesSpan);
        row.addEventListener('click', () => {
          selectedMergeIndex = idx;
          renderMergeList();
        });
        mergeFileList.appendChild(row);
      });
    }
    mergeRemoveBtn.disabled = selectedMergeIndex < 0 || selectedMergeIndex >= mergeItems.length;
    mergeMoveUpBtn.disabled = selectedMergeIndex <= 0;
    mergeMoveDownBtn.disabled = selectedMergeIndex < 0 || selectedMergeIndex >= mergeItems.length - 1;
    mergeSubmitBtn.disabled = mergeItems.length < 2;
  }

  function appendMergeCandidates(candidates) {
    const errors = [];
    let totalBytes = mergeItems.reduce((sum, it) => sum + it.sizeBytes, 0);
    for (const file of candidates) {
      if (file.error) {
        errors.push(file.error);
        continue;
      }
      if (mergeItems.length >= MAX_MERGE_FILES) {
        errors.push(`Maximum of ${MAX_MERGE_FILES} files reached; "${file.name}" was left out.`);
        continue;
      }
      if (totalBytes + file.sizeBytes > MAX_MERGE_BYTES) {
        errors.push(`300 MB total limit exceeded; "${file.name}" was left out.`);
        continue;
      }
      mergeItems.push(file);
      totalBytes += file.sizeBytes;
      selectedMergeIndex = mergeItems.length - 1;
    }
    if (errors.length > 0) {
      mergeFileError.textContent = errors.join(' ');
    }
    renderMergeList();
  }

  function openMergeModal() {
    if (!mergeOpsOverlay) return;
    mergeItems = [];
    selectedMergeIndex = -1;
    mergeFileError.textContent = '';
    renderMergeList();
    mergeOpsOverlay.classList.remove('hidden');
    mergeAddFilesBtn.focus();
  }

  function closeMergeModal() {
    if (mergeOpsOverlay) {
      mergeOpsOverlay.classList.add('hidden');
    }
    mergeItems = [];
    selectedMergeIndex = -1;
  }

  if (mergeAddFilesBtn) {
    mergeAddFilesBtn.addEventListener('click', async () => {
      mergeFileError.textContent = '';
      const res = await window.viewerAPI.executePageOp({ op: 'merge-add-files' });
      if (res && Array.isArray(res.files)) {
        appendMergeCandidates(res.files);
      }
    });
  }

  if (mergeAddCurrentBtn) {
    mergeAddCurrentBtn.addEventListener('click', async () => {
      mergeFileError.textContent = '';
      const res = await window.viewerAPI.executePageOp({ op: 'merge-add-current' });
      if (res && Array.isArray(res.files)) {
        appendMergeCandidates(res.files);
      }
    });
  }

  if (mergeRemoveBtn) {
    mergeRemoveBtn.addEventListener('click', () => {
      if (selectedMergeIndex < 0 || selectedMergeIndex >= mergeItems.length) return;
      mergeItems.splice(selectedMergeIndex, 1);
      if (selectedMergeIndex >= mergeItems.length) {
        selectedMergeIndex = mergeItems.length - 1;
      }
      mergeFileError.textContent = '';
      renderMergeList();
    });
  }

  if (mergeMoveUpBtn) {
    mergeMoveUpBtn.addEventListener('click', () => {
      if (selectedMergeIndex <= 0) return;
      const tmp = mergeItems[selectedMergeIndex - 1];
      mergeItems[selectedMergeIndex - 1] = mergeItems[selectedMergeIndex];
      mergeItems[selectedMergeIndex] = tmp;
      selectedMergeIndex--;
      renderMergeList();
    });
  }

  if (mergeMoveDownBtn) {
    mergeMoveDownBtn.addEventListener('click', () => {
      if (selectedMergeIndex < 0 || selectedMergeIndex >= mergeItems.length - 1) return;
      const tmp = mergeItems[selectedMergeIndex + 1];
      mergeItems[selectedMergeIndex + 1] = mergeItems[selectedMergeIndex];
      mergeItems[selectedMergeIndex] = tmp;
      selectedMergeIndex++;
      renderMergeList();
    });
  }

  if (mergeCancelBtn) {
    mergeCancelBtn.addEventListener('click', closeMergeModal);
  }

  if (mergeSubmitBtn) {
    mergeSubmitBtn.addEventListener('click', async () => {
      if (mergeItems.length < 2) {
        mergeFileError.textContent = 'Select at least 2 PDF files to merge.';
        return;
      }
      mergeFileError.textContent = '';
      mergeSubmitBtn.disabled = true;
      try {
        const res = await window.viewerAPI.executePageOp({
          op: 'merge',
          items: mergeItems.map(it => it.bytes)
        });
        if (res && res.validationError) {
          mergeFileError.textContent = res.validationError;
          return;
        }
        closeMergeModal();
      } catch (err) {
        mergeFileError.textContent = err.message || String(err);
      } finally {
        mergeSubmitBtn.disabled = mergeItems.length < 2;
      }
    });
  }

  if (mergeOpsOverlay) {
    mergeOpsOverlay.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMergeModal();
      }
    });
  }

  if (window.viewerAPI.onListFormFields) {
    window.viewerAPI.onListFormFields(async () => {
      if (!currentDoc) {
        return { success: false, error: 'No document loaded.' };
      }
      const fields = [];
      for (let pageNum = 1; pageNum <= currentDoc.numPages; pageNum++) {
        const page = await currentDoc.getPage(pageNum);
        const annots = await page.getAnnotations({ intent: 'display' });
        for (const a of annots) {
          if (a.subtype !== 'Widget') continue;
          const type = classifyWidgetFieldType(a);
          const stored = currentDoc.annotationStorage.has(a.id)
            ? currentDoc.annotationStorage.getRawValue(a.id)
            : null;
          let value = stored && stored.value !== undefined ? stored.value : (a.fieldValue ?? '');
          if (type === 'checkbox' && typeof value !== 'boolean') {
            value = Boolean(value && value !== 'Off');
          }
          fields.push({
            id: a.id,
            name: a.fieldName || a.id,
            type,
            page: pageNum,
            value,
            readOnly: Boolean(a.readOnly)
          });
        }
      }
      return { success: true, fields };
    });
  }

  if (window.viewerAPI.onSetFormField) {
    window.viewerAPI.onSetFormField(async ({ fieldName, value }) => {
      if (!currentDoc) {
        return { success: false, error: 'No document loaded.' };
      }
      const widgets = [];
      for (let pageNum = 1; pageNum <= currentDoc.numPages; pageNum++) {
        const page = await currentDoc.getPage(pageNum);
        const annots = await page.getAnnotations({ intent: 'display' });
        for (const a of annots) {
          if (a.subtype === 'Widget') {
            widgets.push({ page: pageNum, annot: a, type: classifyWidgetFieldType(a) });
          }
        }
      }

      const idMatch = widgets.find(w => w.annot.id === fieldName);
      const nameMatches = idMatch ? [idMatch] : widgets.filter(w => (w.annot.fieldName || w.annot.id) === fieldName);

      if (nameMatches.length === 0) {
        return { success: false, error: `Form field "${fieldName}" not found.` };
      }

      const allRadio = nameMatches.every(w => w.type === 'radio');
      if (nameMatches.length > 1 && !allRadio) {
        return {
          success: false,
          error: `Field name "${fieldName}" is not unique (${nameMatches.length} matches). Please specify the field id instead.`
        };
      }

      const target = nameMatches[0];
      if (target.annot.readOnly || (allRadio && nameMatches.some(w => w.annot.readOnly))) {
        return { success: false, error: `Form field "${fieldName}" is read-only.` };
      }

      if (target.type === 'text') {
        if (typeof value !== 'string') {
          return { success: false, error: `Field "${fieldName}" is a text field and requires a string value.` };
        }
        currentDoc.annotationStorage.setValue(target.annot.id, { value });
      } else if (target.type === 'checkbox') {
        if (typeof value !== 'boolean') {
          return { success: false, error: `Field "${fieldName}" is a checkbox and requires true or false.` };
        }
        currentDoc.annotationStorage.setValue(target.annot.id, { value });
      } else if (target.type === 'dropdown' || target.type === 'listbox') {
        const allowed = (target.annot.options || []).map(o => o.exportValue ?? o.displayValue);
        if (typeof value !== 'string' || !allowed.includes(value)) {
          return { success: false, error: `Invalid option "${value}" for "${fieldName}". Allowed: ${allowed.join(', ')}.` };
        }
        currentDoc.annotationStorage.setValue(target.annot.id, { value });
      } else if (target.type === 'radio') {
        const allowed = nameMatches.map(w => w.annot.buttonValue).filter(v => v !== undefined);
        if (typeof value !== 'string' || !allowed.includes(value)) {
          return { success: false, error: `Invalid option "${value}" for radio "${fieldName}". Allowed: ${allowed.join(', ')}.` };
        }
        for (const w of nameMatches) {
          currentDoc.annotationStorage.setValue(w.annot.id, { value: w.annot.buttonValue === value });
        }
      } else {
        return { success: false, error: `Form field "${fieldName}" (type "${target.type}") cannot be set.` };
      }

      // Sync rendered DOM element if currently mounted
      for (const w of nameMatches) {
        const domEl = document.querySelector(`[data-annotation-id="${CSS.escape(w.annot.id)}"] :is(input, textarea, select)`);
        if (domEl) {
          if (w.type === 'checkbox') domEl.checked = Boolean(value);
          else if (w.type === 'radio') domEl.checked = (w.annot.buttonValue === value);
          else domEl.value = value;
        }
      }

      changedSinceLastRecoveryWrite = true;
      setTabUnsavedChanges(true, 'setFormField');
      return { success: true, id: target.annot.id, name: target.annot.fieldName || target.annot.id, value };
    });
  }

  if (window.viewerAPI.onRequestAiText) {
    window.viewerAPI.onRequestAiText(async (payload) => {
      if (!currentDoc) {
        return { success: false, error: 'No document loaded.' };
      }
      const mode = payload && payload.mode ? payload.mode : 'current-page';
      const totalPages = currentDoc.numPages;
      const currentPage = pdfViewer.currentPageNumber || 1;

      if (mode === 'meta') {
        return { success: true, totalPages, currentPage };
      }
      if (mode === 'selection') {
        const sel = window.getSelection ? window.getSelection().toString() : '';
        return { success: true, totalPages, currentPage, selection: sel };
      }

      const extractPage = async (pageNum) => {
        const page = await currentDoc.getPage(pageNum);
        const tc = await page.getTextContent();
        const text = (tc.items || []).map(it => it.str || '').join(' ').replace(/\s+/g, ' ').trim();
        return { page: pageNum, text };
      };

      if (mode === 'current-page') {
        return { success: true, totalPages, currentPage, pages: [await extractPage(currentPage)] };
      }
      if (mode === 'pages' && Array.isArray(payload.pages)) {
        const pages = [];
        for (const p of payload.pages) {
          if (p >= 1 && p <= totalPages) {
            pages.push(await extractPage(p));
          }
        }
        return { success: true, totalPages, currentPage, pages };
      }
      if (mode === 'all-pages') {
        const pages = [];
        for (let p = 1; p <= totalPages; p++) {
          pages.push(await extractPage(p));
        }
        return { success: true, totalPages, currentPage, pages };
      }
      return { success: false, error: 'Unsupported AI text request mode.' };
    });
  }

  // Redact Mode UI & Render/Burn
  const redactBar = document.getElementById('redactBar');
  const redactStatusText = document.getElementById('redactStatusText');
  const redactApplyBtn = document.getElementById('redactApplyBtn');
  const redactClearBtn = document.getElementById('redactClearBtn');
  const redactExitBtn = document.getElementById('redactExitBtn');

  let redactModeActive = false;
  let redactRegions = []; // { id, page, x, y, w, h }
  let selectedRedactId = null;
  let nextRedactId = 1;
  const MAX_CANVAS_PIXELS = 16000000;
  const MAX_REDACT_PAGES = 100;
  const MAX_REDACT_IMAGE_BYTES = 60 * 1024 * 1024;

  function updateRedactStatus() {
    const pages = new Set(redactRegions.map(r => r.page));
    if (redactStatusText) {
      redactStatusText.textContent =
        `Redact mode: drag on a page to mark areas. ${redactRegions.length} area${redactRegions.length === 1 ? '' : 's'} on ${pages.size} page${pages.size === 1 ? '' : 's'}`;
    }
    if (redactApplyBtn) redactApplyBtn.disabled = redactRegions.length === 0;
    if (redactClearBtn) redactClearBtn.disabled = redactRegions.length === 0;
  }

  function setAnnotationToolbarDisabled(disabled) {
    [undoBtn, redoBtn, modeHighlightBtn, modeFreeTextBtn, modeInkBtn, modeStampBtn, modeSignatureBtn].forEach(btn => {
      if (btn) btn.disabled = disabled;
    });
  }

  function renderRedactOverlays() {
    const pageEls = viewer ? viewer.querySelectorAll('.page[data-page-number]') : [];
    for (const pageEl of pageEls) {
      let layer = pageEl.querySelector('.redact-overlay-layer');
      if (!redactModeActive) {
        if (layer) layer.remove();
        continue;
      }
      const pageNum = Number(pageEl.dataset.pageNumber);
      if (!layer) {
        layer = document.createElement('div');
        layer.className = 'redact-overlay-layer';
        attachRedactLayerEvents(layer, pageNum);
        pageEl.appendChild(layer);
      }
      layer.innerHTML = '';
      const pageMarks = redactRegions.filter(r => r.page === pageNum);
      for (const mark of pageMarks) {
        const box = document.createElement('div');
        box.className = 'redact-box' + (mark.id === selectedRedactId ? ' selected' : '');
        box.style.left = `${mark.x * 100}%`;
        box.style.top = `${mark.y * 100}%`;
        box.style.width = `${mark.w * 100}%`;
        box.style.height = `${mark.h * 100}%`;
        box.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          selectedRedactId = mark.id;
          renderRedactOverlays();
        });

        const delBtn = document.createElement('button');
        delBtn.className = 'redact-box-del';
        delBtn.type = 'button';
        delBtn.textContent = '×';
        delBtn.title = 'Remove mark';
        delBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          redactRegions = redactRegions.filter(r => r.id !== mark.id);
          if (selectedRedactId === mark.id) selectedRedactId = null;
          updateRedactStatus();
          renderRedactOverlays();
        });
        box.appendChild(delBtn);
        layer.appendChild(box);
      }
    }
  }

  function attachRedactLayerEvents(layer, pageNum) {
    let startX = 0;
    let startY = 0;
    let previewEl = null;
    let dragging = false;

    layer.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !redactModeActive) return;
      const rect = layer.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      dragging = true;
      selectedRedactId = null;
      startX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      startY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      layer.setPointerCapture(e.pointerId);

      previewEl = document.createElement('div');
      previewEl.className = 'redact-box';
      previewEl.style.left = `${(startX / rect.width) * 100}%`;
      previewEl.style.top = `${(startY / rect.height) * 100}%`;
      previewEl.style.width = '0%';
      previewEl.style.height = '0%';
      layer.appendChild(previewEl);
    });

    layer.addEventListener('pointermove', (e) => {
      if (!dragging || !previewEl) return;
      const rect = layer.getBoundingClientRect();
      const curX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const curY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const left = Math.min(startX, curX);
      const top = Math.min(startY, curY);
      const width = Math.abs(curX - startX);
      const height = Math.abs(curY - startY);
      previewEl.style.left = `${(left / rect.width) * 100}%`;
      previewEl.style.top = `${(top / rect.height) * 100}%`;
      previewEl.style.width = `${(width / rect.width) * 100}%`;
      previewEl.style.height = `${(height / rect.height) * 100}%`;
    });

    const finishDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      const rect = layer.getBoundingClientRect();
      const curX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const curY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const pxW = Math.abs(curX - startX);
      const pxH = Math.abs(curY - startY);
      if (previewEl) {
        previewEl.remove();
        previewEl = null;
      }
      if (pxW < 4 || pxH < 4 || rect.width <= 0 || rect.height <= 0) {
        renderRedactOverlays();
        return;
      }
      const x = Math.min(startX, curX) / rect.width;
      const y = Math.min(startY, curY) / rect.height;
      const w = Math.min(1 - x, pxW / rect.width);
      const h = Math.min(1 - y, pxH / rect.height);
      const mark = { id: nextRedactId++, page: pageNum, x, y, w, h };
      redactRegions.push(mark);
      selectedRedactId = mark.id;
      updateRedactStatus();
      renderRedactOverlays();
    };

    layer.addEventListener('pointerup', finishDrag);
    layer.addEventListener('pointercancel', finishDrag);
  }

  function enterRedactMode() {
    if (!currentDoc) return;
    redactModeActive = true;
    resetToNormalMode();
    setAnnotationToolbarDisabled(true);
    document.documentElement.classList.add('redact-mode-active');
    if (redactBar) redactBar.classList.remove('hidden');
    updateRedactStatus();
    renderRedactOverlays();
  }

  function forceExitRedactMode() {
    redactModeActive = false;
    redactRegions = [];
    selectedRedactId = null;
    document.documentElement.classList.remove('redact-mode-active');
    if (redactBar) redactBar.classList.add('hidden');
    setAnnotationToolbarDisabled(false);
    renderRedactOverlays();
  }

  async function requestExitRedactMode() {
    if (redactRegions.length > 0 && window.viewerAPI.confirmRedactExit) {
      const res = await window.viewerAPI.confirmRedactExit({ areaCount: redactRegions.length });
      if (!res || !res.discard) return;
    }
    forceExitRedactMode();
  }

  eventBus.on('pagerendered', () => {
    if (redactModeActive) {
      renderRedactOverlays();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!redactModeActive) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRedactId !== null) {
      e.preventDefault();
      redactRegions = redactRegions.filter(r => r.id !== selectedRedactId);
      selectedRedactId = null;
      updateRedactStatus();
      renderRedactOverlays();
    }
  });

  if (redactClearBtn) {
    redactClearBtn.addEventListener('click', () => {
      redactRegions = [];
      selectedRedactId = null;
      updateRedactStatus();
      renderRedactOverlays();
    });
  }

  if (redactExitBtn) {
    redactExitBtn.addEventListener('click', requestExitRedactMode);
  }

  if (redactApplyBtn) {
    redactApplyBtn.addEventListener('click', async () => {
      if (!currentDoc || redactRegions.length === 0) return;
      const markedPages = Array.from(new Set(redactRegions.map(r => r.page))).sort((a, b) => a - b);
      if (markedPages.length > MAX_REDACT_PAGES) {
        alert(`Too many marked pages (${markedPages.length}; maximum is ${MAX_REDACT_PAGES}).`);
        return;
      }

      const conf = await window.viewerAPI.confirmRedact({
        areaCount: redactRegions.length,
        pageCount: markedPages.length
      });
      if (!conf || !conf.confirmed) return;

      redactApplyBtn.disabled = true;
      redactClearBtn.disabled = true;
      redactExitBtn.disabled = true;

      let tempTask = null;
      try {
        const committedBytes = await commitAndSaveDocument();
        let buf = new Uint8Array(committedBytes);
        const headerIdx = (() => {
          for (let i = 0; i <= Math.min(1024, buf.length - 5); i++) {
            if (buf[i] === 0x25 && buf[i + 1] === 0x50 && buf[i + 2] === 0x44 && buf[i + 3] === 0x46 && buf[i + 4] === 0x2D) {
              return i;
            }
          }
          return -1;
        })();
        if (headerIdx > 0) buf = buf.subarray(headerIdx);

        tempTask = pdfjsLib.getDocument({
          data: buf,
          enableScripting: false,
          isEvalSupported: false,
          cMapUrl: './node_modules/pdfjs-dist/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: './node_modules/pdfjs-dist/standard_fonts/'
        });
        const tempDoc = await tempTask.promise;

        const pageImages = [];
        let totalImageBytes = 0;

        for (const pageNum of markedPages) {
          const page = await tempDoc.getPage(pageNum);
          const baseViewport = page.getViewport({ scale: 1.0 });
          const widthPt = baseViewport.width;
          const heightPt = baseViewport.height;

          let scale = 200 / 72;
          let viewport = page.getViewport({ scale });
          if (viewport.width * viewport.height > MAX_CANVAS_PIXELS) {
            const factor = Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height));
            scale *= factor;
            viewport = page.getViewport({ scale });
            console.log(`[redact] Reduced scale on page ${pageNum} to ${scale.toFixed(3)} to stay within 16M pixels.`);
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const ctx = canvas.getContext('2d', { willReadFrequently: true });

          try {
            await page.render({
              canvasContext: ctx,
              viewport,
              annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS,
              intent: 'display'
            }).promise;

            const marksOnPage = redactRegions.filter(r => r.page === pageNum);
            for (const m of marksOnPage) {
              const rx = Math.max(0, Math.floor(m.x * canvas.width) - 1);
              const ry = Math.max(0, Math.floor(m.y * canvas.height) - 1);
              const rx2 = Math.min(canvas.width, Math.ceil((m.x + m.w) * canvas.width) + 1);
              const ry2 = Math.min(canvas.height, Math.ceil((m.y + m.h) * canvas.height) + 1);
              const rw = Math.max(1, rx2 - rx);
              const rh = Math.max(1, ry2 - ry);

              ctx.fillStyle = '#000000';
              ctx.fillRect(rx, ry, rw, rh);

              // Self-check burned pixels at center and 4 corners
              const samplePts = [
                [rx + Math.floor(rw / 2), ry + Math.floor(rh / 2)],
                [rx, ry],
                [rx + rw - 1, ry],
                [rx, ry + rh - 1],
                [rx + rw - 1, ry + rh - 1]
              ];
              for (const [sx, sy] of samplePts) {
                const px = ctx.getImageData(sx, sy, 1, 1).data;
                if (px[0] !== 0 || px[1] !== 0 || px[2] !== 0 || px[3] !== 255) {
                  throw new Error(`Pixel burn self-check failed on page ${pageNum} at (${sx},${sy}).`);
                }
              }
            }

            const jpegBlob = await new Promise((resolve, reject) => {
              canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error(`Failed to encode JPEG for page ${pageNum}.`));
              }, 'image/jpeg', 0.92);
            });
            const jpegArr = new Uint8Array(await jpegBlob.arrayBuffer());
            totalImageBytes += jpegArr.length;
            if (totalImageBytes > MAX_REDACT_IMAGE_BYTES) {
              throw new Error('Redacted image data exceeds the 60 MB limit.');
            }
            pageImages.push({
              pageNumber: pageNum,
              jpegBytes: Array.from(jpegArr),
              widthPt,
              heightPt
            });
          } finally {
            canvas.width = 0;
            canvas.height = 0;
          }
        }

        const payloadRegions = redactRegions.map(({ page, x, y, w, h }) => ({ page, x, y, w, h }));
        const res = await window.viewerAPI.executeRedact({ regions: payloadRegions, pageImages });
        if (res && res.success) {
          forceExitRedactMode();
        }
      } catch (err) {
        console.error('Redaction render/burn error:', err);
        alert(`Redaction failed: ${err.message || err}`);
      } finally {
        if (tempTask) {
          try { await tempTask.destroy(); } catch (_) {}
        }
        if (redactModeActive) {
          updateRedactStatus();
          if (redactExitBtn) redactExitBtn.disabled = false;
        }
      }
    });
  }

  if (window.viewerAPI.onToggleRedactMode) {
    window.viewerAPI.onToggleRedactMode(() => {
      if (redactModeActive) {
        requestExitRedactMode();
      } else {
        enterRedactMode();
      }
    });
  }

  // Print Modal & 150 dpi Raster Renderer
  const printOverlay = document.getElementById('printOverlay');
  const printPagesMode = document.getElementById('printPagesMode');
  const printRangeGroup = document.getElementById('printRangeGroup');
  const printRangeInput = document.getElementById('printRangeInput');
  const printOrientationSelect = document.getElementById('printOrientationSelect');
  const printScaleSelect = document.getElementById('printScaleSelect');
  const printOrientationHint = document.getElementById('printOrientationHint');
  const printPageCountLabel = document.getElementById('printPageCountLabel');
  const printProgressLabel = document.getElementById('printProgressLabel');
  const printError = document.getElementById('printError');
  const printCancelBtn = document.getElementById('printCancelBtn');
  const printSubmitBtn = document.getElementById('printSubmitBtn');

  const LARGE_PRINT_THRESHOLD = 200;
  let printRendering = false;
  let printCanceled = false;

  function shouldRotatePageForPrint(widthPt, heightPt, jobOrientation) {
    return (widthPt > heightPt) !== (jobOrientation === 'landscape');
  }

  async function resolvePrintPages() {
    if (!currentDoc) return [];
    const total = currentDoc.numPages;
    const mode = printPagesMode.value;
    if (mode === 'all') {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    if (mode === 'current') {
      return [pdfViewer.currentPageNumber || 1];
    }
    const res = await window.viewerAPI.parsePrintRange(printRangeInput.value, total);
    if (!res || !res.success) {
      throw new Error((res && res.error) || 'Invalid page range.');
    }
    return res.pages;
  }

  async function refreshPrintOrientationHint(pages) {
    if (!printOrientationHint || !currentDoc) return;
    const req = printOrientationSelect.value;
    let target = req;
    if (req === 'auto') {
      let landscapeCount = 0;
      let portraitCount = 0;
      for (const pn of pages) {
        const pg = await currentDoc.getPage(pn);
        const bv = pg.getViewport({ scale: 1.0 });
        if (bv.width > bv.height) landscapeCount++;
        else portraitCount++;
      }
      target = landscapeCount > portraitCount ? 'landscape' : 'portrait';
    }
    const label = target === 'landscape' ? 'Landscape' : 'Portrait';
    printOrientationHint.textContent = `In the Windows print dialog, set Orientation to ${label}.`;
  }

  async function refreshPrintCount() {
    if (!currentDoc) return;
    printError.textContent = '';
    try {
      const pages = await resolvePrintPages();
      printPageCountLabel.textContent = `Pages to print: ${pages.length}`;
      printSubmitBtn.disabled = false;
      await refreshPrintOrientationHint(pages);
    } catch (err) {
      printPageCountLabel.textContent = 'Pages to print: --';
      printError.textContent = err.message;
      printSubmitBtn.disabled = true;
    }
  }

  function openPrintModal() {
    if (!currentDoc || !printOverlay) return;
    printRendering = false;
    printCanceled = false;
    printPagesMode.value = 'all';
    printRangeInput.value = '';
    printRangeGroup.classList.add('hidden');
    printOrientationSelect.value = 'auto';
    printScaleSelect.value = 'fit';
    printProgressLabel.classList.add('hidden');
    printProgressLabel.textContent = '';
    printError.textContent = '';
    printSubmitBtn.disabled = false;
    printOverlay.classList.remove('hidden');
    refreshPrintCount();
  }

  function closePrintModal() {
    if (printRendering) {
      printCanceled = true;
      return;
    }
    if (printOverlay) {
      printOverlay.classList.add('hidden');
    }
  }

  if (printPagesMode) {
    printPagesMode.addEventListener('change', () => {
      printRangeGroup.classList.toggle('hidden', printPagesMode.value !== 'range');
      if (printPagesMode.value === 'range') printRangeInput.focus();
      refreshPrintCount();
    });
  }
  if (printRangeInput) {
    printRangeInput.addEventListener('input', refreshPrintCount);
  }
  if (printOrientationSelect) {
    printOrientationSelect.addEventListener('change', refreshPrintCount);
  }
  if (printCancelBtn) {
    printCancelBtn.addEventListener('click', closePrintModal);
  }
  if (printOverlay) {
    printOverlay.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePrintModal();
      }
    });
  }

  if (printSubmitBtn) {
    printSubmitBtn.addEventListener('click', async () => {
      if (!currentDoc || printRendering) return;
      printError.textContent = '';

      let pages;
      try {
        pages = await resolvePrintPages();
      } catch (err) {
        printError.textContent = err.message;
        return;
      }

      const isLargeJob = pages.length > LARGE_PRINT_THRESHOLD;
      if (isLargeJob && window.viewerAPI.confirmLargePrint) {
        const conf = await window.viewerAPI.confirmLargePrint({ pageCount: pages.length });
        if (!conf || !conf.confirmed) return;
      }

      printRendering = true;
      printCanceled = false;
      printSubmitBtn.disabled = true;
      printPagesMode.disabled = true;
      printRangeInput.disabled = true;
      printOrientationSelect.disabled = true;
      printScaleSelect.disabled = true;
      printProgressLabel.classList.remove('hidden');

      let tempTask = null;
      let jobId = null;
      let finished = false;
      try {
        const jobRes = await window.viewerAPI.printJobStart({ pageCount: pages.length });
        if (!jobRes || !jobRes.success) {
          throw new Error((jobRes && jobRes.error) || 'Could not initialize print job.');
        }
        jobId = jobRes.jobId;
        const printDebug = Boolean(jobRes.debug);

        const committedBytes = await commitAndSaveDocument();
        let buf = new Uint8Array(committedBytes);
        const headerIdx = (() => {
          for (let i = 0; i <= Math.min(1024, buf.length - 5); i++) {
            if (buf[i] === 0x25 && buf[i + 1] === 0x50 && buf[i + 2] === 0x44 && buf[i + 3] === 0x46 && buf[i + 4] === 0x2D) {
              return i;
            }
          }
          return -1;
        })();
        if (headerIdx > 0) buf = buf.subarray(headerIdx);

        tempTask = pdfjsLib.getDocument({
          data: buf,
          enableScripting: false,
          isEvalSupported: false,
          cMapUrl: './node_modules/pdfjs-dist/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: './node_modules/pdfjs-dist/standard_fonts/'
        });
        const tempDoc = await tempTask.promise;

        const requestedOrient = printOrientationSelect.value;
        let jobOrientation = requestedOrient;
        if (requestedOrient === 'auto') {
          let landscapeCount = 0;
          let portraitCount = 0;
          for (const pn of pages) {
            const pg = await tempDoc.getPage(pn);
            const bv = pg.getViewport({ scale: 1.0 });
            if (bv.width > bv.height) landscapeCount++;
            else portraitCount++;
          }
          jobOrientation = landscapeCount > portraitCount ? 'landscape' : 'portrait';
        }

        const renderScale = isLargeJob ? (110 / 72) : (150 / 72);

        for (let idx = 0; idx < pages.length; idx++) {
          if (printCanceled) {
            return;
          }
          const pageNum = pages[idx];
          printProgressLabel.textContent = isLargeJob
            ? `Preparing page ${idx + 1} of ${pages.length} (reduced 110 dpi for large job)`
            : `Preparing page ${idx + 1} of ${pages.length}`;

          const page = await tempDoc.getPage(pageNum);
          const baseViewport = page.getViewport({ scale: 1.0 });
          const widthPt = baseViewport.width;
          const heightPt = baseViewport.height;
          const needsRotate90 = shouldRotatePageForPrint(widthPt, heightPt, jobOrientation);
          const viewport = page.getViewport({ scale: renderScale });

          let canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          let outCanvas = canvas;

          try {
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            await page.render({
              canvasContext: ctx,
              viewport,
              annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS,
              intent: 'display'
            }).promise;

            if (printCanceled) {
              return;
            }

            if (needsRotate90) {
              const rotCanvas = document.createElement('canvas');
              rotCanvas.width = canvas.height;
              rotCanvas.height = canvas.width;
              const rctx = rotCanvas.getContext('2d');
              rctx.fillStyle = '#ffffff';
              rctx.fillRect(0, 0, rotCanvas.width, rotCanvas.height);
              rctx.translate(rotCanvas.width, 0);
              rctx.rotate(Math.PI / 2);
              rctx.drawImage(canvas, 0, 0);
              canvas.width = 0;
              canvas.height = 0;
              outCanvas = rotCanvas;
            }

            const jpegBlob = await new Promise((resolve, reject) => {
              outCanvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error(`Failed to encode JPEG for page ${pageNum}.`));
              }, 'image/jpeg', 0.9);
            });
            if (printDebug) {
              console.log(
                `[print-debug] page=${pageNum} displayed=${widthPt.toFixed(2)}x${heightPt.toFixed(2)}pt ` +
                `pdfRotate=${page.rotate} viewportRotation=${viewport.rotation} ` +
                `jobOrientation=${jobOrientation} canvasRotated90=${needsRotate90} ` +
                `jpegPixels=${outCanvas.width}x${outCanvas.height}`
              );
            }
            const jpegArr = new Uint8Array(await jpegBlob.arrayBuffer());
            const addRes = await window.viewerAPI.printJobAddPage({
              jobId,
              pageNumber: pageNum,
              jpegBytes: Array.from(jpegArr),
              widthPt: needsRotate90 ? heightPt : widthPt,
              heightPt: needsRotate90 ? widthPt : heightPt
            });
            if (!addRes || !addRes.success) {
              throw new Error((addRes && addRes.error) || 'Failed to buffer print page.');
            }
          } finally {
            canvas.width = 0;
            canvas.height = 0;
            if (outCanvas !== canvas) {
              outCanvas.width = 0;
              outCanvas.height = 0;
            }
          }
        }

        if (printCanceled) {
          return;
        }

        const options = {
          orientation: requestedOrient,
          jobOrientation,
          scale: printScaleSelect.value
        };
        const res = await window.viewerAPI.printJobFinish({ jobId, pages, options });
        finished = true;
        if (res && res.success) {
          printRendering = false;
          closePrintModal();
        } else if (res && res.error) {
          printError.textContent = res.error;
        }
      } catch (err) {
        console.error('Print preparation error:', err);
        printError.textContent = err.message || String(err);
      } finally {
        if (tempTask) {
          try { await tempTask.destroy(); } catch (_) {}
        }
        if (jobId && !finished && window.viewerAPI.printJobCancel) {
          try { await window.viewerAPI.printJobCancel(jobId); } catch (_) {}
        }
        printRendering = false;
        printPagesMode.disabled = false;
        printRangeInput.disabled = false;
        printOrientationSelect.disabled = false;
        printScaleSelect.disabled = false;
        printSubmitBtn.disabled = false;
        printProgressLabel.classList.add('hidden');
        if (printCanceled && printOverlay) {
          printOverlay.classList.add('hidden');
          printCanceled = false;
        }
      }
    });
  }

  if (window.viewerAPI.onOpenPrintModal) {
    window.viewerAPI.onOpenPrintModal(openPrintModal);
  }
}

(function initSignatureModal() {
  const overlay = document.getElementById('signatureOverlay');
  if (!overlay) return;
  const tabDraw = document.getElementById('sigTabDraw');
  const tabType = document.getElementById('sigTabType');
  const tabImage = document.getElementById('sigTabImage');
  const panelDraw = document.getElementById('sigPanelDraw');
  const panelType = document.getElementById('sigPanelType');
  const panelImage = document.getElementById('sigPanelImage');
  const canvas = document.getElementById('sigDrawCanvas');
  const clearBtn = document.getElementById('sigClearCanvasBtn');
  const typeInput = document.getElementById('sigTypeInput');
  const chooseImgBtn = document.getElementById('sigChooseImageBtn');
  const imageNameSpan = document.getElementById('sigImageName');
  const sigError = document.getElementById('sigError');
  const cancelBtn = document.getElementById('sigCancelBtn');
  const submitBtn = document.getElementById('sigSubmitBtn');

  let activeTab = 'draw';
  let strokes = [];
  let currentStroke = null;
  let pickedImageSigData = null;

  function setTab(nextTab) {
    activeTab = nextTab;
    sigError.textContent = '';
    tabDraw.classList.toggle('active', nextTab === 'draw');
    tabType.classList.toggle('active', nextTab === 'type');
    tabImage.classList.toggle('active', nextTab === 'image');
    panelDraw.classList.toggle('hidden', nextTab !== 'draw');
    panelType.classList.toggle('hidden', nextTab !== 'type');
    panelImage.classList.toggle('hidden', nextTab !== 'image');
    if (nextTab === 'type') typeInput.focus();
  }

  function clearCanvas() {
    const ctx2d = canvas.getContext('2d');
    ctx2d.clearRect(0, 0, canvas.width, canvas.height);
    strokes = [];
    currentStroke = null;
  }

  function getCanvasPoint(e) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left)) * (canvas.width / rect.width);
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top)) * (canvas.height / rect.height);
    return [x, y];
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = getCanvasPoint(e);
    currentStroke = [x, y];
    strokes.push(currentStroke);
    const ctx2d = canvas.getContext('2d');
    ctx2d.beginPath();
    ctx2d.moveTo(x, y);
    ctx2d.lineWidth = 2.5;
    ctx2d.lineCap = 'round';
    ctx2d.strokeStyle = '#000000';
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!currentStroke) return;
    const [x, y] = getCanvasPoint(e);
    currentStroke.push(x, y);
    const ctx2d = canvas.getContext('2d');
    ctx2d.lineTo(x, y);
    ctx2d.stroke();
  });

  const endStroke = () => { currentStroke = null; };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);
  clearBtn.addEventListener('click', clearCanvas);

  tabDraw.addEventListener('click', () => setTab('draw'));
  tabType.addEventListener('click', () => setTab('type'));
  tabImage.addEventListener('click', () => setTab('image'));

  function cancelAndClean() {
    overlay.classList.add('hidden');
    if (pendingSignatureEditor) {
      try { pendingSignatureEditor.remove(); } catch (_) {}
      pendingSignatureEditor = null;
    }
    pickedImageSigData = null;
    resetToNormalMode();
  }

  chooseImgBtn.addEventListener('click', async () => {
    sigError.textContent = '';
    if (!window.viewerAPI || !window.viewerAPI.pickImageStamp || !pendingSignatureEditor) {
      cancelAndClean();
      return;
    }
    try {
      const result = await window.viewerAPI.pickImageStamp();
      if (!result || !result.bytes) {
        cancelAndClean();
        return;
      }
      const file = new File([result.bytes], result.name, {
        type: result.mimeType,
        lastModified: Date.now()
      });
      let bitmap = null;
      try {
        bitmap = await createImageBitmap(file);
        pickedImageSigData = pendingSignatureEditor.getFromImage(bitmap);
        imageNameSpan.textContent = result.name;
      } catch (decodeErr) {
        console.error('Failed to decode signature image:', decodeErr);
        if (window.viewerAPI.reportStampError) {
          window.viewerAPI.reportStampError({
            fileName: result.name,
            error: decodeErr.message || String(decodeErr)
          });
        }
        cancelAndClean();
      } finally {
        if (bitmap) bitmap.close();
      }
    } catch (err) {
      console.error('Error picking signature image:', err);
      cancelAndClean();
    }
  });

  cancelBtn.addEventListener('click', cancelAndClean);

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancelAndClean();
    }
  });

  submitBtn.addEventListener('click', () => {
    if (!pendingSignatureEditor) {
      cancelAndClean();
      return;
    }
    sigError.textContent = '';
    let sigData = null;
    let description = 'Signature';

    if (activeTab === 'draw') {
      if (strokes.length === 0) {
        sigError.textContent = 'Please draw a signature first.';
        return;
      }
      const curvesData = {
        curves: strokes.map(points => ({ points })),
        width: canvas.width,
        height: canvas.height,
        thickness: 2.5
      };
      sigData = pendingSignatureEditor.getDrawnSignature(curvesData);
    } else if (activeTab === 'type') {
      const text = typeInput.value.trim();
      if (!text) {
        sigError.textContent = 'Please type a signature first.';
        return;
      }
      sigData = pendingSignatureEditor.getFromText(text, {
        fontFamily: 'cursive, serif',
        fontStyle: 'italic',
        fontWeight: 'normal'
      });
      description = `Signature: ${text}`;
    } else if (activeTab === 'image') {
      if (!pickedImageSigData) {
        sigError.textContent = 'Please choose a valid PNG or JPEG image.';
        return;
      }
      sigData = pickedImageSigData;
    }

    if (!sigData || !sigData.outline) {
      sigError.textContent = 'Could not create signature.';
      return;
    }

    const editor = pendingSignatureEditor;
    pendingSignatureEditor = null;
    pickedImageSigData = null;
    overlay.classList.add('hidden');
    editor.addSignature(sigData, 60, description, null);
    changedSinceLastRecoveryWrite = true;
    setTabUnsavedChanges(true, 'signature added');
  });

  signatureModalController = {
    open(editor) {
      console.log('[sig] Opening signature dialog');
      pendingSignatureEditor = editor;
      clearCanvas();
      typeInput.value = '';
      imageNameSpan.textContent = '';
      pickedImageSigData = null;
      setTab('draw');
      overlay.classList.remove('hidden');
    }
  };
})();
