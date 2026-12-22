import { Routes, Route, Navigate } from 'react-router-dom'
import { useStore } from './store/StoreContext'
import Layout from './components/Layout'
import Toast from './components/Toast'
import Login from './pages/Login'
import Inicio from './pages/Inicio'
import NuevaVenta from './pages/NuevaVenta'
import Inventario from './pages/Inventario'
import Clientes from './pages/Clientes'
import Fabricantes from './pages/Fabricantes'
import Reportes from './pages/Reportes'
import Caja from './pages/Caja'
import Auditoria from './pages/Auditoria'
import Ajustes from './pages/Ajustes'

function Protected({ children }) {
  const { state } = useStore()
  return state.auth ? children : <Navigate to="/login" replace />
}

export default function App() {
  const { state } = useStore()
  return (
    <>
      <Routes>
        <Route path="/login" element={state.auth ? <Navigate to="/" replace /> : <Login />} />
        <Route element={<Protected><Layout /></Protected>}>
          <Route index element={<Inicio />} />
          <Route path="nueva-venta" element={<NuevaVenta />} />
          <Route path="inventario" element={<Inventario />} />
          <Route path="inventario/proveedores" element={<Inventario />} />
          <Route path="inventario/faltantes" element={<Inventario />} />
          <Route path="inventario/producto/:id" element={<Inventario />} />
          <Route path="clientes" element={<Clientes />} />
          <Route path="fabricantes" element={<Fabricantes />} />
          <Route path="fabricantes/:nombre" element={<Fabricantes />} />
          <Route path="reportes" element={<Navigate to="/reportes/sanitario" replace />} />
          <Route path="reportes/sanitario" element={<Reportes />} />
          <Route path="reportes/cierre" element={<Reportes />} />
          <Route path="caja" element={<Caja />} />
          <Route path="auditoria" element={<Auditoria />} />
          <Route path="ajustes" element={<Navigate to="/ajustes/avisos" replace />} />
          <Route path="ajustes/avisos" element={<Ajustes />} />
          <Route path="ajustes/usuarios" element={<Ajustes />} />
          <Route path="ajustes/negocio" element={<Ajustes />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toast />
    </>
  )
}
