import { pageTitle } from "../../lib/server-locale";
import { PracticeView } from "../../components/practice-view";

export const generateMetadata = pageTitle("practice");

export default function PracticePage() {
  return <PracticeView />;
}
