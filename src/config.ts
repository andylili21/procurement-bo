import { AppConfig } from './types'
import path from 'path'

function env(key: string, fallback: string): string {
  return process.env[key] ?? fallback
}

export const defaultConfig: AppConfig = {
  mode: 'searchOnly',
  headless: false,
  useExistingBrowser: true,
  userDataDir: path.resolve(__dirname, '..', 'data', 'browser-data'),
  excelPath: path.resolve(__dirname, '..', 'data', 'input.xlsx'),
  firstOnly: false,
  procurementUrl: env('PROCUREMENT_URL', ''),
  procurementDomain: env('PROCUREMENT_DOMAIN', ''),
  financeConfig: {
    fundSource: env('FUND_SOURCE', ''),
    costCenter: env('COST_CENTER', ''),
    purpose: env('PURPOSE', ''),
    budgetSubject: env('BUDGET_SUBJECT', ''),
    accountingSubject: env('ACCOUNTING_SUBJECT', ''),
    major: env('MAJOR', ''),
  },
  deliveryAddress: {
    province: env('DELIVERY_PROVINCE', ''),
    city: env('DELIVERY_CITY', ''),
    district: env('DELIVERY_DISTRICT', ''),
  },
  timeouts: {
    elementAction: 15_000,
    searchWait: 30_000,
    financeModal: 10_000,
  },
  retry: {
    maxAttempts: 2,
    delayMs: 2_000,
  },
}

export function loadConfig(): AppConfig {
  const cfg = { ...defaultConfig }

  if (!cfg.procurementUrl) {
    console.warn('[config] 未设置 PROCUREMENT_URL，请在 .env 中配置采购平台地址')
  }
  if (!cfg.financeConfig.costCenter) {
    console.warn('[config] 未设置 COST_CENTER，请在 .env 中配置成本中心')
  }

  return cfg
}
