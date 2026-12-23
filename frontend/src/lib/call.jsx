// One call for the whole app. The call lives in the app layout, not in the page that started it,
// so it keeps going while you open a lesson, an exercise or another conversation: it shrinks into
// a small bar you can expand again. Incoming calls ring on any page (components/IncomingCall).
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import CallPanel from '../components/CallPanel'
import IncomingCall from '../components/IncomingCall'
import { useAuth } from './auth'

const CallCtx = createContext({ call: null, start: () => {}, end: () => {}, minimized: false, setMinimized: () => {} })

export function CallProvider({ children }) {
  const { user } = useAuth()
  const [call, setCall] = useState(null) // { roomId, title, href, kind, key }
  const [minimized, setMinimized] = useState(false)
  // kind: 'audio' starts without camera (it can be turned on later), 'video' with camera.
  const start = useCallback((roomId, title, href, kind = 'video') => {
    setCall((cur) => (cur?.roomId === roomId ? cur : { roomId, title, href, kind, key: `${roomId}-${Date.now()}` }))
    setMinimized(false)
  }, [])
  const end = useCallback(() => { setCall(null); setMinimized(false) }, [])
  const answer = useCallback((inc, kind) => {
    const title = inc.room_title || inc.caller?.name || 'Appel'
    setCall({ roomId: inc.room_id, title, href: `/app/messages/${inc.room_id}`, kind, key: `${inc.room_id}-${Date.now()}` })
    setMinimized(false)
  }, [])
  const value = useMemo(() => ({ call, start, end, minimized, setMinimized }), [call, start, end, minimized])
  return (
    <CallCtx.Provider value={value}>
      {children}
      {call && (
        <CallPanel key={call.key} roomId={call.roomId} title={call.title} href={call.href} kind={call.kind}
          minimized={minimized} onMinimize={setMinimized} onClose={end} />
      )}
      <IncomingCall user={user?.id} current={call} onAnswer={answer} />
    </CallCtx.Provider>
  )
}

export const useCall = () => useContext(CallCtx)
