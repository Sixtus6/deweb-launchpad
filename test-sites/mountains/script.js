// Parallax: as you scroll, the mountains and clouds part and the title sinks behind the peak.
const layer = (id) => document.getElementById(id);
const mountainLeft = layer("mountain_left");
const mountainRight = layer("mountain_right");
const cloud1 = layer("clouds_1");
const cloud2 = layer("clouds_2");
const text = layer("text");
const man = layer("man");
const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let queued = false;
const update = () => {
  queued = false;
  const y = Math.min(window.scrollY, window.innerHeight);
  mountainLeft.style.transform = `translateX(${-y / 0.7}px)`;
  mountainRight.style.transform = `translateX(${y / 0.7}px)`;
  cloud1.style.transform = `translateX(${y * 2}px)`;
  cloud2.style.transform = `translateX(${-y * 2}px)`;
  text.style.transform = `translateY(${y}px)`;
  man.style.height = `${Math.max(window.innerHeight - y, 0)}px`;
};
if (!still) {
  window.addEventListener("scroll", () => {
    if (!queued) { queued = true; requestAnimationFrame(update); }
  }, { passive: true });
}
