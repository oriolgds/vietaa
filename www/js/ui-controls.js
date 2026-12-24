export function positionIndicator(segEl) {
  if (!segEl) return;
  const indicator = segEl.querySelector(".seg-indicator");
  const activeBtn = segEl.querySelector(".seg-btn.active");
  if (!indicator || !activeBtn) return;
  const width = activeBtn.offsetWidth;
  const left = activeBtn.offsetLeft;
  if (width === 0) return;
  indicator.style.width = `${width}px`;
  indicator.style.transform = `translate3d(${left}px, 0, 0)`;
  indicator.style.opacity = "1";
}

export function syncSegmented(segEl, value, dataKey) {
  if (!segEl) return;
  segEl.querySelectorAll(".seg-btn").forEach((btn) => {
    const isMatch = btn.dataset[dataKey] === value;
    btn.classList.toggle("active", isMatch);
    btn.setAttribute("aria-pressed", String(isMatch));
  });
  positionIndicator(segEl);
}
