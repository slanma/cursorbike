import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowRight, Hand, Percent, RotateCcw, Banknote } from "lucide-react";
import { nactiProfily } from "@/lib/eshop";
import {
  cenaPodlePravidla,
  cenaPredZaokrouhlenim,
  nactiPosledniZmenu,
  nactiPravidla,
  nactiProduktyDodavatele,
  popisPravidla,
  pouzijPravidlo,
  spocitejDopad,
  vratZmeny,
  VYCHOZI_PRAVIDLO,
  type UpravaCeny,
  type Zaokrouhleni,
} from "@/lib/ceny";
import { formatCena } from "@/lib/produkty";
import { sklonuj } from "@/lib/cestina";
import { useStavZbozi } from "@/lib/stav-zbozi";

const ZAOKROUHLENI: { hodnota: Zaokrouhleni; text: string }[] = [
  { hodnota: "990", text: "Na …990" },
  { hodnota: "100", text: "Na stovky" },
  { hodnota: "zadne", text: "Nezaokrouhlovat" },
];

/** Dodavatelé s ručně psanou čtečkou nemusí mít uložený profil. */
const NAZVY: Record<string, string> = { author: "Author", crussis: "Crussis" };

/** Na čem si jde pravidlo osahat, dokud od dodavatele nic nemáme. */
const UKAZKA = { nazev: "Zkušební kolo", cena: 29_900 };

type Zpusob = "procento" | "castka" | "rucne";

const ZPUSOBY = [
  { klic: "procento", ikona: Percent, nazev: "Sleva v procentech", popis: "Třeba o 5 % levněji než doporučená cena" },
  { klic: "castka", ikona: Banknote, nazev: "Pevná částka", popis: "Třeba o 500 Kč levněji nebo dráž" },
  { klic: "rucne", ikona: Hand, nazev: "Každý produkt zvlášť", popis: "Cenu napíšete sami u jednoho produktu" },
] as const;

const volba = (zapnuto: boolean) =>
  `min-h-14 rounded-lg border-2 px-5 text-lg font-bold transition-colors ${
    zapnuto ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary"
  }`;

const cisloZ = (t: string) => Math.max(0, Number(t.replace(/\s/g, "").replace(",", ".")) || 0);

/**
 * Cena pro všechno zboží od jednoho dodavatele.
 *
 * Než se cokoli uloží, je vidět výpočet na skutečném produktu a kolika
 * produktů se změna týká. Po uložení jde všechno vrátit.
 */
export function CenovePravidlo() {
  const qc = useQueryClient();
  const profily = useQuery({ queryKey: ["feed-profily"], queryFn: nactiProfily });
  const pravidla = useQuery({ queryKey: ["cenova-pravidla"], queryFn: nactiPravidla });
  const stav = useStavZbozi();

  const dodavatele = useMemo(() => {
    const seznam = new Map<string, string>();
    for (const p of profily.data ?? []) seznam.set(p.id, p.nazev);
    for (const id of Object.keys(stav.data?.podleDodavatele ?? {})) if (!seznam.has(id)) seznam.set(id, NAZVY[id] ?? id);
    return [...seznam.entries()].map(([id, nazev]) => ({ id, nazev }));
  }, [profily.data, stav.data]);

  const [vybrany, setVybrany] = useState("");
  const dodavatel = vybrany || dodavatele[0]?.id || "";
  const nazev = dodavatele.find((d) => d.id === dodavatel)?.nazev ?? "";
  const ulozene = pravidla.data?.find((p) => p.dodavatel === dodavatel);

  const [zpusob, setZpusob] = useState<Zpusob>("procento");
  const [smer, setSmer] = useState<-1 | 1>(-1);
  const [oKolik, setOKolik] = useState("");
  const [zaokrouhleni, setZaokrouhleni] = useState<Zaokrouhleni>("990");
  const [uklada, setUklada] = useState(false);

  // Při výběru dodavatele se ukáže to, co má uložené.
  useEffect(() => {
    const p = ulozene ?? VYCHOZI_PRAVIDLO;
    const hodnota = p.zpusob === "castka" ? (p.castka ?? 0) : p.procento;
    setZpusob(p.zpusob ?? "procento");
    setSmer(hodnota > 0 ? 1 : -1);
    setOKolik(hodnota ? String(Math.abs(hodnota)) : "");
    setZaokrouhleni(p.zaokrouhleni);
  }, [dodavatel, ulozene]);

  const produkty = useQuery({
    queryKey: ["admin-produkty", "pravidlo", dodavatel],
    enabled: !!dodavatel,
    queryFn: () => nactiProduktyDodavatele(dodavatel),
  });

  const hodnota = smer * cisloZ(oKolik);
  const uprava: UpravaCeny =
    zpusob === "castka"
      ? { zpusob: "castka", procento: 0, castka: Math.round(hodnota), zaokrouhleni }
      : { zpusob: "procento", procento: hodnota, zaokrouhleni };

  const sCenou = (produkty.data ?? []).filter((p) => p.cena_feed);
  const vzor = [...sCenou].sort((a, b) => b.cena_feed! - a.cena_feed!)[0];
  const jeUkazka = !vzor;
  const cenaVzoru = vzor?.cena_feed ?? UKAZKA.cena;
  const pred = Math.round(cenaPredZaokrouhlenim(cenaVzoru, uprava));
  const vysledna = cenaPodlePravidla(cenaVzoru, uprava);
  const dopad = produkty.data ? spocitejDopad(produkty.data, uprava) : null;

  const stejne =
    !!ulozene &&
    (ulozene.zpusob ?? "procento") === uprava.zpusob &&
    (uprava.zpusob === "castka" ? (ulozene.castka ?? 0) === uprava.castka : ulozene.procento === uprava.procento) &&
    ulozene.zaokrouhleni === zaokrouhleni;
  const prilisVelka = zpusob === "procento" && smer < 0 && cisloZ(oKolik) >= 100;
  const duvodNejde = !dodavatel
    ? "Uložit půjde, až přidáte dodavatele. Zatím si to můžete vyzkoušet."
    : prilisVelka
      ? "Sleva musí být menší než 100 %."
      : vysledna <= 0
        ? "Sleva je větší než cena produktu. Zkuste menší číslo."
        : !dopad
          ? "Načítáme zboží…"
          : stejne && dopad.zmeny.length === 0
            ? "Takhle to máte uložené. Tlačítko se zapne, když něco změníte."
            : null;

  const obnov = () => {
    for (const k of ["cenova-pravidla", "admin-produkty", "ceny-vratit", "verejne-produkty"]) {
      void qc.invalidateQueries({ queryKey: [k] });
    }
  };

  const ulozit = async () => {
    setUklada(true);
    try {
      const z = await pouzijPravidlo({ dodavatel, ...uprava }, nazev);
      toast.success(
        z.zmeny.length ? `Uloženo. Cena se změnila u ${sklonuj(z.zmeny.length, "produktu", "produktů", "produktů")}.` : "Uloženo.",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nepodařilo se uložit");
    } finally {
      setUklada(false);
      obnov();
    }
  };

  const chyba = profily.error ?? pravidla.error ?? stav.error ?? produkty.error;

  return (
    <section className="grid gap-7 rounded-xl border-2 border-primary bg-card p-6 md:p-8">
      <div>
        <h3 className="section-title text-3xl">Všechno zboží od dodavatele</h3>
        <p className="mt-1 text-muted-foreground">
          Nastavíte jednou. Platí i pro zboží, které od dodavatele přibude později.
        </p>
      </div>

      {chyba && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-4 font-semibold text-destructive">
          Zboží se nepodařilo načíst. Zkuste stránku obnovit. ({chyba instanceof Error ? chyba.message : "neznámá chyba"})
        </p>
      )}

      {dodavatele.length > 0 && (
        <label className="grid gap-2 sm:max-w-md">
          <span className="text-xl font-bold">1. Od koho?</span>
          <select
            value={dodavatel}
            onChange={(e) => setVybrany(e.target.value)}
            className="min-h-14 rounded-lg border-2 bg-background px-4 text-xl font-bold"
          >
            {dodavatele.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nazev} ({sklonuj(stav.data?.podleDodavatele[d.id]?.celkem ?? 0, "produkt", "produkty", "produktů")})
              </option>
            ))}
          </select>
        </label>
      )}

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-xl font-bold">{dodavatele.length ? "2. " : ""}Jak chcete cenu určit?</legend>
        <div className="grid gap-3 md:grid-cols-3">
          {ZPUSOBY.map((z) => (
            <label
              key={z.klic}
              className={`grid cursor-pointer gap-1 rounded-xl border-2 p-5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${
                zpusob === z.klic ? "border-primary bg-accent" : "hover:border-primary"
              }`}
            >
              <input
                type="radio"
                name="zpusob"
                className="sr-only"
                checked={zpusob === z.klic}
                onChange={() => {
                  if (zpusob !== z.klic && z.klic !== "rucne" && zpusob !== "rucne") setOKolik("");
                  setZpusob(z.klic);
                }}
              />
              <z.ikona className="h-7 w-7 text-primary" />
              <span className="text-xl font-bold">{z.nazev}</span>
              <span className="text-base text-muted-foreground">{z.popis}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {zpusob === "rucne" ? (
        <a
          href="#jeden-produkt"
          className="inline-flex min-h-14 w-fit items-center gap-3 rounded-lg bg-primary px-7 text-xl font-bold text-primary-foreground"
        >
          Najít produkt a napsat cenu <ArrowRight className="h-6 w-6" />
        </a>
      ) : (
        <>
          <div className="grid gap-3">
            <p className="text-xl font-bold">{dodavatele.length ? "3. " : ""}O kolik?</p>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" aria-pressed={smer === -1} className={volba(smer === -1)} onClick={() => setSmer(-1)}>
                Levněji
              </button>
              <button type="button" aria-pressed={smer === 1} className={volba(smer === 1)} onClick={() => setSmer(1)}>
                Dráž
              </button>
              <label className="inline-flex min-h-14 items-center gap-3 rounded-lg border-2 bg-background px-4 text-2xl font-bold">
                <span className="text-lg">o</span>
                <input
                  inputMode="decimal"
                  value={oKolik}
                  onChange={(e) => setOKolik(e.target.value.replace(/[^\d,. ]/g, ""))}
                  placeholder="0"
                  className="w-28 bg-transparent text-right outline-none"
                  aria-label={zpusob === "castka" ? "O kolik korun" : "O kolik procent"}
                />
                {zpusob === "castka" ? "Kč" : "%"}
              </label>
              {(zpusob === "castka" ? [500, 1000, 2000] : [5, 10, 15]).map((n) => (
                <button key={n} type="button" className={volba(cisloZ(oKolik) === n)} onClick={() => setOKolik(String(n))}>
                  {n.toLocaleString("cs-CZ")} {zpusob === "castka" ? "Kč" : "%"}
                </button>
              ))}
            </div>
            <p className="text-base text-muted-foreground">Necháte-li nulu, prodáváte za doporučenou cenu dodavatele.</p>
          </div>

          <div className="grid gap-3">
            <p className="text-xl font-bold">{dodavatele.length ? "4. " : ""}Zaokrouhlit?</p>
            <div className="flex flex-wrap gap-3">
              {ZAOKROUHLENI.map((z) => (
                <button
                  key={z.hodnota}
                  type="button"
                  aria-pressed={zaokrouhleni === z.hodnota}
                  className={volba(zaokrouhleni === z.hodnota)}
                  onClick={() => setZaokrouhleni(z.hodnota)}
                >
                  {z.text}
                </button>
              ))}
            </div>
            {zaokrouhleni === "990" && (
              <p className="text-base text-muted-foreground">
                Vždy nahoru. Zboží pod 5 000 Kč na …90 a pod 1 000 Kč na …9, aby levné věci moc nezdražily.
              </p>
            )}
          </div>

          <div className="grid gap-4 rounded-xl bg-accent p-5 text-accent-foreground md:p-6" aria-live="polite">
            <p className="text-xl font-bold">
              Jak to vyjde
              {jeUkazka && <span className="font-normal"> (jen na zkoušku, od dodavatele zatím nic nemáte)</span>}
            </p>
            <p className="text-lg">{vzor?.nazev ?? UKAZKA.nazev}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <Castka popis="Dodavatel doporučuje" hodnota={formatCena(cenaVzoru)} />
              <ArrowRight className="h-6 w-6 shrink-0" />
              <Castka popis={popisPravidla({ ...uprava, zaokrouhleni: "zadne" })} hodnota={formatCena(Math.max(0, pred))} />
              {zaokrouhleni !== "zadne" && (
                <>
                  <ArrowRight className="h-6 w-6 shrink-0" />
                  <Castka popis="na webu po zaokrouhlení" hodnota={vysledna > 0 ? formatCena(vysledna) : "nejde"} silne />
                </>
              )}
            </div>
            {dopad && !jeUkazka && (
              <div className="border-t border-foreground/15 pt-4 text-lg">
                <p>
                  <b>
                    {dopad.zmeny.length
                      ? `Cena se změní u ${sklonuj(dopad.zmeny.length, "produktu", "produktů", "produktů")}`
                      : "Žádná cena se teď nezmění"}
                  </b>{" "}
                  (pravidlem se řídí {sklonuj(dopad.tykaSe, "produkt", "produkty", "produktů")}).
                </p>
                {dopad.vlastniCena > 0 && (
                  <p>
                    {sklonuj(dopad.vlastniCena, "produkt má", "produkty mají", "produktů má")} vaši ruční nebo akční cenu. Ta zůstane.
                  </p>
                )}
                {dopad.nejde > 0 && (
                  <p>U {sklonuj(dopad.nejde, "produktu", "produktů", "produktů")} je sleva větší než cena, proto se nezmění.</p>
                )}
                {dopad.zmeny.length > 0 && (
                  <ul className="mt-3 grid gap-1">
                    {dopad.zmeny.slice(0, 3).map((z) => (
                      <li key={z.id}>
                        {z.nazev}: {formatCena(z.puvodni)} → <b>{formatCena(z.nova)}</b>
                      </li>
                    ))}
                    {dopad.zmeny.length > 3 && <li>a další…</li>}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-2">
            <button
              type="button"
              disabled={uklada || !!duvodNejde}
              onClick={() => void ulozit()}
              className="tlacitko-hlavni w-fit"
            >
              {uklada
                ? "Ukládám…"
                : dopad?.zmeny.length
                  ? `Uložit a změnit ${sklonuj(dopad.zmeny.length, "cenu", "ceny", "cen")}`
                  : "Uložit"}
            </button>
            {duvodNejde && <p className="text-base font-semibold text-muted-foreground">{duvodNejde}</p>}
          </div>
        </>
      )}

      <div className="rounded-lg bg-surface p-5">
        <p className="font-bold">Co má přednost, když se to potká?</p>
        <ol className="mt-2 list-decimal space-y-1 pl-6">
          <li>Cena, kterou jste napsali ručně, a akční cena. Tu nikdo nepřepíše.</li>
          <li>Potom to, co nastavíte tady pro dodavatele.</li>
          <li>Když nenastavíte nic, platí doporučená cena dodavatele.</li>
        </ol>
      </div>

      {dodavatele.length === 0 && !profily.isLoading && (
        <Link to="/admin/feedy" className="font-bold text-primary underline underline-offset-4">
          Přidat prvního dodavatele
        </Link>
      )}
    </section>
  );
}

function Castka({ popis, hodnota, silne }: { popis: string; hodnota: string; silne?: boolean }) {
  return (
    <span className="grid">
      <span className="text-base">{popis}</span>
      <span className={`font-bold tabular-nums ${silne ? "text-3xl" : "text-2xl"}`}>{hodnota}</span>
    </span>
  );
}

/** Pruh „Vrátit zpět" — drží v databázi, takže funguje i druhý den. */
export function VratitCeny() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["ceny-vratit"], queryFn: nactiPosledniZmenu });
  const [pracuje, setPracuje] = useState(false);
  if (!data) return null;
  const vratit = async () => {
    setPracuje(true);
    try {
      await vratZmeny(data);
      toast.success("Ceny jsou zpátky, jak byly.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nepodařilo se vrátit");
    } finally {
      setPracuje(false);
      for (const k of ["ceny-vratit", "cenova-pravidla", "admin-produkty", "verejne-produkty"]) {
        void qc.invalidateQueries({ queryKey: [k] });
      }
    }
  };
  return (
    <div role="status" className="flex flex-wrap items-center gap-4 rounded-xl bg-foreground p-5 text-background">
      <p className="flex-[1_1_280px]">
        <span className="block font-bold">Poslední změna cen: {data.popis}</span>
        <span>
          {new Date(data.kdy).toLocaleString("cs-CZ", { dateStyle: "short", timeStyle: "short" })},{" "}
          {data.zmeny.length ? sklonuj(data.zmeny.length, "produkt", "produkty", "produktů") : "ceny zůstaly stejné"}
        </span>
      </p>
      <button
        type="button"
        disabled={pracuje}
        onClick={() => void vratit()}
        className="inline-flex min-h-12 items-center gap-2 rounded-lg border-2 border-background px-5 font-bold"
      >
        <RotateCcw className="h-5 w-5" /> {pracuje ? "Vracím…" : "Vrátit zpět"}
      </button>
    </div>
  );
}
