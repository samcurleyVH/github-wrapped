import { RecapView } from "@/components/RecapView";

interface HomePageProps {
  searchParams: Promise<{
    username?: string | string[];
    year?: string | string[];
  }>;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0]?.trim() || undefined;
  }
  return value?.trim() || undefined;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const currentYear = new Date().getUTCFullYear();
  const username =
    firstParam(params.username) ??
    process.env.DEFAULT_GITHUB_USERNAME?.trim() ??
    "";
  const year = firstParam(params.year) ?? String(currentYear);

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-start px-6 py-10">
      <RecapView username={username} year={year} currentYear={currentYear} />
    </main>
  );
}
