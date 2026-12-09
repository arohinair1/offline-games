import { Link } from "react-router";
import styles from "./NotFound.module.css";

export function NotFound({
  heading = "That page isn't here",
  body = "The link doesn't match anything in Aloft.",
}: {
  heading?: string;
  body?: string;
}) {
  return (
    <main id="main" className={styles.page}>
      <h1 className={styles.title}>{heading}</h1>
      <p className={styles.body}>{body}</p>
      <Link className={styles.home} to="/">
        Back home
      </Link>
    </main>
  );
}
