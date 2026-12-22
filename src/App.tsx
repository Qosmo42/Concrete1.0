import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CustomerMenuPage } from './pages/CustomerMenuPage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { OwnerAuthPage } from './pages/OwnerAuthPage';
import { SuperAdminPage } from './pages/SuperAdminPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* DIRECT QR-TO-MENU EXPERIENCE (No homepage, no welcome screen, no login wall) */}
          <Route path="/cafe/:cafeId" element={<CustomerMenuPage />} />
          {/* Backward-compatible route for previously printed QR codes containing /owner/cafe/:cafeId */}
          <Route path="/owner/cafe/:cafeId" element={<CustomerMenuPage />} />
          <Route path="/" element={<CustomerMenuPage />} />

          {/* CAFE OWNER PORTAL */}
          <Route path="/owner" element={<OwnerDashboardPage />} />
          <Route path="/owner/login" element={<OwnerAuthPage initialMode="login" />} />
          <Route path="/owner/register" element={<OwnerAuthPage initialMode="register" />} />

          {/* SUPER ADMIN PORTAL */}
          <Route path="/admin" element={<SuperAdminPage />} />

          {/* FALLBACK DIRECT TO LIVE CAFE MENU */}
          <Route path="*" element={<Navigate to="/cafe/roast-and-bloom" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
