"use client";

import { useRouter } from "next/navigation";
import { useT } from "../lib/i18n";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import styles from "./grader-picker.module.css";

const NEW = "__new";

/** "Grader: IELTS ▾" beside a submit button. `""` is the built-in IELTS grader. Teachers only. */
export function GraderPicker({ value, onChange }: { value: string; onChange: (graderId: string) => void }) {
  const api = useApi();
  const router = useRouter();
  const t = useT().graders;
  const { data } = useLoad("graders", api.graders);

  return (
    <label className={styles.picker}>
      <Icon name="tune" />
      <span className={styles.label}>{t.choose}</span>
      <select
        className={styles.select}
        value={value}
        onChange={(e) => (e.target.value === NEW ? router.push("/graders/new") : onChange(e.target.value))}
      >
        <option value="">{t.ielts}</option>
        {data?.map((g) => (
          <option key={g.id} value={g.id}>
            {t.option(g.name, g.latest.scaleMax)}
          </option>
        ))}
        <option value={NEW}>{t.createOption}</option>
      </select>
    </label>
  );
}
