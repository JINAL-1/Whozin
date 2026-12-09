# Whozin – Who's In

**COMP 3415 – Software Engineering Project | Lakehead University**  
**P5 – Final Engineering Release | December 2026**

> A centralized event discovery and promotion platform for the Thunder Bay community.

**Live application:** https://whozin-navy.vercel.app/  
**Backend API:** https://whozin-backend.onrender.com  
**Team repository:** https://github.com/JINAL-1/Whozin

> **Deployment note:** The frontend is hosted on Vercel, the API on Render, and the database on Aiven MySQL. The Render service uses a free tier and sleeps after about 15 minutes without traffic, so the first request after a quiet period can take up to a minute.

## Team

**Team Name:** Whozin (Who's In)

| Team Member | Email |
|---|---|
| Pranavv Patel | ppate218@lakeheadu.ca |
| Jinal Parekh | jparekh5@lakeheadu.ca |
| Dean Facho | dfacho@lakeheadu.ca |
| Julia Petterle | jgpetter@lakeheadu.ca |
| Krishi Patel | kpate176@lakeheadu.ca |

## Project Overview

Event information in Thunder Bay is spread across social media, posters, and individual organization websites. Whozin makes local events easier to discover and promote through a centralized web application for attendees, organizers and administrators.

**P5 milestone:** The final release completes the planned scope on top of the P3 and P4 iterations. It adds paid tickets with Stripe (test mode) and refunds, reCAPTCHA on login and signup, a personalized For You page, a My Tickets page, superuser moderation, and ticket price validation for paid events. Events disappear automatically once they start (Thunder Bay time), and every protected action is checked on the backend.

## Features (P5 Final Release)

- **Accounts and authentication (US-01):** Attendee and organizer signup and login with JWT authentication, role-based access and Google reCAPTCHA v2. Suspended accounts are blocked.
- **Create events (US-02):** Organizers create events in Thunder Bay with dates from today onward. Paid events require a ticket price between $0.50 and $10,000.
- **Edit and cancel events (US-03):** Organizers update or cancel their own events from My Events.
- **For You (US-04):** Logged-in attendees see recommended upcoming events.
- **Search events (US-05):** Search upcoming events by keyword and location. Events are hidden from the homepage, search and My Events once they start.
- **Register for free events (US-06):** One-click registration with duplicate prevention. The event page remembers if you're going and shows the going count.
- **Paid tickets with Stripe (US-07):** Attendees buy a ticket through Stripe Checkout in test mode. The server sets the price, verifies the payment with Stripe and also accepts a signed Stripe webhook, so a ticket is saved even if the attendee closes the tab. Cancelled and failed payments never create a ticket.
- **My Tickets (US-08):** Attendees see their upcoming and past registrations and ticket details.
- **Cancel or refund (US-09):** Free registrations can be cancelled at any time. Paid tickets are refunded in full through Stripe until the event starts (always, if the organizer cancelled the event). A refunded payment can't be reused.
- **Share events (US-10):** Each event has its own page at `/events/:id` with copy link and sharing to email, WhatsApp, Facebook and X.
- **Add to calendar (US-11):** Download an `.ics` calendar file from the event page.
- **Administration:** A superuser suspends or restores accounts and archives or restores events. Suspended users can't use protected features.

### Final Product Backlog

| ID | User story | Final status | Notes |
|---|---|---|---|
| US-01 | Create Account and Log In | Completed | JWT roles, reCAPTCHA, suspended accounts blocked |
| US-02 | Create Event | Completed | Thunder Bay locations, dates from today, ticket price for paid events |
| US-03 | Edit / Cancel Event | Completed | Organizers manage their own events in My Events |
| US-04 | Personalized Event Feed | Completed | For You page with recommended upcoming events |
| US-05 | Search Events by Location and Keyword | Completed | Upcoming events only |
| US-06 | Register for Free Event | Completed | Duplicate prevention, status remembered, going count |
| US-07 | Purchase Tickets with Stripe | Completed | Stripe Checkout (test mode), server-side verification, signed webhook |
| US-08 | View and Present My Tickets | Partly completed | My Tickets page and ticket API; QR code for door check-in deferred |
| US-09 | Cancel Registration or Request Refund | Completed | Free cancel; paid tickets refunded through Stripe until the event starts |
| US-10 | Share Events | Completed (external sharing) | In-app posts deferred |
| US-11 | Add to Calendar (`.ics`) | Completed | Calendar download on event pages |
| US-12 | Notifications and Reminders | Deferred | Not started |
| Admin | Superuser moderation | Completed | Account suspension and restore, event archiving and restore |

## Technology Stack and Deployment

| Layer | Technology / Hosting | Responsibility |
|---|---|---|
| Frontend | React, Vite, React Router / **Vercel** | Pages, search, event management, sharing, registration, tickets and payment screens |
| Backend | Node.js, Express / **Render** | REST API, validation, authentication and authorization, payments, moderation |
| Database | MySQL / **Aiven** | `users`, `events`, `registrations` and `refunded_payments` |
| Payments | Stripe Checkout and Refunds (test mode) | Card payments and refunds; Whozin never handles card numbers |
| Bot protection | Google reCAPTCHA v2 | Login and signup, verified on the backend |
| Authentication | JWT | Protected API requests, checked against the database on every request |
| Testing | Jest, Supertest, Vitest, React Testing Library, ESLint, Vite build | Backend and frontend automated tests, linting, production build |
| Collaboration | Git, GitHub | Branches, pull requests, code review and integration |

### Architecture

![WHOZIN P3 Architecture Diagram](docs/images/architecture-p3.png)

The three-tier design from P3 is unchanged: the React frontend talks only to the Express API, and the API is the only part that reads or writes MySQL. P5 adds two external services that the backend always checks itself: Stripe for payments and refunds, and Google reCAPTCHA for login and signup. Payment code lives in its own routes (`backend/src/routes/payments.js`, `backend/src/routes/stripeWebhook.js`) and services (`backend/src/services/`).

## Run WHOZIN Locally (TA Setup)

> **You can use the public deployment above without installing anything.** The following steps run a separate local instance. Keep the backend and frontend in separate terminals. Local data does not sync with Aiven.

### Prerequisites

- Git
- Node.js and npm (a version compatible with the installed Vite release)
- MySQL Server and an account allowed to create the schema
- Optional, for paid tickets: a free Stripe account in test mode

### 1. Clone and install dependencies

```bash
git clone https://github.com/JINAL-1/Whozin.git
cd Whozin

cd backend
npm install
cd ../frontend
npm install
cd ..
```

### 2. Initialize the local MySQL database

On a **new local database**, import the full schema from the repository root:

```bash
mysql -u root -p < backend/schema.sql
```

On an **existing database** created before P5, apply the migrations instead of the full schema:

```bash
mysql -u root -p whozin < backend/migrations/001_add_admin_role.sql
mysql -u root -p whozin < backend/migrations/2026-12-07-paid-tickets.sql
```

`001_add_admin_role.sql` adds the admin role, account status and archived events. `2026-12-07-paid-tickets.sql` adds `amount_paid` and `stripe_session_id` to `registrations` and creates the `refunded_payments` table. **Review any SQL before running it against a production database.**

### 3. Configure backend environment variables

Copy `backend/.env.example` to `backend/.env` and fill in your own values:

```dotenv
PORT=3001
DB_HOST=127.0.0.1
DB_USER=root
DB_PASSWORD=your_local_mysql_password
DB_NAME=whozin
JWT_SECRET=replace_with_a_long_random_string

# Paid tickets (optional locally). Stripe TEST keys only.
STRIPE_SECRET_KEY=sk_test_your_key
STRIPE_WEBHOOK_SECRET=whsec_your_secret
FRONTEND_URL=http://localhost:5173

# reCAPTCHA v2. For local testing you can use Google's public test keys (see below).
RECAPTCHA_SECRET_KEY=your_recaptcha_secret
RECAPTCHA_HOSTNAMES=localhost,testkey.google.com
```

- Without `STRIPE_SECRET_KEY`, paid checkout returns a "not set up" message and the rest of the app still works.
- Without `STRIPE_WEBHOOK_SECRET`, the webhook endpoint is turned off. Tickets are still saved when the attendee returns from Stripe.
- Login and signup need reCAPTCHA. For local testing, Google provides public v2 test keys that always pass: site key `6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI` and secret key `6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe` ([reCAPTCHA FAQ](https://developers.google.com/recaptcha/docs/faq)). Never use them in production.

**Never commit `.env`, database credentials, JWT secrets, Stripe keys or reCAPTCHA secret keys.** The production values are set only in the Render and Vercel dashboards.

### 4. Configure frontend environment variables

Create `frontend/.env.local`:

```dotenv
VITE_API_URL=http://localhost:3001
VITE_DEMO_MODE=false
VITE_RECAPTCHA_SITE_KEY=your_recaptcha_site_key
```

With demo mode set to `false`, the frontend uses the API instead of sample data.

### 5. Start the backend (Terminal 1)

```bash
cd backend
npm start
```

The backend runs at `http://localhost:3001` with the example configuration.

### 6. Start the frontend (Terminal 2)

```bash
cd frontend
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:5173`).

### 7. Verify the local application

1. Sign up or log in as an **organizer** and create a free event and a paid event.
2. Check both appear on the homepage and in Search Events; edit one and cancel another.
3. Open an event's `/events/:id` page and test **Copy link**, a share option and **Add to Calendar**.
4. Log in as an **attendee**, register for the free event, and check that registering again is blocked.
5. On the paid event, select **Buy ticket** and pay with Stripe's test card `4242 4242 4242 4242`, any future expiry date and any CVC. The event page should show "You have a ticket".
6. Select **Cancel ticket and get refund** and confirm. The refund appears under Payments in the Stripe dashboard (test mode).
7. Open **My Tickets** and **For You** as the attendee.

To inspect tickets in a local database:

```sql
USE whozin;
SELECT id, attendee_id, event_id, amount_paid, stripe_session_id, registered_at
FROM registrations
ORDER BY registered_at DESC;
```

## Automated Tests and Build

Backend tests run **from `backend/`**. They replace MySQL and Stripe with fakes, so no database or keys are needed:

```bash
cd backend
npm install
npm test
```

Frontend tests, lint and build run **from `frontend/`**:

```bash
cd frontend
npm install
npx vitest run
npm run lint
npm run build
```

**Latest result (December 9, 2026, `main`): 123/123 backend tests passed across 7 suites, and 133/133 frontend tests passed across 11 test files.** The Vite production build also completed. Rerun both suites on the latest commit, since results change as the final branches are merged.

| Area | Test files | Covers |
|---|---|---|
| Backend | `auth`, `getEvent`, `searchEvents`, `registration`, `eventPrice`, `payments`, `stripeWebhook` | Login checks, events, upcoming-only search, registration and cancel, ticket price validation, checkout, payment confirmation, refunds, webhook signatures |
| Frontend | `components`, `navigation`, `homepage`, `SearchEvents`, `CreateEvent`, `MyEvents`, `shareEvent`, `eventTiming`, `eventRegistration`, `eventTickets`, `eventApiPrice` | Shared components and routing, homepage, search, event forms and validation, event page and sharing, hiding started events, registration, ticket purchase and refund |

Some tests mock the API, database or Stripe, so they are not end-to-end tests. The team also tested the full payment flow manually against a Stripe sandbox and the deployed Vercel, Render and Aiven setup.

## API Overview

See `backend/src/routes/` for exact request bodies and authorization rules.

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/auth/register` | Create an attendee or organizer account (reCAPTCHA required) |
| `POST` | `/api/auth/login` | Log in and get a JWT (reCAPTCHA required) |
| `GET` | `/api/events` | Search upcoming published events by keyword and location |
| `GET` | `/api/events/recommended` | Recommended events for the logged-in attendee (For You) |
| `GET` | `/api/events/mine` | The logged-in organizer's events |
| `GET` | `/api/events/:id` | One event, including cancelled events with their status |
| `POST` | `/api/events` | Create an event (organizer) |
| `PUT` | `/api/events/:id` | Edit an event (its organizer) |
| `PATCH` | `/api/events/:id/cancel` | Cancel an event (its organizer) |
| `GET` | `/api/registrations/mine` | The attendee's registrations and tickets (My Tickets) |
| `GET` | `/api/registrations/:eventId` | Whether the attendee is going and whether the ticket was paid |
| `GET` | `/api/registrations/:eventId/ticket` | Ticket details for one event |
| `POST` | `/api/registrations/:eventId` | Register for a free event |
| `DELETE` | `/api/registrations/:eventId` | Cancel a free registration |
| `POST` | `/api/payments/checkout/:eventId` | Start a Stripe Checkout session for a paid event |
| `POST` | `/api/payments/confirm` | Verify a Checkout session with Stripe and save the ticket |
| `POST` | `/api/payments/refund/:eventId` | Refund a paid ticket through Stripe |
| `POST` | `/api/payments/webhook` | Stripe webhook (signed by Stripe; not for direct use) |
| `GET` | `/api/admin/users` | List users (admin) |
| `PATCH` | `/api/admin/users/:id/suspend`, `/api/admin/users/:id/restore` | Suspend or restore an account (admin) |
| `GET` | `/api/admin/events` | List events (admin) |
| `PATCH` | `/api/admin/events/:id/archive`, `/api/admin/events/:id/restore` | Archive or restore an event (admin) |
| `GET` | `/api/admin/events/:id/registrations` | Registrations for an event (admin) |

`/events/:id` is the **frontend page route** for one event. Routes that need a login share one check in `backend/src/middleware/auth.js`: no token returns `401`, and an expired or invalid token returns `403`.

## Project Structure

```text
Whozin/
├── backend/
│   ├── schema.sql           # Full database schema
│   ├── migrations/          # Changes for existing databases (admin, paid tickets)
│   ├── src/
│   │   ├── middleware/      # Login, admin and reCAPTCHA checks
│   │   ├── routes/          # Auth, events, registrations, payments, webhook, admin
│   │   ├── services/        # Stripe and ticket helpers
│   │   └── utils/           # Thunder Bay time helpers
│   └── tests/               # Jest and Supertest
├── frontend/
│   └── src/
│       ├── pages/           # Home, search, event page, For You, My Tickets, My Events, etc.
│       ├── components/      # Shared UI, events, tickets, layout
│       ├── services/        # API calls, including payments and registrations
│       └── tests/           # Vitest and React Testing Library
├── docs/                    # Design guidelines and architecture diagram
└── README.md
```

See `frontend/README.md` for more frontend details.

## Design and Branding

- Logo assets: `frontend/public/brand/` and `frontend/public/favicon.svg`.
- Design guidelines: [`docs/design-guidelines.md`](docs/design-guidelines.md).

## Known Limitations and Future Work

- **Free hosting:** The Render backend sleeps when idle, so the first visit can be slow. A paid plan would keep it awake.
- **Test-mode payments:** Stripe runs in test mode. Real payments would need a verified Stripe account and payouts to organizers (Stripe Connect).
- **Tickets:** One ticket per purchase. QR codes for door check-in (US-08) and organizer-issued refunds are not built.
- **Notifications (US-12):** Email or push reminders need a scheduler and an email service and were deferred.
- **In-app posts (US-10):** Sharing works through external links; posting inside Whozin was left out.
