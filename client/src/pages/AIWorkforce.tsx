import { TaskMap } from "./TaskMap";
import { Pager, useLoad, ErrorBox } from "../ui";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Bot,
  Brain,
  BriefcaseBusiness,
  CheckCircle2,
  Clock,
  Code,
  LoaderCircle,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Youtube,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../api";

type Agent = {
  id: string;
  agentKey: string;
  name: string;
  division: string;
  description: string;
  enabled: boolean;
  dailyLimit: number;
  autonomyLevel: string;
  instructions?: string | null;
  modelProvider?: string | null;
  modelName?: string | null;
  _count?: {
    tasks: number;
    runs: number;
  };
};

type Overview = {
  totalAgents: number;
  enabledAgents: number;
  totalTasks: number;
  queuedTasks: number;
  runningTasks: number;
  waitingApprovals: number;
  successfulTasks: number;
  failedTasks: number;
};

type Run = { id: string; attempt: number; status: string; createdAt: string };

function RunHistory({ id }: { id: string }) {
  const { data, loading, error } = useLoad(() => api<{ runs: Run[] }>("/ai-workforce/tasks/" + id), [id]);
  if (loading) return <p role="status">Loading runs…</p>;
  if (error) return <ErrorBox text={error} />;
  if (!data?.runs.length) return <p>No runs recorded.</p>;
  return <ol className="animated fadeInUp">{data.runs.map(run => (
    <li key={run.id}>Attempt {run.attempt} · <strong style={{color: statusColor(run.status)}}>{run.status}</strong> · {formatDate(run.createdAt)}</li>
  ))}</ol>;
}

type Task = {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: number;
  createdAt: string;
  agent?: {
    name: string;
    agentKey: string;
  };
};

type Approval = {
  id: string;
  status: string;
  requestedAt: string;
  task?: {
    title: string;
    agent?: {
      name: string;
    };
  };
};

type EventItem = {
  id: string;
  eventType: string;
  message: string;
  level: string;
  createdAt: string;
  agent?: {
    name: string;
  };
};

const divisions = [
  "All Divisions",
  "Business & Operations",
  "Technology & Development",
  "Marketing & Growth",
];

const iconMap: Record<string, LucideIcon> = {
  "business-research": Search,
  "lead-generation": Users,
  "client-communication": BriefcaseBusiness,
  proposal: BriefcaseBusiness,
  "project-manager": Activity,
  "finance-analyst": Brain,
  "frontend-developer": Code,
  "backend-developer": Code,
  "ai-ml-engineer": Brain,
  "testing-qa": ShieldCheck,
  devops: Activity,
  "digital-marketing": Megaphone,
  seo: Search,
  "content-creation": Bot,
  "social-media": Megaphone,
  "youtube-manager": Youtube,
};

const cardStyle: React.CSSProperties = {
  border: "1px solid var(--border, #88888855)",
  borderRadius: 14,
  padding: 18,
};

const buttonStyle: React.CSSProperties = {
  border: "1px solid var(--border, #88888855)",
  borderRadius: 9,
  padding: "9px 13px",
  background: "transparent",
  color: "inherit",
  cursor: "pointer",
  fontSize: 12,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "11px 12px",
  borderRadius: 9,
  border: "1px solid var(--border, #88888855)",
  background: "transparent",
  color: "inherit",
  fontSize: 13,
  boxSizing: "border-box",
};

function statusColor(status: string) {
  switch (status) {
    case "SUCCEEDED":
    case "APPROVED":
      return "var(--good)";
    case "FAILED":
    case "REJECTED":
      return "var(--bad)";
    case "RUNNING":
      return "var(--text)";
    case "WAITING_APPROVAL":
    case "PENDING":
      return "var(--brand)";
    default:
      return "#888888";
  }
}

function formatDate(value?: string) {
  if (!value) return "—";

  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function AIWorkforce() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [filter, setFilter] = useState("");

  const [tasks, setTasks] = useState<Task[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [expanded, setExpanded] = useState("");
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);

  const [activeDivision, setActiveDivision] =
    useState("All Divisions");

  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingAgent, setSavingAgent] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [showTaskForm, setShowTaskForm] = useState(false);
  const [taskAgentId, setTaskAgentId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskPriority, setTaskPriority] = useState("3");
  const [creatingTask, setCreatingTask] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const summary = await api<Overview>(
        "/ai-workforce/overview"
      );

      const [
        agentResult,
        taskResult,
        approvalResult,
        eventResult,
      ] = await Promise.all([
        api<{ items: Agent[] }>(
          "/ai-workforce/agents"
        ),
        api<{ items: Task[]; total: number }>(
          `/ai-workforce/tasks?take=20&skip=${(page-1)*20}${filter ? "&status="+filter : ""}`
        ),
        api<{ items: Approval[] }>(
          "/ai-workforce/approvals?status=PENDING"
        ),
        api<{ items: EventItem[] }>(
          "/ai-workforce/events?take=10"
        ),
      ]);

      setOverview(summary);
      setAgents(agentResult.items || []);
      setTasks(taskResult.items || []);
      setTotal(taskResult.total);
      setApprovals(approvalResult.items || []);
      setEvents(eventResult.items || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load AI Workforce data."
      );
    } finally {
      setLoading(false);
    }
  }, [filter,page]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredAgents = useMemo(() => {
    const term = search.trim().toLowerCase();

    return agents.filter((agent) => {
      const matchesDivision =
        activeDivision === "All Divisions" ||
        agent.division === activeDivision;

      const matchesSearch =
        !term ||
        agent.name.toLowerCase().includes(term) ||
        agent.agentKey.toLowerCase().includes(term) ||
        agent.division.toLowerCase().includes(term);

      return matchesDivision && matchesSearch;
    });
  }, [agents, activeDivision, search]);

  const toggleAgent = async (agent: Agent) => {
    setSavingAgent(agent.id);
    setError("");
    setNotice("");

    try {
      const updated = await api<Agent>(
        `/ai-workforce/agents/${agent.id}`,
        {
          method: "PATCH",
          body: {
            enabled: !agent.enabled,
          },
        }
      );

      setAgents((current) =>
        current.map((item) =>
          item.id === updated.id ? updated : item
        )
      );

      setNotice(
        `${updated.name} ${updated.enabled ? "enabled" : "disabled"}.`
      );

      const summary = await api<Overview>(
        "/ai-workforce/overview"
      );

      setOverview(summary);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update agent."
      );
    } finally {
      setSavingAgent(null);
    }
  };

  const createTask = async (event: React.FormEvent) => {
    event.preventDefault();

    if (
      !taskAgentId ||
      !taskTitle.trim() ||
      !taskDescription.trim()
    ) {
      setError("Please complete all task fields.");
      return;
    }

    setCreatingTask(true);
    setError("");
    setNotice("");

    try {
      await api("/ai-workforce/tasks", {
        method: "POST",
        body: {
          agentId: taskAgentId,
          title: taskTitle.trim(),
          description: taskDescription.trim(),
          priority: Number(taskPriority),
        },
      });

      setTaskTitle("");
      setTaskDescription("");
      setTaskAgentId("");
      setTaskPriority("3");
      setShowTaskForm(false);

      setNotice(
        "Task created successfully and added to the queue."
      );

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create task."
      );
    } finally {
      setCreatingTask(false);
    }
  };

  const reviewApproval = async (
    approvalId: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    setError("");
    setNotice("");

    try {
      await api(
        `/ai-workforce/approvals/${approvalId}/review`,
        {
          method: "POST",
          body: {
            decision,
          },
        }
      );

      setNotice(`Approval ${decision.toLowerCase()}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to review approval."
      );
    }
  };

  const cancelTask = async (taskId: string) => {
    if (!window.confirm("Cancel this task?")) return;

    setError("");
    setNotice("");

    try {
      await api(
        `/ai-workforce/tasks/${taskId}/cancel`,
        { method: "POST" }
      );

      setNotice("Task cancelled.");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to cancel task."
      );
    }
  };

  const divisionCount = (division: string) =>
    agents.filter(
      (agent) => agent.division === division
    ).length;

  const metricCards = [
    {
      label: "Total AI Agents",
      value: overview?.totalAgents ?? agents.length,
      icon: Bot,
    },
    {
      label: "Enabled Agents",
      value: overview?.enabledAgents ?? 0,
      icon: Brain,
    },
    {
      label: "Running Tasks",
      value: overview?.runningTasks ?? 0,
      icon: Activity,
    },
    {
      label: "Pending Approvals",
      value: overview?.waitingApprovals ?? 0,
      icon: ShieldCheck,
    },
  ];

  return (
    <section
      className="container"
      style={{
        paddingTop: 36,
        paddingBottom: 60,
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
          marginBottom: 28,
        }}
      >
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 8,
            }}
          >
            <Bot size={30} />
            <h1 style={{ margin: 0 }}>
              YDS AI Workforce
            </h1>
          </div>

          <p style={{ opacity: 0.7, margin: 0 }}>
            AI agent management and task operations centre.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            gap: 9,
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            onClick={() => void loadData()}
            style={buttonStyle}
            disabled={loading}
          >
            <RefreshCw
              size={14}
              style={{
                verticalAlign: "middle",
                marginRight: 6,
              }}
            />
            Refresh
          </button>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "9px 14px",
              border: "1px solid var(--border, #88888855)",
              borderRadius: 10,
              fontSize: 13,
            }}
          >
            <ShieldCheck size={17} />
            Admin Workspace
          </div>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div
          role="alert"
          style={{
            ...cardStyle,
            borderColor: "var(--bad)",
            marginBottom: 18,
            color: "var(--bad)",
          }}
        >
          <XCircle
            size={17}
            style={{
              verticalAlign: "middle",
              marginRight: 8,
            }}
          />
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          style={{
            ...cardStyle,
            borderColor: "var(--good)",
            marginBottom: 18,
            color: "var(--good)",
          }}
        >
          <CheckCircle2
            size={17}
            style={{
              verticalAlign: "middle",
              marginRight: 8,
            }}
          />
          {notice}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div role="status"
          style={{
            ...cardStyle,
            marginBottom: 20,
          }}
        >
          <LoaderCircle
            size={20}
            style={{
              verticalAlign: "middle",
              marginRight: 8,
            }}
          />
          Loading live workforce data...
        </div>
      )}

      {/* Metrics */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 180px), 1fr))",
          gap: 16,
          marginBottom: 32,
        }}
      >
        {metricCards.map((item) => {
          const Icon = item.icon;

          return (
            <div key={item.label} style={cardStyle}>
              <Icon size={22} style={{ opacity: 0.75 }} />

              <h2
                style={{
                  fontSize: 28,
                  margin: "12px 0 4px",
                }}
              >
                {item.value}
              </h2>

              <p
                style={{
                  opacity: 0.7,
                  margin: 0,
                  fontSize: 13,
                }}
              >
                {item.label}
              </p>
            </div>
          );
        })}
      </div>

      {!loading && !error && <TaskMap tasks={tasks} />}

      {/* Divisions */}
      <h2 style={{ fontSize: 20, marginBottom: 16 }}>
        Workforce Divisions
      </h2>

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
          gap: 14,
          marginBottom: 34,
        }}
      >
        {divisions.slice(1).map((division) => (
          <button
            type="button"
            key={division}
            onClick={() => setActiveDivision(division)}
            style={{
              ...cardStyle,
              textAlign: "left",
              background:
                activeDivision === division
                  ? "var(--accent, #2563eb)"
                  : "transparent",
              color:
                activeDivision === division
                  ? "var(--ink)"
                  : "inherit",
              cursor: "pointer",
            }}
          >
            <BriefcaseBusiness size={22} />

            <h3
              style={{
                fontSize: 15,
                margin: "12px 0 5px",
              }}
            >
              {division}
            </h3>

            <p
              style={{
                margin: 0,
                fontSize: 13,
                opacity: 0.75,
              }}
            >
              {divisionCount(division)} AI Agents
            </p>
          </button>
        ))}
      </div>

      {/* Agent directory */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 14,
          marginBottom: 18,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>
            AI Agent Directory
          </h2>

          <p style={{ opacity: 0.7, fontSize: 13 }}>
            Live agent configuration from the YDS database.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
          }}
        >
          <Search size={17} />

          <input
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
            placeholder="Search agents..."
            style={{
              ...inputStyle,
              width: 190,
            }}
          />
        </div>
      </div>

      {/* Filters */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 20,
        }}
      >
        {divisions.map((division) => (
          <button
            type="button"
            key={division}
            onClick={() => setActiveDivision(division)}
            style={{
              ...buttonStyle,
              background:
                activeDivision === division
                  ? "var(--accent, #2563eb)"
                  : "transparent",
              color:
                activeDivision === division
                  ? "var(--ink)"
                  : "inherit",
            }}
          >
            {division}
          </button>
        ))}
      </div>

      {/* Agent cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 245px), 1fr))",
          gap: 16,
        }}
      >
        {filteredAgents.map((agent) => {
          const Icon = iconMap[agent.agentKey] || Bot;

          return (
            <div
              key={agent.id}
              style={{
                ...cardStyle,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 11,
                    display: "grid",
                    placeItems: "center",
                    background: "var(--surface, #88888818)",
                  }}
                >
                  <Icon size={21} />
                </div>

                <span
                  style={{
                    fontSize: 11,
                    padding: "5px 9px",
                    borderRadius: 20,
                    background: agent.enabled
                      ? "#16a34a22"
                      : "#88888818",
                    color: agent.enabled
                      ? "var(--good)"
                      : "inherit",
                  }}
                >
                  {agent.enabled ? "Enabled" : "Disabled"}
                </span>
              </div>

              <div>
                <h3
                  style={{
                    fontSize: 15,
                    margin: "0 0 6px",
                  }}
                >
                  {agent.name}
                </h3>

                <p
                  style={{
                    fontSize: 12,
                    opacity: 0.65,
                    margin: 0,
                  }}
                >
                  {agent.agentKey}
                </p>
              </div>

              <p
                style={{
                  fontSize: 13,
                  opacity: 0.75,
                  lineHeight: 1.6,
                  margin: 0,
                  flex: 1,
                }}
              >
                {agent.description}
              </p>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 11,
                  opacity: 0.7,
                  gap: 8,
                }}
              >
                <span>
                  Tasks: {agent._count?.tasks ?? 0}
                </span>

                <span>
                  Daily limit: {agent.dailyLimit}
                </span>
              </div>

              <div
                style={{
                  borderTop:
                    "1px solid var(--border, #88888855)",
                  paddingTop: 12,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    opacity: 0.7,
                  }}
                >
                  {agent.division}
                </span>

                <button
                  type="button"
                  disabled={savingAgent === agent.id}
                  onClick={() => void toggleAgent(agent)}
                  style={{
                    ...buttonStyle,
                    background: agent.enabled
                      ? "#dc262622"
                      : "#16a34a22",
                    color: agent.enabled
                      ? "var(--bad)"
                      : "var(--good)",
                  }}
                >
                  {savingAgent === agent.id
                    ? "Saving..."
                    : agent.enabled
                      ? "Disable"
                      : "Enable"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filteredAgents.length === 0 && !loading && (
        <p
          style={{
            textAlign: "center",
            padding: 30,
            opacity: 0.7,
          }}
        >
          No agents found.
        </p>
      )}

      {/* Task management */}
      <section style={{ marginTop: 40 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>
              Task Management
            </h2>

            <p style={{ opacity: 0.7, fontSize: 13 }}>
              Assign tasks to enabled agents.
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setShowTaskForm((value) => !value)
            }
            style={{
              ...buttonStyle,
              background: "var(--accent, #2563eb)",
              color: "var(--ink)",
            }}
          >
            {showTaskForm ? <X size={14} /> : <Plus size={14} />}
            {" "}
            {showTaskForm ? "Close" : "Create Task"}
          </button>
        </div>

        {showTaskForm && (
          <form
            onSubmit={createTask}
            style={{
              ...cardStyle,
              marginBottom: 18,
              display: "grid",
              gap: 13,
            }}
          >
            <label style={{ fontSize: 13 }}>
              Assign agent

              <select
                required
                value={taskAgentId}
                onChange={(event) =>
                  setTaskAgentId(event.target.value)
                }
                style={{
                  ...inputStyle,
                  marginTop: 7,
                }}
              >
                <option value="">
                  Select enabled agent
                </option>

                {agents
                  .filter((agent) => agent.enabled)
                  .map((agent) => (
                    <option
                      key={agent.id}
                      value={agent.id}
                    >
                      {agent.name}
                    </option>
                  ))}
              </select>
            </label>

            <label style={{ fontSize: 13 }}>
              Task title

              <input
                required
                minLength={3}
                maxLength={200}
                value={taskTitle}
                onChange={(event) =>
                  setTaskTitle(event.target.value)
                }
                placeholder="Example: Research 10 potential website clients"
                style={{
                  ...inputStyle,
                  marginTop: 7,
                }}
              />
            </label>

            <label style={{ fontSize: 13 }}>
              Task description

              <textarea
                required
                minLength={3}
                maxLength={10000}
                value={taskDescription}
                onChange={(event) =>
                  setTaskDescription(event.target.value)
                }
                placeholder="Describe what the agent should work on..."
                rows={4}
                style={{
                  ...inputStyle,
                  marginTop: 7,
                  resize: "vertical",
                }}
              />
            </label>

            <label style={{ fontSize: 13 }}>
              Priority

              <select
                value={taskPriority}
                onChange={(event) =>
                  setTaskPriority(event.target.value)
                }
                style={{
                  ...inputStyle,
                  marginTop: 7,
                }}
              >
                <option value="1">1 - Highest</option>
                <option value="2">2 - High</option>
                <option value="3">3 - Normal</option>
                <option value="4">4 - Low</option>
                <option value="5">5 - Lowest</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={creatingTask}
              style={{
                ...buttonStyle,
                background: "var(--accent, #2563eb)",
                color: "var(--ink)",
                justifySelf: "start",
              }}
            >
              {creatingTask
                ? "Creating..."
                : "Add task to queue"}
            </button>

            {agents.every((agent) => !agent.enabled) && (
              <p
                style={{
                  color: "var(--brand)",
                  fontSize: 12,
                  margin: 0,
                }}
              >
                Enable an agent before creating a task.
              </p>
            )}
          </form>
        )}

        <div style={{ display: "grid", gap: 12 }}>
          <label className="l">Execution status
            <select disabled={loading} value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);setExpanded("");}}>
              <option value="">All tasks</option>
              {["QUEUED","RUNNING","WAITING_APPROVAL","SUCCEEDED","FAILED","CANCELLED"].map(status=>
                <option key={status} value={status}>{status.replace(/_/g," ")}</option>)}
            </select>
          </label>
          <Pager page={page} total={total} onPage={setPage}/>
          {tasks.map((task) => (
            <div
              key={task.id}
              style={{
                ...cardStyle,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div
                style={{
                  flex: 1,
                  minWidth: 180,
                }}
              >
                <strong style={{ fontSize: 14 }}>
                  {task.title}
                </strong>

                <p
                  style={{
                    fontSize: 12,
                    opacity: 0.7,
                    margin: "5px 0",
                  }}
                >
                  {task.agent?.name || "Agent"} · Priority{" "}
                  {task.priority}
                </p>

                <p
                  style={{
                    fontSize: 11,
                    opacity: 0.6,
                    margin: 0,
                  }}
                >
                  Created {formatDate(task.createdAt)}
                </p>
                <button className="btn sm" aria-expanded={expanded===task.id}
                  onClick={()=>setExpanded(expanded===task.id?"":task.id)}>Run history</button>
                {expanded===task.id && <RunHistory id={task.id}/>}
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    color: statusColor(task.status),
                  }}
                >
                  <b className="state" key={task.status}>{task.status.replace(/_/g, " ")}</b>
                </span>

                {[
                  "QUEUED",
                  "WAITING_APPROVAL",
                ].includes(task.status) && (
                  <button
                    type="button"
                    onClick={() => void cancelTask(task.id)}
                    style={buttonStyle}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ))}

          {tasks.length === 0 && !loading && (
            <p style={{ opacity: 0.7, fontSize: 13 }}>
              {filter ? "No tasks match this status." : "No tasks have been created yet."}
            </p>
          )}
        </div>
      </section>

      {/* Approval centre */}
      <section style={{ marginTop: 38 }}>
        <h2 style={{ fontSize: 20 }}>
          Approval Centre
        </h2>

        <div style={{ display: "grid", gap: 12 }}>
          {approvals.map((approval) => (
            <div className="event"
              key={approval.id}
              style={{
                ...cardStyle,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div>
                <strong style={{ fontSize: 14 }}>
                  {approval.task?.title || "Approval request"}
                </strong>

                <p
                  style={{
                    fontSize: 12,
                    opacity: 0.7,
                    margin: "5px 0",
                  }}
                >
                  {approval.task?.agent?.name || "Agent"} ·{" "}
                  {formatDate(approval.requestedAt)}
                </p>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() =>
                    void reviewApproval(
                      approval.id,
                      "APPROVED"
                    )
                  }
                  style={{
                    ...buttonStyle,
                    color: "var(--good)",
                  }}
                >
                  Approve
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void reviewApproval(
                      approval.id,
                      "REJECTED"
                    )
                  }
                  style={{
                    ...buttonStyle,
                    color: "var(--bad)",
                  }}
                >
                  Reject
                </button>
              </div>
            </div>
          ))}

          {approvals.length === 0 && (
            <p style={{ fontSize: 13, opacity: 0.7 }}>
              No pending approval requests.
            </p>
          )}
        </div>
      </section>

      {/* Recent activity */}
      <section style={{ marginTop: 38 }}>
        <h2 style={{ fontSize: 20 }}>
          Recent Activity
        </h2>

        <div style={{ display: "grid", gap: 10 }}>
          {events.map((event) => (
            <div className="event"
              key={event.id}
              style={{
                ...cardStyle,
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              <Activity
                size={18}
                style={{ opacity: 0.7 }}
              />

              <div style={{ flex: 1 }}>
                <strong style={{ fontSize: 13 }}>
                  {event.eventType.replace(/_/g, " ")}
                </strong>

                <p
                  style={{
                    fontSize: 12,
                    opacity: 0.7,
                    margin: "4px 0",
                  }}
                >
                  {event.message}
                </p>

                <p
                  style={{
                    fontSize: 11,
                    opacity: 0.6,
                    margin: 0,
                  }}
                >
                  {event.agent?.name || "Workforce"} ·{" "}
                  {formatDate(event.createdAt)}
                </p>
              </div>

              <span
                style={{
                  color: statusColor(event.level),
                  fontSize: 11,
                }}
              >
                {event.level}
              </span>
            </div>
          ))}

          {events.length === 0 && (
            <p style={{ fontSize: 13, opacity: 0.7 }}>
              No activity recorded yet.
            </p>
          )}
        </div>
      </section>

      {/* Workforce status */}
      <div
        style={{
          ...cardStyle,
          marginTop: 32,
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <Clock size={21} />

        <div>
          <strong style={{ fontSize: 14 }}>
            Workforce execution status
          </strong>

          <p
            style={{
              fontSize: 12,
              opacity: 0.7,
              margin: "4px 0 0",
            }}
          >
            Agent configuration and task records are connected
            to the backend. Actual AI task execution requires
            the execution engine to be configured separately.
          </p>
        </div>
      </div>
    </section>
  );
}
