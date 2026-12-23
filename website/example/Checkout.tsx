import { submitOrder } from './order'

export function Checkout({ email }: { email: string }) {
  return <button onClick={() => submitOrder(email)}>Pay</button>
}
