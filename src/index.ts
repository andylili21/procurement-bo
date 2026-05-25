import 'dotenv/config'
import { chromium, BrowserContext, Page } from 'playwright'
import readline from 'readline'
import { loadConfig } from './config'
import { readProcurementItems } from './excel'
import { cleanKeyword, searchProduct, searchBySku, getResultCount, getProductTitles } from './search'
import { selectBestMatch } from './matcher'
import { setQuantity, setDeliveryAddress, clickAddToCart, queryEcommerceStock, selectAvailableSupplier, waitForSuccessModal } from './cart'
import { confirmFinanceModal } from './finance'
import { loadPreviousResults, saveScreenshot, writeResults, appendResult, writeContinuationResults } from './logger'
import { RunResult, ProcurementItem } from './types'

const rl = readline.createInterface({ input: process.stdin, output: process.stdout })

function itemKey(itemName: string, quantity: number): string {
  return `${itemName.trim()}::${quantity}`
}

function askQuestion(question: string): Promise<string> {
  return new Promise(resolve => rl.question(question, resolve))
}

async function waitForManualCartClick(page: Page, item: ProcurementItem): Promise<'added' | 'skipped' | 'quit'> {
  console.log('  请在浏览器右下角点击：已加购物车 / 跳过未加 / 停止')

  await page.evaluate(({ name, quantity }) => {
    const win = globalThis as any
    const doc = win.document
    const existing = doc.getElementById('procurement-bot-manual-panel')
    if (existing) {
      existing.remove()
    }

    win.__procurementBotManualResult = undefined

    const panel = doc.createElement('div')
    panel.id = 'procurement-bot-manual-panel'
    panel.style.cssText = [
      'position:fixed',
      'right:24px',
      'bottom:24px',
      'z-index:2147483647',
      'width:320px',
      'padding:14px',
      'background:#fff',
      'border:2px solid #d40000',
      'box-shadow:0 10px 30px rgba(0,0,0,.22)',
      'font-family:Arial,sans-serif',
      'color:#222',
    ].join(';')

    const title = doc.createElement('div')
    title.textContent = `当前商品 x${quantity}`
    title.style.cssText = 'font-size:14px;font-weight:700;margin-bottom:6px;'

    const product = doc.createElement('div')
    product.textContent = name
    product.style.cssText = 'font-size:13px;line-height:1.4;margin-bottom:12px;max-height:54px;overflow:hidden;'

    const actions = doc.createElement('div')
    actions.style.cssText = 'display:flex;gap:8px;'

    const makeButton = (label: string, result: string, background: string, color = '#fff') => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.style.cssText = [
        'flex:1',
        'height:38px',
        'border:0',
        'cursor:pointer',
        'font-size:14px',
        'font-weight:700',
        `background:${background}`,
        `color:${color}`,
      ].join(';')
      button.onclick = () => {
        win.__procurementBotManualResult = result
        panel.remove()
      }
      return button
    }

    actions.appendChild(makeButton('已加购物车', 'added', '#d40000'))
    actions.appendChild(makeButton('跳过未加', 'skipped', '#666'))
    actions.appendChild(makeButton('停止', 'quit', '#eee', '#222'))

    panel.appendChild(title)
    panel.appendChild(product)
    panel.appendChild(actions)
    doc.body.appendChild(panel)
  }, { name: item.name, quantity: item.quantity })

  const handle = await page.waitForFunction(() => {
    const result = (globalThis as any).__procurementBotManualResult
    return result === 'added' || result === 'skipped' || result === 'quit' ? result : false
  }, undefined, { timeout: 0 })

  return await handle.jsonValue() as 'added' | 'skipped' | 'quit'
}

async function waitForLogin(context: BrowserContext): Promise<void> {
  console.log('\n请在打开的浏览器窗口中完成登录...')
  console.log('登录完成后，在终端按回车继续')
  await askQuestion('> ')

  const pages = context.pages()
  if (pages.length === 0) {
    throw new Error('浏览器中没有任何页面，请确保浏览器窗口未关闭')
  }

  return
}

async function processItem(page: Page, item: ProcurementItem, config: any): Promise<RunResult> {
  const priceStr = item.price != null ? `单价 ¥${item.price.toFixed(2)}，合计 ¥${(item.price * item.quantity).toFixed(2)}` : '无价格信息'
  console.log(`\n====== 处理: ${item.name} (x${item.quantity}) — ${priceStr} ======`)
  if (item.sku) {
    console.log(`  SKU: ${item.sku}`)
  }

  // Search-only mode uses the full cleaned product name for narrower manual results.
  const cleaned = cleanKeyword(item.name)
  const keyword = config.mode === 'searchOnly' ? cleaned : cleaned.slice(0, 10)
  console.log(`  搜索关键词: "${keyword}"`)

  try {
    await searchProduct(page, keyword, config.timeouts.searchWait, config.procurementUrl)

    if (config.mode === 'searchOnly') {
      await page.waitForTimeout(500)
      return {
        status: 'success',
        itemName: item.name,
        quantity: item.quantity,
        step: '搜索',
        reason: '已完成搜索，等待人工处理',
      }
    }

    await page.waitForTimeout(2000)

    const count = await getResultCount(page)
    console.log(`  搜索结果: ${count} 条`)

    if (count > 0) {
      const titles = await getProductTitles(page)
      if (titles.length > 0) {
        console.log(`  找到 ${titles.length} 个候选商品:`)
        for (const t of titles.slice(0, 3)) {
          console.log(`    - ${t}`)
        }

        const { best, ambiguous } = selectBestMatch(titles, item.name, keyword)

        if (best && best.score > 0 && !ambiguous) {
          console.log(`  高置信匹配 (得分: ${best.score}): ${best.title}`)
          return await proceedToCart(page, item, config, best.title)
        } else if (ambiguous) {
          console.log(`  匹配结果不确定 (得分: ${best?.score})，跳过`)
          return {
            status: 'skipped',
            itemName: item.name,
            quantity: item.quantity,
            step: '匹配',
            reason: `多个候选商品，无法确认`,
          }
        }
      }
    }
  } catch (err: any) {
    console.log(`  关键词搜索失败: ${err.message}`)
    // In searchOnly mode, return so waitForManualCartClick is still shown in main().
    if (config.mode === 'searchOnly') {
      await page.waitForTimeout(500)
      return {
        status: 'success',
        itemName: item.name,
        quantity: item.quantity,
        step: '搜索',
        reason: `搜索失败: ${err.message}`,
      }
    }
  }

  // Auto-cart mode may fall back to SKU advanced search. Search-only mode stays manual.
  if (item.sku && config.mode !== 'searchOnly') {
    console.log('  关键词搜索失败，尝试 SKU 高级搜索...')
    try {
      const skuResult = await trySearchAndMatchSku(page, item, config)
      if (skuResult) return skuResult
    } catch (err: any) {
      console.log(`  SKU 搜索失败: ${err.message}`)
      const screenshot = await saveScreenshot(page, 'sku_search', 'failed', item.name)
      return {
        status: 'failed',
        itemName: item.name,
        quantity: item.quantity,
        step: 'SKU 搜索',
        reason: err.message,
        screenshot,
      }
    }
  }

  // searchOnly mode: even with 0 results, return so manual panel is still shown.
  if (config.mode === 'searchOnly') {
    await page.waitForTimeout(500)
    return {
      status: 'success',
      itemName: item.name,
      quantity: item.quantity,
      step: '搜索',
      reason: '搜索无结果，等待人工处理',
    }
  }

  const screenshot = await saveScreenshot(page, 'search', 'failed', item.name)
  return {
    status: 'failed',
    itemName: item.name,
    quantity: item.quantity,
    step: '搜索',
    reason: '关键词搜索无结果',
    screenshot,
  }
}

async function trySearchAndMatchSku(page: Page, item: ProcurementItem, config: any): Promise<RunResult | undefined> {
  await searchBySku(page, item.sku!, config.timeouts.searchWait)

  const count = await getResultCount(page)
  console.log(`  SKU 搜索结果: ${count} 条`)

  if (count === 0) {
    return {
      status: 'failed',
      itemName: item.name,
      quantity: item.quantity,
      step: 'SKU 搜索',
      reason: `SKU ${item.sku} 未找到任何结果`,
    }
  }

  const titles = await getProductTitles(page)
  if (titles.length === 0) {
    return {
      status: 'failed',
      itemName: item.name,
      quantity: item.quantity,
      step: 'SKU 搜索',
      reason: '未提取到商品标题',
    }
  }

  const { best, ambiguous } = selectBestMatch(titles, item.name, item.sku)
  if (!best || ambiguous) {
    return {
      status: 'skipped',
      itemName: item.name,
      quantity: item.quantity,
      step: 'SKU 匹配',
      reason: 'SKU 搜索结果存在多个候选商品，无法按商品名唯一确认',
    }
  }

  console.log(`  SKU 匹配到: ${best.title}`)
  return await proceedToCart(page, item, config, best.title)
}

async function openProductDetail(page: Page, title: string, timeout: number): Promise<Page> {
  console.log('  打开商品详情页...')

  const beforePages = page.context().pages()
  const titlePrefix = title.substring(0, 16)
  const candidates = [
    page.locator('a[href*="/product-detail/"]').filter({ hasText: titlePrefix }).first(),
    page.locator('a').filter({ hasText: titlePrefix }).first(),
    page.locator('text=' + titlePrefix).locator('xpath=ancestor-or-self::a[1]').first(),
    page.locator('text=' + titlePrefix).locator('xpath=ancestor::*[a[contains(@href, "/product-detail/")]][1]//a[contains(@href, "/product-detail/")]').first(),
    page.locator('text=' + titlePrefix).first(),
  ]

  for (const candidate of candidates) {
    try {
      await candidate.waitFor({ state: 'visible', timeout: 3000 })
      await candidate.scrollIntoViewIfNeeded({ timeout }).catch(() => {})
      const popupPromise = page.waitForEvent('popup', { timeout: 5000 }).catch(() => undefined)
      await Promise.all([
        page.waitForURL(/\/product-detail\//, { timeout: 8000 }).catch(() => undefined),
        candidate.click({ timeout }),
      ])
      const popup = await popupPromise
      const detailPage = popup ?? page.context().pages().find(p => !beforePages.includes(p)) ?? page
      await detailPage.waitForLoadState('domcontentloaded', { timeout }).catch(() => {})
      await detailPage.waitForURL(/\/product-detail\//, { timeout: 10000 })
      console.log(`  已进入商品详情页: ${detailPage.url()}`)
      return detailPage
    } catch {
      continue
    }
  }

  throw new Error(`未能从搜索结果打开商品详情页: ${titlePrefix}`)
}

async function proceedToCart(page: Page, item: ProcurementItem, config: any, title: string): Promise<RunResult> {
  const detailPage = await openProductDetail(page, title, config.timeouts.elementAction)

  await detailPage.waitForTimeout(1000)

  await setQuantity(detailPage, item.quantity, config.timeouts.elementAction)

  const addr = config.deliveryAddress
  const addrValues = [addr.province, addr.city, addr.district].filter(Boolean)
  await setDeliveryAddress(detailPage, config.timeouts.elementAction, addrValues.length > 0 ? addrValues : undefined)

  await queryEcommerceStock(detailPage, config.timeouts.elementAction)

  await selectAvailableSupplier(detailPage, config.timeouts.elementAction)

  await clickAddToCart(detailPage, config.timeouts.elementAction)

  await detailPage.waitForTimeout(1000)

  await confirmFinanceModal(detailPage, config.timeouts.financeModal)

  await detailPage.waitForTimeout(1500)

  const success = await waitForSuccessModal(detailPage, config.timeouts.financeModal)

  if (success) {
    console.log('  处理完成')
    return {
      status: 'success',
      itemName: item.name,
      quantity: item.quantity,
    }
  } else {
    console.log('  未检测到成功提示，保存截图')
    const screenshot = await saveScreenshot(detailPage, 'cart', 'unknown', item.name)
    return {
      status: 'failed',
      itemName: item.name,
      quantity: item.quantity,
      step: '加入购物车',
      reason: '未出现成功提示',
      screenshot,
    }
  }
}

async function main() {
  console.log('=== 采购平台自动化脚本 ===\n')

  const config = loadConfig()
  if (config.mode === 'searchOnly') {
    console.log('当前模式: 半自动搜索，仅按 Excel 商品名搜索，不进入详情页或加购')
  }

  if (!config.procurementUrl) {
    console.log('请在 config.ts 中配置 procurementUrl (采购平台首页 URL)')
    process.exit(1)
  }

  const items = readProcurementItems(config.excelPath, config.firstOnly)
  console.log(`读取到 ${items.length} 条采购记录`)

  if (items.length === 0) {
    console.log('没有可处理的记录')
    process.exit(0)
  }

  const previousResults = loadPreviousResults()
  const completedKeys = new Set(
    previousResults
      .filter(r => r.status === 'success' && r.reason === '已加购物车')
      .map(r => itemKey(r.itemName, r.quantity))
  )
  if (completedKeys.size > 0) {
    console.log(`检测到上次已加购物车记录: ${completedKeys.size} 条，本次将自动跳过`)
  }

  let browser: any
  let context: BrowserContext
  let page: Page

  if (config.useExistingBrowser) {
    console.log('连接到已有浏览器 (CDP 端口 9222)...')
    try {
      browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
      context = browser.contexts()[0] || await browser.newContext()
      console.log('已连接')

      // Find the page with procurement platform, or use the last visible page
      let foundPage = context.pages().filter(p => !p.isClosed()).pop()
      if (config.procurementDomain && foundPage) {
        const platformPage = context.pages().find(p => p.url().includes(config.procurementDomain))
        if (platformPage) foundPage = platformPage
      }
      if (!foundPage) {
        foundPage = await context.newPage()
      }
      page = foundPage
      console.log(`  使用页面: ${page.url() || '(空白页)'}`)
    } catch (err: any) {
      console.error('连接失败:', err.message)
      console.log('请先启动 Chrome: /Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-cdp')
      process.exit(1)
    }
  } else {
    console.log('启动浏览器...')
    context = await chromium.launchPersistentContext(config.userDataDir, {
      headless: config.headless,
      channel: 'chromium',
    })

    page = context.pages()[0]
    if (!page) {
      page = await context.newPage()
    }

    console.log(`正在打开采购平台: ${config.procurementUrl}`)
    await page.goto(config.procurementUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
    console.log('已打开采购平台首页')
  }

  if (!config.useExistingBrowser) {
    await waitForLogin(context)
  }

  if (page.isClosed()) {
    const pages = context.pages()
    if (pages.length === 0) {
      throw new Error('浏览器中没有任何页面')
    }
    page = pages[pages.length - 1]
    console.log('使用最新页面继续执行')
  }

  const results: RunResult[] = []
  let stopRequested = false

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    console.log(`\n进度: ${i + 1}/${items.length}`)

    if (completedKeys.has(itemKey(item.name, item.quantity))) {
      console.log('  已在上次结果中标记为已加购物车，自动跳过')
      results.push({
        status: 'success',
        itemName: item.name,
        quantity: item.quantity,
        price: item.price,
        step: '续跑跳过',
        reason: '已加购物车',
      })
      continue
    }

    if (page.isClosed()) {
      const pages = context.pages()
      if (pages.length === 0) {
        console.error('浏览器已关闭，终止执行')
        break
      }
      page = pages[pages.length - 1]
    }

    try {
      const result = await processItem(page, item, config)

      if (config.mode === 'searchOnly') {
        const manualResult = await waitForManualCartClick(page, item)
        let result: RunResult
        if (manualResult === 'quit') {
          result = {
            status: 'skipped',
            itemName: item.name,
            quantity: item.quantity,
            price: item.price,
            step: '人工确认',
            reason: '用户停止，当前商品未确认加购物车',
          }
          stopRequested = true
        } else {
          result = {
            status: manualResult === 'added' ? 'success' : 'skipped',
            itemName: item.name,
            quantity: item.quantity,
            price: item.price,
            step: '人工确认',
            reason: manualResult === 'added' ? '已加购物车' : '未加购物车',
          }
        }
        results.push(result)
        appendResult(result)
        console.log(`  已保存记录: ${result.reason}`)
        if (stopRequested) break
      } else {
        results.push({ ...result, price: item.price })
      }
    } catch (err: any) {
      console.error(`  处理失败: ${err.message}`)
      const screenshot = await saveScreenshot(page, 'unexpected', 'error', item.name)
      const result: RunResult = {
        status: 'failed',
        itemName: item.name,
        quantity: item.quantity,
        price: item.price,
        step: '未知',
        reason: err.message,
        screenshot,
      }
      results.push(result)
      appendResult(result)
    }
  }

  if (stopRequested) {
    console.log('\n已按用户要求停止后续搜索')
  }

  const allSkipped = results.length > 0 && results.every(r => r.step === '续跑跳过')
  if (allSkipped) {
    console.log('所有商品均已处理，本次结果写入续跑日志')
    writeContinuationResults(results)
  } else {
    writeResults(results)
  }

  const failed = results.filter(r => r.status !== 'success').length
  console.log(`\n执行完成: ${results.length} 条, 失败/跳过: ${failed} 条`)

  if (config.mode === 'searchOnly') {
    console.log('半自动模式已完成，浏览器保持打开，方便继续人工操作')
  } else {
    await context.close()
  }
  rl.close()
}

main().catch(err => {
  console.error('脚本异常:', err)
  process.exit(1)
})
