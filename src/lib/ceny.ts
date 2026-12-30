/**
 * Ceny pravidlem.
 *
 * Obchodník nechce přepisovat 200 cen po jedné. Nastaví jednou větou, o kolik
 * má být zboží od dodavatele levnější nebo dražší, a web to spočítá sám —
 * u stávajícího zboží i u toho, které přibude. Umí to dvěma způsoby:
 *   - v procentech z doporučené ceny dodavatele („o 5 % levněji"),
 *   - pevnou částkou („o 500 Kč levněji").
 * Třetí způsob je cena napsaná ručně u jednoho produktu (`cena_rucne`).
 * Ta má vždycky přednost a pravidlo ji nepřepíše.
 */

import { supabase } from "@/integrations/supabase/client";
import { nactiVse } from "@/lib/nacti-vse";

export type Zaokrouhleni = "990" | "100" | "zadne";

export type UpravaCeny = {
  /** Starší uložená pravidla způsob nemají — platí pro ně procenta. */
  zpusob?: "procento" | "castka";
  /** O kolik procent: −5 = o 5 % levněji, 10 = o 10 % dráž. */
  procento: number;
  /** O kolik korun, když je způsob „castka": −500 = o 500 Kč levněji. */
  castka?: number;
  zaokrouhleni: Zaokrouhleni;
};

export type CenovePravidlo = UpravaCeny & {
  /** Komu pravidlo platí — id dodavatele (jako u produktů ve sloupci `dodavatel`). */
  dodavatel: string;
};

export const VYCHOZI_PRAVIDLO: UpravaCeny = { procento: 0, zaokrouhleni: "zadne" };

/** Cena po slevě nebo přirážce, ještě před zaokrouhlením. */
export const cenaPredZaokrouhlenim = (cenaDodavatele: number, p: UpravaCeny) =>
  p.zpusob === "castka" ? cenaDodavatele + (p.castka ?? 0) : cenaDodavatele * (1 + p.procento / 100);

/**
 * Zaokrouhlí nahoru na „obchodní" cenu. U dražšího zboží na …990, u levnějšího
 * na …90 a pod tisícovku na …9 — jinak by plášť za 250 Kč stál 990 Kč.
 */
function naDevitky(c: number): number {
  const krok = c >= 5000 ? 1000 : c >= 1000 ? 100 : 10;
  const konec = krok === 1000 ? 990 : krok === 100 ? 90 : 9;
  return Math.ceil((Math.round(c) - konec) / krok) * krok + konec;
}

/** Spočítá cenu na webu z ceny dodavatele. Nula znamená „nejde spočítat". */
export function cenaPodlePravidla(cenaDodavatele: number, pravidlo?: UpravaCeny | null): number {
  if (!cenaDodavatele || cenaDodavatele <= 0) return 0;
  const p = pravidlo ?? VYCHOZI_PRAVIDLO;
  const c = cenaPredZaokrouhlenim(cenaDodavatele, p);
  // Sleva větší než cena sama — takovou cenu na web nikdy nepustíme.
  if (c < 1) return 0;
  if (p.zaokrouhleni === "990") return naDevitky(c);
  if (p.zaokrouhleni === "100") return Math.max(100, Math.round(c / 100) * 100);
  return Math.round(c);
}

const kc = (n: number) => `${Math.abs(n).toLocaleString("cs-CZ")} Kč`;

/** Lidsky čitelný popis pravidla. */
export function popisPravidla(p: UpravaCeny): string {
  const oKolik = p.zpusob === "castka" ? (p.castka ?? 0) : p.procento;
  const hodnota = p.zpusob === "castka" ? kc(oKolik) : `${Math.abs(oKolik).toLocaleString("cs-CZ")} %`;
  const kolik = oKolik === 0 ? "za cenu dodavatele" : oKolik < 0 ? `o ${hodnota} levněji` : `o ${hodnota} dráž`;
  const zaokrouhleni =
    p.zaokrouhleni === "990" ? ", zaokrouhleno na …990" : p.zaokrouhleni === "100" ? ", zaokrouhleno na stovky" : "";
  return kolik + zaokrouhleni;
}

export async function nactiPravidla(): Promise<CenovePravidlo[]> {
  const { data, error } = await supabase
    .from("nastaveni")
    .select("hodnota")
    .eq("klic", "cenova-pravidla")
    .maybeSingle();
  if (error) throw error;
  const h = data?.hodnota as { pravidla?: unknown } | null;
  return Array.isArray(h?.pravidla) ? (h!.pravidla as CenovePravidlo[]) : [];
}

export async function ulozPravidla(pravidla: CenovePravidlo[]): Promise<void> {
  const { error } = await supabase
    .from("nastaveni")
    .upsert({ klic: "cenova-pravidla", hodnota: { pravidla } as never }, { onConflict: "klic" });
  if (error) throw error;
}

export const pravidloPro = (pravidla: CenovePravidlo[], dodavatel: string | null | undefined) =>
  dodavatel ? pravidla.find((p) => p.dodavatel === dodavatel) : undefined;

export type ZmenaCeny = { id: string; nazev: string; puvodni: number; nova: number };

export type ProduktProPravidlo = {
  id: string;
  nazev: string;
  cena: number;
  puvodni_cena: number | null;
  cena_feed: number | null;
  cena_rucne: boolean;
};

/** Ceny, na které pravidlo nesmí sáhnout: ručně napsané a akční. */
export const maVlastniCenu = (p: { cena_rucne: boolean; puvodni_cena: number | null }) =>
  p.cena_rucne || p.puvodni_cena !== null;

export type DopadPravidla = {
  zmeny: ZmenaCeny[];
  /** Kolik produktů se pravidlem řídí, i když se jim cena teď nemění. */
  tykaSe: number;
  /** Kolik jich má ruční nebo akční cenu, takže zůstanou, jak jsou. */
  vlastniCena: number;
  /** U kolika by cena vyšla nulová nebo záporná — ty se nezmění. */
  nejde: number;
};

export async function nactiProduktyDodavatele(dodavatel: string): Promise<ProduktProPravidlo[]> {
  return nactiVse<ProduktProPravidlo>((od, po) =>
    supabase
      .from("produkty")
      .select("id, nazev, cena, puvodni_cena, cena_feed, cena_rucne")
      .eq("dodavatel", dodavatel)
      .order("id")
      .range(od, po),
  );
}

/** Spočítá, co by pravidlo udělalo. Nic neukládá — slouží i jako náhled. */
export function spocitejDopad(produkty: ProduktProPravidlo[], pravidlo: UpravaCeny): DopadPravidla {
  const dopad: DopadPravidla = { zmeny: [], tykaSe: 0, vlastniCena: 0, nejde: 0 };
  for (const p of produkty) {
    if (maVlastniCenu(p)) {
      dopad.vlastniCena++;
      continue;
    }
    if (!p.cena_feed) continue;
    const nova = cenaPodlePravidla(p.cena_feed, pravidlo);
    if (nova <= 0) {
      dopad.nejde++;
      continue;
    }
    dopad.tykaSe++;
    if (nova !== p.cena) dopad.zmeny.push({ id: p.id, nazev: p.nazev, puvodni: p.cena, nova });
  }
  return dopad;
}

// ---------------------------------------------------------------------
// Vrátit zpět — uložené v databázi, takže funguje i po zavření prohlížeče
// ---------------------------------------------------------------------

export type ZaznamZmeny = {
  kdy: string;
  /** Co se stalo, lidsky: „Leader Fox: o 5 % levněji". */
  popis: string;
  zmeny: ZmenaCeny[];
  /** Pravidlo, které platilo předtím (null = žádné). Chybí, když se pravidlo neměnilo. */
  pravidloPred?: { dodavatel: string; pravidlo: CenovePravidlo | null };
};

export async function nactiPosledniZmenu(): Promise<ZaznamZmeny | null> {
  const { data, error } = await supabase.from("nastaveni").select("hodnota").eq("klic", "ceny-vratit").maybeSingle();
  if (error) throw error;
  const z = data?.hodnota as ZaznamZmeny | null | undefined;
  return z && Array.isArray(z.zmeny) ? z : null;
}

/** Zapíše se vždy PŘED změnou cen, ať jde vrátit i změna, která spadne v půlce. */
export async function ulozPosledniZmenu(zaznam: ZaznamZmeny | null): Promise<void> {
  const { error } = await supabase
    .from("nastaveni")
    .upsert({ klic: "ceny-vratit", hodnota: (zaznam ?? {}) as never }, { onConflict: "klic" });
  if (error) throw error;
}

export async function zapisCeny(zmeny: ZmenaCeny[]): Promise<void> {
  for (const z of zmeny) {
    const { error } = await supabase.from("produkty").update({ cena: z.nova }).eq("id", z.id);
    if (error) throw error;
  }
}

/** Uloží pravidlo a přepočítá podle něj ceny. Vrací záznam, podle kterého jde všechno vrátit. */
export async function pouzijPravidlo(pravidlo: CenovePravidlo, nazevDodavatele: string): Promise<ZaznamZmeny> {
  const pravidla = await nactiPravidla();
  const { zmeny } = spocitejDopad(await nactiProduktyDodavatele(pravidlo.dodavatel), pravidlo);
  const zaznam: ZaznamZmeny = {
    kdy: new Date().toISOString(),
    popis: `${nazevDodavatele}: ${popisPravidla(pravidlo)}`,
    zmeny,
    pravidloPred: { dodavatel: pravidlo.dodavatel, pravidlo: pravidloPro(pravidla, pravidlo.dodavatel) ?? null },
  };
  await ulozPosledniZmenu(zaznam);
  await ulozPravidla([...pravidla.filter((p) => p.dodavatel !== pravidlo.dodavatel), pravidlo]);
  await zapisCeny(zmeny);
  return zaznam;
}

/**
 * Vrátí ceny i pravidlo tak, jak byly předtím. Cenu, kterou obchodník mezitím
 * změnil ručně, nechá být.
 */
export async function vratZmeny(zaznam: ZaznamZmeny): Promise<void> {
  for (const z of zaznam.zmeny) {
    const { error } = await supabase
      .from("produkty")
      .update({ cena: z.puvodni })
      .eq("id", z.id)
      .eq("cena", z.nova)
      .eq("cena_rucne", false);
    if (error) throw error;
  }
  const pred = zaznam.pravidloPred;
  if (pred) {
    const ostatni = (await nactiPravidla()).filter((p) => p.dodavatel !== pred.dodavatel);
    await ulozPravidla(pred.pravidlo ? [...ostatni, pred.pravidlo] : ostatni);
  }
  await ulozPosledniZmenu(null);
}
