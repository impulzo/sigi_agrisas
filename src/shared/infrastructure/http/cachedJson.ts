import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";

// unstable_cache does not persist results of a callback that throws, so non-ok responses travel as an exception.
class UncacheableResponse extends Error {
  constructor(readonly response: NextResponse) {
    super("Uncacheable response");
  }
}

export async function cachedJson(
  load: () => Promise<NextResponse>,
  keyParts: string[],
  options: { revalidate: number; tags: string[] }
): Promise<NextResponse> {
  const fetchData = unstable_cache(
    async () => {
      const res = await load();
      if (!res.ok) throw new UncacheableResponse(res);
      return (await res.json()) as unknown;
    },
    keyParts,
    options
  );

  try {
    return NextResponse.json(await fetchData());
  } catch (err) {
    if (err instanceof UncacheableResponse) return err.response;
    throw err;
  }
}
