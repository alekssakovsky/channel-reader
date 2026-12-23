# HTTP API



The reader and receipt endpoints require a positive 32-bit integer userId. Invalid or missing IDs return HTTP 400. The sample UI uses 1. GET responses use Cache-Control: no-store.



| Request | Successful response |

| --- | --- |

| GET /api/channels?userId=1 | All channels by ID, including empty ones, with complete latest active message, active unread count and next active expiry |

| GET /api/channels/3/messages?userId=1 | Active messages in channel 3, oldest first, with ID as the tie-breaker |



Both GET endpoints wrap their items in `{ now, items }`. The server and expiry timestamps are ISO 8601 instants. A message is active strictly before expiresAt. The latest message has the same fields and full content as the matching feed item, including its Base64 data URL for images. Only the UI shortens the preview. A valid unknown channel returns an empty feed. With no membership table, every user sees all channels. See [shared contracts](../libs/shared/contracts.ts) and [example requests](api.http).



### Mark displayed messages as read



`POST /api/channels/:channel/reads?userId=1` accepts a JSON object such as `{"messageIds":[2,4]}` with 1 to 500 positive 32-bit integer IDs. The server records only matching active messages of the specified channel. Duplicate IDs and existing receipts are harmless. A successful write returns HTTP 204. Invalid input returns HTTP 400. Fetch the channel list again for the current unread count.


### Publish from the local composer

`POST /api/channels/:channel/messages` accepts `{"type":"text","content":"Hello","ttlMinutes":10}` and returns HTTP 201 with the new ID. Choose an integer lifetime from 1 to 43200 minutes. Text can contain up to 10000 characters. Image content is a PNG, JPEG, GIF or WebP Base64 data URL with up to 2 MiB of file data and 16 million decoded pixels across all frames. The API decodes the upload before saving it. Invalid content returns 400 and a missing channel returns 404. PostgreSQL calculates expiry at insertion.
