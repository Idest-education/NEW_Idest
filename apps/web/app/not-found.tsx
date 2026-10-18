import Link from "next/link";
import Image from "next/image";
import { serverMessages } from "../lib/server-locale";
import notFound from "../public/illustrations/not-found.webp";

export default async function NotFound() {
  const t = await serverMessages();
  return (
    <div className="page page-narrow">
      <div className="card stack" style={{ justifyItems: "start", padding: 32 }}>
        <Image src={notFound} alt="" sizes="360px" priority style={{ width: 360, height: "auto", maxWidth: "100%" }} />
        <h1 style={{ fontSize: "var(--fs-22)" }}>{t.notFound.title}</h1>
        <p className="muted">{t.notFound.body}</p>
        <Link className="btn btn-primary" href="/">
          {t.common.gradeAnEssay}
        </Link>
      </div>
    </div>
  );
}
