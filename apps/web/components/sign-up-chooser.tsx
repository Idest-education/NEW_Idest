"use client";

import { SignUp } from "@clerk/nextjs";
import { useState } from "react";
import { useT } from "../lib/i18n";
import { Icon } from "./icon";
import styles from "./sign-up-chooser.module.css";

type Pick = "learner" | "teacher";

/**
 * Asks learner or teacher before Clerk's form. The choice rides on the sign-up as
 * `unsafeMetadata.role`; the server copies it to the account on first sync.
 * `step`: Clerk's later steps (verify email, continue) skip the question, since the
 * sign-up and its metadata already exist by then.
 */
export function SignUpChooser({ step }: { step: boolean }) {
  const [role, setRole] = useState<Pick | null>(null);
  const t = useT().signUp;

  if (step) return <SignUp />;
  if (role) {
    return (
      <div className="stack" style={{ justifyItems: "center" }}>
        <button className="btn btn-ghost btn-sm" onClick={() => setRole(null)}>
          <Icon name="arrow_back" /> {role === "learner" ? t.asLearner : t.asTeacher}
        </button>
        <SignUp unsafeMetadata={{ role }} />
      </div>
    );
  }
  return (
    <div className={styles.wrap}>
      <h1 className="page-title">{t.question}</h1>
      <div className={styles.choices}>
        <button className={`card ${styles.choice}`} onClick={() => setRole("learner")}>
          <Icon name="school" />
          <strong>{t.learner}</strong>
          <span className="muted">{t.learnerBody}</span>
        </button>
        <button className={`card ${styles.choice}`} onClick={() => setRole("teacher")}>
          <Icon name="co_present" />
          <strong>{t.teacher}</strong>
          <span className="muted">{t.teacherBody}</span>
        </button>
      </div>
    </div>
  );
}
