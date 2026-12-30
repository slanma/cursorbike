import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bike, Camera, CheckCircle2, ClipboardList, Download, Eye, Mail, RefreshCw, Settings, Tag, Wrench } from "lucide-react";
import type { ComponentType } from "react";
import { supabase } from "@/integrations/supabase/client";
import { nactiPosledniPrehled } from "@/lib/mesicni-prehled";
import { useNoveVeci, useStavZbozi } from "@/lib/stav-zbozi";
import { RozdilZbozi } from "@/components/admin/RozdilZbozi";
import { sklonuj } from "@/lib/cestina";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: Dnes,
});


type Ukol = {
  klic: string;
  ikona: ComponentType<{ className?: string }>;
  titulek: string;
  popis: string;
  tlacitko: string;
  to: string;
  upozorneni?: boolean;
};

/** Počet řádků. Chybu nespolkne, jinak by „nic tu není" mohla být nepravda. */
async function pocet(dotaz: PromiseLike<{ count: number | null; error: { message: string } | null }>): Promise<number> {
  const { count, error } = await dotaz;
  if (error) throw new Error(error.message || "Nepodařilo se načíst data");
  return count ?? 0;
}

/**
 * Úvodní obrazovka „Dnes".
 *
 * Nahoře čtyři věci, které nesmí zapadnout, i s počty. Pod nimi práce, která
 * počká. Je postavená pro obchodníka, který s počítačem moc nepracuje.
 */
function Dnes() {
  const nove = useNoveVeci();
  const stav = useStavZbozi();
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-dnes"],
    queryFn: async () => {
      const produkty = () => supabase.from("produkty").select("id", { count: "exact", head: true });
      const [cekaNaKontrolu, bezFotky, posledni, staryWeb] = await Promise.all([
        pocet(produkty().eq("aktivni", false).not("dodavatel", "is", null).neq("dodavatel", "cursorbike")),
        pocet(produkty().is("obrazek_url", null)),
        nactiPosledniPrehled(),
        supabase.from("nastaveni").select("hodnota").eq("klic", "stary-web-prevzat").maybeSingle(),
      ]);
      return { cekaNaKontrolu, bezFotky, posledniPrehled: posledni, staryWebPrevzat: !!staryWeb.data };
    },
  });

  const n = nove.data;
  const karty: { to: string; ikona: ComponentType<{ className?: string }>; nazev: string; pocet: number; ano: string; ne: string }[] = [
    {
      to: "/admin/objednavky",
      ikona: ClipboardList,
      nazev: "Nové objednávky",
      pocet: n?.objednavky ?? 0,
      ano: "Zákazníci čekají na potvrzení",
      ne: "Žádná nečeká",
    },
    {
      to: "/admin/servis",
      ikona: Wrench,
      nazev: "Nové servisní zakázky",
      pocet: n?.servis ?? 0,
      ano: "Zavolejte a domluvte termín",
      ne: "Žádná nečeká",
    },
    {
      to: "/admin/zpravy",
      ikona: Mail,
      nazev: "Nové zprávy z webu",
      pocet: n?.zpravy ?? 0,
      ano: "Někdo se vás na něco ptá",
      ne: "Žádná nečeká",
    },
    {
      to: "/admin/prehled",
      ikona: RefreshCw,
      nazev: "Přehled od dodavatelů",
      pocet: n?.prehled ? 1 : 0,
      ano: "Je čas ho projít, stačí jednou za měsíc",
      ne: data?.posledniPrehled
        ? `Naposledy ${new Date(data.posledniPrehled).toLocaleDateString("cs-CZ")}`
        : "Teď není co procházet",
    },
  ];
  const ceka = (n?.objednavky ?? 0) + (n?.servis ?? 0) + (n?.zpravy ?? 0);
  const chyba = nove.error ?? error;

  const ukoly: Ukol[] = [];
  if (data) {
    if (data.cekaNaKontrolu > 0) {
      ukoly.push({
        klic: "kontrola",
        ikona: Eye,
        titulek: `${sklonuj(data.cekaNaKontrolu, "produkt čeká", "produkty čekají", "produktů čeká")} na kontrolu`,
        popis: "Přišly od dodavatele a zákazníci je zatím nevidí. Projděte je a zveřejněte.",
        tlacitko: "Zkontrolovat",
        to: "/admin/produkty",
      });
    }
    if (data.bezFotky > 0) {
      ukoly.push({
        klic: "fotky",
        ikona: Camera,
        titulek: `${sklonuj(data.bezFotky, "produkt nemá", "produkty nemají", "produktů nemá")} fotku`,
        popis: "Bez fotky se zboží špatně prodává. Vyfoťte ho mobilem a nahrajte.",
        tlacitko: "Doplnit fotky",
        to: "/admin/produkty",
        upozorneni: true,
      });
    }
    if (!data.staryWebPrevzat) {
      ukoly.push({
        klic: "stary-web",
        ikona: Download,
        titulek: "Převzít zboží ze starého webu",
        popis: "Jednou, než se přepne doména. Nejdřív uvidíte, co se převezme, a nic se nezmění bez vás.",
        tlacitko: "Podívat se",
        to: "/admin/stary-web",
      });
    }
  }

  const akce: { to: string; ikona: ComponentType<{ className?: string }>; nazev: string; popis: string }[] = [
    { to: "/admin/feedy", ikona: Bike, nazev: "Přidat zboží", popis: "Od dodavatele" },
    { to: "/admin/ceny", ikona: Tag, nazev: "Změnit ceny", popis: "Jeden produkt nebo celý dodavatel" },
    { to: "/admin/nastaveni", ikona: Settings, nazev: "Nastavení", popis: "Účet, e-maily, údaje o obchodě" },
  ];

  return (
    <div className="grid gap-10 text-lg">
      <section className="grid gap-5">
        <div>
          <h1 className="section-title text-4xl">Dobrý den</h1>
          <p className="mt-1 text-xl text-muted-foreground">
            {chyba
              ? "Teď se nám nedaří zjistit, co je nového."
              : !n
                ? "Díváme se, co je nového…"
                : ceka
                  ? `Čeká na vás ${sklonuj(ceka, "nová věc", "nové věci", "nových věcí")}.`
                  : "Nikdo na vás teď nečeká."}
          </p>
        </div>
        {chyba && (
          <p role="alert" className="rounded-lg bg-destructive/10 p-4 font-semibold text-destructive">
            Databáze neodpovídá, proto čísla níž nemusí sedět. Zkuste stránku za chvíli obnovit. Když to nepomůže, zavolejte
            správci webu. ({chyba.message})
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {karty.map((k) => (
            <Link
              key={k.to}
              to={k.to}
              className={`flex min-h-32 flex-col sm:min-h-48 justify-between gap-4 rounded-xl border-2 p-5 transition-colors ${
                k.pocet && !chyba
                  ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                  : "bg-card hover:border-primary"
              }`}
            >
              <span className="flex items-start justify-between gap-2">
                <k.ikona className="h-9 w-9 shrink-0" />
                <span className="text-5xl font-bold leading-none tabular-nums">
                  {chyba || !n ? "–" : k.to === "/admin/prehled" ? (k.pocet ? "!" : "✓") : k.pocet}
                </span>
              </span>
              <span>
                <span className="block text-xl font-bold leading-tight">{k.nazev}</span>
                <span className="mt-1 block text-base">{chyba || !n ? "Nevíme" : k.pocet ? k.ano : k.ne}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="dnes-nadpis" className="grid gap-3">
        <h2 id="dnes-nadpis" className="section-title text-3xl">Až budete mít chvíli</h2>
        {!isLoading && !error && ukoly.length === 0 && (
          <div className="flex items-center gap-4 rounded-xl border-2 border-primary bg-card p-6">
            <CheckCircle2 className="h-10 w-10 shrink-0 text-primary" />
            <p className="text-xl font-semibold">Všechno je hotové. Můžete si dát kafe.</p>
          </div>
        )}
        {ukoly.map((u) => (
          <div key={u.klic} className="flex flex-wrap items-center gap-5 rounded-xl border bg-card p-5">
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${u.upozorneni ? "bg-amber-100 text-amber-900" : "bg-accent text-accent-foreground"}`}
            >
              <u.ikona className="h-7 w-7" />
            </div>
            <div className="min-w-0 flex-[1_1_320px]">
              <p className="text-xl font-bold">{u.titulek}</p>
              <p className="mt-0.5 text-muted-foreground">{u.popis}</p>
            </div>
            <Link
              to={u.to}
              className="inline-flex min-h-14 items-center justify-center rounded-lg border-2 border-primary px-7 text-lg font-bold text-primary hover:bg-primary/5"
            >
              {u.tlacitko}
            </Link>
          </div>
        ))}
      </section>

      <section aria-labelledby="akce-nadpis" className="grid gap-3">
        <h2 id="akce-nadpis" className="section-title text-3xl">Co chcete udělat?</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {akce.map((a) => (
            <Link
              key={a.to}
              to={a.to}
              className="flex items-center gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-primary"
            >
              <a.ikona className="h-10 w-10 shrink-0 text-primary" />
              <span>
                <span className="block text-xl font-bold leading-tight">{a.nazev}</span>
                <span className="text-base text-muted-foreground">{a.popis}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {stav.data && (
        <section aria-labelledby="stav-nadpis" className="grid gap-3">
          <h2 id="stav-nadpis" className="section-title text-3xl">Vaše zboží</h2>
          <RozdilZbozi />
        </section>
      )}

      <Pomoc />
    </div>
  );
}

/** Pevní průvodci — nic nestojí a vždycky ukážou stejný postup. */
const NAVODY: { otazka: string; kroky: string[] }[] = [
  {
    otazka: "Jak dám produkt do akce?",
    kroky: [
      "Nahoře klikněte na Zboží.",
      "Do políčka Najít produkt napište kus názvu.",
      "U produktu klikněte na Upravit.",
      "Do políčka Původní cena napište cenu, za kterou se prodávalo dosud.",
      "Do políčka Cena napište novou akční cenu.",
      "Dole klikněte na Uložit. Na webu bude stará cena přeškrtnutá.",
    ],
  },
  {
    otazka: "Jak přidám zboží, které mám v prodejně?",
    kroky: [
      "Nahoře klikněte na Zboží.",
      "Klikněte na Přidat produkt ručně.",
      "Napište název, cenu a vyberte kategorii.",
      "Nahrajte fotku — stačí z mobilu.",
      "Zapněte přepínač Zobrazit na webu a klikněte na Uložit.",
    ],
  },
  {
    otazka: "Jak vyřídím objednávku?",
    kroky: [
      "Na této stránce klikněte na Nové objednávky (nebo nahoře na Objednávky).",
      "Zkontrolujte, co si zákazník objednal a jestli to máte.",
      "Když platí převodem, klikněte na Ukázat QR kód k zaplacení a pošlete mu ho.",
      "Stav objednávky přepněte na Vyřizuje se. Až si zboží vyzvedne, přepněte na Dokončená.",
    ],
  },
  {
    otazka: "Jak přidám nového dodavatele?",
    kroky: [
      "Nahoře klikněte na Zboží a pak na Stáhnout od dodavatele.",
      "Klikněte na Přidat dodavatele.",
      "Napište jeho jméno a vložte odkaz na zboží, který vám poslal. Klikněte na Načíst.",
      "Zaškrtněte, co chcete prodávat, a zvolte cenu.",
      "Klikněte na Stáhnout. Příště už stačí měsíční přehled.",
    ],
  },
  {
    otazka: "Jak změním ceny u všeho zboží od jednoho dodavatele?",
    kroky: [
      "Nahoře klikněte na Ceny.",
      "Sjeďte níž na Všechno zboží od dodavatele a vyberte ho.",
      "Zvolte slevu v procentech nebo pevnou částku a napište, kolik. Hned uvidíte, jak to vyjde.",
      "Klikněte na Uložit. Když se spletete, klikněte nahoře na Vrátit zpět.",
    ],
  },
];

function Pomoc() {
  return (
    <section id="pomoc" aria-labelledby="pomoc-nadpis" className="grid gap-4 rounded-xl bg-amber-50 p-6 md:p-8">
      <div>
        <h3 id="pomoc-nadpis" className="section-title text-3xl text-amber-950">
          Nevíte si rady?
        </h3>
        <p className="mt-1 text-xl text-amber-950">
          Klikněte na otázku a ukážeme vám postup krok za krokem. Nic nerozbijete — změny jdou vrátit.
        </p>
      </div>
      <div className="grid gap-3">
        {NAVODY.map((n) => (
          <details key={n.otazka} className="group rounded-lg bg-card">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 text-xl font-semibold">
              {n.otazka}
              <span className="text-primary group-open:rotate-180" aria-hidden="true">
                ▾
              </span>
            </summary>
            <ol className="grid gap-2 px-5 pb-5 text-lg">
              {n.kroky.map((k, i) => (
                <li key={k} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{k}</span>
                </li>
              ))}
            </ol>
          </details>
        ))}
      </div>
    </section>
  );
}
