import { Navigate, Route, Routes } from 'react-router-dom'
import { PublicLayout, AppLayout } from './components/Layout'
import { Home, InfoPage } from './pages/PublicPages'
import { ContactPage, PrivacyPage, TermsPage } from './pages/LegalPages'
import { AuthConfirmPage, AuthErrorPage, OnboardingPage } from './pages/OnboardingPages'
import { SignInPage } from './pages/SignInPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { Dashboard } from './features/dashboard/Dashboard'
import { AccountPage } from './features/account/AccountPage'
import { Websites } from './features/websites/Websites'
import { AuditList, NewAudit } from './features/audits/Audits'
import { AuditOverview } from './features/audits/AuditOverview'
import { SharedAuditView } from './features/audits/SharedAuditView'
import { Recommendations } from './features/recommendations/Recommendations'
import { CategoryPage, HistoryPage, InsightsPage, ReportsPage, WebsiteDetail } from './features/platform/PlatformPages'
import { AuditOnboarding } from './features/audits/AuditOnboarding'
import { AdminConsole, AdminGate } from './features/admin/AdminConsole'
import { AuthProvider, ProtectedWorkspace } from './features/auth/AuthBoundary'
export default function App() {
	return <Routes>
		<Route element={<PublicLayout />}>
			<Route path="/" element={<Home />} />
		</Route>
		<Route element={<PublicLayout />}>
			<Route path="/how-it-works" element={<InfoPage path="/how-it-works" />} />
			<Route path="/local-setup" element={<InfoPage path="/local-setup" />} />
			<Route path="/services" element={<Navigate to="/how-it-works" replace />} />
			<Route path="/methodology" element={<Navigate to="/how-it-works#evidence" replace />} />
			<Route path="/pricing" element={<InfoPage path="/pricing" />} />
			<Route path="/terms" element={<TermsPage />} />
			<Route path="/privacy" element={<PrivacyPage />} />
			<Route path="/contact" element={<ContactPage />} />
			<Route path="/s/:token" element={<SharedAuditView />} />
			<Route path="/start" element={<OnboardingPage />} />
			<Route path="/signin" element={<SignInPage />} />
			<Route path="/auth/error" element={<AuthErrorPage />} />
			<Route path="/auth/confirm" element={<AuthConfirmPage />} />

			{/* Legacy public routes stay recoverable without remaining part of the active IA. */}
			<Route path="/performance" element={<Navigate to="/how-it-works" replace />} />
			<Route path="/seo" element={<Navigate to="/how-it-works" replace />} />
			<Route path="/accessibility" element={<Navigate to="/how-it-works" replace />} />
			<Route path="/ai" element={<Navigate to="/how-it-works" replace />} />
			<Route path="/usability" element={<Navigate to="/how-it-works" replace />} />
			<Route path="/technical" element={<Navigate to="/how-it-works" replace />} />
			<Route path="/about" element={<Navigate to="/" replace />} />
			<Route path="/concepts" element={<Navigate to="/how-it-works#evidence" replace />} />
			<Route path="/concepts/reliability" element={<Navigate to="/how-it-works#evidence" replace />} />
			<Route path="/concepts/speed" element={<Navigate to="/how-it-works#evidence" replace />} />
			<Route path="/concepts/friendly" element={<Navigate to="/how-it-works#evidence" replace />} />
			<Route path="*" element={<NotFoundPage />} />
		</Route>
		<Route path="/app" element={<AuthProvider><ProtectedWorkspace><AppLayout /></ProtectedWorkspace></AuthProvider>}>
			<Route index element={<Navigate to="/app/dashboard" replace />} />
			<Route path="dashboard" element={<Dashboard />} />
			<Route path="account" element={<AccountPage />} />
			<Route path="websites" element={<Websites />} />
			<Route path="websites/:id" element={<WebsiteDetail />} />
			<Route path="insights" element={<InsightsPage />} />
			<Route path="audits" element={<AuditList />} />
			<Route path="audits/new" element={<AuditOnboarding />} />
			<Route path="audits/new/run" element={<NewAudit />} />
			<Route path="audits/:id" element={<AuditOverview />} />
			<Route path="performance" element={<CategoryPage category="performance" />} />
			<Route path="accessibility" element={<CategoryPage category="accessibility" />} />
			<Route path="seo" element={<CategoryPage category="seo" />} />
			<Route path="usability" element={<CategoryPage category="usability" />} />
			<Route path="technical" element={<CategoryPage category="technical" />} />
			<Route path="ai" element={<CategoryPage category="ai" />} />
			<Route path="recommendations" element={<Recommendations />} />
			<Route path="reports" element={<ReportsPage />} />
							<Route path="history" element={<HistoryPage />} />
							<Route path="admin" element={<AdminGate><AdminConsole /></AdminGate>} />
			<Route path="*" element={<NotFoundPage />} />
		</Route>
	</Routes>
}
