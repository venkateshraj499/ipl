/** Adds the practice opponent to a path, so a practice team keeps its opponent through build, setup and preview. */
export const withVs = (path: string, vs: string | null) => (vs === null ? path : `${path}?vs=${encodeURIComponent(vs)}`);

export type VsParams = { searchParams: Promise<{ vs?: string | string[] }> };
export const vsFrom = async (p: VsParams["searchParams"]) => {
  const { vs } = await p;
  return typeof vs === "string" ? vs : null;
};
