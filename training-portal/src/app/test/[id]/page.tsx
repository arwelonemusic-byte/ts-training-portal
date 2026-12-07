import Link from "next/link";
import { getAdminActor } from "@/lib/auth/admin";
import { getManualByTestId } from "@/lib/cms/store";
import TestClient, { type PlayerQuestion } from "./TestClient";

export const dynamic = "force-dynamic";

export default async function TestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [manual, admin] = await Promise.all([getManualByTestId(id), getAdminActor()]);

  if (!manual?.test || (manual.status === "draft" && !admin)) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-10 text-center">
        <h1 className="mb-4 text-2xl font-bold text-text-primary">Тест не найден</h1>
        <Link href="/" className="text-accent-red hover:underline">
          Вернуться на главную
        </Link>
      </div>
    );
  }

  // Only what a player needs to answer: the correct keys stay on the server.
  const questions: PlayerQuestion[] = manual.test.questions.map((q) => ({
    id: q.id,
    question: q.question,
    options: q.options,
    multiple: q.multiple === true,
  }));

  return <TestClient testId={id} title={manual.title} questions={questions} />;
}
