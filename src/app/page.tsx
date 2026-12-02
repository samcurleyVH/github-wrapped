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
  const username =
    firstParam(params.username) ??
    process.env.DEFAULT_GITHUB_USERNAME?.trim() ??
    "";
  const year = firstParam(params.year) ?? String(new Date().getUTCFullYear());

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-12">
      <RecapView username={username} year={year} />
    </main>
  );
}
