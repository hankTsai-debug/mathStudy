// Builds only the "Math Islands has moved" page (moved/index.html) for the old GitHub Pages address.
//   npx vite build --config vite.moved.config.ts --base=/mathStudy/
// MOVED_TO is the new address, by default https://math.kidsplayground.tw/ (the custom domain of the Pages
// project math-islands, Q-MI1); set it only to point the page somewhere else (the e2e tests use localhost).
// The output (dist-moved/) is the whole old site: index.html, plus 404.html so any old path lands on it.
//
// No import from 'vite' or any other package, on purpose: the GitHub Actions job builds this page with a
// separate Vite install, because `npm ci` there cannot fetch the private @kidsplayground packages.
import { copyFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const NEW_ADDRESS = 'https://math.kidsplayground.tw/'
const movedTo = process.env.MOVED_TO || NEW_ADDRESS
if (!/^https?:\/\/[^/]+\/$/.test(movedTo)) throw new Error(`MOVED_TO must be an address like ${NEW_ADDRESS} (with the last /), not ${movedTo}.`)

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
