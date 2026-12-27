# Release review against 6f38162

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
