// Получаем необходимые для работы элементы по id (из html))
//для работы с загрузкой файлов
const FileInput = document.getElementById("InputFile");
const SendFileButton = document.getElementById("SendFile");
const DropZone = document.getElementById("DropZone");
const FileName = document.getElementById("fileName");
const FileList = document.getElementById("FileList");
const Pagination = document.getElementById("Pagination");

// для работы со списком работ на оценку
const marksList = document.getElementById("marksList");
const marksPagination = document.getElementById("marksPagination");

//для просмотра работы (файла)
const fileViewerContainer = document.getElementById("fileViewerContainer");
const closeViewer = document.getElementById("closeViewer");
const fileNameTitle = document.getElementById("fileNameTitle");
const fileViewer = document.getElementById("fileViewer");

// для работы с формой оценок
const gradeSelect = document.getElementById("gradeSelect");
const commentText = document.getElementById("commentText");
const submitGrade = document.getElementById("submitGrade");

let filesArray = [];
let currentPage = 1; // номер сттаницы (для пагинации)
const Count_files_on_Page = 5; // кол-во элементов на 1 странице (для пагинации)

let currentWorkId = null; // id работы, которую оцениваем

// функция для синхронизации работы drag&drop и input
function syncInputFiles() {
  const dataTransfer = new DataTransfer(); //объект для передачи файлов
  filesArray.forEach((f) => dataTransfer.items.add(f)); // все файлы в массив
  FileInput.files = dataTransfer.files; // кладем в инпут (присваиваем)
}

function renderFiles() {
  FileList.innerHTML = ""; // очистка списка
  Pagination.innerHTML = ""; // обнуление пагинации

  if (filesArray.length === 0) {
    FileName.textContent = "Файл не выбран";
    return;
  }

  FileName.textContent = `${filesArray.length} файл(ов) выбрано`; // получаем из массива кол-во добавленных файлов

  //вычисление пагинации
  const start = (currentPage - 1) * Count_files_on_Page; //индекс первого файла на странице
  const end = start + Count_files_on_Page;
  const pageFiles = filesArray.slice(start, end); // выбираем необходимые файлы для оторажения на текущекй странице

  // div для каждогом файла
  pageFiles.forEach((file, index) => {
    const div = document.createElement("div");
    div.className = "file-item";
    div.textContent = file.name;
    FileList.appendChild(div); // добавляе div каждого файла в список
  });

  renderPagination(); // кнопки пагинации
}

// сброс интерфейса после отправки файлов
function resetUI() {
  filesArray = [];
  currentPage = 1;
  FileInput.value = "";
  FileList.innerHTML = "";
  Pagination.innerHTML = "";
  FileName.textContent = "Файл не выбран";
}

// создание кнопок пагинации
function renderPagination() {
  const totalPages = Math.ceil(filesArray.length / Count_files_on_Page); // определяем количсетво кнопок

  if (totalPages <= 1) return;

  // создаем столько кнопок, сколько есть страниц
  for (let i = 1; i <= totalPages; i++) {
    const btn = document.createElement("button");
    btn.textContent = i;
    btn.className = i === currentPage ? "active" : ""; // класс для активной на данный момент страницы

    // переход на разные страницы по кнопкам пагинации
    btn.onclick = () => {
      currentPage = i;
      renderFiles();
    };

    Pagination.appendChild(btn);
  }
}

// загрузка работ
async function loadWorksToGrade() {
  try {
    const response = await fetch("/api/works-to-grade"); // ассинхронный запрос к бэкенду
    if (!response.ok) throw new Error("Ошибка загрузки работ"); // обработка ошибки

    const works = await response.json(); // парсим ответ
    renderMarksList(works); // отображение списка работ
  } catch (err) {
    console.error("Ошибка загрузки работ для оценки:", err);
    marksList.innerHTML = '<div class="error">Ошибка загрузки работ</div>'; // обработка ошибки
  }
}

// функция для отображения списка работ
function renderMarksList(works) {
  marksList.innerHTML = "";

  if (works.length === 0) {
    marksList.innerHTML = '<div class="no-works">Нет работ для оценки</div>'; // при пустом списке
    return;
  }
  // создание div для каждой работы
  works.forEach((work) => {
    const workItem = document.createElement("div");
    workItem.className = "work-item";
    // escapeHtml - защита (от экранирования)
    workItem.innerHTML = `
      <div class="work-info">
        <div class="work-name">${escapeHtml(work.original_name)}</div> 
        <div class="work-meta">
          Автор: ${escapeHtml(work.author_name || "Неизвестен")} | 
          Загружено: ${new Date(work.created_date).toLocaleDateString(
            "ru-RU"
          )} |
          Оценок: ${work.marks_count || 0}
        </div>
      </div>`;

    workItem.addEventListener("click", () => openWorkForGrading(work)); // открытие работы по клику
    marksList.appendChild(workItem);
  });
}

// функция для открытия работы на оцеку
async function openWorkForGrading(work) {
  currentWorkId = work.id; // берем id работы

  // Прячем список и показываем просмотр
  marksList.style.display = "none";
  marksPagination.style.display = "none";
  fileViewerContainer.style.display = "flex";

  // Заполняем данные
  fileNameTitle.textContent = work.original_name;

  // Открываем файл в iframe
  const fileUrl = `/uploads/${encodeURIComponent(work.file_name)}`; // путь к файлу на сервере
  fileViewer.src = fileUrl;

  // Сбрасываем форму оценки
  gradeSelect.value = "";
  commentText.value = "";

  // Загружаем существующие оценки
  await loadExistingMarks(work.id);
}

// функция для загрузки существующих оценок
async function loadExistingMarks(workId) {
  try {
    const response = await fetch(`/api/works/${workId}/marks`); // запрос к серверу
    if (!response.ok) throw new Error("Ошибка загрузки оценок");

    const marks = await response.json(); // парсим ответ
    displayExistingMarks(marks); // отображаем оценки
  } catch (err) {
    console.error("Ошибка загрузки существующих оценок:", err);
  }
}

// Функция для отображения существующих оценок
function displayExistingMarks(marks) {
  // Создаем контейнер для оценок
  let marksContainer = document.getElementById("existingMarksContainer");

  // Если контейнера нет - создаем его
  if (!marksContainer) {
    marksContainer = document.createElement("div");
    marksContainer.id = "existingMarksContainer";
    marksContainer.className = "existing-marks-container";

    // Вставляем после формы оценки
    const gradeForm = document.querySelector(".grade-form-container");
    gradeForm.parentNode.insertBefore(marksContainer, gradeForm);
  }

  marksContainer.innerHTML = "";

  if (marks.length === 0) {
    marksContainer.innerHTML = "<p>Пока нет оценок</p>";
    return;
  }

  // Заголовок
  const title = document.createElement("span");
  title.className = "existing-marks-title";
  title.textContent = "Существующие оценки:";
  marksContainer.appendChild(title);

  // Список оценок
  marks.forEach((mark) => {
    const markElement = document.createElement("div");
    markElement.className = "existing-mark";

    // форматирование даты
    const date = new Date(mark.created_date).toLocaleDateString("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    // шаблон для отображения каждой оценки
    markElement.innerHTML = `
      <div class="mark-info">
        <span class="mark-value">Оценка: ${mark.mark}</span>
        <span class="mark-author">Оценил: ${
          mark.author_name || "Неизвестный"
        }</span>
        <span class="mark-date">${date}</span>
      </div>
      ${
        mark.comment
          ? `<div class="mark-comment">${escapeHtml(mark.comment)}</div>`
          : ""
      }
    `;

    marksContainer.appendChild(markElement);
  });
}

// отправка оценки
async function submitWorkGrade() {
  const mark = gradeSelect.value;
  const comment = commentText.value.trim();

  if (!mark) {
    alert("Пожалуйста, выберите оценку");
    return;
  }

  try {
    const response = await fetch(`/api/works/${currentWorkId}/grade`, {
      // отправка оценки на сервер
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        // приводим к формату данных json-строка
        mark: parseInt(mark), // преобразование строки в число
        comment: comment || null,
      }),
    });

    if (!response.ok) {
      // проверяем статус ответа
      const error = await response.json();
      throw new Error(error.error || "Ошибка отправки оценки");
    }

    alert("Оценка успешно отправлена!");

    // Обновляем список существующих оценок
    await loadExistingMarks(currentWorkId);

    // Очищаем форму оценки
    gradeSelect.value = "";
    commentText.value = "";
  } catch (err) {
    console.error("Ошибка отправки оценки:", err);
    alert(err.message);
  }
}

// защита от скриптов
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// закрытие просмотра работы (очищаем все)
closeViewer.addEventListener("click", () => {
  fileViewerContainer.style.display = "none";
  marksList.style.display = "block";
  marksPagination.style.display = "block";
  fileViewer.src = ""; // Очищаем iframe
  currentWorkId = null;
});

submitGrade.addEventListener("click", submitWorkGrade); // отправка оценки по кнопке

// для вкладок

window.addEventListener("DOMContentLoaded", () => {
  let tab = document.querySelectorAll(".header-tab"),
    header = document.querySelector(".headers"),
    tabContent = document.querySelectorAll(".tab-content");

  function HideContent(a) {
    // чтобы прятать данные неактивной вкладки
    for (let i = 0; i < tabContent.length; i++) {
      tabContent[i].classList.remove("show"); // удаляем класс для показа
      tabContent[i].classList.add("hide"); // добавляем класс для скрытия
    }
    tab.forEach((t) => t.classList.remove("active"));
  }

  function ShowContent(b) {
    // чтобы отображать данные активной вкладки
    if (tabContent[b].classList.contains("hide")) {
      tabContent[b].classList.remove("hide"); // удаляем класс для скрытия
      tabContent[b].classList.add("show"); // добавляем класс для показа
      if (tab[b]) {
        tab[b].classList.add("active"); // активируем нужную вкладку
      }
    }
  }
  ShowContent(0); // по умолчанию активна первая вкладка (с загрузкой работ)
  if (tab[0]) tab[0].classList.add("active"); // активируем соответствующий таб (название вкладки)
  // обработчик клика по названию вкладок
  header.addEventListener("click", function (event) {
    let target = event.target; // элемент, на котрый нажали
    if (target && target.classList.contains("header-tab")) {
      for (let i = 0; i < tab.length; i++) {
        if (target == tab[i]) {
          HideContent(0); // скрываем все
          ShowContent(i); // показываем только нужную вкладку
          if (i === 1) {
            loadWorksToGrade(); // загрузка работ на необходимой вкладке (на 2-й, но по инлексу - 1)
          }
          break;
        }
      }
    }
  });
});

// зона для перетаскивания файлов
DropZone.addEventListener("dragover", (e) => {
  e.preventDefault(); // разрешение drop
  DropZone.classList.add("dragover");
});

DropZone.addEventListener("dragleave", () => {
  DropZone.classList.remove("dragover");
});

DropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  DropZone.classList.remove("dragover");

  const droppedFiles = Array.from(e.dataTransfer.files); // filelist в массив
  filesArray = filesArray.concat(droppedFiles); // добавляем к существующим

  syncInputFiles(); // синхронизируем с инпут
  currentPage = 1; // вощвращение на 1 страницу
  renderFiles(); // отображение файлов
});

// загрузка файлов через input
FileInput.addEventListener("change", () => {
  filesArray = filesArray.concat(Array.from(FileInput.files));
  syncInputFiles();
  currentPage = 1;
  renderFiles();
});

// отправка файлов на сервер
SendFileButton.addEventListener("click", () => {
  if (filesArray.length === 0) {
    alert("Выберите файл!");
    return;
  }

  const formData = new FormData(); // формат для отправки файлов на сервер
  filesArray.forEach((file) => formData.append("files", file));
  fetch("/api/files", {
    // отправка на сервер
    method: "POST",
    body: formData,
  })
    .then((res) => res.json()) // парсим ответ
    .then((data) => {
      resetUI();
    })
    .catch((err) => console.error("Ошибка", err));
});
