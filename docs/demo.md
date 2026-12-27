# The wrong door on a winter evening

## Abstract

A rider finishes an oncology appointment on a snowy evening. Their phone says “I’m here.” From the lobby clock, they can’t see the car under the glass canopy. Which person is at the wrong door?

CurbDash lets them answer that question while the rider waits indoors. The rider pairs with a parked driver through a private invitation and checks six digits over a trusted call. Each person chooses a landmark on an illustrated map or a large-text list. Different doors block an arrival report. Once the choices match, the driver can confirm parking. A device receipt tells the driver the update reached the other screen. The rider decides when to head out.

Winter can change the plan mid-pickup. In our demonstration, an operator closes the clock tower entrance for snow clearance. One SQLite transaction withdraws affected arrivals. Both people choose the pine courtyard instead. We stop and restart the server, then deliver a delayed parking request from the old entrance. The closure and new selections survive. The old request fails, and the driver must confirm parking again.

Rooms expire within twenty minutes. Either verified participant can delete the shared timeline sooner. The prototype uses a fictional cancer centre and requires no GPS or clinical information. Its goal is to reduce uncertainty. How much time riders might save outdoors remains unmeasured.

## Challenge checklist

[Official event](https://codethecure-winter-hackathon.devpost.com/) · [Rules](https://codethecure-winter-hackathon.devpost.com/rules) · [Source](https://github.com/4onv/CurbDash)

- **Category** — Patient Experience & Support. A winter pickup after oncology care, using fictional data and no treatment advice.
- **Abstract** — The text above is under 300 words.
- **Working prototype and source** — Run the two-window exercise in the [README](../README.md). Keep both windows visible. Never test in traffic.
- **Walkthrough** — Separate 90-second captioned MP4, below the three-minute limit. The organizer still needs an accessible video link with the entry.
- **Before submitting** — Check the current event rules, eligibility, project dates, teammate permissions and AI disclosure requirements. The README credits AI assistance. No submission has been made. The listed deadline is January 6, 2027 at 00:00 Eastern in Waterloo. Plan to finish before January 5 ends.

| Judging emphasis | What a judge can verify |
| --- | --- |
| Technical execution · 35% | Drop the driver connection. The rider loses the parking signal. Rejoining restores doors without reasserting an expired arrival. See [tests and measurements](engineering.md#evidence). |
| Feasibility and impact · 30% | Run one Node process with SQLite, two browsers and no external APIs. Reduced uncertainty is a design goal. Outdoor wait time and clinical benefit have not been measured. |
| Relevance · 20% | Door A and door B can mean different winter waits for someone leaving a cancer centre. The rider can stay inside while checking. |
| Category fit · 15% | The patient retains the decision to leave and confirms the meeting. The driver can only report a stop, never act as the rider. |

## Ninety-second walkthrough

| Time | What happens in the recording |
| --- | --- |
| 0–11 s | The desktop pickup desk and masked six-digit check introduce the two roles. |
| 11–22 s | The rider selects A and the parked driver selects B. There is no arrival button. A separate authenticated parking request returns HTTP 409. |
| 22–36 s | The driver switches to A and explicitly reports parking. The rider’s device sends a receipt. |
| 36–54 s | The operator closes A. Both screens lose the report. Both people select C, then the driver reports parking at C. |
| 54–66 s | The Node process is killed and restarted. A stays closed. C stays selected. Parking needs fresh confirmation. |
| 66–72 s | A delayed parking request prepared at revision 5 reaches revision 11. The server rejects it with HTTP 409. |
| 72–86 s | The driver reports parking again. The rider replies, the driver checks the timeline and the rider confirms meeting. |
| 86–90 s | The rider deletes the room for both people. The temporary database passes its integrity check with zero rooms remaining. |

The silent 90-second cut opens on a desktop capture and masked pairing stills. The moving footage comes from two Chromium sessions on the local HTTPS test configuration. Playwright handles inputs, the private invitation and dialogs. Captions and tap rings were added in editing. Pauses are retimed. The two HTTP conflict probes come from a separate test client acting with the demo driver’s session. The deferred command has a unique nonce. An exact retry of a committed command would return a duplicate receipt instead. The venue command, SIGKILL, database recovery and browser states are real. The call, winter closure scenario and meeting are fictional.

Run `npm run smoke` to reproduce the protocol and HTTP results. See the [operator guide](../deploy/README.md#run-the-https-smoke-test). The test uses a new temporary database each time. Its version numbers can vary with the scenario.

## Design notes

The creators’ written design briefs for [Atiqur Rahaman and Design Monks’ ride booking UI](https://dribbble.com/shots/26940718-Ride-Booking-App-UI) and [Dignexus’s two-sided ride ecosystem](https://dribbble.com/shots/27653745-A-new-ride-booking-ecosystem-designed-for-user-rider) informed the emphasis on visible trip state and a consistent vocabulary for both roles. No source screen or design asset was imported.

The original CurbDash scene uses a winter station palette anchored in the supplied logo. Its ticket-like entry panel opens onto a four-stop route line. The campus diagram connects the letters to landmarks that someone could describe over the phone. The map shows selections only. Tap a landmark or reach its letter with Tab and select it with Enter or Space. Text, letter signs and checkmarks duplicate colour cues. Short selection pulses respect reduced motion.

[Waterloo Wellington cancer centre parking](https://www.wrhn.ca/wwrcp/about-us/parking) and [Canadian Cancer Society transportation programs](https://cancer.ca/en/living-with-cancer/how-we-can-help/transportation) provide local context. [Memorial Sloan Kettering’s patient education](https://www.mskcc.org/pdf/cancer-care/patient-education/managing-your-chemotherapy-side-effects) describes cold sensitivity associated with some cancer care. Pineview and the example events are invented. There is no hospital affiliation or integration.
