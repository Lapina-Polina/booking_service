/* ================================================================
   premium.js — премиальные эффекты
   ----------------------------------------------------------------
   Подключается в base.html перед </body>:
     <script src="{% static 'bookings/js/premium.js' %}" defer></script>

   Ничего не ломает: каждый эффект обёрнут в проверку наличия элемента.
   Уважает prefers-reduced-motion и отключается на тач-устройствах.
   ================================================================ */
'use strict';

(function () {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isTouch = window.matchMedia('(hover: none)').matches;

    /* ---------- 1. ПРОЖЕКТОР ЗА КУРСОРОМ ---------- */
    function initSpotlight() {
        if (reduced || isTouch) return;

        const root = document.documentElement;
        let tx = window.innerWidth * 0.5;
        let ty = window.innerHeight * 0.2;
        let x = tx, y = ty;
        let raf = null;

        root.style.setProperty('--sx', tx + 'px');
        root.style.setProperty('--sy', ty + 'px');

        function loop() {
            // инерция: свет догоняет курсор, а не липнет к нему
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

    /* ---------- 2. НАКЛОН КАРТОЧЕК ВСЛЕД ЗА КУРСОРОМ ---------- */
    function initCardTilt() {
        if (reduced || isTouch) return;

        const MAX = 5; // градусов

        document.querySelectorAll('.room-card').forEach((card) => {
            if (card.dataset.tiltBound === '1') return;
            card.dataset.tiltBound = '1';

            let raf = null;
            let rx = 0, ry = 0, tRx = 0, tRy = 0;

            function apply() {
                rx += (tRx - rx) * 0.14;
                ry += (tRy - ry) * 0.14;

                card.style.transform =
                    `perspective(1400px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-5px)`;

                if (Math.abs(tRx - rx) > 0.02 || Math.abs(tRy - ry) > 0.02) {
                    raf = requestAnimationFrame(apply);
                } else {
                    raf = null;
                }
            }

            card.addEventListener('mousemove', (e) => {
                const r = card.getBoundingClientRect();
                const px = (e.clientX - r.left) / r.width;
                const py = (e.clientY - r.top) / r.height;

                // свет внутри карточки
                card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
                card.style.setProperty('--my', (py * 100).toFixed(1) + '%');

                tRy = (px - 0.5) * 2 * MAX;
                tRx = -(py - 0.5) * 2 * MAX;

                if (!raf) raf = requestAnimationFrame(apply);
            }, { passive: true });

            card.addEventListener('mouseleave', () => {
                tRx = 0; tRy = 0;
                card.style.transform = '';
                if (!raf) raf = requestAnimationFrame(apply);
            }, { passive: true });
        });
    }

    /* ---------- 3. МАГНИТНЫЕ КНОПКИ ---------- */
    function initMagnetic() {
        if (reduced || isTouch) return;
        const STRENGTH = 0.22;
        const LIMIT = 6;

        document.querySelectorAll('.btn, .btn-cal-nav').forEach((btn) => {
            if (btn.dataset.magnetBound === '1') return;
            btn.dataset.magnetBound = '1';

            btn.addEventListener('mousemove', (e) => {
                const r = btn.getBoundingClientRect();
                const dx = (e.clientX - r.left - r.width / 2) * STRENGTH;
                const dy = (e.clientY - r.top - r.height / 2) * STRENGTH;
                btn.style.transform =
                    `translate(${Math.max(-LIMIT, Math.min(LIMIT, dx)).toFixed(1)}px, ` +
                    `${Math.max(-LIMIT, Math.min(LIMIT, dy)).toFixed(1)}px)`;
            }, { passive: true });

            btn.addEventListener('mouseleave', () => {
                btn.style.transform = '';
            }, { passive: true });
        });
    }

    /* ---------- 4. ПРОГРЕСС СКРОЛЛА ---------- */
    function initScrollProgress() {
        if (document.querySelector('.scroll-progress')) return;

        const bar = document.createElement('div');
        bar.className = 'scroll-progress';
        bar.setAttribute('aria-hidden', 'true');
        document.body.appendChild(bar);

        let ticking = false;
        function update() {
            const h = document.documentElement.scrollHeight - window.innerHeight;
            const p = h > 0 ? (window.scrollY / h) * 100 : 0;
            bar.style.width = Math.min(100, Math.max(0, p)) + '%';
            ticking = false;
        }

        window.addEventListener('scroll', () => {
            if (!ticking) {
                requestAnimationFrame(update);
                ticking = true;
            }
        }, { passive: true });

        update();
    }

    /* ---------- 5. ГРАНИЦА У ШАПКИ ПРИ СКРОЛЛЕ ---------- */
    function initHeaderBorder() {
        const header = document.querySelector('.vk-header');
        if (!header) return;

        let ticking = false;
        function update() {
            header.classList.toggle('is-scrolled', window.scrollY > 12);
            ticking = false;
        }

        window.addEventListener('scroll', () => {
            if (!ticking) {
                requestAnimationFrame(update);
                ticking = true;
            }
        }, { passive: true });

        update();
    }

    /* ---------- 6. ПЛАВНОЕ ПОЯВЛЕНИЕ НОВЫХ КАРТОЧЕК ---------- */
    // После AJAX-поиска карточки создаются заново — перевешиваем эффекты.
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
        initHeaderBorder();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
