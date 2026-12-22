import type { Decision, TripInfo } from "@/lib/types";
import { formatISTTime, formatPercent, getNextServices, platformChipInfo } from "@/lib/format";

interface NextServicesCardProps {
  decision: Decision;
  trip?: TripInfo | null;
}

/**
 * Next services card: up to 3 `alternatives` with catchability badges, the
 * earliest catchable highlighted. Falls back to the single `nextService` when
 * `alternatives` is missing or empty. Platform chips render only when the
 * feed gave a platform — "(PF 12)" or "(PF 12*)" plus a tentative hint.
 */
export function NextServicesCard({ decision, trip }: NextServicesCardProps) {
  const services = getNextServices(decision);
  const legs = trip?.legs ?? [];
  const leg2 = legs[1];
  const lastDep = leg2?.from ?? trip?.changeStation;

  const emptyTitle = trip?.lastService ? "No later service today" : "No later service found";
  const emptyBody = trip?.lastService
    ? `${leg2?.trainNo ? `${leg2.trainNo} was` : "This was"} the last departure from ${
        lastDep ?? "this station"
      } tonight. Check station displays or ask staff about tomorrow’s first train.`
    : "We couldn’t find another train for today. Check station displays or ask station staff.";

  return (
    <section className="card next-card" aria-labelledby="next-title">
      <div className="card__head">
        <h2 id="next-title" className="card__title">
          Next services
        </h2>
        <span className="card__sub">
          {services.length > 0 ? `${services.length} later ${services.length === 1 ? "train" : "trains"}` : "None left today"}
        </span>
      </div>

      {services.length === 0 ? (
        <div className="empty-state">
          <p className="empty-state__title">{emptyTitle}</p>
          <p className="empty-state__body">{emptyBody}</p>
        </div>
      ) : (
        <ul className="next-list">
          {services.map((service, index) => {
            const catchable = service.status === "catchable";
            const depClock = formatISTTime(service.dep) ?? String(service.dep);
            const platform = platformChipInfo(service.platform, service.platformTentative);
            const hasSpare = typeof service.bufferMin === "number" && service.bufferMin > 0;
            const hasMeta = Boolean(service.earliestCatchable) || platform !== null || hasSpare;
            return (
              <li
                key={`${service.trainNo}-${String(service.dep)}-${index}`}
                className={`next-item${service.earliestCatchable ? " next-item--best" : ""}`}
              >
                <div className="next-item__time">
                  <span className="next-item__dep">{depClock}</span>
                  <span className="next-item__train">
                    {service.trainNo}
                    {service.name ? ` · ${service.name}` : ""}
                  </span>
                </div>

                <div className="next-item__odds">
                  <span className="next-item__pct">{formatPercent(service.pMake)}</span>
                  <span className={`status-badge status-badge--${catchable ? "catchable" : "cant"}`}>
                    <span aria-hidden="true">{catchable ? "✓" : "✕"}</span>{" "}
                    {catchable ? "Catchable" : "Can't make it"}
                  </span>
                </div>

                {hasMeta && (
                  <div className="next-item__meta">
                    {service.earliestCatchable && <span className="best-tag">Earliest catchable</span>}
                    {platform && (
                      <span
                        className={`platform-chip${platform.tentative ? " platform-chip--tentative" : ""}`}
                        title={
                          platform.tentative
                            ? "Tentative platform from the feed — may change; check station displays"
                            : "Platform reported by the feed — never cached; check station displays"
                        }
                      >
                        {platform.label}
                        {platform.tentative && <span className="platform-chip__hint"> tentative</span>}
                      </span>
                    )}
                    {hasSpare && <span>{service.bufferMin} min spare</span>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {services.length > 0 && (
        <p className="card__foot">
          The earliest train marked catchable is highlighted. Catchability uses the same probability model as the
          state above.
        </p>
      )}
    </section>
  );
}
