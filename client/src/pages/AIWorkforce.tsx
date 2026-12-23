
import { useState } from "react";
import {
  Bot,
  Brain,
  Code,
  Megaphone,
  BriefcaseBusiness,
  Youtube,
  Search,
  Users,
  ChevronRight,
  Activity,
  ShieldCheck,
  Clock,
  CircleDot,
} from "lucide-react";

type Agent = {
  id: number;
  name: string;
  role: string;
  division: string;
  description: string;
  icon: typeof Bot;
};

const agents: Agent[] = [
  // Division 1 – Business & Operations
  {
    id: 1,
    name: "Business Research Agent",
    role: "Research",
    division: "Business & Operations",
    description: "Researches business opportunities, markets and competitors.",
    icon: Search,
  },
  {
    id: 2,
    name: "Lead Generation Agent",
    role: "Sales",
    division: "Business & Operations",
    description: "Finds potential customers and organizes business leads.",
    icon: Users,
  },
  {
    id: 3,
    name: "Client Communication Agent",
    role: "Communication",
    division: "Business & Operations",
    description: "Prepares customer responses and communication drafts.",
    icon: BriefcaseBusiness,
  },
  {
    id: 4,
    name: "Proposal Agent",
    role: "Documentation",
    division: "Business & Operations",
    description: "Creates project proposals, quotations and business documents.",
    icon: BriefcaseBusiness,
  },
  {
    id: 5,
    name: "Project Manager Agent",
    role: "Management",
    division: "Business & Operations",
    description: "Tracks tasks, deadlines and project progress.",
    icon: Activity,
  },
  {
    id: 6,
    name: "Finance Analyst Agent",
    role: "Finance",
    division: "Business & Operations",
    description: "Organizes expenses, revenue and financial reports.",
    icon: CircleDot,
  },

  // Division 2 – Technology & Development
  {
    id: 7,
    name: "Frontend Developer Agent",
    role: "Development",
    division: "Technology & Development",
    description: "Assists with React, UI development and frontend tasks.",
    icon: Code,
  },
  {
    id: 8,
    name: "Backend Developer Agent",
    role: "Development",
    division: "Technology & Development",
    description: "Assists with APIs, databases and backend development.",
    icon: Code,
  },
  {
    id: 9,
    name: "AI/ML Engineer Agent",
    role: "Artificial Intelligence",
    division: "Technology & Development",
    description: "Works on machine learning and AI implementation tasks.",
    icon: Brain,
  },
  {
    id: 10,
    name: "Testing & QA Agent",
    role: "Quality Assurance",
    division: "Technology & Development",
    description: "Checks application quality and identifies software defects.",
    icon: ShieldCheck,
  },
  {
    id: 11,
    name: "DevOps Agent",
    role: "Deployment",
    division: "Technology & Development",
    description: "Assists with deployment, configuration and monitoring.",
    icon: Activity,
  },

  // Division 3 – Marketing & Growth
  {
    id: 12,
    name: "Digital Marketing Agent",
    role: "Marketing",
    division: "Marketing & Growth",
    description: "Plans digital marketing campaigns and growth strategies.",
    icon: Megaphone,
  },
  {
    id: 13,
    name: "SEO Agent",
    role: "SEO",
    division: "Marketing & Growth",
    description: "Researches keywords and prepares SEO recommendations.",
    icon: Search,
  },
  {
    id: 14,
    name: "Content Creation Agent",
    role: "Content",
    division: "Marketing & Growth",
    description: "Creates blogs, captions and marketing content.",
    icon: Bot,
  },
  {
    id: 15,
    name: "Social Media Agent",
    role: "Social Media",
    division: "Marketing & Growth",
    description: "Plans social media calendars and prepares post drafts.",
    icon: Megaphone,
  },
  {
    id: 16,
    name: "YouTube Manager Agent",
    role: "Video & YouTube",
    division: "Marketing & Growth",
    description: "Prepares video ideas, titles, descriptions and upload plans.",
    icon: Youtube,
  },
];

const divisions = [
  "All Divisions",
  "Business & Operations",
  "Technology & Development",
  "Marketing & Growth",
];

export function AIWorkforce() {
  const [activeDivision, setActiveDivision] = useState("All Divisions");
  const [search, setSearch] = useState("");

  const filteredAgents = agents.filter((agent) => {
    const matchesDivision =
      activeDivision === "All Divisions" ||
      agent.division === activeDivision;

    const matchesSearch =
      agent.name.toLowerCase().includes(search.toLowerCase()) ||
      agent.role.toLowerCase().includes(search.toLowerCase());

    return matchesDivision && matchesSearch;
  });

  const divisionCount = (division: string) =>
    agents.filter((agent) => agent.division === division).length;

  return (
    <main className="container" style={{ paddingTop: 36, paddingBottom: 60 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
          marginBottom: 30,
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
            <h1 style={{ margin: 0 }}>YDS AI Workforce</h1>
          </div>
          <p style={{ opacity: 0.7, margin: 0 }}>
            Your AI-powered digital workforce management centre.
          </p>
        </div>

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

      {/* Overview */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 16,
          marginBottom: 32,
        }}
      >
        {[
          { label: "Total AI Agents", value: "16", icon: Bot },
          { label: "Divisions", value: "03", icon: BriefcaseBusiness },
          { label: "Configured Agents", value: "0", icon: Brain },
          { label: "Active Tasks", value: "0", icon: Activity },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              style={{
                border: "1px solid var(--border, #88888855)",
                borderRadius: 14,
                padding: 20,
              }}
            >
              <Icon size={22} style={{ opacity: 0.75 }} />
              <h2 style={{ fontSize: 28, margin: "12px 0 4px" }}>
                {item.value}
              </h2>
              <p style={{ opacity: 0.7, margin: 0, fontSize: 13 }}>
                {item.label}
              </p>
            </div>
          );
        })}
      </div>

      {/* Divisions */}
      <h2 style={{ fontSize: 20, marginBottom: 16 }}>Workforce Divisions</h2>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 14,
          marginBottom: 34,
        }}
      >
        {divisions.slice(1).map((division) => (
          <button
            key={division}
            onClick={() => setActiveDivision(division)}
            style={{
              textAlign: "left",
              padding: 18,
              borderRadius: 12,
              border: "1px solid var(--border, #88888855)",
              background:
                activeDivision === division
                  ? "var(--accent, #2563eb)"
                  : "transparent",
              color: activeDivision === division ? "#fff" : "inherit",
              cursor: "pointer",
            }}
          >
            <BriefcaseBusiness size={22} />
            <h3 style={{ fontSize: 15, margin: "12px 0 5px" }}>
              {division}
            </h3>
            <p style={{ margin: 0, fontSize: 13, opacity: 0.75 }}>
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
          <h2 style={{ margin: 0, fontSize: 20 }}>AI Agent Directory</h2>
          <p style={{ opacity: 0.7, fontSize: 13 }}>
            Browse and manage your 16 workforce agents.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Search size={17} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agents..."
            style={{
              padding: "10px 12px",
              borderRadius: 9,
              border: "1px solid var(--border, #88888855)",
              background: "transparent",
              color: "inherit",
              width: 180,
            }}
          />
        </div>
      </div>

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
            key={division}
            onClick={() => setActiveDivision(division)}
            style={{
              padding: "8px 13px",
              borderRadius: 20,
              border: "1px solid var(--border, #88888855)",
              background:
                activeDivision === division
                  ? "var(--accent, #2563eb)"
                  : "transparent",
              color: activeDivision === division ? "#fff" : "inherit",
              cursor: "pointer",
              fontSize: 12,
            }}
          >
            {division}
          </button>
        ))}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(245px, 1fr))",
          gap: 16,
        }}
      >
        {filteredAgents.map((agent) => {
          const Icon = agent.icon;

          return (
            <div
              key={agent.id}
              style={{
                border: "1px solid var(--border, #88888855)",
                borderRadius: 14,
                padding: 18,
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
                    background: "#88888818",
                    opacity: 0.8,
                  }}
                >
                  Not configured
                </span>
              </div>

              <div>
                <h3 style={{ fontSize: 15, margin: "0 0 6px" }}>
                  {agent.name}
                </h3>
                <p style={{ fontSize: 12, opacity: 0.65, margin: 0 }}>
                  {agent.role}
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
                  borderTop: "1px solid var(--border, #88888855)",
                  paddingTop: 12,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: 11,
                  opacity: 0.7,
                }}
              >
                <span>{agent.division}</span>
                <ChevronRight size={16} />
              </div>
            </div>
          );
        })}
      </div>

      {filteredAgents.length === 0 && (
        <p style={{ textAlign: "center", padding: 30, opacity: 0.7 }}>
          No agents found.
        </p>
      )}

      {/* Initial status */}
      <div
        style={{
          marginTop: 32,
          padding: 18,
          borderRadius: 12,
          border: "1px solid var(--border, #88888855)",
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <Clock size={21} />
        <div>
          <strong style={{ fontSize: 14 }}>Workforce setup pending</strong>
          <p style={{ fontSize: 12, opacity: 0.7, margin: "4px 0 0" }}>
            Agent execution, task assignment and monitoring will be connected
            after backend configuration.
          </p>
        </div>
      </div>
    </main>
  );
}
