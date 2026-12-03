# Internet-CloudCW — Distributed Multi-Agent Storytelling Cloud

A private cloud simulation and distributed multi-agent storytelling application implementing the CO4219/CO7219 architecture:

- **User API & Real-Time Sync**: Express REST API + WebSocket server (`/ws`) keeping concurrent collaborators and newly joining users synchronised with the latest narrative state.
- **Kubernetes Cluster & Agentic Orchestrator**: Schedules story generation across 4 containerised agent services (**Plot Agent**, **Character Agent**, **World Agent**, **Composition Agent**), each defaulting to **3 replicas** with dynamic scaling (1–8 replicas), HPA auto-scaling under concurrent load, and pod fault injection.
- **Main Redis (Primary + Replicas)**: Manages shared story state, Redis Streams, distributed leases, and primary failover.
- **MongoDB Sharded Cluster (3 Shards × Primary + 2 Replicas)**: Partitioned story & character storage supporting majority writes (`w:majority`), replica failover, network partition injection, and live **CAP Theorem** toggles (`CP` Strong Consistency vs `AP` Eventual Consistency).
- **Cloud Storage**: Regular automated checkpoint backups (every 3 committed chapters) and manual snapshot restore.
- **TinyLlama Inference Adapter**: Connects to an external TinyLlama / Ollama (`/api/chat`) or OpenAI-compatible (`/v1/chat/completions`) HTTP endpoint (e.g., hosted on Google Cloud Compute Engine / Cloud Run / GKE) with strict JSON validation.

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`, configure your external TinyLlama endpoint URL under **Model Endpoint** in Story Studio, test the connection, and run collaborative story rounds.