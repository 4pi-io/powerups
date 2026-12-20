// Runs inside the website. `__4pi_powerup` is the only way to talk to 4Pi.
const pu = __4pi_powerup;

pu.onControl((name) => {
  if (name !== "capture") return;
  const text = String(window.getSelection() || "").trim();
  if (!text) {
    pu.setState({ status: "Select some text first" });
    return;
  }
  pu.send("capture", { title: document.title, text, url: location.href });
  pu.setState({ status: "Captured" });
});

document.addEventListener("selectionchange", () => {
  pu.setState({ status: String(window.getSelection() || "").trim() ? "Ready" : "Select some text" });
}, { signal: pu.signal });
