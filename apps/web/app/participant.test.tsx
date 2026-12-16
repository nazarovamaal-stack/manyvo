import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ParticipantStudy } from "./participant";
import type { Study } from "./types";

const study: Study = {
  id: "study",
  title: "Расписание",
  question: "Когда удобно?",
  status: "open",
  version: 1,
  quota: 4,
  age_min: 18,
  age_max: 70,
  country: "Россия",
  created_at: 1,
  options: [
    { id: "early", text: "Утром", position: 0 },
    { id: "late", text: "Вечером", position: 1 },
  ],
  my_answer: null,
};
const answer = { personal_id: "early", prediction_id: "late", accepted_at: 2 };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("a failed submission preserves both choices for retry and uses the returned receipt", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("Нет соединения"))
    .mockResolvedValueOnce(
      Response.json({ ...study, my_answer: answer, points: { base: 1 } }),
    );
  vi.stubGlobal("fetch", request);
  const refresh = vi.fn();
  render(<ParticipantStudy study={study} flash={vi.fn()} refresh={refresh} />);

  fireEvent.click(screen.getByRole("radio", { name: /Утром/ }));
  fireEvent.click(screen.getByRole("button", { name: "К прогнозу" }));
  expect(document.activeElement).toBe(
    screen.getByText("Какой вариант выберет большинство?"),
  );
  fireEvent.click(screen.getByRole("radio", { name: /Вечером/ }));
  const submit = screen.getByRole("button", { name: "Отправить два ответа" });
  fireEvent.click(submit);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Нет соединения",
  );
  fireEvent.click(submit);
  await screen.findByRole("heading", { name: "Спасибо за ваш выбор" });
  expect(
    request.mock.calls.map(([, options]) => JSON.parse(options.body)),
  ).toEqual([
    { personal_id: "early", prediction_id: "late" },
    { personal_id: "early", prediction_id: "late" },
  ]);
  expect(refresh).toHaveBeenCalledTimes(1);
});

test("a tied incomplete result identifies all leaders and the participant's settled bonus", () => {
  render(
    <ParticipantStudy
      study={{
        ...study,
        status: "closed",
        complete: false,
        my_answer: answer,
        points: { base: 1, bonus: 1 },
        personal_leaders: ["early", "late"],
      }}
      flash={vi.fn()}
      refresh={vi.fn()}
    />,
  );
  expect(screen.getByText("Лидеры разделили первое место")).toBeTruthy();
  expect(screen.getByText("A · Утром, B · Вечером")).toBeTruthy();
  expect(screen.getByText(/квота была заполнена частично/i)).toBeTruthy();
  expect(screen.getAllByText("+1")).toHaveLength(2);
  expect(screen.queryByRole("radio")).toBeNull();
});

test("withdrawal preserves the recorded base point without awarding or promising a forecast bonus", () => {
  render(
    <ParticipantStudy
      study={{
        ...study,
        status: "closed",
        closure_reason: "moderation",
        complete: false,
        my_answer: answer,
        points: { base: 1 },
        personal_leaders: [answer.prediction_id],
      }}
      flash={vi.fn()}
      refresh={vi.fn()}
    />,
  );
  expect(
    screen.getByRole("heading", { name: "Исследование снято модерацией" }),
  ).toBeTruthy();
  expect(screen.getAllByText("+1")).toHaveLength(1);
  expect(screen.getByText("Не начислен")).toBeTruthy();
  expect(
    screen.queryByText(
      /прогноз не вошёл|прогноз совпал|ожидает итога|к сроку закрытия/i,
    ),
  ).toBeNull();
});
