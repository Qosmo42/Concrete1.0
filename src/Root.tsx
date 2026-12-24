import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { AuthProvider } from './auth/AuthProvider'
import { HeroUIRouter } from './router'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

/** The full app. Only loaded once main.tsx has confirmed the backend settings are valid. */
export function Root() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <HeroUIRouter>
            <App />
          </HeroUIRouter>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
