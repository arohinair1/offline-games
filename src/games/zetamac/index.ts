import { lazy } from "react";
import type { GameModule } from "../types";
import { ZetamacIcon } from "./ZetamacIcon";
import { zetamacGameId } from "./payload";

export const zetamacGame = {
  id: zetamacGameId,
  name: "Zetamac",
  description: "A timed sprint, or a drill on one skill. It advances when the answer is right.",
  icon: ZetamacIcon,
  component: lazy(() => import("./ZetamacGame")),
  stats: {
    view: lazy(() => import("./ZetamacStats")),
  },
} satisfies GameModule;
