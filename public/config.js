// Runtime configuration for the LOCAL live server.
// scripts/export-static.mjs overwrites dist/config.js with the static-site configuration.
window.RADAR_CONFIG = {
  static: false,
  dataUrl: '/api/models',
  statusUrl: '/api/status',
  refreshUrl: '/api/refresh',
  eventsUrl: '/api/events',
};
