'use strict';

/* ================================================================
   gallery.js — авто-карусель «Атмосфера»
   ----------------------------------------------------------------
   ИСПРАВЛЕНО:
   • Скорость 26 px/с была «черепашьей» (карточка = 15 секунд).
     Теперь 58 px/с.
   • Разгон 500 мс + ожидание 600 мс = 1.1 с до начала движения.
     Теперь 220 мс + 180 мс, и разгон стартует с 45% скорости.
   • Стык: смещение считалось как scrollWidth / 2, но у flex-ленты
     есть gap, и половина ширины не совпадала с позицией первой
     копии. На каждом обороте лента дёргалась на пол-зазора.
     Теперь смещение = offsetLeft первой карточки второй копии
     минус offsetLeft первой карточки — стык невидим.

   ОСТАЛЬНОЕ:
   • Скорость в px/сек, поправка на реальный dt кадра.
   • Пауза полностью гасит цикл, возобновление — ровно один цикл.
   • Остановка при наведении, фокусе, касании, колесе.
   • Отключается на тач-устройствах и при reduced-motion.
   • Дубликат помечен aria-hidden и выведен из Tab.
   ================================================================ */

const SPEED = 58;            // px в секунду
const RESUME_DELAY = 180;    // мс после ухода курсора
const RAMP = 220;            // мс разгона
const FLOOR = 0.45;          // стартовая доля скорости (без «раскачки»)

export function initGallery() {
    const track = document.querySelector('.gallery__track');
    if (!track || track.dataset.autoBound === '1') return;
    track.dataset.autoBound = '1';

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse = window.matchMedia('(hover: none)').matches;
    if (reduce || coarse) return;

    /* Прокрутка должна быть мгновенной: smooth-поведение
       заставило бы браузер анимировать каждое присвоение scrollLeft. */
    track.style.scrollBehavior = 'auto';

    /* Дубликат содержимого — стык не виден */
    const originals = Array.from(track.children);
    const count = originals.length;
    originals.forEach((node) => {
        const clone = node.cloneNode(true);
        clone.setAttribute('aria-hidden', 'true');
        clone.querySelectorAll('a, button, [tabindex]').forEach((el) => {
            el.setAttribute('tabindex', '-1');
            el.setAttribute('aria-hidden', 'true');
        });
        track.appendChild(clone);
    });

    /* Точное смещение цикла: позиция первой карточки второй копии
       минус позиция первой карточки первой копии. Учитывает gap. */
    let cycle = 0;
    const measure = () => {
        const kids = track.children;
        if (kids.length > count && kids[count]) {
            cycle = kids[count].offsetLeft - kids[0].offsetLeft;
        } else {
            cycle = track.scrollWidth / 2;
        }
    };
    measure();
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(track);
    window.addEventListener('load', measure, { once: true });

    let rafId = null;
    let paused = false;
    let pos = 0;
    let last = 0;
    let rampStart = 0;
    let resumeTimer = null;

    function tick(now) {
        rafId = null;
        if (paused) return;

        if (!last) last = now;
        const dt = Math.min(64, now - last);
        last = now;

        const t = Math.min(1, (now - rampStart) / RAMP);
        const eased = t * t * (3 - 2 * t);            /* smoothstep */
        const factor = FLOOR + (1 - FLOOR) * eased;   /* старт не с нуля */

        pos += (SPEED / 1000) * dt * factor;

        if (cycle > 0) {
            if (pos >= cycle) pos -= cycle;
            if (pos < 0) pos += cycle;
        }

        track.scrollLeft = pos;
        rafId = requestAnimationFrame(tick);
    }

    function start() {
        if (rafId !== null || paused) return;
        last = 0;
        rampStart = performance.now();
        rafId = requestAnimationFrame(tick);
    }

    function stop() {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = null;
        last = 0;
    }

    function pause() {
        paused = true;
        clearTimeout(resumeTimer);
        stop();
    }

    function resumeSoon() {
        clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => {
            paused = false;
            pos = track.scrollLeft;   /* подхватываем ручную прокрутку */
            start();
        }, RESUME_DELAY);
    }

    ['pointerenter', 'focusin', 'pointerdown', 'wheel', 'touchstart'].forEach((evt) => {
        track.addEventListener(evt, pause, { passive: true });
    });

    ['pointerleave', 'focusout', 'pointerup', 'touchend'].forEach((evt) => {
        track.addEventListener(evt, resumeSoon, { passive: true });
    });

    /* Пользователь прокрутил сам — синхронизируем позицию */
    track.addEventListener('scroll', () => {
        if (paused) pos = track.scrollLeft;
    }, { passive: true });

    /* Курсор ушёл из окна — pointerleave мог не сработать */
    document.addEventListener('mouseleave', () => {
        if (paused) resumeSoon();
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stop();
        else if (!paused) start();
    });

    start();
}
