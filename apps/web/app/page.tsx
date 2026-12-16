"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { api, APIError, setCSRF } from "./api";
import type {
  User,
  Study,
  Config,
  Notice,
  Rewards,
  Device,
  History,
  Metrics,
} from "./types";
import { Brand, Icon, Empty, Back, errorText } from "./ui";
import {
  OwnerStudyList,
  Editor,
  OwnerStudy,
  MetricsView,
  RewardAdmin,
} from "./owner";
import {
  ParticipantFeed,
  ParticipantStudy,
  HistoryView,
  Notifications,
  Devices,
  ParticipantRewards,
} from "./participant";

export default function Manyvo() {
  const [user, setUser] = useState<User | null>(null),
    [config, setConfig] = useState<Config | null>(null),
    [loading, setLoading] = useState(true),
    [route, setRoute] = useState("/"),
    [revision, setRevision] = useState(0),
    [notices, setNotices] = useState<Notice[]>([]),
    [toast, setToast] = useState("");
  const flash = useCallback((message: string) => setToast(message), []);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    const listener = () => setRoute((location.hash || "#/").slice(1));
    listener();
    window.addEventListener("hashchange", listener);
    api<Config>("/config")
      .then(setConfig)
      .catch((e) => flash(errorText(e)));
    api<User>("/me")
      .then((u) => {
        setUser(u);
        setCSRF(u.csrf || "");
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    return () => window.removeEventListener("hashchange", listener);
  }, [flash]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!user) return;
    let live = true;
    const load = async () => {
      try {
        const [u, n] = await Promise.all([
          api<User>("/me"),
          api<{ notifications: Notice[] }>("/notifications"),
        ]);
        if (live) {
          setUser(u);
          setCSRF(u.csrf || "");
          setNotices(n.notifications);
        }
      } catch (e) {
        if (e instanceof APIError && e.status === 401) {
          setUser(null);
          setNotices([]);
          setCSRF("");
        }
      }
    };
    load();
    const timer = setInterval(load, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [user?.id, revision]);
  async function logout() {
    try {
      await api("/logout", "POST", {});
      setUser(null);
      setNotices([]);
      setCSRF("");
      location.hash = "/";
    } catch (e) {
      flash(errorText(e));
    }
  }
  if (loading)
    return (
      <main className="boot">
        <Brand />
        <p>Загружаем Manyvo…</p>
      </main>
    );
  if (!user)
    return (
      <Login
        config={config}
        onLogin={(u) => {
          setUser(u);
          setCSRF(u.csrf || "");
          refresh();
        }}
      />
    );
  const owner = user.role === "owner",
    unread = notices.filter((n) => !n.read_at).length;
  const links = owner
    ? [
        ["/", "Мои исследования"],
        ["/metrics", "Метрики"],
        ["/rewards", "Награды участникам"],
      ]
    : [
        ["/", "Исследования"],
        ["/history", "Мои баллы"],
        ["/rewards", "Награды"],
        ["/notifications", "Уведомления"],
        ["/extension", "Расширение"],
      ];
  const activeSection =
    route.startsWith("/study/") || route === "/new" ? "/" : route;
  return (
    <>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        К содержанию
      </a>
      <div className="shell">
        <header className="masthead">
          <div className="masthead-line">
            <Brand />
            <span className="masthead-role">
              {owner ? "Кабинет заказчика" : "Кабинет участника"}
            </span>
            <div className="masthead-account">
              <span>{user.name}</span>
              <button
                className="icon-button"
                onClick={logout}
                aria-label="Выйти"
                title="Выйти"
              >
                <Icon name="logout" />
              </button>
            </div>
          </div>
          <div className="section-bar">
            <nav className="nav" aria-label="Навигация">
              {links.map(([path, label]) => (
                <a
                  key={path}
                  href={"#" + path}
                  aria-current={activeSection === path ? "page" : undefined}
                >
                  {label}
                  {path === "/notifications" && unread > 0 && (
                    <span
                      className="nav-count"
                      aria-label={"Непрочитанных: " + unread}
                    >
                      {unread}
                    </span>
                  )}
                </a>
              ))}
            </nav>
            {config?.demo && (
              <span className="mode-note">Деморежим модерации</span>
            )}
          </div>
        </header>
        <main className="workspace-main" id="main" tabIndex={-1}>
          <Content
            key={route}
            route={route}
            user={user}
            revision={revision}
            refresh={refresh}
            flash={flash}
          />
        </main>
      </div>
      {toast && (
        <div className="toast show" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
function Login({
  config,
  onLogin,
}: {
  config: Config | null;
  onLogin: (u: User) => void;
}) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [register, setRegister] = useState(false),
    [name, setName] = useState(""),
    [role, setRole] = useState("participant"),
    [age, setAge] = useState(18),
    [country, setCountry] = useState("Россия");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const s = await api<{ csrf: string }>(
        register ? "/register" : "/login",
        "POST",
        register
          ? { email, password, name, role, age, country }
          : { email, password },
      );
      setCSRF(s.csrf);
      onLogin(await api<User>("/me"));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <header className="masthead-line login-masthead">
        <Brand />
        <span className="masthead-role">Исследования предпочтений</span>
      </header>
      <div className="login-columns">
        <section className="login-box" aria-labelledby="login-heading">
          <h1 id="login-heading">{register ? "Создать аккаунт" : "Вход"}</h1>
          <form onSubmit={submit}>
            {register && (
              <>
                <div className="field">
                  <label>
                    Имя
                    <input
                      value={name}
                      maxLength={80}
                      onChange={(e) => setName(e.target.value)}
                      required
                      autoComplete="name"
                    />
                  </label>
                </div>
                <div className="field">
                  <label>
                    Роль
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                    >
                      <option value="participant">Участник исследований</option>
                      <option value="owner">Заказчик исследований</option>
                    </select>
                  </label>
                </div>
                <div className="form-grid field">
                  <label>
                    Возраст
                    <input
                      type="number"
                      min={18}
                      max={120}
                      value={age}
                      onChange={(e) => setAge(Number(e.target.value))}
                      required
                    />
                  </label>
                  <label>
                    Страна
                    <input
                      value={country}
                      maxLength={80}
                      onChange={(e) => setCountry(e.target.value)}
                      required
                    />
                  </label>
                </div>
              </>
            )}
            <div className="field">
              <label>
                Электронная почта
                <input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </label>
            </div>
            <div className="field">
              <label>
                Пароль
                <input
                  type="password"
                  autoComplete={register ? "new-password" : "current-password"}
                  minLength={register ? 10 : undefined}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </label>
            </div>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button className="button wide" disabled={busy}>
              {busy
                ? "Подождите…"
                : register
                  ? "Создать аккаунт"
                  : "Войти в Manyvo"}
              <Icon name="arrow" />
            </button>
          </form>
          <button
            className="button ghost wide"
            type="button"
            onClick={() => {
              setRegister(!register);
              setError("");
            }}
          >
            {register
              ? "Уже есть аккаунт? Войти"
              : "Нет аккаунта? Зарегистрироваться"}
          </button>
          {!!config?.demo_accounts?.length && !register && (
            <details className="demo-divider">
              <summary>Демоаккаунты</summary>
              <p>
                Пароль для демовхода — <strong>manyvo-demo</strong>
              </p>
              <div className="demo-accounts">
                {config.demo_accounts.map((a) => (
                  <button
                    key={a.email}
                    className="demo-account"
                    onClick={() => {
                      setEmail(a.email);
                      setPassword("manyvo-demo");
                    }}
                  >
                    {a.name} · {a.role === "owner" ? "заказчик" : "участник"}
                  </button>
                ))}
              </div>
            </details>
          )}
        </section>
        <ExampleStudy />
      </div>
    </main>
  );
}
// This example reproduces the five synthetic answers in backend/internal/platform/seed.go.
const coffeeResults = [
  {
    text: "Хороший день начинается с хорошего кофе.",
    personal: 2,
    prediction: 1,
  },
  { text: "Ваш любимый кофе. На минуту ближе.", personal: 2, prediction: 3 },
  { text: "Пять минут для себя.", personal: 1, prediction: 1 },
];

function ExampleStudy() {
  const [series, setSeries] = useState<"personal" | "prediction">("personal");
  return (
    <section className="example-study" aria-labelledby="example-question">
      <div className="example-caption">
        <span>Из демоисследования</span>
        <span>5 ответов</span>
      </div>
      <h2 id="example-question">
        Какое сообщение убедит зайти за кофе по дороге на работу?
      </h2>
      <div
        className="example-switch"
        role="group"
        aria-label="Что показывать в примере"
      >
        <button
          type="button"
          aria-pressed={series === "personal"}
          onClick={() => setSeries("personal")}
        >
          Личный выбор
        </button>
        <button
          type="button"
          aria-pressed={series === "prediction"}
          onClick={() => setSeries("prediction")}
        >
          Прогноз большинства
        </button>
      </div>
      <ol className="example-results" data-series={series} aria-live="polite">
        {coffeeResults.map((item) => (
          <li key={item.text}>
            <span>{item.text}</span>
            <b>{item[series] * 20}%</b>
            <div className="example-track" aria-hidden="true">
              <i style={{ width: item[series] * 20 + "%" }} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

type Common = {
  user: User;
  revision: number;
  refresh: () => void;
  flash: (m: string) => void;
};
function Content(props: Common & { route: string }) {
  const { route, user, revision, refresh, flash } = props;
  const [data, setData] = useState<unknown>(null),
    [error, setError] = useState("");
  const allowed =
    route === "/" ||
    route === "/rewards" ||
    /^\/study\/[a-zA-Z0-9_-]+$/.test(route) ||
    (user.role === "owner"
      ? ["/new", "/metrics"]
      : ["/history", "/notifications", "/extension"]
    ).includes(route);
  const creation = useRef<Promise<Study> | null>(null);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setError("");
    const load = async () => {
      try {
        let result: unknown;
        if (route === "/new") {
          if (!creation.current)
            creation.current = api<Study>("/studies", "POST", {}).catch(
              (error) => {
                creation.current = null;
                throw error;
              },
            );
          result = await creation.current;
          if (active) location.hash = "/study/" + (result as Study).id;
          return;
        }
        const endpoint =
          route === "/"
            ? "/studies"
            : route.startsWith("/study/")
              ? "/studies/" + route.slice(7)
              : route === "/extension"
                ? "/devices"
                : route === "/rewards"
                  ? "/rewards"
                  : route;
        result = await api(endpoint);
        if (active) setData(result);
      } catch (e) {
        if (active) setError(errorText(e));
      }
    };
    load();
    let timer: ReturnType<typeof setInterval> | undefined;
    if (route === "/" || route.startsWith("/study/"))
      timer = setInterval(async () => {
        if (document.hidden) return;
        try {
          const endpoint =
            route === "/" ? "/studies" : "/studies/" + route.slice(7);
          const result = await api<Study | { studies: Study[] }>(endpoint);
          if (active)
            setData((old: unknown) => {
              if (route !== "/" && (old as Study)?.status === "draft")
                return old;
              return result;
            });
        } catch {}
      }, 4000);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [allowed, route, revision]);
  if (!allowed)
    return (
      <>
        <Back />
        <Empty title="Страница не найдена" />
      </>
    );
  if (error)
    return (
      <>
        <Back />
        <Empty title="Не удалось открыть страницу">
          <p>{error}</p>
          <button className="button" onClick={refresh}>
            Повторить
          </button>
        </Empty>
      </>
    );
  if (!data)
    return (
      <div className="route-loading" role="status">
        <p>Загружаем…</p>
      </div>
    );
  if (route === "/")
    return user.role === "owner" ? (
      <OwnerStudyList studies={(data as { studies: Study[] }).studies} />
    ) : (
      <ParticipantFeed
        studies={(data as { studies: Study[] }).studies}
        user={user}
      />
    );
  if (route.startsWith("/study/")) {
    const study = data as Study;
    if (user.role === "owner" && study.status === "draft")
      return (
        <Editor
          key={study.id + study.version}
          study={study}
          refresh={refresh}
          flash={flash}
        />
      );
    if (user.role === "owner")
      return <OwnerStudy study={study} refresh={refresh} flash={flash} />;
    return <ParticipantStudy study={study} refresh={refresh} flash={flash} />;
  }
  if (route === "/history")
    return (
      <HistoryView
        user={user}
        rows={(data as { history: History[] }).history}
      />
    );
  if (route === "/metrics") return <MetricsView data={data as Metrics} />;
  if (route === "/notifications")
    return (
      <Notifications
        notices={(data as { notifications: Notice[] }).notifications}
        refresh={refresh}
        flash={flash}
      />
    );
  if (route === "/extension")
    return (
      <Devices
        devices={(data as { devices: Device[] }).devices}
        refresh={refresh}
        flash={flash}
      />
    );
  if (route === "/rewards")
    return user.role === "owner" ? (
      <RewardAdmin data={data as Rewards} refresh={refresh} flash={flash} />
    ) : (
      <ParticipantRewards data={data as Rewards} {...props} />
    );
  return <Empty title="Страница не найдена" />;
}
