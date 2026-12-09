import { lazy } from "react";
import type { GameModule } from "../types";
import { ParityIcon } from "./ParityIcon";
import { parityGameId } from "./payload";
import { parityCalls } from "./stats";

export const parityGame = {
  id: parityGameId,
  name: "Parity",
  description: "Even or odd. Eight quick calls.",
  icon: ParityIcon,
  component: lazy(() => import("./ParityGame")),
  stats: { analyzers: [parityCalls] },
} satisfies GameModule;
