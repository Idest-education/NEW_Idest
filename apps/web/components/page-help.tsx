"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { useT } from "../lib/i18n";
import { helpTopicFor, type HelpTopic } from "../lib/page-help";
import { Icon } from "./icon";
import { useAccount } from "./session";
import styles from "./page-help.module.css";

/**
 * A labelled Help button that opens a plain-language guide for the page it is on.
 * `floating` pins it to the corner (the app shell); otherwise it sits inline (the exam page's bar).
 */
export function PageHelp({ topic, floating }: { topic?: HelpTopic; floating?: boolean }) {
  const pathname = usePathname();
  const { signedIn } = useAccount();
  const dialog = useRef<HTMLDialogElement>(null);
  const m = useT().pageHelp;
  const guide = m.topics[topic ?? helpTopicFor(pathname)];

  return (
    <>
      <button
        type="button"
        className={`btn btn-secondary ${floating ? styles.floating : "btn-sm"}`}
        onClick={() => dialog.current?.showModal()}
        aria-label={m.open}
        aria-haspopup="dialog"
      >
        <Icon name="help" /> <span>{m.button}</span>
      </button>
      <dialog
        ref={dialog}
        className={styles.sheet}
        aria-labelledby="page-help-title"
        // A click on the dimmed backdrop lands on the dialog itself.
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      >
        <div className={styles.inner}>
          <div className={styles.head}>
            <h2 id="page-help-title" className={styles.title}>
              {guide.title}
            </h2>
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => dialog.current?.close()} aria-label={m.close}>
              <Icon name="close" />
            </button>
          </div>
          <section className={styles.block}>
            <h3 className={styles.label}>{m.whatFor}</h3>
            <p>{guide.intro}</p>
          </section>
          <section className={styles.block}>
            <h3 className={styles.label}>{m.howTo}</h3>
            <ol className={styles.steps}>
              {guide.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </section>
          {"tips" in guide && guide.tips && (
            <section className={styles.block}>
              <h3 className={styles.label}>{m.tips}</h3>
              <ul className={styles.tips}>
                {guide.tips.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </section>
          )}
          {signedIn && (
            <Link href="/help" className="btn btn-secondary" onClick={() => dialog.current?.close()}>
              <Icon name="mail" /> {m.stuck}
            </Link>
          )}
        </div>
      </dialog>
    </>
  );
}
