(() => {
  const trace = document.querySelector('.trace');
  const graph = trace.querySelector('[data-rollout-graph]');
  const canvas = graph.querySelector('canvas');
  const context = canvas.getContext('2d');
  const entry = graph.querySelector('.trace-entry');
  const stable = graph.querySelector('.trace-target.stable');
  const canary = graph.querySelector('.trace-target.canary');
  const stableShare = graph.querySelector('[data-stable-share]');
  const canaryShare = graph.querySelector('[data-canary-share]');
  const eventText = trace.querySelector('[data-rollout-event]');
  const play = trace.querySelector('[data-rollout-play]');
  const stages = [...trace.querySelectorAll('[data-rollout-stage]')];

  const sequence = [
    { canary: 20, status: 'shift', event: 'Argo Rollouts routes 20% of traffic to the canary.' },
    { canary: 50, status: 'analysis', event: 'Traffic reaches a 50/50 split and the AnalysisRun starts.' },
    { canary: 50, status: 'breach', event: 'Prometheus detects a breach of the 1% error-rate SLO.' },
    { canary: 0, status: 'rollback', event: 'Argo Rollouts aborts and returns all traffic to stable.' },
  ];
  const styles = getComputedStyle(document.documentElement);
  const variable = (name) => styles.getPropertyValue(name).trim();
  const palette = {
    stable: { line: variable('--mint'), halo: variable('--mint-halo') },
    canary: { line: variable('--amber'), halo: variable('--amber-halo') },
    breach: { line: variable('--danger'), halo: variable('--danger-halo') },
    inactive: { line: variable('--dim-path'), halo: variable('--dim-path') },
  };
  const packet = variable('--white');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let current = 0;
  let timer;
  let frame;
  let inView = false;
  let routes = [];

  function layout() {
    if (!context) return;
    const bounds = graph.getBoundingClientRect();
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    canvas.width = Math.round(bounds.width * dpr);
    canvas.height = Math.round(bounds.height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);

    const origin = entry.getBoundingClientRect();
    const startX = origin.right - bounds.left;
    const startY = origin.top + origin.height / 2 - bounds.top;
    routes = [stable, canary].map((target) => {
      const rect = target.getBoundingClientRect();
      const endX = rect.left - bounds.left;
      const endY = rect.top + rect.height / 2 - bounds.top;
      const elbow = startX + (endX - startX) * 0.53;
      return { startX, startY, endX, endY, elbow };
    });
    render(performance.now());
  }

  function drawRoute(route, share, colors, time) {
    const { startX, startY, endX, endY, elbow } = route;
    context.beginPath();
    context.moveTo(startX, startY);
    context.bezierCurveTo(elbow, startY, elbow, endY, endX, endY);
    context.lineCap = 'round';
    context.strokeStyle = colors.halo;
    context.lineWidth = share ? 8 + 0.10 * share : 2;
    context.stroke();
    context.strokeStyle = colors.line;
    context.lineWidth = share ? 1.5 + 0.055 * share : 1;
    context.stroke();
    if (!share) return;

    // Particle count follows the traffic share. The curve itself stays legible without motion.
    const count = Math.max(2, Math.round(share / 11));
    const offset = reducedMotion.matches ? 0 : time / 3200;
    context.fillStyle = packet;
    for (let index = 0; index < count; index++) {
      const t = (index / count + offset) % 1;
      const u = 1 - t;
      const x = u ** 3 * startX + 3 * t * u * elbow + t ** 3 * endX;
      const y = u ** 2 * (1 + 2 * t) * startY + t ** 2 * (3 - 2 * t) * endY;
      context.globalAlpha = Math.min(1, 8 * t, 8 * u);
      context.beginPath();
      context.arc(x, y, share > 60 ? 3 : 2.3, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function render(now) {
    if (!context || routes.length !== 2) return;
    const state = sequence[current];
    context.clearRect(0, 0, graph.clientWidth, graph.clientHeight);
    const canaryColor = state.canary === 0 ? palette.inactive : state.status === 'breach' ? palette.breach : palette.canary;
    drawRoute(routes[0], 100 - state.canary, palette.stable, now);
    drawRoute(routes[1], state.canary, canaryColor, now);
  }

  function animate(now) {
    render(now);
    frame = requestAnimationFrame(animate);
  }

  function syncMotion() {
    cancelAnimationFrame(frame);
    if (!context || document.hidden || !inView) return;
    if (reducedMotion.matches) render(performance.now());
    else frame = requestAnimationFrame(animate);
  }

  function showStage(index) {
    current = index;
    const state = sequence[index];
    stableShare.textContent = (100 - state.canary) + '%';
    canaryShare.textContent = state.canary + '%';
    trace.dataset.status = state.status;
    trace.style.setProperty('--stable-share', String((100 - state.canary) / 100));
    trace.style.setProperty('--canary-share', String(state.canary / 100));
    eventText.textContent = state.event;
    for (const button of stages) button.setAttribute('aria-pressed', String(Number(button.dataset.rolloutStage) === index));
    render(performance.now());
  }

  function stopPlayback() {
    clearInterval(timer);
    timer = undefined;
    play.textContent = current === sequence.length - 1 ? 'Replay sequence' : 'Play sequence';
  }

  for (const button of stages) {
    button.addEventListener('click', () => {
      showStage(Number(button.dataset.rolloutStage));
      stopPlayback();
    });
  }

  play.addEventListener('click', () => {
    if (timer) {
      stopPlayback();
      return;
    }
    if (current === sequence.length - 1) showStage(0);
    play.textContent = 'Pause sequence';
    timer = setInterval(() => {
      showStage(current + 1);
      if (current === sequence.length - 1) stopPlayback();
    }, 1800);
  });

  trace.querySelector('.trace-stages').hidden = false;
  play.hidden = false;
  showStage(0);

  const mobileNav = document.querySelector('.mobile-links');
  mobileNav.addEventListener('click', (event) => {
    if (event.target.closest('a')) mobileNav.open = false;
  });
  mobileNav.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !mobileNav.open) return;
    mobileNav.open = false;
    mobileNav.querySelector('summary').focus();
  });

  if (context) {
    layout();
    new ResizeObserver(layout).observe(graph);
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncMotion();
    }).observe(graph);
    reducedMotion.addEventListener('change', syncMotion);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && timer) stopPlayback();
    syncMotion();
  });
})();
