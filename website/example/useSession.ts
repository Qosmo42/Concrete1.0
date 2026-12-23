import { useState } from 'react'
import { refreshToken } from './auth'

export function useSession() {
  const [user, setUser] = useState({ name: 'Guest' })
  async function refresh() {
    setUser(await refreshToken())
  }
  return { user, refresh }
}
