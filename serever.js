require("dotenv").config(); // сразу читаем .env - файл окружения

const express = require("express"); //импортируем express
const app = express(); //создаем приложение

// имортируем Pool из модуля pg ддля работы с бд
// Pool управляет соедиениями бд
const { Pool } = require("pg");

const multer = require("multer"); // импорт модуля для обработки multi-part/form-data

// Для авторизации
const bcrypt = require("bcrypt"); // хеширование паролей
const jwt = require("jsonwebtoken"); // JSON Web Tokens для аутентификации
const cookieParser = require("cookie-parser"); //  парсинг cookies из заголовков запроса
const iconv = require("iconv-lite"); // конвертация кодировок (для сохранения русских названий)

// Переменные окружения
const JWT_SECRET = process.env.JWT_SECRET || "my_super_secret_key"; // на случай, если .env не подхватился
const PORT = process.env.PORT || 3000;

app.use(express.json()); // автоматически парсит application/json в req.body
app.use(cookieParser()); // Активация cookie-parser
app.use("/uploads", express.static("uploads")); // отдает файлы из папки uploads

// Функция для верного перенаправления пользователя при его авторизации
function authMiddleware(req, res, next) {
  const token = req.cookies.token; // Извлечение токена из Cookies
  if (!token) {
    // Редирект на страницу логина, если токена нет
    return res.redirect("/");
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET); //проверка токена
    req.user = payload; // user.id доступен для дальнейших вызовов
    next();
  } catch (err) {
    // Если токен невалидный, тоже редирект
    return res.redirect("/");
  }
}

// эндпоинты
//Страница логина, абсолютный путь через __dirname
app.get("/", (req, res) => {
  res.sendFile(__dirname + "/public/login.html");
});

// маршрут: сначала authMiddleware, затем обработчик (учитываем авотризацию)
app.get("/index.html", authMiddleware, (req, res) => {
  res.sendFile(__dirname + "/public/index.html");
});

app.use(express.static("public")); // Загрузка статических файлов (фронтенд)

function toUTF8(str) {
  return iconv.decode(Buffer.from(str, "binary"), "utf8");
} // чтобы в бд нормальные русские имена были

// Подключение к бд (данные из окруыжения)
const pool = new Pool({
  host: "localhost",
  port: process.env.DB_PORT,
  user: process.env.DB_USER, // пользователь
  password: process.env.DB_PASSWORD, // пароль
  database: process.env.DB_NAME, //база данных
});

pool
  // Запрос для проверки подключения
  .query("SELECT NOW()")
  .then((res) => console.log("База подключена:", res.rows[0].now))
  .catch((err) => console.error(" Ошибка подключения к БД:", err));

// определяем папку для сохранения
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads"); // моя папка, куда сохраняются файлы
  },
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + "-" + file.originalname; //генерация уникального имени для файла (с помощью даты)
    cb(null, uniqueName);
  },
});

const upload = multer({ storage }); // Создание экземпляра multer с указанным storage

//Загрузка файлов (работ) проверка auth, обработка файлов, async handler
app.post(
  "/api/files",
  authMiddleware,
  upload.array("files", 50), // макисмальное число файлов для загрузки - 50
  async (req, res) => {
    try {
      if (!req.files) return res.status(400).json({ error: "Нет файла" }); // обработка ошибки
      const savedFiles = []; // создание массива сохраненных файлов
      for (const file of req.files) {
        //цикл для корректного сохранения каждого из загруженных файлов
        const originalname = toUTF8(file.originalname); // для корректного сохранения русских названий
        const filename = toUTF8(file.filename);
        const path = file.path;

        const result = await pool.query(
          // сохранение данных в бд
          `INSERT INTO work_files 
        (user_id, original_name, file_name, path, created_date) 
        VALUES ($1, $2, $3, $4, now())
        RETURNING *`,
          [req.user.id, originalname, filename, path] // user_id берём из токена, отсальное определено выше
        );
        savedFiles.push(result.rows[0]);
      }

      res.json(savedFiles);
    } catch (err) {
      console.error("error with save", err);
      res.status(500).json({ error: "Ошибка сервера" }); // обработка ошибки
    }
  }
);

// регистрация пользователя
app.post("/api/register", async (req, res) => {
  const { name, password } = req.body;
  if (!name || !password)
    return res.status(400).json({ error: "Имя и пароль обязательны" }); // обрпаботка ошибки

  const hash = await bcrypt.hash(password, 10); // хэширование пароля

  try {
    const result = await pool.query(
      "INSERT INTO users (name, hash_password) VALUES ($1, $2) RETURNING id, name",
      [name, hash] // сохранения пользователя
    );
    res.json({ user: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Ошибка регистрации" }); // обработка ошибки
  }
});

// логин
app.post("/api/login", async (req, res) => {
  const { name, password } = req.body; // получаем введенные имя и пароль
  if (!name || !password)
    return res.status(400).json({ error: "Имя и пароль обязательны" }); // обработка ошибки

  try {
    const result = await pool.query("SELECT * FROM users WHERE name = $1", [
      name,
    ]); // ищем имя
    if (result.rows.length === 0)
      return res.status(400).json({ error: "Пользователь не найден" }); // если не нашли имя

    const user = result.rows[0];
    const match = await bcrypt.compare(password, user.hash_password); // сравниваем пароль и хэш (все делает bcrypt)
    if (!match) return res.status(400).json({ error: "Неверный пароль" });

    // 1. Создаём токен
    const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: "7d" }); // срок жизни токена - 7 дней

    // 2. Ставим cookie с токеном
    res.cookie("token", token, { httpOnly: true, sameSite: "strict" });

    // 3. Возвращаем данные пользователя (не пароль!)
    res.json({ user: { id: user.id, name: user.name } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// список работ для оценивания
app.get("/api/works-to-grade", authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;

    // Получаем работы, загруженные другими пользователями и которые текущий пользователь еще не оценивал
    // также сортируем по количеству уже поставленных оценок
    const query = `
      SELECT 
        work_files.*,
        u.name as author_name,
        COUNT(m.id) as marks_count,
        CASE 
          WHEN EXISTS (
            SELECT 1 FROM marks 
            WHERE work_id = work_files.id AND author_mark = $1
          ) THEN true 
          ELSE false 
        END as already_graded
      FROM work_files work_files
      LEFT JOIN users u ON work_files.user_id = u.id
      LEFT JOIN marks m ON work_files.id = m.work_id
      WHERE work_files.user_id != $1 
      GROUP BY work_files.id, u.name
      ORDER BY marks_count ASC, RANDOM()
      LIMIT 20
    `;

    const result = await pool.query(query, [userId]);

    // Фильтруем работы, которые пользователь уже оценивал
    const filteredWorks = result.rows.filter((work) => !work.already_graded);

    res.json(filteredWorks);
  } catch (err) {
    console.error("Ошибка получения работ для оценки:", err);
    res.status(500).json({ error: "Ошибка сервера" }); // обработка ошибки
  }
});

// получаем уже поставленные оценки работе
app.get("/api/works/:id/marks", authMiddleware, async (req, res) => {
  try {
    const workId = req.params.id;

    const query = `
      SELECT 
        m.*,
        u.name as author_name
      FROM marks m
      LEFT JOIN users u ON m.author_mark = u.id
      WHERE m.work_id = $1
      ORDER BY m.created_date DESC
    `; // просто запрос в бд

    const result = await pool.query(query, [workId]);
    res.json(result.rows);
  } catch (err) {
    console.error("Ошибка получения оценок:", err);
    res.status(500).json({ error: "Ошибка сервера" }); // обработка ошибок
  }
});

// отправка оценки
app.post("/api/works/:id/grade", authMiddleware, async (req, res) => {
  try {
    const workId = req.params.id;
    const userId = req.user.id;
    const { mark, comment } = req.body; // считали данные запроса

    // работа существует и не принадлежит пользователю
    const workCheck = await pool.query(
      "SELECT * FROM work_files WHERE id = $1 AND user_id != $2",
      [workId, userId]
    );

    // работа ранее не была оценена текущим пользователем
    if (workCheck.rows.length === 0) {
      return res.status(404).json({
        error: "Работа не найдена или вы не можете оценить свою работу",
      });
    }

    // Проверяем не оценивал ли пользователь уже эту работу (в бд)
    const existingGrade = await pool.query(
      "SELECT * FROM marks WHERE work_id = $1 AND author_mark = $2",
      [workId, userId]
    );

    if (existingGrade.rows.length > 0) {
      return res.status(400).json({ error: "Вы уже оценили эту работу" });
    }

    // Вставляем оценку
    const result = await pool.query(
      `INSERT INTO marks (work_id, mark, comment, author_mark, created_date)
       VALUES ($1, $2, $3, $4, NOW())
       RETURNING *`,
      [workId, mark, comment, userId]
    );

    // Обновляем дату обновления работы
    await pool.query(
      "UPDATE work_files SET update_date = NOW() WHERE id = $1",
      [workId]
    );

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Ошибка сохранения оценки:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  } // обработка ошибки
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
