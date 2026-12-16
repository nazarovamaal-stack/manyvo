import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Editor, OwnerStudy, OwnerStudyList, RewardAdmin } from "./owner";
import { api } from "./api";
import type { Study } from "./types";

vi.mock("./api", () => ({ api: vi.fn() }));

const draft: Study = {
  id: "draft",
  title: "Тема исследования",
  question: "Какую упаковку купить?",
  status: "draft",
  version: 3,
  country: "Россия",
  age_min: 18,
  age_max: 65,
  quota: null,
  created_at: 1700000000,
  my_answer: null,
  options: [
    { id: "a", position: 0, text: "Синяя" },
    { id: "b", position: 1, text: "Жёлтая" },
  ],
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test("owner can filter moderation and reset an empty search", () => {
  render(
    <OwnerStudyList
      studies={[
        draft,
        { ...draft, id: "queue", title: "В очереди", status: "moderating" },
      ]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "На модерации" }));
  expect(screen.queryByRole("heading", { name: draft.title })).toBeNull();
  expect(
    screen.getByRole("link", { name: "В очереди" }).getAttribute("href"),
  ).toBe("#/study/queue");
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "Отсутствует" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Сбросить фильтры" }));
  expect(screen.getByRole("heading", { name: draft.title })).toBeTruthy();
});

test("incomplete draft is saveable; publication waits for all required fields", async () => {
  const incomplete = { ...draft, age_max: null, question: "" };
  vi.mocked(api).mockResolvedValue({ ...incomplete, version: 4 });
  const refresh = vi.fn();
  render(<Editor study={incomplete} refresh={refresh} flash={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Проверить публикацию" }));
  expect(
    (
      screen.getByRole("button", {
        name: "Отправить на модерацию",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(api).not.toHaveBeenCalled();
  expect(
    screen.getByText(/правило распространяется и на профилактические опросы/),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Сохранить черновик" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(api).toHaveBeenCalledTimes(1);
});

test("preview reflects edits and a failed publication can retry with the saved version", async () => {
  const changed = { ...draft, title: "Новая тема" };
  vi.mocked(api)
    .mockResolvedValueOnce({ ...changed, version: 4 })
    .mockRejectedValueOnce(new Error("Временно недоступно"))
    .mockResolvedValueOnce({ ...changed, version: 5 })
    .mockResolvedValueOnce({ ...changed, status: "moderating", version: 6 });
  const refresh = vi.fn();
  render(<Editor study={draft} refresh={refresh} flash={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Название исследования"), {
    target: { value: changed.title },
  });
  expect(
    within(screen.getByRole("complementary")).getByRole("heading", {
      name: changed.title,
    }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Проверить публикацию" }));
  expect(api).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "Отправить на модерацию" }),
  );
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Временно недоступно",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Отправить на модерацию" }),
  );
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(vi.mocked(api).mock.calls[2]).toMatchObject([
    "/studies/draft",
    "PUT",
    { title: changed.title, version: 4 },
  ]);
  expect(vi.mocked(api).mock.calls[3]).toEqual([
    "/studies/draft/publish",
    "POST",
    {},
  ]);
});

test("owner can create a wheel reward with its stock and the system spin price", async () => {
  const refresh = vi.fn();
  vi.mocked(api).mockResolvedValue({ id: "reward-id" });
  render(
    <RewardAdmin
      refresh={refresh}
      flash={vi.fn()}
      data={{
        balance: 0,
        rewards: [],
        wheel: {
          cost: 1,
          available: false,
          prize: null,
          sectors: [],
          demo_economy: true,
        },
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Новая награда" }));
  fireEvent.change(screen.getByLabelText("Название"), {
    target: { value: "Подарочный чай" },
  });
  fireEvent.change(screen.getByLabelText("Тип"), {
    target: { value: "wheel" },
  });
  expect(screen.getByText("Одна попытка в колесе стоит 1 балл.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Описание и условия"), {
    target: { value: "Один напиток" },
  });
  fireEvent.change(
    screen.getByLabelText("Коды наград, каждый с новой строки"),
    { target: { value: "TEA-A\nTEA-B" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Добавить награду" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(api).toHaveBeenCalledWith("/rewards", "POST", {
    title: "Подарочный чай",
    description: "Один напиток",
    channel: "wheel",
    cost: 10,
    is_demo: true,
    codes: ["TEA-A", "TEA-B"],
  });
});

test("the register shows active work first and counts each study once", () => {
  render(
    <OwnerStudyList
      studies={[
        { ...draft, id: "done", status: "closed", title: "Отчёт", count: 5 },
        draft,
        { ...draft, id: "live", status: "open", title: "В сборе", count: 3 },
      ]}
    />,
  );
  const groups = screen
    .getAllByRole("heading", { level: 2 })
    .map((h) => h.textContent);
  expect(groups).toEqual(["Сбор ответов 1", "Черновики 1", "Завершённые 1"]);
  expect(screen.getAllByRole("article")).toHaveLength(3);
  expect(screen.getByText("Принято ответов").textContent).toContain("8");
});
test("report pairs distributions by option ID and retains tied leaders", () => {
  const personal = draft.options.map((o) => ({ ...o, count: 1, percent: 50 }));
  const predictions = [
    { ...personal[1], count: 2, percent: 100 },
    { ...personal[0], count: 0, percent: 0 },
  ];
  render(
    <OwnerStudy
      study={{
        ...draft,
        status: "closed",
        count: 2,
        complete: true,
        quota: 2,
        personal,
        predictions,
        personal_leaders: ["a", "b"],
        prediction_leaders: ["b"],
      }}
      refresh={vi.fn()}
      flash={vi.fn()}
    />,
  );
  const blue = screen.getByRole("group", { name: /Синяя/ });
  expect(within(blue).getByText("0%")).toBeTruthy();
  expect(within(blue).getByText("50%")).toBeTruthy();
  expect(
    within(screen.getByRole("group", { name: /Жёлтая/ })).getByText("100%"),
  ).toBeTruthy();
  expect(
    screen.getByText("Ничья в личном выборе").parentElement?.textContent,
  ).toContain("A, B");
});

test("withdrawn report records moderation as the reason for closing", () => {
  render(
    <OwnerStudy
      study={{
        ...draft,
        status: "closed",
        closure_reason: "moderation",
        count: 1,
      }}
      refresh={vi.fn()}
      flash={vi.fn()}
    />,
  );
  expect(screen.getByText(/снято с публикации модерацией/i)).toBeTruthy();
});
