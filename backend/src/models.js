import mongoose from 'mongoose';
const { Schema, model } = mongoose;

export const ACCESS_TYPES = ['READ', 'WRITE', 'ADMIN'];

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true,
           match: [/^\S+@\S+\.\S+$/, 'Enter a valid email address'] },
  password: { type: String, required: true }, // bcrypt hash
  role: { type: String, enum: ['REQUESTER', 'APPROVER'], default: 'REQUESTER' },
}, { timestamps: { createdAt: true, updatedAt: false } });

const requestSchema = new Schema({
  requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  resourceName: { type: String, required: true, trim: true, maxlength: 150 },
  accessType: { type: String, required: true, enum: ACCESS_TYPES },
  reason: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  approverRemarks: { type: String, trim: true, maxlength: 1000, default: null },
}, { timestamps: true });

requestSchema.index({ requesterId: 1, createdAt: -1 });
requestSchema.index({ status: 1, createdAt: 1 });
requestSchema.index({ approvedBy: 1 });
// Business rule: one PENDING request per requester, safe under concurrency
requestSchema.index({ requesterId: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' }, name: 'one_pending_request_per_requester' });

export const User = model('User', userSchema, 'users');
export const AccessRequest = model('AccessRequest', requestSchema, 'access_requests');
