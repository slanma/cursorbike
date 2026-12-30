import { useQuery } from "@tanstack/react-query";
import { nactiDbProdukty, nactiKategorie, nactiNastaveni, naProdukt } from "@/lib/eshop";
import { naUkazku, ukazkoveProdukty, type Produkt } from "@/lib/produkty";

/**
 * Produkty pro veřejné stránky.
 *
 * Základem jsou kola, která obchodník založil v administraci. Ukázková kola
 * z kódu se ukážou jen v úplně prázdném obchodě, a jen když jsou v Nastavení
 * zapnutá. Zákazník tak nikdy neuvidí vymyšlené kolo vedle skutečného.
 */
export function useVsechnyProdukty(): { produkty: Produkt[]; nacita: boolean } {
  const { data, isLoading } = useQuery({
    queryKey: ["verejne-produkty"],
    queryFn: async () => {
      const [kategorie, db, nastaveni] = await Promise.all([
        nactiKategorie(),
        nactiDbProdukty(),
        nactiNastaveni(),
      ]);
      return { produkty: db.map((p) => naProdukt(p, kategorie)), nastaveni };
    },
    staleTime: 30_000,
  });

  const zDb = data?.produkty ?? [];

  // Dokud se data načítají, ukázková kola nezobrazujeme — jinak by na webu
  // problikla a pak zmizela.
  if (!data) return { produkty: zDb, nacita: isLoading };

  // Jakmile je na webu jediný skutečný produkt, vymyšlená kola zmizí sama.
  if (zDb.length > 0 || !data.nastaveni.zobrazovat_ukazkove) return { produkty: zDb, nacita: isLoading };

  return { produkty: ukazkoveProdukty.map(naUkazku), nacita: isLoading };
}
