export const logsUtils = {
  isResizing: false,
  isResizingEditors: false,
  editorContainer: document.getElementById('editor-container'),
  logPanel: document.getElementById('logPanel'),
  separator: document.getElementById('separator'),
  editorResizeHandle: null,
  logs: document.getElementById('logs'),
  mainEditorWrapper: null,
  otherEditorWrapper: null,
  mainEditor: null,
  otherEditor: null,

    initResize: function(mainEditor, otherEditor) {
    this.mainEditor = mainEditor;
    this.otherEditor = otherEditor;
    this.mainEditorWrapper = document.getElementById('main-editor-wrapper');
    this.otherEditorWrapper = document.getElementById('other-editor-wrapper');
    this.editorResizeHandle = document.getElementById('editor-resize-handle');

    // Bound once: the stop functions remove these same handlers. A fresh .bind() at each
    // mousedown could never be removed, so every drag left a mousemove listener behind and the
    // N-th drag refreshed both editors N times per mouse move.
    this.resize = this.resize.bind(this);
    this.stopResize = this.stopResize.bind(this);
    this.resizeEditors = this.resizeEditors.bind(this);
    this.stopResizeEditors = this.stopResizeEditors.bind(this);

    // Redimensionnement de la console
    this.separator.addEventListener('mousedown', (e) => {
      this.isResizing = true;
      document.addEventListener('mousemove', this.resize, { passive: true });
      document.addEventListener('mouseup', this.stopResize);
    });

    // Redimensionnement entre les éditeurs
    if (this.editorResizeHandle) {
      this.editorResizeHandle.addEventListener('mousedown', (e) => {
        this.isResizingEditors = true;
        document.addEventListener('mousemove', this.resizeEditors, { passive: true });
        document.addEventListener('mouseup', this.stopResizeEditors);
        e.preventDefault();
      });
    }
  },

  // Redimensionnement de la console (existant)
  resize: function(e) {
    if (this.isResizing) {
      const containerHeight = this.editorContainer.clientHeight;
      const newLogsHeight = containerHeight - e.clientY;

      // this.logPanel.style.height = `${newLogsHeight}px`;

      const availableHeight = containerHeight - newLogsHeight;

      // Calculer les hauteurs actuelles des éditeurs
      const mainHeight = this.mainEditorWrapper.clientHeight;
      const otherHeight = this.otherEditorWrapper.clientHeight;
      const totalEditorsHeight = mainHeight + otherHeight;

      // Maintenir les proportions relatives entre les éditeurs
      const mainRatio = mainHeight / totalEditorsHeight;
      const otherRatio = otherHeight / totalEditorsHeight;

      const newMainHeight = Math.floor(availableHeight * mainRatio);
      const newOtherHeight = availableHeight - newMainHeight;

      this.applySize(newMainHeight, newOtherHeight, newLogsHeight);

      this.refreshEditors();
    }
  },

  // Redimensionnement entre les éditeurs
  resizeEditors: function(e) {
    if (this.isResizingEditors) {
      const containerRect = this.editorContainer.getBoundingClientRect();
      const logPanelHeight = this.logPanel.clientHeight;
      const availableHeight = containerRect.height - logPanelHeight;

      // Calculer la nouvelle position relative
      const relativeY = e.clientY - containerRect.top;
      const newMainHeight = Math.max(150, Math.min(availableHeight - 50, relativeY));
      const newOtherHeight = availableHeight - newMainHeight;

      this.applySize(newMainHeight, newOtherHeight, logPanelHeight);
      this.refreshEditors();
    }
  },

  applySize: function (newMainHeight, newOtherHeight, newLogsHeight) {
    if (this.mainEditorWrapper && this.otherEditorWrapper && this.logPanel) {
      this.logPanel.style.height = `${newLogsHeight}px`;
      this.mainEditorWrapper.style.height = `${newMainHeight}px`;
      this.otherEditorWrapper.style.height = `${newOtherHeight}px`;

      // Mettre à jour les flex pour maintenir les proportions
      this.mainEditorWrapper.style.flex = newMainHeight;
      this.otherEditorWrapper.style.flex = newOtherHeight;
    }
    this.storeHeightsOnLocalStorage(newMainHeight, newOtherHeight, newLogsHeight);
    this.refreshEditors();
  },

  storeHeightsOnLocalStorage: function(newMainHeight, newOtherHeight, newLogsHeight) {
    if (this.mainEditorWrapper && this.otherEditorWrapper) {
      localStorage.setItem('mainEditorHeight', newMainHeight);
      localStorage.setItem('otherEditorHeight', newOtherHeight);
      localStorage.setItem('logsHeight', newLogsHeight);
    }
  },

  // Arrêt du redimensionnement de la console (existant)
  stopResize: function() {
    this.isResizing = false;
    document.removeEventListener('mousemove', this.resize);
    document.removeEventListener('mouseup', this.stopResize);
  },

  // Nouveau : Arrêt du redimensionnement des éditeurs
  stopResizeEditors: function() {
    this.isResizingEditors = false;
    document.removeEventListener('mousemove', this.resizeEditors);
    document.removeEventListener('mouseup', this.stopResizeEditors);
  },

  refreshEditors: function() {
    if (this.mainEditor) {
      this.mainEditor.refresh();
    }
    if (this.otherEditor) {
      this.otherEditor.refresh();
    }
  },


  _logQueue: [],
  _logFlushTimer: null,
  MAX_LOG_ENTRIES: 500,

  // Ajout des logs dans la console
  appendLog(message, color) {
    if (message.includes('Traceback')) {
      message = this.formatErrorMessage(message);
    }
    this._logQueue.push({ message, color });
    if (!this._logFlushTimer) {
      this._logFlushTimer = setTimeout(() => this._flushLogs(), 50);
    }
  },

  _flushLogs() {
    this._logFlushTimer = null;
    if (!this._logQueue.length) return;
    const frag = document.createDocumentFragment();
    for (const { message, color } of this._logQueue) {
      const entry = document.createElement('pre');
      entry.className = 'log-entry';
      if (color) entry.style.color = color;
      if (message.includes('Traceback')) {
        entry.classList.add('error-log');
      } else if (!message.includes('>>')) {
        entry.classList.add('help');
      }
      entry.textContent = message;
      frag.appendChild(entry);
    }
    this._logQueue = [];
    // prepend all queued entries in one DOM write
    this.logs.insertBefore(frag, this.logs.firstChild);
    // keep the newest MAX_LOG_ENTRIES (newest first): the console used to keep every line of the
    // session, one <pre> per FoxDot output line, in every open tab
    while (this.logs.childElementCount > this.MAX_LOG_ENTRIES) {
      this.logs.lastElementChild.remove();
    }
    this.logs.scrollTop = 0;
  },

  formatErrorMessage(errorMessage) {
    const lines = errorMessage.split('\n');
    const caretIndex = lines.findIndex(line => line.includes('File "FoxDot", line 1'));
    if (caretIndex) {
        return lines.slice(caretIndex + 1).join('\n');
    } else {
        return errorMessage;
    }
  }
};
