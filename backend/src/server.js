import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User, AccessRequest } from './models.js';

const { PORT = 5000, MONGODB_URI, JWT_SECRET } = process.env;
if (!MONGODB_URI || !JWT_SECRET) throw new Error('Set MONGODB_URI and JWT_SECRET in backend/.env');

const app = express();
app.use(express.json({ limit: '20kb' }));

const fail = (res, status, message) => res.status(status).json({ message });
const text = (v) => (typeof v === 'string' ? v.trim() : ''); // blocks operator injection
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
const session = (u) => ({
  token: jwt.sign({ sub: u.id }, JWT_SECRET, { expiresIn: '8h' }),
  user: publicUser(u),
});

async function auth(req, res, next) {
  let payload;
  try {
    payload = jwt.verify((req.headers.authorization || '').replace(/^Bearer /, ''), JWT_SECRET);
  } catch {
    return fail(res, 401, 'Sign in to continue.');
  }
  req.user = await User.findById(payload.sub); // role always comes from the database
  if (!req.user) return fail(res, 401, 'Account not found.');
  next();
}
const only = (role) => (req, res, next) =>
  req.user.role === role ? next() : fail(res, 403, 'Your role cannot do this.');

app.post('/api/auth/register', async (req, res) => {
  const body = req.body ?? {};
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8 || Buffer.byteLength(password) > 72)
    return fail(res, 400, 'Password must be 8 to 72 characters.');
  try {
    const user = await User.create({
      name: text(body.name), email: text(body.email),
      password: await bcrypt.hash(password, 10),
      role: 'REQUESTER', // never taken from the client
    });
    res.status(201).json(session(user));
  } catch (e) {
    if (e.code === 11000) return fail(res, 409, 'That email is already registered.');
    throw e;
  }
});

app.post('/api/auth/login', async (req, res) => {
  const user = await User.findOne({ email: text(req.body?.email).toLowerCase() });
  if (!user || !(await bcrypt.compare(String(req.body?.password ?? ''), user.password)))
    return fail(res, 401, 'Email or password is incorrect.');
  res.json(session(user));
});

app.post('/api/requests', auth, only('REQUESTER'), async (req, res) => {
  const body = req.body ?? {};
  try {
    const created = await AccessRequest.create({
      requesterId: req.user._id,
      resourceName: text(body.resourceName),
      accessType: text(body.accessType),
      reason: text(body.reason),
    });
    res.status(201).json(created);
  } catch (e) {
    if (e.code === 11000) return fail(res, 409, 'You already have a pending access request.');
    throw e;
  }
});

const list = (filter) => AccessRequest.find(filter).sort({ createdAt: -1 })
  .populate('requesterId', 'name email').populate('approvedBy', 'name');

app.get('/api/requests/my', auth, only('REQUESTER'), async (req, res) =>
  res.json(await list({ requesterId: req.user._id })));
app.get('/api/requests', auth, only('APPROVER'), async (req, res) =>
  res.json(await list({})));

const decide = (status) => async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, 'Request not found.');
  const remarks = text(req.body?.remarks);
  if (status === 'REJECTED' && !remarks) return fail(res, 400, 'Add a remark explaining the rejection.');
  const updated = await AccessRequest.findOneAndUpdate(
    { _id: req.params.id, status: 'PENDING' }, // atomic: only one decision can win
    { status, approvedBy: req.user._id, approverRemarks: remarks || null },
    { new: true, runValidators: true },
  );
  if (!updated) return fail(res, 409, 'This request does not exist or was already decided.');
  res.json(updated);
};
app.patch('/api/requests/:id/approve', auth, only('APPROVER'), decide('APPROVED'));
app.patch('/api/requests/:id/reject', auth, only('APPROVER'), decide('REJECTED'));

app.get('/api/health', (req, res) => {
  const up = mongoose.connection.readyState === 1;
  res.status(up ? 200 : 503).json({ database: up ? 'connected' : 'disconnected' });
});

app.use('/api', (req, res) => fail(res, 404, 'Route not found.'));
app.use((err, req, res, next) => {
  if (err.name === 'ValidationError')
    return fail(res, 400, Object.values(err.errors).map((e) => e.message).join(' '));
  if (err.status < 500) return fail(res, err.status, 'Invalid request.');
  console.error(err);
  fail(res, 500, 'Something went wrong on the server.');
});

await mongoose.connect(MONGODB_URI);
await Promise.all([User.init(), AccessRequest.init()]); // indexes exist before traffic
app.listen(PORT, () => console.log(`API on http://localhost:${PORT}`));
