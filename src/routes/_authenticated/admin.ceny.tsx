import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Search, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cenaPodlePravidla, nactiPravidla } from "@/lib/ceny";
import { formatCena } from "@/lib/produkty";
import { sklonuj } from "@/lib/cestina";
import { nactiVse } from "@/lib/nacti-vse";
import { dekoduj } from "@/lib/feed-univerzalni";
import { porovnejCeny, prevezmiCeny, type RozdilCeny, type VysledekPorovnani } from "@/lib/porovnani-cen";
import { useNactiZOdkazu } from "@/components/admin/NovyDodavatel";
import { CenovePravidlo, VratitCeny } from "@/components/admin/CenovePravidlo";
import { RozdilZbozi } from "@/components/admin/RozdilZbozi";
import { porovnejSeStarymWebem, prevezmiCenyStarehoWebu, type RozdilCenyStaryWeb } from "@/lib/stary-web";

export const Route = createFileRoute("/_authenticated/admin/ceny")({
  component: Ceny,
});

function Ceny() {
  return (
    <div className="mx-auto grid max-w-4xl gap-8 text-lg">
      <div>
        <h2 className="section-title text-4xl">Ceny</h2>
        <p className="mt-2 text-xl text-muted-foreground">
          Nejdřív uvidíte, co se stane, a teprve potom uložíte. Poslední změna jde vrátit.
        </p>
      </div>
      <VratitCeny />
      <RozdilZbozi />
      <JednoKolo />
      <CenovePravidlo />
      <KontrolaStarehoWebu />
    </div>
  );
}

type ProduktSCenou = {
  id: string;
  nazev: string;
  cena: number;
  puvodni_cena: number | null;
  cena_feed: number | null;
  cena_rucne: boolean;
  dodavatel: string | null;
  dodavatel_kod: string | null;
  ean: string | null;
};

const proHledani = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** Rychlá změna ceny jednoho produktu — bez otevírání celého formuláře. */
function JednoKolo() {
  const qc = useQueryClient();
  const [hledani, setHledani] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-produkty", "ceny"],
    queryFn: () =>
      nactiVse<ProduktSCenou>((od, po) =>
        supabase
          .from("produkty")
          .select("id, nazev, cena, puvodni_cena, cena_feed, cena_rucne, dodavatel, dodavatel_kod, ean")
          .order("nazev")
          .order("id")
          .range(od, po),
      ),
  });
  const { data: pravidla = [] } = useQuery({ queryKey: ["cenova-pravidla"], queryFn: nactiPravidla });

  // Háčky, velikost písmen ani pořadí slov nehrají roli.
  const slova = proHledani(hledani).split(/\s+/).filter(Boolean);
  const hleda = slova.join("").length >= 2;
  const nalezene = hleda
    ? (data ?? []).filter((k) => {
        const text = proHledani(`${k.nazev} ${k.dodavatel_kod ?? ""} ${k.ean ?? ""}`);
        return slova.every((s) => text.includes(s));
      })
    : [];
  const UKAZAT = 8;

  return (
    <section id="jeden-produkt" className="grid scroll-mt-6 gap-5 rounded-xl border bg-card p-6 md:p-8">
      <div>
        <h3 className="section-title text-3xl">Cena jednoho produktu</h3>
        <p className="mt-1 text-muted-foreground">
          Cenu, kterou napíšete tady, už nic nepřepíše, ani dodavatel.
        </p>
      </div>
      <div className="grid gap-2">
        <label htmlFor="hledat-kolo" className="text-xl font-bold">
          Který produkt?
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-6 w-6 -translate-y-1/2 text-muted-foreground" />
          <input
            id="hledat-kolo"
            type="search"
            value={hledani}
            onChange={(e) => setHledani(e.target.value)}
            placeholder="např. Argus"
            aria-describedby="hledat-stav"
            className="min-h-14 w-full rounded-lg border-2 bg-background pl-14 pr-4 text-xl"
          />
        </div>
        <p id="hledat-stav" role="status" className={error ? "font-semibold text-destructive" : "text-muted-foreground"}>
          {error
            ? `Zboží se nepodařilo načíst, proto teď nejde hledat. Zkuste stránku obnovit. (${error.message})`
            : isLoading
              ? "Načítáme zboží…"
              : !hleda
                ? `Hledáme v názvu a čárovém kódu, ve všech ${sklonuj(data?.length ?? 0, "produktu", "produktech", "produktech")} včetně skrytých. Napište aspoň 2 písmena.`
                : nalezene.length === 0
                  ? `„${hledani.trim()}“ jsme nenašli. Zkuste kratší kus názvu.`
                  : nalezene.length > UKAZAT
                    ? `Našli jsme ${nalezene.length}, ukazujeme prvních ${UKAZAT}. Napište víc z názvu.`
                    : `Našli jsme ${sklonuj(nalezene.length, "produkt", "produkty", "produktů")}.`}
        </p>
      </div>
      {nalezene.slice(0, UKAZAT).map((k) => (
        <KoloCena
          key={`${k.id}-${k.cena}-${k.puvodni_cena ?? 0}`}
          kolo={k}
          podlePravidla={k.cena_feed ? cenaPodlePravidla(k.cena_feed, pravidla.find((p) => p.dodavatel === k.dodavatel)) : 0}
          onUlozeno={() => {
            void qc.invalidateQueries({ queryKey: ["admin-produkty"] });
            void qc.invalidateQueries({ queryKey: ["verejne-produkty"] });
          }}
        />
      ))}
    </section>
  );
}

function KoloCena({
  kolo,
  podlePravidla,
  onUlozeno,
}: {
  kolo: { id: string; nazev: string; cena: number; puvodni_cena: number | null; cena_feed: number | null; cena_rucne: boolean };
  podlePravidla: number;
  onUlozeno: () => void;
}) {
  const [cena, setCena] = useState(String(kolo.puvodni_cena ?? kolo.cena));
  const [akce, setAkce] = useState(kolo.puvodni_cena ? String(kolo.cena) : "");
  const [uklada, setUklada] = useState(false);

  const zaklad = Math.round(Number(cena.replace(/\s/g, "").replace(",", ".")) || 0);
  const akcni = Math.round(Number(akce.replace(/\s/g, "").replace(",", ".")) || 0);
  const problem =
    zaklad <= 0
      ? "Napište cenu větší než nula."
      : akce.trim() && (akcni <= 0 || akcni >= zaklad)
        ? "Akční cena musí být nižší než cena na webu."
        : null;
  const beze = zaklad === (kolo.puvodni_cena ?? kolo.cena) && akcni === (kolo.puvodni_cena ? kolo.cena : 0);

  const vratit = async () => {
    const { error } = await supabase
      .from("produkty")
      .update({ cena: kolo.cena, puvodni_cena: kolo.puvodni_cena, cena_rucne: kolo.cena_rucne })
      .eq("id", kolo.id);
    if (error) toast.error(error.message);
    else toast.success("Cena je zpátky, jak byla.");
    onUlozeno();
  };

  const ulozit = async () => {
    setUklada(true);
    try {
      // Akční cena: na webu se prodává za ni a původní je přeškrtnutá.
      const zaznam =
        akcni > 0
          ? { cena: akcni, puvodni_cena: zaklad, cena_rucne: true }
          : { cena: zaklad, puvodni_cena: null, cena_rucne: true };
      const { error } = await supabase.from("produkty").update(zaznam).eq("id", kolo.id);
      if (error) throw error;
      toast.success("Cena uložena.", { duration: 15_000, action: { label: "Vrátit zpět", onClick: () => void vratit() } });
      onUlozeno();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nepodařilo se uložit");
    } finally {
      setUklada(false);
    }
  };

  const zpetNaPravidlo = async () => {
    const { error } = await supabase
      .from("produkty")
      .update({ cena: podlePravidla, puvodni_cena: null, cena_rucne: false })
      .eq("id", kolo.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setCena(String(podlePravidla));
    setAkce("");
    toast.success("Cena se zase řídí nastavením u dodavatele.");
    onUlozeno();
  };

  return (
    <div className="grid gap-4 rounded-lg bg-surface p-5">
      <div>
        <p className="text-2xl font-bold">{kolo.nazev}</p>
        <p className="text-muted-foreground">
          {kolo.cena_feed ? `Dodavatel: ${formatCena(kolo.cena_feed)}` : "Bez ceny od dodavatele"}
          {podlePravidla > 0 && ` · podle nastavení u dodavatele: ${formatCena(podlePravidla)}`}
          {kolo.cena_rucne && " · cena je napsaná ručně"}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid min-w-0 content-start gap-2">
          <span className="text-xl font-bold">Cena na webu</span>
          <span className="flex items-center gap-2">
            <input
              inputMode="numeric"
              value={cena}
              onChange={(e) => setCena(e.target.value)}
              className="min-h-14 w-full min-w-0 flex-1 rounded-lg border-2 bg-background px-4 text-2xl font-bold"
            />
            <span className="text-xl font-bold">Kč</span>
          </span>
        </label>
        <label className="grid min-w-0 content-start gap-2">
          <span className="text-xl font-bold">
            Akční cena <span className="font-normal text-muted-foreground">(nepovinné)</span>
          </span>
          <span className="flex items-center gap-2">
            <input
              inputMode="numeric"
              value={akce}
              onChange={(e) => setAkce(e.target.value)}
              placeholder="nechte prázdné"
              className="min-h-14 w-full min-w-0 flex-1 rounded-lg border-2 bg-background px-4 text-2xl font-bold"
            />
            <span className="text-xl font-bold">Kč</span>
          </span>
          <span className="text-base text-muted-foreground">Na webu bude běžná cena přeškrtnutá.</span>
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={uklada || beze || !!problem}
          onClick={() => void ulozit()}
          className="tlacitko-hlavni"
        >
          Uložit cenu
        </button>
        {kolo.cena_rucne && podlePravidla > 0 && (
          <button
            type="button"
            onClick={() => void zpetNaPravidlo()}
            className="min-h-14 rounded-lg border-2 px-6 text-xl font-semibold hover:border-primary"
          >
            Zrušit ruční cenu ({formatCena(podlePravidla)})
          </button>
        )}
      </div>
      {problem && <p className="font-semibold text-destructive">{problem}</p>}
    </div>
  );
}

/**
 * Sedí ceny se starým webem? Obchodník nahraje export ze staré administrace
 * a web ukáže jen kola, kde se cena liší. Převzít jde po jednom nebo všechno.
 */
function KontrolaStarehoWebu() {
  const qc = useQueryClient();
  const stahni = useNactiZOdkazu();
  const [prubeh, setPrubeh] = useState<string | null>(null);
  const [vysledek, setVysledek] = useState<{ rozdily: RozdilCenyStaryWeb[]; sedi: number; nenalezena: number } | null>(
    null,
  );
  const [hotove, setHotove] = useState<Set<string>>(new Set());

  const zkontrolovat = async () => {
    setPrubeh("Čtu starý web…");
    try {
      setVysledek(await porovnejSeStarymWebem(stahni, setPrubeh));
      setHotove(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Starý web se nepodařilo přečíst");
    } finally {
      setPrubeh(null);
    }
  };

  const prevzit = async (r: RozdilCenyStaryWeb[]) => {
    try {
      await prevezmiCenyStarehoWebu(r);
      setHotove((h) => new Set([...h, ...r.map((x) => x.id)]));
      qc.invalidateQueries({ queryKey: ["admin-produkty"] });
      toast.success(r.length === 1 ? "Cena převzata." : `Převzato ${r.length} cen.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nepodařilo se uložit");
    }
  };

  const zbyva = (vysledek?.rozdily ?? []).filter((r) => !hotove.has(r.id));
  const cena = (c: number, p: number | null) => (p ? `${formatCena(c)} (akce, běžně ${formatCena(p)})` : formatCena(c));

  return (
    <section className="grid gap-5 rounded-xl border-2 border-primary bg-card p-6 md:p-8">
      <div>
        <h3 className="section-title text-3xl">Sedí ceny se starým webem?</h3>
        <p className="mt-1 text-lg text-muted-foreground">
          Klikněte a web si sám projde starý web cursorbike.cz — i s akčními cenami — a ukáže jen kola, kde se cena
          liší. Nic se nezmění samo.
        </p>
      </div>
      <button
        type="button"
        disabled={!!prubeh}
        onClick={() => void zkontrolovat()}
        className="inline-flex min-h-14 w-fit items-center gap-3 rounded-lg bg-primary px-7 text-xl font-bold text-primary-foreground hover:bg-primary/90 disabled:bg-disabled disabled:text-disabled-foreground disabled:cursor-not-allowed"
      >
        <RefreshCw className={`h-6 w-6 ${prubeh ? "animate-spin" : ""}`} />
        {prubeh ?? "Zkontrolovat ceny"}
      </button>

      {vysledek && (
        <div className="grid gap-3">
          <p className="rounded-lg bg-accent p-4 text-xl text-accent-foreground">
            {vysledek.sedi > 0 && <>U {sklonuj(vysledek.sedi, "kola", "kol", "kol")} cena sedí ✓ </>}
            {zbyva.length > 0 ? <>· U {sklonuj(zbyva.length, "kola", "kol", "kol")} se liší.</> : <>· Všechno sedí.</>}
          </p>
          {zbyva.length > 1 && (
            <button
              type="button"
              onClick={() => void prevzit(zbyva)}
              className="min-h-14 w-fit rounded-lg border-2 border-primary px-6 text-xl font-bold text-primary hover:bg-primary/5"
            >
              Převzít všechny ceny ze starého webu ({zbyva.length})
            </button>
          )}
          {zbyva.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-4 rounded-xl border-2 p-4">
              <p className="min-w-0 flex-[1_1_260px] text-xl font-bold">{r.nazev}</p>
              <div className="grid text-lg">
                <span>
                  Starý web: <b>{cena(r.staryCena, r.staryPuvodni)}</b>
                </span>
                <span className="text-muted-foreground">Nový web: {cena(r.novyCena, r.novyPuvodni)}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void prevzit([r])}
                  className="min-h-12 rounded-lg bg-primary px-5 text-lg font-bold text-primary-foreground"
                >
                  Převzít ze starého webu
                </button>
                <button
                  type="button"
                  onClick={() => setHotove((h) => new Set([...h, r.id]))}
                  className="min-h-12 rounded-lg border-2 px-5 text-lg font-semibold"
                >
                  Nechat novou
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <details className="text-base">
        <summary className="cursor-pointer text-muted-foreground">Starý web se nedaří přečíst? Nahrát export ručně</summary>
        <div className="mt-4">
          <PorovnaniZExportu />
        </div>
      </details>
    </section>
  );
}

function PorovnaniZExportu() {
  const qc = useQueryClient();
  const [vysledek, setVysledek] = useState<VysledekPorovnani | null>(null);
  const [pracuje, setPracuje] = useState(false);
  const [prevzato, setPrevzato] = useState<Set<string>>(new Set());

  const nahrat = async (soubory: File[]) => {
    if (!soubory.length) return;
    setPracuje(true);
    try {
      const texty = await Promise.all(soubory.map(async (f) => dekoduj(await f.arrayBuffer())));
      setVysledek(await porovnejCeny(texty));
      setPrevzato(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Soubor se nepodařilo přečíst");
    } finally {
      setPracuje(false);
    }
  };

  const prevzit = async (rozdily: RozdilCeny[]) => {
    try {
      await prevezmiCeny(rozdily);
      setPrevzato((p) => new Set([...p, ...rozdily.map((r) => r.id)]));
      qc.invalidateQueries({ queryKey: ["admin-produkty"] });
      toast.success(rozdily.length === 1 ? "Cena převzata." : `Převzato ${rozdily.length} cen.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nepodařilo se uložit");
    }
  };

  const zbyva = (vysledek?.rozdily ?? []).filter((r) => !prevzato.has(r.id));

  return (
    <section className="grid gap-5">

      <ol className="grid gap-2 text-lg">
        {[
          "Přihlaste se do administrace starého webu.",
          "Klikněte na Katalog a potom na Produkty.",
          "Nahoře u Filtrovat podle kategorií vyberte Jízdní kola (pak zvlášť Elektrokola).",
          "Nad seznamem produktů klikněte na Export. Uloží se soubor .csv.",
          "Soubor (nebo víc souborů najednou) nahrajte tlačítkem níž.",
        ].map((k, i) => (
          <li key={k} className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground">
              {i + 1}
            </span>
            <span className="pt-0.5">{k}</span>
          </li>
        ))}
      </ol>

      <label className="inline-flex min-h-14 w-fit cursor-pointer items-center gap-3 rounded-lg bg-primary px-7 text-xl font-bold text-primary-foreground hover:bg-primary/90">
        <Upload className="h-6 w-6" />
        {pracuje ? "Porovnávám…" : "Nahrát export ze starého webu"}
        <input
          type="file"
          accept=".csv"
          multiple
          className="hidden"
          onChange={(e) => {
            void nahrat(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </label>

      {vysledek && (
        <div className="grid gap-3">
          <p className="rounded-lg bg-accent p-4 text-xl text-accent-foreground">
            {vysledek.sedi > 0 && <>U {sklonuj(vysledek.sedi, "kola", "kol", "kol")} cena sedí ✓ </>}
            {zbyva.length > 0
              ? <>· U {sklonuj(zbyva.length, "kola", "kol", "kol")} se liší.</>
              : vysledek.rozdily.length > 0
                ? <>· Všechny rozdíly jsou vyřešené.</>
                : <>· Všechno sedí.</>}
          </p>

          {zbyva.length > 1 && (
            <button
              type="button"
              onClick={() => void prevzit(zbyva)}
              className="min-h-14 w-fit rounded-lg border-2 border-primary px-6 text-xl font-bold text-primary hover:bg-primary/5"
            >
              Převzít všechny ceny ze starého webu ({zbyva.length})
            </button>
          )}

          {zbyva.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-4 rounded-xl border-2 p-4">
              <p className="min-w-0 flex-[1_1_260px] text-xl font-bold">{r.nazev}</p>
              <div className="grid text-lg">
                <span>
                  Starý web: <b>{formatCena(r.naStaremWebu)}</b>
                </span>
                <span className="text-muted-foreground">Nový web: {formatCena(r.naNovemWebu)}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void prevzit([r])}
                  className="min-h-12 rounded-lg bg-primary px-5 text-lg font-bold text-primary-foreground"
                >
                  Převzít ze starého webu
                </button>
                <button
                  type="button"
                  onClick={() => setPrevzato((p) => new Set([...p, r.id]))}
                  className="min-h-12 rounded-lg border-2 px-5 text-lg font-semibold"
                >
                  Nechat novou
                </button>
              </div>
            </div>
          ))}

          {vysledek.nenalezena.length > 0 && (
            <details className="rounded-lg bg-surface p-4">
              <summary className="cursor-pointer text-lg">
                {sklonuj(vysledek.nenalezena.length, "kolo ze starého webu", "kola ze starého webu", "kol ze starého webu")} na novém
                webu nemáme — ukázat
              </summary>
              <ul className="mt-2 grid gap-1">
                {vysledek.nenalezena.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
