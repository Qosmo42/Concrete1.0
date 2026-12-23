import { useCart } from './useCart'

export function Cart() {
  const { count, add } = useCart()
  return <button onClick={add}>Add item ({count})</button>
}
