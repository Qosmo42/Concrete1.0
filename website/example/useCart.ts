import { useState } from 'react'
import { nextQuantity } from './quantity'

export function useCart() {
  const [count, setCount] = useState(0)
  const add = () => setCount(nextQuantity(count))
  return { count, add }
}
