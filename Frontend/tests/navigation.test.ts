import assert from 'node:assert/strict'
import test from 'node:test'
import { pages, resolvePage } from '../src/app/navigation.ts'

test('setiap tautan dashboard membuka halaman yang sesuai', () => {
  for (const page of pages) {
    assert.equal(resolvePage('#' + page.id), page)
  }
})

test('alamat awal dan hash tidak dikenal menampilkan Traffic Forecast', () => {
  for (const hash of ['', '#', '#unknown']) {
    assert.equal(resolvePage(hash).id, 'traffic-forecast')
  }
})

test('tautan dari grafik mempertahankan rute Playground dengan parameter prediksi', () => {
  assert.equal(resolvePage('#prediction-playground?institution=241&target=1720612800000').id, 'prediction-playground')
})
