"use client";

import { useT } from "../lib/i18n";
import { Composer } from "./composer";
import styles from "./landing.module.css";

/** The signed-out home page: one line on what Idest is, then a working grader. */
export function Landing() {
  const t = useT().landing;
  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="hero-h">
        <h1 id="hero-h" className={styles.headline}>
          {t.headline}
          <span className={styles.highlight}>{t.highlight}</span>
        </h1>
        <p className={styles.lead}>{t.lead}</p>
      </section>

      <section id="grade" className={styles.grade} aria-labelledby="grade-h">
        <h2 id="grade-h" className={styles.h2}>
          {t.tryNow}
        </h2>
        <Composer variant="landing" />
      </section>
    </div>
  );
}
