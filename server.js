// ===============================
// Environment Variables
// ===============================

require('dotenv').config();


// ===============================
// Imports
// ===============================

const express = require('express');
const cors = require('cors');

const pool = require('./config/db');
const { authMiddleware } = require('./utils/authMiddleware');

const {
  vendorRoutes,
  customerRoutes,
  driverRoutes,
  employeeRoutes,
  contactRoutes,
  dcManagerRoutes,
  placeManagerRoutes,
  walletManagerRoutes,
  OdLimitManagerRoutes,
  priceManagerRoutes,
  dynamicPriceManagerRoutes,
  timeWindowRoutes,
  commoditiesRoutes,
  orderManagerRoutes
} = require('./modules');


// ===============================
// App
// ===============================

const app = express();


// ===============================
// CORS
// ===============================

const corsOptions = {
  origin: (process.env.FRONTEND_URL || 'http://localhost:5154,http://localhost:5173').split(',').map(url => url.trim()),

  methods: [
    'GET',
    'POST',
    'PUT',
    'DELETE',
    'PATCH',
    'OPTIONS'
  ],

  allowedHeaders: [
    'Content-Type',
    'Authorization'
  ],

  credentials: true
};

app.use(cors(corsOptions));


// ===============================
// Middleware
// ===============================

app.use(express.json());
app.use('/api/workspace', require('./modules/workspace'));
app.use('/api/admin/uploads', authMiddleware(['admin']), express.static('uploads', {
  index: false,
  redirect: false,
  setHeaders(res) {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
  },
}));
app.use('/api/form/career', require('./modules/contact/routes/careerRoutes'));


// ===============================
// Main Health Check
// ===============================

app.get('/', (req, res) => {
  res.json({
    message: 'Flotza API is running',
    status: 'success'
  });
});


// ===============================
// Database Health Check
// ===============================

app.get('/api/health/db', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT NOW() AS database_time'
    );

    res.json({
      status: 'success',
      message: 'Database connection successful',
      database_time: result.rows[0].database_time
    });

  } catch (error) {
    console.error(
      '❌ Database health check failed:',
      error
    );

    res.status(500).json({
      status: 'error',
      message: 'Database connection failed',
      error: error.message
    });
  }
});


// ===============================
// Routes
// ===============================

app.use(
  '/api/auth/vendor',
  vendorRoutes
);

app.use(
  '/api/auth/customer',
  customerRoutes
);

app.use(
  '/api/auth/driver',
  driverRoutes
);

app.use(
  '/api/auth/employee',
  employeeRoutes
);

app.use(
  '/api/form/contact',
  contactRoutes
);

app.use(
  '/api/dc-manager',
  dcManagerRoutes
);

app.use(
  '/api/place-manager',
  placeManagerRoutes
);

app.use(
  '/api/wallet-manager',
  walletManagerRoutes
);

app.use(
  '/api/od-limit-manager',
  OdLimitManagerRoutes
);

app.use(
  '/api/price-manager',
  priceManagerRoutes
);

app.use(
  '/api/commodities-routes',
  commoditiesRoutes
);

app.use(
  '/api/dynamic-price-manager',
  dynamicPriceManagerRoutes
);

app.use(
  '/api/time-window',
  timeWindowRoutes
);

app.use(
  '/api/order-manager',
  orderManagerRoutes
);


// ===============================
// Server
// ===============================

module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 1337;
  app.listen(PORT, () => console.log('Flotza API listening on port', PORT));
}
