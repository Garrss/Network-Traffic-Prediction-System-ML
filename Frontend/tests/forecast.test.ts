import assert from 'node:assert/strict'
import test from 'node:test'
import { createListForecasts } from '../src/features/forecast/application/listForecasts.ts'

test('prediksi diurutkan berdasarkan waktu tanpa mengubah data asal', async () => {
  const row = { institutionId: 'A', predictedBytes: 100, observedBytes: 80,
    previousBytes: 90, xgbBytes: 100, lstmBytes: null }
  const early = { ...row, hourStart: '2024-01-01T01:00:00Z' }
  const late = { ...row, hourStart: '2024-01-01T02:00:00Z' }
  const source = [late, early]
  const list = createListForecasts({ list: async () => source })
  assert.deepEqual(await list(), [early, late])
  assert.deepEqual(source, [late, early])
})
