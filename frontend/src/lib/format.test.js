import { describe, it, expect } from 'vitest'
import { toTitleCase } from './format.js'

describe('toTitleCase', () => {
  it('converts lowercase and sentence-case toast messages to Title Case', () => {
    expect(toTitleCase('Copied values to 3 sets below')).toBe('Copied Values To 3 Sets Below')
    expect(toTitleCase('Swapped to barbell bent over row')).toBe('Swapped To Barbell Bent Over Row')
    expect(toTitleCase('Rest over — next set!')).toBe('Rest Over — Next Set!')
  })

  it('preserves numeric tokens, units, and uppercase acronyms', () => {
    expect(toTitleCase('Add 15s for 1RM PR in kg')).toBe('Add 15s For 1RM PR In Kg')
    expect(toTitleCase('')).toBe('')
  })
})
