import { GRADE_ORDER, RiskMatrix } from "@/components/register/grade";
import { mn } from "@/lib/i18n/mn";
import { apiGet } from "@/lib/api";
import type { ReferenceData } from "@/lib/types";

export const metadata = { title: `${mn.reference.title} | ${mn.appName}` };

/** The current reference version, read-only: types, scales, matrix, grades and responses. */
export default async function ReferencePage() {
  const { reference: ref } = await apiGet<{ reference: ReferenceData }>("/api/reference");
  const t = mn.reference;
  const scale = (kind: string) => ref.scales.filter((s) => s.kind === kind);
  const rankRange = (code: string) => {
    const ranks = ref.matrixCells.filter((c) => c.gradeCode === code).map((c) => c.rank);
    return ranks.length ? `${Math.min(...ranks)}–${Math.max(...ranks)}` : "";
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.sub(ref.version)}</p>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="card" aria-labelledby="ref-matrix">
          <div className="card-head">
            <div>
              <h2 id="ref-matrix">{t.matrix}</h2>
              <div className="sub">{t.matrixSub}</div>
            </div>
          </div>
          <div className="card-body">
            <RiskMatrix
              refData={ref}
              likelihood={null}
              impact={null}
              likelihoodLabel={t.likelihood}
              impactLabel={t.impact}
            />
          </div>
        </section>

        <section className="card" aria-labelledby="ref-grades">
          <div className="card-head">
            <h2 id="ref-grades">{t.grades}</h2>
          </div>
          <table className="tbl">
            <tbody>
              {GRADE_ORDER.map((code) => {
                const g = ref.grades.find((x) => x.code === code);
                if (!g) return null;
                return (
                  <tr key={code}>
                    <td className="w-24">
                      <span className={`gr tint-${code}`}>{code}</span>
                    </td>
                    <td>
                      <div className="font-semibold">{g.label}</div>
                      <div className="text-ink-2">{g.description}</div>
                    </td>
                    <td className="num whitespace-nowrap text-ink-3">{rankRange(code)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {(["probability", "impact"] as const).map((kind) => (
          <section key={kind} className="card" aria-labelledby={`ref-${kind}`}>
            <div className="card-head">
              <h2 id={`ref-${kind}`}>{kind === "impact" ? t.impact : t.likelihood}</h2>
            </div>
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t.score}</th>
                  <th>{t.description}</th>
                </tr>
              </thead>
              <tbody>
                {scale(kind).map((s) => (
                  <tr key={s.score}>
                    <td className="align-top font-semibold whitespace-nowrap">
                      {s.score} · {s.label}
                    </td>
                    <td className="leading-relaxed text-ink-2">{s.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>

      <section className="card" aria-labelledby="ref-types">
        <div className="card-head">
          <h2 id="ref-types">{t.types}</h2>
        </div>
        <table className="tbl">
          <tbody>
            {ref.riskTypes.map((x) => (
              <tr key={x.id}>
                <td className="w-64 align-top font-semibold">{x.label}</td>
                <td className="leading-relaxed text-ink-2">{x.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card" aria-labelledby="ref-responses">
        <div className="card-head">
          <h2 id="ref-responses">{t.responses}</h2>
        </div>
        <table className="tbl">
          <tbody>
            {ref.responseTypes.map((x) => (
              <tr key={x.id}>
                <td className="w-64 align-top font-semibold">{x.label}</td>
                <td className="leading-relaxed text-ink-2">{x.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
