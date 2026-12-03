import React, { useEffect, useRef, useState } from "react";
import { BookText, Network, Database, Activity, Menu, X } from "lucide-react";
import type { AgentRole, CapMode, ModelDialect, ServerEvent, SystemState } from "../shared/types";
import { StoryStudioView } from "./components/StoryStudioView";
import { ClusterTopologyView } from "./components/ClusterTopologyView";
import { StateStorageView } from "./components/StateStorageView";
import { CapMetricsView } from "./components/CapMetricsView";

type TabId = "story" | "topology" | "storage" | "metrics";

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "story", label: "Story Studio", icon: BookText },
  { id: "topology", label: "Cluster Topology", icon: Network },
  { id: "storage", label: "State & Storage", icon: Database },
  { id: "metrics", label: "CAP & Metrics", icon: Activity },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("story");
  const [state, setState] = useState<SystemState | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [userName, setUserName] = useState<string>(() => {
    const saved = localStorage.getItem("story_cloud_username");
    return saved || `Author-${Math.floor(100 + Math.random() * 900)}`;
  });
  const [wsConnected, setWsConnected] = useState(false);
  const [progressStage, setProgressStage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    localStorage.setItem("story_cloud_username", userName);
  }, [userName]);

  useEffect(() => {
    let disposed = false;

    const fetchInitialState = async () => {
      try {
        const res = await fetch("/api/state");
        if (res.ok) {
          const data = (await res.json()) as SystemState;
          if (!disposed) setState(data);
        }
      } catch {
        // WebSocket reconnect will sync state
      }
    };

    const connectWs = () => {
      if (disposed) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws?name=${encodeURIComponent(userName)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!disposed) setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as ServerEvent;
          if (msg.type === "state:init") {
            setState(msg.payload);
            setClientId(msg.clientId);
          } else if (msg.type === "state:sync") {
            setState(msg.payload);
            if (msg.payload.orchestratorQueueDepth === 0) {
              setProgressStage(null);
            }
          } else if (msg.type === "round:progress") {
            setProgressStage(msg.payload.stage);
          } else if (msg.type === "round:error") {
            setProgressStage(null);
            setErrorMsg(msg.payload.message);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsConnected(false);
        reconnectTimerRef.current = window.setTimeout(connectWs, 2000);
      };
    };

    fetchInitialState();
    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, []);

  const postJson = async (url: string, body: Record<string, unknown>) => {
    setErrorMsg(null);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      const msg = data.error || `Request failed (${res.status})`;
      setErrorMsg(msg);
      throw new Error(msg);
    }
    if (data.state) {
      setState(data.state as SystemState);
    }
    return data;
  };

  const handleSubmitRound = async (prompt: string) => {
    setProgressStage("Orchestrator dispatching tasks to Plot, Character & World pods...");
    try {
      await postJson("/api/story/round", {
        prompt,
        userAuthor: userName,
        clientId,
      });
    } finally {
      setProgressStage(null);
    }
  };

  const handleRunConcurrentTest = async () => {
    setProgressStage("Dispatching parallel multi-user rounds (triggering HPA auto-scaling)...");
    try {
      await postJson("/api/story/concurrent-test", {});
    } finally {
      setProgressStage(null);
    }
  };

  const handleResetStory = async (title: string, genre: string, premise: string) => {
    await postJson("/api/story/reset", { title, genre, premise });
  };

  const handleScaleService = async (role: AgentRole, targetReplicas: number) => {
    await postJson("/api/cluster/scale", { role, targetReplicas });
  };

  const handleToggleHpa = async (enabled: boolean) => {
    await postJson("/api/cluster/hpa", { enabled });
  };

  const handleTogglePodCrash = async (podId: string) => {
    await postJson("/api/cluster/pod-toggle", { podId });
  };

  const handleSetCapMode = async (mode: CapMode) => {
    await postJson("/api/cluster/cap-mode", { mode });
  };

  const handleFailoverRedis = async () => {
    await postJson("/api/redis/failover", {});
  };

  const handleToggleShardPartition = async (shardId: "shard-1" | "shard-2" | "shard-3") => {
    await postJson("/api/mongo/partition", { shardId });
  };

  const handleToggleShardReplica = async (
    shardId: "shard-1" | "shard-2" | "shard-3",
    replicaId: string
  ) => {
    await postJson("/api/mongo/replica-toggle", { shardId, replicaId });
  };

  const handleCreateBackup = async () => {
    await postJson("/api/storage/backup", {});
  };

  const handleRestoreBackup = async (snapshotId: string) => {
    await postJson("/api/storage/restore", { snapshotId });
  };

  const handleSaveModelConfig = async (input: {
    baseUrl?: string;
    modelName?: string;
    dialect?: ModelDialect;
    temperature?: number;
    authToken?: string;
    clearAuthToken?: boolean;
  }) => {
    await postJson("/api/model/config", input);
  };

  const handleTestModelConfig = async (input: {
    baseUrl?: string;
    modelName?: string;
    dialect?: ModelDialect;
    authToken?: string;
  }) => {
    await postJson("/api/model/test", input);
  };

  const activeNavLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? "Story Studio";
  const healthyPodCount = state
    ? state.services.reduce(
        (acc, svc) => acc + svc.pods.filter((p) => p.status !== "offline").length,
        0
      )
    : 0;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
        <div className="px-6 py-5 border-b border-slate-200">
          <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Meridian Cloud
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Multi-Agent Storytelling</div>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
          <div className="flex items-center justify-between">
            <span>WebSocket Sync</span>
            <span className={wsConnected ? "text-green-700 font-medium" : "text-amber-700 font-medium"}>
              {wsConnected ? "Connected" : "Reconnecting"}
            </span>
          </div>
          {state && (
            <div className="flex items-center justify-between font-mono tabular-nums">
              <span>Active Replicas</span>
              <span className="text-slate-800">{healthyPodCount} pods</span>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-50 w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">Meridian Cloud</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="p-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                      active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract (3 zones) */}
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-medium text-slate-500 truncate">
              Private Cloud <span aria-hidden="true">/</span>{" "}
              <span className="text-slate-900 font-semibold">{activeNavLabel}</span>
            </div>
          </div>

          {state && (
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap shrink-0">
              <span className="font-mono tabular-nums">{state.connectedUsers.length} User(s)</span>
              <span aria-hidden="true">·</span>
              <span>CAP: {state.capMode}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{healthyPodCount} Healthy Pods</span>
            </div>
          )}

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleCreateBackup}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Backup Snapshot
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {!state ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 space-y-4">
              <div className="h-5 w-48 bg-slate-100 rounded" />
              <div className="h-4 w-96 bg-slate-100 rounded" />
              <div className="h-32 w-full bg-slate-50 rounded" />
            </div>
          ) : (
            <>
              {activeTab === "story" && (
                <StoryStudioView
                  state={state}
                  clientId={clientId}
                  userName={userName}
                  onUserNameChange={setUserName}
                  progressStage={progressStage}
                  errorMsg={errorMsg}
                  onDismissError={() => setErrorMsg(null)}
                  onSubmitRound={handleSubmitRound}
                  onRunConcurrentTest={handleRunConcurrentTest}
                  onResetStory={handleResetStory}
                  onSaveModelConfig={handleSaveModelConfig}
                  onTestModelConfig={handleTestModelConfig}
                />
              )}
              {activeTab === "topology" && (
                <ClusterTopologyView
                  state={state}
                  onScaleService={handleScaleService}
                  onToggleHpa={handleToggleHpa}
                  onTogglePodCrash={handleTogglePodCrash}
                  onFailoverRedis={handleFailoverRedis}
                  onToggleShardPartition={handleToggleShardPartition}
                  onToggleShardReplica={handleToggleShardReplica}
                  onCreateBackup={handleCreateBackup}
                />
              )}
              {activeTab === "storage" && (
                <StateStorageView
                  state={state}
                  onCreateBackup={handleCreateBackup}
                  onRestoreBackup={handleRestoreBackup}
                />
              )}
              {activeTab === "metrics" && (
                <CapMetricsView state={state} onSetCapMode={handleSetCapMode} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
