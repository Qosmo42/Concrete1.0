import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { ToastProvider } from './components/ui'
import { Layout } from './components/Layout'
import { Login, NewPassword } from './pages/Login'
import { Dashboard } from './pages/Dashboard'
import { Clientes } from './pages/Clientes'
import { VendasNfc } from './pages/VendasNfc'
import { Ideias } from './pages/Ideias'
import { Agenda } from './pages/Agenda'
import { Financeiro } from './pages/Financeiro'
import { Prospeccao } from './pages/Prospeccao'
import { Sites } from './pages/Sites'

function Gate() {
  const { partner, loading } = useAuth()
  if (loading)
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <img src="/logo-icon.png" alt="3Sure" style={{ width: 90, opacity: 0.8 }} />
      </div>
    )
  if (!partner) return <Login />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="clientes" element={<Clientes />} />
        <Route path="sites" element={<Sites />} />
        <Route path="nfc" element={<VendasNfc />} />
        <Route path="prospeccao" element={<Prospeccao />} />
        <Route path="agenda" element={<Agenda />} />
        <Route path="ideias" element={<Ideias />} />
        <Route path="financeiro" element={<Financeiro />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/nova-senha" element={<NewPassword />} />
            <Route path="*" element={<Gate />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
