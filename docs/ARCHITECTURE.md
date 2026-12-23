# Architecture

The messaging context contains channels, expiring messages and per-user read receipts. A message belongs to one channel and is active strictly before its expiry. A receipt belongs to one message and one user. Opening a channel records only active messages rendered in the visible feed. Reader and Compose are two interfaces to this same model.

## Server

- `apps/api/messaging/message-policy.ts` defines the accepted message drafts, lifetime limits and receipt batches. The policy has no database, browser or HTTP dependency.
- `PublishMessage` runs the publication use case against a narrow writer interface and an image-decoding function. It rejects invalid content before writing. Its result distinguishes successful publication, invalid input and a missing channel.
- `ChannelsController` translates HTTP IDs, bodies and results. `server.ts` wires the Nest providers, the Sharp decoder and the PostgreSQL adapter.
- `PostgresMessages` uses parameterized SQL directly. PostgreSQL determines creation and expiry together. A single conditional insert records receipts only for requested active IDs in the selected channel. The existing composite primary key makes retries safe. Both channel summaries and feeds use the same projection, read rule and creation-time/ID ordering.

## Browser

`MessagingApi` owns the typed HTTP calls for both screens. `ReaderStore` owns selection, polling, error states, refresh cancellation and local expiry on the server-calibrated clock. Rendering the visible feed triggers a receipt batch. The browser refreshes counts from PostgreSQL after acknowledgement. Compose submits a validated draft and displays its delivery status. It suspends polling of the selected feed while retaining the list of channel destinations.

The shell and UI controls in `libs/frontend` are ported from Twig. The local component API uses the Ui class prefix, ui selectors and ui CSS properties. The shell requires the host to provide its brand. They accept data and emit interaction events without importing the API or messaging store. Screen-specific UI in `apps/web` combines these components. Wire types and shared limits live in `libs/shared/contracts.ts`. Reader models and API responses never import a database client, and the server never imports Angular.

## Scope

The application binds to loopback and uses one sample reader identity. The composer is an operator tool for the local demo. The supplied SQL and schema stay unchanged. See [API](API.md), [business requirements](BUSINESS-REQUIREMENTS.md) and [implementation notes](../NOTES.md).
