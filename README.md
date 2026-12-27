# Channel Reader

A channel inbox built with Angular, NestJS and PostgreSQL. The browser uses sample user 1. Opening a channel records the active messages displayed in its feed as read for sample user 1. New messages displayed by polling are marked too. The badge refreshes from the server after the write succeeds. The channel list API includes the complete latest active message. The sidebar displays a short preview, including an explicit label for empty text.

The [architecture guide](docs/ARCHITECTURE.md) traces a message from the Angular features through the API to PostgreSQL and maps each step to its library.

## Run locally

Requires Node.js 24.15 or later in the 24.x line, npm and Docker Compose. From the repository root:

```sh
npm ci
docker compose up -d --wait db
npm run build
npm start
```

Open http://127.0.0.1:4319. The API serves the compiled Angular app on the same origin. A channel has a shareable address such as /reader/3. On a narrow screen, select a channel to open the feed and use the Channels button to return. The database listens only on localhost, port 55439. Compose loads the supplied seed into a new volume on first startup.

Use the palette button at the top right of either screen to cycle through blue, green and purple. The adjacent button cycles through system, light and dark themes. The browser remembers both choices when local storage is available.

## Development

With dependencies installed and Docker running, run `npm run dev` and open http://127.0.0.1:4200. This starts PostgreSQL, builds the API with Webpack, then runs NestJS and Angular together. Ctrl+C stops both servers and leaves PostgreSQL running. Restart the command after API changes.

Angular updates the page when you save frontend changes. To rebuild only the server, run `npm run build:api`. The dev server proxies `/api/**` to NestJS at http://127.0.0.1:4319.

## Send a message

Open http://127.0.0.1:4319/admin, choose the channel and set the lifetime in minutes. Enter text or select a PNG, JPEG, GIF or WebP file (up to 2 MiB), then select **Send message**. In the reader, the message appears on the next poll and expires at the time calculated by PostgreSQL. The composer is an extra operator screen for the loopback demo and has no separate administrator login.

## Run the acceptance tests

With the database running and the current build complete, run `npx playwright install chromium` and `npm test`. The suite creates and removes a separate test database and starts a second API on an ephemeral port. It exercises PostgreSQL, the API, and the desktop and mobile layouts in a real browser.

## Try polling and expiry

While viewing General, run the following command in another terminal. The message should appear on the next four-second poll and disappear when its 30 seconds expire. To check offline expiry, disconnect the browser in DevTools after the message appears.

```sh
docker compose exec db psql -U reader -d channel_reader -c "INSERT INTO messages (channel_id,type,content,expires_at) VALUES (1,'text','Polling demo',now()+interval '30 seconds')"
```

Design contains image attachments. Random starts empty. To reset **only this demo database** to the supplied rows and refresh expiration dates, run:

```sh
docker compose exec db psql -v ON_ERROR_STOP=1 -U reader -d channel_reader -f /docker-entrypoint-initdb.d/seed.sql
```

Stop the server with Ctrl+C and stop the database with `docker compose stop db`. See the [API reference](docs/API.md) and [implementation notes](NOTES.md).
