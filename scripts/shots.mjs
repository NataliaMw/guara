import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const out = process.argv[3] ?? join(root, 'docs')
const script = process.argv[2] ?? join(root, 'scripts', 'readme-shots.mjs')

await mkdir(out, { recursive: true })
const profile = await mkdtemp(join(tmpdir(), 'guara-shot-'))
const browser = spawn(chrome, [
  '--headless=new',
  '--remote-debugging-port=0',
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  '--use-angle=metal',
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  'about:blank',
], { stdio: 'ignore' })

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const portFile = join(profile, 'DevToolsActivePort')
let port = null
for (let i = 0; i < 400 && !port; i++) {
  await sleep(150)
  port = await readFile(portFile, 'utf8').then((text) => text.split('\n')[0]).catch(() => null)
}

const close = async () => {
  browser.kill()
  await sleep(900)
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

if (!port) {
  await close()
  throw new Error('the browser did not open its debugging port')
}

const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
let id = 0
const waiting = new Map()
const problems = []
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data)
  if (message.method === 'Runtime.exceptionThrown') problems.push(message.params.exceptionDetails.exception?.description)
  if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type))
    problems.push(message.params.args.map((a) => a.value ?? a.description).join(' '))
  if (message.method === 'Network.requestWillBeSent' && !/^(file|data):/.test(message.params.request.url))
    problems.push(`outside request ${message.params.request.url}`)
  waiting.get(message.id)?.(message)
})
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    id += 1
    waiting.set(id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)))
    socket.send(JSON.stringify({ id, method, params }))
  })

await send('Runtime.enable')
await send('Page.enable')
await send('Network.enable')

const page = {
  send,
  sleep,
  out,
  problems,
  size: (width, height, mobile = false) =>
    send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile }),
  open: async (query = '') => {
    await send('Page.navigate', { url: `${pathToFileURL(join(root, 'dist', 'index.html'))}${query}` })
    for (let i = 0; i < 100; i++) {
      await sleep(150)
      if (await page.run('typeof window.guara === "object"').catch(() => false)) return
    }
    throw new Error(`did not start: ${problems.join('\n')}`)
  },
  run: async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description)
    return result.result.value
  },
  drag: async (from, to, steps = 8) => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', clickCount: 1 })
    for (let i = 1; i <= steps; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps, button: 'left', buttons: 1 })
      await sleep(16)
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', clickCount: 1 })
  },
  key: async (key, code, keyCode) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, text: key.length === 1 ? key : undefined })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode })
  },
  shot: async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(out, `${name}.png`), Buffer.from(data, 'base64'))
  },
}

try {
  const { default: scenario } = await import(pathToFileURL(script))
  await scenario(page)
} finally {
  if (problems.length) console.log('PROBLEMS\n' + [...new Set(problems)].slice(0, 8).join('\n'))
  socket.close()
  await close()
}
