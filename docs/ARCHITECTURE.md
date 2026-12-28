# Architecture

Channel Reader has one messaging context. Each message belongs to a channel and is active strictly before its expiry. Each read receipt identifies a message and a reader. Reader and Compose are two views of this context.

## Entry points

| Location | Responsibility |
| --- | --- |
| [Web bootstrap](../apps/web/main.ts) and [routes](../apps/web/app.routes.ts) | Bootstrap Angular and map `/reader`, `/reader/:id` and `/admin` to feature components with Angular Router. The root redirects to Reader. |
| [API bootstrap](../apps/api/server.ts) | Start Nest with the messaging module, serve the compiled web app and enable shutdown hooks. |
| [Shared contracts](../libs/shared/contracts.ts) | HTTP payloads, message kinds and limits used by the browser and server. |

Local TypeScript imports omit file extensions. Libraries use their public names such as `@channel-reader/contracts` and `@channel-reader/backend/messaging`. The [workspace path map](../tsconfig.base.json) is shared by TypeScript, Angular and the [API build](../apps/api/webpack.config.mjs). Webpack uses the TypeScript compiler for Nest decorator metadata and writes a Node CommonJS entry to `dist/api/server.cjs`. Runtime packages, including Sharp and PostgreSQL, are loaded from `node_modules`.

## Browser

The [Reader](../libs/frontend/messaging/feature-reader/channel-reader.ts) and [Compose](../libs/frontend/messaging/feature-compose/admin-composer.ts) features share one [messaging facade](../libs/frontend/messaging/domain/application/messaging.facade.ts). It exposes read-only signals and actions for opening a channel, acknowledging shown messages and publishing. The [NgRx SignalStore](../libs/frontend/messaging/domain/+state/reader.store.ts) holds snapshots of the channel list and message feed with their server timestamps. The [HTTP adapter](../libs/frontend/messaging/domain/infrastructure/messaging-api.ts) sends requests and translates delivery failures into statuses the form can display.

[Polling](../libs/frontend/messaging/domain/+state/reader-polling.ts) refreshes channels and the open feed every four seconds. The [clock](../libs/frontend/messaging/domain/+state/reader-clock.ts) uses server time to expire messages offline. After an expiry, the store recalculates a channel summary from the open feed only if its snapshot is at least as recent as the channel list. Otherwise it keeps any active preview and hides the unread count until the next update.

The [receipt queue](../libs/frontend/messaging/domain/+state/reader-receipts.ts) records IDs when messages appear in a visible feed. It sends batches of up to 500 IDs in sequence, even if the user switches channels. A delayed feed response cannot undo a confirmed read. A failed batch leaves the queue ready for subsequent writes, and displayed messages remain eligible for retry.

Opening a channel by ID activates feed polling. A desktop visit to /reader replaces that history entry with the selected channel URL once the channel list is available. The mobile list keeps /reader. Leaving a channel stops feed polling while the channel list keeps refreshing. The route parameter selects the channel and opens its mobile feed. A history transition restores the corresponding list or feed. The form draft belongs to Compose and resets when its screen is closed.

Messaging-specific image controls live in `libs/frontend/messaging/ui`. Angular bootstraps the workspace shell directly. Its single RouterOutlet renders the active screen inside the shared layout. The layout header renders the appearance controls directly. The shell reads the menu from the top-level routes and restores content focus on navigation. Layout, appearance, shared UI and the UI kit are separate libraries and have no dependency on messaging.

Direct requests for browser pages receive the Angular document. A missing page or channel receives it with HTTP 404. API and missing asset requests keep their server responses.

## Server

The [messaging module](../libs/backend/messaging/messaging.module.ts) supplies the REST controller with two application services and wires their ports to PostgreSQL and Sharp.

- **Publish.** The controller parses the channel ID. [PublishMessage](../libs/backend/messaging/application/publish-message.ts) applies the [domain policy](../libs/backend/messaging/domain/message-policy.ts) for message type, content and lifetime. For images it asks the decoder to verify that the bytes match the declared format. The writer inserts the message for an existing channel and PostgreSQL calculates its expiry. The controller maps the outcome to 201, 400 or 404.
- **Read.** [ReaderInbox](../libs/backend/messaging/application/reader-inbox.ts) supplies channel and feed snapshots and validates receipt batches. The [PostgreSQL adapter](../libs/backend/messaging/infrastructure/postgres-messages.ts) calculates unread counts, orders messages by creation time and ID, and writes receipts only for requested active messages in the selected channel. The composite primary key keeps retries idempotent.

Application services depend on repository and decoder interfaces. Neither the domain policy nor the application services import Nest, PostgreSQL or Sharp. The [dependency test](../tests/architecture.test.mjs) checks the boundary alongside the browser and API acceptance suite.

The local demo uses one reader identity. The supplied SQL is the source of the schema and seed data. See the [API reference](API.md), [business requirements](BUSINESS-REQUIREMENTS.md) and [implementation notes](../NOTES.md).
