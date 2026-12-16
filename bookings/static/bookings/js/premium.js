'use strict';

/* ================================================================
   premium.js — эффекты движения
   ----------------------------------------------------------------
   ВЛАДЕЛЕЦ: прожектор за курсором, наклон карточек, магнитные
   кнопки, полоса прогресса скролла.

   ЧЕГО ЗДЕСЬ НЕТ И ПОЧЕМУ:
   • Шапка при скролле — владелец ui.js (initHeaderScroll).
     Раньше два модуля вешали scroll-листенер на одно действие.
   • Появление блоков — владелец motion.js.
   • Магнит — только заливные синие кнопки. Белые (.btn-outline),
     текстовые (.btn-reset-filters, .btn-cal-nav) и красная
     (.btn--danger) не двигаются вообще.

   ВСЕ записи transform идут через requestAnimationFrame:
   одна запись на кадр вместо сотни на событие mousemove.
   ================================================================ */

(function () {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isTouch = window.matchMedia('(hover: none)').matches;

    /* ---------- 1. ПРОЖЕКТОР ЗА КУРСОРОМ ---------- */
    function initSpotlight() {
        if (reduced || isTouch) return;

        const root = document.documentElement;
        let tx = window.innerWidth * 0.5;
        let ty = window.innerHeight * 0.2;
        let x = tx;
        let y = ty;
        let raf = null;

        root.style.setProperty('--sx', tx + 'px');
        root.style.setProperty('--sy', ty + 'px');

        function loop() {
            x += (tx - x) * 0.085;
            y += (ty - y) * 0.085;
            root.style.setProperty('--sx', x.toFixed(1) + 'px');
            root.style.setProperty('--sy', y.toFixed(1) + 'px');

            if (Math.abs(tx - x) > 0.4 || Math.abs(ty - y) > 0.4) {
                raf = requestAnimationFrame(loop);
            } else {
                raf = null;
            }
        }

        document.addEventListener('mousemove', (e) => {
            tx = e.clientX;
            ty = e.clientY;
            if (!raf) raf = requestAnimationFrame(loop);
        }, { passive: true });
    }

    /* ---------- 2. НАКЛОН КАРТОЧЕК ---------- */
    function initCardTilt() {
        if (reduced || isTouch) return;

        const MAX = 5; /* градусов */

        document.querySelectorAll('.room-card').forEach((card) => {
            if (card.dataset.tiltBound === '1') return;
            card.dataset.tiltBound = '1';

            let raf = null;
            let rx = 0;
            let ry = 0;
            let tRx = 0;
            let tRy = 0;

            function apply() {
                rx += (tRx - rx) * 0.14;
                ry += (tRy - ry) * 0.14;

                /* Затухло — снимаем инлайн-стиль полностью.
                   Раньше здесь оставался translateY(-5px), и карточка
                   навсегда оставалась приподнятой после ухода курсора. */
                if (Math.abs(rx) < 0.01 && Math.abs(ry) < 0.01) {
                    rx = 0;
                    ry = 0;
                    card.style.transform = '';
                    raf = null;
                    return;
                }

                card.style.transform =
                    'perspective(1400px) rotateX(' + rx.toFixed(2) + 'deg) ' +
                    'rotateY(' + ry.toFixed(2) + 'deg)';

                raf = requestAnimationFrame(apply);
            }

            card.addEventListener('mousemove', (e) => {
                const r = card.getBoundingClientRect();
                const px = (e.clientX - r.left) / r.width;
                const py = (e.clientY - r.top) / r.height;

                /* Свет внутри карточки — читает CSS (.room-card::before) */
                card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
                card.style.setProperty('--my', (py * 100).toFixed(1) + '%');

                tRy = (px - 0.5) * 2 * MAX;
                tRx = -(py - 0.5) * 2 * MAX;

                if (!raf) raf = requestAnimationFrame(apply);
            }, { passive: true });

            card.addEventListener('mouseleave', () => {
                tRx = 0;
                tRy = 0;
                if (!raf) raf = requestAnimationFrame(apply);
            }, { passive: true });
        });
    }

    /* ---------- 3. МАГНИТНЫЕ КНОПКИ ----------
       Только заливные синие. .btn-book-room исключён: в разметке
       он размечен как "btn btn-outline btn-book-room", то есть белый. */
    const MAGNET_SELECTOR = [
        '.btn-submit',
        '.booking-form button[type="submit"]',
        '.btn:not(.btn-outline):not(.btn--ghost):not(.btn-action):not(.btn-reset-filters):not(.btn-cal-nav):not(.btn-book-room):not(.btn--danger)',
    ].join(',');

    function initMagnetic() {
        if (reduced || isTouch) return;

        const STRENGTH = 0.22;
        const LIMIT = 6;

        document.querySelectorAll(MAGNET_SELECTOR).forEach((btn) => {
            if (btn.dataset.magnetBound === '1') return;
            btn.dataset.magnetBound = '1';

            let raf = null;
            let tx = 0;
            let ty = 0;

            function apply() {
                raf = null;
                btn.style.transform =
                    'translate(' + tx.toFixed(1) + 'px, ' + ty.toFixed(1) + 'px)';
            }

            btn.addEventListener('mousemove', (e) => {
                const r = btn.getBoundingClientRect();
                const dx = (e.clientX - r.left - r.width / 2) * STRENGTH;
                const dy = (e.clientY - r.top - r.height / 2) * STRENGTH;
                tx = Math.max(-LIMIT, Math.min(LIMIT, dx));
                ty = Math.max(-LIMIT, Math.min(LIMIT, dy));
                if (!raf) raf = requestAnimationFrame(apply);
            }, { passive: true });

            btn.addEventListener('mouseleave', () => {
                if (raf) {
                    cancelAnimationFrame(raf);
                    raf = null;
                }
                tx = 0;
                ty = 0;
                btn.style.transform = '';
            }, { passive: true });
        });
    }

    /* ---------- 4. ПОЛОСА ПРОГРЕССА СКРОЛЛА ----------
       Пишем scaleX, а не width: в CSS у полосы transform: scaleX(0),
       и инлайн width его не отменял — полоса была невидима всегда. */
    function initScrollProgress() {
        let bar = document.querySelector('.scroll-progress');

        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'scroll-progress';
            bar.setAttribute('aria-hidden', 'true');
            document.body.appendChild(bar);
        }

        let ticking = false;

        function update() {
            const h = document.documentElement.scrollHeight - window.innerHeight;
            const p = h > 0 ? Math.min(1, Math.max(0, window.scrollY / h)) : 0;
            bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
            ticking = false;
        }

        window.addEventListener('scroll', () => {
            if (!ticking) {
                requestAnimationFrame(update);
                ticking = true;
            }
        }, { passive: true });

        window.addEventListener('resize', update, { passive: true });
        update();
    }

    /* ---------- 5. ПОСЛЕ AJAX ----------
       Поиск перерисовывает карточки — перевешиваем эффекты на новые. */
    function refreshEffects() {
        initCardTilt();
        initMagnetic();
    }
    document.addEventListener('search:updated', refreshEffects);

    /* ---------- ЗАПУСК ---------- */
    function boot() {
        initSpotlight();
        initCardTilt();
        initMagnetic();
        initScrollProgress();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
