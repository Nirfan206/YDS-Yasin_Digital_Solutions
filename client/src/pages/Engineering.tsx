import { useId } from "react";
import { Diagram, Spotlight, Photo, Sequence, Reveal } from "../Motion";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Empty, Loading, ErrorBox, useLoad } from "../ui";

export function Blueprint() {
  const pattern = useId();
  return (
    <Diagram>
      <svg
        className="blueprint"
        viewBox="0 0 440 390"
        role="img"
        aria-label="Applications connect through software and AI services to business systems"
      >
        <defs>
          <pattern
            id={pattern}
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r="1" fill="#555" />
          </pattern>
        </defs>
        <rect width="440" height="390" fill={"url(#" + pattern + ")"} />
        <path
          d="M15 95V299M143 25V365M271 95V299"
          stroke="#ad9155"
          strokeDasharray="3 5"
        />
        {["Business systems", "AI services", "Software", "Applications"].map(
          (label, i) => (
            <g key={label} transform={`translate(143 ${280 - i * 57})`}>
              <path
                d="M-128 0L0 60L128 0V12L0 72L-128 12Z"
                fill="#151515"
                stroke="#8b753a"
              />
              <path
                d="M-128 0L0 -60L128 0L0 60Z"
                fill={i === 3 ? "#292313" : "#111"}
                stroke="#e8cd7a"
              />
              <path
                d="M-105 0L0 -49L105 0L0 49Z"
                fill="none"
                stroke="#65532d"
              />
              <text x="165" y="4" fill="#f7dda0" fontSize="13">
                {label}
              </text>
              <circle cx="-128" r="3" fill="#e8cd7a" />
              <path d="M128 0h27" fill="none" stroke="#bfa15a" />
              <text x="165" y="-13" fontSize="12" fill="#ccc">
                0{4 - i}
              </text>
            </g>
          ),
        )}
      </svg>
    </Diagram>
  );
}

type Project = {
  id: string;
  title: string;
  summary: string;
  description?: string;
  imageUrl?: string;
  techStack: string[];
  liveUrl?: string;
};
export function Portfolio({ featured = false }: { featured?: boolean }) {
  const { data, loading, error } = useLoad(() => api<Project[]>("/projects"));
  if (loading) return <Loading />;
  if (error) return <ErrorBox text={error} />;
  if (!data?.length) return <Empty text="No public projects yet." />;
  return (
    <div className="folio work-grid">
      {data.slice(0, featured ? 3 : data.length).map((p, i) => (
        <Reveal key={p.id} index={i}>
          <Spotlight>
            {p.imageUrl && /^https:\/\//i.test(p.imageUrl) && (
              <Photo src={p.imageUrl} alt={p.title + " screenshot"} />
            )}
            <div>
              <h3 className="project-name">{p.title}</h3>
              <p>{p.summary}</p>
              <div className="tags">
                {p.techStack.map((x) => (
                  <span className="tag" key={x}>
                    {x}
                  </span>
                ))}
              </div>
              {p.description && (
                <details>
                  <summary>Project details</summary>
                  <p style={{ whiteSpace: "pre-wrap" }}>{p.description}</p>
                </details>
              )}
              {p.liveUrl && /^https?:\/\//i.test(p.liveUrl) && (
                <a href={p.liveUrl} target="_blank" rel="noopener noreferrer">
                  Visit project ↗
                </a>
              )}
            </div>
          </Spotlight>
        </Reveal>
      ))}
    </div>
  );
}

export function Process() {
  return (
    <Sequence>
      <ol className="steps">
        {[
          "Map the workflow and agree on scope",
          "Prototype the key screens and data flow",
          "Build and test against agreed requirements",
          "Review the release and hand over documentation",
        ].map((step, i) => (
          <li key={step}>
            <small>0{i + 1}</small>
            {step}
          </li>
        ))}
      </ol>
    </Sequence>
  );
}

export function Practice() {
  return (
    <>
      <h2>Specialist services</h2>
      {[
        [
          "Digital marketing",
          "If visitors struggle to find your offer, review search terms and landing pages. Scope a content calendar and a measurement plan using search and web analytics.",
        ],
        [
          "IT support and maintenance",
          "For recurring outages or slow pages, review logs and database performance. Agree on a maintenance schedule, fixes and a recovery checklist.",
        ],
        [
          "Business automation",
          "For repetitive data entry, map approval steps and connect existing tools through APIs. Define validation rules, exception reports and handover notes.",
        ],
      ].map(([name, copy]) => (
        <details className="specialist" key={name}>
          <summary>{name}</summary>
          <p>{copy}</p>
          <Link to={"/quote?service=" + encodeURIComponent(name)}>
            Discuss scope →
          </Link>
        </details>
      ))}
    </>
  );
}
