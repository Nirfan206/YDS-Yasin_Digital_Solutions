import {rhythm} from "./rhythm";
import {BackToTop,Progress,spring,useQuiet} from "./Motion";
import { lazy, Suspense } from "react";
import { MotionConfig,motion } from "motion/react";
import { useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  Navigate,
} from "react-router-dom";

import { Menu, Moon, Sun, X, Bot } from "lucide-react";

import { useAuth, Protected } from "./auth";

import {
  Home,
  About,
  Company,
  Services,
  ServiceDetail,
  Products,
  Projects,
  Careers,
  Contact,
  Quote,
  Privacy,
  Terms,
  Blog,
  BlogPost,
  NotFound,
} from "./pages/Public";

import {
  Internships,
  InternshipDetail,
  Apply,
} from "./pages/Internships";

import { Login, Register } from "./pages/Auth";
import { Verify } from "./pages/Verify";
const Portal = lazy(() => import("./pages/Portal").then(m => ({default:m.Portal})));
const Workspace = lazy(()=>import("./pages/Workspace"));
const Admin = lazy(() => import("./pages/Admin").then(m => ({default:m.Admin})));
const AIWorkforce = lazy(() => import("./pages/AIWorkforce").then(m => ({default:m.AIWorkforce})));
import { Academy, AcademyCourse, AcademyDashboard } from "./pages/Academy";
import { AcademyVerify } from "./pages/AcademyVerify";

const Manage=lazy(()=>import("./experience/Manage").then(m=>({default:m.Manage})));
function Nav() {
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);

  const [dark, setDark] = useState(() =>
    localStorage.getItem("yds_theme")
      ? localStorage.getItem("yds_theme") === "dark"
      : true
  );

  const loc = useLocation();
  useEffect(()=>{
    if(!open)return;
    const nav=document.getElementById("navigation");
    nav?.querySelector("a")?.focus({preventScroll:true});
    const dismiss=(event:Event)=>{
      if(!nav?.contains(event.target as Node)&&!(event.target as Element).closest?.(".burger"))setOpen(false);
    };
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("focusin",dismiss);
    return()=>{document.removeEventListener("pointerdown",dismiss);document.removeEventListener("focusin",dismiss)};
  },[open]);
  useEffect(()=>{const onScroll=()=>document.querySelector("header.nav")?.classList.toggle("raised",scrollY>24);onScroll();window.addEventListener("scroll",onScroll,{passive:true});return()=>window.removeEventListener("scroll",onScroll)},[])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("yds_theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  return (
    <header className="nav" onKeyDown={e=>{if(e.key==="Escape"){setOpen(false);document.querySelector<HTMLButtonElement>(".burger")?.focus()}}}>
      <div className="container bar">
        <Link to="/" className="logo">
          <img src="/yds.png" width="68" height="68" alt="Yasin Digital Solutions" />
        </Link>

        <nav
          className={`links ${open ? "open" : ""}`}
          id="navigation" aria-label="Main" onClick={()=>setOpen(false)}
        >
          <NavLink to="/workspace/join">Teams</NavLink>
          <NavLink to="/services">Services</NavLink>
          <NavLink to="/projects">Portfolio</NavLink>
          <NavLink to="/internships">Internships</NavLink>
          <NavLink to="/academy">YDS Academy</NavLink>
          <NavLink to="/company">Our Company</NavLink>
          <NavLink to="/blog">Blog</NavLink>
          <NavLink to="/verify">Verify Certificate</NavLink>
          <NavLink to="/contact">Contact</NavLink>
        </nav>

        <div className="row">
          <button
            className="btn sm"
            aria-label="Toggle dark mode"
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          {me ? (
            <>
              {me.role === "ADMIN" && (
                <Link className="btn sm" to="/ai-workforce">
                  <Bot size={15} />
                  AI Workforce
                </Link>
              )}

              <Link
                className="btn sm"
                to={me.role === "ADMIN" ? "/admin" : "/portal"}
              >
                {me.role === "ADMIN" ? "Admin" : "My Portal"}
              </Link>

              <button className="btn sm" onClick={logout}>
                Logout
              </button>
            </>
          ) : (
            <>
              <Link className="btn sm" to="/login">
                Login
              </Link>

              <Link className="btn sm primary" to="/register">
                Register
              </Link>
            </>
          )}

          <button
            className="btn sm burger"
            aria-label="Menu" aria-expanded={open} aria-controls="navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer>
      <div className="container">
        <div className="cols">
          <div>
            <img src="/yds.png" width="86" height="86" alt="" /><h4>Yasin Digital Solutions</h4>
            <p>
              Software, AI and technology training.
              <br />
              Guntur, Andhra Pradesh, India.
              <br />
              Established 24 September 2025.
            </p>
          </div>

          <div>
            <h4>Company</h4>
            <Link to="/about">About Us</Link>
            <br />
            <Link to="/company">Our Company</Link>
            <br />
            <Link to="/careers">Careers</Link>
            <br />
            <Link to="/products">Our Products</Link>
          </div>

          <div>
            <h4>Services</h4>
            <Link to="/services">All Services</Link>
            <br />
            <Link to="/quote">Request a Quote</Link>
            <br />
            <Link to="/internships">Internships</Link>
          </div>

          <div>
            <h4>Legal</h4>
            <Link to="/privacy">Privacy Policy</Link>
            <br />
            <Link to="/terms">Terms and Conditions</Link>
            <br />
            <Link to="/verify">Verify Certificate</Link>
          </div>
        </div>

        <p style={{ marginTop: 22, fontSize: 13 }}>
          © {new Date().getFullYear()} Yasin Digital Solutions.</p>
      </div>
    </footer>
  );
}

export default function App() {
  const quiet=useQuiet(), location=useLocation();
  return (
    <>
      <a href="#content" className="skip">Skip to content</a><Nav />{!quiet&&<Progress/>}

      <MotionConfig reducedMotion="user" transition={quiet?{duration:0}:spring}><motion.main key={location.pathname} initial={quiet||location.pathname==="/"?false:{opacity:.65,y:8}} animate={{opacity:1,y:0}} transition={{duration:quiet?0:rhythm.route,ease:rhythm.ease}} id="content" tabIndex={-1}><Suspense fallback={<p role="status" className="container">Opening workspace…</p>}>
        <Routes>
          <Route path="/admin/experience" element={<Protected role="ADMIN"><Manage/></Protected>}/>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/company" element={<Company />} />

          <Route path="/services" element={<Services />} />
          <Route
            path="/services/:slug"
            element={<ServiceDetail />}
          />

          <Route
            path="/software-development"
            element={
              <Navigate
                to="/services/software-development"
                replace
              />
            }
          />

          <Route
            path="/web-development"
            element={
              <Navigate
                to="/services/web-development"
                replace
              />
            }
          />

          <Route
            path="/mobile-app-development"
            element={
              <Navigate
                to="/services/mobile-app-development"
                replace
              />
            }
          />

          <Route
            path="/ai-ml-solutions"
            element={
              <Navigate
                to="/services/ai-ml-solutions"
                replace
              />
            }
          />

          <Route path="/products" element={<Products />} />
          <Route path="/projects" element={<Projects />} />

          <Route path="/blog" element={<Blog />} />
          <Route path="/blog/:slug" element={<BlogPost />} />

          <Route path="/internships" element={<Internships />} />
          <Route
            path="/internships/:id"
            element={<InternshipDetail />}
          />
          <Route path="/academy" element={<Academy />} />
          <Route path="/academy/courses/:id" element={<AcademyCourse />} />
          <Route path="/academy/dashboard" element={<Protected role="INTERN"><AcademyDashboard /></Protected>} />
          <Route path="/academy/verify/:number" element={<AcademyVerify />} />

          <Route
            path="/apply/:id"
            element={
              <Protected role="INTERN">
                <Apply />
              </Protected>
            }
          />

          <Route path="/careers" element={<Careers />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/quote" element={<Quote />} />

          <Route path="/workspace" element={<Workspace/>}/>
          <Route path="/workspace/join" element={<Workspace/>}/>
          <Route path="/workspace/my-requests" element={<Workspace/>}/>
          <Route path="/admin/workspace/requests" element={<Workspace/>}/>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          <Route path="/verify" element={<Verify />} />
          <Route path="/verify/:id" element={<Verify />} />

          <Route path="/portal" element={<Portal />} />

          <Route
            path="/admin"
            element={
              <Protected role="ADMIN">
                <Admin />
              </Protected>
            }
          />

          {/* YDS AI Workforce - Admin Only */}
          <Route
            path="/ai-workforce"
            element={
              <Protected role="ADMIN">
                <AIWorkforce />
              </Protected>
            }
          />

          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense></motion.main></MotionConfig>

      <BackToTop/><Footer />
    </>
  );
}
