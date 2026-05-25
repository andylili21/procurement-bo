import { Page } from 'playwright'

export async function setQuantity(page: Page, quantity: number, timeout: number): Promise<void> {
  console.log(`  设置购买数量: ${quantity}`)

  const selectors = [
    '.ant-input-number-input',
    'text=购买数量 >> xpath=following::input[1]',
    'input[placeholder*="购买数量"]',
    'input[type="number"][name*="quantity"]',
    'input[name*="quantity"]',
    'input[name*="count"]',
    'input[class*="qty"]',
    '.quantity input',
    '#quantity',
    'input[type="number"]',
  ]

  for (const selector of selectors) {
    try {
      const input = page.locator(selector).first()
      await input.waitFor({ state: 'visible', timeout })
      await input.scrollIntoViewIfNeeded({ timeout }).catch(() => {})
      await input.click({ timeout })
      await page.keyboard.press('Control+a')
      await page.keyboard.type(quantity.toString())
      await input.evaluate((el: any, value) => {
        el.removeAttribute('readonly')
        el.value = value
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      }, quantity.toString()).catch(() => {})
      console.log('  数量已设置')
      return
    } catch {
      continue
    }
  }

  throw new Error('未找到数量输入框')
}

export async function setDeliveryAddress(page: Page, timeout: number, values?: string[]): Promise<void> {
  if (!values || values.length === 0) {
    console.log('  未配置配送地址，使用页面默认值')
    return
  }
  console.log(`  设置配送地址: ${values.join(' / ')}`)

  const selectors = page.locator('.ant-select-single').filter({ has: page.locator('.ant-select-selection-item') })
  const count = await selectors.count().catch(() => 0)

  if (count < values.length) {
    console.log('  配送地址选择框数量不足，使用页面默认地址')
    return
  }

  for (let i = 0; i < values.length; i++) {
    const select = selectors.nth(i)
    const expected = values[i]
    try {
      const current = (await select.locator('.ant-select-selection-item').first().textContent({ timeout: 1000 }) ?? '').trim()
      if (current === expected) {
        continue
      }

      await select.scrollIntoViewIfNeeded({ timeout }).catch(() => {})
      await select.click({ timeout })
      const option = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option').filter({ hasText: expected }).first()
      await option.waitFor({ state: 'visible', timeout })
      await option.click({ timeout })
      await page.waitForTimeout(500)
    } catch {
      console.log(`  未能设置配送地址项: ${expected}，继续使用当前值`)
    }
  }
}

export async function queryEcommerceStock(page: Page, timeout: number): Promise<void> {
  console.log('  查询电商库存...')

  const selectors = [
    '.ant-btn-primary:has-text("查询电商库存")',
    'button:has-text("查询电商库存")',
    'text=查询电商库存',
  ]

  for (const selector of selectors) {
    try {
      const btn = page.locator(selector).first()
      await btn.waitFor({ state: 'visible', timeout: 3000 })
      await btn.scrollIntoViewIfNeeded({ timeout }).catch(() => {})
      await btn.click({ timeout })
      await page.waitForLoadState('networkidle', { timeout }).catch(() => {})
      await page.locator('.tab-item').first().waitFor({ state: 'visible', timeout }).catch(() => {})
      console.log('  已查询电商库存')
      return
    } catch {
      continue
    }
  }

  console.log('  未找到查询库存按钮，继续尝试加购')
}

export async function selectAvailableSupplier(page: Page, timeout: number): Promise<void> {
  console.log('  选择有货供应商...')

  const tabItems = page.locator('.tab-item').filter({ hasText: '有货' })
  const tabCount = await tabItems.count().catch(() => 0)

  for (let i = 0; i < Math.min(tabCount, 10); i++) {
    try {
      const tab = tabItems.nth(i)
      const text = (await tab.textContent({ timeout: 1000 }) ?? '').trim()
      if (!text || text.includes('无货')) {
        continue
      }
      await tab.scrollIntoViewIfNeeded({ timeout }).catch(() => {})
      await tab.click({ timeout })
      await page.waitForTimeout(500)
      console.log('  已选择有货供应商')
      return
    } catch {
      continue
    }
  }

  const supplierCards = page.locator('xpath=//*[contains(normalize-space(.), "有货") and not(contains(normalize-space(.), "无货")) and (contains(normalize-space(.), "¥") or contains(normalize-space(.), "￥"))]')
  const count = await supplierCards.count().catch(() => 0)

  for (let i = 0; i < Math.min(count, 10); i++) {
    try {
      const card = supplierCards.nth(i)
      const text = (await card.textContent({ timeout: 1000 }) ?? '').trim()
      if (!text || text.includes('无货')) {
        continue
      }
      await card.scrollIntoViewIfNeeded({ timeout }).catch(() => {})
      await card.click({ timeout })
      await page.waitForTimeout(500)
      console.log('  已选择供应商')
      return
    } catch {
      continue
    }
  }

  console.log('  未显式选择供应商，使用页面默认选中项')
}

export async function clickAddToCart(page: Page, timeout: number): Promise<void> {
  console.log('  点击加入购物车...')

  const selectors = [
    '.same-submit:has-text("加入购物车")',
    'button:has-text("加入购物车")',
    'button:has-text("加入采购车")',
    'button:has-text("添加到购物车")',
    '.add-cart-btn',
    '.btn-add-cart',
  ]

  for (const selector of selectors) {
    try {
      const btn = page.locator(selector).first()
      await btn.waitFor({ state: 'visible', timeout })
      await btn.scrollIntoViewIfNeeded({ timeout }).catch(() => {})
      const disabled = await btn.evaluate((el: any) => {
        const className = typeof el.className === 'string' ? el.className : ''
        return Boolean(el.disabled) || el.getAttribute('aria-disabled') === 'true' || className.includes('disabled')
      }).catch(() => false)
      if (disabled) {
        continue
      }
      await btn.click({ timeout })
      console.log('  已点击加入购物车')
      return
    } catch {
      continue
    }
  }

  throw new Error('未找到加入购物车按钮')
}

export async function waitForSuccessModal(page: Page, timeout: number): Promise<boolean> {
  try {
    const selectors = [
      'text=已成功加入购物车',
      'text=商品已成功加入购物车',
      'text=加入购物车成功',
      'text=成功加入购物车',
      'text=加入采购车成功',
      '.ant-message-success',
      '.success-modal',
      '.modal-success',
    ]

    for (const selector of selectors) {
      try {
        await page.locator(selector).first().waitFor({ state: 'visible', timeout })
        console.log('  检测到加入购物车成功提示')
        return true
      } catch {
        continue
      }
    }

    return false
  } catch {
    return false
  }
}
