import { useState, useRef, useEffect } from "react";
import { api } from "../api";
import { useLoad } from "../ui";
const root = "/admin/email";
const post = (path: string, body: any) =>
  api(root + "/" + path, { method: "POST", body });
const date = (s: string) => new Date(s).toLocaleString();
const list = (s: string) =>
  s
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
const pages = [
  "Email Dashboard",
  "Compose Email",
  "Inbox",
  "Sent Emails",
  "Drafts",
  "Scheduled Emails",
  "Email Templates",
  "Email Automation",
  "Email Logs",
  "Failed Emails",
  "Suppression List",
  "Email Settings",
];
export function MailButton({ label, seed, reload }: any) {
  const [open, set] = useState(false);
  return (
    <>
      <button className="btn sm" onClick={() => set(true)}>
        {label}
      </button>
      {open && (
        <Mail
          seed={seed}
          close={(refresh: boolean) => {
            set(false);
            if (refresh) reload?.();
          }}
        />
      )}
    </>
  );
}
function History({ filter }: { filter: string }) {
  const [skip, page] = useState(0);
  const { data, error, reload } = useLoad(
    () => api<any[]>(root + "/jobs?" + filter + "&skip=" + skip),
    [filter, skip],
  );
  return (
    <>
      <button className="btn sm" onClick={reload}>
        Refresh history
      </button>
      {error && String(error)}
      {data?.length === 0 && <p>No emails here yet.</p>}
      {data?.map((j) => (
        <details
          key={j.id}
          style={{ padding: "1em 0", overflowWrap: "anywhere" }}
        >
          <summary>
            {j.status} · {j.recipient} · {j.subject}
          </summary>
          <p>
            {j.adminName} ({j.role}, {j.adminId}) confirmed {j.workflow} ·{" "}
            {j.category} · {date(j.createdAt)}
          </p>
          <p>
            {j.applicationId || j.certificateId} · Scheduled{" "}
            {date(j.scheduledAt)} · Attempts {j.attempts}{" "}
            {j.sentAt && " · Submitted " + date(j.sentAt)} {j.messageId}
          </p>
          <p>
            CC {j.copies.cc.join(", ")} · BCC {j.copies.bcc.join(", ")}
          </p>
          <pre style={{ whiteSpace: "pre-wrap" }}>{j.text}</pre>
          {j.events.map((e: any) => (
            <p key={e.id}>
              {date(e.createdAt)} · {e.status} · {e.detail}
            </p>
          ))}
          {["FAILED", "QUEUED"].includes(j.status) && (
            <button
              className="btn"
              onClick={async () => {
                const retry = j.status === "FAILED";
                if (
                  confirm(
                    retry
                      ? "Confirm the provider did not accept this email before retrying. Retry now?"
                      : "Cancel this queued email?",
                  )
                )
                  try {
                    await post(retry ? "retry" : "cancel", { id: j.id });
                    reload();
                  } catch (e) {
                    alert(e);
                  }
              }}
            >
              {j.status === "FAILED" ? "Retry" : "Cancel email"}
            </button>
          )}
        </details>
      ))}
      {skip > 0 && (
        <button className="btn" onClick={() => page(skip - 20)}>
          Previous
        </button>
      )}
      {data?.length === 20 && (
        <button className="btn" onClick={() => page(skip + 20)}>
          Next
        </button>
      )}
    </>
  );
}
function Composer({ data, seed, done, editing }: any) {
  const options = data.templates.filter(
    (t: any) =>
      editing ||
      seed.workflow === t.workflow ||
      (!["APPROVED", "REJECTED", "Certificate"].includes(t.workflow) &&
        !["APPROVED", "REJECTED", "Certificate"].includes(seed.workflow)),
  );
  const pick = (workflow: string) => {
    const { subject, body } = options.find((t: any) => t.workflow === workflow);
    return { workflow, subject, body };
  };
  const [m, set] = useState<any>(() => ({
    id: crypto.randomUUID(),
    to: "",
    cc: "",
    bcc: "",
    ...pick(seed.workflow || "Custom"),
    ...seed,
  }));
  const [preview, show] = useState<any>(),
    [busy, lock] = useState(false),
    [error, warn] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const update = (v: any) => {
    show(null);
    set({ ...m, ...v });
  };
  const decision = ["APPROVED", "REJECTED"].includes(m.workflow);
  const linked = m.applicationId || m.certificateId;
  const field = (k: string, label: string, readOnly = false) => (
    <label>
      {label}
      <input
        value={m[k] || ""}
        readOnly={readOnly}
        onChange={(e) => update({ [k]: e.target.value })}
      />
    </label>
  );
  const submit = async (action: string) => {
    lock(true);
    warn("");
    try {
      const { title, ...fields } = m;
      const body = {
        ...fields,
        cc: list(m.cc),
        bcc: list(m.bcc),
        confirmed: action === "send" || action === "test",
        test: action === "test",
      };
      const targets = [m.to, ...body.cc, ...body.bcc];
      if (action === "template") {
        await post(action, m);
        return done("Template saved");
      }
      if (action === "preview") return show(await post(action, body));
      if (action === "draft") {
        await post(action, body);
        return done("Draft saved. No decision applied.");
      }
      const summary =
        action === "test"
          ? "Test only to " + data.me.email
          : action === "silent"
            ? "Apply " + m.workflow + " without email"
            : (decision ? "Apply " + m.workflow + " now and " : "") +
              "Queue " +
              m.subject +
              " for " +
              targets.length +
              " recipient(s) · " +
              targets.join(", ") +
              (m.scheduled ? " · " + date(m.scheduled) : "");
      if (!confirm(summary + "?")) return;
      if (decision && action !== "test")
        await api("/admin/applications/" + m.applicationId, {
          method: "PATCH",
          body: {
            status: m.workflow,
            mentorId: m.mentorId || undefined,
            email: action === "silent" ? undefined : body,
          },
        });
      else await post("queue", body);
      if (action === "test") return warn("Test queued for your account.");
      done(
        action === "silent"
          ? "Decision saved"
          : "Queued. Check Email Logs for the provider result.",
      );
    } catch (e) {
      warn(String(e));
    } finally {
      lock(false);
    }
  };
  return (
    <fieldset
      disabled={busy}
      style={{ border: 0, minWidth: 0, padding: 0, display: "grid", gap: 12 }}
    >
      <label>
        Template
        <select
          value={m.workflow}
          onChange={(e) => update(pick(e.target.value))}
        >
          {options.map((t: any) => (
            <option key={t.workflow}>{t.workflow}</option>
          ))}
        </select>
      </label>
      <small>
        From Yasin Digital Solutions · From and reply-to
        info@yasindigitalsolutions.space ·{" "}
        {data.me.profile?.fullName || data.me.email}
      </small>
      {linked && (
        <strong>
          {m.name} · {m.title} · {linked} {m.certificateId && " · PDF attached"}
        </strong>
      )}
      {!editing && (
        <>
          {field("to", "To", !!linked)}
          {!linked && (
            <>
              {field("name", "Recipient name")}
              {field("cc", "CC (comma separated)")}
              {field("bcc", "BCC (comma separated)")}
            </>
          )}
          {["Interview", "Reschedule"].includes(m.workflow) && (
            <div className="row">
              {field("interviewDate", "Interview date")}
              {field("interviewTime", "Time and zone")}
            </div>
          )}
        </>
      )}
      {field("subject", "Subject")}
      <div className="row">
        {[
          ["Bold", "**", "**"],
          ["Italic", "*", "*"],
          ["Underline", "<u>", "</u>"],
          ["List", "\n- ", ""],
          ["Link", "[", "](https://)"],
        ].map(([label, left, right]) => (
          <button
            className="btn sm"
            key={label}
            onClick={() => {
              const el = ref.current!;
              el.setRangeText(
                left +
                  (el.value.slice(el.selectionStart, el.selectionEnd) ||
                    "text") +
                  right,
              );
              update({ body: el.value });
              el.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <label>
        Message and signature
        <textarea
          rows={11}
          ref={ref}
          value={m.body}
          onChange={(e) => update({ body: e.target.value })}
        />
      </label>
      {editing ? (
        <button className="btn primary" onClick={() => submit("template")}>
          Save template
        </button>
      ) : (
        <>
          <label>
            Optional plain text attachment · 30 KB
            <input
              type="file"
              accept=".txt"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f || f.size > 30000 || !f.name.endsWith(".txt")) {
                  update({ attachment: undefined });
                  return warn("Choose a .txt file up to 30 KB");
                }
                update({ attachment: await f.text() });
              }}
            />
          </label>
          {m.attachment && (
            <button
              className="btn"
              onClick={() => update({ attachment: undefined })}
            >
              Remove notes.txt
            </button>
          )}
          <label>
            Schedule in local time (optional)
            <input
              type="datetime-local"
              value={
                m.scheduled
                  ? new Date(
                      Date.parse(m.scheduled) -
                        new Date(m.scheduled).getTimezoneOffset() * 60000,
                    )
                      .toISOString()
                      .slice(0, 16)
                  : ""
              }
              onChange={(e) =>
                update({
                  scheduled: e.target.value
                    ? new Date(e.target.value).toISOString()
                    : undefined,
                })
              }
            />
          </label>
          {!linked && (
            <label>
              <input
                type="checkbox"
                checked={m.marketing || m.workflow === "Announcement" || false}
                disabled={m.workflow === "Announcement"}
                onChange={(e) => update({ marketing: e.target.checked })}
              />{" "}
              Marketing · consent required
            </label>
          )}
          {preview && (
            <>
              <strong>{preview.subject}</strong>
              <iframe
                title="Email preview"
                sandbox=""
                style={{ width: "100%", height: 330, background: "white" }}
                srcDoc={preview.html}
              />
              <details>
                <summary>Plain text</summary>
                <pre style={{ whiteSpace: "pre-wrap" }}>{preview.text}</pre>
              </details>
            </>
          )}
          <div className="row">
            <button className="btn" onClick={() => submit("preview")}>
              Preview
            </button>
            <button className="btn" onClick={() => submit("draft")}>
              Save Draft
            </button>
            {!m.certificateId && (
              <button className="btn" onClick={() => submit("test")}>
                Send test to me
              </button>
            )}
            {decision && (
              <button className="btn" onClick={() => submit("silent")}>
                Decide without email
              </button>
            )}
            <button
              className="btn primary"
              disabled={!preview}
              onClick={() => submit("send")}
            >
              {decision
                ? m.workflow === "APPROVED"
                  ? "Send Approval Email"
                  : "Send Rejection Email"
                : "Confirm send"}
            </button>
          </div>
        </>
      )}
      <button className="btn" onClick={() => done("")}>
        Cancel
      </button>
      <span role="status">{error}</span>
    </fieldset>
  );
}
export function Mail({ seed, close }: any) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [page, go] = useState(seed?.history ? 8 : seed ? 1 : 0),
    [draft, open] = useState<any>(seed || {}),
    [notice, set] = useState("");
  const { data: d, error, reload } = useLoad(() => api(root));
  const done = (msg: string) => {
    if (close) {
      if (msg) alert(msg);
      close(!!msg);
    } else {
      set(msg);
      go(0);
      open({});
      reload();
    }
  };
  async function run(path: string, body: any) {
    try {
      await post(path, body);
      set(path === "verify" ? "SMTP connection verified" : "Saved");
      reload();
    } catch (e) {
      set(String(e));
    }
  }
  const panel = (
    <div style={{ overflowWrap: "anywhere" }}>
      {close ? (
        <button className="btn sm" onClick={() => close(false)}>
          Close
        </button>
      ) : (
        <div className="row">
          {pages.map((p, i) => (
            <button
              key={p}
              className={"btn sm " + (page === i ? "primary" : "")}
              onClick={() => {
                go(i);
                set("");
                open({});
                reload();
              }}
            >
              {p}
            </button>
          ))}
        </div>
      )}
      <h3>{pages[page]}</h3>
      <p role="status">{error ? String(error) : notice}</p>
      {d && (
        <>
          {!d.worker && (
            <p>Worker offline or starting. Queued messages will wait.</p>
          )}
          {page === 0 && (
            <>
              <h3>
                {d.today} accepted today · {d.month} this month (UTC)
              </h3>
              <p>
                {d.quota.daily} recipients remaining over 24 hours ·{" "}
                {d.quota.minute} this minute{" "}
                {d.quota.daily < 50 && " · Low allowance"}
              </p>
              <p>
                {d.draftCount} personal drafts · {d.scheduled} scheduled
              </p>
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead>
                    <tr>
                      <th>Workflow group</th>
                      {[
                        "Accepted",
                        "Queued",
                        "Processing",
                        "Failed",
                        "Cancelled",
                      ].map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      "TRANSACTIONAL",
                      "ADMINISTRATIVE",
                      "MARKETING",
                      "TEST",
                    ].map((c) => (
                      <tr key={c}>
                        <td>{c}</td>
                        {[
                          "ACCEPTED",
                          "QUEUED",
                          "PROCESSING",
                          "FAILED",
                          "CANCELLED",
                        ].map((s) => (
                          <td key={s}>
                            {d.stats.find(
                              (v: any) => v.category === c && v.status === s,
                            )?._count || 0}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Provider acceptance does not confirm delivery. Delivery, bounce
                and complaint events unavailable.
              </p>
            </>
          )}
          {(page === 1 || page === 6) && (
            <Composer
              key={page}
              data={d}
              seed={draft}
              editing={page === 6}
              done={done}
            />
          )}
          {page === 2 && (
            <p>
              Inbox integration pending.{" "}
              <a
                href="https://mail.hostinger.com/"
                target="_blank"
                rel="noreferrer"
              >
                Open Hostinger webmail
              </a>
            </p>
          )}
          {page === 4 &&
            (d.drafts.length
              ? d.drafts.map(({ data: m }: any) => (
                  <button
                    key={m.id}
                    className="btn"
                    onClick={() => {
                      open({
                        ...m,
                        cc: m.cc.join(", "),
                        bcc: m.bcc.join(", "),
                      });
                      go(1);
                    }}
                  >
                    {m.subject} · {m.to}
                  </button>
                ))
              : "No drafts yet.")}
          {[3, 5, 8, 9].includes(page) && (
            <History
              key={page}
              filter={
                seed?.history
                  ? "applicationId=" + seed.history
                  : page === 3
                    ? "status=ACCEPTED"
                    : page === 5
                      ? "status=QUEUED&scheduled=1"
                      : page === 9
                        ? "status=FAILED"
                        : ""
              }
            />
          )}
          {page === 7 && (
            <>
              <p>
                Registration and submission off. ADMIN only. All workflows
                require confirmation.
              </p>
              {d.templates.map((t: any) => (
                <p key={t.workflow}>
                  <button
                    className="btn sm"
                    onClick={() =>
                      run("configure", {
                        workflow: t.workflow,
                        enabled: !t.enabled,
                      })
                    }
                  >
                    {t.enabled ? "Disable" : "Enable"}
                  </button>{" "}
                  {t.workflow} · {t.subject}
                </p>
              ))}
            </>
          )}
          {page === 10 && <Preferences run={run} key={notice} />}
          {page === 11 && (
            <>
              <p>
                Database connected · Provider {d.provider || "disabled"} ·
                Recipient {d.recipientSet ? "set" : "unset"} · Settings{" "}
                {d.configured ? "configured" : "incomplete"} · Worker{" "}
                {d.worker ? "running" : "offline"}
              </p>
              {d.provider === "resend" && (
                <p>
                  Configuration checks do not verify API access or sender domain
                  ownership.
                </p>
              )}
              {d.provider === "smtp" && (
                <button className="btn" onClick={() => run("verify", {})}>
                  Test SMTP connection
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
  return close ? (
    <dialog
      ref={dialog}
      onCancel={() => close(false)}
      style={{
        width: "min(720px,95vw)",
        maxHeight: "90vh",
        background: "#102039",
        color: "white",
        borderRadius: 16,
      }}
    >
      {panel}
    </dialog>
  ) : (
    panel
  );
}
function Preferences({ run }: any) {
  const { data, error } = useLoad(() => api<any[]>(root + "/suppression"));
  const [email, to] = useState(""),
    [note, reason] = useState("");
  return (
    <>
      <input
        aria-label="Email"
        placeholder="Email"
        value={email}
        onChange={(e) => to(e.target.value)}
      />
      <input
        aria-label="Evidence"
        placeholder="Reason or documented opt-in reference"
        value={note}
        onChange={(e) => reason(e.target.value)}
      />
      {["suppress", "consent"].map((k) => (
        <button
          className="btn"
          key={k}
          onClick={() =>
            confirm("Record " + k + " for " + email + "?") &&
            run(k, { email, note })
          }
        >
          {k === "suppress" ? "Suppress address" : "Record marketing consent"}
        </button>
      ))}
      {error && String(error)}
      {data?.map((e) => (
        <p key={e.email}>
          {e.email} · {e.reason}
        </p>
      ))}
    </>
  );
}
