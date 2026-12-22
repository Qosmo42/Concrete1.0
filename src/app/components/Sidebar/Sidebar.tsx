
'use client';

import {
  Drawer,
  Box,
  Typography,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Divider,
} from '@mui/material';

import DashboardIcon from '@mui/icons-material/Dashboard';
import InventoryIcon from '@mui/icons-material/Inventory2';
import CategoryIcon from '@mui/icons-material/Category';
import LogoutIcon from '@mui/icons-material/Logout';

import { usePathname, useRouter } from 'next/navigation';

const drawerWidth = 250;

export default function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();

  const menuItems = [
    {
      title: 'Dashboard',
      icon: <DashboardIcon />,
      path: '/dashboard',
    },
    {
      title: 'Products',
      icon: <InventoryIcon />,
      path: '/products',
    },
    {
      title: 'Categories',
      icon: <CategoryIcon />,
      path: '/products?dialog=categories',
    },
  ];

  return (
    <Drawer
      variant="permanent"
      sx={{
        width: drawerWidth,
        flexShrink: 0,
        '& .MuiDrawer-paper': {
          width: drawerWidth,
          boxSizing: 'border-box',
          backgroundColor: '#303D33',
          color: '#FFFFFF',
          border: 'none',
          padding: 2,
        },
      }}
    >
      <Box sx={{ p: 2 }}>
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>
          ADMIN PANEL
        </Typography>

        <Typography variant="body2" sx={{ color: '#B8C5BA' }}>
          E-commerce Management
        </Typography>
      </Box>

      <Divider sx={{ borderColor: '#526357', my: 2 }} />

      <List>
        {menuItems.map((item) => (
          <ListItemButton
            key={item.title}
            onClick={() => router.push(item.path)}
            selected={
              item.title === 'Categories'
                ? pathname === '/products'
                : pathname === item.path
            }
            sx={{
              borderRadius: 2,
              mb: 1,
              color: '#FFFFFF',
              '&.Mui-selected': {
                backgroundColor: '#526357',
              },
              '&:hover': {
                backgroundColor: '#405246',
              },
            }}
          >
            <ListItemIcon sx={{ color: '#FFFFFF', minWidth: 40 }}>
              {item.icon}
            </ListItemIcon>

            <ListItemText primary={item.title} />
          </ListItemButton>
        ))}
      </List>

      <Box sx={{ mt: 'auto' }}>
        <Divider sx={{ borderColor: '#526357', mb: 2 }} />

        <ListItemButton
          onClick={() => router.push('/login')}
          sx={{
            borderRadius: 2,
            color: '#FFFFFF',
            '&:hover': {
              backgroundColor: '#405246',
            },
          }}
        >
          <ListItemIcon sx={{ color: '#FFFFFF', minWidth: 40 }}>
            <LogoutIcon />
          </ListItemIcon>

          <ListItemText primary="Logout" />
        </ListItemButton>
      </Box>
    </Drawer>
  );
}
