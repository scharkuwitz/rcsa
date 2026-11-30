import Link from "next/link";

/** The card used for cycles and registers: year + badges, title, key/value rows, a footer. */
export function CycleCard({
  href,
  year,
  title,
  badges,
  meta,
  footer,
  ...rest
}: {
  href: string;
  year: number;
  title: string;
  badges: React.ReactNode;
  meta: [React.ReactNode, React.ReactNode][];
  footer?: React.ReactNode;
} & { [data: `data-${string}`]: string }) {
  return (
    <li>
      <Link
        href={href}
        className="card card-link flex h-full flex-col gap-3 px-[18px] py-4"
        {...rest}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-pri">{year}</span>
          <span className="flex flex-wrap items-center justify-end gap-1.5">{badges}</span>
        </div>
        <h3 className="text-[15px] leading-snug font-semibold">{title}</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {meta.map(([k, v], n) => (
            <div key={n} className="contents">
              <dt className="text-ink-3">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {footer && (
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line-2 pt-2.5 text-xs">
            {footer}
          </div>
        )}
      </Link>
    </li>
  );
}

export function CardGrid({
  children,
  ...rest
}: { children: React.ReactNode } & {
  [data: `data-${string}`]: string;
}) {
  return (
    <ul
      className="grid gap-3.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr))]"
      {...rest}
    >
      {children}
    </ul>
  );
}

/** A thin progress bar (share 0–1). */
export function Progress({ share, tone = "ok" }: { share: number; tone?: "ok" | "pri" }) {
  return (
    <span className="block h-1.5 w-28 overflow-hidden rounded-full bg-line">
      <i
        className={`block h-full rounded-full ${tone === "ok" ? "bg-ok" : "bg-pri"}`}
        style={{ width: `${Math.round(share * 100)}%` }}
      />
    </span>
  );
}
