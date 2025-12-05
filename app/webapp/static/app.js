const tg = window.Telegram?.WebApp;
if (tg) { tg.expand(); tg.MainButton.hide(); tg.ready?.(); }

// Унифицированный идентификатор пользователя для статистики
function getAppUserId() {
  // 1) пробуем взять реальный Telegram user.id
  try {
    const user = tg?.initDataUnsafe?.user;
    if (user && typeof user.id === 'number' && user.id > 0) {
      return user.id;
    }
  } catch (e) {}

  // 2) если Telegram не дал user.id — используем локальный id из localStorage
  try {
    const KEY = 'cpp_tutor_local_uid';
    let saved = window.localStorage.getItem(KEY);
    if (saved) {
      const n = parseInt(saved, 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    const rnd = Math.floor(Math.random() * 1000000000) + 1;
    window.localStorage.setItem(KEY, String(rnd));
    return rnd;
  } catch (e) {
    return 0;
  }
}

const sections = {
  home: document.getElementById("home"),
  topics: document.getElementById("topics"),
  tests: document.getElementById("tests"),
  quiz: document.getElementById("quiz"),
  stats: document.getElementById("stats"),
};

function show(name) {
  Object.values(sections).forEach(s => s.classList.add("hidden"));
  sections[name].classList.remove("hidden");
}

const btnTopics = document.getElementById("btn-topics");
const btnTests = document.getElementById("btn-tests");
const btnStats = document.getElementById("btn-stats");

const topicsList = document.getElementById("topics-list");
const topicContent = document.getElementById("topic-content");

const testsList = document.getElementById("tests-list");
const quizTitle = document.getElementById("quiz-title");
const quizBody = document.getElementById("quiz-body");
const quizFooter = document.getElementById("quiz-footer");

const WRONG_KEY = 'cpp_tutor_wrong_answers_v1';

function loadWrongMap() {
  try {
    const raw = window.localStorage.getItem(WRONG_KEY);
    if (!raw) return {};
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) {
    return {};
  }
}

function saveWrongMap(map) {
  try {
    window.localStorage.setItem(WRONG_KEY, JSON.stringify(map));
  } catch (e) {}
}

function addWrongAnswer(record) {
  try {
    const userId = getAppUserId();
    if (!userId) return;
    const key = String(userId);
    const map = loadWrongMap();
    const list = Array.isArray(map[key]) ? map[key] : [];
    // избегаем полного дублирования по вопросу и теме
    const exists = list.find(
      (r) => r.topicId === record.topicId && r.q === record.q
    );
    if (!exists) {
      list.push({
        topicId: record.topicId,
        topicTitle: record.topicTitle,
        q: record.q,
        options: record.options,
        correct: record.correct,
        explain: record.explain || "",
        ts: Date.now(),
      });
      // ограничим размер истории ошибок
      const MAX = 200;
      if (list.length > MAX) list.splice(0, list.length - MAX);
      map[key] = list;
      saveWrongMap(map);
    }
  } catch (e) {}
}

function getWrongForCurrentUser() {
  try {
    const userId = getAppUserId();
    if (!userId) return [];
    const map = loadWrongMap();
    const list = map[String(userId)];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}
document.getElementById("back-home-1").onclick = () => show("home");
document.getElementById("back-home-2").onclick = () => show("home");
document.getElementById("back-home-3").onclick = () => show("home");

btnTopics.onclick = () => {
  show("topics");
  loadTopics();
};
btnTests.onclick = () => {
  show("tests");
  loadTests();
};
btnStats.onclick = () => {
  show("stats");
  loadStats();
};

function loadTopics() {
  topicsList.innerHTML = "Загрузка...";
  topicContent.innerHTML = "";

  const topicsPromise = fetch("/api/topics")
    .then(r => r.json())
    .then(data => data.items || [])
    .catch(() => []);

  let statsPromise = Promise.resolve(null);
  try {
    const user_id = getAppUserId();
    if (user_id) {
      statsPromise = fetch(`/api/stats_full?user_id=${encodeURIComponent(String(user_id))}`)
        .then(r => r.json())
        .catch(() => null);
    }
  } catch (e) {}

  Promise.all([topicsPromise, statsPromise]).then(([items, stats]) => {
    topicsList.innerHTML = "";

    let statsByTopicTitle = {};
    if (stats && Array.isArray(stats.topics)) {
      stats.topics.forEach(t => {
        if (t && typeof t.topic === 'string') {
          statsByTopicTitle[t.topic] = t;
        }
      });
    }

    items.forEach(t => {
      const container = document.createElement("button");
      container.className = "list-item";
      const st = statsByTopicTitle[t.title];
      let progressHtml = "";
      if (st) {
        const mastery = typeof st.avg === 'number' ? st.avg : 0;
        const percent = Math.max(0, Math.min(100, Math.round((mastery / 10) * 100)));
        const attempts = st.attempts || 0;
        let lastText = "";
        if (st.last_ts) {
          const d = new Date(st.last_ts * 1000);
          lastText = d.toLocaleDateString();
        }
        progressHtml = `
          <div class="topic-progress">
            <div class="topic-progress-bar">
              <div class="topic-progress-bar-inner" style="width:${percent}%"></div>
            </div>
            <div class="topic-progress-meta">
              Усвоение: ${mastery.toFixed(1)}/10 · попыток: ${attempts}${lastText ? ` · посл.: ${lastText}` : ''}
            </div>
          </div>
        `;
      }
      container.innerHTML = `
        <div class="topic-title">${t.title}</div>
        ${progressHtml}
      `;
      container.onclick = () => {
        // показываем содержание темы сразу под её заголовком
        topicContent.innerHTML = `<h3>${t.title}</h3>${t.content}`;
        // перемещаем общий блок содержания прямо под нажатую кнопку
        container.insertAdjacentElement("afterend", topicContent);
        // при необходимости чуть прокручиваем страницу к началу текста
        topicContent.scrollIntoView({ behavior: "smooth", block: "start" });
      };
      topicsList.appendChild(container);
    });
  }).catch(() => {
    topicsList.innerHTML = "Не удалось загрузить темы";
  });
}

function loadTests() {
  testsList.innerHTML = "Загрузка...";
  fetch("/api/topics").then(r => r.json()).then(data => {
    const items = data.items || [];
    testsList.innerHTML = "";

    const wrongAll = getWrongForCurrentUser();

    items.forEach(t => {
      const wrap = document.createElement("div");
      wrap.className = "list-topic";

      const mainBtn = document.createElement("button");
      mainBtn.className = "list-item list-item-main";
      mainBtn.textContent = t.title;
      mainBtn.onclick = () => startQuiz(t.id, t.title);
      wrap.appendChild(mainBtn);

      const hasTopicWrong = wrongAll.some(r => r.topicId === t.id);
      if (hasTopicWrong) {
        const errBtn = document.createElement("button");
        errBtn.className = "list-item list-item-secondary";
        errBtn.textContent = "Повторить мои ошибки по этой теме";
        errBtn.onclick = () => startWrongQuizForTopic(t.id, t.title);
        wrap.appendChild(errBtn);
      }

      testsList.appendChild(wrap);
    });

    if (wrongAll.length > 0) {
      const allErrBtn = document.createElement("button");
      allErrBtn.className = "list-item list-item-secondary";
      allErrBtn.textContent = "Случайные из всех моих ошибок";
      allErrBtn.onclick = () => startWrongQuizAll();
      testsList.appendChild(allErrBtn);
    }
  }).catch(() => {
    testsList.innerHTML = "Не удалось загрузить список тестов";
  });
}

let quiz = { topicId: null, topicTitle: "", questions: [], i: 0, score: 0 };

function beginQuiz(topicId, title, questions) {
  quiz = { topicId, topicTitle: title, questions: questions || [], i: 0, score: 0 };
  quizTitle.textContent = `Тест: ${title}`;
  quizFooter.innerHTML = "";
  show("quiz");
  if (!quiz.questions.length) {
    quizBody.innerHTML = "Нет вопросов для этой подборки";
    return;
  }
  renderQuestion();
}

function startQuiz(topicId, title) {
  quizBody.innerHTML = "Загрузка вопросов...";
  quizFooter.innerHTML = "";
  show("quiz");
  fetch(`/api/tests?topic=${encodeURIComponent(topicId)}`).then(r => r.json()).then(data => {
    const items = data.items || [];
    beginQuiz(topicId, title, items);
  }).catch(() => {
    quizBody.innerHTML = "Не удалось загрузить вопросы";
  });
}

function startWrongQuizForTopic(topicId, title) {
  const all = getWrongForCurrentUser().filter(r => r.topicId === topicId);
  if (!all.length) {
    alert("Пока нет сохранённых ошибок по этой теме.");
    return;
  }
  const shuffled = [...all].sort(() => Math.random() - 0.5);
  const selected = shuffled.slice(0, 10);
  beginQuiz(topicId, `${title} • мои ошибки`, selected);
}

function startWrongQuizAll() {
  const all = getWrongForCurrentUser();
  if (!all.length) {
    alert("Пока нет сохранённых ошибок.");
    return;
  }
  const shuffled = [...all].sort(() => Math.random() - 0.5);
  const selected = shuffled.slice(0, 10);
  beginQuiz("my_errors_all", "Мои ошибки (случайные)", selected);
}

function renderQuestion() {
  const total = quiz.questions.length;
  if (quiz.i >= total || total === 0) return renderResult();
  const q = quiz.questions[quiz.i];
  quizBody.innerHTML = `
    <div class="q">Вопрос ${quiz.i+1} из ${total}</div>
    <div class="text">${q.q}</div>
    <div class="options"></div>
  `;
  const optsEl = quizBody.querySelector(".options");
  q.options.forEach((opt, idx) => {
    const btn = document.createElement("button");
    btn.className = "option";
    btn.textContent = opt;
    btn.onclick = () => {
      const isCorrect = idx === q.correct;
      if (isCorrect) {
        quiz.score += 1;
      } else {
        addWrongAnswer({
          topicId: quiz.topicId,
          topicTitle: quiz.topicTitle,
          q: q.q,
          options: q.options,
          correct: q.correct,
          explain: q.explain,
        });
      }
      const all = optsEl.querySelectorAll(".option");
      all.forEach(b => { b.disabled = true; });
      btn.classList.add(isCorrect ? "correct" : "wrong");
      if (!isCorrect) {
        const right = all[q.correct];
        if (right) right.classList.add("correct");
      }

      const explainBox = document.createElement("div");
      explainBox.className = "explain";
      const userAnswer = opt;
      const correctAnswer = q.options[q.correct];
      const status = isCorrect ? "Верно!" : "Неверно.";
      const extra = q.explain ? `
        <div class="explain-note">${q.explain}</div>
      ` : "";
      explainBox.innerHTML = `
        <div class="explain-status">${status}</div>
        <div class="explain-row">Ваш ответ: <b>${userAnswer}</b></div>
        <div class="explain-row">Правильный ответ: <b>${correctAnswer}</b></div>
        ${extra}
      `;
      quizBody.appendChild(explainBox);

      quizFooter.innerHTML = `Баллы: <b>${quiz.score}</b>`;
      const nextBtn = document.createElement("button");
      nextBtn.textContent = quiz.i + 1 < total ? "Далее" : "Показать результат";
      nextBtn.onclick = () => { quiz.i += 1; renderQuestion(); };
      quizFooter.appendChild(nextBtn);
    };
    optsEl.appendChild(btn);
  });
  quizFooter.innerHTML = `Баллы: <b>${quiz.score}</b>`;
}

function renderResult() {
  const total = quiz.questions.length || 10;
  quizBody.innerHTML = `
    <div class="text">Тест завершён. Ваш результат: <b>${quiz.score}/${total}</b></div>
    <div class="text">Оценка: ${quiz.score}/${total}</div>
    <button id="to-tests">К выбору тестов</button>
    <button id="to-home">На главную</button>
  `;
  quizFooter.textContent = "";
  document.getElementById("to-tests").onclick = () => show("tests");
  document.getElementById("to-home").onclick = () => show("home");
  submitResult(total);
}

function submitResult(total){
  try {
    const user_id = getAppUserId();
    const user = tg?.initDataUnsafe?.user;
    const username = user?.username || null;

    if (!user_id && !username) return; // нет способа идентифицировать

    fetch('/api/results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id, username, topic: quiz.topicTitle, score: quiz.score, total })
    }).then(r => r.json()).then(() => {
      // можно добавить уведомление при желании
    }).catch(() => {});
  } catch(e) {}
}

function loadStats(){
  const box = document.getElementById('stats-body');
  box.innerHTML = 'Загрузка...';
  try {
    const user_id = getAppUserId();
    if (!user_id) {
      box.innerHTML = 'Статистика временно недоступна (не удалось получить идентификатор пользователя).';
      return;
    }
    fetch(`/api/stats_full?user_id=${encodeURIComponent(String(user_id))}`).then(r => r.json()).then(stats => {
      const count = stats.count || 0;
      const avg = typeof stats.avg === 'number' ? stats.avg : 0;
      const topics = stats.topics || [];
      const parts = [];
      parts.push(`<div>Пройдено тестов: <b class=stat-value>${count}</b></div>`);
      parts.push(`<div>Средний балл: <b class=stat-value>${avg.toFixed(2)}/10</b></div>`);
      if (topics.length){
        parts.push('<div style="width:100%">');
        parts.push('<div class="content"><b>По темам</b></div>');
        topics.forEach(t => {
          const tAvg = typeof t.avg === 'number' ? t.avg : 0;
          const tBest = typeof t.best === 'number' ? t.best : 0;
          let lastDate = '';
          if (t.last_ts) {
            const d = new Date(t.last_ts * 1000);
            lastDate = d.toLocaleString();
          }
          parts.push(`
            <div class="content">
              <div><b>${t.topic}</b></div>
              <div>Усвоение: ${tAvg.toFixed(2)}/10 · попыток: ${t.attempts} · лучший: ${tBest.toFixed(2)}/10</div>
              <div>Последний результат: ${t.last_score}/${t.last_total}${lastDate ? ` · последнее прохождение: ${lastDate}` : ''}</div>
            </div>
          `);
        });
        parts.push('</div>');
      }
      box.innerHTML = parts.join('');
    }).catch(() => {
      box.innerHTML = 'Не удалось загрузить статистику';
    });
  } catch(e) {
    box.innerHTML = 'Ошибка загрузки статистики';
  }
}



show("home");
