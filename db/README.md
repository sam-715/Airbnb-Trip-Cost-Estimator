# Database tier

The application stores accommodation listings in a MongoDB database named
`airbnb`, in a collection called `listings`. The original group project
populated this collection on an AWS-hosted MongoDB instance from
[Inside Airbnb](https://insideairbnb.com/get-the-data/) data.

That server is no longer available, so this directory provides a small set of
**fictional** sample listings and a seed script, which let the project run
locally for demonstration without any AWS dependency.

## Listing document schema

The application reads these fields (see `app/server.js` → `normalizeListing`):

| Field             | Type    | Notes                                                        |
| ----------------- | ------- | ------------------------------------------------------------ |
| `listingId`       | string  | Stable identifier for the listing.                           |
| `name`            | string  | Display name.                                                |
| `location`        | string  | `"City, ST"`. The city part must match a supported city.     |
| `nightlyRate`     | number  | Nightly price in USD. Must be greater than 0 to be returned. |
| `cleaningFee`     | number  | Estimated cleaning fee (USD).                                |
| `serviceFee`      | number  | Estimated service fee (USD).                                 |
| `taxRate`         | number  | Decimal tax rate, e.g. `0.08`.                               |
| `maxGuests`       | number  | Maximum occupancy. Listings are filtered by requested guests. |
| `source`          | string  | `"Inside Airbnb"` in production, `"Demo Data"` for samples.  |
| `sourceListingId` | string? | Original listing ID; builds the Airbnb URL. Null for demos.  |
| `dataCollected`   | string? | When/how the data was collected.                             |
| `feesEstimated`   | bool    | Whether fees are estimated rather than observed.             |

The backend filters listings by `source`. In demo mode it queries for
`"Demo Data"`; otherwise it queries for `"Inside Airbnb"`. The supported cities
(those with daily food and transit cost data) are: New York, Chicago, Seattle,
San Francisco, Denver, Boston, Los Angeles, and Washington.

The sample data in `seed/listings.sample.json` covers New York, Chicago, and
Seattle.

## Seeding the local database

Prerequisites: a local MongoDB instance (see `docker-compose.yml` in the repo
root) and a `.env` file with `DEMO_MODE=true` and a local `MONGO_URL`.

```bash
# From the repository root
docker compose up -d      # start local MongoDB (pinned to mongo:7.0)
npm run seed              # load the fictional sample listings
```

The seed script (`db/seed.js`) is **idempotent**: it upserts on `listingId`, so
running it repeatedly will not create duplicates.

### Safeguards

The seed script refuses to run unless both of these hold:

- `DEMO_MODE=true` is set.
- `MONGO_URL` points at a local host (`localhost`, `127.0.0.1`, `mongo`, …),
  unless you explicitly set `ALLOW_REMOTE_SEED=true`.

It also verifies that every sample record is tagged `source: "Demo Data"` before
writing anything, so fictional data can never be inserted under the
`"Inside Airbnb"` source.

## Important: this is demo data

The listings in `seed/listings.sample.json` are **fabricated** for local
demonstration. They are not real Airbnb listings and the prices are not live.
They are deliberately tagged `source: "Demo Data"` and named with a `DEMO —`
prefix so they are never mistaken for real data.
