import { Outlet } from 'react-router-dom'
import SiteHeader from '@/components/landing/SiteHeader'
import { useScrollToHash } from '@/hooks/useScrollToHash'

function MainLayout() {
  useScrollToHash()

  return (
    <>
      <SiteHeader />
      <main>
        <Outlet />
      </main>
    </>
  )
}

export default MainLayout
