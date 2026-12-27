# Engineering notes

## One room, one decision at a time

The browser sends same-origin JSON POST requests to /room. The HTTP layer in server.js serves a fixed asset list and validates request shape, size, origin metadata and request volume. rooms.js owns the SQLite connection. The client never supplies a trusted role, clock, timeline entry or status.

Every operation reads the row inside a synchronous BEGIN IMMEDIATE transaction. The server checks expiry, authenticates by role-key digest and invalidates old signals before comparing the expected version. A successful transition updates the snapshot, command ledger and timeline atomically. No asynchronous work occurs inside a transaction. A rejected stale decision still commits any necessary timeout. An exception rolls the transaction back. Pending PINs and invitation tokens are transient SQLite fields in plaintext. Limit disk access and exclude this file from backups. The cleanup job retires unused links and pending numbers even without client activity.

| State | Who can advance | Required condition | Result |
| --- | --- | --- | --- |
| Invitation | Prospective driver | Unused link, less than three minutes old | Restricted challenge view only |
| Pending | Rider | Six digits from trusted driver, within two minutes | Verified driver joins, invitation consumed |
| Before completion | Rider | Replace link | Old driver invalidated, history and driver selection cleared, original deadline preserved |
| Waiting | Either | Choose one of A, B, C | Independent selections, stale arrival cleared |
| Matching | Driver | Both active, doors equal | Parked, 90-second lease |
| Parked | Rider | Current revision and active peer | Heading out, new 90-second lease |
| Heading out | Rider | Current revision and active peer | Complete, read-only, at most two minutes left |
| Parked or heading out | Either | Cancel or change selection | Waiting, new revision |
| Any | Either | End with current revision | Immediate row deletion |

Matching is derived from the selections. A poll can acknowledge receipt of the specific revision previously rendered by a visible recipient tab. A device receipt never advances the human decision or extends its deadline. State changes trigger status announcements. Ordinary ticks update counters without recreating focused controls. A version conflict triggers a refresh and requires review. The client never automatically rebases a human decision.

## Failure and privacy review

| Failure or threat | Control | Remaining boundary |
| --- | --- | --- |
| Guessing an invite | Random 128-bit invitation in a URL fragment, stripped on load. One claim opens a restricted six-digit challenge. The rider must receive that number separately from the intended driver and enter it. | A forwarded link can temporarily occupy the request slot. A person who fools the rider into entering an unsolicited code can gain access. Reject and replace suspicious requests. |
| Role substitution | Each browser generates an independent 256-bit bearer key. The server stores SHA-256 digests and assigns roles from those digests. A role field alone grants nothing. | No identity verification. A stolen key or duplicated browser session can act as that role. Use HTTPS and trusted devices. |
| Duplicate, lost or out-of-order operation | Create and join retries reuse a client key. Mutations use a 128-bit nonce and expected version. The latest 64 fingerprints per room distinguish retries from reused nonces. Duplicate writes return the latest snapshot. Older versions stay invalid after eviction. | The browser retries a failed write once with the same payload. End is terminal and a repeat sees a gone room. Losing the tab can lose access. Recreate the pair. |
| Door change races parking or cancellation races acknowledgment | Only one writer can consume a revision. An entrance change clears the signal. | A participant may need to confirm again. A malicious authorized participant can lie or end a room. |
| Sleep, disconnect, restart | Polls every second. Local signal hidden on fetch failure or five seconds without updates. Server checks an eight-second heartbeat gap on the next request, before renewal. Startup clears all active signals. | Brief gaps below the heartbeat threshold can recover an existing unexpired signal. Browser suspension can delay display changes. Receipts are client assertions. The server cannot infer actual attention. |
| Retention | Fixed 20-minute deadline. Completion shortens it to at most two minutes. Expired reads are rejected. Cleanup runs at startup, creation and every five seconds. SQLite secure_delete is enabled. Last 40 events retained per room. | A stopped or unwritable server cannot sweep. Files, backups and OS snapshots need their own controls. A room ID, invitation, pending number, key digests, door choices and timestamps are sensitive. The timeline is for coordination, not forensic evidence. |
| Untrusted payloads and resource pressure | Fixed door and event enums, same-origin UI, CSP, no-store, no CORS grant, strict JSON type, 1,024-character body ceiling, 500 rooms, 3,000 POSTs and 120 starts per source IP per minute. | Address counters are transient. Proxy clients can share a bucket. Edge-level abuse control and host validation are needed before public exposure. |

## Reproduce and deploy

For a local restart drill, start the server, pair two windows, match a door and park. Stop the process, keep the tabs open and run npm start again from the same directory. The door pair should persist and the timeline should record the reset. Neither window should show a fresh arrival until the driver reconfirms.

For a controlled demonstration on two devices, run **one** Node process behind an HTTPS reverse proxy. Set HOST=127.0.0.1, PORT=3217 and CURBDASH_DB to an absolute path on a writable private local volume. Default storage is curbdash.sqlite in the process working directory. Make the directory accessible only to the service account. Terminate TLS at the proxy, restrict allowed hosts, pass the root path and /room without rewriting, disable caching and request-body logging, and limit access to demo participants. Open the same HTTPS origin on both devices. A localhost link cannot connect a second device.

Do not use multiple workers, serverless instances, ephemeral disks or static hosting. Heartbeats and throttle counters are process-local. SQLite uses full synchronous commits with a rollback journal. The server depends on a stable system clock. Use a dedicated origin. After successful installation on localhost or HTTPS, a network-first service worker can reopen the six public shell assets offline. It never handles room POSTs. No offline action queue exists. No fresh data means no arrival signal. Bump the shell cache name when changing offline assets.

On upgrade, active legacy rooms without verification return to rider-only access and get fresh invitations. Completed rooms retain their short expiry. For planned maintenance, let old rooms expire before upgrading. Stop and restart against the same volume for upgrades. Verify room expiration and reconnect behavior before a demonstration. No public deployment, penetration test or regulatory assessment was performed.

## Evidence

Run the commands in the [README](../README.md). The following results were measured in a cloud Linux workspace with Node 24.24.0 and Chromium. Local measurements do not estimate performance on a mobile carrier.

- All 15 Node cases passed. They include twelve simultaneous invitation claims, delivery authorization, duplicate and stale commands, real HTTP requests, timer boundaries, secure deletion checks, abrupt database reopen, concurrent ownership and injected transaction failure.
- The loopback stress run used a fresh SQLite file, 40 rooms, 80 independent credentials and 680 requests. The suite verified 80 expected conflicts, 80 suppressed retries, unique rooms and matching final event streams. The run took 1,748 ms with a 430 ms request p95. This is a burst test, not a capacity guarantee.
- A separate process test stopped the Node server abruptly and reopened its SQLite file. Door B survived. The driver had to reconfirm.
- Chromium exercised two independent contexts, a 375 × 812 touch viewport and a 1280 × 820 desktop viewport. Width checks covered 320 through 1440 px. Coverage includes wrong verification number, pending driver reload, keyboard map selection, touch selection, offline reload and cache allowlist, a lost HTTP response after commit, cancellation of a mismatched shortcut, revoked access, clearing local credentials and end-for-both.
- Five fresh browser contexts per viewport measured median navigation load times of 228 ms at 1440 px and 235 ms at 390 px with reduced motion. The reduced-motion run reported a 0 s primary-button transition. The journey also checks that animated marker halos are disabled. Physical phones, assistive technology and patient outcomes remain untested.
