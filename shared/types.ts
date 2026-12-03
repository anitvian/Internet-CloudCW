export type CapMode = 'CP' | 'AP';

export type AgentRole = 'plot' | 'character' | 'world' | 'composition';

export type PodStatus = 'healthy' | 'busy' | 'degraded' | 'offline';

export interface AgentPod {
  id: string;
  role: AgentRole;
  replicaIndex: number;
  node: 'k8s-node-01' | 'k8s-node-02' | 'k8s-node-03';
  status: PodStatus;
  cpuPct: number;
  memoryMb: number;
  requestsHandled: number;
  lastHeartbeat: string;
}

export interface AgentService {
  role: AgentRole;
  name: string;
  description: string;
  targetReplicas: number;
  pods: AgentPod[];
}

export interface RedisNode {
  id: string;
  role: 'primary' | 'replica';
  status: 'healthy' | 'restarting' | 'offline';
  replicationLagMs: number;
  opsPerSec: number;
}

export interface RedisLease {
  key: string;
  holderPodId: string;
  ttlMs: number;
  acquiredAt: string;
}

export interface RedisStreamEntry {
  id: string;
  stream: string;
  producerPodId: string;
  agentRole: AgentRole | 'orchestrator';
  summary: string;
  timestamp: string;
  acked: boolean;
}

export interface ShardReplica {
  id: string;
  role: 'primary' | 'secondary';
  status: 'healthy' | 'offline' | 'recovering';
  lagMs: number;
}

export interface MongoShard {
  id: 'shard-1' | 'shard-2' | 'shard-3';
  name: string;
  keyRange: string;
  partitioned: boolean;
  replicas: ShardReplica[];
  documentCount: number;
  writeConcern: 'majority' | 'w1';
}

export interface StoryCharacter {
  id: string;
  name: string;
  role: string;
  traits: string;
  arc: string;
  shardId: 'shard-1' | 'shard-2' | 'shard-3';
}

export interface AgentTraceStep {
  agentRole: AgentRole;
  podId: string;
  node: string;
  durationMs: number;
  proposal: string;
}

export interface StoryChapter {
  id: string;
  chapterNumber: number;
  title: string;
  prompt: string;
  userAuthor: string;
  narrativeText: string;
  agentTrace: AgentTraceStep[];
  version: number;
  shardId: 'shard-1' | 'shard-2' | 'shard-3';
  consistencyMode: CapMode;
  quorumAchieved: boolean;
  conflictResolved?: string;
  createdAt: string;
}

export interface ConflictRecord {
  id: string;
  timestamp: string;
  capMode: CapMode;
  shardId: string;
  description: string;
  resolutionStrategy: string;
  resolvedByPodId: string;
  status: 'resolved' | 'blocked_quorum';
}

export interface CloudBackupSnapshot {
  id: string;
  createdAt: string;
  label: string;
  trigger: 'manual' | 'scheduled';
  chaptersCount: number;
  charactersCount: number;
  totalDocuments: number;
  sizeKb: number;
  checksum: string;
}

export interface OrchestratorTask {
  id: string;
  prompt: string;
  userAuthor: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  currentStage: string;
  assignedPods: string[];
  startedAt: string;
  durationMs?: number;
  error?: string;
}

export interface ConnectedUser {
  id: string;
  displayName: string;
  connectedAt: string;
  lastAction: string;
}

export interface MetricSample {
  timestamp: string;
  throughputRpm: number;
  avgLatencyMs: number;
  activePods: number;
  cpuAvgPct: number;
  redisOpsPerSec: number;
}

export type ModelDialect = 'ollama' | 'openai';

export interface ModelEndpointConfig {
  baseUrl: string;
  modelName: string;
  dialect: ModelDialect;
  temperature: number;
  timeoutMs: number;
  hasAuthToken: boolean;
  lastTestStatus: 'untested' | 'connected' | 'error';
  lastTestMessage: string;
  lastTestLatencyMs?: number;
}

export interface SystemState {
  storyTitle: string;
  storyGenre: string;
  worldPremise: string;
  worldFacts: string[];
  version: number;
  capMode: CapMode;
  hpaEnabled: boolean;
  orchestratorQueueDepth: number;
  modelConfig: ModelEndpointConfig;
  activeTasks: OrchestratorTask[];
  services: AgentService[];
  redisNodes: RedisNode[];
  redisLeases: RedisLease[];
  redisStreams: RedisStreamEntry[];
  mongoShards: MongoShard[];
  characters: StoryCharacter[];
  chapters: StoryChapter[];
  conflicts: ConflictRecord[];
  backups: CloudBackupSnapshot[];
  connectedUsers: ConnectedUser[];
  metricsHistory: MetricSample[];
}

export type ServerEvent =
  | { type: 'state:init'; payload: SystemState; clientId: string }
  | { type: 'state:sync'; payload: SystemState }
  | { type: 'round:progress'; payload: { taskId: string; stage: string; agentRole?: AgentRole; podId?: string } }
  | { type: 'round:error'; payload: { taskId: string; message: string } };
