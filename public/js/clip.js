// The scanner clip on the home page. It never starts by itself: one button plays it, a tap on the picture pauses it.
// Without this script the browser's own controls are there instead.
(() => {
  const video = document.getElementById('door-clip');
  const button = document.querySelector('.clip-play');
  if (!video || !button) return;
  video.controls = false;
  button.hidden = false;
  const rest = (text) => { button.textContent = text; button.hidden = false; };
  video.addEventListener('play', () => { button.hidden = true; });
  video.addEventListener('pause', () => { if (!video.ended) rest('Keep watching'); });
  video.addEventListener('ended', () => rest('Watch again'));
  video.addEventListener('click', () => { if (!video.paused) video.pause(); });
  button.addEventListener('click', () => {
    const p = video.play();
    if (p) p.catch(() => { video.controls = true; button.hidden = true; });
  });
})();
