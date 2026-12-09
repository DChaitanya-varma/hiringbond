import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { AuthPage } from "./pages/AuthPage";
import { CandidateProfilePage } from "./pages/CandidateProfilePage";
import { CandidatesDirectoryPage } from "./pages/CandidatesDirectoryPage";
import { CompaniesDirectoryPage } from "./pages/CompaniesDirectoryPage";
import { CompanyProfilePage } from "./pages/CompanyProfilePage";
import { ContentHubPage } from "./pages/ContentHubPage";
import { DashboardPage } from "./pages/DashboardPage";
import { HomePage } from "./pages/HomePage";
import { JobDetailPage } from "./pages/JobDetailPage";
import { JobsDirectoryPage } from "./pages/JobsDirectoryPage";
import { PlansPage } from "./pages/PlansPage";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/jobs" element={<JobsDirectoryPage />} />
          <Route path="/jobs/:slug" element={<JobDetailPage />} />
          <Route path="/categories/:industry" element={<JobsDirectoryPage />} />
          <Route path="/locations/:location" element={<JobsDirectoryPage />} />
          <Route path="/companies" element={<CompaniesDirectoryPage />} />
          <Route path="/companies/:slug" element={<CompanyProfilePage />} />
          <Route path="/candidates" element={<CandidatesDirectoryPage />} />
          <Route path="/candidates/:slug" element={<CandidateProfilePage />} />
          <Route path="/resume-builder" element={<CandidateProfilePage />} />
          <Route path="/plans" element={<PlansPage />} />
          <Route path="/content" element={<ContentHubPage />} />
          <Route path="/content/articles/:slug" element={<ContentHubPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
