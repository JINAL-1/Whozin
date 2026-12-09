
const express = require('express');
const cors = require('cors');
const pool = require('./db');
const authRoutes = require('./routes/auth');
const eventRoutes = require('./routes/events');
const registrationRoutes = require('./routes/registration');
const adminRoutes = require('./routes/admin');
const paymentRoutes = require('./routes/payments');
const { stripeWebhook } = require('./routes/stripeWebhook');

const app = express();

app.use(cors());          
// lets the React frontend call this API

// Stripe webhook: needs the raw request body to check Stripe's signature,
// so it is registered before the JSON parser below.
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), stripeWebhook);

app.use(express.json());  
// parses JSON request bodies

//Health check: also proves the database connection works
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('Database error code:', err.code);
console.error('Database error message:', err.message);
    res.status(500).json({ status: 'error', database: 'unreachable' });
  }
});

//Authentication routes: register and login
app.use('/api/auth', authRoutes);

//Event routes: create and search events
app.use('/api/events', eventRoutes);

//Free event registration routes
app.use('/api/registrations', registrationRoutes);

// Platform administrator routes
app.use('/api/admin', adminRoutes);

//Paid tickets through Stripe Checkout
app.use('/api/payments', paymentRoutes);

module.exports = app;

