(function () {
  const vscode = acquireVsCodeApi();

  const appEl = document.getElementById('app');
  const iconEl = document.getElementById('resource-icon');
  const nameEl = document.getElementById('resource-name');
  const typeEl = document.getElementById('resource-type');
  const bodyEl = document.getElementById('panel-body');
  const refreshBtn = document.getElementById('refresh-btn');
  const closeBtn = document.getElementById('close-btn');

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
    dd.textContent = valueSpec.text;

    if (valueSpec.subnote) {
      const sub = document.createElement('span');
      sub.className = 'prop-subnote';
      sub.textContent = valueSpec.subnote;
      dd.appendChild(sub);
    }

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
        ['Name', { text: meta.name }],
        ['File type', { text: formatKindLabel(meta.kind) }],
        ['File extension', { text: extText, muted: !meta.extension }],
        ['MIME / media type', mimeSpec],
      ])
    );

    bodyEl.appendChild(
      createSection('Location', [
        ['Directory', { text: meta.parentDirectory, mono: true }],
        ['Full path', { text: meta.fullPath, mono: true }],
      ])
    );

    bodyEl.appendChild(
      createSection('Size', [
        ['Exact size', { text: `${meta.sizeBytes.toLocaleString()} bytes` }],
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
        ['Folder name', { text: meta.name }],
        ['Resource type', { text: formatKindLabel(meta.kind) }],
      ])
    );

    bodyEl.appendChild(
      createSection('Location', [
        ['Parent directory', { text: meta.parentDirectory, mono: true }],
        ['Full path', { text: meta.fullPath, mono: true }],
      ])
    );

    const totalSizeSpec =
      typeof meta.sizeBytes === 'number' && meta.formattedSize
        ? { text: `${meta.formattedSize} (${meta.sizeBytes.toLocaleString()} bytes)` }
        : { text: 'Not yet calculated', muted: true };

    const fileCountSpec =
      typeof meta.fileCount === 'number'
        ? { text: meta.fileCount.toLocaleString() }
        : { text: 'Not yet calculated', muted: true };

    const folderCountSpec =
      typeof meta.folderCount === 'number'
        ? { text: meta.folderCount.toLocaleString() }
        : { text: 'Not yet calculated', muted: true };

    bodyEl.appendChild(
      createSection('Contents', [
        ['Total size', totalSizeSpec],
        ['File count', fileCountSpec],
        ['Subfolder count', folderCountSpec],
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
        ['Name', { text: meta.name }],
        ['Resource type', { text: formatKindLabel(meta.kind) }],
        ['Full path', { text: meta.fullPath, mono: true }],
        ['Parent directory', { text: meta.parentDirectory, mono: true }],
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
