"use strict";

const condition = document.querySelector("#condition");
const message = document.querySelector("#message");
const demoCode = "МАКЕТ-16";
let issued = false;
let screen = "download";
let answer = null;
let claimed = false;

function info(text, error = false) {
  message.textContent = text;
  message.className = text ? (error ? "error" : "success") : "";
}

function feedState() {
  const empty = condition.value === "empty" || answer !== null;
  document.querySelector("#available").hidden = empty;
  document.querySelector("#empty").hidden = !empty;
}

function openScreen(name) {
  screen = name;
  document.querySelectorAll("[data-screen]").forEach(section => {
    section.hidden = section.dataset.screen !== screen;
  });
  const title = document.querySelector('[data-screen="' + screen + '"] h2');
  title.tabIndex = -1;
  title.focus();
  info("");
  if (name === "feed") feedState();
  if (name === "history") {
    const balance = 2 + (answer ? 1 : 0) - (claimed ? 2 : 0);
    document.querySelector("#balance").textContent = balance + [" баллов", " балл", " балла", " балла"][balance];
    const receipt = document.querySelector("#receipt");
    receipt.hidden = !answer;
    receipt.textContent = answer ? "Ответ принят (+1). Выбор — " + answer.personal + ", прогноз — " + answer.forecast + "." : "";
    document.querySelector("[data-action=redeem]").disabled = claimed;
    document.querySelector("#coupon").textContent = claimed ? "Ваша открытка. Учебный код ОТКРЫТКА-16." : "Полученных купонов пока нет.";
  }
}

function clearCode() {
  issued = false;
  document.querySelector("#code").value = "";
  document.querySelector("#issued").textContent = "";
}

document.querySelector("#restart").addEventListener("click", () => {
  clearCode();
  answer = null;
  claimed = false;
  document.querySelector("#survey-form").reset();
  condition.value = "ok";
  document.querySelector("#origin").value = "http://localhost:3000";
  openScreen("download");
});

condition.addEventListener("change", () => {
  info("");
  if (screen === "feed") feedState();
});

document.querySelector("article").addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "installed") {
    if (condition.value === "browser") {
      info("Откройте пакет в Яндекс Браузере и повторите установку.", true);
      return;
    }
    openScreen("pair");
  } else if (action === "issue") {
    if (condition.value === "account") {
      info("Для получения кода войдите на сайт как участник.", true);
      return;
    }
    issued = true;
    document.querySelector("#issued").textContent = "Учебный код: " + demoCode;
    info("");
  } else if (action === "test") {
    if (condition.value === "blocked") {
      info("Разрешите уведомления Яндекс Браузера в системе и повторите проверку.", true);
    } else if (condition.value === "offline") {
      info("Нет связи с Manyvo. Проверьте подключение и повторите запрос.", true);
    } else {
      info("Учебное уведомление передано браузеру.");
    }
  } else if (action === "disconnect") {
    clearCode();
    openScreen("pair");
    info("Браузер отключён. Баллы и купоны сохраняются в аккаунте.");
  } else if (action === "redeem") {
    if (condition.value === "offline") {
      info("Сеть недоступна. Баллы сохранены, попробуйте ещё раз.", true);
      return;
    }
    claimed = true;
    openScreen("history");
    info("Списано 2 балла. Код добавлен в ваши награды.");
  } else if (action === "feed" && condition.value === "offline") {
    info("Не удалось загрузить исследования. Проверьте сеть и повторите запрос.", true);
  } else {
    openScreen(action);
  }
});

document.querySelector("#survey-form").addEventListener("submit", event => {
  event.preventDefault();
  if (condition.value === "offline") {
    info("Нет связи. Ваши выборы сохранены на экране, повторите отправку.", true);
    return;
  }
  const fields = new FormData(event.target);
  if (!answer) answer = { personal: fields.get("personal"), forecast: fields.get("forecast") };
  openScreen("history");
});

document.querySelector("#pair").addEventListener("submit", event => {
  event.preventDefault();
  if (condition.value === "offline" || document.querySelector("#origin").value.trim() !== "http://localhost:3000") {
    info("Учебный сайт недоступен. Проверьте адрес http://localhost:3000 и соединение.", true);
    return;
  }
  if (condition.value === "account") {
    info("Подключите аккаунт участника. Получите его код на сайте.", true);
    return;
  }
  if (condition.value === "revoked" || !issued || document.querySelector("#code").value.trim() !== demoCode) {
    info("Код недействителен. Получите учебный код и повторите ввод.", true);
    return;
  }
  document.querySelector("#code").value = "";
  openScreen("settings");
});
