"use client";

import { useApi, useLoad } from "../lib/use-api";
import { GraderEditor } from "./grader-editor";
import { Icon } from "./icon";

/** Loads a grader, then edits it; saving adds a version. */
export function EditGrader({ id }: { id: string }) {
  const api = useApi();
  const { data, error } = useLoad(`grader:${id}`, () => api.grader(id));
  if (error && !data)
    return (
      <div className="page page-narrow">
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      </div>
    );
  if (!data) return <div className="page page-narrow skeleton" style={{ height: 320 }} />;
  return <GraderEditor grader={data} />;
}
