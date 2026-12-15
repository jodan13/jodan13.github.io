"use strict";

const anchors = document.querySelectorAll('a[href^="#"]');

for (const anchor of anchors) {
  anchor.addEventListener("click", function(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

    const fragment = anchor.getAttribute("href");
    if (!fragment || fragment.length < 2) return;

    const target = document.getElementById(fragment.slice(1));
    if (!target) return;

    e.preventDefault();
    target.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start"
    });
  });
}
window.addEventListener("DOMContentLoaded", () => {
  const menu = document.querySelector(".menu"),
    menuItem = document.querySelectorAll(".menu_item"),
    hamburger = document.querySelector(".hamburger");

  function setMenu(open) {
    hamburger.setAttribute("aria-expanded", String(open));
    menu.classList.toggle("menu_active", open);
  }

  hamburger.addEventListener("click", () => setMenu(!menu.classList.contains("menu_active")));
  menuItem.forEach(item => item.addEventListener("click", () => setMenu(false)));
  window.addEventListener("scroll", () => {
    if (menu.classList.contains("menu_active")) setMenu(false);
  }, { passive: true });
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.classList.contains("menu_active")) {
      setMenu(false);
      hamburger.focus();
    }
  });
});
