import React from "react";
import type { CapMode, SystemState } from "../../shared/types";

interface CapMetricsViewProps {
  state: SystemState;
  onSetCapMode: (mode: CapMode) => Promise<void>;
}

export const CapMetricsView: React.FC<CapMetricsViewProps> = ({ state, onSetCapMode }) => {
  const latestMetric = state.metricsHistory[state.metricsHistory.length - 1];
  const maxLatency = Math.max(500, ...state.metricsHistory.map((m) => m.avgLatencyMs));
  const maxThroughput = Math.max(4, ...state.metricsHistory.map((m) => m.throughputRpm));

  return (
    <div className="space-y-6">
      {/* CAP Theorem Control & Explanation */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">
              CAP Theorem Consistency Policy
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Toggle how the Agentic Orchestrator and MongoDB Sharded Cluster behave during a network partition or replica failure. Inject a shard partition in Cluster Topology and run a story round to observe the live trade-off.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => onSetCapMode("CP")}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                state.capMode === "CP"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Strong Consistency (CP)
            </button>
            <button
              type="button"
              onClick={() => onSetCapMode("AP")}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                state.capMode === "AP"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Eventual Consistency (AP)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div
            className={`p-4 rounded-md border ${
              state.capMode === "CP"
                ? "bg-blue-50/50 border-blue-200"
                : "bg-slate-50 border-slate-200"
            }`}
          >
            <div className="text-sm font-semibold text-slate-900">
              Strong Consistency (CP · w:majority + Redis Leases)
            </div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Every chapter commit requires an active Redis primary lease and a majority write quorum (≥2 of 3 replicas) on the target MongoDB shard. Guarantees strict narrative linearity and prevents split-brain edits, sacrificing write availability during shard partitions.
            </p>
          </div>
          <div
            className={`p-4 rounded-md border ${
              state.capMode === "AP"
                ? "bg-blue-50/50 border-blue-200"
                : "bg-slate-50 border-slate-200"
            }`}
          >
            <div className="text-sm font-semibold text-slate-900">
              Eventual Consistency (AP · Optimistic w:1 + Merge)
            </div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Allows story progression even when a shard is partitioned or lacks majority quorum by writing to a single reachable node (w:1). Potential continuity conflicts are recorded and reconciled asynchronously by the Composition Agent.
            </p>
          </div>
        </div>
      </section>

      {/* Runtime & Throughput Evaluation KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Average Round Latency</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {latestMetric ? `${latestMetric.avgLatencyMs} ms` : "—"}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Cluster Throughput</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {latestMetric ? `${latestMetric.throughputRpm} rpm` : "—"}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Active Agent Replicas</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {latestMetric ? `${latestMetric.activePods} pods` : "—"}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Mean Pod CPU Load</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {latestMetric ? `${latestMetric.cpuAvgPct}%` : "—"}
          </div>
        </div>
      </section>

      {/* Telemetry Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">End-to-End Orchestration Latency (ms)</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Last {state.metricsHistory.length} samples
            </span>
          </div>
          <div className="h-44 flex items-end gap-2 pt-4 border-b border-slate-200">
            {state.metricsHistory.map((m, idx) => {
              const heightPct = Math.max(8, Math.round((m.avgLatencyMs / maxLatency) * 100));
              return (
                <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-mono tabular-nums text-slate-500">
                    {m.avgLatencyMs}
                  </span>
                  <div
                    className="w-full bg-blue-600/85 rounded-t"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Throughput (req/min) & Active Pods</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Redis {latestMetric?.redisOpsPerSec ?? 0} ops/s
            </span>
          </div>
          <div className="h-44 flex items-end gap-2 pt-4 border-b border-slate-200">
            {state.metricsHistory.map((m, idx) => {
              const heightPct = Math.max(8, Math.round((m.throughputRpm / maxThroughput) * 100));
              return (
                <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-mono tabular-nums text-slate-500">
                    {m.throughputRpm}
                  </span>
                  <div
                    className="w-full bg-emerald-600/85 rounded-t"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Conflict & Quorum Audit Log */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Conflict Resolution & Quorum Audit Log
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {state.conflicts.length} event(s)
          </span>
        </div>

        {state.conflicts.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-md">
            No quorum blocks or partition conflicts recorded yet. Inject a MongoDB shard partition in Cluster Topology to test CP vs AP behavior.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Time</th>
                  <th className="py-2.5 px-4 font-medium">CAP Mode</th>
                  <th className="py-2.5 px-4 font-medium">Target Shard</th>
                  <th className="py-2.5 px-4 font-medium">Outcome</th>
                  <th className="py-2.5 px-4 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.conflicts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(c.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900">{c.capMode}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{c.shardId}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={
                          c.status === "blocked_quorum"
                            ? "text-red-700 font-medium"
                            : "text-amber-700 font-medium"
                        }
                      >
                        {c.status === "blocked_quorum" ? "Blocked (Quorum)" : "Reconciled (AP)"}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {c.description} — {c.resolutionStrategy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
