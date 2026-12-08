'use strict';
// Local preview only: builds the site, then serves dist/ the way Render's static hosting does.
// Run with: npm start   (Render itself never runs this file.)
const express = require('express');
const path = require('path');
const { build } = require('./build');

build();
const PORT = process.env.PORT || 3000;
const DIST = path.join(__dirname, 'dist');
const app = express();
app.disable('x-powered-by');
app.get('/tlevel', (req, res) => res.redirect(301, '/main/'));
app.use('/teacher', (req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});
app.use(express.static(DIST));
app.use((req, res) => res.status(404).sendFile(path.join(DIST, '404.html')));
app.listen(PORT, () => console.log(`Preview at http://localhost:${PORT}`));
