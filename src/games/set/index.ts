import { lazy } from "react";
import type { GameModule } from "../types";
import { setGameId } from "./payload";
import { SetIcon } from "./SetIcon";

export const setGame = {
  id: setGameId,
  name: "Set",
  description: "Find a set of three. Classic deck, or a shorter junior game.",
  icon: SetIcon,
  component: lazy(() => import("./SetGame")),
} satisfies GameModule;
