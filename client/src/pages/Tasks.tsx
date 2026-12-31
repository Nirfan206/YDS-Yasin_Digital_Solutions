import {Reveal,Review} from "../Motion";
import { FormEvent, useState } from "react";
import { api } from "../api";
import {
  Badge,
  Empty,
  ErrorBox,
  Loading,
  Pager,
  tone,
  useLoad,
  useToast,
} from "../ui";

type Enrollment = {
  id: string;
  user: { email: string };
  internship: { title: string };
  status?: string;
};
type Assignment = {
  id: string;
  status: string;
  enrollment: Enrollment;
  task: {
    title: string;
    description: string;
    priority: string;
    instructions: string;
    deadline: string | null;
    resources: string[];
  };
  submissions: {
    id: string;
    description: string;
    repositoryUrl: string | null;
    feedback: string | null;
    attachments: string[];
    status: string;
  }[];
};
type Page = { items: Assignment[]; total: number; approved: number };
const adminPath = "/admin/internship-tasks",
  internPath = "/me/internship-tasks";
const lines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
function Recipients() {
  const { data, error, loading } = useLoad(() =>
    api<Enrollment[]>(adminPath + "/recipients"),
  );
  const [search, setSearch] = useState("");
  if (loading) return <Loading />;
  if (error) return <ErrorBox text={error} />;
  return (
    <fieldset>
      <legend>Active enrollments</legend>
      <label>
        Filter by email or programme
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <div style={{ maxHeight: 200, overflow: "auto" }}>
        {data?.map((e) => {
          const name = e.user.email + " · " + e.internship.title;
          return (
            <div
              key={e.id}
              hidden={!name.toLowerCase().includes(search.toLowerCase())}
            >
              <label>
                <input
                  type="checkbox"
                  style={{ width: 18, verticalAlign: "middle" }}
                  name="enrollmentIds"
                  value={e.id}
                />{" "}
                {name}
              </label>
            </div>
          );
        })}
      </div>
      {!data?.length && <Empty text="No active enrollments" />}
    </fieldset>
  );
}
async function attachment(file: File) {
  if (!file.size) return [];
  if (file.size > 24000 || !file.name.toLowerCase().endsWith(".txt"))
    throw Error("Choose a .txt file up to 24 KB.");
  return [
    "data:text/plain;base64," +
      btoa(String.fromCharCode(...new Uint8Array(await file.arrayBuffer()))),
  ];
}
export function Tasks({ admin = false }: { admin?: boolean }) {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const path = admin ? adminPath : internPath;
  const { data, loading, error, reload } = useLoad(
    () => api<Page>(path + "?page=" + page),
    [page, path],
  );
  async function save(event: FormEvent<HTMLFormElement>, id?: string) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget,
      fields = new FormData(form);
    const value = (name: string) => String(fields.get(name) || "").trim();
    setBusy(true);
    try {
      const body = !id
        ? {
            title: value("title"),
            description: value("description"),
            instructions: value("instructions"),
            priority: value("priority"),
            deadline: value("deadline")
              ? new Date(value("deadline")).toISOString()
              : undefined,
            resources: lines(value("resources")),
            enrollmentIds: fields.getAll("enrollmentIds"),
          }
        : admin
          ? { status: value("status"), feedback: value("feedback") }
          : {
              description: value("description"),
              repositoryUrl: value("repositoryUrl") || undefined,
              attachments: await attachment(fields.get("file") as File),
            };
      if ("enrollmentIds" in body && !body.enrollmentIds?.length)
        throw Error("Select at least one enrollment.");
      if (
        "status" in body &&
        body.status === "APPROVED" &&
        !window.confirm("Approve this submission?")
      )
        return;
      await api(path + (id ? "/" + id + (admin ? "/review" : "/submit") : ""), {
        method: "POST",
        body,
      });
      toast(!id ? "Work assigned" : admin ? "Review saved" : "Work submitted");
      if (!id) setPage(1);
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save", "err");
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <Loading />;
  if (error || !data)
    return <ErrorBox text={error || "Assignments unavailable"} />;
  return (
    <>
      {admin && (
        <details>
          <summary>Assign a project or task</summary>
          <form className="f" onSubmit={(e) => save(e)}>
            <label>
              Title
              <input name="title" required maxLength={150} />
            </label>
            <label>
              Project brief
              <textarea name="description" required maxLength={5000} />
            </label>
            <label>
              Instructions
              <textarea name="instructions" required maxLength={5000} />
            </label>
            <label>
              Priority
              <select name="priority" defaultValue="MEDIUM">
                {["LOW", "MEDIUM", "HIGH", "URGENT"].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              Deadline (local time)
              <input name="deadline" type="datetime-local" />
            </label>
            <label>
              References (one HTTPS link per line, up to 10)
              <textarea name="resources" />
            </label>
            <Recipients />
            <button className="btn primary" disabled={busy}>
              Assign work
            </button>
          </form>
        </details>
      )}
      <p role="status">
        {data.approved} of {data.total} assignments approved
      </p>
      {!data.total && <Empty text="No assignments yet." />}
      {data.items.map(
        ({ id, status, enrollment, task, submissions: [last] }) => (
          <Reveal key={id}><article className="card" style={{ marginBottom: 12 }}>
            <div className="row">
              <Badge tone={tone(status)}>{status.replace(/_/g, " ")}</Badge>
              <small>{task.priority}</small>
              {task.deadline && (
                <time dateTime={task.deadline}>
                  Due {new Date(task.deadline).toLocaleString()}
                </time>
              )}
            </div>
            <p className="muted">
              {admin && enrollment.user.email + " · "}
              {enrollment.internship.title}
            </p>
            <h3>{task.title}</h3>
            <p>{task.description}</p>
            <p style={{ whiteSpace: "pre-wrap" }}>{task.instructions}</p>
            {task.resources.map(
              (r, i) =>
                /^https:\/\//i.test(r) && (
                  <p key={i}>
                    <a href={r} target="_blank" rel="noreferrer">
                      Reference {i + 1} ↗
                    </a>
                  </p>
                ),
            )}
            {last && (
              <>
                <h4>Latest submission</h4>
                <p>{last.description}</p>
                {last.repositoryUrl?.startsWith("https://github.com/") && (
                  <p>
                    <a
                      href={last.repositoryUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      GitHub repository ↗
                    </a>
                  </p>
                )}
                {last.attachments.map(
                  (a, i) =>
                    a.startsWith("data:text/plain;base64,") && (
                      <a key={i} href={a} download="notes.txt">
                        Download text attachment
                      </a>
                    ),
                )}
                {last.feedback && (
                  <p>
                    <strong>Feedback</strong> {last.feedback}
                  </p>
                )}
              </>
            )}
            {admin && last?.status === "PENDING" && (
              <Review><form className="f" onSubmit={(e) => save(e, last.id)}>
                <label>
                  Decision
                  <select name="status">
                    <option value="CHANGES_REQUESTED">
                      Request corrections
                    </option>
                    <option value="APPROVED">Approve</option>
                  </select>
                </label>
                <label>
                  Feedback
                  <textarea name="feedback" required maxLength={5000} />
                </label>
                <button className="btn primary" disabled={busy}>
                  Save review
                </button>
              </form></Review>
            )}
            {!admin &&
              enrollment.status === "ACTIVE" &&
              ["ASSIGNED", "IN_PROGRESS", "CHANGES_REQUESTED"].includes(
                status,
              ) && (
                <form className="f" onSubmit={(e) => save(e, id)}>
                  <label>
                    GitHub repository
                    <input
                      type="url"
                      name="repositoryUrl"
                      defaultValue={last?.repositoryUrl || ""}
                    />
                  </label>
                  <label>
                    Describe your work
                    <textarea name="description" required maxLength={5000} />
                  </label>
                  <label>
                    Text attachment (24 KB maximum)
                    <input type="file" name="file" accept=".txt" />
                  </label>
                  <button className="btn primary" disabled={busy}>
                    {last ? "Resubmit" : "Submit work"}
                  </button>
                </form>
              )}
          </article></Reveal>
        ),
      )}
      <Pager page={page} total={data.total} onPage={setPage} />
    </>
  );
}
