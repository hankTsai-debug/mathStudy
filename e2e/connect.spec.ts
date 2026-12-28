// Math Islands in Kids Playground: the move from GitHub Pages (two origins), the shared corners
// (🏠, 🪙, grown-up area), the optional sign-in and coins for a finished level. /api is mocked here; the
// server itself is tested in src/server/server.test.ts.
import { expect, test, type Page } from '@playwright/test'
import { MOVED_ORIGIN } from '../playwright.config'

const KEY = 'math-study:v1'
const APP = 'http://localhost:5291'
const KIDS = [{ id: 'ann', nickname: '小安' }, { id: 'leo', nickname: '小樂' }]

const card = (page: Page, name: string) =>
  page.locator('.card').filter({ has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) })

async function seed(page: Page, stars: Record<string, number>, origin = APP) {
  await page.addInitScript(([key, value, origin]) => {
    if (location.origin === origin && !sessionStorage.getItem('seeded')) { localStorage.setItem(key, value); sessionStorage.setItem('seeded', '1') }
  }, [KEY, JSON.stringify({ lang: 'zh', voice: false, sfx: false, age: 7, stars }), origin])
}

interface Api { wallet: { ledger: Record<string, { at: number; coins: number; app?: string; task?: string }>; room: object; seeds: object }; puts: number }

/**
 * Mocks /api: `me` as given, and one wallet the PUTs replace (the real server merges and caps).
 * `hold`: the wallet's first GET waits for this promise (a slow network).
 */
async function mockApi(page: Page, me: object, coins = 10, hold?: Promise<void>): Promise<Api> {
  const api: Api = { wallet: { ledger: { old: { at: 1, coins, app: 'flash-cards' } }, room: {}, seeds: {} }, puts: 0 }
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/me') return route.fulfill({ json: me })
    if (url.pathname.startsWith('/api/wallet/')) {
      if (route.request().method() === 'GET' && hold) await hold
      if (route.request().method() === 'PUT') { api.wallet = route.request().postDataJSON(); api.puts++ }
      return route.fulfill({ json: api.wallet })
    }
    return route.fulfill({ status: 404, json: { error: 'Not found' } })
  })
  return api
}

/** Plays 湊十 (seeded as played, so no lesson) with every round right the first time: 3 stars. */
async function playMakeTen(page: Page) {
  await card(page, '十的海灣').click()
  await card(page, '湊十').click()
  for (let round = 0; round < 5; round++) {
    await expect(page.locator('.progress i.done')).toHaveCount(round, { timeout: 15_000 })
    await expect(page.locator('.choice.ok')).toHaveCount(0)
    const value = await page.locator('.stage').first().getAttribute('data-answer')
    await page.locator('.choice').filter({ hasText: new RegExp(`^${value}$`) }).click()
  }
  await expect(page.locator('.big')).toHaveText('⭐⭐⭐', { timeout: 15_000 })
}

test.describe('the move from the old address', () => {
  test('carries the saved stars to the new address, merges them, and clears the link', async ({ page }) => {
    // the old address has 3 levels; this device already has one level on the new address, with more stars
    await seed(page, { 'forest-count': 2, 'forest-line': 1, 'bay-make10': 3 }, MOVED_ORIGIN)
    await page.addInitScript(([key, origin]) => {
      if (location.origin === origin && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ lang: 'zh', voice: false, sfx: false, age: 6, stars: { 'forest-line': 3 } }))
    }, [KEY, APP])
    await page.goto(`${MOVED_ORIGIN}/?stay`)
    await expect(page.locator('h1')).toContainText('數學島搬家了')
    const go = page.locator('#go')
    await expect(go).toHaveAttribute('href', /^http:\/\/localhost:5291\/#import=[A-Za-z0-9_-]+$/)
    await page.screenshot({ path: 'test-results/shots/moved-390.png' })
    await go.click()
    await page.waitForURL(`${APP}/`)
    // the fragment is gone from the address bar and the history entry
    expect(new URL(page.url()).hash).toBe('')
    await expect(page.locator('.bubble')).toHaveText('數學島搬家了，你的 5 顆星星也一起搬過來了！')
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), KEY)
    expect(saved.stars).toEqual({ 'forest-count': 2, 'forest-line': 3, 'bay-make10': 3 })
    expect(saved.age).toBe(6) // this device's own setting stays
    await expect(card(page, '數數森林')).toContainText('⭐ 5/9')
    // opening again changes nothing
    await page.reload()
    expect((await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), KEY)).stars).toEqual(saved.stars)
  })

  test('goes on by itself after a few seconds, for a child who cannot read yet', async ({ page }) => {
    await seed(page, { 'forest-count': 3 }, MOVED_ORIGIN)
    await page.goto(`${MOVED_ORIGIN}/`)
    await page.waitForURL(`${APP}/`, { timeout: 10_000 })
    await expect(card(page, '數數森林')).toContainText('⭐ 3/9')
  })

  test('with nothing saved, links to the plain new address', async ({ page }) => {
    await page.goto(`${MOVED_ORIGIN}/?stay`)
    await expect(page.locator('#go')).toHaveAttribute('href', 'http://localhost:5291/')
    await expect(page.locator('#carry')).toBeHidden()
  })
})

test.describe('Kids Playground corners', () => {
  for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    test(`🏠 and 🪙 do not cover the header at ${size.width}×${size.height}`, async ({ page }) => {
      await page.setViewportSize(size)
      await seed(page, { 'bay-make10': 1 })
      await mockApi(page, { signIn: true, signedIn: false, children: [] })
      await page.goto('/')
      const home = page.locator('[data-kpui="home"]')
      await expect(home).toHaveAttribute('href', 'https://kidsplayground.tw/')
      await expect(page.locator('[data-kpui="sign-in-hint"]')).toBeVisible()
      const corners = [await home.boundingBox(), await page.locator('[data-kpui="sign-in-hint"]').boundingBox()]
      for (const el of [page.locator('header h1'), page.getByRole('button', { name: 'voice' }), page.locator('header .btn').first()]) {
        const b = (await el.boundingBox())!
        for (const c of corners) expect(b.y >= c!.y + c!.height || b.x >= c!.x + c!.width || b.x + b.width <= c!.x, 'no overlap').toBe(true)
      }
      await page.screenshot({ path: `test-results/shots/map-${size.width}.png` })
    })
  }

  test('the grown-up area asks the shared question, then shows the shared links', async ({ page }) => {
    await seed(page, {})
    await page.goto('/')
    await page.getByRole('button', { name: '給大人' }).click()
    const q = await page.locator('.kpui-question, [role="dialog"]').first().innerText()
    const [a, b] = q.match(/(\d+)\s*[×x]\s*(\d+)/)!.slice(1).map(Number)
    expect(a).toBeGreaterThanOrEqual(13)
    expect(b).toBeLessThanOrEqual(19)
    await page.getByRole('dialog').getByRole('textbox').fill(String(a * b))
    await page.getByRole('dialog').getByRole('textbox').press('Enter')
    for (const href of ['https://id.kidsplayground.tw/privacy', 'https://id.kidsplayground.tw/terms', 'https://kidsplayground.tw/parents/#feedback']) {
      await expect(page.getByRole('dialog').locator(`a[href="${href}"]`)).toHaveCount(1)
    }
  })

  test('during a level, 🏠 asks before leaving and 🪙 is not a link', async ({ page }) => {
    await seed(page, { 'bay-make10': 1 })
    await mockApi(page, { signIn: true, signedIn: true, stale: false, children: [KIDS[0]] })
    await page.goto('/')
    await expect(page.locator('a.kpui-coins')).toHaveText(/10/)
    await page.screenshot({ path: 'test-results/shots/map-signed-in-390.png' })
    await card(page, '十的海灣').click()
    await card(page, '湊十').click()
    await expect(page.locator('.progress')).toBeVisible()
    await expect(page.locator('a.kpui-coins')).toHaveCount(0)
    await expect(page.locator('span.kpui-coins')).toHaveText(/10/)
    await page.locator('[data-kpui="home"]').click()
    await expect(page.getByRole('alertdialog')).toContainText('要離開這一關嗎？')
    await page.screenshot({ path: 'test-results/shots/leave-390.png' })
    await page.getByRole('button', { name: '留下來' }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page.locator('.progress')).toBeVisible()
    expect(page.url()).toBe(`${APP}/`)
  })
})

test.describe('coins for a finished level', () => {
  test('a signed-in child earns 3 + 1 per star, once per level a day', async ({ page }) => {
    await seed(page, { 'bay-make10': 1 })
    const api = await mockApi(page, { signIn: true, signedIn: true, stale: false, children: [KIDS[0]] })
    await page.goto('/')
    await expect(page.locator('a.kpui-coins')).toHaveText(/10/)
    await expect(page.locator('a.kpui-coins')).toHaveAttribute('href', /child=ann/)
    await playMakeTen(page)
    await expect(page.locator('.coins')).toHaveText('+6 🪙 金幣，可以到我的小天地用！')
    await expect(page.locator('.kpui-coins')).toHaveText(/16/)
    await page.screenshot({ path: 'test-results/shots/result-coins-390.png' })
    const day = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
    expect(api.wallet.ledger[`t:math-islands:level:bay-make10:${day}`]).toMatchObject({ coins: 6, app: 'math-islands', task: `math-islands:level:bay-make10:${day}` })
    expect(api.puts).toBe(1)
    // the same level again today: no more coins
    await page.getByRole('button', { name: '再玩一次' }).click()
    for (let round = 0; round < 5; round++) {
      await expect(page.locator('.progress i.done')).toHaveCount(round, { timeout: 15_000 })
      await expect(page.locator('.choice.ok')).toHaveCount(0)
      const value = await page.locator('.stage').first().getAttribute('data-answer')
      await page.locator('.choice').filter({ hasText: new RegExp(`^${value}$`) }).click()
    }
    await expect(page.locator('.coins')).toHaveText('這一關今天已經拿過金幣了，換一關試試看！', { timeout: 15_000 })
    await expect(page.locator('.kpui-coins')).toHaveText(/16/)
    expect(api.puts).toBe(1)
  })

  test('signed out earns nothing and shows "sign in to keep your coins"', async ({ page }) => {
    await seed(page, { 'bay-make10': 1 })
    const api = await mockApi(page, { signIn: true, signedIn: false, children: [] })
    await page.goto('/')
    await expect(page.locator('[data-kpui="sign-in-hint"]')).toContainText('登入才能保留金幣')
    await playMakeTen(page)
    await expect(page.locator('.coins')).toHaveCount(0)
    expect(api.puts).toBe(0)
    await page.screenshot({ path: 'test-results/shots/result-signed-out-390.png' })
  })

  test('a level finished before the wallet has loaded still earns, once the wallet is there (N9)', async ({ page }) => {
    await seed(page, { 'bay-make10': 1 })
    let release = () => {}
    const hold = new Promise<void>(r => { release = r })
    const api = await mockApi(page, { signIn: true, signedIn: true, stale: false, children: [KIDS[0]] }, 10, hold)
    await page.goto('/')
    await playMakeTen(page)
    await expect(page.locator('.coins')).toHaveCount(0)
    expect(api.puts).toBe(0)
    release()
    await expect(page.locator('.coins')).toHaveText('+6 🪙 金幣，可以到我的小天地用！')
    await expect(page.locator('.kpui-coins')).toHaveText(/16/)
    expect(api.puts).toBe(1)
  })

  test('after sign-in, "Who is playing?" picks the child whose coins show', async ({ page }) => {
    await seed(page, { 'bay-make10': 1 })
    await mockApi(page, { signIn: true, signedIn: true, stale: false, children: KIDS })
    await page.goto('/#/who')
    await expect(page.locator('.who')).toContainText('誰在玩？')
    expect(new URL(page.url()).hash).toBe('')
    await page.screenshot({ path: 'test-results/shots/who-390.png' })
    await page.getByRole('button', { name: '小樂' }).click()
    await expect(page.locator('a.kpui-coins')).toHaveAttribute('href', /child=leo/)
    await expect(page.locator('.who-chip')).toContainText('小樂')
  })
})

test.describe('stars per child (Q-MI2)', () => {
  test('each child keeps their own stars; a child new on the device starts with its stars from before', async ({ page }) => {
    await seed(page, { 'bay-make10': 1 })
    await mockApi(page, { signIn: true, signedIn: true, stale: false, children: KIDS })
    await page.goto('/#/who')
    await page.getByRole('button', { name: '小安' }).click()
    await expect(card(page, '十的海灣')).toContainText('⭐ 1/9')
    await playMakeTen(page)
    await page.getByRole('button', { name: '回去', exact: true }).click()
    await page.getByRole('button', { name: 'back' }).click()
    await expect(card(page, '十的海灣')).toContainText('⭐ 3/9')
    // 小樂 has not played here since the stars were shared: he starts with a copy of them, not 小安's new stars
    await page.locator('.who-chip').click()
    await page.getByRole('button', { name: '小樂' }).click()
    await expect(card(page, '十的海灣')).toContainText('⭐ 1/9')
    await expect(page.locator('a.kpui-coins')).toHaveAttribute('href', /child=leo/)
    await page.screenshot({ path: 'test-results/shots/stars-per-child-390.png' })
    await page.locator('.who-chip').click()
    await page.getByRole('button', { name: '小安' }).click()
    await expect(card(page, '十的海灣')).toContainText('⭐ 3/9')
    // playing signed out uses the device's shared stars, which did not change
    await page.locator('.who-chip').click()
    await page.getByRole('button', { name: '直接玩（不拿金幣）' }).click()
    await expect(card(page, '十的海灣')).toContainText('⭐ 1/9')
    const store = await page.evaluate(key => ({ shared: JSON.parse(localStorage.getItem(key)!).stars, ann: JSON.parse(localStorage.getItem('math-study:stars:ann')!), leo: JSON.parse(localStorage.getItem('math-study:stars:leo')!) }), KEY)
    expect(store).toEqual({ shared: { 'bay-make10': 1 }, ann: { 'bay-make10': 3 }, leo: { 'bay-make10': 1 } })
  })
})

test('the map has no "dev build" note any more (N10)', async ({ page }) => {
  await seed(page, {})
  await page.goto('/')
  await expect(card(page, '數數森林')).toBeVisible()
  await expect(page.getByText('開發版')).toHaveCount(0)
})

test('with no server (vite dev, the old address), there is no badge and no sign-in', async ({ page }) => {
  await seed(page, {})
  await page.goto('/')
  await expect(page.locator('[data-kpui="home"]')).toBeVisible()
  await expect(page.locator('[data-kpui="sign-in-hint"], .kpui-coins')).toHaveCount(0)
})
