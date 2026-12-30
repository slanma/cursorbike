/**
 * Jedno místo, kde se počítá zboží a nové věci k vyřízení.
 *
 * Dřív si každá obrazovka (Dnes, dodavatelé, Ceny) počítala produkty po svém
 * a čísla si odporovala. Teď se všechny ptají tady.
 */

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { nactiProfily } from "@/lib/eshop";
import { jeCasNaPrehled, nactiPosledniPrehled } from "@/lib/mesicni-prehled";
import { nactiVse } from "@/lib/nacti-vse";

/** Zboží bez dodavatele: zadané ručně, nebo převzaté ze starého webu. */
export const jeVlastni = (dodavatel: string | null | undefined) => !dodavatel || dodavatel === "cursorbike";

export type PocetZbozi = { celkem: number; naWebu: number };

export type StavZbozi = PocetZbozi & {
  /** Vlastní zboží — ceny si obchodník píše sám. */
  vlastni: PocetZbozi;
  odDodavatelu: PocetZbozi;
  podleDodavatele: Record<string, PocetZbozi>;
};

export async function nactiStavZbozi(): Promise<StavZbozi> {
  const radky = await nactiVse<{ aktivni: boolean; dodavatel: string | null }>((od, po) =>
    supabase.from("produkty").select("aktivni, dodavatel").order("id").range(od, po),
  );
  const nula = (): PocetZbozi => ({ celkem: 0, naWebu: 0 });
  const stav: StavZbozi = { ...nula(), vlastni: nula(), odDodavatelu: nula(), podleDodavatele: {} };
  for (const r of radky) {
    const skupiny: PocetZbozi[] = [stav];
    if (jeVlastni(r.dodavatel)) skupiny.push(stav.vlastni);
    else skupiny.push(stav.odDodavatelu, (stav.podleDodavatele[r.dodavatel!] ??= nula()));
    for (const s of skupiny) {
      s.celkem++;
      if (r.aktivni) s.naWebu++;
    }
  }
  return stav;
}

export const useStavZbozi = () => useQuery({ queryKey: ["admin-produkty", "stav"], queryFn: nactiStavZbozi });

// ---------------------------------------------------------------------
// Výsledek posledního stažení od dodavatele
// ---------------------------------------------------------------------

export type VysledekStazeni = {
  kdy: string;
  /** Vyplněné jen když se stažení nepovedlo. */
  chyba?: string;
  pribylo: number;
  zmenaCen: number;
  aktualizovano: number;
  propojeno: number;
  /** Stejné zboží už je na webu od jiného dodavatele. */
  duplicit: number;
  /** Přeskočené, protože dodavatel neposlal cenu nebo chybí zařazení. */
  chyb: number;
};

export async function nactiVysledky(): Promise<Record<string, VysledekStazeni>> {
  const { data, error } = await supabase.from("nastaveni").select("hodnota").eq("klic", "feed-vysledky").maybeSingle();
  if (error) throw error;
  return (data?.hodnota ?? {}) as Record<string, VysledekStazeni>;
}

export async function ulozVysledek(dodavatel: string, vysledek: Partial<VysledekStazeni>): Promise<void> {
  const vse = await nactiVysledky();
  vse[dodavatel] = {
    pribylo: 0,
    zmenaCen: 0,
    aktualizovano: 0,
    propojeno: 0,
    duplicit: 0,
    chyb: 0,
    ...vysledek,
    kdy: new Date().toISOString(),
  };
  const { error } = await supabase
    .from("nastaveni")
    .upsert({ klic: "feed-vysledky", hodnota: vse as never }, { onConflict: "klic" });
  if (error) throw error;
}

// ---------------------------------------------------------------------
// Nové věci k vyřízení — počítadla v menu a na obrazovce Dnes
// ---------------------------------------------------------------------

export type NoveVeci = { objednavky: number; servis: number; zpravy: number; prehled: boolean; staryWebPrevzat: boolean };

async function pocetNovych(tabulka: "objednavky" | "servis_poptavky" | "zpravy"): Promise<number> {
  const { count, error } = await supabase
    .from(tabulka)
    .select("id", { count: "exact", head: true })
    .eq("stav", "nova");
  // Chybu nesmíme spolknout: „0 nových" by obchodník bral jako pravdu.
  if (error) throw new Error(error.message || "Nepodařilo se načíst nové věci");
  return count ?? 0;
}

export async function nactiNoveVeci(): Promise<NoveVeci> {
  const [objednavky, servis, zpravy, profily, posledni, staryWeb] = await Promise.all([
    pocetNovych("objednavky"),
    pocetNovych("servis_poptavky"),
    pocetNovych("zpravy"),
    nactiProfily(),
    nactiPosledniPrehled(),
    supabase.from("nastaveni").select("klic").eq("klic", "stary-web-prevzat").maybeSingle(),
  ]);
  return { objednavky, servis, zpravy, prehled: profily.some((p) => p.url) && jeCasNaPrehled(posledni), staryWebPrevzat: !!staryWeb.data };
}

/** Samo se obnoví každou minutu, ať nová objednávka nezapadne. */
export const useNoveVeci = () =>
  useQuery({ queryKey: ["nove-veci"], queryFn: nactiNoveVeci, refetchInterval: 60_000 });
