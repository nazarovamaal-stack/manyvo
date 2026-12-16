"use client";
import { useEffect, useRef, useState } from "react";
import { points } from "./participant-points";
import { api, APIError } from "./api";
import type { Claim, Reward, Rewards, SpendResult, User } from "./types";
import { Empty, Icon, PageHeading, date, errorText } from "./ui";

function Coupon({ claim }: { claim: Claim }) {
  return (
    <article className="panel pt-coupon">
      <div className="pt-card-meta">
        {claim.is_demo ? "Демокупон" : "Купон"}
        <span>{date(claim.created_at)}</span>
      </div>
      <h3>{claim.title}</h3>
      <p>{claim.description}</p>
      <code className="coupon-code">{claim.code}</code>
    </article>
  );
}

export function ParticipantRewards({
  data,
  user,
  revision,
  refresh,
  flash,
}: {
  data: Rewards;
  user: User;
  revision: number;
  refresh: () => void;
  flash: (message: string) => void;
}) {
  const [tab, setTab] = useState("wheel");
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [claimsError, setClaimsError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState<SpendResult | null>(null);
  const [problem, setProblem] = useState("");
  const [retry, setRetry] = useState<{ path: string; key: string } | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    setClaimsError("");
    api<{ claims: Claim[] }>("/rewards/claims")
      .then((v) => {
        if (active) setClaims(v.claims);
      })
      .catch((e) => {
        if (active) setClaimsError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [revision, user.id]);

  async function spend(path: string) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setProblem("");
    setResult(null);
    const storageKey = "manyvo:" + user.id + ":" + path;
    let key = retry?.path === path ? retry.key : "";
    try {
      key ||= sessionStorage.getItem(storageKey) || crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
      const operation = await api<SpendResult>(path, "POST", {
        request_key: key,
      });
      sessionStorage.removeItem(storageKey);
      setRetry(null);
      if (operation.kind === "spin") {
        setRotation(
          (old) =>
            (Math.floor(old / 360) + 4) * 360 - (operation.sector * 90 + 45),
        );
      }
      setResult(operation);
      flash(operation.won ? "Награда получена" : "В этот раз без приза");
      refresh();
    } catch (e) {
      if (e instanceof APIError && e.status < 500) {
        sessionStorage.removeItem(storageKey);
        setRetry(null);
        refresh();
      } else if (key) setRetry({ path, key });
      setProblem(errorText(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const catalog = data.rewards.filter(
    (r) => r.channel === "guaranteed" && r.active,
  );
  function rewardPath(reward: Reward) {
    return "/rewards/" + reward.id + "/redeem";
  }
  return (
    <div className="pt-journal">
      <PageHeading
        title="Награды за ваше мнение"
        action={
          <a className="button secondary" href="#/history">
            Баланс: {points(data.balance)} <Icon name="wallet" />
          </a>
        }
      />
      <div className="tabs pt-tabs" aria-label="Разделы наград">
        {[
          ["wheel", "Колесо призов"],
          ["guaranteed", "Гарантированные"],
          ["mine", "Мои награды"],
        ].map(([id, title]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            className={"tab " + (tab === id ? "active" : "")}
            onClick={() => setTab(id)}
          >
            {title}
          </button>
        ))}
      </div>
      {problem && (
        <div className="notice error" role="alert">
          {problem}
          {retry && (
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => spend(retry.path)}
            >
              Повторить запрос
            </button>
          )}
        </div>
      )}
      {tab === "wheel" && (
        <section className="panel wheel-layout pt-wheel">
          <div className="wheel-wrap" aria-hidden="true">
            <span className="wheel-pointer" />
            <div
              className="prize-wheel"
              style={{ transform: `rotate(${rotation}deg)` }}
            >
              {data.wheel.sectors.map((sector, i) => (
                <span
                  className={
                    "wheel-label " + ["one", "two", "three", "four"][i]
                  }
                  key={i}
                >
                  {sector.label}
                </span>
              ))}
            </div>
            <div className="wheel-center" />
          </div>
          <div>
            <h2>{data.wheel.prize?.title || "Колесо призов"}</h2>
            <p>
              Одна прокрутка стоит {points(data.wheel.cost)}. Приз выпадает в
              одном из четырёх равновероятных секторов.
            </p>
            {data.wheel.prize?.is_demo && (
              <p className="small muted">
                Демонстрационный купон без денежной стоимости.
              </p>
            )}
            <button
              className="button"
              disabled={
                busy ||
                !!retry ||
                !data.wheel.available ||
                data.balance < data.wheel.cost
              }
              onClick={() => spend("/rewards/spin")}
            >
              {busy ? "Обрабатываем…" : "Крутить за " + points(data.wheel.cost)}
            </button>
            {!data.wheel.available ? (
              <p className="field-help">
                Призовые коды закончились. Колесо временно недоступно.
              </p>
            ) : (
              data.balance < data.wheel.cost && (
                <p className="field-help">
                  Для прокрутки нужны баллы. <a href="#/">К исследованиям</a>
                </p>
              )
            )}
          </div>
        </section>
      )}
      {tab === "guaranteed" &&
        (catalog.length ? (
          <div className="pt-feed">
            {catalog.map((r) => (
              <article className="panel pt-study-card" key={r.id}>
                <div className="pt-card-meta">
                  {r.is_demo ? "Демокупон" : "Купон"}
                  <span>В наличии · {r.stock}</span>
                </div>
                <h2>{r.title}</h2>
                <p>{r.description}</p>
                <div className="pt-card-foot">
                  <strong>{points(r.cost)}</strong>
                  <button
                    className="button"
                    disabled={
                      busy || !!retry || !r.stock || data.balance < r.cost
                    }
                    onClick={() => spend(rewardPath(r))}
                  >
                    {r.stock === 0
                      ? "Коды закончились"
                      : data.balance < r.cost
                        ? "Не хватает баллов: " + (r.cost - data.balance)
                        : "Получить награду"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty title="Гарантированных наград пока нет" />
        ))}
      {tab === "mine" &&
        (claimsError ? (
          <div className="notice error" role="alert">
            {claimsError}{" "}
            <button className="button secondary" onClick={refresh}>
              Повторить
            </button>
          </div>
        ) : claims === null ? (
          <p role="status">Загружаем купоны…</p>
        ) : claims.length ? (
          <div className="pt-feed">
            {claims.map((c) => (
              <Coupon claim={c} key={c.id} />
            ))}
          </div>
        ) : (
          <Empty title="Ваши награды будут здесь">
            <button
              className="button secondary"
              onClick={() => setTab("guaranteed")}
            >
              Открыть каталог
            </button>
          </Empty>
        ))}
      {result && tab !== "mine" && (
        <section className="panel pt-transaction" role="status">
          <h2>{result.won ? "Награда получена" : "В этот раз без приза"}</h2>
          <p>
            Списано баллов: {result.cost}. Остаток после операции:{" "}
            {result.balance}.
          </p>
          {result.claim && <Coupon claim={result.claim} />}
          {result.claim && (
            <button className="button secondary" onClick={() => setTab("mine")}>
              К моим наградам
            </button>
          )}
        </section>
      )}
    </div>
  );
}
