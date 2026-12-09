import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import styles from "./GameScreen.module.css";

interface Props {
  children: ReactNode;
  onExit: () => void;
}

interface State {
  error: Error | null;
}

export class GameErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className={styles.crash} role="alert">
          <p>This game hit a snag.</p>
          <button type="button" onClick={this.props.onExit}>
            Back home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
