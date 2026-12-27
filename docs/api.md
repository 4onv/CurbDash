# Local API contract

Use the root of one dedicated origin. The browser loads a static interface at `GET /` and sends commands to **POST /room**. The server never returns an index of rooms, searches by rider, or accepts patient information. Use fictional inputs only.

## Transport and admission

- Send JSON with `Content-Type: application/json`. Maximum body size is 1,024 bytes. No credentials belong in a query string. The invitation travels in a URL fragment, removed on page load, then in the join request body.
- A managed HTTPS origin requires the exact configured Host and Origin. A browser that supplies Fetch Metadata must say `same-origin`. On loopback, non-browser tools can omit Origin. The server grants no cross-origin read access. All responses use `Cache-Control: no-store`. The service worker explicitly caches seven public files. It does not handle POST.
- Every participant generates a new 32-byte random bearer key for each pickup. Encode it as 64 lowercase hexadecimal characters. Never share it. The server derives authorization from a stored digest. A client role hint cannot override that identity. A driver invitation and a rider admission pass are separate 16-byte capabilities.
- In passes mode, an unused one-hour pass authorizes creation. Redemption and insertion are one transaction. The key of a live rider can recover the same creation response without a second pass. With no room left, the consumed pass fails even with the former key. Loopback demo mode allows anonymous creation. Replaying an old creation in this mode can open a new empty room, never the deleted room.
- Keys and in-flight opening intents are stored in tab-scoped session storage. An opening intent, including a pass or invitation, has a 60-second retry window. The browser discards the intent on successful opening. A duplicated tab or a stolen key can act as the same participant. This is possession-based access, without identity proof.

## Request fields

Each body has `action` and `key`. Except for creation, include `id` as 32 lowercase hexadecimal characters. On join this is the invitation. For every later request this is the room ID returned by the server. An approved room ID by itself grants no access.

| Action | Additional request fields | Authority and effect |
| --- | --- | --- |
| create | pass in restricted mode | Rider opens a 20-minute room. |
| join | none | A link holder reserves a restricted two-minute challenge. No door or timeline access. Retry with the same key while pending. |
| poll | optional received | Recover current state. Only the active recipient can acknowledge a rendered revision. |
| approve | pin | Rider enters the pending six-digit string from the intended driver's trusted call. |
| rotate | none | Rider replaces the invitation, invalidates previous driver access and clears history. Keeps rider selection and original deadline. |
| door | door | Either authorized role selects its own open A, B or C. Changing it cancels any arrival. |
| park | none | Verified driver reports parking. Requires matching open doors and both heartbeats. |
| ack | none | Rider reports heading out during the active parking lease. |
| finish | none | Rider confirms meeting during the acknowledgment lease. Makes the room read-only except for deletion. |
| reset | none | Either participant cancels parking or heading out. |
| end | none | Rider or verified driver deletes the shared room, including completed rooms. |

Every action from **approve** through **end** also requires `version` from the last snapshot and a freshly generated 16-byte lowercase hexadecimal `nonce`. Retry an uncertain write with exactly the same inputs. The last 64 command fingerprints are checked before the revision. Exact retries return the latest snapshot with `duplicate: true`. A reused nonce with a different command or obsolete revision yields 409. Earlier commands cannot take effect on a new revision. End removes the ledger. A dropped deletion response followed by 410 cannot distinguish deletion from expiry or revocation.

## Responses

A successful challenge contains only `id`, `role`, `challenge`, `remaining`, `recoveryFor` and `version`. The recovery deadline allows a driver approved while offline to restore their role later. It does not extend the challenge.

A full 200 response includes identity and state (`id`, `role`, `version`, `stage`, `doors`, `unavailable`), pairing flags (`paired`, `pending`, and a live `invite` only for its rider), timers (`remaining`, `linkRemaining`, `fresh`), `online`, `delivered`, `duplicate` and up to 40 `events`. Each event contains only actor, allowlisted event, optional door and server epoch milliseconds. Stages are waiting, parked, ack and done. The end response is `{"closed":true}`.

Durations are milliseconds. Only use fresh while parked or acknowledged, and linkRemaining during invitation or verification. Poll once per second while visible. Render stale after a failed poll or five seconds without current data. An eight-second peer heartbeat gap clears an active signal before subsequent activity. A lease lasts at most 90 seconds. Completion shortens the remaining room lifetime to at most two minutes. A receipt is a client assertion. It cannot show that a person read anything.

| Status | Client behavior |
| --- | --- |
| 400, 404, 413 | Fix malformed JSON, unknown fields, unsupported request shape or oversize content. |
| 401 | Missing, invalid or spent admission pass. Request a fresh one from the local operator. |
| 403, 421 | Check the origin and proxy Host configuration. Do not discard the role key. |
| 409 | Refresh and ask the person to reconsider the operation. Never automatically rebase. |
| 410 | Unknown, expired or inaccessible room or invitation. Discard the unavailable role. |
| 422 | Pairing digits differ. Verify separately or replace the invitation. |
| 429 | Pause until Retry-After seconds elapse. Never show a current arrival during backoff. |
| 503 | Capacity or storage failure. Treat state as unconfirmed and recover by polling. |

## Venue control

There is no public management endpoint. The operator must already have access to the private database file. See [deployment instructions](../deploy/README.md). Closing a door commits the closure and clears that selection in every affected unfinished room in one transaction, cancelling any parking or acknowledgment and advancing the room revision. Other doors retain their choices. Completed pickups keep their history. Reopening never restores an invalidated choice. The static offline landmark guide cannot know which entrances are currently available.
