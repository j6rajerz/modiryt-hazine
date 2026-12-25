/* app.js — routing + UI wiring for JR Expense Management */
'use strict';

(() => {
  let currentView = 'dashboard';
  let pendingDeleteId = null;
  let pendingClearAll = false;
  let voiceRecognition = null;
  let voiceInterim = '';
  let voiceFinal = '';
  let voiceTimerHandle = null;
  let voiceSeconds = 0;
  let voiceParsedItems = [];

  const $ = (sel) => document.querySelector(sel);
  const $all = (sel) => Array.from(document.querySelectorAll(sel));

  /* ---------------- Navigation ---------------- */
  function showView(name) {
    currentView = name;
    $all('.view').forEach(v => v.classList.toggle('view--active', v.dataset.view === name));
    $all('.bottom-nav__item').forEach(btn => btn.classList.toggle('bottom-nav__item--active', btn.dataset.nav === name));
    if (name === 'dashboard') renderDashboard();
    if (name === 'list') renderList();
    if (name === 'reports') renderReports();
    if (name === 'settings') renderSettings();
    $('#app-main').scrollTop = 0;
  }

  function wireNav() {
    $all('[data-nav]').forEach(el => {
      el.addEventListener('click', () => {
        const target = el.dataset.nav;
        if (target === 'new') openNewExpenseForm();
        else showView(target);
      });
    });
    $('#btn-new-expense').addEventListener('click', openNewExpenseForm);
  }

  /* ---------------- Dashboard ---------------- */
  function renderDashboard() {
    const today = Expenses.todayStats();
    const month = Expenses.monthStats();
    const all = Expenses.all();

    Utils.animateCount($('#stat-today-count'), today.count);
    Utils.animateCount($('#stat-today-total'), today.total, 700, v => Utils.formatCurrency(Math.round(v)));
    Utils.animateCount($('#stat-month-total'), month.total, 700, v => Utils.formatCurrency(Math.round(v)));
    Utils.animateCount($('#stat-all-count'), all.length);

    const recentHost = $('#dashboard-recent');
    const recent = Expenses.query({ search: '', sort: 'newest' }).slice(0, 3);
    if (recent.length === 0) { recentHost.innerHTML = ''; return; }
    recentHost.innerHTML = `<h3 class="section-title">آخرین هزینه‌ها</h3>` +
      `<div class="expense-list">${recent.map(expenseCardHtml).join('')}</div>`;
    wireExpenseCardActions(recentHost);
  }

  /* ---------------- New / Edit Expense ---------------- */
  function openNewExpenseForm() {
    Expenses.setEditingId(null);
    $('#new-expense-title').textContent = 'هزینه جدید';
    $('#btn-save-expense').textContent = 'ثبت هزینه';
    $('#expense-form').reset();
    $('#f-date').value = Jalali.toFaString(Jalali.today());
    $('#f-time').value = Utils.toFaDigits(Utils.nowTimeString());
    $('#form-error').hidden = true;
    showView('new');
  }

  /* ---------------- Date / time pickers ---------------- */
  let calendarYear;
  let calendarMonth;
  let calendarSelectedDate;

  function isValidJalaliDate(date) {
    if (!date || date[0] < 9 || date[0] >= 3178 || date[1] < 1 || date[1] > 12) return false;
    return date[2] >= 1 && date[2] <= Jalali.daysInMonth(date[0], date[1]);
  }

  function renderCalendar() {
    $('#calendar-month-label').textContent = `${Jalali.monthName(calendarMonth)} ${Utils.toFaDigits(calendarYear)}`;
    $('#calendar-prev').disabled = calendarYear === 9 && calendarMonth === 1;
    $('#calendar-next').disabled = calendarYear === 3177 && calendarMonth === 12;
    const firstDay = Jalali.jalaliToGregorianDate(calendarYear, calendarMonth, 1).getDay();
    const offset = (firstDay + 1) % 7;
    const days = Jalali.daysInMonth(calendarYear, calendarMonth);
    const today = Jalali.today();
    const cells = [];

    for (let i = 0; i < offset; i += 1) cells.push('<span class="calendar-day--empty" aria-hidden="true"></span>');
    for (let day = 1; day <= days; day += 1) {
      const isSelected = calendarSelectedDate &&
        calendarSelectedDate[0] === calendarYear &&
        calendarSelectedDate[1] === calendarMonth &&
        calendarSelectedDate[2] === day;
      const isToday = today[0] === calendarYear && today[1] === calendarMonth && today[2] === day;
      const classes = ['calendar-day'];
      if (isSelected) classes.push('calendar-day--selected');
      if (isToday) classes.push('calendar-day--today');
      cells.push(`<button class="${classes.join(' ')}" type="button" data-calendar-day="${day}"${isToday ? ' aria-label="امروز"' : ''}>${Utils.toFaDigits(day)}</button>`);
    }
    $('#calendar-days').innerHTML = cells.join('');
  }

  function changeCalendarMonth(offset) {
    if ((offset < 0 && calendarYear === 9 && calendarMonth === 1) ||
        (offset > 0 && calendarYear === 3177 && calendarMonth === 12)) return;
    calendarMonth += offset;
    if (calendarMonth < 1) {
      calendarMonth = 12;
      calendarYear -= 1;
    } else if (calendarMonth > 12) {
      calendarMonth = 1;
      calendarYear += 1;
    }
    renderCalendar();
  }

  function chooseCalendarDate(date) {
    $('#f-date').value = Jalali.toFaString(date);
    $('#date-picker-backdrop').hidden = true;
  }

  function openDatePicker() {
    const inputDate = Jalali.parseJalaliString($('#f-date').value);
    calendarSelectedDate = isValidJalaliDate(inputDate) ? inputDate : Jalali.today();
    calendarYear = calendarSelectedDate[0];
    calendarMonth = calendarSelectedDate[1];
    renderCalendar();
    $('#date-picker-backdrop').hidden = false;
  }

  function fillTimeOptions() {
    $('#time-hour').innerHTML = Array.from({ length: 24 }, (_, hour) =>
      `<option value="${Utils.pad2(hour)}">${Utils.toFaDigits(Utils.pad2(hour))}</option>`).join('');
    $('#time-minute').innerHTML = Array.from({ length: 60 }, (_, minute) =>
      `<option value="${Utils.pad2(minute)}">${Utils.toFaDigits(Utils.pad2(minute))}</option>`).join('');
  }

  function openTimePicker() {
    const match = Utils.toEnDigits($('#f-time').value).match(/^(\d{1,2}):(\d{2})$/);
    const now = Utils.nowTimeString().split(':');
    $('#time-hour').value = match ? Utils.pad2(Number(match[1])) : now[0];
    $('#time-minute').value = match ? match[2] : now[1];
    $('#time-picker-backdrop').hidden = false;
  }

  function wireDateTimePickers() {
    const dateInput = $('#f-date');
    const timeInput = $('#f-time');
    dateInput.addEventListener('click', openDatePicker);
    timeInput.addEventListener('click', openTimePicker);
    [dateInput, timeInput].forEach((input) => {
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          input === dateInput ? openDatePicker() : openTimePicker();
        }
      });
    });

    $('#calendar-prev').addEventListener('click', () => changeCalendarMonth(-1));
    $('#calendar-next').addEventListener('click', () => changeCalendarMonth(1));
    $('#calendar-days').addEventListener('click', (event) => {
      const dayButton = event.target.closest('[data-calendar-day]');
      if (!dayButton) return;
      chooseCalendarDate([calendarYear, calendarMonth, Number(dayButton.dataset.calendarDay)]);
    });
    $('#calendar-today').addEventListener('click', () => chooseCalendarDate(Jalali.today()));
    $('#calendar-cancel').addEventListener('click', () => { $('#date-picker-backdrop').hidden = true; });
    $('#date-picker-backdrop').addEventListener('click', (event) => {
      if (event.target.id === 'date-picker-backdrop') $('#date-picker-backdrop').hidden = true;
    });

    fillTimeOptions();
    $('#time-confirm').addEventListener('click', () => {
      $('#f-time').value = Utils.toFaDigits(`${$('#time-hour').value}:${$('#time-minute').value}`);
      $('#time-picker-backdrop').hidden = true;
    });
    $('#time-cancel').addEventListener('click', () => { $('#time-picker-backdrop').hidden = true; });
    $('#time-picker-backdrop').addEventListener('click', (event) => {
      if (event.target.id === 'time-picker-backdrop') $('#time-picker-backdrop').hidden = true;
    });
  }

  function openEditExpenseForm(id) {
    const exp = Expenses.byId(id);
    if (!exp) return;
    Expenses.setEditingId(id);
    $('#new-expense-title').textContent = 'ویرایش هزینه';
    $('#btn-save-expense').textContent = 'ذخیره تغییرات';
    $('#f-title').value = exp.title;
    $('#f-amount').value = Utils.formatCurrency(exp.amount);
    $('#f-date').value = Utils.toFaDigits(exp.dateJalali);
    $('#f-time').value = Utils.toFaDigits(exp.time);
    $('#f-desc').value = exp.description || '';
    $('#f-bank').value = exp.bank || '';
    $('#form-error').hidden = true;
    showView('new');
  }

  function wireExpenseForm() {
    wireDateTimePickers();

    $('#f-amount').addEventListener('input', (e) => {
      const raw = Utils.parseAmountInput(e.target.value);
      e.target.value = raw ? Utils.formatCurrency(raw) : '';
    });

    $('#btn-refresh-time').addEventListener('click', () => {
      $('#f-date').value = Jalali.toFaString(Jalali.today());
      $('#f-time').value = Utils.toFaDigits(Utils.nowTimeString());
    });

    $('#expense-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('#form-error');
      errEl.hidden = true;

      const title = $('#f-title').value.trim();
      const amount = Utils.parseAmountInput($('#f-amount').value);
      const dateStr = $('#f-date').value.trim();
      const time = Utils.toFaDigits($('#f-time').value.trim() || Utils.nowTimeString());
      const description = $('#f-desc').value.trim();
      const bank = $('#f-bank').value;

      if (!title) { showFormError('لطفاً نام هزینه را وارد کنید.'); return; }
      if (!amount || amount <= 0) { showFormError('لطفاً مبلغ معتبر وارد کنید.'); return; }
      const parsedDate = Jalali.parseJalaliString(dateStr);
      if (!parsedDate) { showFormError('تاریخ واردشده معتبر نیست. مثال: ۱۴۰۵/۰۵/۲۴'); return; }
      if (!/^\d{1,2}:\d{2}$/.test(Utils.toEnDigits(time))) { showFormError('ساعت واردشده معتبر نیست. مثال: ۱۴:۳۵'); return; }

      try {
        const editingId = Expenses.getEditingId();
        if (editingId) {
          await Expenses.update(editingId, { title, amount, dateJalali: dateStr, time, description, bank });
          Utils.toast('هزینه با موفقیت ویرایش شد.');
        } else {
          await Expenses.create({ title, amount, dateJalali: dateStr, time, description, bank });
          Utils.toast('هزینه با موفقیت ثبت شد.');
        }
        Expenses.setEditingId(null);
        showView('dashboard');
      } catch (err) {
        console.error(err);
        showFormError('خطا در ذخیره‌سازی اطلاعات. دوباره تلاش کنید.');
      }
    });
  }

  function showFormError(msg) {
    const el = $('#form-error');
    el.textContent = msg;
    el.hidden = false;
  }

  /* ---------------- List / Search / Filters ---------------- */
  function expenseCardHtml(exp) {
    return `
      <div class="expense-card" data-id="${exp.id}">
        <div class="expense-card__top">
          <span class="expense-card__title">${Utils.escapeHtml(exp.title)}</span>
          <span class="expense-card__amount">${Utils.formatCurrency(exp.amount)} تومان</span>
        </div>
        <span class="expense-card__meta">${Utils.toFaDigits(exp.dateJalali)} — ${Utils.toFaDigits(exp.time)}</span>
        ${exp.bank ? `<span class="expense-card__meta">${Utils.escapeHtml(exp.bank)}</span>` : ''}
        ${exp.description ? `<span class="expense-card__desc">${Utils.escapeHtml(exp.description)}</span>` : ''}
        <div class="expense-card__actions">
          <button class="act-view" data-action="view" type="button">مشاهده</button>
          <button class="act-edit" data-action="edit" type="button">ویرایش</button>
          <button class="act-delete" data-action="delete" type="button">حذف</button>
        </div>
      </div>`;
  }

  function wireExpenseCardActions(scope) {
    scope.querySelectorAll('.expense-card').forEach(card => {
      const id = card.dataset.id;
      card.querySelector('[data-action="edit"]').addEventListener('click', () => openEditExpenseForm(id));
      card.querySelector('[data-action="delete"]').addEventListener('click', () => openDeleteConfirm(id));
      card.querySelector('[data-action="view"]').addEventListener('click', () => {
        const exp = Expenses.byId(id);
        if (!exp) return;
        Utils.toast(`${exp.title} — ${Utils.formatCurrency(exp.amount)} تومان`);
      });
    });
  }

  function renderList() {
    const list = Expenses.query();
    const host = $('#expense-list');
    const empty = $('#list-empty-state');
    $('#result-count').textContent = `${Utils.toFaDigits(list.length)} هزینه پیدا شد`;

    if (list.length === 0) {
      host.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    host.innerHTML = list.map(expenseCardHtml).join('');
    wireExpenseCardActions(host);
  }

  function wireListControls() {
    $('#search-input').addEventListener('input', Utils.debounce((e) => {
      Expenses.setSearch(e.target.value);
      renderList();
    }, 200));

    $('#sort-select').addEventListener('change', (e) => {
      Expenses.setSort(e.target.value);
      renderList();
    });

    $('#btn-open-filters').addEventListener('click', () => {
      const f = Expenses.getFilters();
      $('#filter-title').value = f.title || '';
      $('#filter-min').value = f.min || '';
      $('#filter-max').value = f.max || '';
      $('#filter-from').value = f.from || '';
      $('#filter-to').value = f.to || '';
      $all('#filter-sheet .chip').forEach(c => c.classList.toggle('chip--active', c.dataset.quick === (f.quick || 'all')));
      $('#filter-backdrop').hidden = false;
    });

    $all('#filter-sheet .chip').forEach(chip => {
      chip.addEventListener('click', () => {
        $all('#filter-sheet .chip').forEach(c => c.classList.remove('chip--active'));
        chip.classList.add('chip--active');
      });
    });

    $('#btn-apply-filters').addEventListener('click', () => {
      const quickChip = $('#filter-sheet .chip--active');
      Expenses.setFilters({
        title: $('#filter-title').value.trim(),
        min: Utils.parseAmountInput($('#filter-min').value) || null,
        max: Utils.parseAmountInput($('#filter-max').value) || null,
        from: $('#filter-from').value.trim(),
        to: $('#filter-to').value.trim(),
        quick: quickChip ? quickChip.dataset.quick : 'all',
      });
      $('#filter-backdrop').hidden = true;
      renderList();
    });

    $('#btn-clear-filters').addEventListener('click', () => {
      Expenses.resetFilters();
      $('#filter-title').value = '';
      $('#filter-min').value = '';
      $('#filter-max').value = '';
      $('#filter-from').value = '';
      $('#filter-to').value = '';
      $all('#filter-sheet .chip').forEach(c => c.classList.toggle('chip--active', c.dataset.quick === 'all'));
      renderList();
    });

    $('#filter-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'filter-backdrop') $('#filter-backdrop').hidden = true;
    });
  }

  /* ---------------- Delete confirm (reused for single + clear-all) ---------------- */
  function openDeleteConfirm(id) {
    pendingDeleteId = id;
    pendingClearAll = false;
    $('#confirm-text').textContent = 'آیا از حذف این هزینه مطمئن هستید؟';
    $('#confirm-backdrop').hidden = false;
  }

  function openClearAllConfirm() {
    pendingClearAll = true;
    pendingDeleteId = null;
    $('#confirm-text').textContent = 'هشدار: تمام اطلاعات هزینه‌ها حذف خواهد شد و این عملیات قابل بازگشت نیست.';
    $('#confirm-backdrop').hidden = false;
  }

  function wireConfirmSheet() {
    $('#btn-confirm-no').addEventListener('click', () => {
      $('#confirm-backdrop').hidden = true;
      pendingDeleteId = null;
      pendingClearAll = false;
    });
    $('#btn-confirm-yes').addEventListener('click', async () => {
      try {
        if (pendingClearAll) {
          await Expenses.clearAll();
          Utils.toast('تمام اطلاعات پاک شد.');
        } else if (pendingDeleteId) {
          await Expenses.remove(pendingDeleteId);
          Utils.toast('هزینه حذف شد.');
        }
      } catch (err) {
        console.error(err);
        Utils.toast('خطا در حذف اطلاعات.', 'error');
      }
      $('#confirm-backdrop').hidden = true;
      pendingDeleteId = null;
      pendingClearAll = false;
      if (currentView === 'list') renderList();
      if (currentView === 'dashboard') renderDashboard();
      if (currentView === 'reports') renderReports();
      if (currentView === 'settings') renderSettings();
    });
    $('#confirm-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'confirm-backdrop') { $('#confirm-backdrop').hidden = true; pendingDeleteId = null; pendingClearAll = false; }
    });
  }

  /* ---------------- Reports ---------------- */
  let currentReportPreset = 'day';

  function periodLabelFor(report) {
    if (report.preset === 'all' || (!report.fromStr && !report.toStr)) return 'همهٔ هزینه‌ها';
    return `از ${Utils.toFaDigits(report.fromStr)} تا ${Utils.toFaDigits(report.toStr)}`;
  }

  function renderReports() {
    const isCustom = currentReportPreset === 'custom';
    $('#report-custom-range').hidden = !isCustom;

    let opts = { preset: currentReportPreset };
    if (isCustom) {
      opts.from = Jalali.parseJalaliString($('#report-from').value) || Jalali.today();
      opts.to = Jalali.parseJalaliString($('#report-to').value) || Jalali.today();
    }
    const report = Reports.buildReport(opts);

    $('#report-period-label').textContent = periodLabelFor(report);
    $('#rp-count').textContent = Utils.toFaDigits(report.stats.count);
    $('#rp-total').textContent = Utils.formatCurrency(report.stats.total);
    $('#rp-avg').textContent = Utils.formatCurrency(Math.round(report.stats.avg));
    $('#rp-max').textContent = Utils.formatCurrency(report.stats.max);
    $('#rp-min').textContent = Utils.formatCurrency(report.stats.min);

    Reports.renderDailyChart($('#chart-daily'), report.list);
    Reports.renderItemChart($('#chart-items'), report.list);

    const listHost = $('#report-list');
    listHost.innerHTML = report.list.length
      ? report.list.map(expenseCardHtml).join('')
      : `<p class="empty-state__hint" style="text-align:center;padding:20px 0;">هزینه‌ای در این بازه یافت نشد.</p>`;
    wireExpenseCardActions(listHost);

    window.__lastReport = report;
    window.__lastReportLabel = periodLabelFor(report);
  }

  function wireReports() {
    $all('#report-presets .chip').forEach(chip => {
      chip.addEventListener('click', () => {
        $all('#report-presets .chip').forEach(c => c.classList.remove('chip--active'));
        chip.classList.add('chip--active');
        currentReportPreset = chip.dataset.preset;
        renderReports();
      });
    });
    $('#report-from').addEventListener('change', () => { if (currentReportPreset === 'custom') renderReports(); });
    $('#report-to').addEventListener('change', () => { if (currentReportPreset === 'custom') renderReports(); });

    $('#btn-export-png').addEventListener('click', async () => {
      const btn = $('#btn-export-png');
      const original = btn.textContent;
      btn.textContent = 'در حال ساخت تصویر...';
      btn.disabled = true;
      try {
        await Reports.exportPNG(window.__lastReport, window.__lastReportLabel || '');
        Utils.toast('تصویر گزارش دانلود شد.');
      } catch (err) {
        console.error(err);
        Utils.toast('خطا در ساخت تصویر خروجی.', 'error');
      } finally {
        btn.textContent = original;
        btn.disabled = false;
      }
    });
  }

  /* ---------------- Settings ---------------- */
  function renderSettings() {
    $('#settings-count').textContent = Utils.toFaDigits(Expenses.all().length);
  }

  function wireSettings() {
    $('#btn-clear-all').addEventListener('click', openClearAllConfirm);
  }

  /* ---------------- Voice flow ---------------- */
  function resetVoiceModal() {
    $('#voice-step-record').hidden = false;
    $('#voice-step-preview').hidden = true;
    $('#voice-step-parsed').hidden = true;
    $('#voice-status').textContent = 'برای شروع صحبت، دکمه را بزنید';
    $('#voice-timer').hidden = true;
    $('#voice-timer').textContent = '۰۰:۰۰';
    $('#voice-live-text').textContent = '';
    $('#btn-voice-toggle').textContent = 'شروع ضبط';
    $('#mic-orb').classList.remove('is-recording');
    voiceInterim = '';
    voiceFinal = '';
    voiceSeconds = 0;
    clearInterval(voiceTimerHandle);
    if (voiceRecognition) {
      try { voiceRecognition.stop(); } catch (e) { /* noop */ }
    }
  }

  function openVoiceModal() {
    resetVoiceModal();
    const supported = Voice.isSupported();
    $('#voice-unsupported').hidden = supported;
    $('#btn-voice-toggle').hidden = !supported;
    $('#voice-backdrop').hidden = false;
  }

  function closeVoiceModal() {
    resetVoiceModal();
    $('#voice-backdrop').hidden = true;
  }

  function formatTimer(sec) {
    const m = Utils.pad2(Math.floor(sec / 60));
    const s = Utils.pad2(sec % 60);
    return Utils.toFaDigits(`${m}:${s}`);
  }

  function startVoiceRecording() {
    voiceRecognition = Voice.create();
    if (!voiceRecognition) {
      $('#voice-unsupported').hidden = false;
      return;
    }
    voiceFinal = '';
    voiceInterim = '';
    voiceSeconds = 0;

    $('#mic-orb').classList.add('is-recording');
    $('#voice-status').textContent = 'در حال گوش دادن... صحبت کنید';
    $('#voice-timer').hidden = false;
    $('#btn-voice-toggle').textContent = 'توقف';
    voiceTimerHandle = setInterval(() => {
      voiceSeconds += 1;
      $('#voice-timer').textContent = formatTimer(voiceSeconds);
    }, 1000);

    voiceRecognition.onresult = (event) => {
      let interim = '';
      let final = voiceFinal;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += transcript + ' ';
        else interim += transcript;
      }
      voiceFinal = final;
      voiceInterim = interim;
      $('#voice-live-text').textContent = (voiceFinal + voiceInterim).trim();
    };

    voiceRecognition.onerror = (event) => {
      console.error('speech recognition error', event.error);
      if (event.error === 'not-allowed' || event.error === 'permission-denied') {
        $('#voice-status').textContent = 'دسترسی به میکروفون رد شد.';
        Utils.toast('اجازه دسترسی به میکروفون داده نشد.', 'error');
      } else if (event.error !== 'no-speech') {
        $('#voice-status').textContent = 'خطا در تشخیص گفتار.';
      }
    };

    voiceRecognition.onend = () => {
      clearInterval(voiceTimerHandle);
      $('#mic-orb').classList.remove('is-recording');
      if ($('#voice-step-record').hidden) return; // already moved forward
      const text = (voiceFinal + voiceInterim).trim();
      if (!text) {
        $('#voice-status').textContent = 'صدایی شناسایی نشد. دوباره تلاش کنید.';
        $('#btn-voice-toggle').textContent = 'شروع ضبط';
        $('#voice-timer').hidden = true;
        return;
      }
      showVoicePreview(text);
    };

    try {
      voiceRecognition.start();
    } catch (err) {
      console.error(err);
    }
  }

  function stopVoiceRecording() {
    if (voiceRecognition) {
      try { voiceRecognition.stop(); } catch (e) { /* noop */ }
    }
  }

  function showVoicePreview(text) {
    $('#voice-step-record').hidden = true;
    $('#voice-step-preview').hidden = false;
    $('#voice-transcript').value = text;
  }

  function parseAndShowExpenses() {
    const text = $('#voice-transcript').value.trim();
    voiceParsedItems = Parser.parseVoiceText(text);
    $('#voice-step-preview').hidden = true;
    $('#voice-step-parsed').hidden = false;

    const listHost = $('#voice-parsed-list');
    const emptyEl = $('#voice-parsed-empty');
    if (voiceParsedItems.length === 0) {
      listHost.innerHTML = '';
      emptyEl.hidden = false;
      $('#btn-voice-final-confirm').disabled = true;
      return;
    }
    emptyEl.hidden = true;
    $('#btn-voice-final-confirm').disabled = false;
    listHost.innerHTML = voiceParsedItems.map(item => `
      <div class="voice-parsed-item">
        <span class="voice-parsed-item__name">${Utils.escapeHtml(item.title)}</span>
        <span class="voice-parsed-item__amount">${Utils.formatCurrency(item.amount)} تومان</span>
      </div>`).join('');
  }

  async function confirmVoiceExpenses() {
    if (voiceParsedItems.length === 0) return;
    const [jy, jm, jd] = Jalali.today();
    const dateJalali = `${jy}/${Utils.pad2(jm)}/${Utils.pad2(jd)}`;
    const dateGregorian = Jalali.jalaliToGregorianDate(jy, jm, jd).toISOString().slice(0, 10);
    const time = Utils.nowTimeString();

    try {
      await Expenses.createBatch(voiceParsedItems.map(item => ({
        title: item.title, amount: item.amount, dateJalali, dateGregorian, time, description: '',
      })));
      Utils.toast(`${Utils.toFaDigits(voiceParsedItems.length)} هزینه با موفقیت ثبت شد.`);
      closeVoiceModal();
      showView('dashboard');
    } catch (err) {
      console.error(err);
      Utils.toast('خطا در ذخیره‌سازی هزینه‌های صوتی.', 'error');
    }
  }

  function wireVoiceModal() {
    $('#btn-voice-open').addEventListener('click', openVoiceModal);
    $('#btn-voice-toggle').addEventListener('click', () => {
      if ($('#btn-voice-toggle').textContent === 'توقف') stopVoiceRecording();
      else startVoiceRecording();
    });
    $('#btn-voice-cancel').addEventListener('click', closeVoiceModal);
    $('#btn-voice-cancel-2').addEventListener('click', closeVoiceModal);
    $('#btn-voice-cancel-3').addEventListener('click', closeVoiceModal);

    $('#btn-voice-back').addEventListener('click', () => {
      $('#voice-step-preview').hidden = true;
      $('#voice-step-record').hidden = false;
      $('#voice-status').textContent = 'می‌توانید دوباره ضبط کنید یا از متن قبلی ادامه دهید';
    });

    $('#btn-voice-confirm').addEventListener('click', parseAndShowExpenses);
    $('#btn-voice-reedit').addEventListener('click', () => {
      $('#voice-step-parsed').hidden = true;
      $('#voice-step-preview').hidden = false;
    });
    $('#btn-voice-final-confirm').addEventListener('click', confirmVoiceExpenses);

    $('#voice-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'voice-backdrop') closeVoiceModal();
    });
  }

  /* ---------------- Service worker ---------------- */
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('service-worker.js').catch(err => console.warn('SW registration failed', err));
      });
    }
  }

  /* ---------------- Init ---------------- */
  async function init() {
    wireNav();
    wireExpenseForm();
    wireListControls();
    wireConfirmSheet();
    wireReports();
    wireSettings();
    wireVoiceModal();
    registerServiceWorker();

    try {
      await Expenses.load();
    } catch (err) {
      console.error('Failed to load database', err);
      Utils.toast('خطا در بارگذاری پایگاه داده محلی.', 'error');
    }
    showView('dashboard');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
