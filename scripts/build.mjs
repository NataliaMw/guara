import { build } from 'esbuild'
import { cp, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

await mkdir(`${root}dist`, { recursive: true })
await cp(`${root}public`, `${root}dist`, { recursive: true })
await build({
  entryPoints: [`${root}src/main.ts`],
  outfile: `${root}dist/app.js`,
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: !process.env.READABLE,
})
console.log('built dist/')
