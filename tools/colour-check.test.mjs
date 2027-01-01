import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { checkTokens, contrast, over, parse, resolve, rootBlocks, simulate } from './colour-check.mjs'

const ratio = (front, back) => contrast(parse(front), parse(back))
const run = (...args) => spawnSync(process.execPath, [new URL('./colour-check.mjs', import.meta.url).pathname, ...args], { encoding: 'utf8' })

test('contrast follows WCAG 2, in both directions', () => {
  assert.equal(ratio('#000', '#fff'), 21)
  assert.equal(ratio('#fff', '#000'), 21)
  assert.equal(ratio('#abc', '#aabbcc'), 1)
  assert.ok(ratio('#767676', '#fff') >= 4.5)
  assert.ok(ratio('#777', '#fff') < 4.5)
})
test('see-through colours are mixed with the background first', () => {
  assert.deepEqual(over(parse('rgba(0, 0, 0, 0.5)'), parse('#fff')), [127.5, 127.5, 127.5, 1])
  assert.ok(ratio('rgba(0,0,0,0.1)', '#fff') < 1.3)
  assert.throws(() => ratio('#fff', 'rgba(0,0,0,0.5)'), /solid/)
})
test('unknown colours are refused, never guessed', () => {
  for (const text of ['', 'foo', '#12', '#12345', '#ggg', 'rgb(1,2)', 'rgb(300,0,0)', 'rgb(10%,0,0)', 'rgb(1.2.3,0,0)', 'color-mix(in srgb, #fff, #000)']) assert.throws(() => parse(text), /Unknown colour/, text)
})
test('grey stays grey with every kind of colour blindness, red and green do not', () => {
  for (const kind of ['protanopia', 'deuteranopia', 'tritanopia']) for (const grey of ['#000000', '#808080', '#ffffff']) assert.equal(simulate(parse(grey), kind), grey)
  assert.notEqual(simulate(parse('#ff0000'), 'deuteranopia'), '#ff0000')
})
test('tokens resolve like in the browser', () => {
  const blocks = rootBlocks(`@import 'x'; /* :root { --a: #000; } */ :root { --a: #111; --b: #222; }
    :root[data-theme='dark'][data-accent='ice'] { --a: #444; } :root[data-theme='dark'] { --a: #333; }
    :root[data-theme='dark'] .card { --a: #999; } @media (max-width: 1px) { :root { --b: #999; } }`)
  assert.equal(blocks.length, 3)
  assert.deepEqual(resolve(blocks, { theme: 'light', accent: 'ice' }), { '--a': '#111', '--b': '#222' })
  assert.equal(resolve(blocks, { theme: 'dark', accent: 'sage' })['--a'], '#333')
  assert.equal(resolve(blocks, { theme: 'dark', accent: 'ice' })['--a'], '#444')
})
test('the tokens of the app can be read, main text is readable everywhere', () => {
  const rows = checkTokens(readFileSync(new URL('../projectdashboardv1/src/launch.css', import.meta.url), 'utf8'))
  assert.equal(rows.length, 2 * 6 * 7 * 3)
  for (const row of rows.filter(({ text }) => text === '--text')) assert.ok(row.ok, JSON.stringify(row))
})
test('the exit code tells the result', () => {
  assert.equal(run('#171a1b', '#fff').status, 0)
  assert.equal(run('#5ea9b8', '#fff').status, 1)
  assert.match(run('#5ea9b8', '#fff').stdout, /^2\.67:1/)
  assert.equal(run('#949494', '#fff', '3').status, 0)
  assert.equal(run('#949494', '#fff', 'x').status, 2)
  assert.equal(run().status, 2)
})
