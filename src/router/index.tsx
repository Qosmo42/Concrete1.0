import { createBrowserRouter } from 'react-router-dom'
import { ROUTES } from '@/constants/routes'
import MainLayout from '@/layouts/MainLayout'
import Home from '@/pages/Home'
import NotFound from '@/pages/NotFound'
import ProjectDetail from '@/pages/ProjectDetail'

export const router = createBrowserRouter([
  {
    element: <MainLayout />,
    children: [
      { path: ROUTES.HOME, element: <Home /> },
      { path: ROUTES.PROJECT_DETAIL, element: <ProjectDetail /> },
      { path: ROUTES.NOT_FOUND, element: <NotFound /> },
    ],
  },
])
