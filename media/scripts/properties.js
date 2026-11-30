(function () {
  const vscode = acquireVsCodeApi();

  const appEl = document.getElementById('app');
  const iconEl = document.getElementById('resource-icon');
  const nameEl = document.getElementById('resource-name');
  const typeEl = document.getElementById('resource-type');
  const bodyEl = document.getElementById('panel-body');
  const refreshBtn = document.getElementById('refresh-btn');
  const closeBtn = document.getElementById('close-btn');

  const copyFeedbackTimers = new Map();

  const dateFormatter = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  function clearElement(el) {
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function createSvgIcon(kind) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'currentColor');

    const path = document.createElementNS(svgNS, 'path');
    if (kind === 'directory') {
      path.setAttribute(
        'd',
        'M1.5 2.5A1.5 1.5 0 0 1 3 1h3.293l1.353 1.354a.5.5 0 0 0 .354.146H13a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5v-10zM3 2a.5.5 0 0 0-.5.5v10a.5.5 0 0 0 .5.5h10a.5.5 0 0 0 .5-.5V4a.5.5 0 0 0-.5-.5H8a1.5 1.5 0 0 1-1.06-.44L5.88 2H3z'
      );
    } else if (kind === 'symlink') {
      path.setAttribute(
        'd',
        'M9.5 2h4a.5.5 0 0 1 .5.5v4h-1V3.707l-4.646 4.647-.708-.708L12.293 3H9.5V2zM3 4.5A1.5 1.5 0 0 1 4.5 3H8v1H4.5a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .5.5h7a.5.5 0 0 0 .5-.5V8h1v3.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 11.5v-7z'
      );
    } else {
      path.setAttribute(
        'd',
        'M3.5 1.5A1.5 1.5 0 0 1 5 0h4.586a1.5 1.5 0 0 1 1.06.44l2.915 2.914a1.5 1.5 0 0 1 .439 1.06V14.5A1.5 1.5 0 0 1 12.5 16h-7A1.5 1.5 0 0 1 4 14.5v-13zM5 1a.5.5 0 0 0-.5.5v13a.5.5 0 0 0 .5.5h7.5a.5.5 0 0 0 .5-.5V5h-3A1.5 1.5 0 0 1 8.5 3.5V1H5zm4.5.207V3.5a.5.5 0 0 0 .5.5h2.293L9.5 1.207z'
      );
    }
    svg.appendChild(path);
    return svg;
  }

  function createCopyIcon() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');

    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute(
      'd',
      'M4 4l1-1h5.414L14 6.586V14l-1 1H5l-1-1V4zm9 3l-3-3H5v10h8V7zM3 1H11v1H3v10H2V2l1-1z'
    );
    svg.appendChild(path);
    return svg;
  }

  function setIcon(kind) {
    if (!iconEl) {
      return;
    }
    clearElement(iconEl);
    iconEl.appendChild(createSvgIcon(kind));
  }

  function formatKindLabel(kind) {
    switch (kind) {
      case 'file':
        return 'File';
      case 'directory':
        return 'Folder';
      case 'symlink':
        return 'Symbolic Link';
      default:
        return 'Special Resource';
    }
  }

  function formatTimestamp(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) {
      return { text: 'Unavailable', muted: true };
    }
    return { text: dateFormatter.format(new Date(ms)), muted: false };
  }

  function formatBoolean(value) {
    return value ? 'Yes' : 'No';
  }

  function formatPermissions(permissions) {
    if (!permissions) {
      return { text: 'Unavailable', muted: true };
    }

    const parts = [
      permissions.readable ? 'Readable' : 'Not readable',
      permissions.writable ? 'Writable' : 'Not writable',
    ];
    if (typeof permissions.executable === 'boolean') {
      parts.push(permissions.executable ? 'Executable' : 'Not executable');
    }

    let subnote = permissions.note || '';
    if (permissions.detailedSupported && permissions.posixMode) {
      subnote = `POSIX ${permissions.posixMode.octal} (${permissions.posixMode.symbolic})`;
    }

    return { text: parts.join(' • '), subnote, muted: false };
  }

  function formatOwner(owner) {
    if (!owner || !owner.supported) {
      return {
        text: (owner && owner.reason) || 'Not available on this platform',
        muted: true,
      };
    }
    return { text: `UID ${owner.uid}, GID ${owner.gid}`, muted: false };
  }

  function formatSymlink(meta) {
    if (!meta.isSymbolicLink) {
      return { text: 'No', muted: false };
    }
    if (meta.symlinkTarget) {
      const targetState = meta.symlinkTargetExists === false ? ' (broken target)' : '';
      return {
        text: `Yes → ${meta.symlinkTarget}${targetState}`,
        muted: false,
      };
    }
    return { text: 'Yes', muted: false };
  }

  function createCopyButton(field, label) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy-btn';
    btn.dataset.copyField = field;
    btn.setAttribute('aria-label', `Copy ${label}`);
    btn.title = `Copy ${label}`;
    btn.appendChild(createCopyIcon());

    const labelSpan = document.createElement('span');
    labelSpan.className = 'copy-btn-text';
    btn.appendChild(labelSpan);

    btn.addEventListener('click', () => {
      vscode.postMessage({ type: 'copy', field });
    });

    return btn;
  }

  function showCopiedFeedback(field) {
    const btn = bodyEl ? bodyEl.querySelector(`button[data-copy-field="${field}"]`) : null;
    if (!btn) {
      return;
    }

    const existingTimer = copyFeedbackTimers.get(field);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    btn.classList.add('is-copied');
    const textEl = btn.querySelector('.copy-btn-text');
    if (textEl) {
      textEl.textContent = 'Copied';
    }

    const timer = setTimeout(() => {
      btn.classList.remove('is-copied');
      if (textEl) {
        textEl.textContent = '';
      }
      copyFeedbackTimers.delete(field);
    }, 1800);

    copyFeedbackTimers.set(field, timer);
  }

  function createRow(label, valueSpec) {
    const row = document.createElement('div');
    row.className = 'prop-row';

    const dt = document.createElement('dt');
    dt.className = 'prop-label';
    dt.textContent = label;

    const dd = document.createElement('dd');
    dd.className = 'prop-value';
    if (valueSpec.muted) {
      dd.classList.add('prop-value-muted');
    }
    if (valueSpec.mono) {
      dd.classList.add('prop-value-mono');
    }

    const valueRow = document.createElement('div');
    valueRow.className = 'prop-value-row';

    const contentWrap = document.createElement('div');
    contentWrap.className = 'prop-value-content';

    if (valueSpec.id) {
      contentWrap.id = valueSpec.id;
    }

    if (valueSpec.action) {
      const linkBtn = document.createElement('button');
      linkBtn.type = 'button';
      linkBtn.className = 'link-btn';
      linkBtn.textContent = valueSpec.text;
      linkBtn.title = valueSpec.actionTitle || valueSpec.text;
      linkBtn.setAttribute('aria-label', valueSpec.actionTitle || valueSpec.text);
      linkBtn.addEventListener('click', () => {
        vscode.postMessage({ type: valueSpec.action });
      });
      contentWrap.appendChild(linkBtn);
    } else {
      const textSpan = document.createElement('span');
      textSpan.textContent = valueSpec.text;
      contentWrap.appendChild(textSpan);
    }

    if (valueSpec.subnote) {
      const sub = document.createElement('span');
      sub.className = 'prop-subnote';
      sub.textContent = valueSpec.subnote;
      contentWrap.appendChild(sub);
    }

    valueRow.appendChild(contentWrap);

    if (valueSpec.copyField) {
      valueRow.appendChild(createCopyButton(valueSpec.copyField, label));
    }

    dd.appendChild(valueRow);
    row.appendChild(dt);
    row.appendChild(dd);
    return row;
  }

  function createSection(title, rows) {
    const section = document.createElement('section');
    section.className = 'prop-section';

    const heading = document.createElement('h2');
    heading.className = 'section-title';
    heading.textContent = title;

    const list = document.createElement('dl');
    list.className = 'prop-list';
    for (const [label, spec] of rows) {
      list.appendChild(createRow(label, spec));
    }

    section.appendChild(heading);
    section.appendChild(list);
    return section;
  }

  function buildDateRows(timestamps) {
    const ts = timestamps || {};
    return [
      ['Created', formatTimestamp(ts.birthtimeMs)],
      ['Modified', formatTimestamp(ts.mtimeMs)],
      ['Accessed', formatTimestamp(ts.atimeMs)],
      ['Changed', formatTimestamp(ts.ctimeMs)],
    ];
  }

  function renderFileMetadata(meta) {
    const extText = meta.extension ? meta.extension : 'None';
    const mimeSpec = meta.mime
      ? {
          text: meta.mime.mimeType,
          subnote: 'Extension-inferred (not content-verified)',
          muted: false,
        }
      : { text: 'Unavailable', muted: true };

    bodyEl.appendChild(
      createSection('Identification', [
        ['Name', { text: meta.name, copyField: 'name' }],
        ['File type', { text: formatKindLabel(meta.kind) }],
        [
          'File extension',
          {
            text: extText,
            muted: !meta.extension,
            copyField: meta.extension ? 'extension' : undefined,
          },
        ],
        ['MIME / media type', mimeSpec],
      ])
    );

    bodyEl.appendChild(
      createSection('Location', [
        [
          'Directory',
          {
            text: meta.parentDirectory,
            mono: true,
            action: 'openDirectory',
            actionTitle: 'Open directory in system file manager',
            copyField: 'directory',
          },
        ],
        [
          'Full path',
          {
            text: meta.fullPath,
            mono: true,
            action: 'revealResource',
            actionTitle: 'Reveal file in system file manager',
            copyField: 'fullPath',
          },
        ],
      ])
    );

    bodyEl.appendChild(
      createSection('Size', [
        [
          'Exact size',
          {
            text: `${meta.sizeBytes.toLocaleString()} bytes`,
            copyField: 'exactSize',
          },
        ],
        ['Human-readable size', { text: meta.formattedSize }],
      ])
    );

    bodyEl.appendChild(createSection('Dates', buildDateRows(meta.timestamps)));

    bodyEl.appendChild(
      createSection('Attributes', [
        ['Hidden', { text: formatBoolean(meta.isHidden) }],
        ['Read-only', { text: formatBoolean(meta.permissions && meta.permissions.isReadOnly) }],
        ['Symbolic link', formatSymlink(meta)],
        ['Permissions', formatPermissions(meta.permissions)],
        ['Owner', formatOwner(meta.owner)],
      ])
    );
  }

  function renderFolderMetadata(meta) {
    bodyEl.appendChild(
      createSection('Identification', [
        ['Folder name', { text: meta.name, copyField: 'name' }],
        ['Resource type', { text: formatKindLabel(meta.kind) }],
      ])
    );

    bodyEl.appendChild(
      createSection('Location', [
        [
          'Parent directory',
          {
            text: meta.parentDirectory,
            mono: true,
            action: 'openDirectory',
            actionTitle: 'Open parent directory in system file manager',
            copyField: 'directory',
          },
        ],
        [
          'Full path',
          {
            text: meta.fullPath,
            mono: true,
            action: 'revealResource',
            actionTitle: 'Reveal folder in system file manager',
            copyField: 'fullPath',
          },
        ],
      ])
    );

    const totalSizeSpec =
      typeof meta.sizeBytes === 'number' && meta.formattedSize
        ? { id: 'folder-total-size', text: `${meta.formattedSize} (${meta.sizeBytes.toLocaleString()} bytes)` }
        : { id: 'folder-total-size', text: 'Calculating...', muted: true };

    const fileCountSpec =
      typeof meta.fileCount === 'number'
        ? { id: 'folder-file-count', text: meta.fileCount.toLocaleString() }
        : { id: 'folder-file-count', text: 'Calculating...', muted: true };

    const folderCountSpec =
      typeof meta.folderCount === 'number'
        ? { id: 'folder-folder-count', text: meta.folderCount.toLocaleString() }
        : { id: 'folder-folder-count', text: 'Calculating...', muted: true };

    bodyEl.appendChild(
      createSection('Contents', [
        ['Total size', totalSizeSpec],
        ['File count', fileCountSpec],
        ['Subfolder count', folderCountSpec],
        ['Analysis status', { id: 'folder-analysis-status', text: 'Calculating...', muted: true }],
      ])
    );

    bodyEl.appendChild(createSection('Dates', buildDateRows(meta.timestamps)));

    bodyEl.appendChild(
      createSection('Attributes', [
        ['Hidden', { text: formatBoolean(meta.isHidden) }],
        ['Permissions', formatPermissions(meta.permissions)],
        ['Owner', formatOwner(meta.owner)],
        ['Symbolic link', formatSymlink(meta)],
      ])
    );
  }

  function renderSpecialMetadata(meta) {
    bodyEl.appendChild(
      createSection('Identification', [
        ['Name', { text: meta.name, copyField: 'name' }],
        ['Resource type', { text: formatKindLabel(meta.kind) }],
        [
          'Full path',
          {
            text: meta.fullPath,
            mono: true,
            action: 'revealResource',
            actionTitle: 'Reveal resource in system file manager',
            copyField: 'fullPath',
          },
        ],
        [
          'Parent directory',
          {
            text: meta.parentDirectory,
            mono: true,
            action: 'openDirectory',
            actionTitle: 'Open parent directory in system file manager',
            copyField: 'directory',
          },
        ],
      ])
    );

    bodyEl.appendChild(createSection('Dates', buildDateRows(meta.timestamps)));

    bodyEl.appendChild(
      createSection('Attributes', [
        ['Hidden', { text: formatBoolean(meta.isHidden) }],
        ['Read-only', { text: formatBoolean(meta.permissions && meta.permissions.isReadOnly) }],
        ['Symbolic link', formatSymlink(meta)],
        ['Permissions', formatPermissions(meta.permissions)],
        ['Owner', formatOwner(meta.owner)],
      ])
    );
  }

  function renderLoading(pathText, isRefresh) {
    if (appEl) {
      appEl.dataset.state = isRefresh ? 'refreshing' : 'loading';
    }
    if (refreshBtn) {
      refreshBtn.disabled = true;
    }

    if (isRefresh && bodyEl && bodyEl.children.length > 0) {
      const existingBanner = bodyEl.querySelector('.refresh-banner');
      if (!existingBanner) {
        const banner = document.createElement('div');
        banner.className = 'refresh-banner';
        banner.textContent = 'Refreshing filesystem metadata...';
        bodyEl.insertBefore(banner, bodyEl.firstChild);
      }
      return;
    }

    setIcon('file');
    if (nameEl) {
      nameEl.textContent = 'Loading properties...';
    }
    if (typeEl) {
      typeEl.textContent = pathText || 'Reading filesystem metadata';
    }
    if (bodyEl) {
      clearElement(bodyEl);
      const box = document.createElement('div');
      box.className = 'status-box';
      const msg = document.createElement('p');
      msg.className = 'status-message';
      msg.textContent = 'Reading filesystem metadata...';
      box.appendChild(msg);
      bodyEl.appendChild(box);
    }
  }

  function renderError(message, pathText) {
    if (appEl) {
      appEl.dataset.state = 'error';
    }
    if (refreshBtn) {
      refreshBtn.disabled = false;
    }
    setIcon('file');
    if (nameEl) {
      nameEl.textContent = 'Unable to load properties';
    }
    if (typeEl) {
      typeEl.textContent = pathText || 'Filesystem error';
    }
    if (bodyEl) {
      clearElement(bodyEl);
      const box = document.createElement('div');
      box.className = 'status-box status-box-error';
      const title = document.createElement('p');
      title.className = 'status-title';
      title.textContent = 'Properties Unavailable';
      const msg = document.createElement('p');
      msg.className = 'status-message';
      msg.textContent = message || 'An unexpected error occurred while reading properties.';
      box.appendChild(title);
      box.appendChild(msg);
      bodyEl.appendChild(box);
    }
  }

  function renderLoaded(meta) {
    const previousScrollY = window.scrollY;
    if (appEl) {
      appEl.dataset.state = 'loaded';
    }
    if (refreshBtn) {
      refreshBtn.disabled = false;
    }
    if (!meta || !bodyEl) {
      renderError('No metadata was returned for this resource.');
      return;
    }

    setIcon(meta.kind);
    if (nameEl) {
      nameEl.textContent = meta.name;
    }
    if (typeEl) {
      typeEl.textContent = formatKindLabel(meta.kind);
    }

    clearElement(bodyEl);
    if (meta.kind === 'file') {
      renderFileMetadata(meta);
    } else if (meta.kind === 'directory') {
      renderFolderMetadata(meta);
    } else {
      renderSpecialMetadata(meta);
    }

    window.scrollTo(0, previousScrollY);
  }

  function updateFolderAnalysis(analysis) {
    if (!analysis || !bodyEl) {
      return;
    }

    const sizeEl = document.getElementById('folder-total-size');
    const filesEl = document.getElementById('folder-file-count');
    const foldersEl = document.getElementById('folder-folder-count');
    const statusEl = document.getElementById('folder-analysis-status');

    if (!sizeEl || !filesEl || !foldersEl || !statusEl) {
      return;
    }

    const isError = analysis.status === 'error';

    sizeEl.classList.toggle('prop-value-muted', isError);
    filesEl.classList.toggle('prop-value-muted', isError);
    foldersEl.classList.toggle('prop-value-muted', isError);

    sizeEl.textContent = isError
      ? 'Unavailable'
      : `${analysis.formattedTotalSize} (${analysis.totalSizeBytes.toLocaleString()} bytes)`;
    filesEl.textContent = isError ? 'Unavailable' : analysis.fileCount.toLocaleString();
    foldersEl.textContent = isError ? 'Unavailable' : analysis.folderCount.toLocaleString();

    clearElement(statusEl);
    if (statusEl.parentElement) {
      statusEl.parentElement.classList.remove('prop-value-muted');
    }

    const wrap = document.createElement('div');
    wrap.className = 'analysis-status-wrap';

    const statusText = document.createElement('span');
    if (analysis.status === 'calculating') {
      statusText.textContent = 'Calculating...';
    } else if (analysis.status === 'completed') {
      statusText.textContent =
        analysis.symlinkCount > 0
          ? `Completed (${analysis.symlinkCount.toLocaleString()} symbolic link(s) not followed)`
          : 'Completed';
    } else if (analysis.status === 'partial') {
      statusText.className = 'status-badge-partial';
      statusText.textContent = `Partial result (${analysis.skippedCount.toLocaleString()} inaccessible or missing entry/entries skipped)`;
    } else if (analysis.status === 'cancelled') {
      statusText.className = 'status-badge-partial';
      statusText.textContent = 'Cancelled (partial counts shown)';
    } else {
      statusText.className = 'status-badge-error';
      statusText.textContent = analysis.errorMessage || 'Calculation failed';
    }
    wrap.appendChild(statusText);

    if (analysis.status === 'calculating') {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary btn-compact';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.setAttribute('aria-label', 'Cancel folder size calculation');
      cancelBtn.title = 'Cancel folder size calculation';
      cancelBtn.addEventListener('click', () => {
        cancelBtn.disabled = true;
        vscode.postMessage({ type: 'cancelFolderAnalysis' });
      });
      wrap.appendChild(cancelBtn);
    }

    statusEl.appendChild(wrap);
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') {
      return;
    }
    if (msg.type === 'loading') {
      renderLoading(msg.path, Boolean(msg.isRefresh));
    } else if (msg.type === 'loaded') {
      renderLoaded(msg.metadata);
    } else if (msg.type === 'error') {
      renderError(msg.message, msg.path);
    } else if (msg.type === 'copied' && msg.field) {
      showCopiedFeedback(msg.field);
    } else if (msg.type === 'folderAnalysis' && msg.analysis) {
      updateFolderAnalysis(msg.analysis);
    }
  });

  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      vscode.postMessage({ type: 'refresh' });
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      vscode.postMessage({ type: 'close' });
    });
  }

  vscode.postMessage({ type: 'ready' });
})();
