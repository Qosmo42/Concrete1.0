
'use client';

import { Box } from '@mui/material';
import Sidebar from './Sidebar/Sidebar';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <Sidebar />

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          p: 4,
          backgroundColor: '#F7F6F2',
          minHeight: '100vh',
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
