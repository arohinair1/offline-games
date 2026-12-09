import type { ComponentType, LazyExoticComponent } from "react";
import type { Move, Session } from "../stats/types";

export interface GameIconProps {
  className?: string;
  /** When set, the icon is named for assistive tech. Omit it for decorative icons. */
  title?: string;
}

export interface GamePlayProps {
  /** Leave the game and return home. */
  onExit: () => void;
}

export type GameComponent = ComponentType<GamePlayProps>;

export interface GameStatsMetric {
  label: string;
  value: string;
  hint?: string;
}

export interface GameStatsRow {
  label: string;
  value: string;
  detail?: string;
}

/** What an analyzer hands the dashboard. The dashboard owns the layout. */
export interface GameStatsReport {
  metrics?: readonly GameStatsMetric[];
  rows?: readonly GameStatsRow[];
  note?: string;
}

export interface GameStatsInput {
  sessions: readonly Session[];
  moves: readonly Move[];
}

/**
 * Pure per-game analysis. Return null when there is nothing to show.
 * `id` is stable: reuse `set-patterns` or `zetamac-facts` to replace that built-in.
 */
export interface GameStatsAnalyzer {
  id: string;
  title: string;
  description?: string;
  analyze(input: GameStatsInput): GameStatsReport | null;
}

export interface GameStatsViewProps {
  sessions: readonly Session[];
  moves: readonly Move[];
}

export interface GameStatsExtension {
  /** Prefer analyzers. The dashboard renders the report. */
  analyzers?: readonly GameStatsAnalyzer[];
  /** Custom panel for what a report cannot express. Lazy-load it. */
  view?:
    | ComponentType<GameStatsViewProps>
    | LazyExoticComponent<ComponentType<GameStatsViewProps>>;
}

/**
 * One self-contained game. The shell renders `component` at /play/:id.
 * Adding a game is a new folder plus one line in the registry.
 */
export interface GameModule {
  /** Stable kebab-case id. This is the stats `gameId` and the route. Never rename it. */
  id: string;
  name: string;
  /** One or two short sentences on the home card. */
  description: string;
  icon: ComponentType<GameIconProps>;
  /** Eager component or `lazy(() => import("./Game"))`. Prefer lazy. */
  component: GameComponent | LazyExoticComponent<GameComponent>;
  /**
   * Optional stats for /stats. Omit it and the dashboard still shows totals.
   * Built-in Set and Zetamac analysis stays until an analyzer reuses its id.
   */
  stats?: GameStatsExtension;
}
