
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Box,
  Paper,
  Typography,
  TextField,
  Button,
  Alert,
  CircularProgress,
} from '@mui/material';

import { AuthService } from '../services/auth-service';

export default function LoginPage() {
  const router = useRouter();

  const [username, setUsername] = useState('emilys');
  const [password, setPassword] = useState('emilyspass');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    setError('');
    setLoading(true);

    try {
      await AuthService.login(username, password);
      router.replace('/dashboard');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Login failed. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#F7F6F2',
        p: 2,
      }}
    >
      <Paper
        elevation={3}
        sx={{
          width: '100%',
          maxWidth: 420,
          p: 4,
          borderRadius: 3,
        }}
      >
       <Typography
  variant="h4"
  sx={{
    fontWeight: 'bold',
    color: '#303D33',
    mb: 1,
    textAlign: 'center',
  }}
>
  MICHO
</Typography>

        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            mb: 4,
            textAlign: 'center',
          }}
        >
          Sign in to your admin dashboard
        </Typography>

        <Box component="form" onSubmit={handleLogin}>
          <TextField
            fullWidth
            label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            margin="normal"
            required
            autoComplete="username"
          />

          <TextField
            fullWidth
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            margin="normal"
            required
            autoComplete="current-password"
          />

          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}

          <Button
            type="submit"
            fullWidth
            variant="contained"
            disabled={loading}
            sx={{
              mt: 3,
              py: 1.3,
              backgroundColor: '#303D33',
              '&:hover': {
                backgroundColor: '#405246',
              },
            }}
          >
            {loading ? (
              <CircularProgress size={24} color="inherit" />
            ) : (
              'Login'
            )}
          </Button>
        </Box>

        <Typography
  variant="caption"
  color="text.secondary"
  sx={{
    fontWeight: 'bold',
    mt: 3,
    textAlign: 'center',
  }}
>
  MICHO Admin Panel
</Typography>
      </Paper>
    </Box>
  );
}
