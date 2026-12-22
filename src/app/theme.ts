
import { createTheme } from '@mui/material/styles';

const theme = createTheme({
  palette: {
    primary: {
      main: '#303D33',
    },
    secondary: {
      main: '#77786F',
    },
    background: {
      default: '#F7F6F2',
      paper: '#FFFFFF',
    },
  },

  typography: {
    fontFamily: 'Arial, sans-serif',
  },

  shape: {
    borderRadius: 10,
  },
});

export default theme;
