import React, { lazy } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import App from "./App";
import { RouteErrorBoundary } from "./components/RouteErrorBoundary";
import "./styles.css";
import "./styles/workspace44.css";

const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const MaterialsLibraryPage = lazy(() => import("./pages/MaterialsLibraryPage"));
const MaterialDetailPage = lazy(() => import("./pages/MaterialDetailPage"));
const WorkspacePage = lazy(() => import("./pages/WorkspacePage"));
const HistoryPage = lazy(() => import("./pages/HistoryPage"));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const DemoPage = lazy(() => import("./pages/DemoPage"));
const GuidePage = lazy(() => import("./pages/GuidePage"));
const InstructorPage = lazy(() => import("./pages/InstructorPage"));
const SessionPage = lazy(() => import("./pages/SessionPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "materials", element: <MaterialsLibraryPage /> },
      { path: "materials/:documentId", element: <MaterialDetailPage /> },
      { path: "learn", element: import.meta.env.VITE_LEGACY_OLLAMA === "true" ? <Navigate to="/materials" replace /> : <DashboardPage preparation /> },
      { path: "learn/session/:sessionId", element: <SessionPage /> },
      { path: "session/:sessionId", element: <SessionPage /> },
      { path: "workspace", element: <WorkspacePage /> },
      { path: "history", element: <HistoryPage /> },
      { path: "settings", element: <SettingsPage /> },
      // Preserved legacy direct URLs for compatibility
      { path: "analytics", element: <AnalyticsPage /> },
      { path: "demo", element: <DemoPage /> },
      { path: "guide", element: <GuidePage /> },
      { path: "instructor", element: <InstructorPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </React.StrictMode>,
);
