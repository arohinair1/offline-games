import { lazy } from "react";
import type { GameModule } from "../types";
import { setGameId } from "./payload";
import { SetIcon } from "./SetIcon";

export const setGame = {
  id: setGameId,
  name: "Set",
  description: "Find a set of three. Classic deck, junior, or a drill on one type.",
  icon: SetIcon,
  component: lazy(() => import("./SetGame")),
  stats: {
    view: lazy(() => import("./SetStats")),
  },
} satisfies GameModule;
