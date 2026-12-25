const until = async (page, mode) => {
  for (let i = 0; i < 90; i++) {
    if ((await page.run('guara.state().mode')) === mode) return
    await page.sleep(500)
  }
}

export default async (page) => {
  await page.size(1440, 900)
  await page.open('?date=2026-12-25')
  await page.run('guara.helm(52)')
  await page.sleep(3500)
  await page.shot('sailing')
  await page.open('?date=2026-12-25&voyage=2&load')
  await page.sleep(3000)
  await page.shot('loading')
  await page.open('?date=2026-12-25')
  await page.run('guara.helm(220)')
  await until(page, 'chart')
  await page.run('guara.chart()')
  await page.sleep(2500)
  await page.shot('chart')
  await page.size(390, 844, true)
  await page.open('?date=2026-12-25')
  await page.run('guara.helm(40)')
  await page.sleep(3500)
  await page.shot('phone')
}
