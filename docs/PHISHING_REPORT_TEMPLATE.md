# Phishing-Awareness Exercise Report (fill in after your drill)
**Team:** ____ **Date:** ____ **Environment:** private lab network, `phish_server.py` on VM <ip>

## 1. Scope and consent
- Participants: the N team members in `phishing/participants.csv`, each of whom signed or confirmed `consent_form.md` (attach screenshots/scans).
- Excluded: anyone without consent, any real customer, any outside organisation, any real mailbox or domain.
- Data collected: click time, form submitted (yes/no), reported (yes/no). Passwords were never read or stored (see comment in `phish_server.py`).

## 2. What was sent
Paste `email_template.txt` as sent + screenshot of the landing page. Pretext: "password expires in 24 hours" (urgency + authority).

## 3. Results (from the /results page)
| Participants | Clicked | Submitted | Reported |
|---|---|---|---|
| N | x (x%) | y (y%) | z |

## 4. What it reveals (3-4 sentences from your real numbers)
Ideas: urgency and authority were the levers; who noticed the unfamiliar URL / http://; whether anyone reported it; time to first click.

## 5. Countermeasures we would roll out
1. Mandatory MFA (already enforced for staff): a phished password alone is useless.
2. Short awareness session + "spot the phish" checklist (urgency, URL mismatch, generic greeting, credential request).
3. Email filtering (SPF/DKIM/DMARC on the company domain, external-sender banner).
4. One-click "Report phishing" button and a no-blame reporting culture.
5. Repeat the drill quarterly and track click and report rates.
