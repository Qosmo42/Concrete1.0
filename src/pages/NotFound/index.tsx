import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/constants/routes'

function NotFound() {
  return (
    <section className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-6xl font-extrabold text-brand-700">404</h1>
      <p className="text-ink/70">Không tìm thấy trang.</p>
      <Button nativeButton={false} render={<Link to={ROUTES.HOME} />} className="h-10 px-5">
        Về trang chủ
      </Button>
    </section>
  )
}

export default NotFound
