import * as XLSX from 'xlsx'
import { ProcurementItem } from './types'

export function readProcurementItems(excelPath: string, firstOnly: boolean = false): ProcurementItem[] {
  const workbook = XLSX.readFile(excelPath)
  const sheetName = workbook.SheetNames[0]
  const worksheet = workbook.Sheets[sheetName]

  const rows: any[] = XLSX.utils.sheet_to_json(worksheet, { header: 'A', defval: '' })

  if (rows.length === 0) {
    throw new Error('Excel 文件中没有数据')
  }

  const items: ProcurementItem[] = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const name = (row['C'] ?? '').toString().trim()
    const quantity = Number(row['D'])
    const price = Number(row['E']) || undefined
    // I column contains the supplier SKU (供应商SKU)
    const sku = (row['I'] ?? '').toString().replace(/^'/, '').trim() || undefined

    if (!name || isNaN(quantity) || quantity <= 0) {
      continue
    }

    items.push({
      name,
      quantity,
      price,
      sku,
      rowIndex: i + 1,
    })

    if (firstOnly) {
      break
    }
  }

  return items
}
