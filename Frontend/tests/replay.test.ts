import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { amount, date, HOUR, indexForecasts, interval, replayWindow } from '../src/features/forecast/application/replay.ts'

const path = new URL('../src/features/forecast/infrastructure/replay.json', import.meta.url)
const { institutions, days } = indexForecasts(JSON.parse(readFileSync(path, 'utf8')))
const target = Date.parse('2024-07-10T12:00:00Z')

test('replay desktop sesuai angka acuan dan zona Europe/Prague', () => {
  assert.equal(days.size, 42)
  assert.equal(date(target), '10 Jul 2024')
  assert.equal(interval(target), '14:00–15:00 CEST')
  const row = institutions.get('241')!.get(target)!
  assert.equal(amount(row.predictedBytes, 'GB'), '0.0221')
  assert.equal(amount(row.previousBytes, 'GB'), '0.0126')
  assert.equal(amount(row.predictedBytes - row.previousBytes, 'GB'), '0.0095')
  assert.equal(amount(institutions.get('128')!.get(target)!.predictedBytes, 'Mbps'), '1.5518')
  assert.equal(amount(450_000_000, 'Mbps'), '1.0000')
})

test('observasi jam target disembunyikan sampai replay berikutnya', () => {
  const data = institutions.get('241')!
  const window = replayWindow(data, target)
  assert.equal(window.length, 9)
  assert.equal(window[0]?.ms, target - 8 * HOUR)
  assert.equal(window[8]?.observed, undefined)
  assert.equal(window[7]?.observed, window[8]?.previous)
  assert.equal(replayWindow(data, target + HOUR)[7]?.observed, data.get(target)?.observedBytes)
})

test('fallback memakai XGBoost dan dua jam kosong tidak dianggap nol', () => {
  const data = institutions.get('8')!
  const row = data.get(Date.parse('2024-06-03T12:00:00Z'))!
  assert.equal(row.lstmBytes, null)
  assert.equal(row.predictedBytes, row.xgbBytes)
  const points = replayWindow(data, Date.parse('2024-06-03T02:00:00Z'))
  assert.equal(points[8]?.fallback, true)
  for (const point of points.slice(6, 8)) {
    assert.equal(point.predicted, undefined)
    assert.equal(point.observed, undefined)
  }
})

test('advance reveals only the selected hour and restart hides it again', () => {
  const data = institutions.get('241')!
  const outcome = replayWindow(data, target, true)
  assert.equal(outcome.at(-1)?.ms, target)
  assert.equal(outcome.at(-1)?.observed, data.get(target)?.observedBytes)
  assert.equal(replayWindow(data, target).at(-1)?.observed, undefined)
  assert.equal(replayWindow(data, target + HOUR).at(-1)?.observed, undefined)
})

test('very small observations stay distinct from zero and missing hours', () => {
  assert.equal(amount(7810, 'GB'), '<0.0001')
  assert.equal(amount(0, 'Mbps'), '0.0000')
  const data = institutions.get('8')!
  const missing = Date.parse('2024-06-03T00:00Z')
  assert.equal(replayWindow(data, missing, true).at(-1)?.observed, undefined)
})
