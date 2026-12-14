
import mongoose from 'mongoose';

const { Schema, model } = mongoose;

export const ACCESS_TYPES = ['READ', 'WRITE', 'ADMIN'];

// User Schema
const userSchema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
    match: [/^\S+@\S+\.\S+$/, 'Enter a valid email address']
  },
  password: {
    type: String,
    required: true
  },
  role: {
    type: String,
    enum: ['REQUESTER', 'APPROVER'],
    default: 'REQUESTER'
  }
}, {
  timestamps: { createdAt: true, updatedAt: false }
});

// Approval History Schema
const approvalHistorySchema = new Schema({
  action: {
    type: String,
    enum: ['APPROVED', 'REJECTED'],
    required: true
  },
  actedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  remarks: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: ''
  },
  actedAt: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

// Access Request Schema
const requestSchema = new Schema({
  requesterId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  resourceName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 150
  },
  accessType: {
    type: String,
    required: true,
    enum: ACCESS_TYPES
  },
  reason: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000
  },
  status: {
    type: String,
    enum: ['PENDING', 'APPROVED', 'REJECTED'],
    default: 'PENDING'
  },
  approvedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  approverRemarks: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: null
  },

  // NEW: Approval History
  approvalHistory: {
    type: [approvalHistorySchema],
    default: []
  }

}, { timestamps: true });

// Indexes
requestSchema.index({ requesterId: 1, createdAt: -1 });
requestSchema.index({ status: 1, createdAt: 1 });
requestSchema.index({ approvedBy: 1 });

// One pending request per requester
requestSchema.index(
  { requesterId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'PENDING' },
    name: 'one_pending_request_per_requester'
  }
);

export const User = model('User', userSchema, 'users');

export const AccessRequest = model(
  'AccessRequest',
  requestSchema,
  'access_requests'
);
