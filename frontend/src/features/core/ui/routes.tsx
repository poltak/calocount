import { APP_NAME } from "@app/common/features/core/utils/app-name";
import { lazy, Suspense, useMemo } from "react";
import { Link, Outlet, Route, Routes, useLocation } from "react-router";
import { AccountSection } from "../../auth/ui/account-section.js";
import { AuthProvider, useAuth } from "../../auth/ui/auth-context.js";
import { SessionGate } from "../../auth/ui/session-gate.js";
import { SignInPage } from "../../auth/ui/sign-in-page.js";
import {
  DashboardPage,
  type DashboardSlots,
} from "../../entries/ui/dashboard-page.js";
import { CalendarPanel } from "../../history/ui/calendar-panel.js";
import { InsightsSection } from "../../insights/ui/insights-section.js";
import { SettingsButton } from "../../settings/ui/settings-button.js";
import { SettingsDialog } from "../../settings/ui/settings-dialog.js";
import {
  SettingsProvider,
  useSettings,
} from "../../settings/ui/settings-context.js";
import { ProfileSwitch } from "../../partner-profile/ui/profile-switch.js";
import { PrivacyPage } from "../../public-view/ui/privacy-page.js";
import { useWeights, WeightProvider } from "../../weights/ui/weight-context.js";
import { EditableWeightTrendPanel } from "../../weights/ui/editable-weight-trend-panel.js";
import { WeightTrendPanel } from "../../weights/ui/weight-trend-panel.js";
import { FrontendAppProvider, useFrontendApp } from "./frontend-app-context.js";
import { ErrorBoundary } from "./error-boundary.js";
import { PageErrorFallback } from "./error-fallbacks.js";
import type { ProtectedPageContext } from "./signed-in-user.js";

const SettingsForm = lazy(async () => ({
  default: (await import("../../settings/ui/settings-form.js")).SettingsForm,
}));

/** A page without a layout of its own gets this header, with the way out. */
function ProtectedLayout() {
  const { logic, state } = useAuth();
  const location = useLocation();
  // The session gate renders this layout only for a signed-in user.
  const pageContext = useMemo<ProtectedPageContext>(
    () => ({ authEvents: logic.events }),
    [logic.events],
  );
  return (
    <>
      <header>
        <Link className="brand" to="/owner">
          {APP_NAME}
        </Link>
        <div className="session-actions">
          <button
            disabled={state.signOutState === "running"}
            onClick={() => void logic.signOut()}
          >
            Sign out
          </button>
        </div>
      </header>
      {state.signOutError && <p role="alert">{state.signOutError}</p>}
      <main>
        {/* A page that fails leaves the header usable. Navigation clears the failure. */}
        <ErrorBoundary resetKey={location.key} Fallback={PageErrorFallback}>
          <Outlet context={pageContext} />
        </ErrorBoundary>
      </main>
    </>
  );
}

/** The owner pages draw their own top bar, and share one settings dialog. */
function OwnerLayout() {
  const location = useLocation();
  return (
    <SettingsProvider>
      <WeightProvider>
        <ErrorBoundary resetKey={location.key} Fallback={PageErrorFallback}>
          <Outlet />
        </ErrorBoundary>
      </WeightProvider>
    </SettingsProvider>
  );
}

/** The parts that other features give the dashboard, for the owner and for a visitor. */
const DASHBOARD_SLOTS: DashboardSlots = {
  renderCalendar: (props) => <CalendarPanel {...props} />,
  renderWeightTrend: (props) =>
    props.audience === "public" ? (
      <WeightTrendPanel
        trendDates={props.trendDates}
        trendWeights={props.trendWeights}
        trendRange={props.trendRange}
        historyRange="year"
        allTime={props.weightAllTime}
        onTrendRangeChange={props.onTrendRangeChange}
        onAllTime={props.onAllTime}
        selectedDate={props.selectedDate}
        action={null}
        form={null}
      />
    ) : (
      <EditableWeightTrendPanel {...props} />
    ),
  renderInsights: (props) => <InsightsSection {...props} />,
};

/** The owner dashboard with the parts that other features give it. */
function OwnerDashboard() {
  const { profile } = useFrontendApp();
  const settings = useSettings();
  const weights = useWeights();
  return (
    <DashboardPage
      audience="owner"
      topbarActions={<SettingsButton />}
      belowTopbar={
        <SettingsDialog>
          <Suspense
            fallback={
              <output aria-label="Loading settings">Loading settings…</output>
            }
          >
            <SettingsForm />
          </Suspense>
          <AccountSection />
        </SettingsDialog>
      }
      settingsEvents={settings.logic.events}
      weightEvents={weights.logic.events}
      weightBusy={weights.logic.busy}
      renderProfileSwitch={({ partnerProfileEnabled }) => (
        <ProfileSwitch
          profile={profile}
          partnerProfileEnabled={partnerProfileEnabled}
        />
      )}
      {...DASHBOARD_SLOTS}
    />
  );
}

/** The log that the owner shares, at `/`. A visitor has no session and no weight form. */
function PublicDashboard() {
  return <DashboardPage audience="public" {...DASHBOARD_SLOTS} />;
}

/** The pages under `/owner/partner` talk to the partner log of the same sign-in. */
function PartnerLayout() {
  const app = useFrontendApp();
  const partnerApp = useMemo(
    () => ({ ...app, api: app.partnerApi, profile: "partner" as const }),
    [app],
  );
  return (
    <FrontendAppProvider app={partnerApp}>
      <OwnerLayout />
    </FrontendAppProvider>
  );
}

/** The public pages need no session. The settings provider applies the theme of this device. */
function PublicLayout() {
  const location = useLocation();
  return (
    <SettingsProvider>
      <ErrorBoundary resetKey={location.key} Fallback={PageErrorFallback}>
        <Outlet />
      </ErrorBoundary>
    </SettingsProvider>
  );
}

function viewOf(pathname: string) {
  if (pathname === "/login") {
    return "sign-in";
  }
  return pathname === "/" || pathname === "/privacy" ? "public" : "owner";
}

function Shell() {
  const view = viewOf(useLocation().pathname);
  return (
    <div
      className={view === "sign-in" ? "app-shell auth-shell" : "app-shell"}
      data-view={view}
    >
      <Routes>
        <Route path="/login" element={<SignInPage />} />
        <Route element={<PublicLayout />}>
          <Route path="/" element={<PublicDashboard />} />
          <Route path="/privacy" element={<PrivacyPage />} />
        </Route>
        <Route element={<SessionGate />}>
          <Route element={<OwnerLayout />}>
            <Route path="/owner" element={<OwnerDashboard />} />
          </Route>
          <Route element={<PartnerLayout />}>
            <Route path="/owner/partner" element={<OwnerDashboard />} />
          </Route>
          <Route element={<ProtectedLayout />}>
            <Route
              path="*"
              element={
                <section>
                  <h1>Page not found</h1>
                  <Link to="/owner">Go to the start page</Link>
                </section>
              }
            />
          </Route>
        </Route>
      </Routes>
    </div>
  );
}

/** Router-agnostic composition: BrowserRouter in live, MemoryRouter in tests. */
export function AppRoutes() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
