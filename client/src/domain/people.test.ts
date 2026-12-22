import { describe, expect, it } from 'vitest'
import { mergeById } from './people'

describe('people pagination contracts', () => {
  it('keeps the newest representation for a duplicate person id', () => {
    const result = mergeById(
      [{ id: 'person-1', display_name: '旧姓名' }],
      [
        { id: 'person-1', display_name: '新姓名' },
        { id: 'person-2', display_name: '另一人物' },
      ],
    )

    expect(result).toEqual([
      { id: 'person-1', display_name: '新姓名' },
      { id: 'person-2', display_name: '另一人物' },
    ])
  })
})
