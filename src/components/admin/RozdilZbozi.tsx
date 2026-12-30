import { sklonuj } from "@/lib/cestina";
import { useStavZbozi } from "@/lib/stav-zbozi";

/** Stejná čísla a stejné vysvětlení na Dnes, u dodavatelů i v Cenách. */
export function RozdilZbozi() {
  const { data } = useStavZbozi();
  if (!data) return null;
  const skryte = data.celkem - data.naWebu;
  return (
    <div className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
      <div className="bg-card p-5">
        <p className="text-xl font-bold">Vaše vlastní zboží: {data.vlastni.celkem}</p>
        <p className="text-muted-foreground">Zadané ručně nebo ze starého webu. Cenu i sklad měníte sami.</p>
      </div>
      <div className="bg-card p-5">
        <p className="text-xl font-bold">Zboží od dodavatelů: {data.odDodavatelu.celkem}</p>
        <p className="text-muted-foreground">
          {data.odDodavatelu.celkem
            ? "Stažené z nabídky dodavatele. Sklad i cenu hlídá web za vás."
            : "Zatím nic. Objeví se tu, až od dodavatele něco stáhnete."}
        </p>
      </div>
      <p className="bg-surface px-5 py-3 text-base sm:col-span-2">
        Celkem {sklonuj(data.celkem, "produkt", "produkty", "produktů")}: zákazníci vidí {data.naWebu}, schovaných je {skryte}.
      </p>
    </div>
  );
}
