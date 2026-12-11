# Access Request Management Portal (FSD-05)

Requesters submit access requests; approvers approve or reject them.
Stack: React (Vite), Node.js, Express, MongoDB (Mongoose), JWT.

## Setup
Needs Node.js 18.18+ and MongoDB (local or Atlas).

Backend:

    cd backend
    npm install
    cp .env.example .env      # then edit the secrets and approver details
    npm run seed:approver
    npm run dev

Frontend (second terminal):

    cd frontend
    npm install
    npm run dev               # open http://localhost:5173

## API
| Method | Endpoint | Access |
|---|---|---|
| POST | /api/auth/register | Public (always REQUESTER) |
| POST | /api/auth/login | Public |
| POST | /api/requests | REQUESTER |
| GET | /api/requests/my | REQUESTER |
| GET | /api/requests | APPROVER |
| PATCH | /api/requests/:id/approve | APPROVER |
| PATCH | /api/requests/:id/reject | APPROVER (remarks required) |

## Rules
- One PENDING request per requester, enforced by a unique partial index (HTTP 409).
- Only PENDING requests can be decided.
- Access types: READ, WRITE, ADMIN.

## Manual test
1. Register a requester and send a request.
2. POST a second request with the same token: expect 409.
3. Sign in as the approver and approve or reject it.
4. Sign in as the requester: the decision shows and a new request is allowed.

## Database design
See [docs/database-design.md](docs/database-design.md).
