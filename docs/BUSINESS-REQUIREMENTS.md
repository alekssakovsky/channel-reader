# Acceptance criteria

**BR-READER.** A user can select any seeded channel, see its latest active message and unread count, and read its active text and Base64 image messages. The brief supplies no visual mockup. Use Twig as a style reference.

**BR-FRESHNESS.** Poll the service for changes. A message expires on the client even during a service outage. Display loading, empty and error states.

**BR-DATA.** Use the supplied SQL unchanged in a dedicated local PostgreSQL database. Use direct SQL, one seeded user and no login. Record the displayed active messages in the open channel as read for the sample user and refresh unread counts from PostgreSQL.

**BR-DELIVERY.** Supply the repository, a runnable README and at most one page of notes in the candidate's own words explaining their assumptions, what they changed or rejected in the AI output and why, and which part of the solution is weakest.

**BR-COMPOSE.** The local Compose screen lets the operator select a channel, publish text or an image and set its lifetime. Opening the composer leaves read receipts alone.

**BR-NAVIGATION.** Use Angular Router with path URLs. The reader opens at /reader, a channel at /reader/:id and Compose at /admin. On desktop, entering Reader opens the active channel and puts its ID in the address. On mobile, /reader opens the channel list. Direct links and browser history restore the requested screen. Unknown pages and channels show a 404 card centered in the available content area with a link back to Reader.
