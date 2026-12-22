import { Layout } from './components/Layout'
import { Spinner } from './components/ui'
import { useRoute } from './lib/router'
import { useApp } from './lib/store'
import { Home } from './screens/Home'
import { Library } from './screens/Library'
import { Lesson } from './screens/Lesson'
import { Tables, TableDetail } from './screens/Tables'
import { QuizArena } from './screens/Quiz'
import { Revise } from './screens/Revise'
import { Studio } from './screens/Studio'
import { More } from './screens/More'

export function App() {
  const { ready, error } = useApp()
  const r = useRoute()
  const page = r.path[0] || ''
  if (error)
    return (
      <div className="p-8 text-center">
        <p className="text-lg font-bold">Could not start</p>
        <p className="text-slate-500">{error}</p>
        <p className="mt-2 text-sm text-slate-500">Check your connection once to download the library; after that it works offline.</p>
      </div>
    )
  if (!ready) return <Spinner label="Opening your library…" />
  let body
  switch (page) {
    case 'library': body = <Library query={r.query} />; break
    case 'lesson': body = <Lesson chapterId={r.path[1]} query={r.query} />; break
    case 'tables': body = <Tables query={r.query} />; break
    case 'table': body = <TableDetail blockId={r.path[1]} />; break
    case 'quiz': body = <QuizArena query={r.query} />; break
    case 'revise': body = <Revise />; break
    case 'studio': body = <Studio query={r.query} />; break
    case 'more': body = <More />; break
    default: body = <Home />
  }
  return <Layout current={page}>{body}</Layout>
}
