// Code for the main page (10-2-101.tapekit.org/): the "Contact us" form under the plans.
// The main page must fit in one 24,000-byte chunk, so it loads this from launchpad/home.js (same container).
import { startContact } from "./contact";

// "Join the waitlist" / "Ask for your building" pre-select the matching topic, then the link scrolls to the form.
for (const link of document.querySelectorAll<HTMLAnchorElement>("a[data-topic]")) {
  link.addEventListener("click", () => {
    const select = document.getElementById("contact-topic") as HTMLSelectElement | null;
    if (select) select.value = link.dataset.topic ?? select.value;
    setTimeout(() => document.getElementById("contact-body")?.focus({ preventScroll: true }), 400);
  });
}

startContact();
