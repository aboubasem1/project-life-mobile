#!/usr/bin/env node
// Measures colour contrast (WCAG 2) and simulates colour blindness. No dependencies, no network, writes nothing.
// colour-check.mjs FG BG [MIN]   one pair, MIN is 4.5 by default. Exit 1 when it is too low
// colour-check.mjs tokens        the colour tokens of the app in every theme and accent. Exit 1 when a text pair is too low
// colour-check.mjs blind COLOUR  the colour as seen with protanopia, deuteranopia and tritanopia
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function parse(text) {
  const value = text.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1];
  if (hex) {
    const full = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex;
    const [r, g, b, a = 255] = full.match(/../g).map((part) => parseInt(part, 16));
    return [r, g, b, a / 255];
  }
  const parts = /^rgba?\(([\d.\s,/%]+)\)$/.exec(value)?.[1].split(/[\s,/]+/).filter(Boolean);
  if (!parts || parts.length < 3 || parts.length > 4 || parts.slice(0, 3).some((part) => part.endsWith('%'))) throw new Error(`Unknown colour: ${text}`);
  const alpha = parts[3]?.endsWith('%') ? parseFloat(parts[3]) / 100 : Number(parts[3] ?? 1);
  const colour = [...parts.slice(0, 3).map(Number), alpha];
  if (colour.some(Number.isNaN) || colour.slice(0, 3).some((c) => c > 255) || alpha > 1) throw new Error(`Unknown colour: ${text}`);
  return colour;
}
// A see-through colour on what lies behind it.
export const over = ([r, g, b, a], back) => [...[r, g, b].map((c, i) => c * a + back[i] * (1 - a)), 1];
const linear = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (colour) => { const [r, g, b] = colour.map(linear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrast(front, back) {
  if (back[3] < 1) throw new Error('The background must be solid');
  const [low, high] = [luminance(over(front, back)), luminance(back)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}
// Never rounds up to a limit that was not reached.
const shown = (ratio) => (Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2);

// Machado, Oliveira and Fernandes 2009, full severity, on linear RGB.
const BLIND = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
export function simulate(colour, kind) {
  const source = colour.slice(0, 3).map(linear);
  return '#' + BLIND[kind].map((row) => {
    const c = Math.min(1, Math.max(0, row.reduce((sum, factor, i) => sum + factor * source[i], 0)));
    return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0');
  }).join('');
}

// Every ":root" block of a stylesheet outside of @media, in order.
export function rootBlocks(css) {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = [];
  let depth = 0;
  let start = 0;
  let selector = '';
  for (let i = 0; i < plain.length; i++) {
    if (plain[i] === '{') {
      if (depth++ === 0) { selector = plain.slice(start, i).trim(); start = i + 1; }
    } else if (plain[i] === '}') {
      if (--depth === 0) {
        const body = plain.slice(start, i);
        for (const part of selector.split(',').map((s) => s.trim())) {
          if (/^:root(\[[^\]]+\])*$/.test(part)) {
            blocks.push({
              needs: Object.fromEntries([...part.matchAll(/\[data-([\w-]+)=['"]?([\w-]+)['"]?\]/g)].map((m) => [m[1], m[2]])),
              values: Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])),
            });
          }
        }
        start = i + 1;
      }
    } else if (plain[i] === ';' && depth === 0) start = i + 1;
  }
  return blocks;
}
// More attributes win, then the later block: the same order as in the browser.
export function resolve(blocks, state) {
  return Object.assign({}, ...blocks
    .filter(({ needs }) => Object.entries(needs).every(([key, value]) => state[key] === value))
    .sort((a, b) => Object.keys(a.needs).length - Object.keys(b.needs).length)
    .map(({ values }) => values));
}
const TEXTS = ['--text', '--text-soft', '--text-muted', '--accent-strong', '--success', '--warning', '--danger'];
export function checkTokens(css, min = 4.5) {
  const blocks = rootBlocks(css);
  const accents = [...new Set(blocks.map(({ needs }) => needs.accent).filter(Boolean))];
  const rows = [];
  for (const theme of ['light', 'dark']) {
    for (const accent of accents) {
      const tokens = resolve(blocks, { theme, accent });
      const colour = (name) => parse(tokens[name]);
      const surface = colour('--surface');
      const backs = { '--bg': colour('--bg'), '--surface': surface, '--accent-soft': over(colour('--accent-soft'), surface) };
      for (const text of TEXTS) for (const [back, value] of Object.entries(backs)) {
        const ratio = contrast(colour(text), value);
        rows.push({ theme, accent, text, back, ratio, ok: ratio >= min });
      }
    }
  }
  return rows;
}

function main([first, second, third]) {
  if (first === 'tokens') {
    const rows = checkTokens(readFileSync(new URL('../projectdashboardv1/src/launch.css', import.meta.url), 'utf8'));
    const low = rows.filter((row) => !row.ok);
    // The same pair in several accents is one line.
    const lines = new Map();
    for (const { theme, accent, text, back, ratio } of low) {
      const key = `${shown(ratio)}:1  ${theme.padEnd(5)}  ${text} on ${back}`;
      lines.set(key, [...(lines.get(key) ?? []), accent]);
    }
    for (const [line, accents] of [...lines].sort()) console.log(`${line}  (${accents.join(', ')})`);
    console.log(`${low.length} of ${rows.length} pairs are below 4.5:1. Large text needs 3:1 only.`);
    return low.length ? 1 : 0;
  }
  if (first === 'blind' && second) {
    for (const kind of Object.keys(BLIND)) console.log(`${kind}  ${simulate(parse(second), kind)}`);
    return 0;
  }
  const min = Number(third ?? 4.5);
  if (!first || !second || !(min >= 1)) throw new Error('Use: FG BG [MIN], tokens, or blind COLOUR');
  const ratio = contrast(parse(first), parse(second));
  console.log(`${shown(ratio)}:1  ${first} on ${second}  ${ratio >= min ? 'ok' : `below ${min}:1`}`);
  return ratio >= min ? 0 : 1;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 2; }
}
