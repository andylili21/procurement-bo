import { RunResult } from './types'
import fs from 'fs'
import path from 'path'

export function formatTimestamp(): string {
  const now = new Date()
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').slice(0, 30)
}

export function screenshotPath(step: string, status: string, itemName: string): string {
  const dir = path.resolve(__dirname, '..', 'data', 'screenshots')
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  const ts = formatTimestamp()
  const safeName = sanitizeFilename(itemName)
  return path.join(dir, `${ts}_${step}_${status}_${safeName}.png`)
}

export async function saveScreenshot(page: any, step: string, status: string, itemName: string): Promise<string> {
  const filePath = screenshotPath(step, status, itemName)
  await page.screenshot({ path: filePath, fullPage: false })
  return filePath
}

export function loadPreviousResults(): RunResult[] {
  const jsonPath = path.resolve(__dirname, '..', 'data', 'result.json')
  if (!fs.existsSync(jsonPath)) {
    return []
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'))
    return Array.isArray(parsed) ? parsed as RunResult[] : []
  } catch {
    return []
  }
}

export function appendResult(newResult: RunResult): void {
  const dataDir = path.resolve(__dirname, '..', 'data')
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }

  const jsonPath = path.join(dataDir, 'result.json')
  const existing = loadPreviousResults()
  existing.push(newResult)
  fs.writeFileSync(jsonPath, JSON.stringify(existing, null, 2), 'utf-8')

  writeMdFromResults(dataDir, existing)
}

function writeMdFromResults(dataDir: string, results: RunResult[]): void {
  const mdLines: string[] = []
  mdLines.push('# 采购平台自动化执行结果')
  mdLines.push('')
  mdLines.push(`执行时间: ${new Date().toLocaleString('zh-CN')}`)
  mdLines.push('')
  mdLines.push(`总计: ${results.length} 条, 已加购物车: ${results.filter(r => r.status === 'success' && r.reason === '已加购物车').length}, 失败: ${results.filter(r => r.status === 'failed').length}, 未加/跳过: ${results.filter(r => r.status === 'skipped').length}`)
  mdLines.push('')
  mdLines.push('## 明细')
  mdLines.push('')
  mdLines.push('| 状态 | 商品名称 | 数量 | 单价 | 步骤 | 原因 | 截图 |')
  mdLines.push('|------|---------|------|------|------|------|------|')

  for (const r of results) {
    const icon = r.status === 'success' ? '✅' : r.status === 'failed' ? '❌' : '⏭️'
    const priceStr = r.price != null ? `¥${r.price.toFixed(2)}` : '-'
    const screenshotLink = r.screenshot ? `[截图](${path.relative(dataDir, r.screenshot)})` : '-'
    mdLines.push(`| ${icon} | ${r.itemName} | ${r.quantity} | ${priceStr} | ${r.step ?? '-'} | ${r.reason ?? '-'} | ${screenshotLink} |`)
  }

  mdLines.push('')

  const failed = results.filter(r => r.status === 'failed')
  if (failed.length > 0) {
    mdLines.push('## 异常清单')
    mdLines.push('')
    for (const r of failed) {
      mdLines.push(`- **${r.itemName}** (x${r.quantity}): ${r.step} - ${r.reason}`)
    }
    mdLines.push('')
  }

  const mdPath = path.join(dataDir, 'result.md')
  fs.writeFileSync(mdPath, mdLines.join('\n'), 'utf-8')
}

export function writeResults(results: RunResult[]): void {
  const dataDir = path.resolve(__dirname, '..', 'data')
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }

  const jsonPath = path.join(dataDir, 'result.json')
  fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2), 'utf-8')

  writeMdFromResults(dataDir, results)

  console.log(`\n结果已保存: ${jsonPath}`)
  console.log(`结果已保存: ${path.join(dataDir, 'result.md')}`)
}

export function writeContinuationResults(results: RunResult[]): void {
  const dataDir = path.resolve(__dirname, '..', 'data')
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }

  const ts = formatTimestamp()
  const jsonPath = path.join(dataDir, `result-${ts}.json`)
  fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2), 'utf-8')

  const mdPath = path.join(dataDir, `result-${ts}.md`)
  const lines: string[] = []
  lines.push(`# 采购平台续跑日志 (${new Date().toLocaleString('zh-CN')})`)
  lines.push('')
  lines.push(`本条记录均为已跳过商品，共 ${results.length} 条`)
  lines.push('')
  lines.push('| 状态 | 商品名称 | 数量 | 单价 | 原因 |')
  lines.push('|------|---------|------|------|------|')
  for (const r of results) {
    const priceStr = r.price != null ? `¥${r.price.toFixed(2)}` : '-'
    lines.push(`| ⏭️ | ${r.itemName} | ${r.quantity} | ${priceStr} | ${r.reason ?? '-'} |`)
  }
  fs.writeFileSync(mdPath, lines.join('\n'), 'utf-8')

  console.log(`\n续跑日志已保存: ${jsonPath}`)
  console.log(`续跑日志已保存: ${mdPath}`)
}
