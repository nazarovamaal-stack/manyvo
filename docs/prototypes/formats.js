"use strict";

const formats = {
  cards: {
    title: "Как провести короткий перерыв?",
    options: ["Прогулка", "Музыка", "Перекус"],
    instructions: "Что выбрали бы вы?",
    note: "Контрольный сценарий MVP. Каждый участник выбирает одну карточку.",
  },
  scale: {
    title: "Насколько удобно узнавать время доставки из уведомления?",
    options: ["1 · Совсем неудобно", "2", "3", "4", "5 · Очень удобно"],
    instructions: "Поставьте свою оценку.",
    note: "Заказчик задаёт вопрос и подписи полюсов. Пять оценок идут по возрастанию.",
  },
  rank: {
    title: "Что важнее при выборе доставки?",
    options: ["Точное время", "Отслеживание", "Смена адреса"],
    instructions: "Расставьте варианты от самого важного до наименее важного.",
    note: "Заказчик задаёт 3–5 вариантов. Прогноз касается только первого места.",
  },
};

const survey = document.querySelector("#survey");
const note = document.querySelector("#format-note");
let format;
let stage;
let personal;
let prediction;
let sample;

function resetSurvey(name) {
  format = formats[name];
  stage = "personal";
  personal = [];
  prediction = null;
  sample = "winner";
  note.textContent = format.note;
  render();
}

function radios(name, selected) {
  return format.options.map((label, index) =>
    '<label class="choice"><input type="radio" name="' + name + '" value="' +
    index + '"' + (selected === index ? " checked" : "") + "> " + label + "</label>"
  ).join("");
}

function rankFields() {
  const options = format.options.map((label, index) => ({ label, index }));
  return options.map((_, pos) => {
    const choices = options.map(({ label, index }) =>
      '<option value="' + index + '"' + (personal[pos] === index ? " selected" : "") +
      ">" + label + "</option>"
    ).join("");
    return '<label class="stack">' + (pos + 1) + '-е место<select name="rank">' +
      '<option value="">Выберите вариант</option>' + choices + "</select></label>";
  }).join("");
}

function personalSummary() {
  return personal.map(index => format.options[index]).join(" → ");
}

function responseForm(title, fields, action, back) {
  return "<h2>" + format.title + '</h2><form id="answer"><fieldset class="' + stage + '"><legend>' +
    title + '</legend><div class="stack">' + fields +
    '</div></fieldset><p role="alert" class="error"></p><div class="actions">' +
    (back ? '<button type="button" class="secondary" data-go="personal">Назад</button>' : "") +
    '<button type="submit">' + action + "</button></div></form>";
}

function tally(values) {
  return format.options.map((_, index) => values.filter(value => value === index).length);
}

function distribution(title, counts, series) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  return "<h3>" + title + "</h3>" + counts.map((count, index) =>
    '<div class="result ' + series + '"><span>' + format.options[index] + '</span> <meter aria-label="' +
    format.options[index] + '" value="' + count + '" max="' + total + '"></meter> ' +
    count + " из " + total + " · " + (100 * count / total).toFixed(1).replace(".", ",") + "%</div>"
  ).join("");
}

function positionMatrix(ballots) {
  const places = format.options.map((_, pos) => '<th scope="col">' + (pos + 1) + '</th>').join("");
  const rows = format.options.map((label, index) => {
    const cells = format.options.map((_, pos) =>
      "<td>" + ballots.filter(order => order[pos] === index).length + "</td>"
    ).join("");
    return '<tr><th scope="row">' + label + "</th>" + cells + "</tr>";
  }).join("");
  return '<table><caption>Сколько раз вариант занял каждое место</caption><thead><tr>' +
    '<th scope="col">Вариант / место</th>' + places + "</tr></thead><tbody>" + rows + "</tbody></table>";
}

function report() {
  const first = personal[0];
  const other = (first + 1) % format.options.length;
  const votes = sample === "tie" ? [first, other] : [first, other, other];
  const forecasts = sample === "tie" ? [prediction, first] : [prediction, first, other];
  const counts = tally(votes);
  const leaders = format.options.filter((_, index) => counts[index] === Math.max(...counts));
  const bonus = leaders.includes(format.options[prediction]) ? 1 : 0;
  const syntheticBallot = [other, ...format.options.map((_, index) => index).filter(index => index !== other)];
  const matrix = format === formats.rank ? positionMatrix([personal, ...votes.slice(1).map(() => syntheticBallot)]) : "";
  if (stage === "closed") {
    return "<h2>Личный итог</h2><p>Ваш выбор: " + personalSummary() +
      ".</p><p>Ваш прогноз: " + format.options[prediction] +
      ".</p><p>Лидеры личного выбора: " + leaders.join(", ") +
      '.</p><p class="success">За ответ +1, за прогноз +' + bonus +
      '.</p><div class="sequence"><button data-go="owner">Перейти к макету заказчика</button>' +
      '<button data-go="accepted" class="secondary">Другой учебный итог</button></div>';
  }
  return "<h2>Отчёт заказчика</h2><p>Учебная квота закрыта. Принято " + votes.length +
    " из " + votes.length + " пар. Лидеры личного выбора: " + leaders.join(", ") + ".</p>" +
    distribution(format === formats.rank ? "Первые места" : "Личный выбор", counts, "personal") +
    "<br>" + distribution("Прогноз большинства", tally(forecasts), "prediction") + matrix +
    '<div class="sequence"><button data-go="closed" class="secondary">К макету участника</button>' +
    '<button data-go="reset">Пройти заново</button></div>';
}

function render() {
  if (stage === "personal") {
    const fields = format === formats.rank ? rankFields() : radios("personal", personal[0]);
    survey.innerHTML = responseForm(format.instructions, fields, "К прогнозу", false);
  } else if (stage === "prediction") {
    const prompt = format === formats.rank ? "Какой вариант чаще поставят первым?" :
      format === formats.scale ? "Какую оценку поставят чаще всего?" : "Какой вариант выберут чаще всего?";
    survey.innerHTML = responseForm(prompt, radios("prediction", prediction), "Проверить ответы", true);
  } else if (stage === "review") {
    survey.innerHTML = "<h2>Проверить ответы</h2><p>Ваш выбор: " + personalSummary() +
      ".</p><p>Прогноз: " + format.options[prediction] +
      '.</p><div class="actions"><button data-go="personal" class="secondary">Изменить выбор</button>' +
      '<button data-go="prediction" class="secondary">Изменить прогноз</button><button data-go="accepted">Отправить пару</button></div>';
  } else if (stage === "accepted") {
    survey.innerHTML = '<h2>Ответ принят</h2><p class="success">+1 балл за полную пару.</p>' +
      '<p>Итог появится после закрытия сбора.</p><label class="stack">Учебные ответы остальных участников' +
      '<select id="sample"><option value="winner">Один лидер</option><option value="tie">Ничья</option></select></label>' +
      '<div class="sequence"><button data-go="closed">Закрыть учебный сбор</button></div>';
    survey.querySelector("#sample").value = sample;
  } else {
    survey.innerHTML = report();
  }
}

function showStage(next) {
  stage = next;
  render();
  const heading = survey.querySelector("h2");
  heading.tabIndex = -1;
  heading.focus();
}

survey.addEventListener("submit", event => {
  event.preventDefault();
  const values = new FormData(event.target);
  const error = survey.querySelector('[role="alert"]');
  if (stage === "personal" && format === formats.rank) {
    const ranks = values.getAll("rank");
    if (ranks.includes("") || new Set(ranks).size !== format.options.length) {
      error.textContent = "Для каждого места выберите отдельный вариант.";
      return;
    }
    personal = ranks.map(Number);
  } else {
    const value = values.get(stage);
    if (value === null) {
      error.textContent = "Выберите один вариант.";
      return;
    }
    if (stage === "personal") personal = [Number(value)];
    else prediction = Number(value);
  }
  showStage(stage === "personal" ? "prediction" : "review");
});

survey.addEventListener("click", event => {
  const button = event.target.closest("[data-go]");
  if (!button) return;
  if (button.dataset.go === "reset") {
    resetSurvey(document.querySelector('[name="format"]:checked').value);
    showStage("personal");
    return;
  }
  if (stage === "prediction" && button.dataset.go === "personal") {
    const checked = survey.querySelector('[name="prediction"]:checked');
    prediction = checked ? Number(checked.value) : null;
  }
  if (stage === "accepted") sample = survey.querySelector("#sample").value;
  showStage(button.dataset.go);
});

document.querySelectorAll('[name="format"]').forEach(input =>
  input.addEventListener("change", () => resetSurvey(input.value))
);
resetSurvey("cards");
