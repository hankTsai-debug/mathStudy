// Builds only the "Math Islands has moved" page (moved/index.html) for the old GitHub Pages address.
//   MOVED_TO=https://math-islands.pages.dev/ npx vite build --config vite.moved.config.ts --base=/mathStudy/
// The output (dist-moved/) is the whole old site: index.html, plus 404.html so any old path lands on it.
//
// No import from 'vite' or any other package, on purpose: the GitHub Actions job builds this page with a
// separate Vite install, because `npm ci` there cannot fetch the private @kidsplayground packages.
import { copyFileSync } from 'node:fs'
import { resolve } from 'node:path'

const movedTo = process.env.MOVED_TO
if (!movedTo || !/^https?:\/\/[^/]+\/$/.test(movedTo)) throw new Error('Set MOVED_TO to the new address, like https://math-islands.pages.dev/ (with the last /).')

const here = import.meta.dirname

export default {
  root: resolve(here, 'moved'),
  publicDir: false,
  define: { 'import.meta.env.VITE_MOVED_TO': JSON.stringify(movedTo) },
  build: { outDir: resolve(here, 'dist-moved'), emptyOutDir: true },
  plugins: [{
    name: 'moved-404',
    closeBundle() {
      copyFileSync(resolve(here, 'dist-moved/index.html'), resolve(here, 'dist-moved/404.html'))
    },
  }],
}
