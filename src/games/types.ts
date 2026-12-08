import type { ComponentType, LazyExoticComponent } from "react";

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
}
