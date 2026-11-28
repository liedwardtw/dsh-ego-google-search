// ego-browser helpers (taskSpace, listTaskSpaces) are injected as globals.
const task = await taskSpace('dsh-v2-settings-check')
const page = task.page('p1')
const base = 'http://127.0.0.1:61957'

try {
  await page.goto(base + '/', { timeout: 30000 })
  await page.waitForTimeout(2500)
  const info = await page.evaluate(() => ({
    url: location.href,
    title: document.title,
    text: (document.body?.innerText || '').slice(0, 600),
  }))
  console.log('GUI_HOME:' + JSON.stringify(info))
} catch (e) {
  console.log('GUI_ERR:' + (e && e.message ? e.message : String(e)))
}
