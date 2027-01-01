import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const theme = readFileSync(new URL('../src/app/theme.css', import.meta.url), 'utf8')
const colors = new Map(
  Array.from(theme.matchAll(/--color-([\w-]+):\s*#([\da-f]{6});/gi), m => [m[1], m[2]] as const),
)

function luminance(name: string) {
  const hex = colors.get(name)
  assert.ok(hex, name)
  const channel = (start: number) => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
}

function checkContrast(a: string, b: string, minimum: number) {
  const x = luminance(a)
  const y = luminance(b)
  const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  assert.ok(ratio >= minimum, `${a} / ${b} = ${ratio.toFixed(2)}`)
}

test('kontras teks memenuhi target 4.5:1 pada tema CESNET', () => {
  for (const surface of ['page', 'sidebar', 'panel', 'input', 'selected']) {
    for (const text of ['main', 'support', 'highlight', 'info', 'success', 'warning', 'danger']) checkContrast(text, surface, 4.5)
  }
  checkContrast('inverse', 'action', 4.5)
  checkContrast('inverse', 'action-hover', 4.5)
})

test('kontras indikator fokus, garis kontrol dan prediksi minimal 3:1', () => {
  for (const surface of ['page', 'sidebar', 'panel', 'input', 'selected']) {
    checkContrast('focus', surface, 3)
    checkContrast('line-control', surface, 3)
  }
  checkContrast('focus', 'action', 3)
  checkContrast('page', 'action', 3)
  checkContrast('prediction', 'panel', 3)
})
