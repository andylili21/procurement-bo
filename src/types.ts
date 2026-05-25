export type ProcurementItem = {
  name: string
  quantity: number
  price?: number
  itemCode?: string
  sku?: string
  rowIndex: number
}

export type FinanceConfig = {
  fundSource: string
  costCenter: string
  purpose: string
  budgetSubject: string
  accountingSubject: string
  major: string
}

export type FinanceFieldConfig = {
  label: string
  value: string
  selector?: string
}

export type DeliveryAddress = {
  province: string
  city: string
  district: string
}

export type AppConfig = {
  mode: 'searchOnly' | 'autoCart'
  headless: boolean
  useExistingBrowser: boolean
  userDataDir: string
  excelPath: string
  firstOnly: boolean
  procurementUrl: string
  /** 平台域名片段，用于在浏览器已有页面中自动定位采购平台标签页 */
  procurementDomain: string
  financeConfig: FinanceConfig
  deliveryAddress: DeliveryAddress
  timeouts: {
    elementAction: number
    searchWait: number
    financeModal: number
  }
  retry: {
    maxAttempts: number
    delayMs: number
  }
}

export type RunResult = {
  status: 'success' | 'failed' | 'skipped'
  itemName: string
  quantity: number
  price?: number
  step?: string
  reason?: string
  screenshot?: string
}

export type MatchScore = {
  title: string
  score: number
  details: string[]
}
