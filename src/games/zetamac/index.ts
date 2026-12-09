import { lazy } from "react";
import type { GameModule } from "../types";
import { ZetamacIcon } from "./ZetamacIcon";
import { zetamacGameId } from "./payload";

export const zetamacGame = {
  id: zetamacGameId,
  name: "Zetamac",
  description: "Two minutes of arithmetic. It advances when the answer is right.",
  icon: ZetamacIcon,
  component: lazy(() => import("./ZetamacGame")),
} satisfies GameModule;
