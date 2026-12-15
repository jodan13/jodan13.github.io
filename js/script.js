"use strict";

const menu = document.querySelector(".menu");
const hamburger = document.querySelector(".hamburger");
const navigation = hamburger.closest("nav");

function setMenu(open) {
  hamburger.setAttribute("aria-expanded", String(open));
  menu.classList.toggle("menu_active", open);
}

function closeMenu() {
  if (menu.classList.contains("menu_active")) setMenu(false);
}

// Native anchors keep keyboard focus, URL fragments and Back navigation in sync.
hamburger.addEventListener("click", () => setMenu(!menu.classList.contains("menu_active")));
menu.addEventListener("click", closeMenu);
navigation.addEventListener("focusout", event => {
  if (event.relatedTarget && !navigation.contains(event.relatedTarget)) closeMenu();
});
document.addEventListener("click", event => {
  if (!navigation.contains(event.target)) closeMenu();
});
window.addEventListener("scroll", closeMenu, { passive: true });
window.addEventListener("keydown", event => {
  if (event.key === "Escape" && menu.classList.contains("menu_active")) {
    closeMenu();
    hamburger.focus();
  }
});
