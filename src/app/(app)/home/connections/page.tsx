import { redirect } from "next/navigation";
import { ConnectionsView } from "@/components/connections/connections-view";
import { getBetterStackConnection } from "@/lib/betterstack-connection";
import { getReportConnections } from "@/lib/report-connections";
import { getSentryConnection } from "@/lib/sentry-connection";
import { getSession } from "@/lib/session";
import { getSetup } from "@/lib/setup";
import { getVercelConnection, vercelReady } from "@/lib/vercel-connection";

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ vercel?: string; reason?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/auth");
  const query = await searchParams;
  const vercelNotice =
    query.vercel === "connected"
      ? {
          ok: true,
          text: "Connected. Rox can now read your projects, deployments and logs.",
        }
      : query.vercel === "error"
        ? {
            ok: false,
            text: `The sign-in did not finish (${query.reason ?? "unknown reason"}).`,
          }
        : null;

  const [setup, reports, sentry, betterstack, vercel] = await Promise.all([
    getSetup(session.uid).catch(() => null),
    getReportConnections(session.uid).catch(() => null),
    getSentryConnection(session.uid).catch(() => null),
    getBetterStackConnection(session.uid).catch(() => null),
    getVercelConnection(session.uid).catch(() => null),
  ]);

  return (
    <ConnectionsView
      isJudge={session.mode === "demo"}
      repo={setup?.repo ?? null}
      slack={reports?.connections.find((c) => c.provider === "slack") ?? null}
      telegram={
        reports?.connections.find((c) => c.provider === "telegram") ?? null
      }
      sentry={sentry}
      betterstack={betterstack}
      vercel={{ connected: vercel !== null, ...vercelReady() }}
      vercelNotice={vercelNotice}
      reportTo={reports?.reportTo ?? null}
    />
  );
}
