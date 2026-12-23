# Winter Hacks demo outline

## Hands-free wedding demo

Open the bundled HTML and click **Run 400-guest demo**. It starts in Climate view. Use **Pause** to explain the heat circles and **Play** to resume. The first scene highlights Meera and Mohan’s warm seats and the two uncles’ separate tables.

The supplier has 400 chairs and 14 heaters. The four sections use 16 round tables of 10, 10 square tables of 8, 10 long tables of 12 and 4 rows of 10 chairs. With the demonstration radius of 6 m, 330 seats qualify as warm and 70 remain cold. These are planning estimates.

The app processes 10 VVIPs, the six Kapoors, a wheelchair RSVP and then all remaining guests. The counter tracks actual seat changes. After about 20 seconds the example reaches 400 seated with no existing seats changed. **Seat all 400** runs all remaining steps at once. **Replay** resets the example. No passcode, manual layout or guest import is needed.

## Optional live edits after playback

1. Open **Private reservations**. Show the two protected senior places and Rajesh and Suresh’s assigned chairs on different tables. Use **Export → Public seating list** to show what guests see. Use fictional guests for this demonstration.
2. Open **Edit venue → Sections**. Select Round, choose Square and press **Swap sections**. Use Undo. Rename the Round section or change its capacity and preview the result.
3. Choose **Swap**, then tap two round tables to exchange positions. Undo. Select **Climate** if the heat circles are hidden. Drag a heater to a clear area, then try dropping it on a table to show rollback.
4. Cancel experimental changes or review and approve them. Replay restores the original practice scenario.

## Longer walkthrough using the original practice layout

Aim for 2 minutes 35 seconds. Start on the event directory. Use a created event with its own passcode for the actual server workflow. The sample layouts run in memory and do not invoke AWS. Record only capabilities that are actually running. Use synthetic guests.

| Time | Screen | Talking point |
| --- | --- | --- |
| 0–15 s | Home → Round tables | Two grandparents need shelter, a wheelchair user needs access and two relatives need separate tables. A cold wedding night leaves little room for seat changes. |
| 15–35 s | Edit venue | Show 60 × 40 metres, a stage and entrance, automatic layout and wheelchair markers. Show climate zones and open a table. |
| 35–55 s | Seating rules | Show the separation pair, sheltered grandparents and protected priority capacity. Start at 100 assigned seats. |
| 55–85 s | Update RSVPs | Confirm the ten VVIPs. Pause on the before and after counts and zero moves. Approve. Confirm the six-person family and show their shared table ID. |
| 85–105 s | Check-in | Confirm the late wheelchair guest. Open their seat details. Confirm the remaining guests. Show the occupied count. |
| 105–120 s | Conflict center | Try guest 401, show the warning and cancel. Open History to demonstrate rollback. |
| 120–150 s | AWS evidence | After deployment, record the hosted app and a real approval. Show the state machine graph, execution metrics, Lambda activity and the matching DynamoDB revision. Keep codes, account details and guest data hidden. If only local, clearly identify the CDK synthesis and show the actual generated resources. |
| 150–155 s | Venue layout | Finish on 400 assigned seats. |

## Short project writeup

Baithak helps a winter wedding organizer accommodate late confirmations without reissuing everyone's seating plan. It models the room, furniture, draughts and wheelchair places, then applies guest constraints and priority holds. Before approval, the organizer sees how many people gain, lose or change a seat. A version check prevents concurrent approvals from replacing one another.

The local Python version combines Shapely geometry checks with OR-Tools CP-SAT. The AWS CDK project defines Amplify hosting, API Gateway, a Step Functions workflow and Lambda functions. S3 carries plan data and DynamoDB controls version changes. The deployment files were synthesized locally. Update this paragraph with verified deployment evidence before claiming cloud operation.

OpenAI Codex assisted with implementation, tests and documentation. Dependency credits are in README.md and THIRD_PARTY.txt.


## Extra interactions to show

Create an event with 72 people. Mix a 7.8 m rectangular table, seven-chair rows and smaller round tables. Return to the directory, search for the venue, send an RSVP and unlock Manage to approve it. Resize the venue to 40 × 40 m. Drag a unit onto another to demonstrate snap-back. Apply “stage in the centre, wall behind it, restricted area 5 x 4 at top left” and show the reflowed draft. Keep the event passcode off camera.
