import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { GameScreen } from "./shell/GameScreen";
import { HomeScreen } from "./shell/HomeScreen";
import { NotFound } from "./shell/NotFound";
import { UpdatePrompt } from "./shell/UpdatePrompt";

const StatsScreen = lazy(() => import("./dashboard/StatsScreen"));

export function AppRoutes() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <UpdatePrompt />
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/play/:gameId" element={<GameScreen />} />
        <Route
          path="/stats"
          element={
            <Suspense fallback={<main id="main" className="boot">Loading stats…</main>}>
              <StatsScreen />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
