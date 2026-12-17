// WA Gateway uses an installed Chrome/Chromium via PUPPETEER_EXECUTABLE_PATH.
// Avoid a redundant browser download during npm install (including workspaces).
module.exports = {
  skipDownload: true,
};
