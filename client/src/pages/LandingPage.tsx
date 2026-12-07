import {
  ShieldAlert,
  ArrowRight,
  MapPin,
  Brain,
  Camera,
  Languages,
  Users,
  CheckCircle2,
  Waves,
  Flame,
  Activity,
  Wind,
  AlertTriangle,
  Radio,
} from "lucide-react";
import { useRouter } from "@/lib/router";
import { useAuth } from "@/context/AuthContext";
import { getDashboardPathForRole } from "@/components/layout/Navbar";

export function LandingPage() {
  const { navigate } = useRouter();
  const { user } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Hero Section */}
      <section className="relative bg-[#0B192C] text-white overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(6,182,212,0.16),transparent_48%),radial-gradient(circle_at_bottom_left,rgba(37,99,235,0.18),transparent_50%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-xs font-semibold">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                RescueGrid AI — Intelligent Disaster Response & Community Rescue Network
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.1]">
                Every Second Matters.{" "}
                <span className="text-cyan-400">Every Rescue Counts.</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
                An intelligent disaster response network connecting people, rescue
                teams and emergency resources through AI-powered coordination.
              </p>

              <p className="text-xs sm:text-sm text-slate-400 italic">
                “Connecting People. Coordinating Rescue. Saving Lives.”
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={() => navigate("/sos")}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm sm:text-base shadow-lg shadow-red-600/25 transition-all cursor-pointer"
                >
                  <ShieldAlert className="w-5 h-5" />
                  Get Emergency Help (SOS)
                </button>

                <button
                  onClick={() =>
                    navigate(
                      user ? getDashboardPathForRole(user.role) : "/register?role=volunteer"
                    )
                  }
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#0B192C] font-bold text-sm sm:text-base transition-all cursor-pointer"
                >
                  {user ? "Open My Dashboard" : "Join as Volunteer"}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  onClick={() => navigate("/map")}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl border border-slate-600 hover:bg-white/10 text-slate-100 font-semibold text-sm transition-all cursor-pointer"
                >
                  <MapPin className="w-4 h-4 text-cyan-400" />
                  Live Rescue Map
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-700/80 text-xs text-slate-300 flex items-start gap-2.5 max-w-2xl">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Important Notice:</strong> RescueGrid AI is a community
                  and rescue coordination platform. It does not automatically
                  transmit alerts to official government emergency services. In
                  immediate life-threatening danger, always contact your local
                  official emergency number as well.
                </span>
              </div>
            </div>

            {/* Right Hero Command Card */}
            <div className="lg:col-span-5">
              <div className="bg-[#0F2442] border border-slate-700/80 rounded-2xl p-6 shadow-2xl space-y-5">
                <div className="flex items-center justify-between border-b border-slate-700/80 pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                      Unified Triage Pipeline
                    </p>
                    <h2 className="text-lg font-bold text-white mt-0.5">
                      Supported Disaster Scenarios
                    </h2>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-300 text-xs font-semibold border border-emerald-500/30">
                    24/7 Ready
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  {[
                    { icon: Waves, label: "Floods & Waterlogging", color: "text-cyan-400" },
                    { icon: Wind, label: "Cyclones & Storms", color: "text-sky-400" },
                    { icon: Activity, label: "Medical Emergencies", color: "text-red-400" },
                    { icon: Flame, label: "Fire & Smoke Hazards", color: "text-orange-400" },
                    { icon: AlertTriangle, label: "Earthquake Collapses", color: "text-amber-400" },
                    { icon: MapPin, label: "Infrastructure Damage", color: "text-indigo-400" },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-900/60 border border-slate-800"
                    >
                      <item.icon className={`w-4 h-4 shrink-0 ${item.color}`} />
                      <span className="font-medium text-slate-200">{item.label}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-slate-700/80 flex items-center justify-between text-xs text-slate-300">
                  <span>Quick Nav:</span>
                  <div className="flex gap-3">
                    <button
                      onClick={() => navigate("#how-it-works")}
                      className="text-cyan-300 hover:underline"
                    >
                      How It Works
                    </button>
                    <button
                      onClick={() => navigate("#ai-tech")}
                      className="text-cyan-300 hover:underline"
                    >
                      AI Engine
                    </button>
                    <button
                      onClick={() => navigate("#preparedness")}
                      className="text-cyan-300 hover:underline"
                    >
                      Safety Guide
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-600">
              How It Works
            </p>
            <h2 className="text-3xl font-bold text-slate-900 mt-2">
              From Emergency Report to Coordinated Rescue
            </h2>
            <p className="text-sm text-slate-600 mt-2">
              Four streamlined steps connect citizens in distress with verified
              rescue teams, volunteers, and nearby shelters.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                step: "01",
                title: "Submit SOS & GPS",
                desc: "Citizens submit incident details, affected headcount, optional damage photo, and automatic or manual GPS coordinates.",
              },
              {
                step: "02",
                title: "AI Priority Triage",
                desc: "Our NLP engine analyzes urgency, extracts affected counts, flags medical needs, and assigns Critical/High/Medium/Low priority.",
              },
              {
                step: "03",
                title: "Geospatial Mapping",
                desc: "Live Rescue Map visualizes color-coded incidents alongside nearby rescue teams, shelters, resources, and consented volunteers.",
              },
              {
                step: "04",
                title: "Human-Approved Dispatch",
                desc: "Administrators review smart distance-ranked team recommendations and assign responders with real-time WebSocket tracking.",
              },
            ].map((s) => (
              <div
                key={s.step}
                className="p-6 rounded-2xl bg-slate-50 border border-slate-200 hover:border-cyan-400/60 transition-colors"
              >
                <span className="inline-block font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-[#0B192C] text-cyan-300">
                  STEP {s.step}
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-4">{s.title}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Key Features */}
      <section id="features" className="py-16 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-600">
              Platform Capabilities
            </p>
            <h2 className="text-3xl font-bold text-slate-900 mt-2">
              Built for Citizens, Volunteers, Rescue Teams & Command Centers
            </h2>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: ShieldAlert,
                title: "One-Click Emergency SOS",
                desc: "Accessible SOS submission with browser GPS capture, manual fallback, image validation, and unique tracking IDs.",
                action: () => navigate("/sos"),
                cta: "Open SOS Form",
              },
              {
                icon: MapPin,
                title: "Interactive Live Rescue Map",
                desc: "Leaflet + OpenStreetMap view with color-coded priorities, rescue teams, shelters, consented volunteers, and filters.",
                action: () => navigate("/map"),
                cta: "Explore Live Map",
              },
              {
                icon: Users,
                title: "Role-Based Dashboards",
                desc: "Dedicated interfaces for Citizens, Volunteers, Rescue Teams, and Emergency Administrators with strict access control.",
                action: () => navigate("/register"),
                cta: "Create Account",
              },
              {
                icon: Brain,
                title: "Smart Resource Allocation",
                desc: "Calculates Haversine distance, team capacity, availability, and skill match to recommend optimal responders.",
                action: () => navigate("/login"),
                cta: "Admin Console",
              },
              {
                icon: Camera,
                title: "Disaster Damage Vision",
                desc: "Upload disaster photos to inspect visible floodwater, waterlogged roads, debris, and structural damage.",
                action: () => navigate("/vision"),
                cta: "Open Vision Tool",
              },
              {
                icon: Languages,
                title: "English & Telugu Assistant",
                desc: "Multilingual AI assistant helps prepare SOS reports, translate urgent phrases, and share safety guidance.",
                action: () => navigate("/assistant"),
                cta: "Chat Now",
              },
            ].map((f) => (
              <div
                key={f.title}
                className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="w-11 h-11 rounded-xl bg-[#0B192C] text-cyan-400 flex items-center justify-center">
                    <f.icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-4">{f.title}</h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">{f.desc}</p>
                </div>
                <button
                  onClick={f.action}
                  className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  {f.cta} <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* AI Technology Section */}
      <section id="ai-tech" className="py-16 bg-[#0B192C] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-10 items-center">
            <div className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">
                Transparent & Reliable AI
              </p>
              <h2 className="text-3xl font-bold">
                Honest AI Architecture with Deterministic Fallbacks
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Disaster software must never fail silently or fabricate results.
                RescueGrid AI integrates external LLM & Vision APIs when
                configured, and transparently switches to a deterministic
                rule-based engine whenever external keys are absent.
              </p>
              <ul className="space-y-2.5 text-sm text-slate-200 pt-2">
                {[
                  "Extracts disaster category, priority level, affected headcount, and medical cues.",
                  "Explicitly labels whether output came from LLM API, Rule-Based Fallback, or Admin Review.",
                  "Never fabricates confidence scores or pretends mock vision outputs are real AI.",
                  "Human-in-the-loop: Administrators can review and override any AI classification.",
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-1" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-[#0F2442] border border-slate-700 rounded-2xl p-6 space-y-4">
              <p className="text-xs font-mono text-cyan-300">
                SAMPLE NLP CLASSIFICATION OUTPUT
              </p>
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-700 text-sm text-slate-200">
                “My house is flooded and five people are trapped on the roof.”
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                  <span className="text-slate-400">Category</span>
                  <p className="font-bold text-white mt-0.5">Flood</p>
                </div>
                <div className="p-3 rounded-lg bg-red-950/50 border border-red-700/60">
                  <span className="text-red-300">Priority</span>
                  <p className="font-bold text-red-400 mt-0.5">Critical</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                  <span className="text-slate-400">Affected People</span>
                  <p className="font-bold text-white mt-0.5">5 Extracted</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                  <span className="text-slate-400">Method</span>
                  <p className="font-bold text-cyan-300 mt-0.5">LLM / Rule Engine</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Disaster Preparedness */}
      <section id="preparedness" className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-600">
              Community Preparedness
            </p>
            <h2 className="text-3xl font-bold text-slate-900 mt-2">
              Essential Disaster Safety Quick Reference
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                title: "Floods",
                tips: [
                  "Move to higher floors or elevated ground immediately.",
                  "Switch off main electricity and gas before water enters.",
                  "Avoid walking or driving through moving floodwater.",
                ],
              },
              {
                title: "Earthquakes",
                tips: [
                  "Drop, Cover, and Hold On under sturdy furniture.",
                  "Stay clear of glass windows, mirrors, and heavy shelves.",
                  "After shaking stops, evacuate to open ground away from wires.",
                ],
              },
              {
                title: "Fires",
                tips: [
                  "Evacuate via stairs immediately; never use elevators.",
                  "Stay low beneath smoke and cover mouth with a damp cloth.",
                  "Check door handles with the back of your hand before opening.",
                ],
              },
              {
                title: "Cyclones",
                tips: [
                  "Keep emergency kits: water, torch, power bank, medicines.",
                  "Secure loose outdoor objects and stay away from windows.",
                  "Monitor official meteorological advisories and shelter updates.",
                ],
              },
            ].map((guide) => (
              <div
                key={guide.title}
                className="p-5 rounded-2xl bg-slate-50 border border-slate-200"
              >
                <h3 className="font-bold text-slate-900 text-base mb-3">
                  {guide.title}
                </h3>
                <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
                  {guide.tips.map((tip) => (
                    <li key={tip} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-600 shrink-0 mt-1.5" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#081322] text-slate-400 py-10 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-white font-bold text-base">
              <ShieldAlert className="w-5 h-5 text-cyan-400" />
              RescueGrid AI
            </div>
            <p className="text-xs mt-1 max-w-md">
              RescueGrid AI – Intelligent Disaster Response & Community Rescue
              Network. Built for rapid emergency coordination and transparent AI
              triage.
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-xs font-medium text-slate-300">
            <button onClick={() => navigate("/sos")} className="hover:text-cyan-400">
              Emergency SOS
            </button>
            <button onClick={() => navigate("/map")} className="hover:text-cyan-400">
              Live Rescue Map
            </button>
            <button onClick={() => navigate("/vision")} className="hover:text-cyan-400">
              Vision Analysis
            </button>
            <button onClick={() => navigate("/assistant")} className="hover:text-cyan-400">
              AI Assistant
            </button>
            <button onClick={() => navigate("/login")} className="hover:text-cyan-400">
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
