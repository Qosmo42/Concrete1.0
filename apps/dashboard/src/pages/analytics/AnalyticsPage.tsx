/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, Select, Skeleton } from "@openmodmail/ui";
import { getOverview, getTrends } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import { BarChart, KpiCard, KpiGrid, LineChart, formatMs } from "../../features/charts";
import { densify, lastDays, shortDay } from "../../features/analytics/series";

const RANGES = [7, 30, 90] as const;

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <h2 className="text-md" style={{ margin: "0 0 var(--space-3)" }}>
        {title}
      </h2>
      {children}
    </Card>
  );
}

export default function AnalyticsPage() {
  const [days, setDays] = useState<number>(30);
  const overview = useQuery({ queryKey: qk.overview, queryFn: getOverview });
  const trends = useQuery({ queryKey: qk.trends(days), queryFn: () => getTrends(days) });

  const range = lastDays(days);
  const labels = range.map(shortDay);

  return (
    <Page wide>
      <PageHeader
        title="Analytics"
        description="Thread volume, response times and staff workload."
        actions={
          <Select
            aria-label="Time range"
            size="sm"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {RANGES.map((r) => (
              <option key={r} value={r}>
                Last {r} days
              </option>
            ))}
          </Select>
        }
      />

      {overview.isError ? (
        <ErrorBlock error={overview.error} onRetry={() => void overview.refetch()} />
      ) : overview.isPending ? (
        <Skeleton width="100%" height={88} radius="var(--radius-lg)" />
      ) : (
        <KpiGrid>
          <KpiCard label="Open" value={String(overview.data.open)} />
          <KpiCard label="Unassigned" value={String(overview.data.unassigned)} />
          <KpiCard label="Pending" value={String(overview.data.pending)} />
          <KpiCard label="Waiting for user" value={String(overview.data.waitingForUser)} />
          <KpiCard label="Resolved" value={String(overview.data.resolved)} />
          <KpiCard
            label="Avg. first response"
            value={formatMs(overview.data.avgFirstResponseMs)}
            hint="Last 30 days"
          />
        </KpiGrid>
      )}

      {trends.isError ? (
        <ErrorBlock error={trends.error} onRetry={() => void trends.refetch()} />
      ) : trends.isPending ? (
        <Skeleton width="100%" height={320} radius="var(--radius-lg)" />
      ) : (
        <div style={{ display: "grid", gap: "var(--space-4)", marginTop: "var(--space-4)" }}>
          <ChartCard title="Thread volume">
            <LineChart
              ariaLabel={`Tickets created and closed per day over the last ${days} days`}
              labels={labels}
              series={[
                {
                  name: "Created",
                  color: "var(--accent)",
                  area: true,
                  values: densify(range, trends.data.created, 0),
                },
                {
                  name: "Closed",
                  color: "var(--success)",
                  values: densify(range, trends.data.closed, 0),
                },
              ]}
            />
          </ChartCard>
          <ChartCard title="First response time">
            <LineChart
              ariaLabel={`Average first response time per day over the last ${days} days`}
              labels={labels}
              formatValue={formatMs}
              series={[
                {
                  name: "First response",
                  color: "var(--info)",
                  values: densify(range, trends.data.responseMs, null),
                },
              ]}
            />
          </ChartCard>
          <ChartCard title="Resolution time">
            <LineChart
              ariaLabel={`Average time to close per day over the last ${days} days`}
              labels={labels}
              formatValue={formatMs}
              series={[
                {
                  name: "Resolution",
                  color: "var(--warning)",
                  values: densify(range, trends.data.resolutionMs, null),
                },
              ]}
            />
          </ChartCard>
          <div
            style={{
              display: "grid",
              gap: "var(--space-4)",
              gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            }}
          >
            <ChartCard title="Staff workload (open threads)">
              <BarChart
                ariaLabel="Open threads per staff member"
                valueLabel="Open tickets"
                items={trends.data.workload.map((w) => ({ label: w.name, value: w.open }))}
              />
            </ChartCard>
            <ChartCard title="Threads by category">
              <BarChart
                ariaLabel="Threads per category in the selected range"
                valueLabel="Tickets"
                color="var(--info)"
                items={trends.data.categories.map((c) => ({ label: c.name, value: c.count }))}
              />
            </ChartCard>
          </div>
        </div>
      )}
    </Page>
  );
}
