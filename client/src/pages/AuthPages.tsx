import React, { useState, useEffect } from "react";
import { ShieldAlert, LogIn, UserPlus, ArrowRight, KeyRound } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "@/lib/router";
import { getDashboardPathForRole } from "@/components/layout/Navbar";

export function LoginPage() {
  const { login, addToast, user } = useAuth();
  const { navigate } = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(getDashboardPathForRole(user.role));
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const loggedInUser = await login(email, password);
      addToast({
        title: `Welcome back, ${loggedInUser.name}`,
        variant: "success",
      });
      navigate(getDashboardPathForRole(loggedInUser.role));
    } catch (err: any) {
      setError(err.message || "Login failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
  };

  return (
    <div className="min-h-[calc(100vh-64px)] bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="max-w-4xl w-full grid md:grid-cols-12 gap-6 items-start">
        <div className="md:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
          <div className="flex items-center gap-2.5 mb-6">
            <div className="w-10 h-10 rounded-xl bg-[#0B192C] text-cyan-400 flex items-center justify-center">
              <LogIn className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Sign In to RescueGrid AI
              </h1>
              <p className="text-xs text-slate-500">
                Access your Citizen, Volunteer, Rescue Team, or Admin portal
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-[#0B192C] hover:bg-[#16325B] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting ? "Signing In..." : "Sign In"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="mt-5 text-xs text-slate-600 text-center">
            Need a new account?{" "}
            <button
              onClick={() => navigate("/register")}
              className="font-semibold text-blue-600 hover:underline"
            >
              Register here
            </button>
          </p>
        </div>

        {/* Hackathon Demo Credentials Helper */}
        <div className="md:col-span-5 bg-[#0B192C] text-white rounded-2xl p-6 border border-slate-800 space-y-4">
          <div className="flex items-center gap-2 text-cyan-300">
            <KeyRound className="w-4 h-4" />
            <h2 className="text-sm font-bold uppercase tracking-wider">
              Demo Role Accounts
            </h2>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Click any role below to fill sample hackathon credentials for
            testing. You can also register your own account anytime.
          </p>

          <div className="space-y-2.5">
            {[
              {
                role: "Citizen (DEMO)",
                email: "citizen.demo@rescuegrid.local",
                pass: "Demo@12345",
              },
              {
                role: "Volunteer (DEMO)",
                email: "volunteer1.demo@rescuegrid.local",
                pass: "Demo@12345",
              },
              {
                role: "Rescue Team (DEMO)",
                email: "team.demo@rescuegrid.local",
                pass: "Demo@12345",
              },
              {
                role: "Administrator (Dev Seed)",
                email: "admin@rescuegrid.local",
                pass: "Admin@12345!",
              },
            ].map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => fillDemo(acc.email, acc.pass)}
                className="w-full text-left p-3 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-700 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-cyan-300">{acc.role}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-white/10 text-slate-200">
                    Fill Form
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-300 mt-1 truncate">
                  {acc.email}
                </p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register, addToast, user } = useAuth();
  const { navigate, search } = useRouter();

  const initialRole = new URLSearchParams(search).get("role");
  const validInitRole =
    initialRole === "volunteer" || initialRole === "rescue_team"
      ? initialRole
      : "citizen";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"citizen" | "volunteer" | "rescue_team">(
    validInitRole
  );
  const [skills, setSkills] = useState("");
  const [location, setLocation] = useState("");
  const [teamName, setTeamName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(getDashboardPathForRole(user.role));
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const created = await register({
        name,
        email,
        phone,
        password,
        role,
        skills: skills || undefined,
        location: location || undefined,
        teamName: teamName || undefined,
      });
      addToast({
        title: "Account created!",
        description: `Signed in as ${created.role.replace("_", " ")}.`,
        variant: "success",
      });
      navigate(getDashboardPathForRole(created.role));
    } catch (err: any) {
      setError(err.message || "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-64px)] bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="max-w-lg w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-10 h-10 rounded-xl bg-cyan-500 text-[#0B192C] flex items-center justify-center">
            <UserPlus className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Create RescueGrid AI Account
            </h1>
            <p className="text-xs text-slate-500">
              Join as a Citizen, Volunteer, or Rescue Team unit
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Account Role
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "citizen", label: "Citizen" },
                { id: "volunteer", label: "Volunteer" },
                { id: "rescue_team", label: "Rescue Team" },
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRole(r.id as any)}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    role === r.id
                      ? "bg-[#0B192C] text-white border-[#0B192C]"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Password (minimum 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          {role === "rescue_team" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rescue Team Name
              </label>
              <input
                type="text"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="e.g., Coastal Rapid Boat Unit"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          )}

          {(role === "volunteer" || role === "rescue_team") && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Skills / Specialties
                </label>
                <input
                  type="text"
                  value={skills}
                  onChange={(e) => setSkills(e.target.value)}
                  placeholder="First Aid, Flood Rescue"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
              {role === "volunteer" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Area / Neighborhood
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="City / Sector"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-[#0B192C] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4" />
            {submitting ? "Creating Account..." : "Register Account"}
          </button>
        </form>

        <p className="mt-5 text-xs text-slate-600 text-center">
          Already registered?{" "}
          <button
            onClick={() => navigate("/login")}
            className="font-semibold text-blue-600 hover:underline"
          >
            Sign in
          </button>
        </p>
      </div>
    </div>
  );
}
