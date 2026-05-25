import { Page } from 'playwright'

// 平台默认已带出所有财务信息，只需等待弹层出现并点击确定
export async function confirmFinanceModal(page: Page, timeout: number): Promise<void> {
  console.log('  等待财务信息弹层...')

  // 等待弹层出现（通过"请选择财务信息"标题或确定按钮）
  const modalSelectors = [
    'text=请选择财务信息',
    'text=财务信息',
    'button:has-text("确定")',
    'button:has-text("确认")',
  ]

  let found = false
  for (const selector of modalSelectors) {
    try {
      await page.locator(selector).first().waitFor({ state: 'visible', timeout })
      found = true
      break
    } catch {
      continue
    }
  }

  if (!found) {
    throw new Error('财务信息弹层未出现')
  }

  console.log('  财务弹层已出现，点击确定...')
  await clickConfirmButton(page, timeout)
}

async function clickConfirmButton(page: Page, timeout: number): Promise<void> {
  const confirmSelectors = [
    'button:has-text("确定")',
    'button:has-text("确认")',
    '.confirm-btn',
    '.submit-btn',
  ]

  for (const selector of confirmSelectors) {
    try {
      const btn = page.locator(selector).first()
      await btn.waitFor({ state: 'visible', timeout })
      await btn.click({ timeout })
      return
    } catch {
      continue
    }
  }

  throw new Error('未找到确定按钮')
}
