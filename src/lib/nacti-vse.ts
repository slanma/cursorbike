/**
 * Supabase vrátí najednou nejvýš 1000 řádků a zbytek tiše zahodí. S více
 * dodavateli se tam obchod snadno dostane, proto se čte po stránkách.
 */
export async function nactiVse<T>(
  dotaz: (od: number, po: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const STRANKA = 1000;
  const vse: T[] = [];
  for (let od = 0; ; od += STRANKA) {
    const { data, error } = await dotaz(od, od + STRANKA - 1);
    if (error) throw new Error(error.message || "Nepodařilo se načíst data");
    const radky = (data ?? []) as T[];
    vse.push(...radky);
    if (radky.length < STRANKA) return vse;
  }
}
