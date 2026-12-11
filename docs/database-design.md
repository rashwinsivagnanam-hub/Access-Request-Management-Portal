# Access Request Management Portal — Collections and Relations

**Assignment:** FSD-05 — Access Request Management Portal  
**Database:** MongoDB  
**Suggested database name:** `access_request_portal`

This document follows the uploaded **Access Request Approval Data Model** diagram. The model contains two collections: `users` and `access_requests`.

The application has two roles: `REQUESTER` and `APPROVER`. A requester submits an access request. An approver reviews and approves or rejects it.

---

## 1. Collections overview

| Collection | What it stores | Main purpose |
|---|---|---|
| `users` | User accounts, credentials and role | Registration, login and role-based authorization |
| `access_requests` | Access request details, status and approval information | Submission, review, approval/rejection and status tracking |

The uploaded data model contains only these two collections. No separate history, audit log, counter, configuration or token-revocation collection is shown or required by the supplied assignment brief.

## 2. Why each collection exists

| Collection | Why it exists | Without it | Written when | Read when |
|---|---|---|---|---|
| `users` | Stores the identity, login credentials and role of each account | Users cannot register, log in or be authorized as REQUESTER/APPROVER | Registration; account updates | Registration, login and authenticated API requests |
| `access_requests` | Stores each submitted request and its current approval status | Requests cannot be persisted, listed or approved/rejected | Request submission; approval or rejection | Requester dashboard, approver dashboard and request details |

## 3. Collection fields and sample documents

### `users`

One document represents one registered user.

```javascript
{
  _id: ObjectId("..."),
  name: "Ashwin Sivagnanam",
  email: "ashwin@example.com",
  password: "$2b$10$...", // store a password hash, never plaintext
  role: "REQUESTER",      // REQUESTER | APPROVER
  createdAt: ISODate("2026-12-11T08:00:00Z")
}
```

| Field | Type | Key | Description |
|---|---|---|---|
| `_id` | ObjectId | PK | Unique user identifier |
| `name` | String | — | User's name |
| `email` | String | UK | Unique email used for login |
| `password` | String | — | Password hash stored by the backend |
| `role` | String | — | `REQUESTER` or `APPROVER` |
| `createdAt` | Date | — | Account creation timestamp |

**Recommended index**

```javascript
db.users.createIndex({ email: 1 }, { unique: true });
```

The unique index prevents multiple accounts from using the same email address.

> Security note: the uploaded diagram labels this field `password`. In the implementation, store a secure hash (for example, bcrypt output) in that field, never the original password. You may alternatively name it `passwordHash` in both the code and documentation.

### `access_requests`

One document represents one access request.

```javascript
{
  _id: ObjectId("..."),
  requesterId: ObjectId("..."), // references users._id

  resourceName: "GitHub Repository",
  accessType: "READ",
  reason: "Need access to complete the assigned project",

  status: "PENDING", // PENDING | APPROVED | REJECTED

  approvedBy: null,       // references users._id; null until approved/rejected
  approverRemarks: null,  // null until the approver adds remarks

  createdAt: ISODate("2026-12-11T08:30:00Z"),
  updatedAt: ISODate("2026-12-11T08:30:00Z")
}
```

| Field | Type | Key | Nullable | Description |
|---|---|---|---|---|
| `_id` | ObjectId | PK | No | Unique request identifier |
| `requesterId` | ObjectId | FK | No | User who submitted the request; references `users._id` |
| `resourceName` | String | — | No | Name of the resource for which access is requested |
| `accessType` | String | — | No | Requested access type, such as READ or WRITE (define the allowed values in the application) |
| `reason` | String | — | No | Reason for requesting access |
| `status` | String | — | No | `PENDING`, `APPROVED` or `REJECTED` |
| `approvedBy` | ObjectId | FK | Yes | Approver who processed the request; references `users._id` |
| `approverRemarks` | String | — | Yes | Approver's comment or reason |
| `createdAt` | Date | — | No | Request submission timestamp |
| `updatedAt` | Date | — | No | Last update timestamp |

**Recommended indexes**

```javascript
db.access_requests.createIndex({ requesterId: 1, createdAt: -1 });
db.access_requests.createIndex({ status: 1, createdAt: 1 });
db.access_requests.createIndex({ approvedBy: 1 });
```

These indexes support the requester's own request list, the approver's status-based queue and filtering by approver.

## 4. The critical business rule

The assignment states:

> A user can have only one pending access request at any given time. If a pending request already exists, new requests must be rejected.

A requester may submit another request after the previous request becomes `APPROVED` or `REJECTED`.

### Enforce the rule in MongoDB

Create a unique partial index:

```javascript
db.access_requests.createIndex(
  { requesterId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "PENDING" },
    name: "one_pending_request_per_requester"
  }
);
```

**What this index guarantees**

- A requester can have many historical requests.
- A requester can have zero or one request with `status: "PENDING"`.
- A second pending request for the same requester is rejected by MongoDB.
- When the existing request changes to `APPROVED` or `REJECTED`, it no longer matches the partial index. The requester can then submit another request.

Do not rely only on a frontend check or a backend `findOne()` check. Two simultaneous submissions could both pass a preliminary check. The unique partial index is the database-level protection against that race condition.

### Backend example

```javascript
// Get the user ID from the verified JWT, not from the request body.
const requesterId = req.user.id;

try {
  const accessRequest = await AccessRequest.create({
    requesterId,
    resourceName: req.body.resourceName,
    accessType: req.body.accessType,
    reason: req.body.reason,
    status: "PENDING",
    approvedBy: null,
    approverRemarks: null
  });

  return res.status(201).json(accessRequest);
} catch (error) {
  if (error.code === 11000) {
    return res.status(409).json({
      message: "You already have a pending access request."
    });
  }

  throw error;
}
```

Adapt the example to your Mongoose model and Express error-handling middleware. Validate all required fields on the server before inserting.

## 5. Relationships

A box in the ER diagram represents a collection. `PK` means primary key, `FK` means foreign key/reference, and `UK` means unique key.

### Mermaid ER diagram

```mermaid
erDiagram
    USERS ||--o{ ACCESS_REQUESTS : "SUBMITS"
    USERS o|--o{ ACCESS_REQUESTS : "APPROVES"

    USERS {
        ObjectId _id PK
        string name
        string email UK
        string password
        string role
        date createdAt
    }

    ACCESS_REQUESTS {
        ObjectId _id PK
        ObjectId requesterId FK
        string resourceName
        string accessType
        string reason
        string status
        ObjectId approvedBy FK "nullable"
        string approverRemarks "nullable"
        date createdAt
        date updatedAt
    }
```

### Every relationship

| # | Relation | Type | Field | Meaning |
|---|---|---|---|---|
| 1 | `users` → `access_requests` (requester) | 1:M | `access_requests.requesterId` | Each access request has exactly one requester; a user can submit zero or many requests over time |
| 2 | `users` → `access_requests` (approver) | 1:M, optional on request | `access_requests.approvedBy` | A processed request can reference one approver; an approver can process zero or many requests |

### Understanding the relationships

**1:M — User submits requests**

One user can submit multiple requests over time. Each request belongs to exactly one requester through `requesterId`.

**1:M — User approves requests**

One approver can process multiple requests. Each processed request records the approver's ID in `approvedBy`. This field is `null` until an approver acts.

The one-pending-request rule is an additional constraint on the requester relationship: although a user can have many requests in total, only one can be in `PENDING` status at a time.

## 6. How the collections refer to each other

MongoDB does not automatically enforce foreign keys in the same way as a relational database. The application must validate references.

### Find a requester's requests

```javascript
db.access_requests.find({
  requesterId: ObjectId("USER_OBJECT_ID")
}).sort({ createdAt: -1 });
```

### Find all pending requests

```javascript
db.access_requests.find({
  status: "PENDING"
}).sort({ createdAt: 1 });
```

### Find the approver for a processed request

```javascript
const request = db.access_requests.findOne(
  { _id: ObjectId("REQUEST_OBJECT_ID") },
  { approvedBy: 1 }
);

db.users.findOne(
  { _id: request.approvedBy },
  { name: 1, email: 1, role: 1 }
);
```

### Check whether a requester already has a pending request

```javascript
db.access_requests.findOne({
  requesterId: ObjectId("USER_OBJECT_ID"),
  status: "PENDING"
});
```

This query can be used to show a helpful message, but the unique partial index must enforce the rule under concurrent requests.

## 7. Approval and rejection

Only a verified user with the `APPROVER` role should be allowed to process requests. The backend should update a request only if its current status is `PENDING`.

### Approve

```javascript
db.access_requests.updateOne(
  {
    _id: ObjectId("REQUEST_OBJECT_ID"),
    status: "PENDING"
  },
  {
    $set: {
      status: "APPROVED",
      approvedBy: ObjectId("APPROVER_USER_ID"),
      approverRemarks: "Access granted",
      updatedAt: new Date()
    }
  }
);
```

### Reject

```javascript
db.access_requests.updateOne(
  {
    _id: ObjectId("REQUEST_OBJECT_ID"),
    status: "PENDING"
  },
  {
    $set: {
      status: "REJECTED",
      approvedBy: ObjectId("APPROVER_USER_ID"),
      approverRemarks: "Access request rejected with reason",
      updatedAt: new Date()
    }
  }
);
```

Check the update result. If no document matched, the request either does not exist or is no longer pending. Do not return a success response in that case.

## 8. Role permissions

| Action | REQUESTER | APPROVER |
|---|---:|---:|
| Register and log in | Yes | Yes, if approver account creation is permitted by the application |
| Submit an access request | Yes | No, unless explicitly supported |
| View own request status | Yes | — |
| View all access requests | No | Yes |
| Approve a pending request | No | Yes |
| Reject a pending request | No | Yes |

Role checks must be enforced by backend middleware/controllers. Hiding buttons in the frontend is not security.

Do not let a public registration request freely choose the `APPROVER` role. Use a controlled process to create or assign approver accounts.

## 9. Suggested API endpoints

These are suggested endpoint names; use the actual routes implemented in your project.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public, with safe role assignment | Register a user |
| POST | `/api/auth/login` | Public | Authenticate and return JWT |
| POST | `/api/requests` | REQUESTER | Submit an access request |
| GET | `/api/requests/my` | REQUESTER | View own requests |
| GET | `/api/requests` | APPROVER | View all requests |
| PATCH | `/api/requests/:id/approve` | APPROVER | Approve a pending request |
| PATCH | `/api/requests/:id/reject` | APPROVER | Reject a pending request |

## 10. Important implementation notes

1. Hash passwords before storing them. Never store plaintext passwords.
2. Use JWT authentication for protected APIs.
3. Verify the JWT and derive the user's ID and role from the verified token.
4. Enforce REQUESTER/APPROVER permissions on the backend.
5. Do not trust a requester ID supplied by the browser; use the authenticated user's ID.
6. Validate request fields and allowed status transitions on the server.
7. Create the unique email index and the unique partial pending-request index in the actual database.
8. Store database credentials and JWT secrets in environment variables. Do not commit `.env`.
9. Prefer deactivating accounts rather than deleting users referenced by existing requests.

---

## 11. GitHub folder structure

Place this file in the repository:

```text
Access-Request-Management-Portal/
├── backend/
├── frontend/
├── docs/
│   └── database-design.md
└── README.md
```

Add this section to the root `README.md`:

```markdown
## Database Design

The project uses MongoDB with two main collections:
- `users` — user accounts and roles.
- `access_requests` — access request details and approval status.

See [Database Design and Collections](docs/database-design.md)
for the document structures, relationships, indexes and business-rule enforcement.
```

### Commit and push

```bash
git add docs/database-design.md README.md
git commit -m "docs: add access request database design"
git push
```

## 12. Submission checklist

- [ ] `users` collection stores registered users.
- [ ] Passwords are stored as secure hashes.
- [ ] Roles are restricted to `REQUESTER` and `APPROVER`.
- [ ] `access_requests` stores submitted requests in MongoDB.
- [ ] `requesterId` references the submitting user.
- [ ] `approvedBy` references the approver and is nullable before a decision.
- [ ] Request status is retrieved from the database.
- [ ] Only APPROVER users can approve/reject.
- [ ] Only PENDING requests can be approved/rejected.
- [ ] A requester cannot have two PENDING requests.
- [ ] The unique partial index exists in the database.
- [ ] Duplicate-key errors return HTTP 409 with a clear message.
- [ ] JWT and database secrets are in environment variables.
- [ ] README includes database design, API endpoints and local setup instructions.

**Reminder:** This Markdown document describes the data model. It does not create the collections or indexes by itself. Your actual Mongoose schemas, MongoDB indexes and backend authorization logic must implement the design.
