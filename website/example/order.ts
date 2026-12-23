import { validateEmail } from './validation'

export function submitOrder(email: string) {
  if (!validateEmail(email)) throw new Error('Invalid email')
  return { email }
}
