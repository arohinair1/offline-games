import { BrowserRouter, Route, Routes } from "react-router";
import { GameScreen } from "./shell/GameScreen";
import { HomeScreen } from "./shell/HomeScreen";
import { NotFound } from "./shell/NotFound";
import { UpdatePrompt } from "./shell/UpdatePrompt";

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
        {/*
          Stats dashboard: add one route here, and only this line.
          <Route path="/stats" element={<StatsScreen />} />
        */}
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
