import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import {
  nactiEmail,
  nactiNastaveni,
  nactiPravni,
  ulozPravni,
  nactiPlatbu,
  ulozEmail,
  ulozNastaveni,
  ulozPlatbu,
  type NastaveniEmailu,
  type NastaveniEshopu,
  type PravniUdaje,
} from "@/lib/eshop";
import { formatIban, naIban, type UdajePlatby } from "@/lib/platba";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStavZbozi } from "@/lib/stav-zbozi";

/** Schránky zdarma nejdou použít jako odesílatel — pošta by e-maily zahodila. */
const CIZI_SCHRANKA = /@(seznam|email|post|gmail|centrum|atlas|volny|outlook|hotmail|icloud|yahoo)\./i;
const jeZkusebni = (odesilatel: string) => /@resend\.dev/i.test(odesilatel) || !odesilatel.includes("@");

export const Route = createFileRoute("/_authenticated/admin/nastaveni")({
  component: Nastaveni,
});

function Nastaveni() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["nastaveni"], queryFn: nactiNastaveni });
  const platba = useQuery({ queryKey: ["platba"], queryFn: nactiPlatbu });
  const [form, setForm] = useState<UdajePlatby | null>(null);
  const email = useQuery({ queryKey: ["email"], queryFn: nactiEmail });
  const [formEmail, setFormEmail] = useState<NastaveniEmailu | null>(null);
  const naWebu = useStavZbozi().data?.naWebu ?? 0;
  const aktualniEmail = formEmail ?? email.data ?? null;

  const pravni = useQuery({ queryKey: ["pravni"], queryFn: nactiPravni });
  const [formPravni, setFormPravni] = useState<PravniUdaje | null>(null);
  const aktualniPravni = formPravni ?? pravni.data ?? null;

  const ulozitPravni = useMutation({
    mutationFn: (u: PravniUdaje) => ulozPravni(u),
    onSuccess: () => {
      toast.success("Údaje uloženy");
      qc.invalidateQueries({ queryKey: ["pravni"] });
      setFormPravni(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const ulozitEmail = useMutation({
    mutationFn: async (u: NastaveniEmailu) => {
      if (!/^\S+@\S+\.\S+$/.test(u.prijemce.trim())) throw new Error("Vaše adresa nevypadá jako e-mail.");
      if (CIZI_SCHRANKA.test(u.odesilatel)) {
        throw new Error("Ze Seznamu ani Gmailu odesílat nejde. Potřebujete adresu na vlastní doméně, třeba info@cursorbike.cz.");
      }
      await ulozEmail(u);
    },
    onSuccess: () => {
      toast.success("Nastavení e-mailů uloženo");
      qc.invalidateQueries({ queryKey: ["email"] });
      setFormEmail(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const aktualni = form ?? platba.data ?? null;
  // IBAN se dopočítá z čísla účtu — obchodník ho zpravidla nezná zpaměti.
  const iban = aktualni ? naIban(aktualni.ucet) : null;

  const ulozitPlatbu = useMutation({
    mutationFn: async (u: UdajePlatby) => {
      const spocitany = naIban(u.ucet);
      if (u.ucet && !spocitany) throw new Error("Číslo účtu nedává smysl. Napište ho jako 123456789/0800.");
      await ulozPlatbu({ ...u, iban: spocitany ?? "" });
    },
    onSuccess: () => {
      toast.success("Platební údaje uloženy");
      qc.invalidateQueries({ queryKey: ["platba"] });
      setForm(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const ulozit = useMutation({
    mutationFn: (n: NastaveniEshopu) => ulozNastaveni(n),
    onSuccess: () => {
      toast.success("Nastavení uloženo");
      qc.invalidateQueries({ queryKey: ["nastaveni"] });
      qc.invalidateQueries({ queryKey: ["verejne-produkty"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || !data) {
    return <p className="text-muted-foreground">Načítáme nastavení…</p>;
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-8">
      <h2 className="section-title text-4xl">Nastavení e-shopu</h2>

      <div className="rounded-lg border bg-card p-6 shadow-card">
        <label className="flex items-start justify-between gap-6">
          <span>
            <span className="font-bold">Zobrazovat ukázková kola</span>
            <span className="mt-1 block text-base text-muted-foreground">
              {naWebu > 0
                ? "Ukázková kola jsou schovaná, protože už máte na webu vlastní zboží. Nemusíte nic dělat."
                : "Dokud nemáte na webu žádné vlastní zboží, ukazuje se šest vymyšlených kol. S prvním vaším produktem zmizí sama."}
            </span>
          </span>
          <Switch
            checked={data.zobrazovat_ukazkove && naWebu === 0}
            disabled={ulozit.isPending || naWebu > 0}
            onCheckedChange={(v) => ulozit.mutate({ ...data, zobrazovat_ukazkove: v })}
          />
        </label>
      </div>

      {/* PLATBA */}
      <div className="grid gap-4 rounded-lg border bg-card p-6 shadow-card">
        <div>
          <h3 className="text-2xl font-bold">Platba převodem a QR kód</h3>
          <p className="mt-1 text-base text-muted-foreground">
            Zákazník po objednávce uvidí QR kód, načte ho v bankovní aplikaci a zaplatí. Stejný kód
            uvidíte i vy u objednávky. Nic to nestojí, žádná platební brána.
          </p>
        </div>

        {aktualni && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid content-start gap-2">
                <Label className="text-lg" htmlFor="ucet">Číslo účtu</Label>
                <Input
                  className="h-12 md:text-lg"
                  id="ucet"
                  placeholder="např. 123456789/0800"
                  value={aktualni.ucet}
                  onChange={(e) => setForm({ ...aktualni, ucet: e.target.value })}
                />
                <p className="text-base text-muted-foreground">
                  Napište ho tak, jak ho znáte — i s předčíslím a lomítkem.
                </p>
              </div>
              <div className="grid content-start gap-2">
                <Label className="text-lg" htmlFor="prijemce">Název příjemce</Label>
                <Input
                  className="h-12 md:text-lg"
                  id="prijemce"
                  placeholder="např. Cursorbike s.r.o."
                  value={aktualni.jmeno_prijemce}
                  onChange={(e) => setForm({ ...aktualni, jmeno_prijemce: e.target.value })}
                />
              </div>
              <div className="grid content-start gap-2">
                <Label className="text-lg" htmlFor="splatnost">Splatnost (dní)</Label>
                <Input
                  className="h-12 md:text-lg"
                  id="splatnost"
                  type="number"
                  min={1}
                  max={60}
                  value={aktualni.splatnost_dni}
                  onChange={(e) =>
                    setForm({ ...aktualni, splatnost_dni: Number(e.target.value) || 7 })
                  }
                />
              </div>
            </div>

            <div className="rounded-md border bg-surface p-4 text-sm">
              {aktualni.ucet ? (
                iban ? (
                  <>
                    <span className="font-semibold">
                      {form ? "Číslo účtu je v pořádku, ještě ho uložte. " : "Číslo účtu je vyplněné a QR platba funguje. "}
                    </span>
                    <span className="text-muted-foreground">Pro QR kód se použije </span>
                    <span className="font-semibold">{formatIban(iban)}</span>
                    <span className="text-muted-foreground"> — spočítali jsme to z čísla účtu.</span>
                  </>
                ) : (
                  <span className="text-destructive">
                    Tohle číslo účtu neumíme přečíst. Zkuste tvar 123456789/0800.
                  </span>
                )
              ) : (
                <span className="font-semibold text-amber-950">
                  Číslo účtu zatím chybí, proto zákazník neuvidí QR kód k zaplacení. Šedý text v políčku je jen příklad.
                </span>
              )}
            </div>

            <div>
              <Button
                className="min-h-12 px-6 text-lg"
                disabled={ulozitPlatbu.isPending || !form}
                onClick={() => form && ulozitPlatbu.mutate(form)}
              >
                {ulozitPlatbu.isPending ? "Ukládám…" : "Uložit platební údaje"}
              </Button>
            </div>
          </>
        )}
      </div>

      {/* E-MAILY */}
      <div className="grid gap-4 rounded-lg border bg-card p-6 shadow-card">
        <div>
          <h3 className="text-2xl font-bold">E-maily</h3>
          <p className="mt-1 text-base text-muted-foreground">
            Kam chodí upozornění na nové objednávky, servisní poptávky a zprávy z webu.
          </p>
        </div>

        {aktualniEmail && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid content-start gap-2">
                <Label className="text-lg" htmlFor="email-prijemce">Vaše adresa</Label>
                <Input
                  className="h-12 md:text-lg"
                  id="email-prijemce"
                  type="email"
                  value={aktualniEmail.prijemce}
                  onChange={(e) => setFormEmail({ ...aktualniEmail, prijemce: e.target.value })}
                />
                <p className="text-base text-muted-foreground">Sem chodí všechna upozornění z webu.</p>
              </div>
              <div className="grid content-start gap-2">
                <Label className="text-lg" htmlFor="odesilatel">Odesílatel</Label>
                <Input
                  className="h-12 md:text-lg"
                  id="odesilatel"
                  value={aktualniEmail.odesilatel}
                  onChange={(e) => setFormEmail({ ...aktualniEmail, odesilatel: e.target.value })}
                />
                <p className="text-base text-muted-foreground">
                  Adresa, kterou zákazník uvidí. Musí být na vlastní doméně, třeba Cursorbike &lt;info@cursorbike.cz&gt;.
                </p>
              </div>
            </div>

            {jeZkusebni(aktualniEmail.odesilatel) && (
              <p className="rounded-lg border-2 border-amber-300 bg-amber-50 p-4 text-amber-950">
                <b>Zákazníkům e-maily nejspíš nechodí.</b> Odesílají se ze zkušební adresy. Vlastní adresu musí nejdřív
                povolit správce webu u domény, pak ji sem stačí napsat. Objednávky mezitím vidíte tady ve správě.
              </p>
            )}

            <label className="flex items-start justify-between gap-6">
              <span>
                <span className="font-bold">Posílat zákazníkovi potvrzení</span>
                <span className="mt-1 block text-base text-muted-foreground">
                  Po objednávce mu přijde e-mail s číslem objednávky a shrnutím.
                </span>
              </span>
              <Switch
                checked={aktualniEmail.potvrzeni_zakaznikovi}
                onCheckedChange={(v) =>
                  setFormEmail({ ...aktualniEmail, potvrzeni_zakaznikovi: v })
                }
              />
            </label>

            <div>
              <Button
                className="min-h-12 px-6 text-lg"
                disabled={ulozitEmail.isPending || !formEmail}
                onClick={() => formEmail && ulozitEmail.mutate(formEmail)}
              >
                {ulozitEmail.isPending ? "Ukládám…" : "Uložit nastavení e-mailů"}
              </Button>
            </div>
          </>
        )}
      </div>

      {/* PRÁVNÍ ÚDAJE */}
      <div className="grid gap-4 rounded-lg border bg-card p-6 shadow-card">
        <div>
          <h3 className="text-2xl font-bold">Údaje do obchodních podmínek</h3>
          <p className="mt-1 text-base text-muted-foreground">
            Tohle musí být vyplněné, než e-shop spustíte naostro — je to zákonná náležitost.
            Prázdné řádky se v podmínkách nezobrazují.
          </p>
        </div>

        {aktualniPravni && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid content-start gap-2">
                <Label className="text-lg" htmlFor="jednatel">Jednatel</Label>
                <Input
                  className="h-12 md:text-lg"
                  id="jednatel"
                  placeholder="např. Jan Novák"
                  value={aktualniPravni.jednatel}
                  onChange={(e) => setFormPravni({ ...aktualniPravni, jednatel: e.target.value })}
                />
              </div>
              <div className="grid content-start gap-2">
                <Label className="text-lg" htmlFor="schranka">ID datové schránky</Label>
                <Input
                  className="h-12 md:text-lg"
                  id="schranka"
                  placeholder="např. abc4de5"
                  value={aktualniPravni.datova_schranka}
                  onChange={(e) =>
                    setFormPravni({ ...aktualniPravni, datova_schranka: e.target.value })
                  }
                />
                <p className="text-base text-muted-foreground">
                  Každá s.r.o. ji má ze zákona. Najdete ji na mojedatovaschranka.cz.
                </p>
              </div>
              <div className="grid content-start gap-2">
                <Label className="text-lg" htmlFor="ucinnost">Podmínky účinné od</Label>
                <Input
                  className="h-12 md:text-lg"
                  id="ucinnost"
                  placeholder="např. 1. 1. 2027"
                  value={aktualniPravni.ucinnost_od}
                  onChange={(e) => setFormPravni({ ...aktualniPravni, ucinnost_od: e.target.value })}
                />
                <p className="text-base text-muted-foreground">
                  Datum, kdy e-shop spustíte. Nechte prázdné a použije se výchozí.
                </p>
              </div>
            </div>

            <div>
              <Button
                className="min-h-12 px-6 text-lg"
                disabled={ulozitPravni.isPending || !formPravni}
                onClick={() => formPravni && ulozitPravni.mutate(formPravni)}
              >
                {ulozitPravni.isPending ? "Ukládám…" : "Uložit údaje"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
