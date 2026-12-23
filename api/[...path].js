'use strict';
/* Vercel serverless entry: all /api/* routes reuse the exact same handler as server.js.
   Static Arabic UI is served by Vercel from public/index.html. */
module.exports = require('../server.js');
