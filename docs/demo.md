# The wrong door on a winter evening

## Abstract

An oncology visit ends on a snowy afternoon. A rider is waiting beside the lobby clock. Their driver is parked under the glass canopy. Both think they are at the main entrance. A message saying “I’m here” sends one of them looking outside.

CurbDash gives each person an independent entrance choice on an illustrated campus. When their doors differ, the app names the mismatch and withholds parking confirmation. Once the doors match, a parked driver can report arrival. The driver sees when the rider’s device receives the update and, separately, when the rider chooses to head out. A door change or an expired connection clears the signal.

A private venue can issue single-use passes. Each pickup has a short-lived room with two role credentials. If a door closes for snow clearance, the operator can cancel affected arrivals without disturbing people waiting elsewhere. SQLite transactions preserve the shared timeline and prevent concurrent decisions from silently overriding each other. After a restart the doors survive, but parking needs a fresh confirmation.

The demonstration uses a fictional cancer centre. It collects no GPS position or clinical details. Its goal is to reduce uncertainty around a winter pickup. Whether it reduces actual time outdoors remains a question for future research.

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
| 0–18 s | A rider redeems a single-use pass. A parked driver opens the invitation. The rider checks six digits, masked in the video. |
| 18–34 s | A is the clock tower and B is the canopy. The mismatch blocks parking. The parked driver selects A. |
| 34–40 s | The driver confirms parking. Device delivery and a human response are separate. |
| 40–56 s | The operator closes A. Both screens lose the arrival. Both people select C and the driver reports parking again. |
| 56–67 s | The Node process is terminated and restarted. SQLite restores the closure and choices. The parking report stays cleared. |
| 67–80 s | The driver reconfirms. The rider responds. The driver opens the timeline. |
| 80–90 s | The rider confirms the fictional meeting and deletes the room for both people. |

The silent recording pairs two actual Chromium contexts. Playwright performs the inputs, transfers credentials, masks the pairing details and accepts confirmation dialogs. The local venue command, process termination, SQLite recovery and UI responses are real. The call, snow clearing and physical meeting are fictional. Follow the [operator guide](../deploy/README.md) to repeat the scenario.

## Design notes

The creators’ written design briefs for [Atiqur Rahaman and Design Monks’ ride booking UI](https://dribbble.com/shots/26940718-Ride-Booking-App-UI) and [Dignexus’s two-sided ride ecosystem](https://dribbble.com/shots/27653745-A-new-ride-booking-ecosystem-designed-for-user-rider) informed the emphasis on visible trip state and a consistent vocabulary for both roles. No source screen or design asset was imported.

The original CurbDash scene uses a winter station palette anchored in the supplied logo. Its ticket-like entry panel opens onto a four-stop route line. The campus diagram connects the letters to landmarks that someone could describe over the phone. The map shows selections only. Tap a landmark or reach its letter with Tab and select it with Enter or Space. Text, letter signs and checkmarks duplicate colour cues. Short selection pulses respect reduced motion.

[Waterloo Wellington cancer centre parking](https://www.wrhn.ca/wwrcp/about-us/parking) and [Canadian Cancer Society transportation programs](https://cancer.ca/en/living-with-cancer/how-we-can-help/transportation) provide local context. [Memorial Sloan Kettering’s patient education](https://www.mskcc.org/pdf/cancer-care/patient-education/managing-your-chemotherapy-side-effects) describes cold sensitivity associated with some cancer care. Pineview and the example events are invented. There is no hospital affiliation or integration.
