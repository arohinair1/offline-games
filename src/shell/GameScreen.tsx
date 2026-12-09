import { Suspense, useCallback, useEffect, useRef } from "react";
import type { ComponentType } from "react";
import { useNavigate, useParams } from "react-router";
import { getGame } from "../games/registry";
import type { GamePlayProps } from "../games/types";
import { GameErrorBoundary } from "./GameErrorBoundary";
import styles from "./GameScreen.module.css";
import { NotFound } from "./NotFound";

export function GameScreen() {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const goHome = useCallback(() => {
    void navigate("/");
  }, [navigate]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      goHome();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goHome]);

  const game = gameId ? getGame(gameId) : undefined;

  useEffect(() => {
    document.title = game ? `${game.name} · Aloft` : "Aloft";
    headingRef.current?.focus();
    return () => {
      document.title = "Aloft";
    };
  }, [game]);

  if (!game) {
    return (
      <NotFound
        heading="That game isn't here"
        body="Nothing in the registry uses this id."
      />
    );
  }

  const ActiveGame = game.component as ComponentType<GamePlayProps>;

  return (
    <main id="main" className={styles.screen}>
      <header className={styles.bar}>
        <button type="button" className={styles.back} onClick={goHome}>
          Home
        </button>
        <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
          {game.name}
        </h1>
      </header>
      <div className={styles.stage}>
        <GameErrorBoundary onExit={goHome}>
          <Suspense fallback={<p className={styles.loading}>Loading {game.name}…</p>}>
            <ActiveGame onExit={goHome} />
          </Suspense>
        </GameErrorBoundary>
      </div>
    </main>
  );
}
