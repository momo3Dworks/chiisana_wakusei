import puppeteer from 'puppeteer-core'
const [url, out, w = '1280', h = '720', wait = '6000'] = process.argv.slice(2)
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-features=Vulkan', `--window-size=${w},${h}`],
})
const page = await browser.newPage()
await page.setViewport({ width: +w, height: +h })
const logs = []
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`.slice(0, 1500)))
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`.slice(0, 1500)))
await page.goto(url, { waitUntil: 'load', timeout: 60000 })
await new Promise((r) => setTimeout(r, +wait))
const mouse = process.env.SHOT_MOUSE
if (mouse) {
  for (const step of mouse.split(';')) {
    const [x, y, click] = step.split(',')
    await page.mouse.move(+x, +y, { steps: 6 })
    if (click) await page.mouse.click(+x, +y)
    await new Promise((r) => setTimeout(r, 120))
  }
  await new Promise((r) => setTimeout(r, 700))
}
const extra = process.env.SHOT_EVAL
if (extra) { try { console.log('eval:', JSON.stringify(await page.evaluate(extra))) } catch (e) { console.log('eval err', e.message) } await new Promise((r) => setTimeout(r, 1500)) }
await page.screenshot({ path: out })
console.log([...new Set(logs)].slice(0, 40).join('\n'))
await browser.close()
