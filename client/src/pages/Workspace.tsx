import { useState, useEffect, FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { api, fmtDate } from "../api";
import { useAuth } from "../auth";
import "./workspace.css";
const admin = "/admin/workspace",
  student = "/workspace";
const post = (path: string, body = {}, method = "POST") =>
  api(path, { method, body });
function useFeed(path: string, interval = 20000) {
  const [data, set] = useState<any[]>([]),
    [error, err] = useState(""),
    [v, update] = useState(0);
  useEffect(() => {
    let live = true;
    set([]);
    err("");
    if (!path) return;
    async function load() {
      try {
        const x = await api(path);
        if (live) {
          set(x);
          err("");
        }
      } catch (e: any) {
        if (live) {
          set([]);
          err(e.message);
        }
      }
    }
    load();
    const timer = setInterval(load, interval);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [path, v, interval]);
  return { data, error, refresh: () => update((x) => x + 1) };
}
const isOpen = (q: any) => q.status.startsWith("PENDING");
export function WorkspaceNotice() {
  const feed = useFeed(admin + "/pending");
  const rows = feed.data;
  return (
    <Link
      className="btn"
      to={admin + "/requests" + (rows.length ? "#" + rows[0].id : "")}
    >
      Workspace · {rows.length} pending{" "}
      {rows.length > 0 &&
        " · " + (rows[0].name || rows[0].email) + " / " + rows[0].team.name}
    </Link>
  );
}
export default function Workspace() {
  const { me, loading } = useAuth(),
    loc = useLocation();
  if (loading) return <p>Loading account…</p>;
  if (!me)
    return <Navigate to="/login" state={{ workspace: loc.pathname }} replace />;
  return (
    <section className="block">
      <div className="container ws">
        <img src="/yds.png" alt="Yasin Digital Solutions" width="72" />
        <h1>YDS Team Workspace</h1>
        <nav>
          <Link to="/workspace/join">Join a team</Link>
          <Link to="/workspace/my-requests">My requests</Link>
          <Link to="/workspace">My Teams</Link>
          {me.role === "ADMIN" && (
            <Link to={admin + "/requests"}>Manage teams</Link>
          )}
        </nav>
        {loc.pathname.startsWith("/admin") ? (
          me.role === "ADMIN" ? (
            <Review />
          ) : (
            <Navigate to="/workspace" />
          )
        ) : (
          <Student key={loc.pathname} path={loc.pathname} />
        )}
      </div>
    </section>
  );
}
function values(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
}
function Student({ path }: { path: string }) {
  const { me } = useAuth();
  const [message, say] = useState(""),
    [team, select] = useState("");
  const requests = useFeed(student + "/join/my-requests", 60000),
    teams = useFeed(student + "/teams");
  const chat = useFeed(
    team ? student + "/teams/" + team + "/messages" : "",
    7000,
  );
  useEffect(() => {
    if (team && !teams.data.some((t) => t.id === team)) select("");
  }, [teams.data, team]);
  async function submit(e: FormEvent<HTMLFormElement>, action: string) {
    const f = e.currentTarget,
      b = values(e);
    try {
      const result = await post(
        student +
          (action === "send"
            ? "/teams/" + team + "/messages"
            : "/join/" + action),
        b,
      );
      if (action === "send") {
        chat.refresh();
        say("");
      } else if (action === "verify")
        say(
          result.verified
            ? "Email verified. Your request is ready for review."
            : "Invalid or expired verification code.",
        );
      else
        say(
          result.valid
            ? "Your request has been submitted successfully. The YDS administration team will verify your registration and approve your membership."
            : "Invitation unavailable. Check your code.",
        );
      f.reset();
      requests.refresh();
    } catch (e: any) {
      say(e.message);
    }
  }
  return (
    <>
      <p role="status">
        {message || requests.error || teams.error || chat.error}
      </p>
      {path === "/workspace" ? (
        <>
          <h2>My Teams</h2>
          {!teams.data.length && <p>No active teams yet.</p>}
          {teams.data.map((t) => (
            <button key={t.id} className="btn" onClick={() => select(t.id)}>
              {t.name}
            </button>
          ))}
          {team && (
            <article>
              <h3># General</h3>
              {chat.data.map((m) => (
                <p key={m.id}>
                  <strong>{m.user.profile?.fullName || "Member"}</strong> ·{" "}
                  {new Date(m.createdAt).toLocaleString()}
                  <br />
                  {m.body}
                </p>
              ))}
              <form onSubmit={(e) => submit(e, "send")}>
                <input
                  required
                  name="body"
                  maxLength={2000}
                  placeholder="Write a message"
                  aria-label="Message"
                />
                <button>Send</button>
              </form>
            </article>
          )}
        </>
      ) : (
        <>
          {path.endsWith("/join") && (
            <article>
              <h2>Join a team</h2>
              <p>
                Enter the code shared by YDS. Verify your email, then wait for
                an administrator to check your registration and approve access.
              </p>
              <strong>{me?.email}</strong>
              <form onSubmit={(e) => submit(e, "request")}>
                <label>
                  Invitation code
                  <input
                    name="code"
                    required
                    placeholder="YDS-…"
                    autoComplete="off"
                  />
                </label>
                <button>Join Team</button>
              </form>
            </article>
          )}
          {requests.data.some((q) => q.status === "PENDING_VERIFICATION") && (
            <article>
              <h3>Verify your email</h3>
              <p>
                A YDS administrator will send a single-use code to {me?.email}.
                It expires after 15 minutes. Contact YDS for a replacement.
              </p>
              <form onSubmit={(e) => submit(e, "verify")}>
                <input
                  name="token"
                  required
                  autoComplete="one-time-code"
                  aria-label="Email verification code"
                />
                <button>Verify email</button>
              </form>
            </article>
          )}
          <h2>My requests</h2>
          {requests.data.map((q) => (
            <article key={q.id}>
              <strong>{q.team.name}</strong> · {fmtDate(q.createdAt)}
              <p>
                {q.status.replaceAll("_", " ")} · Email{" "}
                {q.emailVerified ? "verified" : "unverified"}{" "}
                {q.reviewedAt && " · " + fmtDate(q.reviewedAt)}
              </p>
              {q.reason}
              {q.status === "APPROVED" &&
                (q.membership &&
                !q.membership.removedAt &&
                teams.data.some((t) => t.name === q.team.name) ? (
                  <Link to="/workspace">Open Workspace</Link>
                ) : (
                  "Access inactive"
                ))}
              {isOpen(q) && (
                <button
                  onClick={() =>
                    post(student + "/join/cancel/" + q.id)
                      .then(requests.refresh)
                      .catch((e) => say(e.message))
                  }
                >
                  Cancel request
                </button>
              )}
            </article>
          ))}
        </>
      )}
    </>
  );
}
async function challenge(q: any) {
  const token = crypto.randomUUID();
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  const digest = Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  await post(admin + "/requests/" + q.id + "/request-verification", { digest });
  window.location.href =
    "mailto:" +
    encodeURIComponent(q.email) +
    "?subject=YDS%20Workspace%20verification&body=" +
    encodeURIComponent(
      "Enter this code in YDS My requests within 15 minutes only if you requested access. Never share this code. " +
        token,
    );
}
function Review() {
  const requests = useFeed(admin + "/requests"),
    teams = useFeed(admin + "/teams"),
    invites = useFeed(admin + "/invitations");
  const [filter, set] = useState<Record<string, string>>({}),
    [detail, open] = useState<any>(),
    [msg, say] = useState(""),
    [code, show] = useState("");
  async function view(id: string) {
    try {
      open(await api(admin + "/requests/" + id));
      document.getElementById("review")?.scrollIntoView();
    } catch (e: any) {
      say(e.message);
    }
  }
  useEffect(() => {
    if (location.hash) view(location.hash.slice(1));
  }, []);
  async function act(fn: () => Promise<any>) {
    try {
      const result = await fn();
      show(result?.code || "");
      say("Saved");
      open(null);
      requests.refresh();
      teams.refresh();
      invites.refresh();
    } catch (e: any) {
      say(e.message);
    }
  }
  const rows = requests.data;
  const match = (q: any) =>
    q.match.startsWith("No ")
      ? "No record"
      : q.match.startsWith("Existing")
        ? "Eligible"
        : "Review required";
  const visible = rows.filter(
    (q) =>
      (!filter.team || filter.team === q.teamId) &&
      (!filter.invite || filter.invite === q.inviteId) &&
      (!filter.date || q.createdAt.startsWith(filter.date)) &&
      (!filter.status ||
        q.status === filter.status ||
        (filter.status === "Pending" && isOpen(q))) &&
      (!filter.record || filter.record === match(q)) &&
      (!filter.email || !q.emailVerified),
  );
  const picker = (key: string, items: string[][]) => (
    <select
      aria-label={key}
      value={filter[key] || ""}
      onChange={(e) => set({ ...filter, [key]: e.target.value })}
    >
      <option value="">All · {key}</option>
      {items.map(([id, name]) => (
        <option key={id} value={id}>
          {name || id}
        </option>
      ))}
    </select>
  );
  const q = detail;
  const decide = (action: string, body = {}) =>
    act(() => post(admin + "/requests/" + q.id + "/" + action, body));
  const issue = (
    teamId: string,
    expiresAt: string,
    maxUses: number | null,
    replace?: string,
  ) =>
    act(() =>
      post(admin + "/invitations", { teamId, expiresAt, maxUses, replace }),
    );
  return (
    <>
      <details>
        <summary>Teams and invitations</summary>
        <form
          onSubmit={(e) => {
            const b = values(e);
            act(() =>
              post(admin + "/teams", {
                name: b.name,
                capacity: Number(b.capacity) || null,
                internshipId: b.internshipId || null,
              }),
            );
          }}
        >
          <input name="name" required placeholder="Team name" />
          <input
            type="number"
            min="1"
            name="capacity"
            placeholder="Capacity (optional)"
          />
          <input name="internshipId" placeholder="Internship ID (optional)" />
          <button>Create team</button>
        </form>
        {teams.data.map((t) => (
          <p key={t.id}>
            {t.name} · {t.capacity || "Unlimited"}{" "}
            <button
              onClick={() =>
                act(() =>
                  post(
                    admin + "/teams/" + t.id,
                    { active: !t.active },
                    "PATCH",
                  ),
                )
              }
            >
              {t.active ? "Archive" : "Restore"}
            </button>
          </p>
        ))}
        <form
          onSubmit={(e) => {
            const b = values(e);
            issue(
              String(b.team),
              new Date(String(b.expiry)).toISOString(),
              Number(b.max) || null,
            );
          }}
        >
          <select name="team" required>
            {teams.data
              .filter((t) => t.active)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
          <label>
            Expires
            <input type="datetime-local" name="expiry" required />
          </label>
          <input
            type="number"
            min="1"
            name="max"
            placeholder="Maximum approvals"
          />
          <button>Generate code</button>
        </form>
        {code && (
          <article>
            Copy now for WhatsApp · {code}{" "}
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(code)
                  .then(() => say("Copied"))
                  .catch(() => say("Select and copy the code manually"))
              }
            >
              Copy
            </button>
          </article>
        )}
        {invites.data.map((i) => (
          <p key={i.id}>
            {i.team.name} · {i.label} · {i.uses}/{i.maxUses || "∞"} · expires{" "}
            {fmtDate(i.expiresAt)}{" "}
            <button onClick={() => set({ invite: i.id })}>Applicants</button>
            {i.revokedAt ? (
              " Revoked"
            ) : (
              <>
                <button
                  onClick={() =>
                    act(() =>
                      post(
                        admin + "/invitations/" + i.id + "/revoke",
                        {},
                        "PATCH",
                      ),
                    )
                  }
                >
                  Revoke
                </button>
                <button
                  onClick={() =>
                    issue(
                      i.team.id,
                      new Date(i.expiresAt).getTime() > Date.now()
                        ? i.expiresAt
                        : new Date(Date.now() + 86400000).toISOString(),
                      i.maxUses,
                      i.id,
                    )
                  }
                >
                  Regenerate (24h if expired)
                </button>
              </>
            )}
          </p>
        ))}
      </details>
      <h2>Membership requests</h2>
      <div className="stats">
        {Object.entries({
          Total: rows.length,
          Pending: rows.filter(isOpen).length,
          Matching: rows.filter((x) => match(x) !== "No record").length,
          Missing: rows.filter((x) => match(x) === "No record").length,
          Approved: rows.filter((x) => x.status === "APPROVED").length,
          Rejected: rows.filter((x) => x.status === "REJECTED").length,
        }).map(([k, n]) => (
          <article key={k}>
            {k}
            <h2>{n}</h2>
          </article>
        ))}
      </div>
      <nav>
        {picker(
          "team",
          teams.data.map((t) => [t.id, t.name]),
        )}
        {picker(
          "invite",
          invites.data.map((i) => [i.id, i.label]),
        )}
        {picker(
          "status",
          [
            "Pending",
            "PENDING_VERIFICATION",
            "PENDING_ADMIN_REVIEW",
            "APPROVED",
            "REJECTED",
            "CANCELLED",
          ].map((x) => [x]),
        )}
        {picker("record", [["Eligible"], ["Review required"], ["No record"]])}
        {picker("email", [["Unverified"]])}
        <input
          aria-label="UTC date"
          type="date"
          value={filter.date || ""}
          onChange={(e) => set({ ...filter, date: e.target.value })}
        />
        <button onClick={() => set({})}>Reset</button>
      </nav>
      <div id="review" role="status">
        {requests.error || teams.error || invites.error || msg}
      </div>
      {q && (
        <article>
          <button onClick={() => open(null)}>Close</button>
          <h3>
            {q.name} · {q.email}
          </h3>
          <p>
            Account {q.userId} · {q.active ? "Active" : "Inactive"} ·{" "}
            {q.emailVerified ? "Verified" : "Unverified"}
          </p>
          <p>
            {q.team.name} · {q.invite.label} ·{" "}
            {q.invite.revokedAt
              ? "Revoked"
              : "Expires " + fmtDate(q.invite.expiresAt)}{" "}
            · {q.status}
          </p>
          {[
            ["Submitted", q],
            ["Current", q.current],
          ].map(([title, a]) => (
            <div key={title}>
              {title} · {a.match}
              {a.records.map((x: any) => (
                <p key={x.id}>
                  {x.source} · {x.id} · {x.status}
                </p>
              ))}
            </div>
          ))}
          <p>Earlier requests ({q.history.length})</p>
          {q.history.map((h: any) => (
            <p key={h.createdAt}>
              {fmtDate(h.createdAt)} · {h.status}{" "}
              {h.membership?.removedAt &&
                "Removed " + fmtDate(h.membership.removedAt)}
            </p>
          ))}
          <p>{q.reason}</p>
          <form key={q.id} onSubmit={(e) => decide("note", values(e))}>
            <textarea
              name="note"
              defaultValue={q.note}
              placeholder="Internal note"
            />
            <button>Save note</button>
          </form>
          {isOpen(q) && (
            <>
              <button
                disabled={
                  !q.emailVerified ||
                  q.status !== "PENDING_ADMIN_REVIEW" ||
                  !q.current.match.startsWith("Existing")
                }
                onClick={() => decide("approve")}
              >
                Approve
              </button>
              <button onClick={() => act(() => challenge(q))}>
                Request verification · open email draft
              </button>
              <p>
                Send the draft from the YDS mailbox only to the account address.
              </p>
              <form onSubmit={(e) => decide("reject", values(e))}>
                <input
                  name="reason"
                  required
                  placeholder="Reason shown to applicant"
                />
                <button>Reject</button>
              </form>
            </>
          )}
          {q.membership &&
            (q.membership.removedAt ? (
              "Access removed"
            ) : (
              <button onClick={() => decide("remove")}>Remove member</button>
            ))}
        </article>
      )}
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              {[
                "Applicant",
                "Team",
                "Invitation",
                "Registration",
                "Email",
                "Record",
                "Requested",
                "Status",
                "Action",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((x) => (
              <tr key={x.id}>
                <td>
                  {x.name}
                  <br />
                  {x.email}
                </td>
                <td>{x.team.name}</td>
                <td>{x.invite.label}</td>
                <td>{x.records.map((a: any) => a.status).join(", ") || "—"}</td>
                <td>{x.emailVerified ? "Verified" : "Unverified"}</td>
                <td>{x.match}</td>
                <td>{fmtDate(x.createdAt)}</td>
                <td>{x.status}</td>
                <td>
                  <button onClick={() => view(x.id)}>Review</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
