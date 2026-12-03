import React from "react";
import { Database, RotateCcw, HardDrive } from "lucide-react";
import type { SystemState } from "../../shared/types";

interface StateStorageViewProps {
  state: SystemState;
  onCreateBackup: () => Promise<void>;
  onRestoreBackup: (snapshotId: string) => Promise<void>;
}

export const StateStorageView: React.FC<StateStorageViewProps> = ({
  state,
  onCreateBackup,
  onRestoreBackup,
}) => {
  return (
    <div className="space-y-6">
      {/* Redis Shared State & Event Streams */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Redis Distributed Leases & State</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              State v{state.version}
            </span>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-1 font-mono">
            <div className="text-slate-500">story:global:version = {state.version}</div>
            <div className="text-slate-500">story:cap_mode = &quot;{state.capMode}&quot;</div>
            <div className="text-slate-500">story:chapters_count = {state.chapters.length}</div>
            <div className="text-slate-500">story:active_leases = {state.redisLeases.length}</div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-700">Active Distributed Leases</div>
            {state.redisLeases.length === 0 ? (
              <div className="text-xs text-slate-500 py-3 border border-dashed border-slate-200 rounded-md text-center">
                No active write locks held (cluster idle)
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                {state.redisLeases.map((lease) => (
                  <div key={lease.key} className="px-3 py-2 text-xs flex items-center justify-between">
                    <span className="font-mono text-slate-900">{lease.key}</span>
                    <span className="font-mono text-blue-700">{lease.holderPodId}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Redis Streams Event Log</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {state.redisStreams.length} recent events
            </span>
          </div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto border border-slate-200 rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-2 px-3 font-medium">Stream</th>
                  <th className="py-2 px-3 font-medium">Producer</th>
                  <th className="py-2 px-3 font-medium">Event Summary</th>
                  <th className="py-2 px-3 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.redisStreams.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {entry.stream}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                      {entry.producerPodId}
                    </td>
                    <td className="py-2 px-3 text-slate-800">{entry.summary}</td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-500 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* MongoDB Shards Table */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-slate-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            MongoDB Sharded Cluster Partition Matrix
          </h2>
        </div>
        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">Shard</th>
                <th className="py-2.5 px-4 font-medium">Hash Key Range</th>
                <th className="py-2.5 px-4 font-medium">Write Concern</th>
                <th className="py-2.5 px-4 font-medium">Primary Node</th>
                <th className="py-2.5 px-4 font-medium">Healthy Replicas</th>
                <th className="py-2.5 px-4 font-medium text-right">Documents</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.mongoShards.map((shard) => {
                const primary = shard.replicas.find((r) => r.role === "primary");
                const healthy = shard.replicas.filter((r) => r.status === "healthy").length;
                return (
                  <tr key={shard.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{shard.name}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{shard.keyRange}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{shard.writeConcern}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {primary ? primary.id : "None"}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={
                          !shard.partitioned && healthy >= 2
                            ? "text-green-700 font-medium"
                            : "text-amber-700 font-medium"
                        }
                      >
                        {healthy}/3 {shard.partitioned ? "(Partitioned)" : "(Nominal)"}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-900">
                      {shard.documentCount}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cloud Storage Backups */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Cloud Storage Snapshot Archive
            </h2>
          </div>
          <button
            type="button"
            onClick={onCreateBackup}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            Create Snapshot Now
          </button>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">Snapshot Label</th>
                <th className="py-2.5 px-4 font-medium">Trigger</th>
                <th className="py-2.5 px-4 font-medium">Contents</th>
                <th className="py-2.5 px-4 font-medium">SHA-256 Checksum</th>
                <th className="py-2.5 px-4 font-medium text-right">Size</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.backups.map((bkp) => (
                <tr key={bkp.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    <div>{bkp.label}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {new Date(bkp.createdAt).toLocaleString()}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 capitalize text-slate-700">{bkp.trigger}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                    {bkp.chaptersCount} ch · {bkp.charactersCount} chars · {bkp.totalDocuments} docs
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-500">{bkp.checksum}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-700">
                    {bkp.sizeKb} KB
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onRestoreBackup(bkp.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
