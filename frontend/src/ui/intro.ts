import introImg from '../assets/intro.jpg';
import introSound from '../assets/intro.wav';
import { el } from './dom';
import { showScreen, type Screen } from './screens';

const FADE_IN_MS = 900;
const HOLD_MS = 1800;
const FADE_OUT_MS = 1200;

export const introScreen: Screen = {
  mount(c) {
    const stage = el('div', 'intro');
    const img = el('img', 'intro-img');
    img.src = introImg;
    img.alt = '';
    img.draggable = false;
    stage.append(img);
    c.append(stage);

    const audio = new Audio(introSound);
    audio.preload = 'auto';
    audio.play().catch(() => {
      /* el navegador bloqueó el audio: la animación sigue sin sonido */
    });

    const timers: number[] = [];
    img.style.transition = `opacity ${FADE_IN_MS}ms ease-out`;
    requestAnimationFrame(() => requestAnimationFrame(() => (img.style.opacity = '1')));
    timers.push(
      window.setTimeout(() => {
        img.style.transition = `opacity ${FADE_OUT_MS}ms ease-in`;
        img.style.opacity = '0';
      }, FADE_IN_MS + HOLD_MS),
      window.setTimeout(() => showScreen('home'), FADE_IN_MS + HOLD_MS + FADE_OUT_MS)
    );

    return () => {
      timers.forEach(clearTimeout);
      audio.pause();
    };
  },
};