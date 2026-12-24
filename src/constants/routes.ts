export const ROUTES = {
  HOME: '/',
  PROJECT_DETAIL: '/du-an/:slug',
  NOT_FOUND: '*',
} as const

export const projectPath = (slug: string) => `/du-an/${slug}`
