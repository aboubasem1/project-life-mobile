import { expect, it } from 'vitest'
import { guides, pins, totals, website, link } from './traffic'

it('schedules three different guides daily and six angles per guide',()=>{
  expect(guides).toHaveLength(15)
  expect(new Set(pins.map(p=>p.topic+p.hook)).size).toBe(90)
  for(let day=1;day<=30;day++){
    const batch = pins.filter(p=>p.day===day)
    expect(batch).toHaveLength(3)
    expect(new Set(batch.map(p=>p.guide)).size).toBe(3)
  }
  guides.forEach((_,i)=>expect(pins.filter(p=>p.guide===i)).toHaveLength(6))
})
it('exports only safe links and provides all pin destinations',()=>{
  expect(link('https://user:pass@example.org')).toBe('')
  const html=website({0:'javascript:alert(1)',1:'https://example.org/?x=1&y=2'})
  expect(html.includes('javascript:')).toBe(false)
  expect(html.includes('x=1&amp;y=2')).toBe(true)
  for(const p of pins) expect(html.includes('id="guide-'+(p.guide+1)+'"')).toBe(true)
})
it('uses weighted click rates and handles missing impressions',()=>{
  expect(totals([]).ctr).toBe(null)
  expect(totals([{views:90,clicks:6,sales:1,euros:1},{views:10,clicks:2,sales:1,euros:2}]).ctr).toBe(8)
})
