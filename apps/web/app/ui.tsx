import type { ReactNode } from "react";
import type { Study, Option } from "./types";

export const statusLabels = {
  draft: "Черновик",
  moderating: "На модерации",
  open: "Сбор ответов",
  closed: "Завершено",
};
export const letter = (n: number) => String.fromCharCode(65 + n);
export const date = (t: number) =>
  new Date(t * 1000).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Не удалось выполнить действие.";
export const percent = (n: number | null) =>
  n === null
    ? "—"
    : n.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + "%";
export function Icon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    plus: <path d="M12 4v16M4 12h16" />,
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    back: <path d="M20 12H4m6-6-6 6 6 6" />,
    bell: (
      <>
        <path d="M5 17h14l-2-4V8a5 5 0 0 0-10 0v5zm5 3h4" />
      </>
    ),
    gift: (
      <>
        <rect x="3" y="8" width="18" height="4" />
        <path d="M5 12v9h14v-9M12 8v13M12 8C1 8 8-3 12 8c4-11 11 0 0 0" />
      </>
    ),
    chart: <path d="M4 21h16M7 16V9m5 7V3m5 13v-5" />,
    wallet: (
      <>
        <rect x="3" y="5" width="18" height="15" rx="2" />
        <path d="M3 9h18m-5 4h5v4h-5z" />
      </>
    ),
    logout: <path d="M9 4H4v16h5m5-12 4 4-4 4m-5-4h12" />,
    check: <path d="m4 12 5 5L20 5" />,
    extension: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M4 8h16m-9 4v5m-3-2 3 3 3-3" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.grid}
    </svg>
  );
}
export function Brand() {
  return (
    <a className="brand" href="#/" aria-label="Manyvo, к исследованиям">
      manyvo<span aria-hidden="true">.</span>
    </a>
  );
}
export function Badge({ study }: { study: Study }) {
  return (
    <span className={"pill " + study.status}>
      <span className="dot" />
      {statusLabels[study.status]}
    </span>
  );
}
export function Back() {
  return (
    <a className="back" href="#/">
      <Icon name="back" />К исследованиям
    </a>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
export function Stats({
  items,
}: {
  items: [string, string | number, string][];
}) {
  return (
    <dl className="journal-stats">
      {items.map(([label, value, note]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            <strong>{value}</strong>
            {note && <small>{note}</small>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function Heading({ study }: { study: Study }) {
  return (
    <>
      <Back />
      <div className="detail-heading">
        <Badge study={study} />
        <h1>{study.title || "Новое исследование"}</h1>
        <p>{study.question}</p>
      </div>
    </>
  );
}
export function optionName(study: Study, id: string) {
  const i = study.options.findIndex((o) => o.id === id);
  return i < 0
    ? "—"
    : `${letter(i)} · ${study.options[i].text || "Изображение"}`;
}
export function OptionTiles({ options }: { options: Option[] }) {
  return (
    <div className="option-list">
      {options.map((o, i) => (
        <div className="option-tile" key={o.id || i}>
          <span className="option-label">ВАРИАНТ {letter(i)}</span>
          <p>{o.text}</p>
          {o.image && <img src={o.image} alt={"Вариант " + letter(i)} />}
        </div>
      ))}
    </div>
  );
}
export function PageHeading({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading row spread">
      <div>
        <h1>{title}</h1>
        {children && <div className="page-description">{children}</div>}
      </div>
      {action}
    </header>
  );
}
