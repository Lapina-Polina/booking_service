'use strict';

export const $ = (s, c = document) => c.querySelector(s);
export const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));

export const csrfToken = () => {
    const input = $('[name=csrfmiddlewaretoken]');
    if (input) return input.value;
    const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
};

export function safeFetch(url, options = {}) {
    const headers = { 'X-Requested-With': 'XMLHttpRequest', ...(options.headers || {}) };
    if (options.method && options.method.toUpperCase() !== 'GET' && !headers['X-CSRFToken']) {
        headers['X-CSRFToken'] = csrfToken();
    }
    const ctrl = new AbortController();
    const signal = options.signal || ctrl.signal;
    const timer = !options.signal ? setTimeout(() => ctrl.abort(), 15000) : null;
    return fetch(url, { ...options, headers, signal }).finally(() => {
        if (timer) clearTimeout(timer);
    });
}

export async function fetchJSON(url, options) {
    const res = await safeFetch(url, options);
    if (!res.ok) {
        let body = null;
        try { body = await res.json(); } catch (_) {}
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        err.body = body;
        throw err;
    }
    return res.json();
}

export async function fetchText(url, options) {
    const res = await safeFetch(url, options);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
}

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;