import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import useAuth from "../context/useAuth";

const steps = [
  ["File a report", "Describe what you lost or found. Add a location and a photo if you have one."],
  ["Compare possible matches", "Search in your own words or start with a photo. Open a promising report to check the details."],
  ["Arrange the return", "Verify the claim, choose whether to share contact details, and confirm receipt after handover."],
];

const examples = {
  text: { label: "Description", query: "Green bottle near the reading room", result: "Olive insulated bottle", location: "Library · Found report", shape: "bottle" },
  image: { label: "Photo", query: "Brown leather wallet photo", result: "Slim leather wallet", location: "Main entrance · Found report", shape: "wallet" },
};

function MatchDemo() {
  const [mode, setMode] = useState("text");
  const example = examples[mode];
  return (
    <section aria-label="Illustrative matching demo" className="match-demo">
      <div className="demo-header">
        <h2>Match explorer</h2>
        <span>Illustrative demo</span>
      </div>
      <fieldset className="demo-switch">
        <legend className="sr-only">Example search method</legend>
        {Object.entries(examples).map(([key, { label }]) => (
          <button aria-pressed={mode === key} key={key} onClick={() => setMode(key)} type="button">{label}</button>
        ))}
      </fieldset>
      <div className="demo-viewport" aria-hidden="true">
        <div className="demo-target" />
        <div className="demo-crosshair" />
        <div className={`demo-object demo-${example.shape}`} key={mode} />
        <div className="demo-beam" />
      </div>
      <div className="demo-result" aria-live="polite" aria-atomic="true">
        <div><p>Example query</p><strong>{example.query}</strong></div>
        <div><p>Example match</p><strong>{example.result}</strong><small>{example.location}</small></div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  const { isAuthenticated } = useAuth();
  const landing = useRef(null);

  useEffect(() => {
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("revealed");
        observer.unobserve(target);
      }
    }, { threshold: 0.15 });
    landing.current?.querySelectorAll("[data-reveal]").forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  return (
    <main className="landing" ref={landing}>
      <section className="landing-hero site-width">
        <div className="hero-copy">
          <p className="product-label">Lost &amp; Found / Recovery Desk</p>
          <h1>Missing things.<br /><em>Found again.</em></h1>
          <p className="hero-description">Report a loss, share a discovery, or search by description and photo. Follow a possible match all the way to a verified return.</p>
          <div className="flex flex-wrap gap-3">
            <Link className="btn-primary" to={isAuthenticated ? "/dashboard" : "/signup"}>{isAuthenticated ? "Open workspace" : "Get started"} <span aria-hidden="true">↗</span></Link>
            <Link className="btn-secondary" to="/browse">Browse reports</Link>
          </div>
        </div>
        <MatchDemo />
      </section>

      <section className="recovery-band" id="how-it-works">
        <div className="site-width editorial-section" data-reveal>
          <div className="editorial-intro">
            <p className="product-label">The recovery workflow</p>
            <h2>From report<br />to return.</h2>
            <Link className="editorial-link" to="/post-item?type=LOST">Report a lost item <span aria-hidden="true">↗</span></Link>
          </div>
          <ol className="workflow-steps">
            {steps.map(([title, description], index) => (
              <li key={title}><span className="step-number" aria-hidden="true">0{index + 1}</span><div><h3>{title}</h3><p>{description}</p></div></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="site-width editorial-section" data-reveal>
        <div className="editorial-intro">
          <p className="product-label">AI search</p>
          <h2>Start with<br />what you know.</h2>
        </div>
        <div className="search-feature-list">
          <Link to="/search"><div><h3>Describe the item</h3><p>Try a color, a landmark, or a distinguishing detail. Search can surface related reports and handle common misspellings.</p></div><span aria-hidden="true">↗</span></Link>
          <Link to="/search?tab=image"><div><h3>Search with a photo</h3><p>Upload a JPEG or PNG to compare it with photos in active reports.</p></div><span aria-hidden="true">↗</span></Link>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="site-width flex flex-wrap items-center justify-between gap-5 py-8">
          <Link className="site-brand" to="/"><span aria-hidden="true" className="brand-mark" />Recovery Desk</Link>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
            <a href="#how-it-works">How it works</a>
            <Link to="/search">AI search</Link>
            <Link to={isAuthenticated ? "/dashboard" : "/login"}>{isAuthenticated ? "Your workspace" : "Sign in"}</Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}
