# Airbnb Trip Cost Estimator

A web app that estimates what a trip would actually cost around an Airbnb-style
stay. You pick a destination, a property, dates, a guest count, and a currency,
and it adds up the accommodation plus daily food and local transit and shows an
itemized breakdown and a per-guest total.

## Project background

This started as a group project at Penn State University. The goal of the
assignment was to get hands-on experience deploying a three-tier application on
AWS, so the team built the app across a web tier, an application tier, and a
database tier and ran each one on its own AWS EC2 instance.

## Branches

- **`main`** — the updated portfolio version. Same UI and core application as
  the course project, plus improved documentation, a local demo mode with
  sample data, Docker for a local MongoDB, automated tests, and GitHub Actions
  CI.
- **`original-course-project`** — the original Penn State group project as the
  team submitted it, before any of these portfolio improvements. Kept so the
  original teamwork stays visible and unchanged.

## What problem it solves

When you compare trips you usually only see the nightly rate. The real cost also
includes cleaning and service fees, taxes, daily food, and getting around town,
and all of that shifts with trip length, group size, and currency. This app puts
those pieces in one place so you can compare options by total cost instead of
just the nightly price.

## Features

- Browse destinations and the number of listings available in each.
- Filter listings by city and by the number of guests they accommodate.
- Estimate a full trip cost with a line-item breakdown: lodging, cleaning fee,
  service fee, taxes, food, and transportation.
- See a per-guest cost alongside the total.
- Convert the total into USD, EUR, GBP, or CAD using live exchange rates.
- View the source and basis for each cost component, including whether a rate
  is verified or provisional.

## Screenshots and demo

### Original AWS deployment

The course project running on the three-tier AWS EC2 setup.

![Original app homepage on AWS](docs/screenshots/aws-homepage.png)

![Original trip estimate on AWS](docs/screenshots/aws-trip-estimate.png)

A short video walkthrough of the original project is available here:
[demonstration video](docs/screenshots/demo-video.md).

### Local demo (optional)

The same app running in local demo mode with the bundled sample data.

![Local demo trip estimate](docs/screenshots/local-demo.png)

## Technology stack

| Tier         | Technology                                   |
| ------------ | -------------------------------------------- |
| Web          | React 19, Vite                               |
| Application  | Node.js, Express 5                           |
| Database     | MongoDB (driver v7)                          |
| External API | Frankfurter currency exchange API            |
| Local dev    | Docker Compose (MongoDB 7.0)                 |

## Architecture

The application follows a three-tier design. In the original project each tier
ran on its own AWS EC2 instance.

```mermaid
flowchart TD
    User([User's browser])

    subgraph Web["Web tier"]
        React["React + Vite SPA"]
    end

    subgraph App["Application tier"]
        Express["Express REST API<br/>/api/health, /api/destinations,<br/>/api/listings, /api/estimate"]
    end

    subgraph Data["Database tier"]
        Mongo[("MongoDB<br/>airbnb.listings")]
    end

    Frankfurter["Frankfurter<br/>currency API"]

    User -->|HTTPS| React
    React -->|"/api requests"| Express
    Express -->|"driver queries"| Mongo
    Express -->|"exchange rates"| Frankfurter
```

### Web tier

A React single-page application served by Vite. It lets the user choose a
destination, property, dates, guests, and currency, and renders the returned
cost breakdown. In development, Vite proxies `/api` requests to the application
tier (see `web/vite.config.js`), so the browser only talks to the web tier.

### Application tier

An Express REST API (`app/server.js`). It validates each request, reads listing
data from MongoDB, works out the cost (food and local transit per travel day,
with 75% of the food budget on the arrival and departure days), and converts the
total with the Frankfurter API. The MongoDB connection string comes from an
environment variable, so no credentials live in the code.

### Database tier

MongoDB, in a database named `airbnb` with a `listings` collection. The
original project populated it with Inside Airbnb data. For local use this
repository provides a fictional sample dataset and a seed script (see
[`db/README.md`](db/README.md)).

## Repository structure

```
.
├── app/
│   ├── server.js            # Express application tier (API + app factory)
│   └── lib/
│       └── calc.js          # pure cost/validation helpers (unit-tested)
├── web/                     # React + Vite web tier
│   ├── src/
│   ├── index.html
│   └── vite.config.js
├── db/
│   ├── seed/
│   │   └── listings.sample.json   # fictional demo listings
│   ├── seed.js              # idempotent local seed script
│   └── README.md            # schema and seeding instructions
├── test/
│   ├── unit/                # unit tests for app/lib/calc.js
│   └── integration/         # HTTP tests for the API routes
├── docs/
│   ├── screenshots/
│   └── README.md
├── .github/
│   └── workflows/
│       └── ci.yml           # GitHub Actions CI
├── docker-compose.yml       # local MongoDB (pinned to 7.0)
├── .env.example             # template for .env / .env.demo
├── package.json             # application tier scripts and dependencies
└── README.md
```

## Local installation and startup

### Prerequisites

- Node.js 20.19+ or 22+ (CI runs on Node 22 LTS; developed on Node 24).
  Vite 7 requires this range.
- Docker Desktop (for the local MongoDB), or your own MongoDB instance

### 1. Install dependencies

```bash
npm install            # application tier
npm run web:install    # web tier (installs in web/)
```

### 2. Configure the local demo environment

Copy the demo environment template to `.env.demo`:

```bash
cp .env.example .env.demo
```

`.env.demo` is used by the demo commands (via `ENV_FILE` / `--env-file`), so it
is kept separate from any `.env` you may already have. Both files are
gitignored. The defaults match the bundled local MongoDB and enable demo mode;
adjust only if you change the Docker settings.

### 3. Start the database and load demo data

```bash
npm run db:up    # start local MongoDB (docker compose up -d), bound to 127.0.0.1
npm run seed     # load the 12 fictional sample listings (uses .env.demo)
```

`npm run seed` is idempotent and refuses to run against anything other than a
local database, so it cannot modify a remote or production instance. Demo mode
startup applies the same local-only check.

### 4. Start the application and web tiers

In one terminal, start the application tier in demo mode:

```bash
npm run demo     # application tier on http://localhost:3000 (uses .env.demo)
```

In a second terminal, start the web tier:

```bash
npm run web:dev  # Vite dev server, proxies /api to :3000
```

Then open the web tier in your browser:

- Web application: **http://localhost:5173**
- API health check: **http://localhost:3000/api/health**

### Stopping the local environment

- Stop the dev servers with `Ctrl+C` in each terminal.
- Stop the database with `npm run db:down`. This keeps the data volume.
- To remove the stored data as well: `docker compose down -v`.

### Running without demo mode

`npm run dev` and `npm start` read `.env` and leave `DEMO_MODE` unset, which
reproduces the original Inside Airbnb behavior. This requires a MongoDB that is
already populated with Inside Airbnb listings.

## Environment variables

| Variable            | Required | Description                                                                 |
| ------------------- | -------- | --------------------------------------------------------------------------- |
| `PORT`              | No       | Port for the application tier. Defaults to `3000`.                          |
| `MONGO_URL`         | Yes      | MongoDB connection string. The app exits on startup if it is missing.      |
| `DEMO_MODE`         | No       | `true` uses the `"Demo Data"` listing source. Unset/`false` keeps the original `"Inside Airbnb"` behavior. |
| `ENV_FILE`          | No       | Which env file the seed script loads. Defaults to `.env.demo` for the seed script and `.env` for the app. Ignored when `MONGO_URL` is already set. |
| `TEST_MONGO_URL`    | No       | Connection string the integration tests use. Defaults to the local Docker MongoDB. Tests always use an isolated test database. |

See `.env.example` for a ready-to-copy template. Never commit a real `.env` or
`.env.demo`; both are gitignored. The seed script only writes to a local host
and has no remote override.

## API documentation

All endpoints are served by the application tier under `/api`. Responses are
JSON. Examples assume the app tier runs on `http://localhost:3000`.

### `GET /api/health`

Liveness and database-connectivity check.

```bash
curl http://localhost:3000/api/health
```

```json
{ "status": "ok", "database": "connected" }
```

### `GET /api/destinations`

Lists destinations that have listings, with a count per destination.

```bash
curl http://localhost:3000/api/destinations
```

```json
[
  { "location": "Chicago, IL", "total": 4 },
  { "location": "New York, NY", "total": 4 },
  { "location": "Seattle, WA", "total": 4 }
]
```

### `GET /api/listings`

Returns listings, filtered by city and minimum guest capacity, sorted by
nightly rate ascending.

| Query param | Type    | Notes                                   |
| ----------- | ------- | --------------------------------------- |
| `city`      | string  | Optional. Exact `location` match.       |
| `guests`    | integer | Optional, defaults to 1. Must be ≥ 1.   |

```bash
curl "http://localhost:3000/api/listings?city=Seattle,%20WA&guests=2"
```

```json
[
  {
    "id": "6710a1b2c3d4e5f600000001",
    "name": "DEMO — Capitol Hill Compact Studio",
    "location": "Seattle, WA",
    "nightlyRate": 112,
    "cleaningFee": 45,
    "serviceFee": 38,
    "taxRate": 0.08,
    "maxGuests": 2,
    "source": "Demo Data"
  }
]
```

### `GET /api/estimate`

Calculates the full trip cost for one listing.

| Query param | Type    | Notes                                              |
| ----------- | ------- | -------------------------------------------------- |
| `listingId` | string  | Required. A valid MongoDB ObjectId from a listing. |
| `checkIn`   | string  | Required. `YYYY-MM-DD`, today or later.            |
| `checkOut`  | string  | Required. `YYYY-MM-DD`. Trip must be 1–30 nights.  |
| `guests`    | integer | Required. Must be ≥ 1 and ≤ the listing's maximum. |
| `currency`  | string  | Optional, default `USD`. One of USD, EUR, GBP, CAD. |

```bash
curl "http://localhost:3000/api/estimate?listingId=6710a1b2c3d4e5f600000001&checkIn=2026-06-01&checkOut=2026-06-05&guests=2&currency=USD"
```

Abbreviated response:

```json
{
  "listing": "DEMO — Capitol Hill Compact Studio",
  "location": "Seattle, WA",
  "nights": 4,
  "guests": 2,
  "currency": "USD",
  "exchangeRate": 1,
  "breakdown": {
    "lodging": 448,
    "cleaning": 45,
    "service": 38,
    "taxes": 42.48,
    "food": 783,
    "transportation": 60
  },
  "total": 1416.48,
  "perGuest": 708.24,
  "source": "Demo Data",
  "disclaimer": "Accommodation listings are fictional demo data, not real listings or live prices. ..."
}
```

Validation errors return `400` with an `{ "error": "..." }` body. A missing
listing returns `404`. Exchange-rate or calculation failures return `503`.

## Testing

Tests use Node.js's built-in test runner, so no extra test framework is
installed.

- **Unit tests** (`test/unit/`) cover the pure calculation and validation
  helpers in `app/lib/calc.js`: night counting, date validation, accommodation
  and fee/tax math, food and transportation costs, totals and per-guest cost,
  currency conversion, and rounding. They need no database or network.
- **Integration tests** (`test/integration/`) exercise the real Express routes
  through HTTP, including guest filtering, invalid and nonexistent listings,
  unsupported currencies, invalid dates, excessive guests, and demo-data
  labeling. The exchange-rate call is mocked, so the tests are deterministic
  and run offline.

```bash
npm run test:unit         # unit tests only (no database needed)
npm run test:integration  # integration tests (needs MongoDB, see below)
npm test                  # the complete suite
```

`npm test` exits non-zero if any test fails.

### Test database requirements

Unit tests need nothing. Integration tests need a reachable MongoDB and use a
dedicated database named `airbnb_integration_test`, which they drop on
teardown. They connect with `TEST_MONGO_URL` (default:
`mongodb://appuser:localdevpassword@localhost:27017/?authSource=admin`, the
local Docker MongoDB) and never read the application's `MONGO_URL`, so they
cannot reach the demo or any real database.

To run them locally, start the local MongoDB first:

```bash
npm run db:up
npm run test:integration
```

## npm scripts

| Script                     | What it does                                              |
| -------------------------- | --------------------------------------------------------- |
| `npm start`                | Start the app tier using `.env`.                          |
| `npm run dev`              | Start the app tier with file watching, using `.env`.      |
| `npm run demo`             | Start the app tier in demo mode using `.env.demo`.        |
| `npm run seed`             | Load the fictional demo listings into local MongoDB.      |
| `npm run db:up`            | Start local MongoDB via Docker Compose.                   |
| `npm run db:down`          | Stop local MongoDB (keeps the data volume).               |
| `npm test`                 | Run the complete test suite.                              |
| `npm run test:unit`        | Run unit tests only.                                      |
| `npm run test:integration` | Run integration tests only.                               |
| `npm run web:install`      | Install frontend dependencies (in `web/`).                |
| `npm run web:dev`          | Start the Vite dev server for the web tier.               |
| `npm run web:build`        | Build the production frontend bundle.                     |

## Continuous integration

`.github/workflows/ci.yml` runs on pushes and pull requests targeting `main`.
It uses Node.js 22 LTS and least-privilege permissions (`contents: read`), and:

1. Installs root and frontend dependencies with `npm ci` (both lockfiles are
   committed).
2. Starts an isolated MongoDB 7.0 service container for the integration tests.
3. Runs the full test suite with `npm test`.
4. Builds the production frontend.

The workflow needs no AWS credentials and no external API secrets: the currency
API is mocked in tests and MongoDB runs as a throwaway service container. Any
failing step fails the build.

## Data sources

- **Accommodation listings — [Inside Airbnb](https://insideairbnb.com/get-the-data/)**
  (CC BY 4.0). The original project loaded listing data from Inside Airbnb.
  These are point-in-time snapshots, not live prices or availability. Cleaning
  fees, service fees, and taxes are estimated.
- **Food — [U.S. General Services Administration (GSA) per-diem rates](https://www.gsa.gov/travel/plan-book/per-diem-rates)**.
  The daily meal figure is a GSA-based budgeting benchmark, applied per guest
  per full day, with 75% of the budget on arrival and departure days.
- **Local transportation — public transit providers.** Per-day transit figures
  are drawn from each city's transit authority (for example MTA, CTA, King
  County Metro). These are fixed estimates stored in the application, not a live
  fare feed, and some are marked provisional.
- **Currency — [Frankfurter API](https://frankfurter.dev/)**. Live exchange
  rates for converting the USD total into EUR, GBP, or CAD.

## Security considerations

- No credentials live in source code. The MongoDB connection string is read
  from `MONGO_URL`; the app refuses to start without it.
- `.env` and all key/certificate files are excluded by `.gitignore`; only
  `.env.example` with placeholder values is tracked.
- The API validates and bounds every input: guest counts, currency whitelist,
  date format and range, trip length (1–30 nights), and ObjectId validity.
- Outbound calls to the currency API use a 5-second timeout so a slow upstream
  does not hang a request.
- The seed script only writes to a local MongoDB host and only writes documents
  tagged `"Demo Data"`. It has no remote override, so it cannot modify a remote
  or production database.
- Demo mode startup also refuses to connect to a non-local host, even if
  `MONGO_URL` is set in the shell, so the demo can never reach a remote or AWS
  database.
- Integration tests use a dedicated isolated test database and never read the
  app's `MONGO_URL`, so they cannot touch the demo or any real database.

## Known limitations

- Listing prices are point-in-time snapshots, not live prices, and availability
  is not checked.
- Cleaning fees, service fees, and tax rates are estimates.
- Transportation figures are fixed per-city estimates stored in the
  application, cover only the eight supported cities, and exclude airport
  transfers, taxis, and rideshare. Some fares are flagged provisional.
- Food is a single national budgeting benchmark, not a city-specific figure.
- Currency conversion depends on the external Frankfurter API being reachable.
- The bundled sample dataset is fictional and exists only so the app can run
  locally without the original AWS data.
- This project was built for coursework and is not production-ready.

## My contributions

This was a team project, and these are the parts I (Samuel Adetoro) worked on:

- Set up the application server with Node.js, Express, and PM2 to keep the API
  running on the EC2 instance.
- Helped set up the web server with Nginx and HTTPS in front of the app.
- Worked across the frontend, backend, and the MongoDB integration.
- Troubleshot server connectivity and deployment issues during setup.

## Acknowledgments

This application was built as a group project for a course at Penn State and was
originally deployed on a three-tier AWS EC2 architecture through AWS Academy.
Credit for the original application is shared among the whole project team.

Listing data is provided by [Inside Airbnb](https://insideairbnb.com/) under
CC BY 4.0.

## Note on tooling

After the course project ended, I used AI-assisted development tools to improve
the documentation, set up the local development workflow (Docker, demo data,
and the demo mode), and add the automated tests and CI. The original UI and the
core application functionality were kept as the team built them.
