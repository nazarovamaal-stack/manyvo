"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, APIError } from "./api";
import type { History, Study, User } from "./types";
import {
  Back,
  Empty,
  Icon,
  PageHeading,
  date,
  errorText,
  letter,
  optionName,
} from "./ui";
import { points } from "./participant-points";
import "./participant.css";

export { Notifications, Devices } from "./participant-account";
export { ParticipantRewards } from "./participant-rewards";

export function ParticipantFeed({
  studies,
  user,
}: {
  studies: Study[];
  user: User;
}) {
  const [view, setView] = useState<"available" | "answered">("available");
  const [search, setSearch] = useState("");
  const available = studies.filter((s) => s.status === "open" && !s.my_answer);
  const answered = studies.filter((s) => s.my_answer);
  const list = view === "available" ? available : answered;
  const query = search.trim().toLocaleLowerCase("ru");
  const shown = list.filter((s) =>
    (s.title + " " + s.question).toLocaleLowerCase("ru").includes(query),
  );
  const featured = view === "available" ? shown[0] : undefined;
  const remaining = featured ? shown.slice(1) : shown;
  return (
    <div className="pt-journal">
      <PageHeading
        title="Исследования"
        action={
          <a href="#/history" className="pt-meta-link">
            Баланс · {points(user.balance)}
          </a>
        }
      />
      <div className="pt-index-controls">
        <div className="tabs" aria-label="Список исследований">
          <button
            className={"tab " + (view === "available" ? "active" : "")}
            aria-pressed={view === "available"}
            onClick={() => setView("available")}
          >
            Можно пройти <span>{available.length}</span>
          </button>
          <button
            className={"tab " + (view === "answered" ? "active" : "")}
            aria-pressed={view === "answered"}
            onClick={() => setView("answered")}
          >
            Мои ответы <span>{answered.length}</span>
          </button>
        </div>
        <input
          className="list-search"
          type="search"
          aria-label="Найти исследование"
          placeholder="Найти исследование"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {featured && (
        <article className="pt-cover">
          <div className="pt-lead">
            <div className="pt-card-meta">{featured.title}</div>
            <h2>{featured.question}</h2>
            <a className="button" href={"#/study/" + featured.id}>
              Участвовать <Icon name="arrow" />
            </a>
          </div>
          <div className="pt-cover-options">
            <h3>Варианты ответа</h3>
            <ol>
              {featured.options.map((o, index) => (
                <li key={o.id}>
                  <span>{letter(index)}</span>
                  <div>
                    {o.image && (
                      <img src={o.image} alt={"Вариант " + letter(index)} />
                    )}
                    {o.text || "Изображение"}
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="pt-cover-foot">
            <span>1 балл за участие · до +1 за прогноз</span>
            {featured.deadline && (
              <span>Сбор до {date(featured.deadline)}</span>
            )}
          </div>
        </article>
      )}
      {remaining.length > 0 && (
        <div className="pt-feed">
          {remaining.map((s) => (
            <article className="pt-entry" key={s.id}>
              <div>
                <div className="pt-card-meta">
                  {s.title}
                  {s.my_answer && (
                    <span>
                      {s.closure_reason === "moderation"
                        ? "Снято модерацией"
                        : s.status === "closed"
                          ? "Итог готов"
                          : "Ответ принят"}
                    </span>
                  )}
                </div>
                <h2>{s.question}</h2>
                {s.my_answer ? (
                  <small>Ответ от {date(s.my_answer.accepted_at)}</small>
                ) : (
                  s.deadline && <small>Сбор до {date(s.deadline)}</small>
                )}
              </div>
              <a className="text-link" href={"#/study/" + s.id}>
                {s.my_answer ? "Мой результат" : "Участвовать"}{" "}
                <Icon name="arrow" />
              </a>
            </article>
          ))}
        </div>
      )}
      {shown.length ? null : query ? (
        <Empty title="Исследований с таким названием не найдено">
          <button className="button secondary" onClick={() => setSearch("")}>
            Сбросить поиск
          </button>
        </Empty>
      ) : view === "available" ? (
        <Empty title="Пока нет доступных исследований">
          <p>Уведомления в расширении помогут узнать о следующем опросе.</p>
          <a className="button secondary" href="#/extension">
            Подключить расширение
          </a>
        </Empty>
      ) : (
        <Empty title="У вас пока нет ответов">
          <button
            className="button secondary"
            onClick={() => setView("available")}
          >
            К доступным исследованиям
          </button>
        </Empty>
      )}
    </div>
  );
}

function ParticipantResult({ study }: { study: Study }) {
  const answer = study.my_answer!;
  const closed = study.status === "closed";
  const withdrawn = closed && study.closure_reason === "moderation";
  const leaders = study.personal_leaders || [];
  const bonus = study.points?.bonus || 0;
  return (
    <div className="pt-journal">
      <Back />
      <PageHeading
        title={
          withdrawn
            ? "Исследование снято модерацией"
            : closed
              ? "Ваш результат готов"
              : "Спасибо за ваш выбор"
        }
      >
        {study.title}
      </PageHeading>
      <div className="pt-columns">
        <section className="panel pt-sheet">
          <h2>Принятые ответы</h2>
          <dl className="pt-details">
            <dt className="pt-personal">Ваш личный выбор</dt>
            <dd>{optionName(study, answer.personal_id)}</dd>
            <dt className="pt-prediction">Ваш прогноз</dt>
            <dd>{optionName(study, answer.prediction_id)}</dd>
            {closed && !withdrawn && (
              <>
                <dt>
                  {leaders.length > 1
                    ? "Лидеры разделили первое место"
                    : "Выбор большинства"}
                </dt>
                <dd>
                  {leaders.length
                    ? leaders.map((id) => optionName(study, id)).join(", ")
                    : "Нет ответов"}
                </dd>
              </>
            )}
          </dl>
          {closed && !withdrawn && study.complete === false && (
            <p className="notice">
              К сроку закрытия квота была заполнена частично.
            </p>
          )}
        </section>
        <section className="panel pt-margin-note">
          <h2>Баллы за исследование</h2>
          <div className="pt-line">
            <span>За участие</span>
            <strong>+{study.points?.base || 0}</strong>
          </div>
          <div className="pt-line">
            <span>За прогноз</span>
            <strong>
              {withdrawn && !bonus
                ? "Не начислен"
                : closed
                  ? "+" + bonus
                  : "Ожидает итога"}
            </strong>
          </div>
          {!withdrawn && (
            <p>
              {closed
                ? bonus
                  ? "Ваш прогноз совпал с одним из лидирующих вариантов."
                  : "Ваш прогноз не вошёл в число лидеров."
                : "Когда сбор завершится, итог появится здесь и в уведомлениях."}
            </p>
          )}
          <a className="text-link" href="#/history">
            Мои баллы <Icon name="arrow" />
          </a>
        </section>
      </div>
      <a className="button secondary" href="#/rewards">
        Выбрать награду
      </a>
    </div>
  );
}

export function ParticipantStudy({
  study,
  refresh,
  flash,
}: {
  study: Study;
  refresh: () => void;
  flash: (message: string) => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [personal, setPersonal] = useState("");
  const [prediction, setPrediction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Study | null>(null);
  const [closed, setClosed] = useState(false);
  const result = study.my_answer ? study : receipt;
  const legend = useRef<HTMLLegendElement>(null);
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current !== step) legend.current?.focus();
    lastStep.current = step;
  }, [step]);
  if (result?.my_answer) return <ParticipantResult study={result} />;
  if (study.status !== "open" || closed)
    return (
      <>
        <Back />
        <Empty
          title={
            study.closure_reason === "moderation"
              ? "Исследование снято модерацией"
              : "Сбор ответов завершён"
          }
        >
          <p>Доступные опросы можно найти в ленте исследований.</p>
          <a className="button secondary" href="#/">
            К исследованиям
          </a>
        </Empty>
      </>
    );
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !personal) return;
    if (step === 1) {
      setStep(2);
      return;
    }
    if (!prediction) return;
    setBusy(true);
    setError("");
    try {
      const accepted = await api<Study>(
        "/studies/" + study.id + "/answer",
        "POST",
        { personal_id: personal, prediction_id: prediction },
      );
      setReceipt(accepted);
      flash("Ответы приняты");
      refresh();
    } catch (e) {
      if (e instanceof APIError && e.status === 409) {
        setClosed(true);
        refresh();
      } else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="pt-journal">
      <Back />
      <PageHeading title={study.title}>{study.question}</PageHeading>
      <div className="pt-columns">
        <form
          className="panel pt-question"
          data-kind={step === 1 ? "personal" : "prediction"}
          onSubmit={submit}
        >
          <div className="pt-stage" aria-label={`Шаг ${step} из 2`}>
            <span className={step === 1 ? "current" : "done"}>
              1. Личный выбор
            </span>
            <span className={step === 2 ? "current" : ""}>2. Прогноз</span>
          </div>
          <fieldset key={step} disabled={busy}>
            <legend ref={legend} tabIndex={-1}>
              {step === 1
                ? "Что выбрали бы вы?"
                : "Какой вариант выберет большинство?"}
            </legend>
            {study.options.map((o, i) => (
              <label className="pt-choice" key={o.id}>
                <input
                  type="radio"
                  name={step === 1 ? "personal" : "prediction"}
                  value={o.id}
                  checked={(step === 1 ? personal : prediction) === o.id}
                  onChange={() =>
                    step === 1 ? setPersonal(o.id) : setPrediction(o.id)
                  }
                  required
                />
                <span className="pt-choice-letter">{letter(i)}</span>
                <span>
                  {o.text || "Изображение"}
                  {o.image && (
                    <img src={o.image} alt={"Вариант " + letter(i)} />
                  )}
                </span>
              </label>
            ))}
          </fieldset>
          {step === 2 && (
            <div className="pt-review" aria-live="polite">
              <div>
                <span>Ваш выбор</span>
                <strong>{optionName(study, personal)}</strong>
              </div>
              <div>
                <span>Прогноз</span>
                <strong>
                  {prediction
                    ? optionName(study, prediction)
                    : "Выберите вариант"}
                </strong>
              </div>
            </div>
          )}
          {error && (
            <p className="notice error" role="alert">
              {error} Ваши ответы сохранены в этой форме.
            </p>
          )}
          <div className="row spread wrap">
            {step === 2 && (
              <button
                className="button secondary"
                type="button"
                disabled={busy}
                onClick={() => setStep(1)}
              >
                Назад к выбору
              </button>
            )}
            <button
              className="button"
              disabled={busy || !personal || (step === 2 && !prediction)}
            >
              {step === 1
                ? "К прогнозу"
                : busy
                  ? "Отправляем…"
                  : "Отправить два ответа"}
              <Icon name="arrow" />
            </button>
          </div>
        </form>
        <aside className="panel pt-margin-note">
          <h2>За участие</h2>
          <div className="pt-line">
            <span>За пару ответов</span>
            <strong>+1</strong>
          </div>
          <div className="pt-line">
            <span>За верный прогноз</span>
            <strong>+1</strong>
          </div>
          <p>
            Ваш выбор и прогноз могут совпадать. Бонус начисляется после
            закрытия опроса.
          </p>
          {study.deadline && <small>Сбор до {date(study.deadline)}</small>}
        </aside>
      </div>
    </div>
  );
}

const operations: Record<string, string> = {
  base: "Участие",
  bonus: "Верный прогноз",
  spin: "Колесо призов",
  redeem: "Обмен на награду",
};

export function HistoryView({ user, rows }: { user: User; rows: History[] }) {
  const [filter, setFilter] = useState("Все");
  const shown = rows.filter(
    (r) =>
      filter === "Все" ||
      (filter === "Начисления" ? r.amount > 0 : r.amount < 0),
  );
  return (
    <div className="pt-journal">
      <PageHeading title="Мои баллы" />
      <div className="pt-balance">
        <div>
          <span>Доступно для наград</span>
          <strong>{points(user.balance)}</strong>
        </div>
        <a className="button secondary" href="#/rewards">
          Выбрать награду <Icon name="arrow" />
        </a>
      </div>
      <h2>История операций</h2>
      <div className="tabs pt-tabs">
        {["Все", "Начисления", "Списания"].map((x) => (
          <button
            key={x}
            className={"tab " + (x === filter ? "active" : "")}
            aria-pressed={x === filter}
            onClick={() => setFilter(x)}
          >
            {x}
          </button>
        ))}
      </div>
      {shown.length ? (
        <ul className="panel pt-ledger">
          {shown.map((r, i) => (
            <li key={i}>
              <div>
                <small>
                  {operations[r.kind] || r.kind} · {date(r.created_at)}
                </small>
                <strong>
                  {r.study_id ? (
                    <a href={"#/study/" + r.study_id}>{r.title}</a>
                  ) : (
                    r.title
                  )}
                </strong>
              </div>
              <b className={r.amount > 0 ? "positive" : ""}>
                {r.amount > 0 ? "+" : ""}
                {r.amount}
              </b>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title={
            filter === "Все"
              ? "Операций пока нет"
              : filter === "Начисления"
                ? "Начислений пока нет"
                : "Списаний пока нет"
          }
        >
          <a
            className="text-link"
            href={filter === "Списания" ? "#/rewards" : "#/"}
          >
            {filter === "Списания" ? "К наградам" : "К исследованиям"}{" "}
            <Icon name="arrow" />
          </a>
        </Empty>
      )}
    </div>
  );
}
