import { request } from './api'

export async function refreshToken() {
  return request('/session/refresh')
}
