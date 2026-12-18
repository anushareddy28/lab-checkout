# Lab Checkout

Lab Checkout is a small equipment register for a college lab or media room. A lab assistant can record who borrowed an item, see overdue loans and record its return. The asset tag identifies the physical item, so two cameras of the same model can be tracked independently.

![Initial equipment loan register with four fictional sample records](checkout-register.png)

## Try the demo

[Open Lab Checkout](https://anushareddy28.github.io/lab-checkout/) on a phone or desktop. The interactive preview uses the same React interface and starts with fictional equipment records. Changes are saved in the current browser. Run the MERN app locally to use MongoDB. To rebuild the GitHub Pages version, run `npm run build:demo`.

See [the Android and iOS companion](mobile/MOBILE.md) for source and build instructions.

## What it does

- Shows at-a-glance counts of active loans, due-today loans, overdue loans and recent returns. Selecting a count filters the register.
- Records an equipment name, asset tag, borrower, due date and optional notes.
- Searches by name, tag, borrower or notes and filters active, due today, overdue and returned loans. Sorts by newest, due date or equipment name. Refresh retrieves changes from MongoDB without clearing the current search.
- Exports the current filtered register as a CSV file for local reporting.
- Allows one active loan per normalized asset tag. Once returned, an item can be issued again.
- Changes the due date of an active checkout, with stale-edit protection.
- Records the condition of returned equipment (including damage or missing accessories) and optional return notes. Repeated return requests preserve the original record.

## Stack and layout

React and Vite handle the register and dialogs. The browser sends JSON to Express on Node.js. The MongoDB driver stores loans, and a partial unique index enforces one active loan per tag.

| Location | Responsibility |
|---|---|
| `src/` | Register, checkout form, API client and styles |
| `server/app.js` | HTTP routes and consistent error responses |
| `server/loans.js` | Validation and loan status rules |
| `server/repository.js` | MongoDB connection, indexes, writes and return transition |
| `test/` | Rule tests, HTTP workflow tests and MongoDB integration test |

### Data model

Each document in the MongoDB `loans` collection represents one checkout of a physical asset. A returned asset may have multiple historical documents, while the partial unique index permits only one open loan per asset tag.

| Field | Meaning |
|---|---|
| `_id` | MongoDB ObjectId for this checkout |
| `asset`, `tag`, `borrower`, `note` | Validated checkout information |
| `due` | UTC calendar date as `YYYY-MM-DD` |
| `returnCondition`, `returnNote` | Optional condition and notes recorded at return |
| `createdAt`, `returnedAt` | Stored BSON dates, with `returnedAt` null until return |
| `open` | Internal Boolean used for atomic updates and the partial unique index |

The API serializes the identifier as `id` and derives `status` (`out`, `overdue`, `returned`) from the due date and return timestamp.

## Run locally

You need Node.js 22.12+ or 24, npm, and either Docker or a MongoDB instance you can connect to.

```sh
npm ci
cp .env.example .env
docker compose up -d db
npm run build
npm start
```

Go to <http://127.0.0.1:3001>. If you already have MongoDB, skip Docker and point `MONGODB_URI` in `.env` to your instance. Optionally run `npm run demo:seed` against an empty database to load four fictional records.

For development, run `npm run dev:api` and `npm run dev` in separate terminals, then open the address reported by Vite. The Vite dev proxy uses the `PORT` value in `.env`, with 3001 as the default. Restart both development processes after changing it.

### Configuration and troubleshooting

| Variable | Default | Purpose |
|---|---|---|
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` in the example | MongoDB connection string |
| `MONGODB_DATABASE` | `lab_checkout` | Database containing equipment loans |
| `HOST` | `127.0.0.1` | API listen address |
| `PORT` | `3001` | API port and Vite proxy target |

If the register cannot load, check `docker compose ps` and `curl http://127.0.0.1:3001/api/health` (substitute your configured port). A 503 response means MongoDB is unavailable. If the API port is occupied, choose an unused port in `.env` and restart the processes. Do not commit your `.env` file.

## API

| Method and path | Result |
|---|---|
| `GET /api/health` | Returns 200 when MongoDB is reachable, or 503 when unavailable |
| `GET /api/loans` | Server UTC date, all active loans and the latest 200 returned loans |
| `POST /api/loans` | Creates a loan, or returns 400 for invalid fields and 409 for an asset already on loan |
| `PATCH /api/loans/:id/due` | Updates an active due date using `due` and `previousDue`. Conflicting edits or returned loans give 409 |
| `PATCH /api/loans/:id/return` | Records a return with optional `returnCondition` and `returnNote`, or returns the existing returned loan on retry. Unknown IDs give 404 |

The create endpoint expects `asset`, `tag`, `borrower`, `due` (YYYY-MM-DD), and optional `note`. Dates are due through the end of their UTC calendar day.

### Example API walkthrough

With the API running, use today's server date as the due date, then copy the new checkout `id` from the JSON response for the following requests.

```sh
curl http://127.0.0.1:3001/api/health
curl http://127.0.0.1:3001/api/loans
curl -X POST http://127.0.0.1:3001/api/loans \
  -H 'Content-Type: application/json' \
  -d '{"asset":"Projector","tag":"AV-04","borrower":"Demo Borrower","due":"YYYY-MM-DD"}'
curl -X PATCH http://127.0.0.1:3001/api/loans/REPLACE_ID/return
```

Reissuing the same tag while the first loan is open returns 409. After recording its return, a new checkout with the same tag gets a new identifier.

## Testing

```sh
npm test
TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm test
npm run build
npx playwright install chromium
TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm run test:browser
```

The HTTP tests use an in-memory repository to exercise Express responses. The MongoDB tests create uniquely named databases, exercise concurrent creation and due-date updates, verify return history and persistence, then remove those test databases. The browser smoke test drives the built React app against Express and a temporary MongoDB database, then verifies connection recovery, checkout, duplicate rejection, due-date changes, return, reissue, sorting and filtered CSV export. GitHub Actions runs both test suites with a MongoDB service.

To try the workflow in the browser, create a loan, try its tag again, return it, refresh to check the returned state, and create a new loan for the same tag. The screenshot shows the initial register with fictional data. The live demo shows the current design and workflows.

## Code0 development review

Code0 was used for read-only implementation and test review in VS Code. The application was checked against the files and tests independently of the extension’s explanations.

| Task | What Code0 helped inspect | Independent check and outcome |
|---|---|---|
| Review duplicate loans and repeated returns | Read the Mongo repository and API handler. It identified the partial unique index, the 409 error path and the conditional return update. | Checked the index filter and the exact update predicate in `repository.js`, plus the duplicate-key handler in `app.js`. The winning return keeps its original timestamp. The MongoDB test exercises the concurrent loan rule. |
| Review date boundaries | Read the validation rules and tests and suggested isolating a past due date. | The original test already exercised that input with other invalid fields. Added an isolated test across UTC midnight to prove the date is the reason for rejection. |
| Review focus after a return | Traced the dialog and noticed that the fallback moved focus to New checkout when a Return button disappeared. | Checked the event and focus handling in React. Changed the fallback to the register heading so keyboard users stay in the table context. |


## Scope

This is a single-desk prototype. It uses local access without login or roles, and the register shows every active loan and the most recent 200 returned loans. An open register refreshes overdue status after UTC midnight while the page is visible. The Refresh button also updates the register manually. Keep the app local when using personal borrower information.
