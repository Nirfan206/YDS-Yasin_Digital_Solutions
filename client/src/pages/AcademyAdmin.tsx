
import { FormEvent, useMemo, useState } from "react";
import {
  api,
  apiUrl,
  getToken,
  fmtDate,
} from "../api";
import {
  Badge,
  Empty,
  ErrorBox,
  Loading,
  useLoad,
  useToast,
  tone,
} from "../ui";
import {
  BookOpen,
  Users,
  CreditCard,
  Award,
  Settings as SettingsIcon,
  BriefcaseBusiness,
  FileCheck,
  Plus,
  Search,
  Pencil,
  Eye,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Archive,
  RotateCcw,
  Upload,
  Video,
  FileText,
  ClipboardList,
  Clock,
  CheckCircle2,
  XCircle,
  Save,
  X,
  Layers,
  GraduationCap,
  ListChecks,
  Trash2,
  ExternalLink,
} from "lucide-react";

const tabs = [
  { name: "Courses", icon: BookOpen },
  { name: "Payments", icon: CreditCard },
  { name: "Internships", icon: BriefcaseBusiness },
  { name: "Submissions", icon: FileCheck },
  { name: "Certificates", icon: Award },
  { name: "Settings", icon: SettingsIcon },
];

const panelStyle: React.CSSProperties = {
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: 16,
  padding: 20,
  minWidth: 0,
};

const fieldStyle: React.CSSProperties = {
  display: "grid",
  gap: 6,
  minWidth: 0,
  fontSize: 13,
  fontWeight: 650,
};

const gridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))",
  gap: 16,
};

const fullFormStyle: React.CSSProperties = {
  width: "100%",
  maxWidth: "none",
  margin: "14px 0",
  display: "grid",
  gap: 16,
};

const secondaryButton: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 7,
};

const iconButton: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minWidth: 34,
  minHeight: 34,
  padding: "6px 9px",
};

async function upload(file: File, kind: string) {
  const response = await fetch(
    apiUrl(`/academy/upload?kind=${kind}`),
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${getToken()}`,
        "Content-Type": file.type,
      },
      body: file,
    }
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.error || "Upload failed");
  }

  return result.key as string;
}

function useAction() {
  const toast = useToast();

  return async (
    fn: () => Promise<any>,
    done?: () => void
  ) => {
    try {
      await fn();
      toast("Saved");
      done?.();
    } catch (error: any) {
      toast(error.message || "Something went wrong", "err");
    }
  };
}

function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: 14,
        marginBottom: 22,
      }}
    >
      <div>
        <h2 style={{ margin: 0, fontSize: 25 }}>{title}</h2>
        {description && (
          <p className="muted" style={{ margin: "5px 0 0" }}>
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label style={fieldStyle}>
      <span>{label}</span>
      {children}
      {hint && (
        <small className="muted" style={{ fontWeight: 400 }}>
          {hint}
        </small>
      )}
    </label>
  );
}

function AdminStat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  icon: any;
}) {
  return (
    <div style={panelStyle}>
      <div
        className="row"
        style={{ justifyContent: "space-between" }}
      >
        <span className="muted" style={{ fontSize: 13 }}>
          {label}
        </span>
        <Icon size={20} color="var(--brand)" />
      </div>
      <div
        style={{
          fontSize: 27,
          fontWeight: 800,
          marginTop: 8,
          color: "var(--text)",
        }}
      >
        {value}
      </div>
    </div>
  );
}

export function AcademyAdmin() {
  const [tab, setTab] = useState("Courses");

  return (
    <section
      style={{
        width: "100%",
        maxWidth: 1440,
        margin: "0 auto",
        padding: "28px 18px 60px",
      }}
    >
      <div
        style={{
          marginBottom: 24,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <div
            className="row"
            style={{ gap: 9, color: "var(--brand)" }}
          >
            <GraduationCap size={24} />
            <span style={{ fontWeight: 800 }}>YDS ACADEMY</span>
          </div>
          <h1 style={{ fontSize: 30, margin: "6px 0 0" }}>
            Academy Administration
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            Manage courses, students, payments and learning programmes.
          </p>
        </div>
        <Badge tone="good">Admin workspace</Badge>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))",
          gap: 8,
          padding: 8,
          background: "var(--bg2)",
          border: "1px solid var(--border)",
          borderRadius: 14,
          marginBottom: 24,
        }}
      >
        {tabs.map(({ name, icon: Icon }) => (
          <button
            key={name}
            aria-pressed={tab === name}
            className={tab === name ? "btn primary" : "btn"}
            onClick={() => setTab(name)}
            style={{
              justifyContent: "flex-start",
              borderRadius: 10,
              minHeight: 43,
            }}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>

      {tab === "Courses" && <Courses />}
      {tab === "Payments" && <Payments />}
      {tab === "Internships" && <Batches />}
      {tab === "Submissions" && <Submissions />}
      {tab === "Certificates" && <Certificates />}
      {tab === "Settings" && <Settings />}
    </section>
  );
}

// --------------------------------------------------
// COURSE MANAGEMENT
// --------------------------------------------------

function Courses() {
  const toast = useToast();

  const {
    data,
    loading,
    error,
    reload,
  } = useLoad(() => api<any[]>("/admin/academy/courses"));

  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<any>(null);
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  async function action(
    path: string,
    method: string,
    body?: unknown
  ) {
    try {
      await api(path, { method, body });
      toast("Saved");
      reload();
    } catch (error: any) {
      toast(error.message, "err");
    }
  }

  const rows = useMemo(() => {
    return (data || []).filter((course: any) =>
      `${course.title} ${course.category} ${course.slug}`
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    );
  }, [data, search]);

  const published = rows.filter(
    (course: any) => course.published && !course.archived_at
  ).length;

  const drafts = rows.filter(
    (course: any) => !course.published && !course.archived_at
  ).length;

  return (
    <section>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
          gap: 12,
          marginBottom: 24,
        }}
      >
        <AdminStat
          label="Total courses"
          value={rows.length}
          icon={BookOpen}
        />
        <AdminStat
          label="Published"
          value={published}
          icon={CheckCircle2}
        />
        <AdminStat
          label="Drafts"
          value={drafts}
          icon={FileText}
        />
      </div>

      <SectionHeading
        title="Course management"
        description="Create, edit, publish and organize your Academy courses."
        action={
          <button
            className="btn primary"
            onClick={() => {
              setEditing(null);
              setCreating(true);
            }}
          >
            <Plus size={16} />
            Create course
          </button>
        }
      />

      <div
        style={{
          ...panelStyle,
          marginBottom: 20,
          padding: 12,
        }}
      >
        <div className="row">
          <Search size={18} className="muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search courses by title, category or slug..."
            style={{
              border: 0,
              background: "transparent",
              outline: "none",
              boxShadow: "none",
            }}
          />
        </div>
      </div>

      {creating && (
        <CourseEditor
          onCancel={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            reload();
          }}
        />
      )}

      {editing && (
        <CourseEditor
          course={editing}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox text={error} />
      ) : !rows.length ? (
        <Empty text="No courses found." />
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,330px),1fr))",
            gap: 18,
          }}
        >
          {rows.map((course: any) => (
            <article
              key={course.id}
              className="card"
              style={{ padding: 0, overflow: "hidden" }}
            >
              <div
                style={{
                  height: 145,
                  background:
                    "linear-gradient(135deg,var(--bg2),var(--card))",
                  display: "grid",
                  placeItems: "center",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                {course.thumbnail_url ? (
                  <img
                    src={course.thumbnail_url}
                    alt={course.title}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                    }}
                  />
                ) : (
                  <BookOpen
                    size={48}
                    color="var(--brand)"
                    strokeWidth={1.4}
                  />
                )}
              </div>

              <div style={{ padding: 18 }}>
                <div
                  className="row"
                  style={{
                    justifyContent: "space-between",
                    alignItems: "start",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: 0 }}>{course.title}</h3>
                    <p
                      className="muted"
                      style={{ margin: "5px 0", fontSize: 13 }}
                    >
                      {course.category} · {course.difficulty || "beginner"}
                    </p>
                  </div>

                  <Badge
                    tone={
                      course.archived_at
                        ? "bad"
                        : course.published
                          ? "good"
                          : ""
                    }
                  >
                    {course.archived_at
                      ? "Archived"
                      : course.published
                        ? "Published"
                        : "Draft"}
                  </Badge>
                </div>

                <p
                  className="muted"
                  style={{
                    fontSize: 13,
                    minHeight: 42,
                  }}
                >
                  {course.description}
                </p>

                <div
                  className="row"
                  style={{
                    justifyContent: "space-between",
                    borderTop: "1px solid var(--border)",
                    paddingTop: 12,
                    fontSize: 13,
                  }}
                >
                  <span>₹{Number(course.price).toFixed(2)}</span>
                  <span>
                    {course.modules?.filter(
                      (module: any) => !module.archived_at
                    ).length || 0}{" "}
                    modules
                  </span>
                  <span>
                    {course.estimated_duration_minutes || 0} min
                  </span>
                </div>

                <div
                  className="row"
                  style={{ marginTop: 16 }}
                >
                  <button
                    className="btn sm"
                    onClick={() => {
                      setCreating(false);
                      setEditing(course);
                    }}
                  >
                    <Pencil size={14} />
                    Edit
                  </button>

                  <button
                    className="btn sm"
                    onClick={() =>
                      setExpanded(
                        expanded === course.id ? null : course.id
                      )
                    }
                  >
                    <Layers size={14} />
                    Curriculum
                  </button>

                  <button
                    className="btn sm"
                    onClick={() => setPreviewId(course.id)}
                  >
                    <Eye size={14} />
                    Preview
                  </button>
                </div>

                <div
                  className="row"
                  style={{ marginTop: 9 }}
                >
                  {!course.archived_at && (
                    <button
                      className="btn sm"
                      onClick={() =>
                        action(
                          `/admin/academy/courses/${course.id}`,
                          "PATCH",
                          { published: !course.published }
                        )
                      }
                    >
                      {course.published ? "Unpublish" : "Publish"}
                    </button>
                  )}

                  {course.archived_at ? (
                    <button
                      className="btn sm"
                      onClick={() =>
                        action(
                          `/admin/academy/courses/${course.id}/restore`,
                          "POST",
                          {}
                        )
                      }
                    >
                      <RotateCcw size={14} />
                      Restore
                    </button>
                  ) : (
                    <button
                      className="btn sm danger"
                      onClick={() =>
                        window.confirm(
                          "Archive this course? Existing enrollments, progress, submissions and certificates will be preserved."
                        ) &&
                        action(
                          `/admin/academy/courses/${course.id}/archive`,
                          "POST",
                          {}
                        )
                      }
                    >
                      <Archive size={14} />
                      Archive
                    </button>
                  )}
                </div>

                {expanded === course.id && (
                  <Builder course={course} reload={reload} />
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {previewId && (
        <CourseStudentPreview
          courseId={previewId}
          onClose={() => setPreviewId(null)}
        />
      )}
    </section>
  );
}

// --------------------------------------------------
// COURSE EDITOR
// --------------------------------------------------

function CourseEditor({
  course,
  onCancel,
  onSaved,
}: {
  course?: any;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const image = useLoad(
    () =>
      course?.thumbnail_key
        ? api<any>("/academy/files/sign", {
            method: "POST",
            body: { key: course.thumbnail_key },
          }).then((result) => result.url)
        : Promise.resolve(null),
    [course?.thumbnail_key]
  );

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const fields = new FormData(event.currentTarget);
    setBusy(true);

    try {
      const file = fields.get("thumbnail") as File;

      const thumbnail_key = file?.size
        ? await upload(file, "thumbnail")
        : course?.thumbnail_key || null;

      const payload = {
        title: String(fields.get("title")),
        slug: String(fields.get("slug")),
        category: String(fields.get("category")),
        description: String(fields.get("description")),
        learning_objectives: String(fields.get("objectives"))
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean),
        difficulty: String(fields.get("difficulty")),
        estimated_duration_minutes: Number(fields.get("duration")),
        price: Number(fields.get("price")),
        thumbnail_key,
      };

      await api(
        course
          ? `/admin/academy/courses/${course.id}`
          : "/admin/academy/courses",
        {
          method: course ? "PATCH" : "POST",
          body: payload,
        }
      );

      toast(course ? "Course updated" : "Course created");
      onSaved();
    } catch (error: any) {
      toast(error.message, "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="card"
      onSubmit={save}
      style={fullFormStyle}
    >
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h2 style={{ margin: 0 }}>
            {course ? "Edit course" : "Create new course"}
          </h2>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            Configure course information and student learning objectives.
          </p>
        </div>
        <button
          type="button"
          className="btn sm"
          onClick={onCancel}
        >
          <X size={15} />
          Close
        </button>
      </div>

      <div style={gridStyle}>
        <Field label="Course title">
          <input
            name="title"
            defaultValue={course?.title}
            required
            maxLength={160}
            placeholder="Example: Python Programming"
          />
        </Field>

        <Field label="Course slug" hint="Lowercase letters and hyphens only.">
          <input
            name="slug"
            defaultValue={course?.slug}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            required
            maxLength={180}
            placeholder="python-programming"
          />
        </Field>

        <Field label="Category">
          <input
            name="category"
            defaultValue={course?.category}
            required
            maxLength={100}
            placeholder="Programming"
          />
        </Field>

        <Field label="Difficulty">
          <select
            name="difficulty"
            defaultValue={course?.difficulty || "beginner"}
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
        </Field>

        <Field label="Estimated duration (minutes)">
          <input
            name="duration"
            type="number"
            min="0"
            max="100000"
            defaultValue={course?.estimated_duration_minutes || 0}
            required
          />
        </Field>

        <Field label="Price (₹)">
          <input
            name="price"
            type="number"
            min="0"
            max="1000000"
            step="0.01"
            defaultValue={course?.price || 0}
            required
          />
        </Field>
      </div>

      <Field label="Course description">
        <textarea
          name="description"
          defaultValue={course?.description}
          required
          maxLength={10000}
          placeholder="Describe what students will learn..."
          style={{ minHeight: 130 }}
        />
      </Field>

      <Field
        label="Learning objectives"
        hint="Enter one learning objective per line."
      >
        <textarea
          name="objectives"
          defaultValue={(course?.learning_objectives || []).join("\n")}
          maxLength={15000}
          placeholder={
            "Understand Python fundamentals\nBuild Python applications\nWork with data structures"
          }
          style={{ minHeight: 120 }}
        />
      </Field>

      <div style={panelStyle}>
        <div className="row">
          <Upload size={18} color="var(--brand)" />
          <strong>Course thumbnail</strong>
        </div>

        <Field label="Upload image">
          <input
            name="thumbnail"
            type="file"
            accept="image/png,image/jpeg,image/webp"
          />
        </Field>

        {course?.thumbnail_key &&
          (image.loading ? (
            <Loading />
          ) : image.error ? (
            <ErrorBox text={image.error} />
          ) : (
            image.data && (
              <img
                src={image.data}
                alt={`${course.title} thumbnail`}
                style={{
                  width: 220,
                  maxWidth: "100%",
                  borderRadius: 12,
                  marginTop: 12,
                }}
              />
            )
          ))}
      </div>

      <div className="row">
        <button className="btn primary" disabled={busy}>
          <Save size={15} />
          {busy ? "Saving..." : "Save course"}
        </button>

        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

// --------------------------------------------------
// CURRICULUM BUILDER
// --------------------------------------------------

function Builder({
  course,
  reload,
}: {
  course: any;
  reload: () => void;
}) {
  const toast = useToast();

  const [editingModule, setEditingModule] = useState<string | null>(null);
  const [editingLesson, setEditingLesson] = useState<string | null>(null);
  const [previewLesson, setPreviewLesson] = useState<any>(null);
  const [addingModule, setAddingModule] = useState(false);
  const [addingLesson, setAddingLesson] = useState<string | null>(null);
  const [openModules, setOpenModules] = useState<string[]>([]);

  async function act(
    path: string,
    method: string,
    body?: unknown
  ) {
    try {
      await api(path, { method, body });
      toast("Saved");
      reload();
    } catch (error: any) {
      toast(error.message, "err");
    }
  }

  async function reorder(
    path: string,
    ids: string[],
    index: number,
    delta: number
  ) {
    const next = [...ids];
    const target = index + delta;

    if (target < 0 || target >= next.length) return;

    [next[index], next[target]] = [next[target], next[index]];

    await act(
      path,
      "PUT",
      path.includes("/modules/order")
        ? { module_ids: next }
        : { lesson_ids: next }
    );
  }

  const activeModules = (course.modules || [])
    .filter((module: any) => !module.archived_at)
    .sort((a: any, b: any) => a.position - b.position);

  function toggleModule(id: string) {
    setOpenModules((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  }

  return (
    <section
      style={{
        marginTop: 18,
        padding: 16,
        background: "var(--bg2)",
        border: "1px solid var(--border)",
        borderRadius: 14,
      }}
    >
      <div
        className="row"
        style={{ justifyContent: "space-between", marginBottom: 16 }}
      >
        <div>
          <h3 style={{ margin: 0 }}>Curriculum builder</h3>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Organize modules and lessons in learning order.
          </p>
        </div>

        <button
          className="btn sm primary"
          onClick={() => {
            setAddingModule(!addingModule);
            setEditingModule(null);
          }}
        >
          <Plus size={14} />
          Add module
        </button>
      </div>

      {addingModule && (
        <ModuleEditor
          courseId={course.id}
          onSaved={() => {
            setAddingModule(false);
            reload();
          }}
        />
      )}

      {!activeModules.length && (
        <Empty text="No active modules yet. Create your first module." />
      )}

      {activeModules.map((module: any, moduleIndex: number) => {
        const lessons = (module.lessons || [])
          .filter((lesson: any) => !lesson.archived_at)
          .sort((a: any, b: any) => a.position - b.position);

        const archivedLessons = (module.lessons || []).filter(
          (lesson: any) => lesson.archived_at
        );

        const modulePath =
          `/admin/academy/courses/${course.id}/modules/${module.id}`;

        const isOpen = openModules.includes(module.id);

        return (
          <article
            key={module.id}
            style={{
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              marginBottom: 12,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
                padding: 14,
              }}
            >
              <button
                type="button"
                onClick={() => toggleModule(module.id)}
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  border: 0,
                  padding: 0,
                  background: "transparent",
                  color: "var(--text)",
                  textAlign: "left",
                  cursor: "pointer",
                  minWidth: 160,
                }}
              >
                {isOpen ? (
                  <ChevronDown size={19} />
                ) : (
                  <ChevronRight size={19} />
                )}
                <Layers size={19} color="var(--brand)" />
                <span>
                  <strong>
                    Module {moduleIndex + 1}: {module.title}
                  </strong>
                  <span
                    className="muted"
                    style={{ display: "block", fontSize: 12 }}
                  >
                    {lessons.length} lessons ·{" "}
                    {module.estimated_duration_minutes || 0} minutes
                  </span>
                </span>
              </button>

              <div className="row">
                <Badge tone={module.published ? "good" : ""}>
                  {module.published ? "Published" : "Draft"}
                </Badge>

                <button
                  className="btn sm"
                  style={iconButton}
                  disabled={moduleIndex === 0}
                  title="Move module up"
                  onClick={() =>
                    reorder(
                      `/admin/academy/courses/${course.id}/modules/order`,
                      activeModules.map((item: any) => item.id),
                      moduleIndex,
                      -1
                    )
                  }
                >
                  <ChevronUp size={15} />
                </button>

                <button
                  className="btn sm"
                  style={iconButton}
                  disabled={moduleIndex === activeModules.length - 1}
                  title="Move module down"
                  onClick={() =>
                    reorder(
                      `/admin/academy/courses/${course.id}/modules/order`,
                      activeModules.map((item: any) => item.id),
                      moduleIndex,
                      1
                    )
                  }
                >
                  <ChevronDown size={15} />
                </button>

                <button
                  className="btn sm"
                  onClick={() =>
                    setEditingModule(
                      editingModule === module.id ? null : module.id
                    )
                  }
                >
                  <Pencil size={13} />
                  Edit
                </button>
              </div>
            </div>

            {editingModule === module.id && (
              <div style={{ padding: "0 14px 14px" }}>
                <ModuleEditor
                  courseId={course.id}
                  module={module}
                  onSaved={() => {
                    setEditingModule(null);
                    reload();
                  }}
                />
              </div>
            )}

            {isOpen && (
              <div
                style={{
                  padding: 14,
                  borderTop: "1px solid var(--border)",
                }}
              >
                <div
                  className="row"
                  style={{ justifyContent: "space-between", marginBottom: 12 }}
                >
                  <strong>Lessons</strong>

                  <button
                    className="btn sm primary"
                    onClick={() => {
                      setAddingLesson(
                        addingLesson === module.id ? null : module.id
                      );
                      setEditingLesson(null);
                    }}
                  >
                    <Plus size={14} />
                    Add lesson
                  </button>
                </div>

                {addingLesson === module.id && (
                  <LessonEditor
                    courseId={course.id}
                    module={module}
                    onSaved={() => {
                      setAddingLesson(null);
                      reload();
                    }}
                  />
                )}

                {!lessons.length && (
                  <Empty text="No lessons in this module." />
                )}

                {lessons.map((lesson: any, lessonIndex: number) => (
                  <div key={lesson.id}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 12,
                        padding: "12px 0",
                        borderTop: "1px solid var(--border)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          gap: 10,
                          alignItems: "center",
                          minWidth: 150,
                        }}
                      >
                        <FileText
                          size={18}
                          color="var(--brand)"
                        />
                        <div>
                          <strong style={{ fontSize: 14 }}>
                            {lessonIndex + 1}. {lesson.title}
                          </strong>
                          <div
                            className="muted"
                            style={{ fontSize: 12 }}
                          >
                            {lesson.kind} ·{" "}
                            {Math.ceil(
                              (lesson.duration_seconds || 0) / 60
                            )}{" "}
                            min ·{" "}
                            {lesson.is_required === false
                              ? "Optional"
                              : "Required"}
                          </div>
                        </div>
                      </div>

                      <div className="row">
                        <button
                          className="btn sm"
                          onClick={() => setPreviewLesson(lesson)}
                        >
                          <Eye size={13} />
                          Preview
                        </button>

                        <button
                          className="btn sm"
                          style={iconButton}
                          disabled={lessonIndex === 0}
                          onClick={() =>
                            reorder(
                              `${modulePath}/lessons/order`,
                              lessons.map((item: any) => item.id),
                              lessonIndex,
                              -1
                            )
                          }
                        >
                          <ChevronUp size={14} />
                        </button>

                        <button
                          className="btn sm"
                          style={iconButton}
                          disabled={lessonIndex === lessons.length - 1}
                          onClick={() =>
                            reorder(
                              `${modulePath}/lessons/order`,
                              lessons.map((item: any) => item.id),
                              lessonIndex,
                              1
                            )
                          }
                        >
                          <ChevronDown size={14} />
                        </button>

                        <button
                          className="btn sm"
                          onClick={() =>
                            setEditingLesson(
                              editingLesson === lesson.id
                                ? null
                                : lesson.id
                            )
                          }
                        >
                          <Pencil size={13} />
                          Edit
                        </button>

                        <button
                          className="btn sm"
                          onClick={() =>
                            act(
                              `${modulePath}/lessons/${lesson.id}`,
                              "PATCH",
                              { published: !lesson.published }
                            )
                          }
                        >
                          {lesson.published ? "Unpublish" : "Publish"}
                        </button>

                        <button
                          className="btn sm danger"
                          onClick={() =>
                            window.confirm(
                              "Archive this lesson? Student progress, attempts and submissions prevent archiving."
                            ) &&
                            act(
                              `${modulePath}/lessons/${lesson.id}/archive`,
                              "POST",
                              {}
                            )
                          }
                        >
                          <Archive size={13} />
                        </button>
                      </div>
                    </div>

                    {editingLesson === lesson.id && (
                      <LessonEditor
                        courseId={course.id}
                        module={module}
                        lesson={lesson}
                        onSaved={() => {
                          setEditingLesson(null);
                          reload();
                        }}
                      />
                    )}
                  </div>
                ))}

                {archivedLessons.map((lesson: any) => (
                  <div
                    key={lesson.id}
                    className="row"
                    style={{
                      justifyContent: "space-between",
                      padding: "10px 0",
                      borderTop: "1px dashed var(--border)",
                    }}
                  >
                    <span>
                      <s>{lesson.title}</s>{" "}
                      <Badge tone="bad">Archived</Badge>
                    </span>

                    <button
                      className="btn sm"
                      onClick={() =>
                        act(
                          `${modulePath}/lessons/${lesson.id}/restore`,
                          "POST",
                          {}
                        )
                      }
                    >
                      Restore as draft
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div
              className="row"
              style={{
                padding: "0 14px 12px",
                justifyContent: "flex-end",
              }}
            >
              <button
                className="btn sm"
                onClick={() =>
                  act(modulePath, "PATCH", {
                    published: !module.published,
                  })
                }
              >
                {module.published ? "Unpublish module" : "Publish module"}
              </button>

              <button
                className="btn sm danger"
                onClick={() =>
                  window.confirm(
                    "Archive this module? Archiving is blocked if it contains student progress, test attempts or submissions."
                  ) &&
                  act(`${modulePath}/archive`, "POST", {})
                }
              >
                <Archive size={13} />
                Archive
              </button>
            </div>
          </article>
        );
      })}

      {(course.modules || [])
        .filter((module: any) => module.archived_at)
        .map((module: any) => (
          <div
            className="card"
            key={module.id}
            style={{ marginTop: 12 }}
          >
            <span>
              <s>{module.title}</s>{" "}
              <Badge tone="bad">Archived</Badge>
            </span>
            <button
              className="btn sm"
              style={{ marginLeft: 10 }}
              onClick={() =>
                act(
                  `/admin/academy/courses/${course.id}/modules/${module.id}/restore`,
                  "POST",
                  {}
                )
              }
            >
              Restore as draft
            </button>
          </div>
        ))}
      {previewLesson && (
        <LessonPreview
          lesson={previewLesson}
          onClose={() => setPreviewLesson(null)}
        />
      )}
    </section>
  );
}

// --------------------------------------------------
// MODULE EDITOR
// --------------------------------------------------

function ModuleEditor({
  courseId,
  module,
  onSaved,
}: {
  courseId: string;
  module?: any;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const fields = new FormData(event.currentTarget);
    setBusy(true);

    try {
      const body = {
        title: String(fields.get("title")),
        description: String(fields.get("description")),
        position: Number(fields.get("position")),
        estimated_duration_minutes: Number(fields.get("duration")),
        published: fields.get("published") === "on",
      };

      await api(
        module
          ? `/admin/academy/courses/${courseId}/modules/${module.id}`
          : `/admin/academy/courses/${courseId}/modules`,
        {
          method: module ? "PATCH" : "POST",
          body,
        }
      );

      toast(module ? "Module updated" : "Module created");
      onSaved();
    } catch (error: any) {
      toast(error.message, "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="card"
      onSubmit={save}
      style={fullFormStyle}
    >
      <h3 style={{ margin: 0 }}>
        {module ? "Edit module" : "Create module"}
      </h3>

      <div style={gridStyle}>
        <Field label="Module title">
          <input
            name="title"
            defaultValue={module?.title}
            required
            maxLength={180}
          />
        </Field>

        <Field label="Duration (minutes)">
          <input
            name="duration"
            type="number"
            min="0"
            defaultValue={module?.estimated_duration_minutes || 0}
          />
        </Field>

        <Field label="Position">
          <input
            name="position"
            type="number"
            min="0"
            defaultValue={module?.position || 0}
          />
        </Field>
      </div>

      <Field label="Description">
        <textarea
          name="description"
          defaultValue={module?.description || ""}
          maxLength={3000}
        />
      </Field>

      <label className="row" style={{ fontSize: 13 }}>
        <input
          name="published"
          type="checkbox"
          defaultChecked={module?.published ?? true}
          style={{ width: 18 }}
        />
        Published
      </label>

      <div className="row">
        <button
          className="btn primary"
          disabled={busy}
        >
          <Save size={14} />
          {busy ? "Saving..." : module ? "Save module" : "Create module"}
        </button>
      </div>
    </form>
  );
}

// --------------------------------------------------
// VISUAL QUIZ BUILDER
// --------------------------------------------------

type QuizQuestion = {
  question: string;
  options: string[];
  answer: number;
  explanation?: string;
};

function QuizBuilder({
  value,
  onChange,
}: {
  value: QuizQuestion[];
  onChange: (questions: QuizQuestion[]) => void;
}) {
  function updateQuestion(
    index: number,
    changes: Partial<QuizQuestion>
  ) {
    onChange(
      value.map((question, current) =>
        current === index ? { ...question, ...changes } : question
      )
    );
  }

  function updateOption(
    questionIndex: number,
    optionIndex: number,
    option: string
  ) {
    const question = value[questionIndex];
    const options = [...question.options];
    options[optionIndex] = option;

    updateQuestion(questionIndex, { options });
  }

  function addQuestion() {
    onChange([
      ...value,
      {
        question: "",
        options: ["", "", "", ""],
        answer: 0,
        explanation: "",
      },
    ]);
  }

  function removeQuestion(index: number) {
    if (!window.confirm("Remove this question?")) return;
    onChange(value.filter((_, current) => current !== index));
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div
        className="row"
        style={{ justifyContent: "space-between" }}
      >
        <div>
          <strong>Quiz questions</strong>
          <p className="muted" style={{ margin: "3px 0", fontSize: 12 }}>
            Add multiple-choice questions and select the correct answer.
          </p>
        </div>

        <button
          type="button"
          className="btn sm primary"
          onClick={addQuestion}
        >
          <Plus size={14} />
          Add question
        </button>
      </div>

      {!value.length && (
        <Empty text="No questions added. Click Add question to begin." />
      )}

      {value.map((question, index) => (
        <div
          key={index}
          style={{
            border: "1px solid var(--border)",
            background: "var(--bg2)",
            borderRadius: 12,
            padding: 14,
          }}
        >
          <div
            className="row"
            style={{ justifyContent: "space-between" }}
          >
            <strong>Question {index + 1}</strong>

            <button
              type="button"
              className="btn sm danger"
              onClick={() => removeQuestion(index)}
            >
              <Trash2 size={14} />
              Remove
            </button>
          </div>

          <Field label="Question">
            <textarea
              value={question.question}
              onChange={(event) =>
                updateQuestion(index, {
                  question: event.target.value,
                })
              }
              placeholder="Enter your question..."
            />
          </Field>

          <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
            <strong style={{ fontSize: 13 }}>Answer options</strong>

            {question.options.map((option, optionIndex) => (
              <div
                key={optionIndex}
                style={{
                  display: "grid",
                  gridTemplateColumns: "24px minmax(0,1fr)",
                  gap: 8,
                  alignItems: "center",
                }}
              >
                <input
                  type="radio"
                  name={`quiz-answer-${index}`}
                  checked={question.answer === optionIndex}
                  onChange={() =>
                    updateQuestion(index, { answer: optionIndex })
                  }
                  style={{ width: 17 }}
                  aria-label={`Set option ${optionIndex + 1} as correct`}
                />

                <input
                  value={option}
                  onChange={(event) =>
                    updateOption(index, optionIndex, event.target.value)
                  }
                  placeholder={`Option ${optionIndex + 1}`}
                />
              </div>
            ))}
          </div>

          <div style={{ marginTop: 12 }}>
            <Field label="Explanation (optional)">
              <textarea
                value={question.explanation || ""}
                onChange={(event) =>
                  updateQuestion(index, {
                    explanation: event.target.value,
                  })
                }
                placeholder="Explain why this answer is correct..."
                style={{ minHeight: 70 }}
              />
            </Field>
          </div>
        </div>
      ))}
    </div>
  );
}

// --------------------------------------------------
// LESSON EDITOR
// --------------------------------------------------

function LessonEditor({
  courseId,
  module,
  lesson,
  onSaved,
}: {
  courseId: string;
  module: any;
  lesson?: any;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState("Content");

  const modulePath =
    `/admin/academy/courses/${courseId}/modules/${module.id}`;

  const initialQuiz = useMemo(() => {
    try {
      const parsed = lesson?.quiz || [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [lesson?.id]);

  const [quiz, setQuiz] = useState<QuizQuestion[]>(initialQuiz);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);

    try {
      let material_key = lesson?.material_key || null;

      const file = fields.get("material") as File;

      if (file?.size) {
        material_key = await upload(file, "material");
      }

      const prerequisiteSelect =
        form.querySelector<HTMLSelectElement>(
          'select[name="prerequisites"]'
        );

      const body = {
        title: String(fields.get("title")),
        description: String(fields.get("description")),
        kind: String(fields.get("kind")),
        body: String(fields.get("body")),
        material_key,
        video_url:
          String(fields.get("video_url") || "") || null,
        position: Number(fields.get("position")),
        duration_seconds: Number(fields.get("duration")),
        time_limit_seconds: Number(fields.get("time_limit")),
        prerequisites: Array.from(
          prerequisiteSelect?.selectedOptions || []
        ).map((option) => option.value),
        is_required: fields.get("required") === "on",
        published: fields.get("published") === "on",
        quiz,
      };

      await api(
        lesson
          ? `${modulePath}/lessons/${lesson.id}`
          : `${modulePath}/lessons`,
        {
          method: lesson ? "PATCH" : "POST",
          body,
        }
      );

      toast(lesson ? "Lesson updated" : "Lesson created");
      onSaved();
    } catch (error: any) {
      toast(error.message, "err");
    } finally {
      setBusy(false);
    }
  }

  const earlierLessons = (module.lessons || []).filter(
    (item: any) =>
      !item.archived_at &&
      item.id !== lesson?.id &&
      Number(item.position) < Number(lesson?.position ?? 100000)
  );

  const sections = [
    { name: "Content", icon: FileText },
    { name: "Materials", icon: Upload },
    { name: "Assessment", icon: ListChecks },
    { name: "Settings", icon: SettingsIcon },
  ];

  return (
    <form
      className="card"
      onSubmit={save}
      style={{
        ...fullFormStyle,
        padding: 18,
        background: "var(--bg2)",
      }}
    >
      <div>
        <div
          className="row"
          style={{ justifyContent: "space-between" }}
        >
          <div>
            <h3 style={{ margin: 0 }}>
              {lesson ? "Edit lesson" : "Create lesson"}
            </h3>
            <p className="muted" style={{ margin: "4px 0 0", fontSize: 12 }}>
              {module.title}
            </p>
          </div>

          <Badge>{lesson ? "Editing" : "New lesson"}</Badge>
        </div>
      </div>

      <div
        className="row"
        style={{
          gap: 6,
          borderBottom: "1px solid var(--border)",
          paddingBottom: 12,
        }}
      >
        {sections.map(({ name, icon: Icon }) => (
          <button
            type="button"
            key={name}
            className={section === name ? "btn primary sm" : "btn sm"}
            onClick={() => setSection(name)}
          >
            <Icon size={14} />
            {name}
          </button>
        ))}
      </div>

      {section === "Content" && (
        <div style={{ display: "grid", gap: 14 }}>
          <div style={gridStyle}>
            <Field label="Lesson title">
              <input
                name="title"
                defaultValue={lesson?.title}
                required
                maxLength={180}
                placeholder="Example: Introduction to Python"
              />
            </Field>

            <Field label="Content type">
              <select
                name="kind"
                defaultValue={lesson?.kind || "text"}
              >
                <option value="text">Text lesson</option>
                <option value="video">Video lesson</option>
                <option value="pdf">PDF lesson</option>
                <option value="quiz">Quiz</option>
                <option value="lab">Coding lab</option>
                <option value="assignment">Assignment</option>
              </select>
            </Field>

            <Field label="Duration (seconds)">
              <input
                name="duration"
                type="number"
                min="0"
                max="86400"
                defaultValue={lesson?.duration_seconds || 0}
              />
            </Field>

            <Field label="Order">
              <input
                name="position"
                type="number"
                min="0"
                max="10000"
                defaultValue={lesson?.position || 0}
              />
            </Field>
          </div>

          <Field label="Short description">
            <textarea
              name="description"
              defaultValue={lesson?.description || ""}
              maxLength={5000}
              placeholder="Briefly explain this lesson..."
              style={{ minHeight: 85 }}
            />
          </Field>

          <Field
            label="Lesson content / instructions"
            hint="This field currently supports plain text content."
          >
            <textarea
              name="body"
              defaultValue={lesson?.body || ""}
              maxLength={20000}
              placeholder="Write your lesson content and instructions here..."
              style={{
                minHeight: 260,
                lineHeight: 1.7,
                fontSize: 14,
              }}
            />
          </Field>
        </div>
      )}

      {section === "Materials" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div style={panelStyle}>
            <div className="row">
              <Video size={20} color="var(--brand)" />
              <strong>Video material</strong>
            </div>

            <Field label="Video URL">
              <input
                name="video_url"
                type="url"
                defaultValue={lesson?.video_url || ""}
                maxLength={2000}
                placeholder="https://..."
              />
            </Field>
          </div>

          <div style={panelStyle}>
            <div className="row">
              <FileText size={20} color="var(--brand)" />
              <strong>PDF or video file</strong>
            </div>

            <Field
              label="Upload lesson material"
              hint="Supported by the existing upload endpoint."
            >
              <input
                name="material"
                type="file"
                accept="application/pdf,video/mp4,video/webm"
              />
            </Field>

            {lesson?.material_key && (
              <p className="muted" style={{ fontSize: 12 }}>
                An existing material is attached. Upload a new file to replace it.
              </p>
            )}
          </div>
        </div>
      )}

      {section === "Assessment" && (
        <div style={{ display: "grid", gap: 16 }}>
          <Field
            label="Prerequisites"
            hint="Only earlier active lessons in this module are available."
          >
            <select
              name="prerequisites"
              multiple
              size={Math.min(7, Math.max(3, earlierLessons.length))}
              defaultValue={lesson?.prerequisites || []}
            >
              {earlierLessons.map((item: any) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Timed assessment limit (seconds)">
            <input
              name="time_limit"
              type="number"
              min="0"
              max="86400"
              defaultValue={lesson?.time_limit_seconds || 0}
            />
          </Field>

          <div style={panelStyle}>
            <QuizBuilder value={quiz} onChange={setQuiz} />
          </div>
        </div>
      )}

      {section === "Settings" && (
        <div style={panelStyle}>
          <h3 style={{ marginTop: 0 }}>Lesson availability</h3>

          <label
            className="row"
            style={{ marginBottom: 16, fontSize: 14 }}
          >
            <input
              name="required"
              type="checkbox"
              defaultChecked={lesson?.is_required !== false}
              style={{ width: 18 }}
            />
            Required for course completion
          </label>

          <label
            className="row"
            style={{ fontSize: 14 }}
          >
            <input
              name="published"
              type="checkbox"
              defaultChecked={lesson?.published !== false}
              style={{ width: 18 }}
            />
            Published
          </label>

          <p className="muted" style={{ fontSize: 12 }}>
            Publication and completion eligibility must be handled independently
            by the server.
          </p>
        </div>
      )}

      <div
        className="row"
        style={{
          justifyContent: "flex-end",
          borderTop: "1px solid var(--border)",
          paddingTop: 14,
        }}
      >
        <button
          className="btn primary"
          disabled={busy}
        >
          <Save size={15} />
          {busy ? "Saving..." : lesson ? "Save lesson" : "Create lesson"}
        </button>
      </div>
    </form>
  );
}

// --------------------------------------------------
// COURSE PREVIEW
// --------------------------------------------------

function CourseStudentPreview({
  courseId,
  onClose,
}: {
  courseId: string;
  onClose: () => void;
}) {
  const { data, loading, error } = useLoad(
    () => api<any>(`/admin/academy/courses/${courseId}/preview`),
    [courseId]
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Student course preview"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,.72)",
        zIndex: 70,
        overflowY: "auto",
        padding: 18,
      }}
    >
      <div
        className="card"
        style={{
          maxWidth: 950,
          margin: "25px auto",
          padding: 24,
        }}
      >
        <div
          className="row"
          style={{ justifyContent: "space-between" }}
        >
          <h2>Student course preview</h2>
          <button className="btn" onClick={onClose}>
            <X size={15} />
            Close
          </button>
        </div>

        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorBox text={error} />
        ) : data ? (
          <>
            {data.thumbnail_url && (
              <img
                src={data.thumbnail_url}
                alt={data.title}
                style={{
                  width: "100%",
                  maxHeight: 270,
                  objectFit: "cover",
                  borderRadius: 12,
                }}
              />
            )}

            <Badge
              tone={data.published ? "good" : ""}
            >
              {data.archived_at
                ? "Archived"
                : data.published
                  ? "Published"
                  : "Draft preview"}
            </Badge>

            <h1>{data.title}</h1>
            <p>{data.description}</p>

            <p className="muted">
              {data.category} · {data.difficulty} ·{" "}
              {data.estimated_duration_minutes} minutes · ₹
              {Number(data.price).toFixed(2)}
            </p>

            {data.learning_objectives?.length > 0 && (
              <>
                <h3>Learning objectives</h3>
                <ul>
                  {data.learning_objectives.map(
                    (objective: string) => (
                      <li key={objective}>{objective}</li>
                    )
                  )}
                </ul>
              </>
            )}

            <h3>Course curriculum</h3>

            {data.modules
              ?.filter(
                (module: any) =>
                  !module.archived_at && module.published
              )
              .map((module: any, index: number) => (
                <div
                  key={module.id}
                  style={{
                    ...panelStyle,
                    marginBottom: 12,
                  }}
                >
                  <h4>
                    Module {index + 1}: {module.title}
                  </h4>
                  <p className="muted">{module.description}</p>

                  {module.lessons
                    ?.filter(
                      (lesson: any) =>
                        !lesson.archived_at && lesson.published
                    )
                    .map((lesson: any) => (
                      <div
                        key={lesson.id}
                        className="row"
                        style={{
                          borderTop: "1px solid var(--border)",
                          padding: "9px 0",
                        }}
                      >
                        <FileText size={15} />
                        <span>{lesson.title}</span>
                        <div style={{ flex: 1 }} />
                        <Badge>{lesson.kind}</Badge>
                      </div>
                    ))}
                </div>
              ))}
          </>
        ) : null}
      </div>
    </div>
  );
}

// --------------------------------------------------
// LESSON PREVIEW
// --------------------------------------------------

function LessonPreview({
  lesson,
  onClose,
}: {
  lesson: any;
  onClose: () => void;
}) {
  const [materialUrl, setMaterialUrl] = useState("");
  const [error, setError] = useState("");

  useState(() => {
    if (lesson.material_key) {
      api<any>("/academy/files/sign", {
        method: "POST",
        body: { key: lesson.material_key },
      })
        .then((result) => setMaterialUrl(result.url))
        .catch((e: any) => setError(e.message));
    }
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Lesson preview"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,.72)",
        zIndex: 80,
        overflowY: "auto",
        padding: 18,
      }}
    >
      <article
        className="card"
        style={{
          maxWidth: 950,
          margin: "25px auto",
          padding: 24,
        }}
      >
        <div
          className="row"
          style={{ justifyContent: "space-between" }}
        >
          <h2>Lesson preview</h2>
          <button className="btn" onClick={onClose}>
            <X size={15} />
            Close
          </button>
        </div>

        <Badge>{lesson.kind}</Badge>
        <h1>{lesson.title}</h1>

        {lesson.description && (
          <p className="muted">{lesson.description}</p>
        )}

        <div
          style={{
            whiteSpace: "pre-wrap",
            overflowWrap: "anywhere",
            lineHeight: 1.8,
          }}
        >
          {lesson.body}
        </div>

        {lesson.video_url && (
          <video
            controls
            src={lesson.video_url}
            style={{
              width: "100%",
              marginTop: 16,
              borderRadius: 12,
            }}
          />
        )}

        {error && <ErrorBox text={error} />}

        {materialUrl && (
          <p>
            <a
              className="btn"
              href={materialUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={14} />
              Open private material
            </a>
          </p>
        )}
      </article>
    </div>
  );
}

// --------------------------------------------------
// PAYMENTS
// --------------------------------------------------

function Payments() {
  const act = useAction();

  const [status, setStatus] = useState("pending");
  const [search, setSearch] = useState("");

  const {
    data,
    loading,
    error,
    reload,
  } = useLoad(
    () =>
      api<any[]>(
        `/admin/academy/payments?status=${status}`
      ),
    [status]
  );

  async function review(id: string, decision: string) {
    let rejection_reason: string | undefined;

    if (decision === "rejected") {
      rejection_reason =
        window.prompt("Reason for rejection?") || undefined;

      if (!rejection_reason) return;
    }

    await act(
      () =>
        api(`/admin/academy/payments/${id}`, {
          method: "PATCH",
          body: {
            status: decision,
            rejection_reason,
          },
        }),
      reload
    );
  }

  async function proof(key: string) {
    try {
      const result = await api<any>("/academy/files/sign", {
        method: "POST",
        body: { key },
      });

      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (error: any) {
      window.alert(error.message);
    }
  }

  const rows = (data || []).filter((payment: any) =>
    `${payment.student_id} ${payment.student_name || ""} ${payment.item_title || ""} ${payment.transaction_reference}`
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );

  return (
    <section>
      <SectionHeading
        title="Payment management"
        description="Review payment submissions and manage enrolment approvals."
      />

      <div style={{ ...gridStyle, marginBottom: 18 }}>
        <Field label="Payment status">
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="all">All payments</option>
          </select>
        </Field>

        <Field label="Search payments">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Student, item or transaction reference"
          />
        </Field>
      </div>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox text={error} />
      ) : !rows.length ? (
        <Empty text="No payments match this filter." />
      ) : (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                {[
                  "Submitted",
                  "Student",
                  "Item",
                  "Amount",
                  "Reference",
                  "Status",
                  "Reviewed",
                  "Proof",
                  "Review",
                ].map((heading) => (
                  <th key={heading}>{heading}</th>
                ))}
              </tr>
            </thead>

            <tbody>
              {rows.map((payment: any) => (
                <tr key={payment.id}>
                  <td>{fmtDate(payment.created_at)}</td>

                  <td>
                    {payment.student_name || payment.student_id}
                    <br />
                    <small>{payment.student_id}</small>
                  </td>

                  <td>
                    {payment.item_type} ·{" "}
                    {payment.item_title || payment.item_id}
                  </td>

                  <td>₹{Number(payment.amount).toFixed(2)}</td>

                  <td>{payment.transaction_reference}</td>

                  <td>
                    <Badge tone={tone(payment.status)}>
                      {payment.status}
                    </Badge>
                    {payment.rejection_reason && (
                      <p className="alert err">
                        {payment.rejection_reason}
                      </p>
                    )}
                  </td>

                  <td>
                    {payment.reviewed_at
                      ? fmtDate(payment.reviewed_at)
                      : "—"}
                  </td>

                  <td>
                    {payment.proof_key && (
                      <button
                        className="btn sm"
                        onClick={() => proof(payment.proof_key)}
                      >
                        View proof
                      </button>
                    )}
                  </td>

                  <td>
                    {payment.status === "pending" ? (
                      <>
                        <button
                          className="btn sm primary"
                          onClick={() =>
                            review(payment.id, "approved")
                          }
                        >
                          Approve & enroll
                        </button>

                        <button
                          className="btn sm danger"
                          onClick={() =>
                            review(payment.id, "rejected")
                          }
                        >
                          Reject
                        </button>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// --------------------------------------------------
// INTERNSHIP BATCHES
// --------------------------------------------------

function Batches() {
  const act = useAction();

  const {
    data,
    loading,
    error,
    reload,
  } = useLoad(
    () => api<any[]>("/admin/academy/internship-batches")
  );

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    const fields = new FormData(form);

    await act(
      () =>
        api("/admin/academy/internship-batches", {
          method: "POST",
          body: {
            title: fields.get("title"),
            description: fields.get("description"),
            duration_days: Number(fields.get("duration")),
            price: Number(fields.get("price")),
            published: fields.get("published") === "on",
          },
        }),
      () => {
        form.reset();
        reload();
      }
    );
  }

  async function task(batchId: string) {
    const title = window.prompt("Task title");
    if (!title) return;

    const description = window.prompt("Task instructions");
    if (description === null) return;

    await act(
      () =>
        api(
          `/admin/academy/internship-batches/${batchId}/tasks`,
          {
            method: "POST",
            body: { title, description },
          }
        ),
      reload
    );
  }

  return (
    <section>
      <SectionHeading
        title="Internship programmes"
        description="Create internship batches and organize student project tasks."
      />

      <form
        className="card"
        onSubmit={create}
        style={fullFormStyle}
      >
        <h3 style={{ margin: 0 }}>Create internship batch</h3>

        <div style={gridStyle}>
          <Field label="Batch title">
            <input name="title" required />
          </Field>

          <Field label="Duration (days)">
            <input
              type="number"
              name="duration"
              min="1"
              max="730"
              required
            />
          </Field>

          <Field label="Price (₹)">
            <input
              type="number"
              name="price"
              min="0"
              step=".01"
              required
            />
          </Field>
        </div>

        <Field label="Description">
          <textarea name="description" required />
        </Field>

        <label className="row">
          <input
            type="checkbox"
            name="published"
            style={{ width: 18 }}
          />
          Publish batch
        </label>

        <button className="btn primary">
          <Plus size={15} />
          Create batch
        </button>
      </form>

      <h3>Existing batches</h3>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox text={error} />
      ) : !data?.length ? (
        <Empty text="No internship batches found." />
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))",
            gap: 14,
          }}
        >
          {data.map((batch: any) => (
            <article className="card" key={batch.id}>
              <h3>{batch.title}</h3>
              <p className="muted">{batch.description}</p>

              <div className="row">
                <Badge>{batch.duration_days} days</Badge>
                <Badge>₹{batch.price}</Badge>
                <Badge tone={batch.published ? "good" : ""}>
                  {batch.published ? "Published" : "Draft"}
                </Badge>
              </div>

              <button
                className="btn sm primary"
                style={{ marginTop: 14 }}
                onClick={() => task(batch.id)}
              >
                <Plus size={14} />
                Add project/task
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

// --------------------------------------------------
// STUDENT SUBMISSIONS
// --------------------------------------------------

function Submissions() {
  const act = useAction();

  const tasks = useLoad(
    () => api<any[]>("/admin/academy/submissions")
  );

  const lessons = useLoad(
    () => api<any[]>("/admin/academy/lesson-submissions")
  );

  async function evaluate(submission: any, isLesson: boolean) {
    const scoreText = window.prompt("Score (0 to 100)");
    if (scoreText === null) return;

    const score = Number(scoreText);

    if (!Number.isFinite(score) || score < 0 || score > 100) {
      window.alert("Enter a valid score between 0 and 100.");
      return;
    }

    const feedback =
      window.prompt("Mentor feedback") || "Reviewed";

    await act(
      () =>
        api(
          `/admin/academy/${
            isLesson ? "lesson-submissions" : "submissions"
          }/${submission.id}`,
          {
            method: "PATCH",
            body: {
              score,
              feedback,
              approved: score >= 60,
            },
          }
        ),
      isLesson ? lessons.reload : tasks.reload
    );
  }

  async function openFile(key: string) {
    try {
      const result = await api<any>("/academy/files/sign", {
        method: "POST",
        body: { key },
      });

      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (error: any) {
      window.alert(error.message);
    }
  }

  return (
    <section>
      <SectionHeading
        title="Student submissions"
        description="Review internship projects, course labs and assignments."
      />

      {[
        [tasks, "Internship task submissions", false],
        [lessons, "Course labs and assignments", true],
      ].map(([resource, title, isLesson]: any) => (
        <section key={title} style={{ marginBottom: 28 }}>
          <h3>{title}</h3>

          {resource.loading ? (
            <Loading />
          ) : resource.error ? (
            <ErrorBox text={resource.error} />
          ) : !resource.data?.length ? (
            <Empty text="No submissions." />
          ) : (
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Task / lesson</th>
                    <th>Submission</th>
                    <th>Evaluation</th>
                  </tr>
                </thead>

                <tbody>
                  {resource.data.map((submission: any) => (
                    <tr key={submission.id}>
                      <td>{submission.student_id}</td>

                      <td>
                        {submission.task_id || submission.lesson_id}
                      </td>

                      <td>
                        {submission.notes}
                        {submission.submission_key && (
                          <button
                            className="btn sm"
                            onClick={() =>
                              openFile(submission.submission_key)
                            }
                          >
                            Open private file
                          </button>
                        )}
                      </td>

                      <td>
                        <button
                          className="btn sm primary"
                          onClick={() =>
                            evaluate(submission, isLesson)
                          }
                        >
                          {submission.score === null
                            ? "Evaluate"
                            : "Update evaluation"}
                        </button>

                        {submission.score !== null && (
                          <p>
                            {submission.score}/100 ·{" "}
                            {submission.approved
                              ? "Approved"
                              : "Needs work"}
                            <br />
                            {submission.feedback}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </section>
  );
}

// --------------------------------------------------
// ACADEMY SETTINGS
// --------------------------------------------------

function Settings() {
  const act = useAction();

  const {
    data,
    loading,
    error,
    reload,
  } = useLoad(
    () => api<any>("/admin/academy/settings")
  );

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    const fields = new FormData(form);

    await act(async () => {
      let fam_pay_qr_key = data?.fam_pay_qr_key || null;

      const file = fields.get("qr") as File;

      if (file?.size) {
        fam_pay_qr_key = await upload(file, "qr");
      }

      await api("/admin/academy/settings", {
        method: "PATCH",
        body: {
          payment_amount_fampay_qr: Number(fields.get("amount")),
          fam_pay_qr_key,
        },
      });
    }, reload);
  }

  if (loading) return <Loading />;
  if (error) return <ErrorBox text={error} />;

  return (
    <section>
      <SectionHeading
        title="Academy settings"
        description="Configure the shared FamPay payment QR and default payment amount."
      />

      <form
        className="card"
        onSubmit={save}
        style={fullFormStyle}
      >
        <div className="row">
          <CreditCard size={22} color="var(--brand)" />
          <h3 style={{ margin: 0 }}>Payment configuration</h3>
        </div>

        <p className="muted">
          Per-course and per-batch prices take precedence over this
          configured default when greater than zero.
        </p>

        <div style={gridStyle}>
          <Field label="Default QR amount (₹)">
            <input
              type="number"
              min="0"
              step=".01"
              name="amount"
              defaultValue={data?.payment_amount_fampay_qr || 0}
            />
          </Field>

          <Field label="FamPay QR image">
            <input
              type="file"
              name="qr"
              accept="image/png,image/jpeg,image/webp"
            />
          </Field>
        </div>

        <button className="btn primary">
          <Save size={15} />
          Save payment settings
        </button>
      </form>
    </section>
  );
}

// --------------------------------------------------
// CERTIFICATES
// --------------------------------------------------

function Certificates() {
  const act = useAction();

  const {
    data,
    loading,
    error,
    reload,
  } = useLoad(
    () => api<any[]>("/admin/academy/completion-eligibility")
  );

  return (
    <section>
      <SectionHeading
        title="Certificate management"
        description="Review eligible students before issuing certificates."
      />

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox text={error} />
      ) : !data?.length ? (
        <Empty text="No student currently meets all completion requirements." />
      ) : (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Programme</th>
                <th>Type</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {data.map((certificate: any) => (
                <tr
                  key={`${certificate.student_id}-${certificate.item_type}-${certificate.item_id}`}
                >
                  <td>{certificate.student_id}</td>
                  <td>{certificate.item_title}</td>
                  <td>{certificate.item_type}</td>
                  <td>
                    <button
                      className="btn sm primary"
                      onClick={() =>
                        window.confirm(
                          `Issue a certificate for ${certificate.item_title}?`
                        ) &&
                        act(
                          () =>
                            api("/admin/academy/certificates", {
                              method: "POST",
                              body: {
                                student_id: certificate.student_id,
                                item_type: certificate.item_type,
                                item_id: certificate.item_id,
                                approved: true,
                              },
                            }),
                          reload
                        )
                      }
                    >
                      <Award size={14} />
                      Authorize and issue PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
