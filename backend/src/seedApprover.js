import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from './models.js';

const { MONGODB_URI, APPROVER_NAME, APPROVER_EMAIL, APPROVER_PASSWORD } = process.env;
if (!APPROVER_EMAIL || !APPROVER_PASSWORD || APPROVER_PASSWORD.length < 8)
  throw new Error('Set APPROVER_EMAIL and an APPROVER_PASSWORD of 8+ characters in .env');

await mongoose.connect(MONGODB_URI);
await User.init();
const existing = await User.findOne({ email: APPROVER_EMAIL.toLowerCase() });
if (existing) {
  console.log(`No change: ${existing.email} already exists with role ${existing.role}.`);
} else {
  await User.create({ name: APPROVER_NAME || 'Approver', email: APPROVER_EMAIL,
    password: await bcrypt.hash(APPROVER_PASSWORD, 10), role: 'APPROVER' });
  console.log('Approver created.');
}
await mongoose.disconnect();
