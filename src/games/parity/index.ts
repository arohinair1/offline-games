import { lazy } from "react";
import type { GameModule } from "../types";
import { ParityIcon } from "./ParityIcon";
import { parityGameId } from "./payload";

export const parityGame = {
  id: parityGameId,
  name: "Parity",
  description: "Even or odd. Eight quick calls.",
  icon: ParityIcon,
  component: lazy(() => import("./ParityGame")),
} satisfies GameModule;
