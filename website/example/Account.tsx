import { useSession } from './useSession'

export function Account() {
  const { user, refresh } = useSession()
  return <button onClick={refresh}>{user.name}</button>
}
