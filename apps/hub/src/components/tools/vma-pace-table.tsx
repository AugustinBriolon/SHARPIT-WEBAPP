import { cn } from '@sharpit/app/lib/utils';
import { HEADING } from '@/components/landing/landing-parts';
import { VMA_INTENSITIES, vmaPaceTable } from '@/tools/training-calculators';

const pct = (share: number) => Math.round(share * 100);

/**
 * The VMA → paces table, rendered on the server so search engines read every row (« tableau VMA »,
 * « tableau allure VMA »). Same intensities and rounding as the calculator above it.
 */
export function VmaPaceTable() {
  const rows = vmaPaceTable();
  return (
    <section aria-labelledby="vma-table-heading" className="my-16">
      <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="vma-table-heading">
        Tableau VMA et allures
      </h2>
      <p className="text-muted-foreground mt-3 max-w-3xl text-base leading-relaxed">
        Allures en min/km pour chaque VMA de 10 à 22 km/h, de l’allure la plus lente à la plus
        rapide de chaque fourchette.
      </p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-border/60 text-muted-foreground border-b text-xs">
              <th className="py-2 pr-3 font-normal" scope="col">
                VMA
              </th>
              {VMA_INTENSITIES.map(({ name, from, to }) => (
                <th key={name} className="py-2 pr-3 font-normal" scope="col">
                  {name}
                  <span className="block">
                    {pct(from)}–{pct(to)} %
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ vma, paces }) => (
              <tr key={vma} className="border-border/40 border-b last:border-b-0">
                <th className="text-foreground py-2.5 pr-3 font-medium whitespace-nowrap tabular-nums" scope="row">
                  {vma} km/h
                </th>
                {paces.map((pace, index) => (
                  <td
                    key={VMA_INTENSITIES[index].name}
                    className="text-foreground py-2.5 pr-3 whitespace-nowrap tabular-nums"
                  >
                    {pace}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
