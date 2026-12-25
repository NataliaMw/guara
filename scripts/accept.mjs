export default async (page) => {
  const report = (name, value) => console.log(`${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
  await page.size(390, 844, true)
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await page.open('?date=2026-12-25&voyage=1')
  await page.sleep(2500)
  await page.run('guara.wait(1.5)')
  const sunk = []
  for (let i = 0; i < 7; i++) {
    const rect = (await page.run('guara.boards()'))[i]
    const x = rect.x + rect.width / 2
    const y = rect.y + rect.height / 2
    const before = (await page.run('guara.state()')).depths[i]
    const goal = before > 0.8 ? -90 : 90
    const touch = (type, dy) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }] })
    await touch('touchStart', 0)
    for (let k = 1; k <= 6; k++) {
      await touch('touchMove', (goal * k) / 6)
      await page.sleep(20)
    }
    await touch('touchEnd', 0)
    await page.run('guara.wait(1)')
    const after = (await page.run('guara.state()')).depths[i]
    sunk.push({ board: i + 1, size: `${Math.round(rect.width)}x${Math.round(rect.height)}`, before, after })
  }
  report('touch drag on each board at 390', sunk)
  report('page scrolled after dragging', await page.run('[window.scrollX, window.scrollY, document.documentElement.scrollHeight]'))
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false })

  await page.size(1440, 900)
  await page.open('?date=2026-12-25')
  await page.sleep(2500)
  report('visible elements in play', await page.run(`[...document.querySelectorAll('body *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2 && !e.closest('svg, .unseen') && getComputedStyle(e).display !== 'none' }).map((e) => e.tagName.toLowerCase() + '#' + e.id)`))
  await page.key('1', 'Digit1', 49)
  for (let i = 0; i < 6; i++) await page.key('ArrowDown', 'ArrowDown', 40)
  await page.run('guara.wait(2)')
  report('bow centre depth after keyboard', (await page.run('guara.state()')).depths[0])
  await page.shot('keyboard')

  await page.open('?date=2026-12-25')
  await page.sleep(2500)
  const points = await page.run('guara.openWater()')
  const { data } = await page.send('Page.captureScreenshot', { format: 'png' })
  report('open river pixels', await page.run(`new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      const hues = ${JSON.stringify(points)}.map(({ x, y }) => {
        const [r, g, b] = context.getImageData(x, y, 1, 1).data
        const max = Math.max(r, g, b)
        const span = max - Math.min(r, g, b) || 1
        const h = max === r ? ((g - b) / span) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4
        return Math.round((h * 60 + 360) % 360)
      })
      hues.sort((a, b) => a - b)
      resolve({ samples: hues.length, lowest: hues[0], median: hues[hues.length >> 1], highest: hues[hues.length - 1], inRange: hues.filter((h) => h >= 20 && h <= 45).length })
    }
    image.src = 'data:image/png;base64,${data}'
  })`))

  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await page.open('?date=2026-12-25')
  await page.sleep(2000)
  await page.shot('reduced')
  report('reduced motion loaded', (await page.run('guara.state()')).mode)
  await page.send('Emulation.setEmulatedMedia', { features: [] })

  await page.open('?date=2026-12-25')
  await page.sleep(3000)
  report('renderer', await page.run('guara.renderer'))
  report('forced frames at 1440x900, ms', await page.run('guara.bench(120)'))
  report('animation frame interval median and p95, ms', await page.run('new Promise(r => { const t = []; let last; const f = (now) => { if (last) t.push(now - last); last = now; if (t.length < 180) requestAnimationFrame(f); else { t.sort((a,b)=>a-b); r([t[90], t[171]]) } }; requestAnimationFrame(f) })'))
  report('render scale after that', await page.run('guara.quality()'))

  await page.open('?date=2026-12-25&flat')
  await page.sleep(2000)
  await page.shot('flat')
  report('fallback renderer', await page.run('guara.renderer'))
}
