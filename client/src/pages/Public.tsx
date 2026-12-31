import { FormEvent, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Portfolio, Blueprint, Process, Practice } from "./Engineering";
import {Words,Hero,Stage,Magnetic,Reveal,Diagram} from "../Motion";
import { Code2, Globe, Smartphone, Brain, Cloud, GraduationCap } from "lucide-react";
import { api, fmtDate } from "../api";
import { Empty, ErrorBox, Loading, useLoad } from "../ui";

const icons: Record<string, JSX.Element> = {
  "software-development": <Code2 />, "web-development": <Globe />, "mobile-app-development": <Smartphone />,
  "ai-ml-solutions": <Brain />, "cloud-digital-solutions": <Cloud />,
};
const Section = ({ title, sub, alt, children }: { title: string; sub?: string; alt?: boolean; children: React.ReactNode }) => (
  <section className={`block ${alt ? "alt" : ""}`}><div className="container"><h2 className="title">{title}</h2>{sub && <p className="sub">{sub}</p>}{children}</div></section>
);
const Page = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="block"><div className="container" style={{ maxWidth: 820 }}><h1>{title}</h1>{children}</div></section>
);

export function Home() {
  const svc = useLoad(() => api<any[]>("/services"));
  const ints = useLoad(() => api<any[]>("/internships"));
  return (
    <>
      <Hero><div className="container spread">
<div><small>YASIN DIGITAL SOLUTIONS &nbsp; / &nbsp; GUNTUR, IN</small>
<h1><span className="line"><Words text="Engineering Digital Solutions."/></span> <em className="line"><Words text="Building What's Next."/></em></h1>
<p>Yasin Digital Solutions creates intelligent software, modern digital products and practical AI-powered systems for businesses and institutions.</p>
<div className="row"><Magnetic to="/services">Explore Services →</Magnetic><Link className="btn" to="/quote">Start a Project</Link></div></div>
<Stage><Blueprint/></Stage></div></Hero>
<Section title="Engineering from Guntur" sub="Founded in 2025 by Nanasana Irfan, YDS brings software development and project-based technical training together in Andhra Pradesh."><Link to="/company">Meet the company →</Link></Section>
<Section title="Services" alt>
        {svc.loading ? <Loading /> : svc.error ? <ErrorBox text={svc.error} /> : !svc.data?.length ? <Empty text="Services will appear here once published." /> :
          <div className="directory">{svc.data.map((s,i) => (
            <Reveal key={s.id} index={i}><Link to={`/services/${s.slug}`} className="card"><div style={{ color: "var(--brand)" }}>{icons[s.slug] || <Code2 />}</div><h3>{s.title}</h3><p className="muted">{s.summary}</p></Link></Reveal>))}</div>}
      </Section>
      <Section title="Selected projects"><Portfolio featured/><Link to="/projects">Full portfolio →</Link></Section>
<Section title="Engineering capabilities" sub="From Android screens and web interfaces to APIs, data modelling and cloud deployment." alt>
<Blueprint/><h3>Technology stack</h3><div className="tags">{["React","TypeScript","Kotlin","Spring Boot","Python","PostgreSQL","Docker"].map(x=><span className="tag" key={x}>{x}</span>)}</div></Section>
<Section title="How we build"><Process/></Section>
<Section title="YDS Academy" sub="Explore course outlines and fees, or continue your lessons in the student dashboard."><Link className="btn" to="/academy">Browse courses →</Link></Section>
<Section title="Internships and training" sub="Learn by building real projects with mentor guidance." alt>
        {ints.loading ? <Loading /> : ints.error ? <ErrorBox text={ints.error}/> : !ints.data?.length ? <Empty text="No internships are open right now." /> :
          <div className="grid">{ints.data.slice(0, 4).map((i) => <Link key={i.id} to={`/internships/${i.id}`} className="card"><GraduationCap color="var(--brand)" /><h3>{i.category}</h3><p className="muted">{i.durationMonths} month(s) · {i.mode.replace("_", " ").toLowerCase()}</p></Link>)}</div>}
        <p style={{ marginTop: 16 }}><Link className="btn primary" to="/internships">See all internships</Link></p>
      </Section>
      <Section title="Why work with YDS?" sub="Discuss your workflow directly with a Guntur-based team. Agree on scope and deliverables before development, then review the working software before handover."><Link to="/contact">Contact YDS →</Link></Section>
      <Section title="Have a project in mind?" alt><Reveal>
        <p className="sub">Tell us what you need and we will respond with next steps.</p>
        <Link className="btn primary" to="/quote">Request a Quote</Link></Reveal>
      </Section>
    </>
  );
}


export const About = () => (
  <Page title="About Us"><Blueprint/><Process/>
    <p>
      Yasin Digital Solutions (YDS) is an IT and technology services
      enterprise based in Kommuru, Kakumanu Mandal, Guntur District,
      Andhra Pradesh, India. Founded by Nanasana Irfan, YDS is a
      sole proprietorship dedicated to delivering innovative,
      reliable, and affordable digital solutions.
    </p>

    <p>
      We specialize in software development, website development,
      web and mobile applications, Artificial Intelligence (AI),
      Machine Learning (ML), IT consulting, digital solutions,
      and technology training. We also provide practical,
      project-based internship opportunities to help students
      develop industry-relevant technical skills.
    </p>

    <p>
      Yasin Digital Solutions is registered as a Micro Enterprise
      under the Services sector through the Government of India's
      Udyam Registration system.
    </p>

    <h2>Business Information</h2>
    <ul>
      <li><strong>Trade Name:</strong> Yasin Digital Solutions</li>
      <li><strong>Legal Proprietor:</strong> Nanasana Irfan</li>
      <li><strong>Business Constitution:</strong> Sole Proprietorship</li>
      <li><strong>Designation:</strong> Founder & Proprietor</li>
      <li><strong>Udyam Registration:</strong> UDYAM-AP-04-0114430</li>
      <li><strong>Enterprise Category:</strong> Micro Enterprise</li>
      <li><strong>Major Activity:</strong> Services</li>
      <li><strong>Registration Date:</strong> 12 December 2025</li>
      <li><strong>Location:</strong> Kommuru, Guntur District,
        Andhra Pradesh – 522235, India</li>
    </ul>

    <p>
      Our mission is to make technology accessible, empower
      businesses through digital transformation, and create
      opportunities for students and aspiring developers through
      real-world projects and practical learning.
    </p>

    <p>
      <Link className="btn primary" to="/services">
        Our Services
      </Link>{" "}
      <Link className="btn" to="/contact">
        Contact Us
      </Link>
    </p>
  </Page>
);


export function Company() {
  const s = useLoad(() => api<Record<string, any>>("/settings"));
  const v = (k: string, d: string) => s.data?.[k] ?? d;

  return (
    <Page title="Our Company">

      <h2>Founder Information</h2>
      <div className="card">
        <table>
          <tbody>
            <tr>
              <th>Full Name</th>
              <td>{v("company.proprietor", "Nanasana Irfan")}</td>
            </tr>
            <tr>
              <th>Designation</th>
              <td>Founder & Proprietor</td>
            </tr>
            <tr>
              <th>Ownership</th>
              <td>Sole Proprietorship</td>
            </tr>
            <tr>
              <th>Business Name</th>
              <td>Yasin Digital Solutions (YDS)</td>
            </tr>
            <tr>
              <th>Country</th>
              <td>India</td>
            </tr>
            <tr>
              <th>State</th>
              <td>Andhra Pradesh</td>
            </tr>
            <tr>
              <th>District</th>
              <td>Guntur</td>
            </tr>
            <tr>
              <th>Mandal</th>
              <td>Kakumanu</td>
            </tr>
            <tr>
              <th>Village</th>
              <td>Kommuru</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>Official Business Registration</h2>
      <div className="card">
        <table>
          <tbody>
            <tr>
              <th>Trade Name</th>
              <td>{v("company.name", "Yasin Digital Solutions")}</td>
            </tr>
            <tr>
              <th>Legal Structure</th>
              <td>Sole Proprietorship</td>
            </tr>
            <tr>
              <th>Founder & Proprietor </th>
              <td>Nanasana Irfan</td>
            </tr>
            <tr>
              <th>Udyam Registration</th>
              <td>UDYAM-AP-04-0114430</td>
            </tr>
            <tr>
              <th>Enterprise Category</th>
              <td>Micro Enterprise</td>
            </tr>
            <tr>
              <th>Business Sector</th>
              <td>Services</td>
            </tr>
            <tr>
              <th>Registration Date</th>
              <td>{fmtDate(v("company.registrationDate", "2025-12-12"))}</td>
            </tr>
            <tr>
              <th>Business Location</th>
              <td>Kommuru, Guntur, Andhra Pradesh, India</td>
            </tr>
            <tr>
              <th>Website</th>
              <td>
                <a href="https://yasindigitalsolutions.space"
                   target="_blank"
                   rel="noreferrer">
                  yasindigitalsolutions.space
                </a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>Our Business Activities</h2>
      <div className="card">
        <ul>
          <li>Website Development</li>
          <li>Software Development</li>
          <li>AI & Machine Learning Solutions</li>
          <li>Android Application Development</li>
          <li>Web Application Development</li>
          <li>Digital Marketing</li>
          <li>IT Consulting and Support</li>
          <li>Cloud and Hosting Services</li>
          <li>Business Automation</li>
          <li>AI Agent Development</li>
          <li>Technology Training and Internships</li>
        </ul>
      </div>

      <h2>Our Mission</h2>
      <p>
        To develop innovative technology solutions, empower
        businesses through digital transformation, and provide
        students with practical learning and real-world project
        opportunities.
      </p>

      <h2>Company Timeline</h2>
      <div className="timeline">
        <div className="t">
          <b>12 December 2025</b>
          <br />
          Udyam registration of Yasin Digital Solutions.
        </div>
        <div className="t">
          <b>2026</b>
          <br />
          Development of software, AI/ML solutions,
          digital services and internship initiatives.
        </div>
        <div className="t">
          <b>Future Expansion</b>
          <br />
          Development of AI-powered products,
          automation platforms and digital technologies.
        </div>
      </div>

    </Page>
  );
}


export function Services() {
  const { data, loading, error } = useLoad(() => api<any[]>("/services"));
  return (
    <Section title="Services" sub="Choose a service to see what is included and request a quotation.">
      {loading ? <Loading /> : error ? <ErrorBox text={error} /> : !data?.length ? <Empty text="No services published yet." /> :
        <div className="grid">{data.map((s,i) => <Reveal index={i} key={s.id}><Link to={`/services/${s.slug}`} className="card"><div style={{ color: "var(--brand)" }}>{icons[s.slug] || <Code2 />}</div><h3>{s.title}</h3><p className="muted">{s.summary}</p></Link></Reveal>)}</div>}
    <Practice/></Section>
  );
}

export function ServiceDetail() {
  const { slug } = useParams();
  const { data, loading, error } = useLoad(() => api<any>(`/services/${slug}`), [slug]);
  if (loading) return <div className="container" style={{ padding: 40 }}><Loading /></div>;
  if (error || !data) return <Page title="Service not found"><ErrorBox text={error || "Not found"} /><Link to="/services">Back to services</Link></Page>;
  return (
    <Section title={data.title} sub={data.summary}>
      <Diagram><svg viewBox="0 0 400 70" width="100%" aria-hidden>{data.features.map((f:string,i:number)=><g key={f}><path d={`M0 35 H${i*42+20} l24 ${i%2?25:-25} H400`} fill="none" stroke="var(--brand)" strokeDasharray="7 4"/></g>)}</svg></Diagram><p style={{ maxWidth: 760 }}>{data.description}</p>
      <h3>What is included</h3>
      <div className="grid">{data.features.map((f: string) => <div className="card" key={f}>{f}</div>)}</div>
      {data.technologies.length > 0 && <><h3>Technologies</h3><div className="tags">{data.technologies.map((t: string) => <span className="tag" key={t}>{t}</span>)}</div></>}
      <Process/><h3>Interested?</h3>
      <div className="row"><Link className="btn primary" to={`/quote?service=${encodeURIComponent(data.title)}`}>Request a Quotation</Link><Link className="btn" to={`/contact`}>Ask a question</Link></div>
      <InquiryForm defaultService={data.title} compact />
    </Section>
  );
}

export const Products = () => (
  <Page title="Our Products"><Empty text="No products have been launched yet. Check back soon." /></Page>
);

export function Projects() {
  const t = useLoad(() => api<any[]>("/testimonials"));
  return (
    <Section title="Project portfolio"><Portfolio/>{!!t.data?.length && <><h3 style={{ marginTop: 30 }}>Testimonials</h3><div className="grid">{t.data.map((x) => <div className="card" key={x.id}><p>“{x.quote}”</p><b>{x.authorName}</b><div className="muted">{x.authorRole}</div></div>)}</div></>}
    </Section>
  );
}

export function Blog() {
  const { data, loading, error } = useLoad(() => api<any[]>("/blog"));
  return (
    <Section title="Blog">
      {loading ? <Loading /> : error ? <ErrorBox text={error} /> : !data?.length ? <Empty text="No posts yet." /> :
        <div className="grid">{data.map((p) => <Link key={p.slug} to={`/blog/${p.slug}`} className="card"><h3>{p.title}</h3><p className="muted">{p.excerpt}</p><small className="muted">{p.publishedAt && fmtDate(p.publishedAt)}</small></Link>)}</div>}
    </Section>
  );
}
export function BlogPost() {
  const { slug } = useParams();
  const { data, loading, error } = useLoad(() => api<any>(`/blog/${slug}`), [slug]);
  if (loading) return <div className="container" style={{ padding: 40 }}><Loading /></div>;
  if (error || !data) return <Page title="Post not found"><Link to="/blog">Back to blog</Link></Page>;
  return <Page title={data.title}><p className="muted">{data.publishedAt && fmtDate(data.publishedAt)}</p><div style={{ whiteSpace: "pre-wrap" }}>{data.content}</div></Page>;
}

export const Careers = () => (
  <Page title="Careers">
    <Empty text="There are no open positions right now." />
    <p>Interested in working with us in the future? Send a message from the <Link to="/contact">contact page</Link>, or explore our <Link to="/internships">internships</Link>.</p>
  </Page>
);

function Ack({ text }: { text: string }) { return <div className="alert ok" role="status">{text}</div>; }

export function Contact() {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setState("busy"); setErr("");
    try { await api("/contact", { method: "POST", body: { name: f.get("name"), email: f.get("email"), message: f.get("message") } }); setState("done"); }
    catch (x: any) { setErr(x.message); setState("idle"); }
  }
  return (
    <Page title="Contact Us">
      <p className="muted">Guntur, Andhra Pradesh, India · yasindigitalsolutions.com</p>
      {state === "done" ? <Ack text="Thank you. We received your message and will get back to you." /> :
        <form className="f" onSubmit={submit}>
          <label className="l">Name<input name="name" required minLength={2} maxLength={100} /></label>
          <label className="l">Email<input name="email" type="email" required /></label>
          <label className="l">Message<textarea name="message" required minLength={5} maxLength={3000} /></label>
          {err && <ErrorBox text={err} />}
          <button className="btn primary" disabled={state === "busy"}>{state === "busy" ? "Sending..." : "Send message"}</button>
        </form>}
    </Page>
  );
}

export function InquiryForm({ defaultService, compact }: { defaultService?: string; compact?: boolean }) {
  const svc = useLoad(() => api<any[]>("/services"));
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setState("busy"); setErr("");
    try {
      await api("/inquiries", { method: "POST", body: { service: f.get("service"), name: f.get("name"), email: f.get("email"), phone: f.get("phone") || undefined, details: f.get("details"), budget: f.get("budget") || undefined } });
      setState("done");
    } catch (x: any) { setErr(x.message); setState("idle"); }
  }
  if (state === "done") return <Ack text="Thank you. Your inquiry was received and our team will review it and contact you." />;
  return (
    <form className="f" onSubmit={submit} style={compact ? { marginTop: 14 } : undefined}>
      {compact && <h3 style={{ margin: 0 }}>Service inquiry</h3>}
      <label className="l">Service<select key={String(svc.loading)} name="service" defaultValue={defaultService || ""} required><option value="" disabled>Select a service</option>{svc.data?.map((s) => <option key={s.id}>{s.title}</option>)}{["Digital marketing","IT support and maintenance","Business automation"].filter(name=>!svc.data?.some(s=>s.title.toLowerCase()===name.toLowerCase())).map(name=><option key={name}>{name}</option>)}<option>Other / Not sure</option></select></label>
      <label className="l">Estimated budget<select name="budget" defaultValue=""><option value="">Prefer not to say</option><option>Under ₹25,000</option><option>₹25,000 – ₹1,00,000</option><option>₹1,00,000 – ₹5,00,000</option><option>Above ₹5,00,000</option></select></label>
      <label className="l">Project requirements<textarea name="details" required minLength={10} maxLength={3000} /></label>
      <label className="l">Your name<input name="name" required minLength={2} maxLength={100} /></label>
      <label className="l">Email<input name="email" type="email" required /></label>
      <label className="l">Phone (optional)<input name="phone" maxLength={20} /></label>
      {err && <ErrorBox text={err} />}
      <button className="btn primary" disabled={state === "busy"}>{state === "busy" ? "Submitting..." : "Submit inquiry"}</button>
    </form>
  );
}

export function Quote() {
  const [sp] = useSearchParams();
  return <Page title="Request a Quote"><p className="muted">Describe your project and we will get back to you with a quotation.</p><InquiryForm defaultService={sp.get("service") || undefined} /></Page>;
}

export const Privacy = () => (
  <Page title="Privacy Policy">
    <p className="muted">Draft for review. Have this checked by a qualified professional before relying on it.</p>
    <p>Yasin Digital Solutions collects only the information you submit: contact details, project inquiries, internship applications and account details. We use it to respond to you, run the internship programme, and operate our services.</p>
    <p>Passwords are stored as one-way hashes. We do not sell personal information. Certificate verification pages show only the holder’s name, programme and dates.</p>
    <p>To ask about or request removal of your data, contact us from the <Link to="/contact">contact page</Link>.</p>
  </Page>
);
export const Terms = () => (
  <Page title="Terms and Conditions">
    <p className="muted">Draft for review. Have this checked by a qualified professional before relying on it.</p>
    <p>By using this website you agree to provide accurate information and not to misuse the platform. Quotations are estimates until confirmed in writing. Internship certificates are issued only after the programme’s completion requirements are verified by an administrator, and may be revoked if issued in error.</p>
  </Page>
);
export const NotFound = () => <Page title="Page not found"><p>That page does not exist. <Link to="/">Go home</Link></p></Page>;
