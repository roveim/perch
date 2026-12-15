try {
  var t = localStorage.getItem("perchTheme");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch {}
