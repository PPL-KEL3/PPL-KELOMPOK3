import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'

const document = readFileSync(resolve(__dirname, '../../../docs/test-cases/TPR-8-provider-promotions.md'), 'utf8')
const cases = [...document.matchAll(/^\| \*\*TC-PRM-(\d{2})\*\* \|(.+)$/gm)]
const criteria = [...document.matchAll(/^\| (AC\d) \|[^|]+\| ([^|]+) \|$/gm)]

test('TPR-142: 50 ID unik berurutan dengan jenis, metode, prasyarat, langkah dan expected result', () => {
  assert.equal(cases.length, 50)
  const types = new Map<string, number>()
  cases.forEach(([, id, columns], index) => {
    assert.equal(Number(id), index + 1)
    const cells = columns.split('|').slice(0, -1).map(value => value.trim())
    assert.equal(cells.length, 7)
    assert.ok(cells.every(Boolean), `TC-PRM-${id} memiliki kolom kosong`)
    types.set(cells[1], (types.get(cells[1]) ?? 0) + 1)
  })
  assert.deepEqual(types, new Map([['Positif', 26], ['Negatif', 24]]))
})

test('TPR-142: pemetaan AC1–AC9 konsisten dengan tiap kasus', () => {
  assert.deepEqual(criteria.map(([, id]) => id), Array.from({ length: 9 }, (_, index) => `AC${index + 1}`))
  for (const [, ac, list] of criteria) {
    const numbers = list.split(',').flatMap(range => {
      const [first, last = first] = range.trim().split('–').map(Number)
      return Array.from({ length: last - first + 1 }, (_, index) => first + index)
    })
    const actual = cases.filter(([, , columns]) => columns.split('|')[0].trim().split(', ').includes(ac))
    assert.deepEqual(actual.map(([, id]) => Number(id)), numbers, ac)
  }
})
