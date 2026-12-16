"use client";
import { useState, type FormEvent } from "react";
import { api } from "./api";
import "./owner.css";
import type { Study, Option, Fact, Count, Metrics, Rewards } from "./types";
import {
  Badge,
  Back,
  Empty,
  Icon,
  Heading,
  PageHeading,
  Stats,
  OptionTiles,
  date,
  letter,
  errorText,
  percent,
} from "./ui";

function audience(study: Study) {
  const age =
    study.age_min && study.age_max
      ? `${study.age_min}–${study.age_max} лет`
      : study.age_min
        ? `от ${study.age_min} лет`
        : study.age_max
          ? `до ${study.age_max} лет`
          : "";
  return (
    [study.country, age].filter(Boolean).join(" · ") ||
    "Аудитория пока не указана"
  );
}

const studyGroups = [
  ["open", "Сбор ответов"],
  ["moderating", "На модерации"],
  ["draft", "Черновики"],
  ["closed", "Завершённые"],
] as const;

export function OwnerStudyList({ studies }: { studies: Study[] }) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase("ru");
  const shown = studies.filter(
    (study) =>
      (filter === "all" || study.status === filter) &&
      `${study.title} ${study.question}`
        .toLocaleLowerCase("ru")
        .includes(query),
  );
  return (
    <div className="owner-journal">
      <PageHeading
        title="Мои исследования"
        action={
          <a className="button" href="#/new">
            <Icon name="plus" />
            Создать исследование
          </a>
        }
      />
      <section aria-label="Список исследований">
        <div className="register-tools">
          <div
            className="register-filters"
            role="group"
            aria-label="Статус исследования"
          >
            {([["all", "Все"], ...studyGroups] as const).map(([id, label]) => (
              <button
                type="button"
                key={id}
                aria-pressed={id === filter}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="register-search">
            <span className="sr-only">Найти исследование</span>
            <input
              type="search"
              placeholder="Название или вопрос"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {studyGroups.map(([status, label]) => {
          const group = shown.filter((study) => study.status === status);
          if (!group.length) return null;
          return (
            <section
              className="register-group"
              key={status}
              aria-labelledby={"group-" + status}
            >
              <h2 id={"group-" + status}>
                {label} <span>{group.length}</span>
              </h2>
              <div className="register-entries">
                {group.map((study) => (
                  <JournalEntry key={study.id} study={study} />
                ))}
              </div>
            </section>
          );
        })}
        {!shown.length &&
          (studies.length ? (
            <Empty title="Исследований по этому запросу нет">
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
              >
                Сбросить фильтры
              </button>
            </Empty>
          ) : (
            <Empty title="Пока нет исследований">
              <p>Создайте первый черновик, чтобы добавить вопрос и варианты.</p>
            </Empty>
          ))}
        {!!studies.length && (
          <footer className="register-totals">
            <span>
              Всего исследований <b>{studies.length}</b>
            </span>
            <span>
              Принято ответов{" "}
              <b>
                {studies.reduce((sum, study) => sum + (study.count ?? 0), 0)}
              </b>
            </span>
            <a href="#/metrics">
              Метрики <Icon name="arrow" />
            </a>
          </footer>
        )}
      </section>
    </div>
  );
}

function JournalEntry({ study }: { study: Study }) {
  const collecting = study.status === "open";
  const closed = study.status === "closed";
  return (
    <article className="journal-entry">
      <div>
        <h3>
          <a href={"#/study/" + study.id}>
            {study.title || "Без названия"} <Icon name="arrow" />
          </a>
        </h3>
        {study.question && <p>{study.question}</p>}
        <span className="journal-audience">{audience(study)}</span>
      </div>
      <div className="journal-entry-meta">
        {(collecting || closed) && (
          <strong>
            {study.count ?? 0} / {study.quota ?? 50} ответов
          </strong>
        )}
        {collecting && (
          <progress
            aria-label="Принято ответов"
            value={study.count ?? 0}
            max={study.quota ?? 50}
          />
        )}
        {collecting && study.deadline ? (
          <span>До {date(study.deadline)}</span>
        ) : closed && study.closed_at ? (
          <span>Закрыто {date(study.closed_at)}</span>
        ) : (
          !collecting &&
          !closed && <span>Создано {date(study.created_at)}</span>
        )}
      </div>
    </article>
  );
}

export function Editor({
  study,
  refresh,
  flash,
}: {
  study: Study;
  refresh: () => void;
  flash: (m: string) => void;
}) {
  const [d, setD] = useState(study);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const checks = [
    {
      label: "Название и вопрос",
      ready: !!(d.title.trim() && d.question.trim()),
      section: "editor-question",
    },
    {
      label: "От 2 до 5 заполненных вариантов",
      ready:
        d.options.length >= 2 &&
        d.options.length <= 5 &&
        d.options.every((o) => o.text.trim() || o.image),
      section: "editor-options",
    },
    {
      label: "Страна и диапазон возраста",
      ready: !!(
        d.country.trim() &&
        d.age_min &&
        d.age_max &&
        d.age_min <= d.age_max
      ),
      section: "editor-audience",
    },
  ];
  const ready = checks.every((check) => check.ready);
  const update = (p: Partial<Study>) => setD((old) => ({ ...old, ...p }));
  const option = (i: number, p: Partial<Option>) =>
    setD((old) => ({
      ...old,
      options: old.options.map((o, j) => (i === j ? { ...o, ...p } : o)),
    }));
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const publish =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "publish";
    setError("");
    if (publish && !confirming) {
      setConfirming(true);
      return;
    }
    if (publish && !ready) return;
    setBusy(true);
    try {
      const saved = await api<Study>("/studies/" + d.id, "PUT", {
        title: d.title,
        question: d.question,
        version: d.version,
        quota: d.quota,
        age_min: d.age_min,
        age_max: d.age_max,
        country: d.country,
        options: d.options,
      });
      setD(saved);
      if (publish) await api("/studies/" + d.id + "/publish", "POST", {});
      flash(
        publish
          ? "Исследование отправлено в очередь модерации"
          : "Черновик сохранён",
      );
      refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function file(i: number, f: File | undefined) {
    if (!f) return;
    if (
      !["image/png", "image/jpeg"].includes(f.type) ||
      f.size > 5 * 1024 * 1024
    ) {
      flash("Выберите PNG или JPEG до 5 МБ.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => option(i, { image: String(reader.result) });
    reader.onerror = () =>
      setError("Не удалось прочитать изображение. Выберите файл ещё раз.");
    reader.readAsDataURL(f);
  }
  return (
    <div className="owner-page owner-editor">
      <Back />
      <PageHeading
        title="Редактор исследования"
        action={<Badge study={study} />}
      />
      {study.moderation_reason && (
        <div className="notice error" role="alert">
          {study.moderation_reason}
        </div>
      )}
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="plain-fieldset">
          <div className="form-layout">
            <div>
              <section className="panel" id="editor-question">
                <h2>Вопрос исследования</h2>
                <div className="field">
                  <label>
                    Название исследования
                    <input
                      maxLength={120}
                      value={d.title}
                      onChange={(e) => update({ title: e.target.value })}
                    />
                  </label>
                </div>
                <label>
                  Вопрос для участников
                  <textarea
                    maxLength={500}
                    value={d.question}
                    onChange={(e) => update({ question: e.target.value })}
                  />
                </label>
              </section>
              <section className="panel" id="editor-options">
                <h2>Варианты ответа</h2>
                {d.options.map((o, i) => (
                  <div className="option-editor" key={i}>
                    <div className="row spread">
                      <span className="option-label">ВАРИАНТ {letter(i)}</span>
                      <button
                        type="button"
                        className="option-remove"
                        onClick={() =>
                          update({
                            options: d.options.filter((_, j) => j !== i),
                          })
                        }
                      >
                        Удалить
                      </button>
                    </div>
                    <label className="sr-only" htmlFor={"option-" + i}>
                      Вариант {letter(i)}
                    </label>
                    <textarea
                      id={"option-" + i}
                      maxLength={500}
                      value={o.text}
                      onChange={(e) => option(i, { text: e.target.value })}
                    />
                    {o.image && (
                      <>
                        <img
                          className="option-preview"
                          src={o.image}
                          alt={"Вариант " + letter(i)}
                        />
                        <button
                          className="option-remove"
                          type="button"
                          onClick={() => option(i, { image: null })}
                        >
                          Убрать изображение
                        </button>
                      </>
                    )}
                    <label className="upload">
                      PNG или JPEG до 5 МБ
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        onChange={(e) => file(i, e.target.files?.[0])}
                      />
                    </label>
                  </div>
                ))}
                <button
                  className="button secondary wide"
                  disabled={d.options.length >= 5 || busy}
                  type="button"
                  onClick={() =>
                    update({
                      options: [
                        ...d.options,
                        { id: "", text: "", position: d.options.length },
                      ],
                    })
                  }
                >
                  <Icon name="plus" />
                  Добавить вариант
                </button>
                <p className="field-help">
                  Для публикации нужны 2–5 заполненных вариантов.
                </p>
              </section>
              <section className="panel" id="editor-audience">
                <h2>Аудитория и квота</h2>
                <div className="form-grid">
                  <label>
                    Страна
                    <input
                      value={d.country}
                      onChange={(e) => update({ country: e.target.value })}
                      placeholder="Россия"
                    />
                  </label>
                  <label>
                    Количество ответов
                    <input
                      type="number"
                      min={2}
                      max={500}
                      value={d.quota ?? ""}
                      placeholder="50 по умолчанию"
                      onChange={(e) =>
                        update({
                          quota:
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                  <label>
                    Возраст от
                    <input
                      type="number"
                      min={18}
                      max={120}
                      value={d.age_min ?? ""}
                      onChange={(e) =>
                        update({
                          age_min:
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                  <label>
                    Возраст до
                    <input
                      type="number"
                      min={18}
                      max={120}
                      value={d.age_max ?? ""}
                      onChange={(e) =>
                        update({
                          age_max:
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                </div>
                <p className="field-help">
                  Квота — число участников, отправивших и выбор, и прогноз. Сбор
                  завершится по квоте или через 24 часа.
                </p>
              </section>
              {error && (
                <div role="alert" className="notice error">
                  {error}
                </div>
              )}
              {confirming && (
                <section
                  className="panel confirm-panel"
                  aria-label="Проверка перед отправкой"
                >
                  <h2>Проверка перед отправкой</h2>
                  {ready ? (
                    <>
                      <strong>{d.title}</strong>
                      <p>{d.question}</p>
                      <OptionTiles options={d.options} />
                      <p>
                        {audience(d)} · Квота {d.quota || 50}
                      </p>
                      <p className="field-help">
                        После публикации варианты фиксируются.
                      </p>
                    </>
                  ) : (
                    <p role="alert">
                      Заполните отмеченные поля для публикации.
                    </p>
                  )}
                  <p className="notice">
                    Опросы о сексе и порнографии, наркотиках, алкоголе, табаке,
                    вейпах и денежных ставках в азартных играх запрещены. Это
                    правило распространяется и на профилактические опросы.
                  </p>
                  <ul className="editor-checks">
                    {checks.map((check) => (
                      <li key={check.label}>
                        <span
                          className={check.ready ? "positive" : "error-text"}
                        >
                          {check.ready ? "Готово" : "Заполнить"}
                        </span>
                        <button
                          type="button"
                          className="field-jump"
                          onClick={() =>
                            document
                              .getElementById(check.section)
                              ?.querySelector<HTMLElement>("input,textarea")
                              ?.focus()
                          }
                        >
                          {check.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <div className="form-actions">
                <button className="button secondary" value="save">
                  Сохранить черновик
                </button>
                {confirming && (
                  <button
                    className="button ghost"
                    type="button"
                    onClick={() => setConfirming(false)}
                  >
                    К редактированию
                  </button>
                )}
                <button
                  className="button"
                  value="publish"
                  disabled={confirming && !ready}
                >
                  {busy
                    ? "Сохраняем…"
                    : confirming
                      ? "Отправить на модерацию"
                      : "Проверить публикацию"}
                </button>
              </div>
            </div>
            <aside className="form-side">
              <div className="panel editor-preview">
                <h2>Предпросмотр участника</h2>
                <h3>{d.title || "Название исследования"}</h3>
                <p>{d.question || "Здесь появится ваш вопрос"}</p>
                <OptionTiles options={d.options} />
                <div className="preview-meta">
                  {audience(d)}
                  <br />
                  Квота {d.quota || 50}
                </div>
              </div>
            </aside>
          </div>
        </fieldset>
      </form>
    </div>
  );
}
export function OwnerStudy({
  study: s,
  refresh,
  flash,
}: {
  study: Study;
  refresh: () => void;
  flash: (m: string) => void;
}) {
  if (s.status === "closed")
    return <Report study={s} refresh={refresh} flash={flash} />;
  return (
    <div className="owner-page owner-study">
      <Heading study={s} />
      {s.status === "moderating" ? (
        <Empty title="Материалы в очереди модерации">
          <p>Статус обновится, когда проверка завершится.</p>
        </Empty>
      ) : (
        <>
          <section className="panel">
            <Stats
              items={[
                [
                  "Принято ответов",
                  `${s.count ?? 0} / ${s.quota ?? 50}`,
                  audience(s),
                ],
                [
                  "Завершение",
                  s.deadline ? date(s.deadline) : "—",
                  "по квоте или сроку",
                ],
              ]}
            />
            <div className="notice">Распределения появятся после закрытия.</div>
          </section>
          <OptionTiles options={s.options} />
        </>
      )}
    </div>
  );
}
function DistributionLine({
  label,
  item,
  prediction = false,
}: {
  label: string;
  item?: Count;
  prediction?: boolean;
}) {
  return (
    <div className={"distribution-line" + (prediction ? " forecast" : "")}>
      <span>{label}</span>
      <div className="distribution-track" aria-hidden="true">
        {item && <span style={{ width: item.percent + "%" }} />}
      </div>
      <strong>{item ? percent(item.percent) : "—"}</strong>
      <small>
        <span className="sr-only">Количество ответов </span>
        {item?.count ?? "—"}
      </small>
    </div>
  );
}

function Distributions({ study }: { study: Study }) {
  const leaders = (ids?: string[]) =>
    study.options
      .filter((option) => ids?.includes(option.id))
      .map((option) => letter(option.position))
      .join(", ") || "—";
  return (
    <section
      className="owner-distributions"
      aria-labelledby="distribution-title"
    >
      <h2 id="distribution-title">Распределение ответов</h2>
      <div className="distribution-scale" aria-hidden="true">
        <span></span>
        <div>
          <span>0%</span>
          <span>50%</span>
          <span>100%</span>
        </div>
        <span>Доля</span>
        <span>Кол-во</span>
      </div>
      {study.options.map((option) => (
        <div
          className="distribution-option"
          key={option.id}
          role="group"
          aria-labelledby={"distribution-" + option.id}
        >
          <h3 id={"distribution-" + option.id}>
            <span>{letter(option.position)}</span>
            {option.text || "Изображение"}
          </h3>
          {option.image && (
            <img
              className="distribution-image"
              src={option.image}
              alt={"Вариант " + letter(option.position)}
            />
          )}
          <DistributionLine
            label="Выбор"
            item={study.personal?.find((row) => row.id === option.id)}
          />
          <DistributionLine
            label="Прогноз"
            item={study.predictions?.find((row) => row.id === option.id)}
            prediction
          />
        </div>
      ))}
      <dl className="distribution-leaders">
        <div>
          <dt>
            {(study.personal_leaders?.length ?? 0) > 1
              ? "Ничья в личном выборе"
              : "Лидер личного выбора"}
          </dt>
          <dd>{leaders(study.personal_leaders)}</dd>
        </div>
        <div>
          <dt>
            {(study.prediction_leaders?.length ?? 0) > 1
              ? "Ничья в прогнозах"
              : "Лидер прогнозов"}
          </dt>
          <dd>{leaders(study.prediction_leaders)}</dd>
        </div>
      </dl>
    </section>
  );
}
function Report({
  study: s,
  refresh,
  flash,
}: {
  study: Study;
  refresh: () => void;
  flash: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [rate, setRate] = useState(!!s.comparison?.fact?.is_rate);
  const old = s.comparison?.fact;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const fact: Fact = {
      metric: String(data.get("metric")),
      unit: String(data.get("unit")),
      start_date: String(data.get("start")),
      end_date: String(data.get("end")),
      is_rate: rate,
      values: s.options.map((o) => ({
        option_id: o.id,
        value: Number(data.get("value-" + o.id)),
        denominator: rate ? Number(data.get("denominator-" + o.id)) : null,
      })),
    };
    setBusy(true);
    try {
      await api("/studies/" + s.id + "/fact", "POST", fact);
      flash("Факт сохранён. Сверка обновлена");
      refresh();
    } catch (e) {
      flash(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="owner-page owner-report">
      <Heading study={s} />
      {s.closure_reason === "moderation" && (
        <p className="notice">
          Исследование снято с публикации модерацией. Принятые ответы сохранены.
        </p>
      )}
      <Stats
        items={[
          [
            "Принято ответов",
            `${s.count ?? 0} / ${s.quota ?? 50}`,
            s.complete ? "Полная выборка" : "Неполная выборка",
          ],
          ["Сбор закрыт", s.closed_at ? date(s.closed_at) : "—", ""],
        ]}
      />
      {(s.count ?? 0) === 0 ? (
        <Empty title="Участники не прислали ответов">
          <p>Для распределений и сверки нужны принятые пары ответов.</p>
        </Empty>
      ) : (
        <Distributions study={s} />
      )}
      <section className="fact-summary">
        <h2>Сверка с фактом</h2>
        <p>{s.comparison?.label || "Нет данных для сверки"}</p>
        {old && (
          <small>
            {old.metric} · {old.unit} · {old.start_date} — {old.end_date}
          </small>
        )}
      </section>
      <form className="panel" onSubmit={submit} key={old?.version || 0}>
        <h2>
          {old
            ? "Обновить факт · версия " + old.version
            : "Добавить фактические данные"}
        </h2>
        <div className="fact-grid">
          <label>
            Метрика
            <input
              name="metric"
              required
              maxLength={120}
              defaultValue={old?.metric}
            />
          </label>
          <label>
            Единица измерения
            <input
              name="unit"
              required
              maxLength={40}
              defaultValue={old?.unit}
            />
          </label>
          <label>
            Начало периода
            <input
              type="date"
              name="start"
              required
              defaultValue={old?.start_date}
            />
          </label>
          <label>
            Конец периода
            <input
              type="date"
              name="end"
              required
              defaultValue={old?.end_date}
            />
          </label>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={rate}
            onChange={(e) => setRate(e.target.checked)}
          />
          Ставка или доля, например CTR. Укажу знаменатели.
        </label>
        {s.options.map((o, i) => {
          const v = old?.values.find((v) => v.option_id === o.id);
          return (
            <div className="fact-variant" key={o.id}>
              <p>
                {letter(i)} · {o.text || "Изображение"}
              </p>
              <div className="fact-grid">
                <label>
                  Значение
                  <input
                    name={"value-" + o.id}
                    type="number"
                    min={0}
                    step="any"
                    required
                    defaultValue={v?.value}
                  />
                </label>
                {rate && (
                  <label>
                    Знаменатель
                    <input
                      name={"denominator-" + o.id}
                      type="number"
                      min={0.00000001}
                      step="any"
                      required
                      defaultValue={v?.denominator ?? ""}
                    />
                  </label>
                )}
              </div>
            </div>
          );
        })}
        <div className="form-actions" style={{ marginTop: 20 }}>
          <button disabled={busy} className="button">
            Сохранить и сверить
          </button>
        </div>
      </form>
    </div>
  );
}
export function MetricsView({ data: m }: { data: Metrics }) {
  return (
    <div className="owner-page owner-metrics">
      <PageHeading title="Метрики исследований" />
      <Stats
        items={[
          [
            "Завершили ответы",
            percent(m.completion_percent),
            `${m.pairs} пар / ${m.starts} начал`,
          ],
          [
            "Совпадение с фактом",
            percent(m.agreement_percent),
            `${m.comparable} однозначных сверок`,
          ],
        ]}
      />
      <section className="panel">
        <h2>Сбор по исследованиям</h2>
        {!m.studies.length ? (
          <Empty title="Пока нет опубликованных исследований">
            <p>
              После публикации здесь появятся открытия, принятые пары и время до
              50-го ответа.
            </p>
          </Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Исследование</th>
                  <th>Начали</th>
                  <th>Ответили</th>
                  <th>До 50-го ответа</th>
                </tr>
              </thead>
              <tbody>
                {m.studies.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <a href={"#/study/" + s.id}>{s.title}</a>
                    </td>
                    <td>{s.starts}</td>
                    <td>
                      {s.pairs} / {s.quota}
                    </td>
                    <td>
                      {s.quota < 50
                        ? `Не применяется: квота ${s.quota}`
                        : s.t50_seconds === null
                          ? "50 ответов ещё не набраны"
                          : Math.ceil(s.t50_seconds / 60) + " мин"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel">
        <h2>Сверка с фактом</h2>
        <dl className="metric-breakdown">
          <div>
            <dt>Однозначные сверки</dt>
            <dd>{m.comparable}</dd>
          </div>
          <div>
            <dt>Ничьи</dt>
            <dd>{m.ties}</dd>
          </div>
          <div>
            <dt>Без факта или ответов</dt>
            <dd>{m.missing}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
export function RewardAdmin({
  data,
  refresh,
  flash,
}: {
  data: Rewards;
  refresh: () => void;
  flash: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [channel, setChannel] = useState("guaranteed");
  const [adding, setAdding] = useState(false);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      d = new FormData(form);
    setBusy(true);
    try {
      await api("/rewards", "POST", {
        title: d.get("title"),
        description: d.get("description"),
        channel,
        cost: Number(d.get("cost")),
        is_demo: d.has("demo"),
        codes: String(d.get("codes"))
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      form.reset();
      setAdding(false);
      setChannel("guaranteed");
      flash("Награда добавлена");
      refresh();
    } catch (e) {
      flash(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function codes(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try {
      await api("/rewards/" + id + "/codes", "POST", {
        codes: String(new FormData(form).get("codes"))
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      form.reset();
      flash("Коды добавлены");
      refresh();
    } catch (e) {
      flash(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="owner-page owner-rewards">
      <PageHeading
        title="Награды участникам"
        action={
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() => setAdding(!adding)}
          >
            <Icon name={adding ? "back" : "plus"} />
            {adding ? "К каталогу" : "Новая награда"}
          </button>
        }
      />
      {!adding && (
        <>
          <Stats
            items={[
              ["Награды", data.rewards.length, ""],
              [
                "Активные",
                data.rewards.filter((r) => r.active).length,
                "включая призы колеса",
              ],
              [
                "Запас кодов",
                data.rewards.reduce((total, r) => total + r.stock, 0),
                "доступно к выдаче",
              ],
            ]}
          />
          {!data.rewards.length && (
            <Empty title="Каталог пока пуст">
              <p>Добавьте награду, условия получения и первый набор кодов.</p>
            </Empty>
          )}
          {data.rewards.map((r) => (
            <section className="panel" key={r.id}>
              <div className="reward-inventory">
                <div>
                  <h2>{r.title}</h2>
                  <p>{r.description}</p>
                  <small>
                    {r.channel === "wheel"
                      ? "Приз колеса"
                      : r.cost + " баллов за обмен"}
                    {r.is_demo && " · Демокупон"}
                  </small>
                </div>
                <div className="reward-stock">
                  <strong>
                    Кодов в запасе <b>{r.stock}</b>
                  </strong>
                  <span>
                    {!r.active
                      ? "Приостановлена"
                      : r.stock
                        ? "Доступна"
                        : "Коды закончились"}
                  </span>
                </div>
              </div>
              <details className="inventory-controls">
                <summary>Управление наградой</summary>
                <form onSubmit={(e) => codes(e, r.id)}>
                  <label>
                    Дополнительные коды, каждый с новой строки
                    <textarea name="codes" required placeholder="CODE-001" />
                  </label>
                  <div className="row wrap" style={{ marginTop: 12 }}>
                    <button className="button secondary" disabled={busy}>
                      Добавить коды
                    </button>
                    <button
                      type="button"
                      className="button ghost"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await api("/rewards/" + r.id + "/status", "POST", {
                            active: !r.active,
                          });
                          refresh();
                        } catch (e) {
                          flash(errorText(e));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {r.active ? "Приостановить" : "Возобновить"}
                    </button>
                  </div>
                </form>
              </details>
            </section>
          ))}
        </>
      )}
      {adding && (
        <form className="panel" onSubmit={create}>
          <h2>Добавить награду</h2>
          <div className="form-grid">
            <label>
              Название
              <input name="title" maxLength={120} required />
            </label>
            <label>
              Тип
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
              >
                <option value="guaranteed">Гарантированная</option>
                <option value="wheel">Приз колеса</option>
              </select>
            </label>
            {channel === "wheel" ? (
              <div>
                <input type="hidden" name="cost" value={10} />
                <p className="field-help">
                  Одна попытка в колесе стоит {data.wheel.cost} балл.
                </p>
              </div>
            ) : (
              <label>
                Стоимость гарантированного обмена
                <input
                  name="cost"
                  type="number"
                  min={2}
                  max={1000000}
                  defaultValue={10}
                  required
                />
              </label>
            )}
          </div>
          <label className="field" style={{ marginTop: 20 }}>
            Описание и условия
            <textarea name="description" maxLength={1000} required />
          </label>
          <label>
            Коды наград, каждый с новой строки
            <textarea name="codes" required />
          </label>
          <label className="check-label">
            <input type="checkbox" name="demo" defaultChecked />
            Демонстрационные купоны без денежной стоимости
          </label>
          <p className="field-help">
            Для колеса активен один призовой сектор. Перед заменой приостановите
            прежнюю награду.
          </p>
          <button className="button" disabled={busy}>
            Добавить награду
          </button>
        </form>
      )}
    </div>
  );
}
