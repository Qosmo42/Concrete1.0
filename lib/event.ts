export const EVENT = {
  title: "An Evening of Music & Memories",
  date: "26 December 2026",
  time: "6:30 PM onwards",
  venue: "Wave Bolgoda",
  organiser: "N-Entertainment International",
  /** 6:30 PM in Sri Lanka (UTC+5:30) */
  startsAt: Date.parse("2026-12-26T18:30:00+05:30"),
  /** Google Maps listing: WAVE BOLGODA, 4 Upper Indibedda Rd, Moratuwa 10400 */
  directions:
    "https://www.google.com/maps/dir/?api=1&destination=" +
    encodeURIComponent("WAVE BOLGODA, 4 Upper Indibedda Rd, Moratuwa 10400, Sri Lanka"),
};
