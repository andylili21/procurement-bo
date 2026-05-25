import { Page } from 'playwright'

// Remove brand English name in parentheses: （LOGITECH）, (NANFU), （deli）, etc.
const brandParenPattern = /[（\(][^)]*[）\)]\s*/g

export function cleanKeyword(name: string): string {
  let keyword = name.trim()

  // Remove brand English name: （KOKUYO）, (NANFU), （deli）
  keyword = keyword.replace(brandParenPattern, ' ')

  // Remove unit descriptors: 1把, 5支装, 12支/盒, 1个装, 6只装, 黑色1支, 30粒
  keyword = keyword.replace(/(\d+粒|\d+只装|\d+个装|\d+把[^\s]*|\d+件装|\d+套装|\d+片装)/g, '')
  keyword = keyword.replace(/(\d+支\/?盒[^\s]*|\d+支装[^\s]*)/g, '')
  // Handle patterns like "黑色1支", "红色6支装" embedded in text
  keyword = keyword.replace(/(\d+支[^\s]*)/g, '')

  // Remove size/weight specs (but not model numbers with dash like GN-109K)
  keyword = keyword.replace(/0\.\d+mm/g, '')
  keyword = keyword.replace(/\d+CM[^\s]*/g, '')

  // Remove common filler phrases
  keyword = keyword.replace(/适用[^\s]*/g, '')
  keyword = keyword.replace(/高考[^\s]*/g, '')
  keyword = keyword.replace(/进口[^\s]*/g, '')
  keyword = keyword.replace(/考试[^\s]*/g, '')
  keyword = keyword.replace(/可擦除/g, '')
  keyword = keyword.replace(/计价单位[^\s]*/g, '')
  keyword = keyword.replace(/咨询[^\s]*/g, '')
  keyword = keyword.replace(/学生[^\s]*/g, '')
  keyword = keyword.replace(/男女士[^\s]*/g, '')
  keyword = keyword.replace(/办公用/g, '')

  // Remove duplicate spaces
  keyword = keyword.replace(/\s+/g, ' ').trim()

  // If too short after cleaning, fallback to original with only paren removal
  if (keyword.length < 3) {
    keyword = name.trim().replace(brandParenPattern, ' ').replace(/\s+/g, ' ').trim()
  }

  return keyword
}

export function generateFallbackKeywords(name: string): string[] {
  const cleaned = cleanKeyword(name)
  const parts = cleaned.split(/\s+/).filter(Boolean)

  const fallbacks: string[] = []

  if (cleaned) {
    fallbacks.push(cleaned)
  }

  if (parts.length >= 2) {
    const brandAndModel = parts.slice(0, 2).join(' ')
    if (brandAndModel && !fallbacks.includes(brandAndModel)) {
      fallbacks.push(brandAndModel)
    }
  }

  if (parts.length >= 3) {
    const brandAndCategory = parts[0] + ' ' + parts.slice(2, 3).join(' ')
    if (brandAndCategory && !fallbacks.includes(brandAndCategory)) {
      fallbacks.push(brandAndCategory)
    }
  }

  return fallbacks.filter(Boolean).filter((v, i, a) => a.indexOf(v) === i)
}

async function clearSearchInput(page: Page): Promise<void> {
  const selectors = [
    '.ant-select-auto-complete input',
    '.ant-select-selector input',
    'input.ant-select-selection-search',
    '.ant-select input',
    'input[type="search"]',
  ]

  for (const selector of selectors) {
    const inputs = await page.locator(selector).all()
    for (const input of inputs) {
      const isVisible = await input.isVisible().catch(() => false)
      const isEditable = await input.isEditable().catch(() => false)
      if (!isVisible || !isEditable) continue

      await input.fill('')
      return
    }
  }

  // Fallback: select-all + delete via keyboard
  await page.keyboard.down('Meta')
  await page.keyboard.press('a')
  await page.keyboard.up('Meta')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Delete')
}

export async function searchProduct(page: Page, keyword: string, searchTimeout: number, homepageUrl?: string): Promise<boolean> {
  // Ensure we're on the homepage where the search box exists
  if (homepageUrl && !page.url().includes('home')) {
    console.log('  当前页面不是首页，导航回首页...')
    await page.goto(homepageUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {})
    await page.waitForTimeout(1500)
  }

  // The search box is an Ant Design AutoComplete component.
  // The actual <input> is hidden (opacity:0, width:0), so we click the visible
  // .ant-select-selector which auto-focuses the inner input, then type via keyboard.

  // Step 1: Click the Ant Design selector (visible layer)
  const selectorClick = page.locator('.ant-select-auto-complete .ant-select-selector').first()
    .or(page.locator('.ant-select-show-search .ant-select-selector').first())

  await selectorClick.click({ timeout: searchTimeout })
  await page.waitForTimeout(300)

  // Step 2: Clear existing text then type keyword via keyboard
  await clearSearchInput(page)
  await page.waitForTimeout(200)
  await page.keyboard.type(keyword)
  await page.waitForTimeout(500)

  // Step 3: Press Enter to trigger search
  await page.keyboard.press('Enter')

  await page.waitForLoadState('networkidle', { timeout: searchTimeout }).catch(() => {})

  return true
}

export async function getResultCount(page: Page): Promise<number> {
  const cursorPointerCards = page.locator('div[style*="cursor: pointer"]')
  const pointerCount = await cursorPointerCards.count().catch(() => 0)
  if (pointerCount > 0) {
    return pointerCount
  }

  const resultItemSelectors = [
    '.product-item', '.goods-item', '.result-item',
    '[class*="product-item"]', '[class*="goods-item"]', '[class*="result-item"]',
    '.el-card', '.ant-card',
  ]

  for (const selector of resultItemSelectors) {
    try {
      const count = await page.locator(selector).count()
      if (count > 0) {
        return count
      }
    } catch {
      continue
    }
  }

  return 0
}

export async function getProductTitles(page: Page): Promise<string[]> {
  const titles: string[] = []

  try {
    const pointerCards = await page.locator('div[style*="cursor: pointer"]').all()
    if (pointerCards.length > 0) {
      for (const card of pointerCards) {
        const titleNode = card.locator('.title').first()
        const text = (await titleNode.textContent().catch(() => '') ?? '').trim()
        if (text && !titles.includes(text)) {
          titles.push(text)
        }
      }

      if (titles.length > 0) {
        return titles
      }
    }
  } catch {
    // Fall through to generic selectors.
  }

  const selectors = [
    '.product-title', '.goods-title', '.product-name', '.goods-name',
    '.result-item-title', '.card-title',
    '[class*="product-title"]', '[class*="goods-title"]', '[class*="product-name"]',
    '.title', '.name', 'h3', 'h4', '.el-card__body > div:first-child',
  ]

  for (const selector of selectors) {
    try {
      const elements = await page.locator(selector).all()
      if (elements.length > 0) {
        for (const el of elements) {
          const text = (await el.textContent() ?? '').trim()
          if (text && !titles.includes(text)) {
            titles.push(text)
          }
        }
        if (titles.length > 0) {
          break
        }
      }
    } catch {
      continue
    }
  }

  return titles
}

export async function searchBySku(page: Page, sku: string, timeout: number): Promise<boolean> {
  console.log(`  使用 SKU 高级搜索: ${sku}`)

  // Step 1: Click "高级搜索" div (class sc-iaJaUu fpuAgL)
  const advancedSearchBtn = page.locator('div.sc-iaJaUu').filter({ hasText: '高级搜索' })
  await advancedSearchBtn.first().click({ timeout })
  console.log('  已点击高级搜索')

  // Step 2: Wait for Ant Design modal dialog to appear
  await page.locator('.ant-modal-root').waitFor({ state: 'visible', timeout })
  // Ant Design modal has a fade/slide animation — wait for it to finish before interacting
  await page.waitForTimeout(1000)

  // Step 3: Fill SKU input (id="platformSku")
  const skuInput = page.locator('#platformSku')
  await skuInput.waitFor({ state: 'visible', timeout })
  await skuInput.click()
  await page.waitForTimeout(300)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await page.waitForTimeout(200)
  await page.keyboard.type(sku)
  console.log(`  已填写 SKU: ${sku}`)

  // Step 4: Click the "确定" button in the modal footer
  const confirmBtn = page.locator('.ant-modal-footer button:has-text("确定")')
  await confirmBtn.first().waitFor({ state: 'visible', timeout })
  await confirmBtn.first().click()
  console.log('  已确认搜索')

  // Wait for modal to close and results to load
  await page.locator('.ant-modal-root').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})
  await page.waitForLoadState('networkidle', { timeout }).catch(() => {})
  await page.waitForTimeout(1000)

  return true
}
