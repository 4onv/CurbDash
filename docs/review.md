# Final phone review against 597c71f

The fixed bottom action could obscure part of an entrance row in the 390 px driver capture. The new layout shows the action, diagram and all three rows at 390 × 844. The test scrolls and hit-tests the controls at ten viewport sizes. At 568 × 320 the action and diagram fit side by side. The parked-only reminder stays visible above the decision.

After a closure both people see the remaining open landmarks without an automatic selection. Current state, timeline entries and accessibility announcements name the door or landmark. A browser can switch from the diagram to a larger text list with a keyboard. Keyboard order follows the diagram and list on narrow screens.

A successful but delayed response used to be trusted if it arrived during a live session. The client now discards a different room, different role, lower revision or same-revision reversal of an established receipt without extending freshness. The test saves the real first pickup's parked response, closes A during an acknowledgment, then supplies the old response during a poll. It repeats the injection during a new pickup and checks the displayed status and distinct delivery events. These checks supplement server-side freshness controls. There is no cryptographic signature on snapshots, and the client depends on a trusted origin and server.

# Venue and coordination review against 798fac0

The earlier mismatch screen placed a large warning before the choices and buried the map on mobile. It also used the rider's accent colour on the driver's selected row even when the map used blue. The new map comes before the list on phones. Its clock tower, canopy and pine courtyard are drawn in the repository. The two roles have consistent text, letter and colour cues. The action sits immediately after the decision in normal page flow. No fixed bar covers the choices. A large-text mode hides the road drawing and expands the same entrance controls. Short landscape screens use a side-by-side layout.

The restricted rehearsal exposed two problems the ordinary demo missed. The driver form initially read the new rider-pass field instead of the invitation. The input is now scoped to the correct form. A second pickup also exposed a stale deletion attempt just as the other participant changed their selection. A stale mutation is rejected and the error receives focus. The browser test waits for both decisions before deleting. It also confirms that the new room receives no previous events.

## Backend changes

- Creation on a controlled venue requires a one-use capability. A simultaneous 32-way claim must have exactly one winner. A failed database insertion must leave the pass usable.
- The operator can close a door during a pickup. A forced fault partway through the transaction must leave both the venue flag and all affected room states unchanged. Other rooms and completed history are tested separately.
- A restarted service cannot silently switch a private database back to anonymous mode. The launcher checks host, origin, byte size and source limits. Throttle windows are in memory and can reset on restart. A local operator with disk access is fully trusted.
- A repeated-pickup test checks role isolation, terminal cleanup and database integrity across 100 cycles. The separate timed soak uses real clock intervals, HTTP clients and process termination. See [results](engineering.md#evidence).
- Permanent personal history and exports were deliberately excluded. A door plus a timestamp could identify a visit even without a name. The 20-minute limit, explicit deletion and public static landmark list serve different needs.

# Competition review against 40806e7

A separate reviewer inspected the source and screenshots. A follow-up Chromium run used isolated rider and driver contexts to reproduce the risks and exercise the changes. This was an engineering review, without patient testing or external certification.

| First-use problem | Change and regression |
| --- | --- |
| “Parked” and “Together” appeared as progress labels before either was true. Both people could try to follow each other to a different door. | Use action labels. Only the parked driver gets a one-tap matching shortcut. Both screens still have explicit doorway choices. Confirm a change that cancels an arrival. Browser tests check dismissal, acceptance and absence of a rider shortcut. |
| Quick repeated Enter presses could reuse the same control for heading out and completion. | Separate the control identities and require explicit confirmation of the meeting. Repeat Enter, dismiss, then finish in the browser test. |
| Opening a new link in an active tab could displace its own room. A driver approved during an outage could lose local access at the earlier PIN deadline. | Scrub new fragments without discarding an active session. Keep the local recovery deadline distinct from the server challenge deadline. Test same-tab navigation and reload in Chromium, then approval across the deadline using a deterministic server clock. |
| Offline forgetting and server deletion looked similar. | Give each its own confirmation and result. Check the local credential disappears after forgetting. Check the remote screen closes after deletion, including a completed pickup. A disconnected peer learns of deletion on its next successful request. |

## Visual review

The original poster and two-column ticket still read clearly. The ambiguity was in the journey itself. The new progression uses verbs, the driver sees parked-only guidance above the stops, and the small-screen map gives letters and role labels more room. The text list remains usable without the drawing. A disconnected browser can open a list of the three landmarks with no location claim, selected entrance or stale arrival. A printable pass could outlive a door change, so there is no persistent copy of the room.

[Current driver screen](driver.png) · [Mobile rider](rider.png) · [Timeline](timeline.png) · [Measurements](engineering.md#evidence)

# Earlier release review against 6f38162

## The question a judge should ask

**What if the wrong person gets the link, the driver loses network service, and a parking message arrives twice?** These are independent failures. Each has a different guard.

| Previous behavior or risk | Change and evidence |
| --- | --- |
| The first unused link holder saw the door and timeline. | Separate invitation from room ID. An unverified request only gets a number and minimal session metadata. Twelve competing requests yield one pending slot, eleven refusals and no door or timeline in any response. Rider approval uses a trusted separate conversation. |
| Losing driver access forced both people to start over. | The rider can replace access. The server clears the old driver, access challenge, driver choice, active signal, timeline and previous command ledger. The rider’s choice survives. A newer revision prevents old commands taking effect. Both parties can still end a verified room. |
| A late parking request could arrive after its sender stopped polling. | Both roles need live heartbeats to advance. Cancellation can still clear an active signal. A deliberately delayed command test checks rejection. Closure, a server restart and device sleep have separate tests. |
| Reloading without connectivity could lose the whole interface. | The service worker caches six public assets. The browser restores role credentials from session storage and rechecks the server. The API response is never cached. When offline the public shell shows connection loss, with no arrival action. No first-visit offline support is claimed. |
| An interrupted bootstrap could strand the driver in a claimed slot. | Save the opening intent for up to one minute in session storage before sending. Retry with the same key. On success replace the intent with a role, room ID, bearer key and expiry. Clear local access after closure, revocation or detected timeout. A closed tab or disabled storage can still lose access. |
| Timing and location details could leak through debugging. | The shared timeline has an allowlist of actor, event, time and optional door. The app does not print request bodies, identifiers, links, PINs, keys or addresses. A test inspects the event shape, no-store behavior and error stream. The proxy, browser and operating system remain separate trust boundaries. |

## Visual critique

The earlier screenshot gave equal weight to two detached entry panels. Its campus diagram looked tappable but did nothing. The revised entry screen uses one illustrated winter poster and a shared strip of stops above a paired ticket. The clock on the facade is repeated at door A on the diagram. The rider and driver see the same letters and landmarks. A map selection has an equivalent text button. The mismatch action identifies the proposed destination and requests confirmation. Colour is supplemented by names, letter signs, checkmarks and text.

The service does not identify a vehicle or verify a real location. The campus has no geographic coordinates. No medical benefit, regulatory compliance or independent third-party security certification is implied by these engineering tests.
