document.addEventListener("DOMContentLoaded", function() {
    // --- КАСТОМНЫЙ СЕЛЕКТ (ТОЧНО КАК НА ГЛАВНОЙ) ---
    document.querySelectorAll('select').forEach(select => {
        if (select.closest('.custom-select-wrapper')) return;

        const wrapper = document.createElement('div');
        wrapper.className = 'custom-select-wrapper';
        const trigger = document.createElement('div');
        trigger.className = 'custom-select-trigger';

        let selectedText = select.options[select.selectedIndex]?.text || '';
        if (!select.value) {
            selectedText = 'Выберите переговорную';
        }

        trigger.innerHTML = `<span>${selectedText}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

        const optionsList = document.createElement('div');
        optionsList.className = 'custom-options';

        Array.from(select.options).forEach((opt, index) => {
            // Пропускаем пустые опции (убирает "Select an option" и "---------")
            if (!opt.value || opt.text.includes('Select an option') || opt.text.includes('---------') || opt.text.trim() === '') return;

            const optionDiv = document.createElement('div');
            optionDiv.className = 'custom-option';
            if (index === select.selectedIndex) optionDiv.classList.add('selected');
            optionDiv.innerHTML = opt.text;

            optionDiv.addEventListener('click', () => {
                select.selectedIndex = index;
                trigger.querySelector('span').innerText = opt.text;
                optionsList.querySelectorAll('.custom-option').forEach(o => o.classList.remove('selected'));
                optionDiv.classList.add('selected');
                wrapper.classList.remove('open');
            });
            optionsList.appendChild(optionDiv);
        });

        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            document.querySelectorAll('.custom-select-wrapper').forEach(w => { if(w !== wrapper) w.classList.remove('open'); });
            wrapper.classList.toggle('open');
        });

        select.style.display = 'none';
        wrapper.appendChild(trigger);
        wrapper.appendChild(optionsList);
        select.parentNode.insertBefore(wrapper, select.nextSibling);
    });

    document.addEventListener('click', () => {
        document.querySelectorAll('.custom-select-wrapper').forEach(w => {
            w.classList.remove('open');
        });
    });

    // --- КАЛЕНДАРЬ И ВРЕМЯ (ТОЧНО КАК НА ГЛАВНОЙ) ---
    const datePicker = document.getElementById('date-picker');
    const startPicker = document.getElementById('start-picker');
    const endPicker = document.getElementById('end-picker');
    const startInput = document.querySelector('#id_start_time');
    const endInput = document.querySelector('#id_end_time');

    if (!datePicker || !startPicker || !endPicker) return;

    let currentStart = startInput ? startInput.value : null;
    let currentEnd = endInput ? endInput.value : null;

    let selectedDate = new Date();
    let selectedStart = "10:00";
    let selectedEnd = "11:00";

    function parseDate(str) {
        if (!str) return null;
        let d = new Date(str);
        return isNaN(d.getTime()) ? null : d;
    }

    if (currentStart) {
        let parts = currentStart.split('T');
        if (parts.length === 2) {
            let d = parseDate(parts[0]); if (d) selectedDate = d;
            selectedStart = parts[1].substring(0, 5);
        } else {
            let spaceParts = currentStart.split(' ');
            if (spaceParts.length === 2) {
                let d = parseDate(spaceParts[0]); if (d) selectedDate = d;
                selectedStart = spaceParts[1].substring(0, 5);
            }
        }
    }
    if (currentEnd) {
        let parts = currentEnd.split('T');
        if (parts.length === 2) {
            selectedEnd = parts[1].substring(0, 5);
        } else {
            let spaceParts = currentEnd.split(' ');
            if (spaceParts.length === 2) {
                selectedEnd = spaceParts[1].substring(0, 5);
            }
        }
    }

    const daysOfWeek = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];
    const startHours = Array.from({length: 15}, (_, i) => i + 8);
    const endHours = Array.from({length: 15}, (_, i) => i + 9);

    function formatDate(dateObj) {
        let yyyy = dateObj.getFullYear();
        let mm = String(dateObj.getMonth() + 1).padStart(2, '0');
        let dd = String(dateObj.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }

    function renderPickers() {
        datePicker.innerHTML = '';
        startPicker.innerHTML = '';
        endPicker.innerHTML = '';

        let today = new Date();
        let currentDateStr = formatDate(selectedDate);

        for (let i = 0; i < 14; i++) {
            let d = new Date(); d.setDate(today.getDate() + i);
            let dateStr = formatDate(d);
            let btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'custom-date-btn' + (dateStr === currentDateStr ? ' active' : '');
            btn.innerHTML = `<small>${i === 0 ? 'СЕГОДНЯ' : daysOfWeek[d.getDay()]}</small><b>${d.getDate()}</b>`;
            btn.onclick = function() {
                selectedDate = d; renderPickers(); updateHiddenInputs();
            };
            datePicker.appendChild(btn);
        }

        startHours.forEach(h => {
            let timeStr = (h < 10 ? '0' : '') + h + ':00';
            let btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'custom-time-btn' + (timeStr === selectedStart ? ' active' : '');
            btn.innerText = timeStr;
            btn.onclick = function() {
                selectedStart = timeStr;
                if (selectedEnd && parseInt(selectedEnd.split(':')[0]) <= parseInt(timeStr.split(':')[0])) selectedEnd = null;
                renderPickers(); updateHiddenInputs();
            };
            startPicker.appendChild(btn);
        });

        endHours.forEach(h => {
            let timeStr = (h < 10 ? '0' : '') + h + ':00';
            let btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'custom-time-btn';
            btn.innerText = timeStr;

            let startH = selectedStart ? parseInt(selectedStart.split(':')[0]) : 0;
            if ((h - startH) > 4 || h <= startH) {
                btn.disabled = true;
                btn.classList.add('disabled-slot');
            } else {
                if (selectedEnd === timeStr) btn.classList.add('active');
                btn.onclick = function() {
                    selectedEnd = timeStr; renderPickers(); updateHiddenInputs();
                };
            }
            endPicker.appendChild(btn);
        });
    }

    function updateHiddenInputs() {
        let dateStr = formatDate(selectedDate);
        if (startInput) startInput.value = selectedStart ? `${dateStr}T${selectedStart}` : '';
        if (endInput) endInput.value = selectedEnd ? `${dateStr}T${selectedEnd}` : '';
    }

    renderPickers();
});