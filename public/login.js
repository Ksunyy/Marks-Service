document.getElementById("loginBtn").onclick = async () => {
  const name = document.getElementById("loginName").value;
  const password = document.getElementById("loginPassword").value;

  const res = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, password }),
  });
  const data = await res.json();
  if (res.ok) {
    alert("Вход выполнен!");
    window.location.href = "/index.html"; // перейти на страницу загрузки
  } else {
    alert(data.error);
  }
};

document.getElementById("registerBtn").onclick = async () => {
  const name = document.getElementById("loginName").value;
  const password = document.getElementById("loginPassword").value;

  const res = await fetch("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, password }),
  });
  const data = await res.json();
  if (res.ok) alert("Регистрация прошла успешно!");
  else alert(data.error);
};
