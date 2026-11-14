'use strict';
import { $$ } from './utils.js';

export function initPrefetch() {
    const seen = new Set();
    $$('a[href]').forEach(a => {
        const href = a.getAttribute('href');
        if (!href || href.startsWith('#') || href.startsWith('mailto:')) return;
        const url = new URL(href, location.href);
        if (url.origin !== location.origin) return;
        if (seen.has(url.href)) return;

        let timer;
        a.addEventListener('mouseenter', () => {
            timer = setTimeout(async () => {
                if (seen.has(url.href)) return;
                seen.add(url.href);
                try { await fetch(url.href, { credentials: 'same-origin' }); } catch (_) {}
            }, 80);
        }, { passive: true });
        a.addEventListener('mouseleave', () => clearTimeout(timer), { passive: true });
    });
}