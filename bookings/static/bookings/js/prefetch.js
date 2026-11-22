'use strict';
import { safeFetch } from './utils.js';

const prefetched = new Set();
const timers = new WeakMap();
const queue = [];
let active = 0;
let bound = false;

const MAX_CONCURRENT = 3;
const DELAY_MS = 80;

/** Ссылки, которые префетчить нельзя или бессмысленно. */
function shouldSkip(a) {
    const href = a.getAttribute('href');
    if (!href) return true;
    if (href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return true;
    if (a.dataset.prefetch === 'false') return true;
    if (a.hasAttribute('download')) return true;
    if (a.target === '_blank') return true;

    let url;
    try { url = new URL(href, location.href); } catch (_) { return true; }

    if (url.origin !== location.origin) return true;
    if (url.pathname === location.pathname && url.search === location.search) return true;

    // Действия, которые меняют состояние на сервере
    if (/\/(logout|cancel|delete|confirm)\b/i.test(url.pathname)) return true;

    return false;
}

function pump() {
    while (active < MAX_CONCURRENT && queue.length) {
        const url = queue.shift();
        if (prefetched.has(url)) continue;

        prefetched.add(url);
        active += 1;

        safeFetch(url, { credentials: 'same-origin' })
            .catch(() => {})
            .finally(() => {
                active -= 1;
                pump();
            });
    }
}

function schedule(url) {
    if (prefetched.has(url) || queue.includes(url)) return;
    queue.push(url);
    pump();
}

export function initPrefetch() {
    if (bound) return;
    bound = true;

    // Делегирование на document: работает и для карточек,
    // подгруженных через AJAX, без повторной инициализации.
    document.addEventListener('mouseover', (e) => {
        const a = e.target.closest('a[href]');
        if (!a || shouldSkip(a)) return;

        const url = new URL(a.getAttribute('href'), location.href).href;
        clearTimeout(timers.get(a));
        timers.set(a, setTimeout(() => schedule(url), DELAY_MS));
    }, { passive: true });

    document.addEventListener('mouseout', (e) => {
        const a = e.target.closest('a[href]');
        if (!a) return;
        clearTimeout(timers.get(a));
        timers.delete(a);
    }, { passive: true });

    // Клавиатурные пользователи
    document.addEventListener('focusin', (e) => {
        const a = e.target.closest('a[href]');
        if (!a || shouldSkip(a)) return;
        schedule(new URL(a.getAttribute('href'), location.href).href);
    });
}
