# The wrong door on a winter evening

## Abstract

An oncology visit ends on a snowy afternoon. A rider is waiting beside the lobby clock. Their driver is parked under the glass canopy. Both think they are at the main entrance. A message saying “I’m here” sends one of them looking outside.

CurbDash gives each person an independent entrance choice on an illustrated campus. When their doors differ, the app names the mismatch and withholds parking confirmation. Once the doors match, a parked driver can report arrival. The driver sees when the rider’s device receives the update and, separately, when the rider chooses to head out. A door change or an expired connection clears the signal.

Each pickup has a short-lived room with two role credentials. SQLite transactions preserve the shared timeline and prevent concurrent decisions from silently overriding each other. After a restart the doors survive, but parking needs a fresh confirmation.

The demonstration uses a fictional cancer centre. It collects no GPS position or clinical details. Its goal is to reduce uncertainty around a winter pickup. Whether it reduces actual time outdoors remains a question for future research.

## Ninety-second walkthrough

| Time | Show | Say |
| --- | --- | --- |
| 0–12 s | Open two windows from Start a pickup and Open driver tab. Join and enter the driver’s six digits on the rider screen. | “The visit is over. It’s snowing, and both people think they’re at the right door.” |
| 12–28 s | Rider selects Main lobby. Driver selects East atrium. Point to the clock and canopy. | “The rider means A. The driver means B. They can see the disagreement before anyone heads outside.” |
| 28–43 s | Match A on the driver screen and confirm parking. Pause for the device receipt. | “The app received the message. The person hasn’t responded yet.” |
| 43–61 s | In the driver window, use the browser network panel to go offline. Leave the rider screen visible for nine seconds. Restore connectivity. | “The driver lost service. Watch the arrival disappear. Their agreed door stays.” |
| 61–79 s | Confirm parking again, acknowledge on the rider screen, expand the driver timeline. | “Now the rider has chosen to come out. The timeline explains the gap and the new confirmation.” |
| 79–90 s | Mark the pickup complete and close the room. | “The pair can erase the pickup immediately. No GPS trail or patient profile was needed.” |

Keep the trip fictional and both windows visible. The script is a recording plan. A separate captioned short uses paired browser captures with time compressed. No invitation, pairing number or credential appears in it. No competition submission was made.

## Design notes

The creators’ written design briefs for [Atiqur Rahaman and Design Monks’ ride booking UI](https://dribbble.com/shots/26940718-Ride-Booking-App-UI) and [Dignexus’s two-sided ride ecosystem](https://dribbble.com/shots/27653745-A-new-ride-booking-ecosystem-designed-for-user-rider) informed the emphasis on visible trip state and a consistent vocabulary for both roles. No source screen or design asset was imported.

The original CurbDash scene uses a winter station palette anchored in the supplied logo. Its ticket-like entry panel opens onto a four-stop route line. The campus diagram connects the letters to landmarks that someone could describe over the phone. The map shows selections only. Tap a landmark or reach its letter with Tab and select it with Enter or Space. Text, letter signs and checkmarks duplicate colour cues. Short selection pulses respect reduced motion.

[Waterloo Wellington cancer centre parking](https://www.wrhn.ca/wwrcp/about-us/parking) and [Canadian Cancer Society transportation programs](https://cancer.ca/en/living-with-cancer/how-we-can-help/transportation) provide local context. [Memorial Sloan Kettering’s patient education](https://www.mskcc.org/pdf/cancer-care/patient-education/managing-your-chemotherapy-side-effects) describes cold sensitivity associated with some cancer care. Pineview and the example events are invented. There is no hospital affiliation or integration.
