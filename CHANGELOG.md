# Changelog

## 0.1.0

- Initial release of **PropDev** (`Devson1024.propdev`).
- Added Explorer context menu command (`fileProperties.view` / **View Properties**) for local files and folders.
- Implemented dynamic filesystem metadata engine (`lstat`, `access`, `readlink`, extension-inferred MIME types, distinct timestamps).
- Implemented theme-aware, CSP-hardened Properties Webview UI with Light, Dark, and High-Contrast support.
- Added clipboard copy actions, clickable directory/full path OS actions, and live refresh.
- Added asynchronous recursive folder analysis with bounded concurrency, throttled progress, partial-result tracking, and cancellation.
