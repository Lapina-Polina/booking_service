'use strict';

/* ================================================================
   motion.js — появление блоков при скролле
   ----------------------------------------------------------------
   Принципы (почему так, а не иначе):

   1. Класс .js-reveal навешивает ТОЛЬКО этот файл. Если скрипт
      не выполнился — контент виден сразу. Страница не может
      остаться пустой.

   2. Анимируются только opacity и transform. Оба живут
      на композиторе: ни одной перерисовки layout за кадр.

   3. Никаких scroll-листенеров. IntersectionObserver считает
      пересечение на стороне браузера и не блокирует поток.

   4. rootMargin -80px снизу: блок начинает появляться чуть
      раньше, чем докатился до низа экрана. Это и даёт ощущение
      «само всплыло», а не «допрыгнуло, когда уже видно».

   5. h1 не анимируется — это LCP-элемент. Показывать его
      сразу быстрее, чем красиво.
   ================================================================ */

let io = null;

/* Одиночные блоки: появляются целиком */
const SINGLE = [
    '.hero .subtitle',
    '.hero-actions',
    '.section__head',
    '.rooms-header',
    '.card',
    '.dayrail',
    '.booking',
    '.gallery__head',
].join(',');

/* Группы: дети появляются каскадом */
const STAGGER = [
    '.step-grid',
    '.spec-grid',
    '.rooms-grid',
    '.how-it-works-grid',
].join(',');

function onIntersect(entries) {
    entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-revealed');
        io.unobserve(entry.target);
    });
}

function ensureObserver() {
    if (io) return io;

    io = new IntersectionObserver(onIntersect, {
        root: null,
        /* срабатывает, когда блок поднялся на 80px выше низа экрана */
        rootMargin: '0px 0px -80px 0px',
        threshold: 0.01,
    });

    return io;
}

/**
 * Идемпотентна: повторный вызов (после AJAX-поиска) обрабатывает
 * только новые элементы. Уже показанные не трогает — иначе они
 * мигали бы при каждом обновлении списка.
 */
export function initReveal() {
    if (!('IntersectionObserver' in window)) return;

    ensureObserver();

    document.querySelectorAll(STAGGER).forEach((grid) => {
        const isNew = grid.dataset.reveal !== '1';

        if (isNew) {
            grid.dataset.reveal = '1';
            grid.classList.add('js-reveal-stagger');
        }

        /* индексы пересчитываем всегда: после AJAX-поиска в сетке
           новые карточки, и каскад должен считаться заново */
        Array.from(grid.children).forEach((child, index) => {
            /* индекс ограничен: 9-й элемент и дальше ждут столько же,
               сколько 9-й — иначе каскад растягивается на секунды */
            child.style.setProperty('--reveal-i', String(Math.min(index, 8)));
        });

        if (isNew) io.observe(grid);
    });

    document.querySelectorAll(SINGLE).forEach((el) => {
        if (el.dataset.reveal === '1') return;
        if (el.closest('.js-reveal-stagger')) return;

        el.dataset.reveal = '1';
        el.classList.add('js-reveal');
        io.observe(el);
    });
}

/**
 * Показать всё сразу без анимации.
 * Нужна при восстановлении позиции скролла: пользователь вернулся
 * на то же место, «всплывать» там нечему.
 */
export function revealAll() {
    document.documentElement.classList.add('no-reveal');
}
