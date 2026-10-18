import type { Messages } from "./messages/en";

export type HelpTopic = keyof Messages["pageHelp"]["topics"];

// First match wins, so specific paths come before their parents.
const ROUTES: [RegExp, HelpTopic][] = [
  [/^\/$/, "home"],
  [/^\/r\//, "result"],
  [/^\/practice\/.+/, "practiceWrite"],
  [/^\/practice\/?$/, "practice"],
  [/^\/progress/, "progress"],
  [/^\/history/, "history"],
  [/^\/batches\/new/, "newBatch"],
  [/^\/batches\/.+/, "batch"],
  [/^\/batches\/?$/, "batches"],
  [/^\/review\//, "review"],
  [/^\/graders\/.+/, "graderEdit"],
  [/^\/graders\/?$/, "graders"],
  [/^\/exams\/new/, "newExam"],
  [/^\/exams\/.+/, "exam"],
  [/^\/exams\/?$/, "exams"],
  [/^\/x\//, "examTaker"],
  [/^\/account/, "account"],
  [/^\/help/, "helpPage"],
  [/^\/sign-in/, "signIn"],
  [/^\/sign-up/, "signUp"],
  [/^\/admin/, "admin"],
];

/** Which help guide a page shows. */
export const helpTopicFor = (pathname: string): HelpTopic => ROUTES.find(([re]) => re.test(pathname))?.[1] ?? "general";
