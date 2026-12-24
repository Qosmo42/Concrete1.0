import { Store } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ROUTES } from '@/constants/routes'

function BrandLogo() {
  return (
    <Link to={ROUTES.HOME} className="flex items-center gap-2.5">
      <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-soft">
        <Store className="size-6" />
      </span>
      <span className="text-2xl font-bold tracking-tight text-brand-800">HB Tech</span>
    </Link>
  )
}

export default BrandLogo
