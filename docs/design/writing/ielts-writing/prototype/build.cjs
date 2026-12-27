// Isolated HTML artifact. Uses only the checkout's existing frontend dependencies.
const fs = require('node:fs'),
  path = require('node:path'),
  { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../../../../..'),
  app = path.join(root, 'apps/english-world');
const vite = createRequire(require.resolve('vite/package.json', { paths: [app] }));
const { buildSync } = vite('esbuild');
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const theme = fs
  .readFileSync(path.join(app, 'src/theme/theme.css'), 'utf8')
  .split('html[data-theme="dark"] body')[0];
const css = theme + '\n' + read('src/style.css') + '\n' + read('src/journal.css');
const icon =
  'data:image/png;base64,' +
  fs.readFileSync(path.join(app, 'public/brand/freewing-favicon.png')).toString('base64');
const script = buildSync({
  absWorkingDir: __dirname,
  entryPoints: ['src/main.jsx'],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'iife',
  target: ['safari16', 'chrome112'],
  minify: true,
  jsx: 'automatic',
  nodePaths: [path.join(app, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"', BRAND_ICON: JSON.stringify(icon) },
}).outputFiles[0].text;
fs.writeFileSync(
  path.join(__dirname, 'index.html'),
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';script-src \'unsafe-inline\';style-src \'unsafe-inline\';img-src data: blob:; connect-src \'none\';base-uri \'none\';form-action \'none\'"><title>写作 · Freewing 交互原型</title><link rel="icon" href="' +
    icon +
    '"><style>' +
    css +
    '</style></head><body><div id="root"></div><script>' +
    script.replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>',
);
console.log('Built prototype/index.html', Math.round(script.length / 1024), 'KB JS');
