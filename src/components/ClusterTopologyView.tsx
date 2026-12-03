import React, { useState } from "react";
import { Plus, Minus, RefreshCw, ShieldAlert, HardDrive, Image as ImageIcon, ArrowUpDown, ArrowDown } from "lucide-react";
import type { AgentRole, SystemState } from "../../shared/types";

interface ClusterTopologyViewProps {
  state: SystemState;
  onScaleService: (role: AgentRole, targetReplicas: number) => Promise<void>;
  onToggleHpa: (enabled: boolean) => Promise<void>;
  onTogglePodCrash: (podId: string) => Promise<void>;
  onFailoverRedis: () => Promise<void>;
  onToggleShardPartition: (shardId: "shard-1" | "shard-2" | "shard-3") => Promise<void>;
  onToggleShardReplica: (shardId: "shard-1" | "shard-2" | "shard-3", replicaId: string) => Promise<void>;
  onCreateBackup: () => Promise<void>;
}

export const ClusterTopologyView: React.FC<ClusterTopologyViewProps> = ({
  state,
  onScaleService,
  onToggleHpa,
  onTogglePodCrash,
  onFailoverRedis,
  onToggleShardPartition,
  onToggleShardReplica,
  onCreateBackup,
}) => {
  const [showDiagram, setShowDiagram] = useState(false);

  const totalPods = state.services.reduce((acc, s) => acc + s.pods.length, 0);
  const healthyPods = state.services.reduce(
    (acc, s) => acc + s.pods.filter((p) => p.status !== "offline").length,
    0
  );

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Private Cloud Kubernetes Cluster Topology
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {healthyPods}/{totalPods} Agent Containers Active · 3 Worker Nodes (k8s-node-01..03) · Click any pod or replica to inject faults
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onToggleHpa(!state.hpaEnabled)}
            className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              state.hpaEnabled
                ? "bg-blue-50 border-blue-200 text-blue-800"
                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            HPA Auto-Scaler: {state.hpaEnabled ? "Enabled" : "Disabled"}
          </button>
          <button
            type="button"
            onClick={() => setShowDiagram((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            {showDiagram ? "Hide Architecture Diagram" : "View Reference Diagram"}
          </button>
        </div>
      </div>

      {showDiagram && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <div className="text-sm font-semibold text-slate-900">
            Reference Cloud Architecture Blueprint
          </div>
          <div className="max-w-2xl mx-auto border border-slate-200 rounded-md overflow-hidden bg-white p-4">
            <img
              src="/assets/aistudio/image_d0e46e0c.png"
              alt="Kubernetes cluster multi-agent storytelling architecture diagram"
              referrerPolicy="no-referrer"
              className="w-full h-auto object-contain"
            />
          </div>
        </div>
      )}

      {/* External Top Layer: User Communicates through API */}
      <div className="max-w-sm mx-auto bg-white border border-slate-300 rounded-lg px-5 py-3 text-center">
        <div className="text-sm font-semibold text-slate-900">User</div>
        <div className="text-xs text-slate-600">
          Communicates through API ({state.connectedUsers.length} active session(s))
        </div>
      </div>
      <div className="flex justify-center -my-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 bg-[#F8FAFC] px-2">
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
          REST &amp; WebSocket API
        </div>
      </div>

      {/* Kubernetes Cluster Boundary */}
      <div className="bg-white border-2 border-slate-300 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
          <div className="text-sm font-semibold text-slate-900">
            Kubernetes Cluster <span className="text-slate-400 font-normal">·</span>{" "}
            <span className="text-xs font-mono text-slate-500">
              Orchestrator ↔ Redis ↔ 4 Agent Services (3 replicas each) ↔ MongoDB Sharded Cluster
            </span>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600">
            CAP Policy: {state.capMode === "CP" ? "Strong (CP)" : "Eventual (AP)"}
          </div>
        </div>

        {/* Layer 1: Orchestrator */}
        <div className="max-w-xl mx-auto bg-blue-50/70 border border-blue-200 rounded-lg p-4 text-center space-y-1">
          <div className="text-sm font-semibold text-slate-900">Orchestrator</div>
          <div className="text-xs text-slate-600">
            Tasks, execution order, scheduling · Direct read/commit link to MongoDB Sharded Cluster
          </div>
          <div className="text-xs font-mono tabular-nums text-blue-800 pt-1">
            Active Queue: {state.orchestratorQueueDepth} · Model: {state.modelConfig.modelName} ({state.modelConfig.dialect})
          </div>
        </div>

        <div className="flex justify-center -my-2">
          <div className="inline-flex items-center gap-4 text-[11px] font-mono text-slate-500">
            <span className="inline-flex items-center gap-1">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              Orchestrator ↔ Main Redis
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              Orchestrator ↔ MongoDB Sharded Cluster
            </span>
          </div>
        </div>

        {/* Layer 2: Main Redis (primary) + replicas */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Main Redis (Primary + Replicas)
              </div>
              <div className="text-xs text-slate-600">
                Managing shared story state (v{state.version}), Redis Streams ({state.redisStreams.length} events), and distributed leases ({state.redisLeases.length} active)
              </div>
            </div>
            <button
              type="button"
              onClick={onFailoverRedis}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Trigger Primary Failover
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {state.redisNodes.map((node) => (
              <div
                key={node.id}
                className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-mono font-medium text-slate-900">{node.id}</div>
                  <div className="text-slate-500 capitalize">
                    {node.role} · Lag {node.replicationLagMs}ms
                  </div>
                </div>
                <div className="text-right">
                  <div
                    className={`font-medium ${
                      node.status === "healthy" ? "text-green-700" : "text-red-700"
                    }`}
                  >
                    {node.status === "healthy" ? "Healthy" : "Offline"}
                  </div>
                  <div className="font-mono tabular-nums text-slate-500">{node.opsPerSec} ops/s</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Layer 3: 4 Containerised Agent Services (Default 3 replicas each, scalable 1-8) */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {state.services.map((svc) => (
            <div
              key={svc.role}
              className="bg-emerald-50/40 border border-emerald-200 rounded-lg p-4 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{svc.name}</h3>
                  <span className="text-xs font-mono tabular-nums text-emerald-800">
                    {svc.pods.filter((p) => p.status !== "offline").length}/{svc.targetReplicas} up
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{svc.description}</p>
              </div>

              {/* Pod Grid */}
              <div className="space-y-1.5">
                {svc.pods.map((pod) => (
                  <button
                    key={pod.id}
                    type="button"
                    onClick={() => onTogglePodCrash(pod.id)}
                    title="Click to simulate pod crash or recovery"
                    className={`w-full text-left px-2.5 py-2 rounded border text-xs flex items-center justify-between transition-colors cursor-pointer ${
                      pod.status === "offline"
                        ? "bg-red-50 border-red-200 text-red-900"
                        : pod.status === "busy"
                        ? "bg-blue-50 border-blue-300 text-blue-900"
                        : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-medium truncate">{pod.id}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {pod.node} · {pod.requestsHandled} req
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <div
                        className={`font-medium ${
                          pod.status === "offline"
                            ? "text-red-700"
                            : pod.status === "busy"
                            ? "text-blue-700"
                            : "text-green-700"
                        }`}
                      >
                        {pod.status === "offline"
                          ? "Offline"
                          : pod.status === "busy"
                          ? "Executing"
                          : "Healthy"}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        CPU {pod.cpuPct}%
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Scale Replicas Control */}
              <div className="pt-2 border-t border-emerald-200/70 flex items-center justify-between">
                <span className="text-xs text-slate-600">Replicas</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onScaleService(svc.role, svc.targetReplicas - 1)}
                    disabled={svc.targetReplicas <= 1}
                    aria-label={`Scale down ${svc.name}`}
                    className="p-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center text-xs font-mono tabular-nums font-semibold">
                    {svc.targetReplicas}
                  </span>
                  <button
                    type="button"
                    onClick={() => onScaleService(svc.role, svc.targetReplicas + 1)}
                    disabled={svc.targetReplicas >= 8}
                    aria-label={`Scale up ${svc.name}`}
                    className="p-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Layer 4: MongoDB Sharded Cluster */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">MongoDB Sharded Cluster</h3>
              <p className="text-xs text-slate-600">
                Distributed storage system with majority writes ({state.capMode === "CP" ? "w:majority" : "w:1"}) and replica failover
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Total Sharded Docs: {state.mongoShards.reduce((a, s) => a + s.documentCount, 0)}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {state.mongoShards.map((shard) => {
              const healthyCount = shard.replicas.filter((r) => r.status === "healthy").length;
              return (
                <div
                  key={shard.id}
                  className={`border rounded-lg p-4 space-y-3 ${
                    shard.partitioned
                      ? "bg-amber-50/50 border-amber-300"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{shard.name}</div>
                      <div className="text-xs font-mono text-slate-500">
                        Keys {shard.keyRange} · {shard.documentCount} docs
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleShardPartition(shard.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border whitespace-nowrap shrink-0 cursor-pointer ${
                        shard.partitioned
                          ? "bg-amber-100 border-amber-300 text-amber-900"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <ShieldAlert className="w-3 h-3" />
                      {shard.partitioned ? "Heal Partition" : "Inject Partition"}
                    </button>
                  </div>

                  <div className="text-xs text-slate-600">
                    Quorum:{" "}
                    <span
                      className={`font-medium ${
                        !shard.partitioned && healthyCount >= 2 ? "text-green-700" : "text-red-700"
                      }`}
                    >
                      {healthyCount}/3 healthy ({!shard.partitioned && healthyCount >= 2 ? "Quorum OK" : "Quorum Lost"})
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {shard.replicas.map((rep) => (
                      <button
                        key={rep.id}
                        type="button"
                        onClick={() => onToggleShardReplica(shard.id, rep.id)}
                        className={`w-full px-2.5 py-1.5 rounded border text-xs flex items-center justify-between cursor-pointer ${
                          rep.status === "offline"
                            ? "bg-red-50 border-red-200 text-red-900"
                            : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                        }`}
                      >
                        <span className="font-mono">{rep.id}</span>
                        <span className="font-mono">
                          {rep.role} ·{" "}
                          <span className={rep.status === "healthy" ? "text-green-700" : "text-red-700"}>
                            {rep.status === "healthy" ? "Healthy" : "Offline"}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex justify-center -my-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 bg-[#F8FAFC] px-2">
          <ArrowDown className="w-3.5 h-3.5 text-slate-400" />
          Regular Backups &amp; Safety Net
        </div>
      </div>

      {/* External Layer: Cloud Storage */}
      <div className="bg-amber-50/50 border border-amber-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <HardDrive className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Cloud Storage (Regular Backups & Safety Net)
            </div>
            <div className="text-xs text-slate-600 mt-0.5">
              {state.backups.length} snapshot(s) stored · Automated checkpoint every 3 committed chapters ·{" "}
              Latest: {state.backups[0] ? `${state.backups[0].label} (${state.backups[0].sizeKb} KB)` : "None"}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCreateBackup}
          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          Create Backup Snapshot
        </button>
      </div>
    </div>
  );
};
