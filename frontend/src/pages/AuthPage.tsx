import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Building2, KeyRound, UserCheck } from "lucide-react";
import { apiRequest } from "../api/client";
import { Layout } from "../components/Layout";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";
import type { AuthUser } from "../types";

export function AuthPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { loginWithToken, demoLogin } = useAuth();

  const [mode, setMode] = useState<"login" | "register">(
    searchParams.get("mode") === "register" ? "register" : "login"
  );
  const [roleTab, setRoleTab] = useState<"candidate" | "recruiter">("candidate");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Login form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Candidate signup custom fields
  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPassword, setCPassword] = useState("");
  const [cEducation, setCEducation] = useState("");
  const [cExpYears, setCExpYears] = useState("1");
  const [cExpLevel, setCExpLevel] = useState("Fresher");
  const [cSkills, setCSkills] = useState("Python, React, SQL");
  const [cSalary, setCSalary] = useState("800000");
  const [cLocation, setCLocation] = useState("Bengaluru, India");
  const [cNotice, setCNotice] = useState("15");
  const [cAvailability, setCAvailability] = useState("Immediate");
  const [cLinkedin, setCLinkedin] = useState("");
  const [cGithub, setCGithub] = useState("");

  // Recruiter/Company signup custom fields
  const [rName, setRName] = useState("");
  const [rEmail, setREmail] = useState("");
  const [rPassword, setRPassword] = useState("");
  const [rCompany, setRCompany] = useState("");
  const [rIndustry, setRIndustry] = useState("AI & Machine Learning");
  const [rType, setRType] = useState("Product");
  const [rSize, setRSize] = useState("11-200");
  const [rWebsite, setRWebsite] = useState("");
  const [rGst, setRGst] = useState("");
  const [rDepts, setRDepts] = useState("Engineering, Product");
  const [rLocation, setRLocation] = useState("Bengaluru, India");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await demoLogin(loginEmail, loginPassword);
      navigate("/dashboard");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCandidateRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiRequest<{ access_token: string; user: AuthUser }>("/auth/register/candidate", {
        method: "POST",
        body: JSON.stringify({
          full_name: cName,
          email: cEmail,
          password: cPassword,
          education: cEducation,
          experience_years: Number(cExpYears),
          experience_level: cExpLevel,
          skills: cSkills.split(",").map((s) => s.trim()).filter(Boolean),
          expected_salary_inr: Number(cSalary),
          location: cLocation,
          notice_period_days: Number(cNotice),
          availability: cAvailability,
          linkedin_url: cLinkedin,
          github_url: cGithub,
        }),
      });
      loginWithToken(res.access_token, res.user);
      navigate("/dashboard");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRecruiterRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiRequest<{ access_token: string; user: AuthUser }>("/auth/register/recruiter", {
        method: "POST",
        body: JSON.stringify({
          full_name: rName,
          email: rEmail,
          password: rPassword,
          company_name: rCompany,
          industry: rIndustry,
          company_type: rType,
          company_size: rSize,
          website: rWebsite,
          gst_number: rGst,
          hiring_departments: rDepts.split(",").map((s) => s.trim()).filter(Boolean),
          primary_location: rLocation,
          office_locations: [rLocation],
        }),
      });
      loginWithToken(res.access_token, res.user);
      navigate("/dashboard");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: mode === "login" ? "Sign In" : "Dual Registration" }]}>
      <SeoHead
        title={mode === "login" ? "Sign In" : "Register — Candidate or Company"}
        description="Role-isolated login and customized registration workflows for Job Seekers and Recruiting Companies."
        canonicalPath="/auth"
      />

      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="editorial-card overflow-hidden p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E0D8] pb-5">
            <div>
              <h1 className="font-display text-3xl text-[#12161F]">
                {mode === "login" ? "Access Your Workspace" : "Dual Role Registration"}
              </h1>
              <p className="mt-1 text-xs text-[#525B6C]">
                {mode === "login"
                  ? "Sign in to your role-isolated Candidate, Recruiter, or Admin dashboard."
                  : "Separate custom registration flows collect tailored Candidate resume fields or Company hiring fields."}
              </p>
            </div>
            <div className="flex rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-1 text-xs font-semibold">
              <button
                onClick={() => {
                  setMode("login");
                  setError("");
                }}
                className={`rounded-lg px-3 py-1.5 ${mode === "login" ? "bg-white text-[#12161F] shadow-sm" : "text-[#525B6C]"}`}
              >
                Sign In
              </button>
              <button
                onClick={() => {
                  setMode("register");
                  setError("");
                }}
                className={`rounded-lg px-3 py-1.5 ${mode === "register" ? "bg-white text-[#12161F] shadow-sm" : "text-[#525B6C]"}`}
              >
                Register
              </button>
            </div>
          </div>

          {error && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>}

          {mode === "login" ? (
            <div className="mt-6 space-y-6">
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#12161F]">Email Address</label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1.5 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#12161F]">Password</label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1.5 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E] focus:bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] py-3 font-grotesk text-sm font-semibold text-white hover:bg-[#0D5F59] disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" /> {busy ? "Signing in..." : "Sign In"}
                </button>
              </form>

              <div className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-4">
                <p className="font-grotesk text-xs font-bold uppercase tracking-wider text-[#525B6C]">
                  Seeded Demo Accounts (1-Click Fill &amp; Login)
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => demoLogin("aarav.sharma@example.com", "Candidate@123").then(() => navigate("/dashboard"))}
                    className="rounded-lg border border-[#E4E0D8] bg-white p-2.5 text-left text-xs hover:border-[#0F766E]"
                  >
                    <p className="font-bold text-[#12161F]">Candidate (Elite)</p>
                    <p className="text-[11px] text-[#525B6C]">aarav.sharma@example.com</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => demoLogin("talent@astra-ai.io", "Recruiter@123").then(() => navigate("/dashboard"))}
                    className="rounded-lg border border-[#E4E0D8] bg-white p-2.5 text-left text-xs hover:border-[#0F766E]"
                  >
                    <p className="font-bold text-[#12161F]">Recruiter (Astra AI)</p>
                    <p className="text-[11px] text-[#525B6C]">talent@astra-ai.io</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => demoLogin("admin@jobbers.io", "Admin@123").then(() => navigate("/dashboard"))}
                    className="rounded-lg border border-[#E4E0D8] bg-white p-2.5 text-left text-xs hover:border-[#0F766E]"
                  >
                    <p className="font-bold text-[#12161F]">Platform Admin</p>
                    <p className="text-[11px] text-[#525B6C]">admin@jobbers.io</p>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-6">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRoleTab("candidate")}
                  className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-left transition ${
                    roleTab === "candidate"
                      ? "border-[#0F766E] bg-emerald-50/50 text-[#12161F]"
                      : "border-[#E4E0D8] bg-white text-[#525B6C]"
                  }`}
                >
                  <UserCheck className="h-5 w-5 text-[#0F766E]" />
                  <div>
                    <p className="font-grotesk text-sm font-bold">Candidate Signup</p>
                    <p className="text-[11px]">Education, Skills, Resume &amp; Salary</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setRoleTab("recruiter")}
                  className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-left transition ${
                    roleTab === "recruiter"
                      ? "border-[#0F766E] bg-emerald-50/50 text-[#12161F]"
                      : "border-[#E4E0D8] bg-white text-[#525B6C]"
                  }`}
                >
                  <Building2 className="h-5 w-5 text-[#0F766E]" />
                  <div>
                    <p className="font-grotesk text-sm font-bold">Company / Recruiter Signup</p>
                    <p className="text-[11px]">Industry, Size, GST &amp; Departments</p>
                  </div>
                </button>
              </div>

              {roleTab === "candidate" ? (
                <form onSubmit={handleCandidateRegister} className="mt-6 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold">Full Name *</label>
                    <input required value={cName} onChange={(e) => setCName(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Email *</label>
                    <input type="email" required value={cEmail} onChange={(e) => setCEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Password *</label>
                    <input type="password" required minLength={6} value={cPassword} onChange={(e) => setCPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Highest Education *</label>
                    <input required value={cEducation} onChange={(e) => setCEducation(e.target.value)} placeholder="B.Tech CSE, IIIT" className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Experience (Years &amp; Level) *</label>
                    <div className="mt-1 flex gap-2">
                      <input type="number" step="0.5" min="0" required value={cExpYears} onChange={(e) => setCExpYears(e.target.value)} className="w-24 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                      <select value={cExpLevel} onChange={(e) => setCExpLevel(e.target.value)} className="flex-1 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm">
                        <option>Fresher</option>
                        <option>Mid-Level</option>
                        <option>Senior</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Expected Annual Salary (INR) *</label>
                    <input type="number" required value={cSalary} onChange={(e) => setCSalary(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold">Skills (comma-separated) *</label>
                    <input required value={cSkills} onChange={(e) => setCSkills(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Location *</label>
                    <input required value={cLocation} onChange={(e) => setCLocation(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Availability / Notice (Days)</label>
                    <div className="mt-1 flex gap-2">
                      <select value={cAvailability} onChange={(e) => setCAvailability(e.target.value)} className="flex-1 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm">
                        <option>Immediate</option>
                        <option>15 Days</option>
                        <option>30 Days</option>
                        <option>60+ Days</option>
                      </select>
                      <input type="number" value={cNotice} onChange={(e) => setCNotice(e.target.value)} className="w-20 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold">LinkedIn URL</label>
                    <input value={cLinkedin} onChange={(e) => setCLinkedin(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">GitHub URL</label>
                    <input value={cGithub} onChange={(e) => setCGithub(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <button type="submit" disabled={busy} className="w-full rounded-xl bg-[#0F766E] py-3 font-grotesk text-sm font-semibold text-white hover:bg-[#0D5F59]">
                      {busy ? "Creating Candidate Profile..." : "Create Candidate Account"}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleRecruiterRegister} className="mt-6 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold">Recruiter Name *</label>
                    <input required value={rName} onChange={(e) => setRName(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Work Email *</label>
                    <input type="email" required value={rEmail} onChange={(e) => setREmail(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Password *</label>
                    <input type="password" required minLength={6} value={rPassword} onChange={(e) => setRPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Company Name *</label>
                    <input required value={rCompany} onChange={(e) => setRCompany(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Industry *</label>
                    <input required value={rIndustry} onChange={(e) => setRIndustry(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Company Type &amp; Size *</label>
                    <div className="mt-1 flex gap-2">
                      <select value={rType} onChange={(e) => setRType(e.target.value)} className="flex-1 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm">
                        <option>Product</option>
                        <option>Startup</option>
                        <option>Service</option>
                        <option>MNC</option>
                        <option>Recruiter / Agency</option>
                      </select>
                      <select value={rSize} onChange={(e) => setRSize(e.target.value)} className="flex-1 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm">
                        <option value="1-10">1-10 employees</option>
                        <option value="11-200">11-200 employees</option>
                        <option value="201+">201+ employees</option>
                        <option value="Agency (Any Size)">Agency (Any Size)</option>
                      </select>
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 sm:col-span-2">
                    <strong>Recommended Tier:</strong>{" "}
                    {rType.includes("Agency") || rSize.includes("Agency")
                      ? "Hiring Partner (Agency · ₹29,999/mo demo)"
                      : rSize === "1-10"
                      ? "Startup Employer (₹0)"
                      : rSize === "11-200"
                      ? "Professional Employer (₹4,999/mo demo)"
                      : "Enterprise Employer (₹14,999/mo demo)"}
                    <span className="block mt-0.5 text-[11px] text-emerald-800">
                      Your company starts on Startup Employer (₹0) with zero automatic charges. You can upgrade via simulated checkout anytime.
                    </span>
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Company Website</label>
                    <input value={rWebsite} onChange={(e) => setRWebsite(e.target.value)} placeholder="https://company.com" className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">GST Number</label>
                    <input value={rGst} onChange={(e) => setRGst(e.target.value)} placeholder="29ABCDE1234F1Z5" className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Hiring Departments (comma-separated) *</label>
                    <input required value={rDepts} onChange={(e) => setRDepts(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold">Primary Location *</label>
                    <input required value={rLocation} onChange={(e) => setRLocation(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <button type="submit" disabled={busy} className="w-full rounded-xl bg-[#0B0F17] py-3 font-grotesk text-sm font-semibold text-white hover:bg-[#1E293B]">
                      {busy ? "Setting Up Employer Workspace..." : "Create Employer Account"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
