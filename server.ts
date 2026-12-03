import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { CloudStoryEngine } from "./server/cloudEngine";
import type { AgentRole, CapMode, ModelDialect, ServerEvent } from "./shared/types";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });
  const engine = new CloudStoryEngine();

  const clients = new Map<WebSocket, string>();
  let userSeq = 1;

  engine.subscribe((event: ServerEvent) => {
    const payload = JSON.stringify(event);
    for (const [ws] of clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  });

  wss.on("connection", (ws, req) => {
    const url = new URL(req.url || "/ws", `http://${req.headers.host || "localhost"}`);
    const requestedName = url.searchParams.get("name")?.trim();
    const clientId = `usr-${Date.now().toString(36)}-${userSeq}`;
    const displayName = requestedName || `Collaborator-${userSeq}`;
    userSeq += 1;

    clients.set(ws, clientId);
    engine.registerUser({
      id: clientId,
      displayName,
      connectedAt: new Date().toISOString(),
      lastAction: "Joined session (received latest state)",
    });

    const initMsg: ServerEvent = {
      type: "state:init",
      payload: engine.getState(),
      clientId,
    };
    ws.send(JSON.stringify(initMsg));

    ws.on("close", () => {
      clients.delete(ws);
      engine.unregisterUser(clientId);
    });
  });

  // REST API Endpoints
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, port: PORT, version: engine.getState().version });
  });

  app.get("/api/state", (_req, res) => {
    res.json(engine.getState());
  });

  app.post("/api/model/config", async (req, res) => {
    try {
      const body = req.body as {
        baseUrl?: string;
        modelName?: string;
        dialect?: ModelDialect;
        temperature?: number;
        authToken?: string;
        clearAuthToken?: boolean;
      };
      await engine.setModelConfig(body);
      res.json({ state: engine.getState() });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid TinyLlama endpoint configuration";
      res.status(400).json({ error: message });
    }
  });

  app.post("/api/model/test", async (req, res) => {
    try {
      const body = req.body as {
        baseUrl?: string;
        modelName?: string;
        dialect?: ModelDialect;
        authToken?: string;
      };
      const result = await engine.testModelConfig(body);
      res.json({ result, state: engine.getState() });
    } catch (err) {
      const message = err instanceof Error ? err.message : "TinyLlama connection test failed";
      res.status(400).json({ error: message, state: engine.getState() });
    }
  });

  app.post("/api/story/round", async (req, res) => {
    try {
      const { prompt, userAuthor, clientId } = req.body as {
        prompt?: string;
        userAuthor?: string;
        clientId?: string;
      };
      const chapter = await engine.executeStoryRound(
        prompt || "",
        userAuthor || "Collaborator",
        clientId
      );
      res.json({ chapter, state: engine.getState() });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to execute agent round";
      res.status(409).json({ error: message });
    }
  });

  app.post("/api/story/concurrent-test", async (req, res) => {
    try {
      const { prompts } = req.body as { prompts?: string[] };
      const list =
        prompts && prompts.length >= 2
          ? prompts.slice(0, 2)
          : [
              "Soren breaches the archive vault seal while solar interference peaks.",
              "Vesper-9 decodes the forty-year-old distress beacon inside the core.",
            ];
      const results = await Promise.allSettled([
        engine.executeStoryRound(list[0], "Concurrent User A"),
        engine.executeStoryRound(list[1], "Concurrent User B"),
      ]);
      res.json({
        results: results.map((r) =>
          r.status === "fulfilled"
            ? { ok: true, chapterNumber: r.value.chapterNumber, title: r.value.title }
            : { ok: false, error: r.reason instanceof Error ? r.reason.message : "Failed" }
        ),
        state: engine.getState(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Concurrent load test failed" });
    }
  });

  app.post("/api/story/reset", (req, res) => {
    const { title, genre, premise } = req.body as { title?: string; genre?: string; premise?: string };
    engine.resetStory(title || "", genre || "", premise || "");
    res.json({ state: engine.getState() });
  });

  app.post("/api/cluster/scale", (req, res) => {
    const { role, targetReplicas } = req.body as { role?: AgentRole; targetReplicas?: number };
    if (!role || typeof targetReplicas !== "number") {
      return res.status(400).json({ error: "role and targetReplicas are required" });
    }
    engine.scaleService(role, targetReplicas);
    res.json({ state: engine.getState() });
  });

  app.post("/api/cluster/hpa", (req, res) => {
    const { enabled } = req.body as { enabled?: boolean };
    engine.setHpaEnabled(Boolean(enabled));
    res.json({ state: engine.getState() });
  });

  app.post("/api/cluster/pod-toggle", (req, res) => {
    const { podId } = req.body as { podId?: string };
    if (!podId) return res.status(400).json({ error: "podId is required" });
    engine.togglePodCrash(podId);
    res.json({ state: engine.getState() });
  });

  app.post("/api/cluster/cap-mode", (req, res) => {
    const { mode } = req.body as { mode?: CapMode };
    if (mode !== "CP" && mode !== "AP") {
      return res.status(400).json({ error: "mode must be 'CP' or 'AP'" });
    }
    engine.setCapMode(mode);
    res.json({ state: engine.getState() });
  });

  app.post("/api/redis/failover", (_req, res) => {
    engine.failoverRedisPrimary();
    res.json({ state: engine.getState() });
  });

  app.post("/api/mongo/partition", (req, res) => {
    const { shardId } = req.body as { shardId?: "shard-1" | "shard-2" | "shard-3" };
    if (!shardId) return res.status(400).json({ error: "shardId is required" });
    engine.toggleShardPartition(shardId);
    res.json({ state: engine.getState() });
  });

  app.post("/api/mongo/replica-toggle", (req, res) => {
    const { shardId, replicaId } = req.body as {
      shardId?: "shard-1" | "shard-2" | "shard-3";
      replicaId?: string;
    };
    if (!shardId || !replicaId) return res.status(400).json({ error: "shardId and replicaId required" });
    engine.failoverShardReplica(shardId, replicaId);
    res.json({ state: engine.getState() });
  });

  app.post("/api/storage/backup", (req, res) => {
    const { label } = req.body as { label?: string };
    const snapshot = engine.createBackup(label, "manual");
    res.json({ snapshot, state: engine.getState() });
  });

  app.post("/api/storage/restore", (req, res) => {
    const { snapshotId } = req.body as { snapshotId?: string };
    if (!snapshotId) return res.status(400).json({ error: "snapshotId is required" });
    const ok = engine.restoreBackup(snapshotId);
    if (!ok) return res.status(404).json({ error: "Snapshot not found" });
    res.json({ state: engine.getState() });
  });

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
