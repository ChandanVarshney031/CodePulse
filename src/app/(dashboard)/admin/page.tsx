"use client";

import Link from "next/link";
import { ShieldAlert, Server, Cpu, Activity, CheckCircle, AlertTriangle, RefreshCw, Power, ListX } from "lucide-react";
import { toast } from "sonner";
import { useCurrentUser } from "@/hooks/api/use-auth";
import { useAdminConfig, useAdminHealth, useToggleMaintenance } from "@/hooks/api/use-admin";
import { Button } from "@/components/ui/button";

export default function AdminHealthPage() {
  const { data: user, isLoading: isAuthLoading } = useCurrentUser();
  const isAdmin = user?.role === "ADMIN";

  const {
    data: health,
    isLoading: isHealthLoading,
    isFetching: isRefreshing,
    error: healthError,
    refetch,
  } = useAdminHealth(isAdmin);
  const { data: config } = useAdminConfig(isAdmin);
  const toggleMaintenance = useToggleMaintenance();

  const maintenanceMode = health?.maintenanceMode ?? false;

  const handleRefresh = async () => {
    const result = await refetch();
    if (result.error) {
      toast.error(
        result.error instanceof Error
          ? result.error.message
          : "Failed to refresh system health.",
      );
      return;
    }
    toast.success("System health telemetry refreshed.");
  };

  if (isAuthLoading || (isAdmin && isHealthLoading && !health)) {
    return (
      <div className="space-y-6 max-w-6xl mx-auto pb-12" data-testid="admin-loading">
        <div className="h-36 rounded-3xl bg-slate-900/60 border border-slate-800 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-32 rounded-2xl bg-slate-900/50 border border-slate-800 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-2xl mx-auto mt-12 p-8 rounded-3xl bg-slate-900/60 border border-red-500/20 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
          <ShieldAlert className="w-7 h-7 text-red-400" />
        </div>
        <h1 className="text-2xl font-bold text-white">Access Denied</h1>
        <p className="text-sm text-slate-400">
          Administrator privileges are required to view System Health &amp; Operations.
        </p>
      </div>
    );
  }

  const dbConnected = health?.database?.status === "Connected";
  const configCount = config ? Object.keys(config).length : 0;

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-8 rounded-3xl bg-slate-900/60 border border-slate-800">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-red-500/10 text-red-400 border border-red-500/20">
              Admin Restricted
            </span>
            {configCount > 0 && (
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                {configCount} Dynamic Config Keys
              </span>
            )}
          </div>
          <h1 className="text-3xl font-black text-white flex items-center gap-3">
            <Server className="w-8 h-8 text-cyan-400" />
            System Health &amp; Operations
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Real-time server telemetry, cache status, and application maintenance toggles.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/admin/queues"
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-white/10 transition-colors"
          >
            <ListX className="w-4 h-4 text-amber-400" />
            Failed Jobs
          </Link>
          <Button
            variant="outline"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing}
            className="bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Button
            onClick={() => toggleMaintenance.mutate(!maintenanceMode)}
            disabled={toggleMaintenance.isPending}
            className={`font-semibold ${
              maintenanceMode
                ? "bg-red-600 hover:bg-red-700 text-white"
                : "bg-emerald-600 hover:bg-emerald-700 text-white"
            }`}
          >
            <Power className="w-4 h-4 mr-2" />
            {maintenanceMode ? "Disable Maintenance" : "Enable Maintenance"}
          </Button>
        </div>
      </div>

      {healthError && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-sm text-red-300 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {healthError instanceof Error
              ? healthError.message
              : "Failed to load system health telemetry."}
          </span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-6 rounded-2xl bg-slate-900/50 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold uppercase text-slate-400">Database</span>
            {dbConnected ? (
              <CheckCircle className="w-4 h-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400" />
            )}
          </div>
          <div className="text-2xl font-bold text-white">PostgreSQL</div>
          <div className={`text-xs mt-1 ${dbConnected ? "text-emerald-400" : "text-amber-400"}`}>
            {health?.database
              ? `${health.database.status} • ${health.database.latencyMs}ms latency`
              : "Unavailable"}
          </div>
        </div>

        <div className="p-6 rounded-2xl bg-slate-900/50 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold uppercase text-slate-400">Cache</span>
            <CheckCircle className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white">Redis Cluster</div>
          <div className="text-xs text-emerald-400 mt-1">
            {health?.cache
              ? `${health.cache.status} • ${health.cache.detail}`
              : "Operational"}
          </div>
        </div>

        <div className="p-6 rounded-2xl bg-slate-900/50 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold uppercase text-slate-400">Memory Usage</span>
            <Cpu className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {health?.memory ? `${health.memory.usedMb} MB / ${health.memory.totalMb} MB` : "—"}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {health?.memory ? `${health.memory.percentUsed}% Utilized` : "Pending telemetry"}
          </div>
        </div>

        <div className="p-6 rounded-2xl bg-slate-900/50 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold uppercase text-slate-400">API Health</span>
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {health?.api?.status ?? health?.status ?? "Unknown"}
          </div>
          <div className="text-xs text-emerald-400 mt-1">
            {health?.api ? `Uptime ${health.api.uptimeSeconds}s` : "Awaiting check"}
          </div>
        </div>
      </div>

      {/* Services status list */}
      <div className="p-6 rounded-3xl bg-slate-900/40 border border-slate-800 space-y-4">
        <h3 className="text-base font-bold text-white">Microservices &amp; Dependencies</h3>
        <div className="space-y-3">
          {(health?.services ?? []).map((srv, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between p-4 rounded-xl bg-white/[0.02] border border-white/5"
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-2.5 h-2.5 rounded-full ${
                    srv.status === "Healthy"
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
                      : "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]"
                  }`}
                />
                <span className="text-sm font-semibold text-white">{srv.name}</span>
              </div>
              <div className="flex items-center gap-6 text-xs text-slate-400">
                <span>{srv.detail}</span>
                <span
                  className={`font-semibold ${
                    srv.status === "Healthy" ? "text-emerald-400" : "text-amber-400"
                  }`}
                >
                  {srv.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
