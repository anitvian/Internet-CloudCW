import React, { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Send,
  Users,
  BookOpen,
  RotateCcw,
  Layers,
  AlertCircle,
  SlidersHorizontal,
} from "lucide-react";
import type { ModelDialect, SystemState } from "../../shared/types";

interface ModelConfigInput {
  baseUrl?: string;
  modelName?: string;
  dialect?: ModelDialect;
  temperature?: number;
  authToken?: string;
  clearAuthToken?: boolean;
}

interface StoryStudioViewProps {
  state: SystemState;
  clientId: string | null;
  userName: string;
  onUserNameChange: (name: string) => void;
  progressStage: string | null;
  errorMsg: string | null;
  onDismissError: () => void;
  onSubmitRound: (prompt: string) => Promise<void>;
  onRunConcurrentTest: () => Promise<void>;
  onResetStory: (title: string, genre: string, premise: string) => Promise<void>;
  onSaveModelConfig: (input: ModelConfigInput) => Promise<void>;
  onTestModelConfig: (input: {
    baseUrl?: string;
    modelName?: string;
    dialect?: ModelDialect;
    authToken?: string;
  }) => Promise<void>;
}

export const StoryStudioView: React.FC<StoryStudioViewProps> = ({
  state,
  clientId,
  userName,
  onUserNameChange,
  progressStage,
  errorMsg,
  onDismissError,
  onSubmitRound,
  onRunConcurrentTest,
  onResetStory,
  onSaveModelConfig,
  onTestModelConfig,
}) => {
  const [prompt, setPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [concurrentRunning, setConcurrentRunning] = useState(false);
  const [expandedTrace, setExpandedTrace] = useState<Record<string, boolean>>({});
  const [showResetForm, setShowResetForm] = useState(false);
  const [showModelPanel, setShowModelPanel] = useState(() => !state.modelConfig.baseUrl);
  const [newTitle, setNewTitle] = useState("");
  const [newGenre, setNewGenre] = useState("Hard Sci-Fi Mystery");
  const [newPremise, setNewPremise] = useState("");

  const [endpointUrl, setEndpointUrl] = useState(state.modelConfig.baseUrl);
  const [modelName, setModelName] = useState(state.modelConfig.modelName);
  const [dialect, setDialect] = useState<ModelDialect>(state.modelConfig.dialect);
  const [temperature, setTemperature] = useState(String(state.modelConfig.temperature));
  const [authToken, setAuthToken] = useState("");
  const [modelBusy, setModelBusy] = useState<"save" | "test" | null>(null);
  const [modelFeedback, setModelFeedback] = useState<string | null>(null);

  useEffect(() => {
    setEndpointUrl(state.modelConfig.baseUrl);
    setModelName(state.modelConfig.modelName);
    setDialect(state.modelConfig.dialect);
    setTemperature(String(state.modelConfig.temperature));
  }, [
    state.modelConfig.baseUrl,
    state.modelConfig.modelName,
    state.modelConfig.dialect,
    state.modelConfig.temperature,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmitRound(prompt.trim());
      setPrompt("");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConcurrent = async () => {
    if (concurrentRunning) return;
    setConcurrentRunning(true);
    try {
      await onRunConcurrentTest();
    } finally {
      setConcurrentRunning(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    await onResetStory(newTitle, newGenre, newPremise);
    setShowResetForm(false);
    setNewTitle("");
    setNewPremise("");
  };

  const toggleTrace = (chapterId: string) => {
    setExpandedTrace((prev) => ({ ...prev, [chapterId]: !prev[chapterId] }));
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    setModelBusy("save");
    setModelFeedback(null);
    try {
      await onSaveModelConfig({
        baseUrl: endpointUrl,
        modelName,
        dialect,
        temperature: Number(temperature),
        authToken: authToken.trim() || undefined,
      });
      setAuthToken("");
      setModelFeedback("Endpoint configuration saved.");
    } catch (err) {
      setModelFeedback(err instanceof Error ? err.message : "Failed to save endpoint configuration");
    } finally {
      setModelBusy(null);
    }
  };

  const handleTestModel = async () => {
    setModelBusy("test");
    setModelFeedback(null);
    try {
      await onTestModelConfig({
        baseUrl: endpointUrl,
        modelName,
        dialect,
        authToken: authToken.trim() || undefined,
      });
    } catch (err) {
      setModelFeedback(err instanceof Error ? err.message : "Connection test failed");
    } finally {
      setModelBusy(null);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Main Story & Orchestration Feed */}
      <div className="xl:col-span-8 space-y-6">
        {/* Story Overview & Prompt Composer */}
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
            <div className="space-y-1 max-w-2xl">
              <div className="text-xs font-medium text-slate-500">
                {state.storyGenre} <span aria-hidden="true">·</span> Version {state.version}{" "}
                <span aria-hidden="true">·</span> {state.chapters.length} Chapter(s){" "}
                <span aria-hidden="true">·</span>{" "}
                <span
                  className={
                    state.modelConfig.lastTestStatus === "connected"
                      ? "text-green-700"
                      : state.modelConfig.baseUrl
                      ? "text-slate-700"
                      : "text-amber-700"
                  }
                >
                  TinyLlama ({state.modelConfig.baseUrl ? state.modelConfig.dialect : "Endpoint Needed"})
                </span>
              </div>
              <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
                {state.storyTitle}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">{state.worldPremise}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowModelPanel((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showModelPanel
                    ? "bg-blue-50 border-blue-200 text-blue-800"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Model Endpoint
              </button>
              <button
                type="button"
                onClick={handleConcurrent}
                disabled={concurrentRunning || submitting}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                {concurrentRunning ? "Running Concurrent Load..." : "Simulate Concurrent Users"}
              </button>
              <button
                type="button"
                onClick={() => setShowResetForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                New Story
              </button>
            </div>
          </div>

          {showModelPanel && (
            <form
              onSubmit={handleSaveModel}
              className="mt-5 p-4 bg-slate-50 border border-slate-200 rounded-md space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    TinyLlama Inference Endpoint Settings
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Strict JSON mode enabled · Host TinyLlama on Google Cloud (Compute Engine VM / Cloud Run / GKE) or expose Ollama via an HTTPS tunnel.
                  </div>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md shrink-0">
                  <button
                    type="button"
                    onClick={() => setDialect("ollama")}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      dialect === "ollama"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Ollama (/api/chat)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDialect("openai")}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      dialect === "openai"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    OpenAI (/v1/chat/completions)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-6 space-y-1">
                  <label htmlFor="tinyllama-url" className="block text-xs font-medium text-slate-700">
                    External Endpoint Base URL
                  </label>
                  <input
                    id="tinyllama-url"
                    type="url"
                    value={endpointUrl}
                    onChange={(e) => setEndpointUrl(e.target.value)}
                    placeholder="https://your-ollama-host.example.com"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="md:col-span-4 space-y-1">
                  <label htmlFor="tinyllama-model" className="block text-xs font-medium text-slate-700">
                    Model Tag
                  </label>
                  <input
                    id="tinyllama-model"
                    type="text"
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    placeholder="tinyllama"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label htmlFor="tinyllama-temp" className="block text-xs font-medium text-slate-700">
                    Temp
                  </label>
                  <input
                    id="tinyllama-temp"
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={temperature}
                    onChange={(e) => setTemperature(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-6 space-y-1">
                  <label htmlFor="tinyllama-token" className="block text-xs font-medium text-slate-700">
                    Optional Bearer Token {state.modelConfig.hasAuthToken ? "(Saved on server)" : ""}
                  </label>
                  <input
                    id="tinyllama-token"
                    type="password"
                    value={authToken}
                    onChange={(e) => setAuthToken(e.target.value)}
                    placeholder={
                      state.modelConfig.hasAuthToken
                        ? "Enter new token to replace saved token"
                        : "Leave blank if endpoint has no auth"
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="md:col-span-6 flex flex-wrap items-center justify-end gap-2">
                  {state.modelConfig.hasAuthToken && (
                    <button
                      type="button"
                      onClick={() => onSaveModelConfig({ clearAuthToken: true })}
                      className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 bg-white rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Clear Token
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleTestModel}
                    disabled={modelBusy !== null || !endpointUrl.trim()}
                    className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {modelBusy === "test" ? "Testing..." : "Test Connection"}
                  </button>
                  <button
                    type="submit"
                    disabled={modelBusy !== null}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {modelBusy === "save" ? "Saving..." : "Save Endpoint"}
                  </button>
                </div>
              </div>

              <div className="text-xs flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <span
                  className={
                    state.modelConfig.lastTestStatus === "connected"
                      ? "text-green-700 font-medium"
                      : state.modelConfig.lastTestStatus === "error"
                      ? "text-red-700 font-medium"
                      : "text-slate-600"
                  }
                >
                  {modelFeedback || state.modelConfig.lastTestMessage}
                </span>
                {typeof state.modelConfig.lastTestLatencyMs === "number" && (
                  <span className="font-mono tabular-nums text-slate-500">
                    Probe: {state.modelConfig.lastTestLatencyMs} ms
                  </span>
                )}
              </div>
            </form>
          )}

          {showResetForm && (
            <form
              onSubmit={handleReset}
              className="mt-5 p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3"
            >
              <div className="text-sm font-semibold text-slate-900">Initialize New Shared Story</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Story title (e.g. Signals Beneath Europa)"
                  className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
                <input
                  type="text"
                  value={newGenre}
                  onChange={(e) => setNewGenre(e.target.value)}
                  placeholder="Genre"
                  className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <textarea
                value={newPremise}
                onChange={(e) => setNewPremise(e.target.value)}
                placeholder="Opening world premise..."
                rows={2}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                required
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowResetForm(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Create Story
                </button>
              </div>
            </form>
          )}

          {/* Prompt Submission Form */}
          <form onSubmit={handleSubmit} className="mt-5 space-y-3">
            <label htmlFor="story-prompt" className="block text-xs font-medium text-slate-700">
              Direct Next Collaborative Chapter (dispatched to Plot, Character, World, and Composition pods)
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="story-prompt"
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Mara opens the sealed vault while Soren reroutes auxiliary coolant..."
                className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={submitting || !prompt.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {submitting ? "Orchestrating..." : "Run Agent Round"}
              </button>
            </div>
          </form>

          {progressStage && (
            <div className="mt-4 px-4 py-3 bg-blue-50 border border-blue-200 rounded-md text-xs text-blue-900 flex items-center justify-between gap-4">
              <span className="font-medium">{progressStage}</span>
              <span className="font-mono tabular-nums text-blue-700">
                Queue Depth: {state.orchestratorQueueDepth}
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-900 flex items-start justify-between gap-4">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Orchestration Error: </span>
                  <span>{errorMsg}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                className="text-red-700 hover:text-red-900 font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
        </section>

        {/* Narrative Chapters */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">Synchronised Narrative Timeline</h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {state.chapters.length} committed record(s)
            </span>
          </div>

          {state.chapters.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
              <BookOpen className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="text-sm font-medium text-slate-900">No chapters committed yet</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Submit a direction above to dispatch Plot, Character, World, and Composition containers across the Kubernetes cluster.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {state.chapters.map((chap) => {
                const isOpen = Boolean(expandedTrace[chap.id]);
                return (
                  <article
                    key={chap.id}
                    className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          Chapter {chap.chapterNumber} <span aria-hidden="true">·</span> v{chap.version}{" "}
                          <span aria-hidden="true">·</span> {chap.shardId}{" "}
                          <span aria-hidden="true">·</span> {chap.consistencyMode}{" "}
                          <span aria-hidden="true">·</span>{" "}
                          <span className={chap.quorumAchieved ? "text-green-700" : "text-amber-700"}>
                            {chap.quorumAchieved ? "Majority Quorum" : "Degraded Write (w:1)"}
                          </span>
                        </div>
                        <h4 className="text-lg font-semibold text-slate-900 mt-1">{chap.title}</h4>
                      </div>
                      <div className="text-xs text-slate-500">
                        By {chap.userAuthor} <span aria-hidden="true">·</span>{" "}
                        <span className="font-mono tabular-nums">
                          {new Date(chap.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-slate-500 italic">
                      Prompt: &ldquo;{chap.prompt}&rdquo;
                    </div>

                    <p className="text-[15px] leading-relaxed text-slate-800 whitespace-pre-line">
                      {chap.narrativeText}
                    </p>

                    {chap.conflictResolved && (
                      <div className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                        <span className="font-medium text-slate-800">Orchestrator Reconciliation: </span>
                        {chap.conflictResolved}
                      </div>
                    )}

                    <div>
                      <button
                        type="button"
                        onClick={() => toggleTrace(chap.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        {isOpen ? "Hide Agent Pod Trace" : "Inspect Agent Pod Trace (4 containers)"}
                      </button>

                      {isOpen && (
                        <div className="mt-3 overflow-x-auto border border-slate-200 rounded-md">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                              <tr>
                                <th className="py-2 px-3 font-medium">Agent</th>
                                <th className="py-2 px-3 font-medium">Pod / Node</th>
                                <th className="py-2 px-3 font-medium text-right">Latency</th>
                                <th className="py-2 px-3 font-medium">Contribution</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {chap.agentTrace.map((step) => (
                                <tr key={`${chap.id}-${step.agentRole}`} className="hover:bg-slate-50">
                                  <td className="py-2.5 px-3 font-medium text-slate-900 capitalize whitespace-nowrap">
                                    {step.agentRole}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                                    {step.podId} / {step.node}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                                    {step.durationMs} ms
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-600">{step.proposal}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Right Rail: Concurrent Users, Characters, World Rules */}
      <aside className="xl:col-span-4 space-y-6">
        {/* Active WebSocket Sessions */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-500" />
              Active Concurrent Users
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {state.connectedUsers.length} online
            </span>
          </div>

          <div className="space-y-2">
            <label htmlFor="author-handle" className="block text-xs text-slate-500">
              Your Collaborator Name
            </label>
            <input
              id="author-handle"
              type="text"
              value={userName}
              onChange={(e) => onUserNameChange(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {state.connectedUsers.map((u) => (
              <div key={u.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                <div>
                  <div className="font-medium text-slate-900">
                    {u.displayName}{" "}
                    {u.id === clientId && <span className="text-blue-600">(You)</span>}
                  </div>
                  <div className="text-slate-500 mt-0.5">{u.lastAction}</div>
                </div>
                <span className="font-mono tabular-nums text-slate-400 shrink-0">
                  {new Date(u.connectedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Character Bible */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Shared Character Registry</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {state.characters.length} records
            </span>
          </div>
          {state.characters.length === 0 ? (
            <p className="text-xs text-slate-500">
              Characters generated by the Character Agent will be sharded here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {state.characters.map((ch) => (
                <div key={ch.id} className="py-3 space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900">{ch.name}</span>
                    <span className="text-xs font-mono text-slate-500">{ch.shardId}</span>
                  </div>
                  <div className="text-xs text-slate-600">{ch.role} · {ch.traits}</div>
                  <div className="text-xs text-slate-500">Arc: {ch.arc}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Canonical World Rules */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Canonical World State</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {state.worldFacts.length} facts
            </span>
          </div>
          <ul className="space-y-2 text-xs text-slate-600 list-disc pl-4">
            {state.worldFacts.map((fact, idx) => (
              <li key={idx} className="leading-relaxed">
                {fact}
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
};
