import { Link, useParams } from 'react-router-dom'
import ProfileCard from '../components/ProfileCard'
import { ErrorState, Loading } from '../components/States'
import { useFetch } from '../lib/useFetch'
import { useAuth } from '../lib/auth'

export default function ProfileView() {
  const { username } = useParams()
  const { user } = useAuth()
  const { data, error, loading, reload } = useFetch(`/api/profiles/${encodeURIComponent(username)}`)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const p = data.profile
  return (
    <div className="stack" style={{ maxWidth: 980 }}>
      <ProfileCard profile={p} />
      <div className="row">
        {p.is_me ? <Link className="btn btn-sm" to="/app/profil">✏️ Personnaliser mon profil</Link>
          : user && <Link className="btn btn-sm btn-primary" to={`/app/messages?to=${p.id}`}>💬 Envoyer un message</Link>}
      </div>
    </div>
  )
}
