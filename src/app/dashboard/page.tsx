'use client';

import { useEffect, useState } from 'react';

import {
  Box,
  Typography,
  Grid,
  Card,
  CardContent,
  CircularProgress,
  Alert,
  Avatar,
  Stack,
} from '@mui/material';

import InventoryIcon from '@mui/icons-material/Inventory2';
import CategoryIcon from '@mui/icons-material/Category';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';

import { PieChart } from '@mui/x-charts/PieChart';

import DashboardLayout from '../components/DashboardLayout';
import { ProductService } from '../services/product-services';

type Product = {
  id: number;
  title: string;
  price: number;
  category: string;
  thumbnail: string;
};

export default function Dashboard() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [chartData, setChartData] = useState<
    { id: number; value: number; label: string }[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const productData = await ProductService.getProducts();
        const categoryData = await ProductService.getCategories();

        setProducts(productData);
        setCategories(categoryData);

        const categoryCounts = categoryData.map(
          (category: string, index: number) => {
            const count = productData.filter(
              (product: Product) => product.category === category
            ).length;

            return {
              id: index,
              value: count,
              label: category,
            };
          }
        );

        setChartData(categoryCounts);
      } catch {
        setError('Unable to load dashboard data. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  const totalProducts = products.length;
  const totalCategories = categories.length;

  // Dummy revenue for our admin dashboard
  const totalRevenue = 52450;

  const stats = [
    {
      title: 'Total Products',
      value: totalProducts,
      icon: <InventoryIcon />,
    },
    {
      title: 'Total Categories',
      value: totalCategories,
      icon: <CategoryIcon />,
    },
    {
      title: 'Total Revenue',
      value: `$${totalRevenue.toLocaleString()}`,
      icon: <AttachMoneyIcon />,
    },
    {
      title: 'Categories with Products',
      value: chartData.filter((item) => item.value > 0).length,
      icon: <TrendingUpIcon />,
    },
  ];

  return (
    <DashboardLayout>
      <Box>
        <Typography variant="h4"  sx={{ fontWeight: 'bold' }}>
          Dashboard
        </Typography>

        <Typography color="text.secondary" sx={{ mt: 1, mb: 4 }}>
          Welcome back! Here&apos;s your store overview.
        </Typography>

        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}>
            <CircularProgress color="primary" />
          </Box>
        ) : error ? (
          <Alert severity="error">{error}</Alert>
        ) : (
          <>
            {/* Statistics Cards */}

            <Grid container spacing={3}>
              {stats.map((item) => (
                <Grid key={item.title} size={{ xs: 12, sm: 6, lg: 3 }}>
                  <Card sx={{ borderRadius: 3, boxShadow: 1 }}>
                    <CardContent>
                     <Stack
  direction="row"
  sx={{
    justifyContent: 'space-between',
    alignItems: 'center',
  }}
>
  <Box>
    <Typography color="text.secondary" variant="body2">
      {item.title}
    </Typography>

    <Typography variant="h4"  sx={{ fontWeight: 'bold' }}>
      {item.value}
    </Typography>
  </Box>

  <Avatar
    sx={{
      bgcolor: '#E6EAE5',
      color: '#303D33',
      width: 50,
      height: 50,
    }}
  >
    {item.icon}
  </Avatar>
</Stack>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>

            {/* Category Donut Chart */}

            <Grid container spacing={3} sx={{ mt: 1 }}>
              <Grid size={{ xs: 12 }}>
                <Card
                  sx={{
                    borderRadius: 3,
                    height: 380,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <CardContent
                    sx={{
                      flex: 1,
                      minHeight: 0,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <Typography variant="h6"  sx={{ fontWeight: 'bold' }}>
                      Category Distribution
                    </Typography>

                    <Typography color="text.secondary" variant="body2">
                      Percentage of products in each category
                    </Typography>

                    {chartData.length > 0 ? (
                      <Box
                        sx={{
                          flex: 1,
                          minHeight: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          mt: 1,
                          '& .MuiChartsLegend-root': {
                            maxHeight: 240,
                            overflowY: 'auto',
                            pr: 1,
                          },
                        }}
                      >
                        <PieChart
                          series={[
                            {
                              data: chartData,
                              innerRadius: 48,
                              outerRadius: 92,
                              paddingAngle: 2,
                              cornerRadius: 4,
                              valueFormatter: (item) => {
                                const percentage =
                                  totalProducts > 0
                                    ? (item.value / totalProducts) * 100
                                    : 0;

                                return `${percentage.toFixed(1)}%`;
                              },
                            },
                          ]}
                          height={250}
                        />
                      </Box>
                    ) : (
                      <Typography sx={{ py: 5 }} color="text.secondary">
                        No category data available.
                      </Typography>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            </Grid>
          </>
        )}
      </Box>
    </DashboardLayout>
  );
}