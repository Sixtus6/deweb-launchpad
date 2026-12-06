// This year in the footer
document.querySelectorAll(".year").forEach((el) => { el.textContent = String(new Date().getFullYear()); });

// Phone menu
const menuBtn = document.getElementById("menu-btn");
const menu = document.getElementById("menu");
if (menuBtn && menu) {
  const setOpen = (open) => { menuBtn.setAttribute("aria-expanded", String(open)); menu.classList.toggle("open", open); };
  menuBtn.addEventListener("click", () => setOpen(menuBtn.getAttribute("aria-expanded") !== "true"));
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
}

// Timetable day tabs (click, or arrow keys)
const tabs = Array.from(document.querySelectorAll('.days [role="tab"]'));
const select = (tab) => {
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  });
};
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => select(tab));
  tab.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    select(next);
    next.focus();
  });
});
// open on today's day (Sunday shows Monday)
const today = ["t-mon", "t-mon", "t-tue", "t-wed", "t-thu", "t-fri", "t-sat"][new Date().getDay()];
const todayTab = document.getElementById(today);
if (todayTab) select(todayTab);
