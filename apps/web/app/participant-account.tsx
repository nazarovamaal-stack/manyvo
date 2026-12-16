"use client";
import { useState } from "react";
import { api } from "./api";
import type { Device, Notice } from "./types";
import { Empty, Icon, PageHeading, date, errorText } from "./ui";

type Actions = { refresh: () => void; flash: (message: string) => void };

export function Notifications({
  notices,
  refresh,
  flash,
}: Actions & { notices: Notice[] }) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const unread = notices.filter((n) => !n.read_at);
  const shown = unreadOnly ? unread : notices;
  async function mark(items: Notice[]) {
    setBusy(true);
    try {
      await api("/notifications/read", "POST", { ids: items.map((n) => n.id) });
      refresh();
    } catch (e) {
      flash(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="pt-journal">
      <PageHeading
        title="Уведомления"
        action={
          <button
            className="button secondary"
            disabled={busy || !unread.length}
            onClick={() => mark(unread)}
          >
            Отметить прочитанными
          </button>
        }
      />
      <div className="tabs pt-tabs" aria-label="Показать уведомления">
        <button
          className={"tab " + (!unreadOnly ? "active" : "")}
          aria-pressed={!unreadOnly}
          onClick={() => setUnreadOnly(false)}
        >
          Все
        </button>
        <button
          className={"tab " + (unreadOnly ? "active" : "")}
          aria-pressed={unreadOnly}
          onClick={() => setUnreadOnly(true)}
        >
          Непрочитанные · {unread.length}
        </button>
      </div>
      {shown.length ? (
        <ul className="pt-notices">
          {shown.map((n) => (
            <li
              className={"panel pt-notice" + (n.read_at ? "" : " pt-unread")}
              key={n.id}
            >
              <div className="pt-card-meta">
                {!n.read_at ? "Новое" : "Прочитано"}{" "}
                <span>{date(n.created_at)}</span>
              </div>
              <h2>{n.title}</h2>
              <p>{n.body}</p>
              <div className="row wrap">
                {n.study_id && (
                  <a className="text-link" href={"#/study/" + n.study_id}>
                    К исследованию <Icon name="arrow" />
                  </a>
                )}
                {n.kind === "reward" && (
                  <a className="text-link" href="#/rewards">
                    К наградам <Icon name="arrow" />
                  </a>
                )}
                {!n.read_at && (
                  <button
                    className="button ghost"
                    disabled={busy}
                    onClick={() => mark([n])}
                  >
                    Прочитано
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title={
            unreadOnly
              ? "Непрочитанных уведомлений нет"
              : "Уведомлений пока нет"
          }
        >
          {unreadOnly ? (
            <button
              className="button secondary"
              onClick={() => setUnreadOnly(false)}
            >
              Показать все
            </button>
          ) : (
            <a className="button secondary" href="#/extension">
              Подключить уведомления браузера
            </a>
          )}
        </Empty>
      )}
    </div>
  );
}

export function Devices({
  devices,
  refresh,
  flash,
}: Actions & { devices: Device[] }) {
  const [connection, setConnection] = useState<{
    id: string;
    token: string;
    expires_at: number;
  } | null>(null);
  const [pending, setPending] = useState("");
  const [confirm, setConfirm] = useState("");
  async function create() {
    setPending("create");
    try {
      const result = await api<{
        id: string;
        token: string;
        expires_at: number;
      }>("/devices", "POST", { name: "Мой Яндекс Браузер" });
      setConnection(result);
      refresh();
    } catch (e) {
      flash(errorText(e));
    } finally {
      setPending("");
    }
  }
  async function revoke(id: string) {
    setPending(id);
    try {
      await api("/devices/" + id, "POST", {});
      if (connection?.id === id) setConnection(null);
      setConfirm("");
      flash("Доступ устройства отозван");
      refresh();
    } catch (e) {
      flash(errorText(e));
    } finally {
      setPending("");
    }
  }
  async function test() {
    setPending("test");
    try {
      await api("/notifications/test", "POST", {});
      flash("Тестовое уведомление создано. Проверьте Яндекс Браузер.");
      refresh();
    } catch (e) {
      flash(errorText(e));
    } finally {
      setPending("");
    }
  }
  async function copy() {
    if (!connection) return;
    try {
      await navigator.clipboard.writeText(connection.token);
      flash("Код скопирован");
    } catch {
      flash("Выделите и скопируйте код вручную");
    }
  }
  return (
    <div className="pt-journal">
      <PageHeading title="Расширение Manyvo">
        Подключите Яндекс Браузер к своему аккаунту, чтобы получать новые опросы
        и итоги.
      </PageHeading>
      <div className="pt-columns">
        <section className="panel">
          <h2>Подключить новый браузер</h2>
          <ol className="pt-instructions">
            <li>
              <strong>Установите расширение</strong>
              <p>
                Распакуйте <code>artifacts/manyvo-yandex.zip</code>. В Яндекс
                Браузере откройте <code>chrome://extensions/</code>, включите
                «Режим разработчика» и нажмите «Загрузить распакованное
                расширение». Выберите папку с <code>manifest.json</code>. Для
                сборки из исходников это <code>extension/dist</code>.
              </p>
            </li>
            <li>
              <strong>Свяжите аккаунт</strong>
              <p>
                В настройках Manyvo укажите адрес{" "}
                <code>
                  {typeof window !== "undefined" ? window.location.origin : ""}
                </code>
                . Вставьте код подключения и сохраните настройки.
              </p>
              <button className="button" disabled={!!pending} onClick={create}>
                {pending === "create"
                  ? "Создаём код…"
                  : "Создать код подключения"}
              </button>
              {connection && (
                <div className="connection-token" role="status">
                  <label>
                    Код подключения расширения
                    <input
                      readOnly
                      value={connection.token}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <p className="field-help">
                    Код виден до ухода с этой страницы и действует до{" "}
                    {date(connection.expires_at)}. Вставляйте его только в
                    настройки Manyvo.
                  </p>
                  <button className="button secondary" onClick={copy}>
                    Скопировать
                  </button>
                </div>
              )}
            </li>
            <li>
              <strong>Проверьте уведомления</strong>
              <p>
                Разрешите уведомления в браузере и настройках ОС. Сообщение
                появится при следующей проверке расширения.
              </p>
              <button
                className="button secondary"
                disabled={!!pending}
                onClick={test}
              >
                Проверить уведомление
              </button>
            </li>
          </ol>
        </section>
        <section className="panel">
          <h2>Мои устройства</h2>
          {devices.length ? (
            <ul className="pt-devices">
              {devices.map((d) => {
                const active =
                  !d.revoked_at && d.expires_at > Date.now() / 1000;
                const state = d.revoked_at
                  ? "Доступ отозван"
                  : !active
                    ? "Срок кода истёк"
                    : d.last_seen
                      ? "Подключено"
                      : "Ожидает подключения";
                return (
                  <li key={d.id}>
                    <span className="pill">{state}</span>
                    <h3>{d.name}</h3>
                    <p className="small muted">
                      {d.last_seen
                        ? "Последняя связь " + date(d.last_seen)
                        : "Код создан " + date(d.created_at)}
                      {active && " · доступ до " + date(d.expires_at)}
                    </p>
                    {active &&
                      (confirm === d.id ? (
                        <div>
                          <p>
                            Отключить устройство от аккаунта? Для повторного
                            подключения понадобится новый код.
                          </p>
                          <div className="row wrap">
                            <button
                              className="button"
                              disabled={!!pending}
                              onClick={() => revoke(d.id)}
                            >
                              Отозвать доступ
                            </button>
                            <button
                              className="button secondary"
                              disabled={!!pending}
                              onClick={() => setConfirm("")}
                            >
                              Отмена
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          className="button secondary"
                          disabled={!!pending}
                          onClick={() => setConfirm(d.id)}
                        >
                          Отключить
                        </button>
                      ))}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="small muted">
              Список пуст. После создания кода здесь появится устройство и
              статус его подключения.
            </p>
          )}
          <button
            className="button ghost"
            disabled={!!pending}
            onClick={refresh}
          >
            Обновить статус
          </button>
        </section>
      </div>
    </div>
  );
}
