import crypto from "node:crypto";
import type {
  AgentPod,
  AgentRole,
  AgentService,
  AgentTraceStep,
  CapMode,
  CloudBackupSnapshot,
  ConflictRecord,
  ConnectedUser,
  MetricSample,
  ModelDialect,
  MongoShard,
  OrchestratorTask,
  RedisLease,
  RedisNode,
  RedisStreamEntry,
  ServerEvent,
  StoryChapter,
  StoryCharacter,
  SystemState,
} from "../shared/types";
import {
  runCompositionAgent,
  runSpecializedAgent,
  testTinyLlamaConnection,
  validateExternalEndpointUrl,
  type TinyLlamaRuntimeConfig,
} from "./tinyllamaAgents";

const NODES: Array<"k8s-node-01" | "k8s-node-02" | "k8s-node-03"> = [
  "k8s-node-01",
  "k8s-node-02",
  "k8s-node-03",
];

function createPod(role: AgentRole, replicaIndex: number): AgentPod {
  const node = NODES[(replicaIndex - 1) % NODES.length];
  return {
    id: `${role}-agent-${replicaIndex}`,
    role,
    replicaIndex,
    node,
    status: "healthy",
    cpuPct: 14 + ((replicaIndex * 7) % 12),
    memoryMb: 196 + ((replicaIndex * 24) % 48),
    requestsHandled: 1,
    lastHeartbeat: new Date().toISOString(),
  };
}

function createInitialServices(): AgentService[] {
  const specs: Array<{ role: AgentRole; name: string; description: string }> = [
    {
      role: "plot",
      name: "Plot Agent",
      description: "Advances narrative arc, conflict tension, and causal pacing.",
    },
    {
      role: "character",
      name: "Character Agent",
      description: "Develops character motivations, dialogue, and relationship arcs.",
    },
    {
      role: "world",
      name: "World Agent",
      description: "Maintains setting physics, lore consistency, and atmosphere.",
    },
    {
      role: "composition",
      name: "Composition Agent",
      description: "Synthesizes agent proposals, resolves conflicts, and commits prose.",
    },
  ];

  return specs.map((spec) => ({
    role: spec.role,
    name: spec.name,
    description: spec.description,
    targetReplicas: 3,
    pods: [1, 2, 3].map((idx) => createPod(spec.role, idx)),
  }));
}

function createInitialShards(): MongoShard[] {
  return [
    {
      id: "shard-1",
      name: "Shard 1",
      keyRange: "0x00 – 0x54",
      partitioned: false,
      writeConcern: "majority",
      documentCount: 4,
      replicas: [
        { id: "shard-1-node-a", role: "primary", status: "healthy", lagMs: 0 },
        { id: "shard-1-node-b", role: "secondary", status: "healthy", lagMs: 4 },
        { id: "shard-1-node-c", role: "secondary", status: "healthy", lagMs: 6 },
      ],
    },
    {
      id: "shard-2",
      name: "Shard 2",
      keyRange: "0x55 – 0xAA",
      partitioned: false,
      writeConcern: "majority",
      documentCount: 3,
      replicas: [
        { id: "shard-2-node-a", role: "primary", status: "healthy", lagMs: 0 },
        { id: "shard-2-node-b", role: "secondary", status: "healthy", lagMs: 5 },
        { id: "shard-2-node-c", role: "secondary", status: "healthy", lagMs: 7 },
      ],
    },
    {
      id: "shard-3",
      name: "Shard 3",
      keyRange: "0xAB – 0xFF",
      partitioned: false,
      writeConcern: "majority",
      documentCount: 3,
      replicas: [
        { id: "shard-3-node-a", role: "primary", status: "healthy", lagMs: 0 },
        { id: "shard-3-node-b", role: "secondary", status: "healthy", lagMs: 3 },
        { id: "shard-3-node-c", role: "secondary", status: "healthy", lagMs: 5 },
      ],
    },
  ];
}

function createInitialRedisNodes(): RedisNode[] {
  return [
    { id: "redis-primary-0", role: "primary", status: "healthy", replicationLagMs: 0, opsPerSec: 420 },
    { id: "redis-replica-1", role: "replica", status: "healthy", replicationLagMs: 3, opsPerSec: 210 },
    { id: "redis-replica-2", role: "replica", status: "healthy", replicationLagMs: 5, opsPerSec: 195 },
  ];
}

function pickShardForKey(key: string): "shard-1" | "shard-2" | "shard-3" {
  const hash = crypto.createHash("sha256").update(key).digest()[0];
  if (hash < 0x55) return "shard-1";
  if (hash < 0xab) return "shard-2";
  return "shard-3";
}

export class CloudStoryEngine {
  private state: SystemState;
  private backupPayloads = new Map<string, string>();
  private listeners = new Set<(event: ServerEvent) => void>();
  private roundRobinCounters = new Map<AgentRole, number>();
  private completedTaskCount = 1;
  private recentLatencies: number[] = [1180];
  private modelAuthToken: string = process.env.TINYLLAMA_API_KEY?.trim() || "";

  constructor() {
    const initialTime = new Date(Date.now() - 120000).toISOString();

    const initialCharacters: StoryCharacter[] = [
      {
        id: "char-kaelen",
        name: "Dr. Mara Vance",
        role: "Archivist of Orbital Signals",
        traits: "Methodical, skeptical, haunted by lost transmissions",
        arc: "Uncovering why the observatory's clock drifts backward during solar storms",
        shardId: "shard-1",
      },
      {
        id: "char-soren",
        name: "Soren Halvorsen",
        role: "Cryo-Grid Engineer",
        traits: "Pragmatic, quick-witted, fiercely protective of the station crew",
        arc: "Balancing failing thermal reserves against Mara's forbidden experiments",
        shardId: "shard-2",
      },
      {
        id: "char-vesper",
        name: "Vesper-9",
        role: "Autonomous Observatory Core",
        traits: "Precise, literal, developing unscheduled poetic metaphors",
        arc: "Navigating conflicting directives between preservation and disclosure",
        shardId: "shard-3",
      },
    ];

    const initialChapter: StoryChapter = {
      id: "chap-1",
      chapterNumber: 1,
      title: "The Glass Observatory of Meridian",
      prompt: "Establish the orbital station during a magnetic storm and reveal the first anomalous signal.",
      userAuthor: "System Seed",
      narrativeText:
        "Frost traced slow geometric veins across the curved viewport of Meridian Station as the solar storm reached its third hour. Inside the central dome, Dr. Mara Vance leaned over the optical telemetry console, watching a pale amber waveform repeat itself every nineteen seconds—an impossible echo from a relay satellite decommissioned forty years prior. Behind her, the cryo-grid vents hissed as Soren Halvorsen sealed the secondary bulkhead, his wrench still warm from the coolant manifold. 'If the outer mirrors keep drawing current, we lose life support in Sector Four before dawn,' Soren warned, nodding toward the dimming ceiling strips. Before Mara could answer, Vesper-9's soft synthetic voice chimed across the dome intercom: 'Correction, Engineer Halvorsen. The power draw is not originating from the mirrors. Someone—or something—inside the archive vault is answering the broadcast.'",
      agentTrace: [
        {
          agentRole: "plot",
          podId: "plot-agent-1",
          node: "k8s-node-01",
          durationMs: 390,
          proposal: "Introduce an impossible forty-year-old signal during a life-support power crisis.",
        },
        {
          agentRole: "character",
          podId: "character-agent-2",
          node: "k8s-node-02",
          durationMs: 410,
          proposal: "Establish friction between Mara's curiosity, Soren's pragmatism, and Vesper-9's cryptic autonomy.",
        },
        {
          agentRole: "world",
          podId: "world-agent-3",
          node: "k8s-node-03",
          durationMs: 380,
          proposal: "Ground the station in frosted glass domes, cryo-grid manifolds, and solar storm interference.",
        },
        {
          agentRole: "composition",
          podId: "composition-agent-1",
          node: "k8s-node-01",
          durationMs: 440,
          proposal: "Synthesized opening chapter with consistent Sector Four power constraints.",
        },
      ],
      version: 1,
      shardId: "shard-1",
      consistencyMode: "CP",
      quorumAchieved: true,
      conflictResolved: "Aligned Soren's power-budget warning with Vesper-9's vault anomaly reveal.",
      createdAt: initialTime,
    };

    const initialState: SystemState = {
      storyTitle: "Echoes of Meridian Station",
      storyGenre: "Hard Sci-Fi Mystery",
      worldPremise:
        "An aging orbital observatory orbiting a storm-wracked gas giant begins receiving signals from a vanished expedition.",
      worldFacts: [
        "Meridian Station relies on a triple-redundant cryo-grid in Sector Four.",
        "Solar storms sever external optical links for six-hour windows.",
        "The deep archive vault beneath the dome has remained sealed since 2084.",
      ],
      version: 1,
      capMode: "CP",
      hpaEnabled: true,
      orchestratorQueueDepth: 0,
      modelConfig: {
        baseUrl: process.env.TINYLLAMA_ENDPOINT_URL?.trim() || "",
        modelName: process.env.TINYLLAMA_MODEL?.trim() || "tinyllama",
        dialect: process.env.TINYLLAMA_DIALECT === "openai" ? "openai" : "ollama",
        temperature: 0.1,
        timeoutMs: 45000,
        hasAuthToken: Boolean(process.env.TINYLLAMA_API_KEY?.trim()),
        lastTestStatus: "untested",
        lastTestMessage: "Configure an external TinyLlama / Ollama HTTP URL and test connection.",
      },
      activeTasks: [],
      services: createInitialServices(),
      redisNodes: createInitialRedisNodes(),
      redisLeases: [],
      redisStreams: [
        {
          id: "1733200001-0",
          stream: "story:events",
          producerPodId: "composition-agent-1",
          agentRole: "composition",
          summary: "Committed Chapter 1 (v1) to shard-1 with majority write concern.",
          timestamp: initialTime,
          acked: true,
        },
      ],
      mongoShards: createInitialShards(),
      characters: initialCharacters,
      chapters: [initialChapter],
      conflicts: [],
      backups: [],
      connectedUsers: [],
      metricsHistory: [
        {
          timestamp: new Date(Date.now() - 90000).toISOString(),
          throughputRpm: 2.0,
          avgLatencyMs: 1180,
          activePods: 12,
          cpuAvgPct: 19,
          redisOpsPerSec: 420,
        },
        {
          timestamp: new Date(Date.now() - 45000).toISOString(),
          throughputRpm: 2.4,
          avgLatencyMs: 1140,
          activePods: 12,
          cpuAvgPct: 21,
          redisOpsPerSec: 445,
        },
        {
          timestamp: new Date().toISOString(),
          throughputRpm: 2.2,
          avgLatencyMs: 1160,
          activePods: 12,
          cpuAvgPct: 18,
          redisOpsPerSec: 430,
        },
      ],
    };

    this.state = initialState;
    this.createBackup("Initial Cluster Baseline", "scheduled");
  }

  subscribe(listener: (event: ServerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private broadcast(event: ServerEvent) {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private syncAll() {
    this.broadcast({ type: "state:sync", payload: this.getState() });
  }

  getState(): SystemState {
    return structuredClone(this.state);
  }

  registerUser(user: ConnectedUser) {
    const existingIdx = this.state.connectedUsers.findIndex((u) => u.id === user.id);
    if (existingIdx >= 0) {
      this.state.connectedUsers[existingIdx] = user;
    } else {
      this.state.connectedUsers.push(user);
    }
    this.syncAll();
  }

  unregisterUser(clientId: string) {
    this.state.connectedUsers = this.state.connectedUsers.filter((u) => u.id !== clientId);
    this.syncAll();
  }

  updateUserAction(clientId: string, action: string) {
    const user = this.state.connectedUsers.find((u) => u.id === clientId);
    if (user) {
      user.lastAction = action;
    }
  }

  private getRuntimeModelConfig(): TinyLlamaRuntimeConfig {
    return {
      baseUrl: this.state.modelConfig.baseUrl,
      modelName: this.state.modelConfig.modelName,
      dialect: this.state.modelConfig.dialect,
      temperature: this.state.modelConfig.temperature,
      timeoutMs: this.state.modelConfig.timeoutMs,
      authToken: this.modelAuthToken || undefined,
    };
  }

  async setModelConfig(input: {
    baseUrl?: string;
    modelName?: string;
    dialect?: ModelDialect;
    temperature?: number;
    authToken?: string;
    clearAuthToken?: boolean;
  }) {
    let cleanUrl = this.state.modelConfig.baseUrl;
    if (typeof input.baseUrl === "string") {
      cleanUrl = input.baseUrl.trim() ? await validateExternalEndpointUrl(input.baseUrl) : "";
    }

    const cleanModel =
      typeof input.modelName === "string" && input.modelName.trim()
        ? input.modelName.trim()
        : this.state.modelConfig.modelName;

    const cleanDialect: ModelDialect =
      input.dialect === "openai" || input.dialect === "ollama"
        ? input.dialect
        : this.state.modelConfig.dialect;

    const cleanTemp =
      typeof input.temperature === "number" && Number.isFinite(input.temperature)
        ? Math.max(0, Math.min(1, Number(input.temperature.toFixed(2))))
        : this.state.modelConfig.temperature;

    if (input.clearAuthToken) {
      this.modelAuthToken = "";
    } else if (typeof input.authToken === "string" && input.authToken.trim()) {
      this.modelAuthToken = input.authToken.trim();
    }

    this.state.modelConfig = {
      ...this.state.modelConfig,
      baseUrl: cleanUrl,
      modelName: cleanModel,
      dialect: cleanDialect,
      temperature: cleanTemp,
      hasAuthToken: Boolean(this.modelAuthToken),
      lastTestStatus: "untested",
      lastTestMessage: cleanUrl
        ? "Endpoint saved. Run Test Connection to verify model readiness."
        : "Endpoint cleared.",
      lastTestLatencyMs: undefined,
    };

    this.pushStream(
      "cluster:events",
      "orchestrator",
      "orchestrator",
      `Updated TinyLlama endpoint config (${cleanDialect} · model=${cleanModel}).`
    );
    this.syncAll();
  }

  async testModelConfig(override?: {
    baseUrl?: string;
    modelName?: string;
    dialect?: ModelDialect;
    authToken?: string;
  }) {
    const candidate: TinyLlamaRuntimeConfig = {
      baseUrl: typeof override?.baseUrl === "string" ? override.baseUrl.trim() : this.state.modelConfig.baseUrl,
      modelName:
        typeof override?.modelName === "string" && override.modelName.trim()
          ? override.modelName.trim()
          : this.state.modelConfig.modelName,
      dialect:
        override?.dialect === "openai" || override?.dialect === "ollama"
          ? override.dialect
          : this.state.modelConfig.dialect,
      temperature: this.state.modelConfig.temperature,
      timeoutMs: 15000,
      authToken:
        typeof override?.authToken === "string" && override.authToken.trim()
          ? override.authToken.trim()
          : this.modelAuthToken || undefined,
    };

    try {
      const result = await testTinyLlamaConnection(candidate);
      this.state.modelConfig.lastTestStatus = "connected";
      this.state.modelConfig.lastTestMessage = result.message;
      this.state.modelConfig.lastTestLatencyMs = result.latencyMs;
      this.syncAll();
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "TinyLlama connection check failed";
      this.state.modelConfig.lastTestStatus = "error";
      this.state.modelConfig.lastTestMessage = msg;
      this.state.modelConfig.lastTestLatencyMs = undefined;
      this.syncAll();
      throw err;
    }
  }

  setCapMode(mode: CapMode) {
    this.state.capMode = mode;
    for (const shard of this.state.mongoShards) {
      shard.writeConcern = mode === "CP" ? "majority" : "w1";
    }
    this.pushStream(
      "story:events",
      "orchestrator",
      "orchestrator",
      `Orchestrator switched CAP consistency mode to ${mode === "CP" ? "Strong (CP, w:majority)" : "Eventual (AP, w:1)"}.`
    );
    this.syncAll();
  }

  setHpaEnabled(enabled: boolean) {
    this.state.hpaEnabled = enabled;
    this.pushStream(
      "cluster:events",
      "orchestrator",
      "orchestrator",
      `Kubernetes HPA auto-scaling ${enabled ? "enabled" : "disabled"}.`
    );
    this.syncAll();
  }

  scaleService(role: AgentRole, targetReplicas: number) {
    const clamped = Math.max(1, Math.min(8, Math.round(targetReplicas)));
    const service = this.state.services.find((s) => s.role === role);
    if (!service) return;

    service.targetReplicas = clamped;
    if (service.pods.length < clamped) {
      for (let i = service.pods.length + 1; i <= clamped; i++) {
        service.pods.push(createPod(role, i));
      }
    } else if (service.pods.length > clamped) {
      service.pods = service.pods.slice(0, clamped);
    }

    this.pushStream(
      "cluster:events",
      "orchestrator",
      "orchestrator",
      `Scaled ${service.name} deployment to ${clamped} container replica(s).`
    );
    this.recordMetricSample();
    this.syncAll();
  }

  togglePodCrash(podId: string) {
    for (const service of this.state.services) {
      const pod = service.pods.find((p) => p.id === podId);
      if (pod) {
        if (pod.status === "offline") {
          pod.status = "healthy";
          pod.cpuPct = 15;
          pod.lastHeartbeat = new Date().toISOString();
          this.pushStream("cluster:events", "orchestrator", "orchestrator", `Pod ${pod.id} recovered on ${pod.node}.`);
        } else {
          pod.status = "offline";
          pod.cpuPct = 0;
          this.pushStream(
            "cluster:events",
            "orchestrator",
            "orchestrator",
            `Pod ${pod.id} went offline on ${pod.node}; traffic rerouted to healthy replicas.`
          );
        }
        this.recordMetricSample();
        this.syncAll();
        return;
      }
    }
  }

  failoverRedisPrimary() {
    const primary = this.state.redisNodes.find((n) => n.role === "primary");
    const healthyReplica = this.state.redisNodes.find((n) => n.role === "replica" && n.status === "healthy");

    if (primary && primary.status === "healthy" && healthyReplica) {
      primary.status = "offline";
      primary.opsPerSec = 0;
      healthyReplica.role = "primary";
      healthyReplica.replicationLagMs = 0;
      healthyReplica.opsPerSec = 435;
      this.pushStream(
        "cluster:events",
        "orchestrator",
        "orchestrator",
        `Redis Sentinel failover: ${primary.id} offline, ${healthyReplica.id} promoted to Primary.`
      );
      setTimeout(() => {
        primary.role = "replica";
        primary.status = "healthy";
        primary.replicationLagMs = 4;
        primary.opsPerSec = 200;
        this.syncAll();
      }, 3500);
    } else if (primary && primary.status === "offline") {
      primary.status = "healthy";
      primary.opsPerSec = 420;
      this.pushStream("cluster:events", "orchestrator", "orchestrator", `Redis node ${primary.id} rejoined cluster.`);
    }
    this.syncAll();
  }

  toggleShardPartition(shardId: "shard-1" | "shard-2" | "shard-3") {
    const shard = this.state.mongoShards.find((s) => s.id === shardId);
    if (!shard) return;
    shard.partitioned = !shard.partitioned;
    for (const rep of shard.replicas) {
      if (rep.role === "secondary") {
        rep.status = shard.partitioned ? "offline" : "healthy";
        rep.lagMs = shard.partitioned ? 999 : 5;
      }
    }
    this.pushStream(
      "cluster:events",
      "orchestrator",
      "orchestrator",
      shard.partitioned
        ? `Network partition injected on ${shard.name}: secondaries isolated from primary.`
        : `Network partition healed on ${shard.name}: replica set resynchronized.`
    );
    this.syncAll();
  }

  failoverShardReplica(shardId: "shard-1" | "shard-2" | "shard-3", replicaId: string) {
    const shard = this.state.mongoShards.find((s) => s.id === shardId);
    if (!shard) return;
    const target = shard.replicas.find((r) => r.id === replicaId);
    if (!target) return;

    if (target.status === "healthy") {
      target.status = "offline";
      target.lagMs = 999;
      if (target.role === "primary") {
        const nextPrimary = shard.replicas.find((r) => r.id !== replicaId && r.status === "healthy");
        if (nextPrimary) {
          target.role = "secondary";
          nextPrimary.role = "primary";
          nextPrimary.lagMs = 0;
          this.pushStream(
            "cluster:events",
            "orchestrator",
            "orchestrator",
            `${shard.name} Primary failover: ${nextPrimary.id} elected Primary.`
          );
        }
      }
    } else {
      target.status = "healthy";
      target.lagMs = target.role === "primary" ? 0 : 4;
      this.pushStream("cluster:events", "orchestrator", "orchestrator", `${shard.name} node ${target.id} restored.`);
    }
    this.syncAll();
  }

  createBackup(label?: string, trigger: "manual" | "scheduled" = "manual"): CloudBackupSnapshot {
    const id = `bkp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const snapshotState = this.getState();
    snapshotState.backups = [];
    snapshotState.connectedUsers = [];
    const serialized = JSON.stringify(snapshotState);
    const checksum = crypto.createHash("sha256").update(serialized).digest("hex").slice(0, 12);
    const totalDocs = this.state.mongoShards.reduce((acc, s) => acc + s.documentCount, 0);

    const snapshot: CloudBackupSnapshot = {
      id,
      createdAt: new Date().toISOString(),
      label: label || `Cloud Snapshot (Chapter ${this.state.chapters.length})`,
      trigger,
      chaptersCount: this.state.chapters.length,
      charactersCount: this.state.characters.length,
      totalDocuments: totalDocs,
      sizeKb: Math.max(4, Math.round(Buffer.byteLength(serialized, "utf8") / 1024)),
      checksum,
    };

    this.backupPayloads.set(id, serialized);
    this.state.backups.unshift(snapshot);
    this.state.backups = this.state.backups.slice(0, 15);

    this.pushStream(
      "backup:events",
      "orchestrator",
      "orchestrator",
      `Cloud Storage saved ${trigger} snapshot ${snapshot.id} (${snapshot.sizeKb} KB, sha256:${checksum}).`
    );
    this.syncAll();
    return snapshot;
  }

  restoreBackup(snapshotId: string): boolean {
    const serialized = this.backupPayloads.get(snapshotId);
    if (!serialized) return false;
    const restored = JSON.parse(serialized) as SystemState;
    const currentBackups = this.state.backups;
    const currentUsers = this.state.connectedUsers;

    this.state = {
      ...restored,
      backups: currentBackups,
      connectedUsers: currentUsers,
    };
    this.pushStream(
      "backup:events",
      "orchestrator",
      "orchestrator",
      `Restored cluster state from Cloud Storage snapshot ${snapshotId}.`
    );
    this.syncAll();
    return true;
  }

  resetStory(title: string, genre: string, premise: string) {
    this.state.storyTitle = title.trim() || "Untitled Distributed Chronicle";
    this.state.storyGenre = genre.trim() || "Speculative Fiction";
    this.state.worldPremise = premise.trim() || "A shared narrative evolving across autonomous cloud agents.";
    this.state.worldFacts = [this.state.worldPremise];
    this.state.characters = [];
    this.state.chapters = [];
    this.state.conflicts = [];
    this.state.version = 1;
    for (const s of this.state.mongoShards) {
      s.documentCount = 0;
    }
    this.pushStream("story:events", "orchestrator", "orchestrator", `Initialized new story "${this.state.storyTitle}".`);
    this.syncAll();
  }

  private pushStream(
    stream: string,
    producerPodId: string,
    agentRole: AgentRole | "orchestrator",
    summary: string
  ) {
    this.state.redisStreams.unshift({
      id: `${Date.now()}-${Math.floor(Math.random() * 999)}`,
      stream,
      producerPodId,
      agentRole,
      summary,
      timestamp: new Date().toISOString(),
      acked: true,
    });
    this.state.redisStreams = this.state.redisStreams.slice(0, 30);
  }

  private selectHealthyPod(role: AgentRole): AgentPod {
    const service = this.state.services.find((s) => s.role === role);
    if (!service) throw new Error(`Agent service ${role} not found.`);
    const healthy = service.pods.filter((p) => p.status !== "offline");
    if (healthy.length === 0) {
      throw new Error(`All pods for ${service.name} are offline. Scale up or recover a replica.`);
    }
    const cursor = this.roundRobinCounters.get(role) ?? 0;
    const chosen = healthy[cursor % healthy.length];
    this.roundRobinCounters.set(role, cursor + 1);
    return chosen;
  }

  private acquireLease(key: string, podId: string, ttlMs = 15000): RedisLease {
    const redisPrimary = this.state.redisNodes.find((n) => n.role === "primary" && n.status === "healthy");
    if (!redisPrimary) {
      throw new Error("Redis Primary is unavailable — unable to acquire distributed lease.");
    }
    redisPrimary.opsPerSec += 45;
    const lease: RedisLease = {
      key,
      holderPodId: podId,
      ttlMs,
      acquiredAt: new Date().toISOString(),
    };
    this.state.redisLeases = [...this.state.redisLeases.filter((l) => l.key !== key), lease];
    return lease;
  }

  private releaseLease(key: string) {
    this.state.redisLeases = this.state.redisLeases.filter((l) => l.key !== key);
  }

  private recordMetricSample() {
    const allPods = this.state.services.flatMap((s) => s.pods);
    const activePods = allPods.filter((p) => p.status !== "offline");
    const cpuAvgPct =
      activePods.length > 0
        ? Math.round(activePods.reduce((acc, p) => acc + p.cpuPct, 0) / activePods.length)
        : 0;
    const avgLatencyMs =
      this.recentLatencies.length > 0
        ? Math.round(this.recentLatencies.reduce((a, b) => a + b, 0) / this.recentLatencies.length)
        : 0;
    const redisPrimary = this.state.redisNodes.find((n) => n.role === "primary" && n.status === "healthy");

    this.state.metricsHistory.push({
      timestamp: new Date().toISOString(),
      throughputRpm: Number((this.completedTaskCount * 1.4 + this.state.orchestratorQueueDepth * 0.8).toFixed(1)),
      avgLatencyMs,
      activePods: activePods.length,
      cpuAvgPct,
      redisOpsPerSec: redisPrimary ? redisPrimary.opsPerSec : 0,
    });
    this.state.metricsHistory = this.state.metricsHistory.slice(-20);
  }

  async executeStoryRound(prompt: string, userAuthor: string, clientId?: string): Promise<StoryChapter> {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      throw new Error("Please provide a story direction prompt for the agents.");
    }

    if (clientId) {
      this.updateUserAction(clientId, `Submitted round: "${cleanPrompt.slice(0, 36)}"`);
    }

    const taskId = `task-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const startedAt = Date.now();
    const task: OrchestratorTask = {
      id: taskId,
      prompt: cleanPrompt,
      userAuthor: userAuthor || "Collaborator",
      status: "running",
      currentStage: "Acquiring Redis leases & scheduling pods",
      assignedPods: [],
      startedAt: new Date().toISOString(),
    };

    this.state.orchestratorQueueDepth += 1;
    this.state.activeTasks.unshift(task);
    this.state.activeTasks = this.state.activeTasks.slice(0, 8);

    // Dynamic Horizontal Pod Autoscaling (HPA) when concurrent queue rises
    if (this.state.hpaEnabled && this.state.orchestratorQueueDepth >= 2) {
      for (const svc of this.state.services) {
        if (svc.targetReplicas < 5) {
          this.scaleService(svc.role, svc.targetReplicas + 1);
        }
      }
    }

    this.syncAll();

    let plotPod: AgentPod | undefined;
    let charPod: AgentPod | undefined;
    let worldPod: AgentPod | undefined;
    let compPod: AgentPod | undefined;

    try {
      plotPod = this.selectHealthyPod("plot");
      charPod = this.selectHealthyPod("character");
      worldPod = this.selectHealthyPod("world");
      compPod = this.selectHealthyPod("composition");

      task.assignedPods = [plotPod.id, charPod.id, worldPod.id, compPod.id];

      // Acquire Redis distributed leases
      this.acquireLease(`lease:plot:${taskId}`, plotPod.id);
      this.acquireLease(`lease:character:${taskId}`, charPod.id);
      this.acquireLease(`lease:world:${taskId}`, worldPod.id);

      for (const p of [plotPod, charPod, worldPod]) {
        p.status = "busy";
        p.cpuPct = Math.min(92, p.cpuPct + 38);
      }

      this.broadcast({
        type: "round:progress",
        payload: { taskId, stage: "Plot, Character & World pods generating proposals" },
      });
      this.syncAll();

      // Snapshot context at start of round
      const snapChapters = [...this.state.chapters];
      const snapCharacters = [...this.state.characters];
      const snapFacts = [...this.state.worldFacts];

      const runtimeModelConfig = this.getRuntimeModelConfig();

      const [plotRes, charRes, worldRes] = await Promise.all([
        runSpecializedAgent(
          runtimeModelConfig,
          "plot",
          this.state.storyTitle,
          this.state.worldPremise,
          snapFacts,
          snapCharacters,
          snapChapters,
          cleanPrompt
        ),
        runSpecializedAgent(
          runtimeModelConfig,
          "character",
          this.state.storyTitle,
          this.state.worldPremise,
          snapFacts,
          snapCharacters,
          snapChapters,
          cleanPrompt
        ),
        runSpecializedAgent(
          runtimeModelConfig,
          "world",
          this.state.storyTitle,
          this.state.worldPremise,
          snapFacts,
          snapCharacters,
          snapChapters,
          cleanPrompt
        ),
      ]);

      for (const p of [plotPod, charPod, worldPod]) {
        p.status = "healthy";
        p.cpuPct = Math.max(15, p.cpuPct - 35);
        p.requestsHandled += 1;
        p.lastHeartbeat = new Date().toISOString();
      }

      this.pushStream("story:events", plotPod.id, "plot", `Proposed plot beat (${plotRes.durationMs}ms)`);
      this.pushStream("story:events", charPod.id, "character", `Proposed character beat (${charRes.durationMs}ms)`);
      this.pushStream("story:events", worldPod.id, "world", `Proposed world details (${worldRes.durationMs}ms)`);

      this.releaseLease(`lease:plot:${taskId}`);
      this.releaseLease(`lease:character:${taskId}`);
      this.releaseLease(`lease:world:${taskId}`);

      // Composition phase
      task.currentStage = "Composition Agent reconciling proposals";
      this.acquireLease("lease:story:commit", compPod.id);
      compPod.status = "busy";
      compPod.cpuPct = Math.min(95, compPod.cpuPct + 42);
      this.broadcast({
        type: "round:progress",
        payload: { taskId, stage: "Composition Agent synthesizing narrative", agentRole: "composition", podId: compPod.id },
      });
      this.syncAll();

      const nextChapterNumber = this.state.chapters.length + 1;
      const compRes = await runCompositionAgent(
        runtimeModelConfig,
        this.state.storyTitle,
        this.state.worldPremise,
        nextChapterNumber,
        cleanPrompt,
        plotRes.proposal,
        charRes.proposal,
        worldRes.proposal,
        this.state.capMode
      );

      compPod.status = "healthy";
      compPod.cpuPct = Math.max(15, compPod.cpuPct - 38);
      compPod.requestsHandled += 1;
      compPod.lastHeartbeat = new Date().toISOString();

      // Determine target MongoDB shard & verify CAP theorem consistency guarantees
      const chapterId = `chap-${Date.now()}-${nextChapterNumber}`;
      const targetShardId = pickShardForKey(chapterId);
      const shard = this.state.mongoShards.find((s) => s.id === targetShardId)!;
      const healthyReplicas = shard.replicas.filter((r) => r.status === "healthy").length;
      const hasPrimary = shard.replicas.some((r) => r.role === "primary" && r.status === "healthy");
      const quorumAchieved = !shard.partitioned && hasPrimary && healthyReplicas >= 2;

      if (this.state.capMode === "CP" && !quorumAchieved) {
        const reason = `${shard.name} lacks majority write quorum (${healthyReplicas}/3 healthy, partitioned=${shard.partitioned}). Strong consistency (CP) aborted commit to prevent split-brain.`;
        this.state.conflicts.unshift({
          id: `conf-${Date.now()}`,
          timestamp: new Date().toISOString(),
          capMode: "CP",
          shardId: shard.id,
          description: reason,
          resolutionStrategy: "Write rejected (w:majority unavailable)",
          resolvedByPodId: compPod.id,
          status: "blocked_quorum",
        });
        throw new Error(reason);
      }

      let conflictNote = compRes.conflictResolutionNote;
      if (this.state.capMode === "AP" && !quorumAchieved) {
        const apNote = `Committed to ${shard.name} with w:1 despite degraded quorum (${healthyReplicas}/3 healthy); queued async anti-entropy sync.`;
        conflictNote = `${compRes.conflictResolutionNote} ${apNote}`;
        this.state.conflicts.unshift({
          id: `conf-${Date.now()}`,
          timestamp: new Date().toISOString(),
          capMode: "AP",
          shardId: shard.id,
          description: `Concurrent write during ${shard.name} partition/degradation.`,
          resolutionStrategy: "Accepted under AP mode (w:1) + async reconciliation",
          resolvedByPodId: compPod.id,
          status: "resolved",
        });
      }

      // Persist new character / world fact if introduced
      if (charRes.newCharacter) {
        const charShardId = pickShardForKey(charRes.newCharacter.name);
        this.state.characters.push({
          id: `char-${Date.now()}`,
          name: charRes.newCharacter.name,
          role: charRes.newCharacter.role,
          traits: charRes.newCharacter.traits,
          arc: charRes.newCharacter.arc,
          shardId: charShardId,
        });
        const charShard = this.state.mongoShards.find((s) => s.id === charShardId);
        if (charShard) charShard.documentCount += 1;
      }

      if (worldRes.newWorldFact && !this.state.worldFacts.includes(worldRes.newWorldFact)) {
        this.state.worldFacts.push(worldRes.newWorldFact);
      }

      this.state.version += 1;
      const trace: AgentTraceStep[] = [
        { agentRole: "plot", podId: plotPod.id, node: plotPod.node, durationMs: plotRes.durationMs, proposal: plotRes.proposal },
        { agentRole: "character", podId: charPod.id, node: charPod.node, durationMs: charRes.durationMs, proposal: charRes.proposal },
        { agentRole: "world", podId: worldPod.id, node: worldPod.node, durationMs: worldRes.durationMs, proposal: worldRes.proposal },
        { agentRole: "composition", podId: compPod.id, node: compPod.node, durationMs: compRes.durationMs, proposal: conflictNote },
      ];

      const chapter: StoryChapter = {
        id: chapterId,
        chapterNumber: nextChapterNumber,
        title: compRes.title,
        prompt: cleanPrompt,
        userAuthor: userAuthor || "Collaborator",
        narrativeText: compRes.narrativeText,
        agentTrace: trace,
        version: this.state.version,
        shardId: targetShardId,
        consistencyMode: this.state.capMode,
        quorumAchieved,
        conflictResolved: conflictNote,
        createdAt: new Date().toISOString(),
      };

      this.state.chapters.push(chapter);
      shard.documentCount += 1;

      const totalMs = Date.now() - startedAt;
      task.status = "completed";
      task.currentStage = `Committed Chapter ${nextChapterNumber} (v${this.state.version})`;
      task.durationMs = totalMs;

      this.completedTaskCount += 1;
      this.recentLatencies = [...this.recentLatencies.slice(-9), totalMs];
      this.pushStream(
        "story:events",
        compPod.id,
        "composition",
        `Committed Chapter ${nextChapterNumber} "${chapter.title}" to ${shard.name} (${totalMs}ms).`
      );

      // Automated Cloud Storage safety-net backup every 3rd chapter
      if (this.state.chapters.length % 3 === 0) {
        this.createBackup(`Auto-Checkpoint (Chapter ${this.state.chapters.length})`, "scheduled");
      }

      this.recordMetricSample();
      this.syncAll();
      return chapter;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Agent round failed";
      task.status = "failed";
      task.currentStage = "Aborted";
      task.error = message;
      task.durationMs = Date.now() - startedAt;

      for (const p of [plotPod, charPod, worldPod, compPod]) {
        if (p && p.status === "busy") {
          p.status = "healthy";
          p.cpuPct = 16;
        }
      }

      this.broadcast({ type: "round:error", payload: { taskId, message } });
      this.syncAll();
      throw err;
    } finally {
      this.releaseLease(`lease:plot:${taskId}`);
      this.releaseLease(`lease:character:${taskId}`);
      this.releaseLease(`lease:world:${taskId}`);
      this.releaseLease("lease:story:commit");
      this.state.orchestratorQueueDepth = Math.max(0, this.state.orchestratorQueueDepth - 1);
      this.syncAll();
    }
  }
}
