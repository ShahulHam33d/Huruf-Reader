const { contextBridge, ipcRenderer } = require('electron');

// API for Main Window (Tab bar and empty state)
contextBridge.exposeInMainWorld('tabBarAPI', {
  switchTab: (tabId) => ipcRenderer.send('tab-switch', tabId),
  closeTab: (tabId) => ipcRenderer.send('tab-close', tabId),
  openFileDialog: () => ipcRenderer.send('tab-open-dialog'),
  onTabsUpdated: (callback) => {
    ipcRenderer.on('tabs-updated', (event, data) => callback(data));
  },
  onThemeUpdated: (callback) => {
    ipcRenderer.on('theme-updated', (event, data) => callback(data));
  },
  aiGetSettings: () => ipcRenderer.invoke('ai-get-settings'),
  aiSaveSettings: (payload) => ipcRenderer.invoke('ai-save-settings', payload),
  aiTestConnection: (payload) => ipcRenderer.invoke('ai-test-connection', payload),
  aiAsk: (payload) => ipcRenderer.invoke('ai-ask', payload),
  aiCancel: () => ipcRenderer.invoke('ai-cancel'),
  aiSwitchProvider: (provider) => ipcRenderer.invoke('ai-switch-provider', provider),
  aiApplyAction: (proposalId) => ipcRenderer.invoke('ai-apply-action', proposalId),
  aiCancelAction: (proposalId) => ipcRenderer.invoke('ai-cancel-action', proposalId),
  aiSetModalOpen: (isOpen) => ipcRenderer.send('ai-modal-open', Boolean(isOpen)),
  onAiPanelToggled: (callback) => {
    ipcRenderer.on('ai-panel-toggled', (event, data) => callback(data));
  },
  onAiOpenSettings: (callback) => {
    ipcRenderer.on('ai-open-settings', () => callback());
  },
  onAiToken: (callback) => {
    ipcRenderer.on('ai-token', (event, data) => callback(data));
  },
  onAiDone: (callback) => {
    ipcRenderer.on('ai-done', (event, data) => callback(data));
  },
  onAiError: (callback) => {
    ipcRenderer.on('ai-error', (event, data) => callback(data));
  },
  onAiContextInfo: (callback) => {
    ipcRenderer.on('ai-context-info', (event, data) => callback(data));
  },
  onAiActionProposal: (callback) => {
    ipcRenderer.on('ai-action-proposal', (event, data) => callback(data));
  },
  onAiOpenActionLog: (callback) => {
    ipcRenderer.on('ai-open-action-log', (event, data) => callback(data));
  },
  listRecent: () => ipcRenderer.invoke('recent-list'),
  openRecent: (filePath) => ipcRenderer.invoke('recent-open', filePath),
  removeRecent: (filePath) => ipcRenderer.invoke('recent-remove', filePath),
  clearRecent: () => ipcRenderer.invoke('recent-clear'),
  toggleStar: (filePath) => ipcRenderer.invoke('recent-toggle-star', filePath),
  onRecentUpdated: (callback) => {
    ipcRenderer.on('recent-updated', (event, data) => callback(data));
  }
});

// API for Document Viewer (inside each tab's WebContentsView)
contextBridge.exposeInMainWorld('viewerAPI', {
  onLoadDocument: (callback) => {
    ipcRenderer.on('load-document', (event, data) => callback(data));
  },
  setModified: (isModified) => {
    ipcRenderer.send('tab-set-modified', isModified);
  },
  closeCurrentTab: () => {
    ipcRenderer.send('tab-request-close');
  },
  savePDFBytes: (bytes) => {
    return ipcRenderer.invoke('save-pdf-bytes', bytes);
  },
  onRequestSave: (callback) => {
    ipcRenderer.on('request-save-pdf', () => callback());
  },
  onThemeUpdated: (callback) => {
    ipcRenderer.on('theme-updated', (event, data) => callback(data));
  },
  setAnnotationMode: (mode) => {
    ipcRenderer.send('tab-set-annotation-mode', mode);
  },
  onSetAnnotationMode: (callback) => {
    ipcRenderer.on('set-annotation-mode', (event, mode) => callback(mode));
  },
  onRequestCommit: (callback) => {
    ipcRenderer.on('request-commit-annotations', async (event, replyChannel) => {
      if (typeof callback === 'function') {
        try {
          await callback();
        } catch (e) {
          console.error('Error in commit-annotations callback:', e);
        }
      }
      if (replyChannel) {
        ipcRenderer.send(replyChannel);
      }
    });
  },
  pickImageStamp: () => {
    return ipcRenderer.invoke('pick-image-stamp');
  },
  reportStampError: (data) => {
    ipcRenderer.send('report-stamp-error', data);
  },
  saveRecoveryBytes: (bytes) => {
    return ipcRenderer.invoke('save-recovery-bytes', bytes);
  },
  undo: () => {
    ipcRenderer.send('tab-undo');
  },
  redo: () => {
    ipcRenderer.send('tab-redo');
  },
  onUndo: (callback) => {
    ipcRenderer.on('tab-do-undo', () => callback());
  },
  onRedo: (callback) => {
    ipcRenderer.on('tab-do-redo', () => callback());
  },
  onRequestBytes: (callback) => {
    ipcRenderer.on('request-tab-bytes', async (event, replyChannel) => {
      try {
        const bytes = await callback();
        ipcRenderer.send(replyChannel, { bytes });
      } catch (err) {
        ipcRenderer.send(replyChannel, { error: err.message || String(err) });
      }
    });
  },
  onOpenPageOpsModal: (callback) => {
    ipcRenderer.on('open-page-ops-modal', (event, op) => callback(op));
  },
  executePageOp: (payload) => {
    return ipcRenderer.invoke('execute-page-op', payload);
  },
  onListFormFields: (callback) => {
    ipcRenderer.on('request-list-form-fields', async (event, replyChannel) => {
      try {
        const result = await callback();
        ipcRenderer.send(replyChannel, result);
      } catch (err) {
        ipcRenderer.send(replyChannel, { success: false, error: err.message || String(err) });
      }
    });
  },
  onSetFormField: (callback) => {
    ipcRenderer.on('request-set-form-field', async (event, payload, replyChannel) => {
      try {
        const result = await callback(payload);
        ipcRenderer.send(replyChannel, result);
      } catch (err) {
        ipcRenderer.send(replyChannel, { success: false, error: err.message || String(err) });
      }
    });
  },
  onRequestAiText: (callback) => {
    ipcRenderer.on('request-ai-text', async (event, payload, replyChannel) => {
      try {
        const result = await callback(payload);
        ipcRenderer.send(replyChannel, result);
      } catch (err) {
        ipcRenderer.send(replyChannel, { success: false, error: err.message || String(err) });
      }
    });
  },
  onToggleRedactMode: (callback) => {
    ipcRenderer.on('toggle-redact-mode', () => callback());
  },
  confirmRedact: (info) => ipcRenderer.invoke('confirm-redact', info),
  confirmRedactExit: (info) => ipcRenderer.invoke('confirm-redact-exit', info),
  executeRedact: (payload) => ipcRenderer.invoke('execute-redact', payload),
  onOpenPrintModal: (callback) => {
    ipcRenderer.on('open-print-modal', () => callback());
  },
  parsePrintRange: (rangeStr, totalPages) => ipcRenderer.invoke('parse-print-range', { rangeStr, totalPages }),
  confirmLargePrint: (info) => ipcRenderer.invoke('confirm-large-print', info),
  printJobStart: (info) => ipcRenderer.invoke('print-job-start', info),
  printJobAddPage: (payload) => ipcRenderer.invoke('print-job-add-page', payload),
  printJobFinish: (payload) => ipcRenderer.invoke('print-job-finish', payload),
  printJobCancel: (jobId) => ipcRenderer.invoke('print-job-cancel', jobId),
  executePrint: (payload) => ipcRenderer.invoke('execute-print', payload)
});

// Legacy API retained for Phase 0 compatibility
contextBridge.exposeInMainWorld('hurufAPI', {
  onOpenPDF: (callback) => {
    ipcRenderer.on('open-pdf', (event, data) => callback(data));
  },
  onRequestSave: (callback) => {
    ipcRenderer.on('request-save-pdf', () => callback());
  },
  savePDFBytes: (bytes) => {
    return ipcRenderer.invoke('save-pdf-bytes', bytes);
  },
  openFileDialog: () => {
    return ipcRenderer.invoke('dialog-open-file');
  }
});
