import dns from "node:dns/promises";
import net from "node:net";
import type {
  AgentRole,
  ModelDialect,
  StoryChapter,
  StoryCharacter,
} from "../shared/types";

export interface TinyLlamaRuntimeConfig {
  baseUrl: string;
  modelName: string;
  dialect: ModelDialect;
  temperature: number;
  timeoutMs: number;
  authToken?: string;
}

export interface AgentProposalResult {
  proposal: string;
  durationMs: number;
  newCharacter?: {
    name: string;
    role: string;
    traits: string;
    arc: string;
  };
  newWorldFact?: string;
}

export interface CompositionResult {
  title: string;
  narrativeText: string;
  conflictResolutionNote: string;
  durationMs: number;
}

function isBlockedIpAddress(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    return isBlockedIpAddress(normalized.slice(7));
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("fe80:") || normalized.startsWith("fc") || normalized.startsWith("fd")) {
      return true;
    }
    return false;
  }

  return true;
}

export async function validateExternalEndpointUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("TinyLlama endpoint URL is not configured. Open Model Endpoint Settings to set an external URL.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid TinyLlama endpoint URL format. Include http:// or https://.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("TinyLlama endpoint URL must use http:// or https://.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Embedded URL credentials are not allowed; use the optional Bearer token field instead.");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error(
      "Loopback and private .local/.internal hostnames are blocked. Expose your TinyLlama server via a public URL or HTTPS tunnel (e.g. Cloudflare Tunnel or ngrok)."
    );
  }

  if (net.isIP(hostname)) {
    if (isBlockedIpAddress(hostname)) {
      throw new Error(
        "Private, loopback, and link-local IP addresses are blocked. Use a public IP or HTTPS tunnel URL."
      );
    }
  } else {
    let resolved: Array<{ address: string }>;
    try {
      resolved = await dns.lookup(hostname, { all: true });
    } catch {
      throw new Error(`Could not resolve TinyLlama host "${hostname}". Check the URL and network availability.`);
    }
    if (!resolved.length || resolved.some((entry) => isBlockedIpAddress(entry.address))) {
      throw new Error(
        `Resolved address for "${hostname}" points to a restricted private or loopback network.`
      );
    }
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${cleanPath}`;
}

export async function testTinyLlamaConnection(
  config: TinyLlamaRuntimeConfig
): Promise<{ ok: boolean; latencyMs: number; message: string; availableModels: string[] }> {
  const baseUrl = await validateExternalEndpointUrl(config.baseUrl);
  const probePath = config.dialect === "ollama" ? "/api/tags" : "/v1/models";
  const targetUrl = `${baseUrl}${probePath}`;
  const start = Date.now();

  const headers: Record<string, string> = {};
  if (config.authToken?.trim()) {
    headers["Authorization"] = `Bearer ${config.authToken.trim()}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(config.timeoutMs || 15000, 15000));

  try {
    const res = await fetch(targetUrl, {
      method: "GET",
      headers,
      redirect: "error",
      signal: controller.signal,
    });
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      const errText = (await res.text().catch(() => "")).slice(0, 200);
      throw new Error(`HTTP ${res.status} from ${probePath}: ${errText || res.statusText}`);
    }

    const payload = (await res.json()) as {
      models?: Array<{ name?: string }>;
      data?: Array<{ id?: string }>;
    };

    const availableModels =
      config.dialect === "ollama"
        ? (payload.models ?? []).map((m) => m.name || "").filter(Boolean)
        : (payload.data ?? []).map((m) => m.id || "").filter(Boolean);

    const hasConfiguredModel =
      availableModels.length === 0 ||
      availableModels.some((m) => m === config.modelName || m.startsWith(`${config.modelName}:`));

    const message = hasConfiguredModel
      ? `Connected (${latencyMs}ms). Model "${config.modelName}" ready.`
      : `Connected (${latencyMs}ms), but "${config.modelName}" was not listed (found: ${availableModels.slice(0, 4).join(", ")}).`;

    return {
      ok: true,
      latencyMs,
      message,
      availableModels,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Connection timed out probing ${targetUrl}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callTinyLlamaStrictJson(
  config: TinyLlamaRuntimeConfig,
  agentLabel: string,
  systemPrompt: string,
  userPrompt: string
): Promise<{ json: Record<string, unknown>; durationMs: number }> {
  const baseUrl = await validateExternalEndpointUrl(config.baseUrl);
  const start = Date.now();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.authToken?.trim()) {
    headers["Authorization"] = `Bearer ${config.authToken.trim()}`;
  }

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];

  const endpoint = config.dialect === "ollama" ? `${baseUrl}/api/chat` : `${baseUrl}/v1/chat/completions`;
  const body =
    config.dialect === "ollama"
      ? {
          model: config.modelName || "tinyllama",
          messages,
          stream: false,
          format: "json",
          options: {
            temperature: config.temperature ?? 0.1,
          },
        }
      : {
          model: config.modelName || "tinyllama",
          messages,
          stream: false,
          temperature: config.temperature ?? 0.1,
          response_format: { type: "json_object" },
        };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs || 45000);

  let rawResponseText = "";
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      redirect: "error",
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = (await res.text().catch(() => "")).slice(0, 240);
      throw new Error(`${agentLabel} HTTP ${res.status} from TinyLlama endpoint: ${errBody || res.statusText}`);
    }

    const data = (await res.json()) as {
      message?: { content?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };

    rawResponseText =
      config.dialect === "ollama"
        ? data.message?.content ?? ""
        : data.choices?.[0]?.message?.content ?? "";
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`${agentLabel} timed out waiting for TinyLlama (${config.timeoutMs}ms).`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const trimmed = rawResponseText.trim();
  if (!trimmed) {
    throw new Error(`${agentLabel} received an empty response from TinyLlama (strict JSON required).`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(
      `${agentLabel} returned malformed non-JSON output under Strict JSON mode. Raw snippet: "${trimmed.slice(0, 160)}"`
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${agentLabel} returned JSON that is not an object.`);
  }

  return {
    json: parsed as Record<string, unknown>,
    durationMs: Date.now() - start,
  };
}

function buildStoryContext(
  storyTitle: string,
  worldPremise: string,
  worldFacts: string[],
  characters: StoryCharacter[],
  chapters: StoryChapter[],
  userPrompt: string
): string {
  const recentChapters = chapters
    .slice(-2)
    .map((c) => `Chapter ${c.chapterNumber} (${c.title}): ${c.narrativeText}`)
    .join("\n\n");

  const charSummary = characters
    .slice(0, 6)
    .map((c) => `- ${c.name} (${c.role}): ${c.traits}`)
    .join("\n");

  const factsSummary = worldFacts.slice(-5).map((f) => `- ${f}`).join("\n");

  return [
    `Story Title: ${storyTitle}`,
    `Premise: ${worldPremise}`,
    `World Facts:\n${factsSummary}`,
    `Characters:\n${charSummary || "None yet"}`,
    recentChapters ? `Recent Chapters:\n${recentChapters}` : "No prior chapters yet.",
    `User Direction:\n"${userPrompt}"`,
  ].join("\n\n");
}

export async function runSpecializedAgent(
  config: TinyLlamaRuntimeConfig,
  role: Exclude<AgentRole, "composition">,
  storyTitle: string,
  worldPremise: string,
  worldFacts: string[],
  characters: StoryCharacter[],
  chapters: StoryChapter[],
  userPrompt: string
): Promise<AgentProposalResult> {
  const context = buildStoryContext(
    storyTitle,
    worldPremise,
    worldFacts,
    characters,
    chapters,
    userPrompt
  );

  if (role === "plot") {
    const { json, durationMs } = await callTinyLlamaStrictJson(
      config,
      "Plot Agent",
      'You are the Plot Agent in a multi-agent storytelling cluster. Return ONLY a valid JSON object with one string key: {"proposal": "<3-4 sentence plot beat advancing conflict and pacing>"}. Do not output markdown fences or extra prose.',
      context
    );
    if (typeof json.proposal !== "string" || !json.proposal.trim()) {
      throw new Error('Plot Agent JSON is missing required non-empty string field "proposal".');
    }
    return { proposal: json.proposal.trim(), durationMs };
  }

  if (role === "character") {
    const { json, durationMs } = await callTinyLlamaStrictJson(
      config,
      "Character Agent",
      'You are the Character Agent in a multi-agent storytelling cluster. Return ONLY a valid JSON object with keys: {"proposal": "<3-4 sentence character dialogue & motivation beat>", "introduceCharacter": false, "newCharacterName": "", "newCharacterRole": "", "newCharacterTraits": "", "newCharacterArc": ""}. Set introduceCharacter to true only if adding a new character. Do not output markdown fences or extra prose.',
      context
    );
    if (typeof json.proposal !== "string" || !json.proposal.trim()) {
      throw new Error('Character Agent JSON is missing required non-empty string field "proposal".');
    }
    const introduce = json.introduceCharacter === true;
    const newName = typeof json.newCharacterName === "string" ? json.newCharacterName.trim() : "";
    if (introduce && !newName) {
      throw new Error('Character Agent set introduceCharacter=true without providing "newCharacterName".');
    }
    return {
      proposal: json.proposal.trim(),
      durationMs,
      newCharacter:
        introduce && newName
          ? {
              name: newName,
              role:
                typeof json.newCharacterRole === "string" && json.newCharacterRole.trim()
                  ? json.newCharacterRole.trim()
                  : "Supporting Figure",
              traits:
                typeof json.newCharacterTraits === "string" && json.newCharacterTraits.trim()
                  ? json.newCharacterTraits.trim()
                  : "Observant, guarded",
              arc:
                typeof json.newCharacterArc === "string" && json.newCharacterArc.trim()
                  ? json.newCharacterArc.trim()
                  : "Tests the crew's resolve",
            }
          : undefined,
    };
  }

  // role === "world"
  const { json, durationMs } = await callTinyLlamaStrictJson(
    config,
    "World Agent",
    'You are the World Agent in a multi-agent storytelling cluster. Return ONLY a valid JSON object with keys: {"proposal": "<3-4 sentence setting and sensory detail>", "newWorldFact": "<optional single sentence world fact or empty string>"}. Do not output markdown fences or extra prose.',
    context
  );
  if (typeof json.proposal !== "string" || !json.proposal.trim()) {
    throw new Error('World Agent JSON is missing required non-empty string field "proposal".');
  }
  const fact = typeof json.newWorldFact === "string" ? json.newWorldFact.trim() : "";
  return {
    proposal: json.proposal.trim(),
    durationMs,
    newWorldFact: fact || undefined,
  };
}

export async function runCompositionAgent(
  config: TinyLlamaRuntimeConfig,
  storyTitle: string,
  worldPremise: string,
  nextChapterNumber: number,
  userPrompt: string,
  plotProposal: string,
  characterProposal: string,
  worldProposal: string,
  capMode: "CP" | "AP"
): Promise<CompositionResult> {
  const prompt = [
    `Story: ${storyTitle} (${worldPremise})`,
    `Chapter Number: ${nextChapterNumber}`,
    `Consistency Mode: ${capMode === "CP" ? "Strong Consistency" : "Eventual Consistency"}`,
    `User Direction: "${userPrompt}"`,
    `Plot Agent Proposal: ${plotProposal}`,
    `Character Agent Proposal: ${characterProposal}`,
    `World Agent Proposal: ${worldProposal}`,
  ].join("\n\n");

  const { json, durationMs } = await callTinyLlamaStrictJson(
    config,
    "Composition Agent",
    'You are the Composition Agent in a multi-agent storytelling cluster. Synthesize the proposals into a cohesive chapter. Return ONLY a valid JSON object with keys: {"title": "<short chapter title>", "narrativeText": "<150-220 word cohesive prose>", "conflictResolutionNote": "<one sentence explaining how proposals were reconciled>"}. Do not output markdown fences or extra prose.',
    prompt
  );

  if (typeof json.title !== "string" || !json.title.trim()) {
    throw new Error('Composition Agent JSON is missing required non-empty string field "title".');
  }
  if (typeof json.narrativeText !== "string" || !json.narrativeText.trim()) {
    throw new Error('Composition Agent JSON is missing required non-empty string field "narrativeText".');
  }
  if (typeof json.conflictResolutionNote !== "string" || !json.conflictResolutionNote.trim()) {
    throw new Error(
      'Composition Agent JSON is missing required non-empty string field "conflictResolutionNote".'
    );
  }

  return {
    title: json.title.trim(),
    narrativeText: json.narrativeText.trim(),
    conflictResolutionNote: json.conflictResolutionNote.trim(),
    durationMs,
  };
}
