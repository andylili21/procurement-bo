import { MatchScore } from './types'

function tokenize(text: string): string[] {
  return text.split(/\s+/).filter(Boolean)
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[（()）]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildSignals(text: string): string[] {
  return normalize(text).split(' ').filter(part => part.length >= 2)
}

export function scoreProduct(title: string, itemName: string, keyword?: string): MatchScore {
  const parts = buildSignals(itemName)
  const titleLower = title.toLowerCase()
  const normalizedTitle = normalize(title)

  let score = 0
  const details: string[] = []

  if (parts.length === 0) {
    return { title, score: 0, details: ['无商品名信号'] }
  }

  const exactName = normalize(itemName)
  if (exactName && normalizedTitle.includes(exactName)) {
    score += 8
    details.push('完整商品名命中')
  }

  for (const part of parts) {
    if (normalizedTitle.includes(part)) {
      const weight = /\d/.test(part) || /[a-z]/i.test(part) ? 3 : 2
      score += weight
      details.push(`商品名片段命中: ${part}`)
    }
  }

  if (keyword) {
    for (const part of buildSignals(keyword)) {
      if (normalizedTitle.includes(part)) {
        score += 1
        details.push(`搜索词命中: ${part}`)
      }
    }
  }

  if (titleLower.includes('电子超市')) {
    score += 1
    details.push('渠道标签: 电子超市')
  }

  return { title, score, details }
}

export function selectBestMatch(titles: string[], itemName: string, keyword?: string): { best?: MatchScore; ambiguous: boolean } {
  if (titles.length === 0) {
    return { ambiguous: false }
  }

  const scored = titles.map(t => scoreProduct(t, itemName, keyword))
  scored.sort((a, b) => b.score - a.score)

  const best = scored[0]

  if (best.score === 0) {
    return { ambiguous: false }
  }

  const second = scored[1]
  if (second && best.score - second.score <= 1 && best.score < 10) {
    return { best, ambiguous: true }
  }

  return { best, ambiguous: false }
}
