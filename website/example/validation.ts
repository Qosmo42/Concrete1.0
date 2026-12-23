import { allowedDomain } from './policy'

export function validateEmail(email: string) {
  return email.trim().endsWith('@' + allowedDomain)
}
