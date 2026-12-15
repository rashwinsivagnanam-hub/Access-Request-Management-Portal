
import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { protect, authorize } from './middleware/authMiddleware.js';
import { User, AccessRequest } from './models.js';

const {
  PORT = 5000,
  MONGODB_URI,
  JWT_SECRET
} = process.env;

if (!MONGODB_URI || !JWT_SECRET) {
  throw new Error(
    'Set MONGODB_URI and JWT_SECRET in environment variables.'
  );
}

const app = express();

app.use(express.json({ limit: '20kb' }));

// --------------------------------------
// Root Route (PUBLIC ROUTE)
// --------------------------------------

app.get('/', (req, res) => {
  res.status(200).json({
    message: 'Access Request Management Portal API is running',
    status: 'OK',
    endpoints: {
      health: '/api/health',
      register: 'POST /api/auth/register',
      login: 'POST /api/auth/login',
      createRequest: 'POST /api/requests',
      myRequests: 'GET /api/requests/my',
      allRequests: 'GET /api/requests'
    }
  });
});

// --------------------------------------
// Helper Functions
// --------------------------------------

const fail = (res, status, message) =>
  res.status(status).json({ message });

const text = (v) =>
  typeof v === 'string' ? v.trim() : '';

const publicUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role
});

const session = (u) => ({
  token: jwt.sign(
    { sub: u.id },
    JWT_SECRET,
    { expiresIn: '8h' }
  ),
  user: publicUser(u)
});

// --------------------------------------
// User Registration
// PUBLIC ROUTE
// --------------------------------------

app.post('/api/auth/register', async (req, res) => {
  const body = req.body ?? {};

  const password =
    typeof body.password === 'string'
      ? body.password
      : '';

  if (
    password.length < 8 ||
    Buffer.byteLength(password) > 72
  ) {
    return fail(
      res,
      400,
      'Password must be 8 to 72 characters.'
    );
  }

  try {
    const user = await User.create({
      name: text(body.name),
      email: text(body.email).toLowerCase(),
      password: await bcrypt.hash(password, 10),
      role: 'REQUESTER'
    });

    res.status(201).json(session(user));

  } catch (e) {
    if (e.code === 11000) {
      return fail(
        res,
        409,
        'That email is already registered.'
      );
    }

    throw e;
  }
});

// --------------------------------------
// User Login
// PUBLIC ROUTE
// --------------------------------------

app.post('/api/auth/login', async (req, res) => {
  const user = await User.findOne({
    email: text(req.body?.email).toLowerCase()
  });

  if (
    !user ||
    !(await bcrypt.compare(
      String(req.body?.password ?? ''),
      user.password
    ))
  ) {
    return fail(
      res,
      401,
      'Email or password is incorrect.'
    );
  }

  res.json(session(user));
});

// --------------------------------------
// Create Access Request
// REQUESTER ONLY
// --------------------------------------

app.post(
  '/api/requests',
  protect,
  authorize('REQUESTER'),
  async (req, res) => {
    const body = req.body ?? {};

    try {
      const created = await AccessRequest.create({
        requesterId: req.user._id,
        resourceName: text(body.resourceName),
        accessType: text(body.accessType),
        reason: text(body.reason),
        status: 'PENDING',
        approvalHistory: []
      });

      res.status(201).json(created);

    } catch (e) {
      if (e.code === 11000) {
        return fail(
          res,
          409,
          'You already have a pending access request.'
        );
      }

      throw e;
    }
  }
);

// --------------------------------------
// Request Listing With Approval History
// --------------------------------------

const list = (filter) =>
  AccessRequest.find(filter)
    .sort({ createdAt: -1 })
    .populate('requesterId', 'name email')
    .populate('approvedBy', 'name email')
    .populate(
      'approvalHistory.actedBy',
      'name email'
    );

// --------------------------------------
// View My Requests
// REQUESTER ONLY
// --------------------------------------

app.get(
  '/api/requests/my',
  protect,
  authorize('REQUESTER'),
  async (req, res) => {
    const requests = await list({
      requesterId: req.user._id
    });

    res.json(requests);
  }
);

// --------------------------------------
// View All Requests
// APPROVER ONLY
// --------------------------------------

app.get(
  '/api/requests',
  protect,
  authorize('APPROVER'),
  async (req, res) => {
    const requests = await list({});

    res.json(requests);
  }
);

// --------------------------------------
// Approve / Reject Request
// APPROVER ONLY
// --------------------------------------

const decide = (status) => async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return fail(
      res,
      404,
      'Request not found.'
    );
  }

  const remarks = text(req.body?.remarks);

  if (status === 'REJECTED' && !remarks) {
    return fail(
      res,
      400,
      'Add a remark explaining the rejection.'
    );
  }

  const updated = await AccessRequest.findOneAndUpdate(
    {
      _id: req.params.id,
      status: 'PENDING'
    },
    {
      $set: {
        status,
        approvedBy: req.user._id,
        approverRemarks: remarks || null
      },
      $push: {
        approvalHistory: {
          action: status,
          actedBy: req.user._id,
          remarks,
          actedAt: new Date()
        }
      }
    },
    {
      new: true,
      runValidators: true
    }
  )
    .populate('requesterId', 'name email')
    .populate('approvedBy', 'name email')
    .populate(
      'approvalHistory.actedBy',
      'name email'
    );

  if (!updated) {
    return fail(
      res,
      409,
      'This request does not exist or was already decided.'
    );
  }

  res.json(updated);
};

// --------------------------------------
// Approve Request
// APPROVER ONLY
// --------------------------------------

app.patch(
  '/api/requests/:id/approve',
  protect,
  authorize('APPROVER'),
  decide('APPROVED')
);

// --------------------------------------
// Reject Request
// APPROVER ONLY
// --------------------------------------

app.patch(
  '/api/requests/:id/reject',
  protect,
  authorize('APPROVER'),
  decide('REJECTED')
);

// --------------------------------------
// Database Health Check
// PUBLIC ROUTE
// --------------------------------------

app.get('/api/health', (req, res) => {
  const up = mongoose.connection.readyState === 1;

  res
    .status(up ? 200 : 503)
    .json({
      database: up ? 'connected' : 'disconnected'
    });
});

// --------------------------------------
// 404 Handler
// --------------------------------------

app.use('/api', (req, res) =>
  fail(res, 404, 'Route not found.')
);

// Handle unknown non-API routes
app.use((req, res) =>
  res.status(404).json({
    message: 'Page not found.'
  })
);

// --------------------------------------
// Global Error Handler
// --------------------------------------

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err.name === 'ValidationError') {
    return fail(
      res,
      400,
      Object.values(err.errors)
        .map((e) => e.message)
        .join(' ')
    );
  }

  if (err.status < 500) {
    return fail(
      res,
      err.status,
      'Invalid request.'
    );
  }

  console.error(err);

  fail(
    res,
    500,
    'Something went wrong on the server.'
  );
});

// --------------------------------------
// Database Connection and Server Start
// --------------------------------------

const startServer = async () => {
  try {
    console.log('Connecting to MongoDB Atlas...');

    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 15000
    });

    console.log('MongoDB Connected Successfully');

    await Promise.all([
      User.init(),
      AccessRequest.init()
    ]);

    console.log('Database indexes initialized');

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`API running on port ${PORT}`);
    });

  } catch (error) {
    console.error(
      'Server startup failed:',
      error.message
    );

    process.exit(1);
  }
};

startServer();
