// Hidden theme menu, opened by six quick taps on the background.

export function closeThemeMenu() {
  const menu = document.getElementById("theme-menu");
  if (menu) menu.hidden = true;
}

export function openThemeMenu(themes) {
  let menu = document.getElementById("theme-menu");
  if (menu) {
    menu.hidden = false;
    return;
  }

  menu = document.createElement("div");
  menu.id = "theme-menu";
  menu.className = "theme-menu";

  const list = document.createElement("div");
  list.className = "theme-list";

  for (const tag of ["all", ...Object.keys(themes)]) {
    const link = document.createElement("a");
    link.className = "chunky theme-link";
    link.href = `#${encodeURIComponent(tag)}`;
    link.textContent = `#${tag}`;
    list.appendChild(link);
  }

  const close = document.createElement("button");
  close.className = "chunky theme-close";
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.innerHTML = "<span>×</span>";
  close.addEventListener("click", closeThemeMenu);

  menu.append(list, close);
  document.body.appendChild(menu);
}
