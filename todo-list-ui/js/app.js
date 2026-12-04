/*
 * TaskFlow application controller.
 * The UI talks only to TodoService; storage details live in todoService.js.
 */
(function () {
  'use strict';

  const { $, $$, escapeHTML, createId, toDateInput, formatDueDate, formatTime, isOverdue } = (() => {
    const query = (selector, root = document) => root.querySelector(selector);
    const queryAll = (selector, root = document) => [...root.querySelectorAll(selector)];
    return {
      $: query,
      $$: queryAll,
      ...(window.AppUtils || {})
    };
  })();

  const STORAGE_THEME_KEY = 'taskflow_theme_v1';
  const today = toDateInput(new Date());
  const state = {
    tasks: [],
    tasksLoading: true,
    tasksLoadError: '',
    categories: [],
    habits: [],
    currentView: 'overview',
    currentCategoryId: null,
    currentFilter: 'all',
    searchTerm: '',
    categoryFilter: '',
    priorityFilter: '',
    calendarDate: new Date(),
    calendarCategoryFilter: '',
    calendarSelectedDate: '',
    timerSeconds: 25 * 60,
    timerInitialSeconds: 25 * 60,
    timerStatus: 'idle',
    timerInterval: null,
    toastTimeout: null,
    confirmResolver: null,
    lastFocusedElement: null
  };

  const elements = {
    taskList: $('#taskList'),
    taskForm: $('#taskForm'),
    taskModal: $('#taskModalBackdrop'),
    categoryModal: $('#categoryModalBackdrop'),
    habitModal: $('#habitModalBackdrop'),
    confirmModal: $('#confirmModalBackdrop'),
    searchInput: $('#searchInput'),
    sidebar: $('#sidebar'),
    sidebarOverlay: $('#sidebarOverlay')
  };

  function safeThemeRead() {
    try { return localStorage.getItem(STORAGE_THEME_KEY); }
    catch (error) { console.warn('Theme preference is not available.', error); return null; }
  }

  function safeThemeWrite(theme) {
    try { localStorage.setItem(STORAGE_THEME_KEY, theme); }
    catch (error) { console.warn('Could not save theme preference.', error); }
  }

  function showToast(message, type = 'success') {
    const toast = $('#toast');
    toast.textContent = message;
    toast.className = `toast show ${type === 'error' ? 'toast-error' : ''}`;
    window.clearTimeout(state.toastTimeout);
    state.toastTimeout = window.setTimeout(() => toast.classList.remove('show'), 2600);
  }

  function openModal(modalElement, focusSelector) {
    state.lastFocusedElement = document.activeElement;
    modalElement.classList.add('open');
    modalElement.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    const focusTarget = focusSelector ? $(focusSelector, modalElement) : $('input, button, select, textarea', modalElement);
    window.setTimeout(() => focusTarget?.focus(), 30);
  }

  function closeModal(modalElement) {
    if (!modalElement) return;
    modalElement.classList.remove('open');
    modalElement.setAttribute('aria-hidden', 'true');
    if (!$$('.modal-backdrop.open').length) document.body.classList.remove('modal-open');
    state.lastFocusedElement?.focus?.();
  }

  function closeAllModals() {
    $$('.modal-backdrop.open').forEach(closeModal);
  }

  function confirmAction(title, message, actionLabel = 'Delete') {
    $('#confirmTitle').textContent = title;
    $('#confirmMessage').textContent = message;
    $('#confirmAcceptButton').textContent = actionLabel;
    openModal(elements.confirmModal, '#confirmCancelButton');
    return new Promise((resolve) => { state.confirmResolver = resolve; });
  }

  function resolveConfirmation(accepted) {
    closeModal(elements.confirmModal);
    if (state.confirmResolver) {
      state.confirmResolver(accepted);
      state.confirmResolver = null;
    }
  }

  function getCategoryByName(name) {
    return state.categories.find((category) => category.name === name) || null;
  }

  function getCategoryById(id) {
    return state.categories.find((category) => category.id === id) || null;
  }

  function getSelectedCategoryName() {
    return getCategoryById(state.currentCategoryId)?.name || null;
  }

  function renderCategoryOptions() {
    const options = state.categories.map((category) => `<option value="${escapeHTML(category.name)}">${escapeHTML(category.name)}</option>`).join('');
    const taskCategory = $('#taskCategory');
    const previousTaskCategory = taskCategory.value;
    taskCategory.innerHTML = options || '<option value="Personal">Personal</option>';
    if (state.categories.some((category) => category.name === previousTaskCategory)) taskCategory.value = previousTaskCategory;
    else taskCategory.value = state.categories[0]?.name || 'Personal';

    const categoryFilter = $('#categoryFilter');
    const previousFilter = categoryFilter.value;
    categoryFilter.innerHTML = '<option value="">Every category</option>' + options;
    if (state.categories.some((category) => category.name === previousFilter)) categoryFilter.value = previousFilter;
    else categoryFilter.value = '';

    const calendarCategoryFilter = $('#calendarCategoryFilter');
    const previousCalendarFilter = state.calendarCategoryFilter || calendarCategoryFilter.value;
    calendarCategoryFilter.innerHTML = '<option value="">All categories</option>' + options;
    state.calendarCategoryFilter = state.categories.some((category) => category.name === previousCalendarFilter) ? previousCalendarFilter : '';
    calendarCategoryFilter.value = state.calendarCategoryFilter;
  }

  function renderCategoryNavigation() {
    $('#categoryList').innerHTML = state.categories.map((category) => `
      <button class="nav-item category-item ${state.currentCategoryId === category.id ? 'active' : ''}" data-category-id="${escapeHTML(category.id)}" type="button">
        <span class="category-dot" style="--category-color:${escapeHTML(category.color)}"></span><span>${escapeHTML(category.name)}</span>
      </button>`).join('') || '<p class="sidebar-empty-note">No categories yet</p>';

    $('#settingsCategoryList').innerHTML = state.categories.map((category) => `
      <div class="settings-category-row" data-category-id="${escapeHTML(category.id)}">
        <span class="category-dot" style="--category-color:${escapeHTML(category.color)}"></span>
        <strong>${escapeHTML(category.name)}</strong>
        <div class="settings-category-actions"><button class="icon-action edit-category" type="button" aria-label="Edit ${escapeHTML(category.name)}" title="Edit">✎</button><button class="icon-action delete-category" type="button" aria-label="Delete ${escapeHTML(category.name)}" title="Delete">×</button></div>
      </div>`).join('') || '<p class="empty-inline">No categories. Add one to organize your tasks.</p>';
    renderCategoryOptions();
  }

  function taskMatchesView(task) {
    const categoryName = getSelectedCategoryName();
    if (categoryName) return task.category === categoryName;
    switch (state.currentView) {
      case 'today': return task.dueDate === today;
      case 'upcoming': return Boolean(task.dueDate && task.dueDate > today && task.status !== 'completed');
      case 'completed': return task.status === 'completed';
      case 'overdue': return isOverdue(task);
      default: return true;
    }
  }

  function getVisibleTasks() {
    let visible = state.tasks.filter(taskMatchesView);
    if (state.currentFilter === 'active') visible = visible.filter((task) => task.status !== 'completed');
    if (state.currentFilter === 'completed') visible = visible.filter((task) => task.status === 'completed');
    if (state.categoryFilter) visible = visible.filter((task) => task.category === state.categoryFilter);
    if (state.priorityFilter) visible = visible.filter((task) => task.priority === state.priorityFilter);
    if (state.searchTerm) {
      const query = state.searchTerm.toLocaleLowerCase();
      visible = visible.filter((task) => {
        const searchable = [task.title, task.description, task.category, ...(task.tags || [])].join(' ').toLocaleLowerCase();
        return searchable.includes(query);
      });
    }

    const sort = $('#sortSelect').value;
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    visible.sort((first, second) => {
      if (sort === 'due') return (first.dueDate || '9999-12-31').localeCompare(second.dueDate || '9999-12-31') || (first.dueTime || '').localeCompare(second.dueTime || '');
      if (sort === 'priority') return priorityOrder[first.priority] - priorityOrder[second.priority] || second.createdAt - first.createdAt;
      if (sort === 'title') return first.title.localeCompare(second.title);
      return second.createdAt - first.createdAt;
    });
    return visible;
  }

  function getSubtaskSummary(task) {
    const subtasks = task.subtasks || [];
    const complete = subtasks.filter((subtask) => subtask.completed).length;
    return { total: subtasks.length, complete, percent: subtasks.length ? Math.round((complete / subtasks.length) * 100) : 0 };
  }

  function taskTemplate(task) {
    const category = getCategoryByName(task.category);
    const subtaskSummary = getSubtaskSummary(task);
    const dueOverdue = isOverdue(task);
    const dueText = task.dueDate ? `${formatDueDate(task.dueDate)}${task.dueTime ? ` · ${formatTime(task.dueTime)}` : ''}` : 'No due date';
    const tagsHTML = (task.tags || []).map((tag) => `<span class="task-tag">#${escapeHTML(tag)}</span>`).join('');
    const subtasksHTML = subtaskSummary.total ? `
      <details class="subtask-details"><summary><span class="subtask-progress-text">${subtaskSummary.complete}/${subtaskSummary.total} subtasks</span><span class="subtask-mini-track"><i style="width:${subtaskSummary.percent}%"></i></span></summary>
        <div class="subtask-list">${task.subtasks.map((subtask) => `
          <label class="subtask-item ${subtask.completed ? 'is-done' : ''}"><input type="checkbox" class="subtask-check" data-subtask-id="${escapeHTML(subtask.id)}" ${subtask.completed ? 'checked' : ''} /><span>${escapeHTML(subtask.title)}</span></label>`).join('')}
        </div>
      </details>` : '';

    return `
      <article class="task-row ${task.status === 'completed' ? 'is-completed' : ''}" data-task-id="${escapeHTML(task.id)}">
        <input class="task-check" type="checkbox" aria-label="Mark ${escapeHTML(task.title)} ${task.status === 'completed' ? 'pending' : 'complete'}" ${task.status === 'completed' ? 'checked' : ''} />
        <div class="task-main">
          <p class="task-title">${escapeHTML(task.title)}</p>
          ${task.description ? `<p class="task-description">${escapeHTML(task.description)}</p>` : ''}
          ${tagsHTML ? `<div class="task-tags">${tagsHTML}</div>` : ''}${subtasksHTML}
        </div>
        <span class="task-category" style="--category-color:${escapeHTML(category?.color || '#8b79d9')}">${escapeHTML(task.category)}</span>
        <div class="task-meta ${dueOverdue ? 'overdue' : ''}"><span class="due-label">${escapeHTML(dueText)}</span><span class="priority ${escapeHTML(task.priority)}"><i class="priority-dot"></i>${escapeHTML(task.priority[0].toUpperCase() + task.priority.slice(1))}</span></div>
        <div class="task-actions"><button class="icon-action edit-task" type="button" aria-label="Edit ${escapeHTML(task.title)}" title="Edit">✎</button><button class="icon-action delete-task" type="button" aria-label="Delete ${escapeHTML(task.title)}" title="Delete">×</button></div>
      </article>`;
  }

  function renderTasks() {
    const visible = getVisibleTasks();
    if (state.tasksLoading) {
      elements.taskList.innerHTML = '<div class="empty-state" role="status"><h3>Loading your tasks</h3><p>Loading saved tasks from the API.</p></div>';
    } else if (state.tasksLoadError) {
      elements.taskList.innerHTML = `<div class="empty-state" role="alert"><div class="empty-illustration">!</div><h3>Tasks could not be loaded</h3><p>${escapeHTML(state.tasksLoadError)}</p><button class="text-button" id="retryTasksButton" type="button">Try again</button></div>`;
    } else if (!visible.length) {
      const filtered = state.searchTerm || state.categoryFilter || state.priorityFilter || state.currentFilter !== 'all';
      const emptyTitle = filtered ? 'No matching tasks' : (state.currentView === 'completed' ? 'Nothing completed yet' : 'You are all caught up');
      const emptyText = filtered ? 'Try changing your search or filters to find what you need.' : 'There are no tasks in this view. Add a task to get started.';
      elements.taskList.innerHTML = `<div class="empty-state"><div class="empty-illustration">${filtered ? '⌕' : '✓'}</div><h3>${emptyTitle}</h3><p>${emptyText}</p><button class="text-button empty-add-button" type="button">＋ Create a task</button></div>`;
    } else {
      elements.taskList.innerHTML = visible.map(taskTemplate).join('');
    }
    updateStats();
    $('#taskFooterText').textContent = `${visible.length} ${visible.length === 1 ? 'task' : 'tasks'} shown`;
    $('#clearCompletedButton').hidden = !state.tasks.some((task) => task.status === 'completed');
  }

  function getDailyTasks() {
    return state.tasks.filter((task) => task.dueDate === today);
  }

  function completedOnDate(task, dateString) {
    if (task.status !== 'completed') return false;
    const completedTimestamp = task.completedAt || task.createdAt;
    return toDateInput(new Date(completedTimestamp)) === dateString;
  }

  function updateStats() {
    const total = state.tasks.length;
    const completed = state.tasks.filter((task) => task.status === 'completed').length;
    const pending = total - completed;
    const overdue = state.tasks.filter(isOverdue).length;
    const overallPercent = total ? Math.round((completed / total) * 100) : 0;
    const dueToday = getDailyTasks();
    const completedToday = dueToday.filter((task) => task.status === 'completed').length;
    const dailyPercent = dueToday.length ? Math.round((completedToday / dueToday.length) * 100) : 0;

    $('#totalTasks').textContent = total;
    $('#activeTasks').textContent = pending;
    $('#completedTasks').textContent = completed;
    $('#overdueTasks').textContent = overdue;
    $('#allNavCount').textContent = total;
    $('#todayNavCount').textContent = dueToday.filter((task) => task.status !== 'completed').length;
    $('#overdueNavCount').textContent = overdue;
    $('#filterAllCount').textContent = total;
    $('#weeklyPercent').textContent = `${overallPercent}%`;
    $('#weeklyProgressBar').style.width = `${overallPercent}%`;
    $('#weeklyProgressText').textContent = completed ? `${completed} of ${total} tasks completed` : 'A little progress every day.';

    $('#dailyPercent').textContent = `${dailyPercent}%`;
    $('#dailyProgressBar').style.width = `${dailyPercent}%`;
    $('#progressRing').style.setProperty('--progress-angle', `${dailyPercent * 3.6}deg`);
    $('#dailyCompletedText').textContent = `${completedToday} completed`;
    $('#dailyTotalText').textContent = `${dueToday.length} ${dueToday.length === 1 ? 'task' : 'tasks'} today`;
    $('#dailyProgressTitle').textContent = dueToday.length ? (dailyPercent === 100 ? 'Day completed!' : `${dueToday.length - completedToday} left to go`) : 'A fresh start';
    $('#dailyProgressText').textContent = dueToday.length ? 'Keep moving through your plan.' : 'Add a task with today’s date to track it here.';
  }

  function renderWeeklyChart() {
    const chart = $('#weeklyChart');
    const days = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      const dateString = toDateInput(date);
      const count = state.tasks.filter((task) => completedOnDate(task, dateString)).length;
      days.push({ label: date.toLocaleDateString(undefined, { weekday: 'short' }), count, dateString });
    }
    const maxCount = Math.max(1, ...days.map((day) => day.count));
    chart.innerHTML = days.map((day) => `
      <div class="chart-day" title="${day.count} completed on ${escapeHTML(day.dateString)}">
        <div class="chart-bar-area"><span class="chart-value">${day.count || ''}</span><div class="chart-bar ${day.dateString === today ? 'today-bar' : ''}" style="height:${Math.max(day.count ? 12 : 3, (day.count / maxCount) * 82)}%"></div></div>
        <span class="chart-day-label">${escapeHTML(day.label)}</span>
      </div>`).join('');
  }

  function renderUpcoming() {
    const upcoming = state.tasks.filter((task) => task.status !== 'completed' && task.dueDate && task.dueDate >= today)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime || '').localeCompare(b.dueTime || '')).slice(0, 4);
    $('#upcomingList').innerHTML = upcoming.length ? upcoming.map((task) => `
      <button class="upcoming-item" data-edit-task="${escapeHTML(task.id)}" type="button">
        <span class="upcoming-date"><strong>${escapeHTML(new Date(`${task.dueDate}T00:00:00`).getDate())}</strong><small>${escapeHTML(new Date(`${task.dueDate}T00:00:00`).toLocaleDateString(undefined, { month: 'short' }))}</small></span>
        <span class="upcoming-details"><strong>${escapeHTML(task.title)}</strong><small>${escapeHTML(task.category)}${task.dueTime ? ` · ${escapeHTML(formatTime(task.dueTime))}` : ''}</small></span>
        <span class="upcoming-priority ${escapeHTML(task.priority)}"></span>
      </button>`).join('') : '<div class="widget-empty">No upcoming tasks. You have room to plan ahead.</div>';
  }

  function updatePageHeading() {
    const category = getSelectedCategoryName();
    const labels = {
      overview: ['Overview', 'A quick look at your tasks and daily momentum.'],
      all: ['All tasks', 'Keep your plans organized and make every day count.'],
      today: ['My day', 'Here is what you have planned for today.'],
      upcoming: ['Upcoming', 'A look at what is coming next.'],
      completed: ['Completed', 'Look at everything you have accomplished.'],
      overdue: ['Overdue', 'Review tasks that need your attention.']
    };
    const [title, subtitle] = category ? [`${category} tasks`, `Everything you have added to your ${category.toLowerCase()} list.`] : (labels[state.currentView] || labels.overview);
    $('#breadcrumbCurrent').textContent = category || title;
    $('#pageTitle').innerHTML = `${escapeHTML(state.currentView === 'overview' ? 'Good morning' : title)}<span class="title-period">.</span>`;
    $('#pageSubtitle').textContent = state.currentView === 'overview' ? 'Make space for what matters today.' : subtitle;
    $('#listHeading').textContent = category ? `${category} tasks` : (state.currentView === 'overview' ? 'Your tasks' : title);
    $('#listDescription').textContent = category ? `Stay on top of your ${category.toLowerCase()} priorities.` : 'A clear list is the first step to a clear mind.';
  }

  function setView(view, categoryId = null) {
    state.currentView = view;
    state.currentCategoryId = categoryId;
    state.currentFilter = view === 'completed' ? 'completed' : 'all';
    state.categoryFilter = '';
    state.priorityFilter = '';
    $('#categoryFilter').value = '';
    $('#priorityFilter').value = '';
    $$('.nav-item[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
    $$('.category-item').forEach((button) => button.classList.toggle('active', button.dataset.categoryId === categoryId));
    $$('.filter-chip').forEach((button) => button.classList.toggle('active', button.dataset.filter === state.currentFilter));

    const isDashboard = !['calendar', 'habits', 'settings'].includes(view);
    const specialTitles = { calendar: 'Calendar', habits: 'Habit tracker', settings: 'Settings' };
    if (!isDashboard) {
      $('#breadcrumbCurrent').textContent = specialTitles[view];
      $('#pageTitle').innerHTML = `${escapeHTML(specialTitles[view])}<span class="title-period">.</span>`;
      $('#pageSubtitle').textContent = view === 'calendar' ? 'See your tasks across the week.' : view === 'habits' ? 'Build consistency with small daily actions.' : 'Personalize your TaskFlow workspace.';
    }
    $('#dashboardView').hidden = !isDashboard;
    $('#calendarView').hidden = view !== 'calendar';
    $('#habitsView').hidden = view !== 'habits';
    $('#settingsView').hidden = view !== 'settings';
    $('#statsGrid').hidden = !isDashboard;
    if (isDashboard) {
      updatePageHeading();
      renderTasks();
    }
    if (view === 'calendar') renderCalendar();
    if (view === 'habits') renderHabits();
    if (view === 'settings') renderSettings();
    closeMobileMenu();
  }

  function showTaskModal(task = null, dueDate = '') {
    elements.taskForm.reset();
    $('#taskFormError').textContent = '';
    $('#taskId').value = task?.id || '';
    $('#taskTitle').value = task?.title || '';
    $('#taskDescription').value = task?.description || '';
    $('#taskCategory').value = task?.category || getSelectedCategoryName() || state.categories.find((item) => item.name === 'Personal')?.name || state.categories[0]?.name || 'Personal';
    $('#taskPriority').value = task?.priority || 'medium';
    $('#taskDueDate').value = task?.dueDate || dueDate || '';
    $('#taskDueTime').value = task?.dueTime || '';
    $('#taskStatus').value = task?.status || 'active';
    $('#taskTags').value = (task?.tags || []).join(', ');
    $('#taskSubtasks').value = (task?.subtasks || []).map((item) => item.title).join('\n');
    $('#taskModalTitle').textContent = task ? 'Edit task' : 'Create a task';
    $('#saveTaskButton').textContent = task ? 'Save changes' : 'Save task';
    openModal(elements.taskModal, '#taskTitle');
  }

  function parseTags(value) {
    return [...new Set(value.split(',').map((tag) => tag.trim().replace(/^#/, '')).filter(Boolean))].slice(0, 10);
  }

  function parseSubtasks(value, previous = []) {
    const oldByTitle = new Map(previous.map((subtask) => [subtask.title.toLocaleLowerCase(), subtask]));
    return value.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 20).map((title) => {
      const old = oldByTitle.get(title.toLocaleLowerCase());
      return { id: old?.id || createId('subtask'), title, completed: Boolean(old?.completed) };
    });
  }

  async function saveTask(event) {
    event.preventDefault();
    const title = $('#taskTitle').value.trim();
    const dueDate = $('#taskDueDate').value;
    const dueTime = $('#taskDueTime').value;
    const id = $('#taskId').value;
    const existing = id ? state.tasks.find((task) => task.id === id) : null;
    const category = $('#taskCategory').value;
    if (!title) {
      $('#taskFormError').textContent = 'Please enter a task name.';
      $('#taskTitle').focus();
      return;
    }
    if (dueTime && !dueDate) {
      $('#taskFormError').textContent = 'Choose a due date before adding a due time.';
      $('#taskDueDate').focus();
      return;
    }

    const status = $('#taskStatus').value;
    const taskData = {
      title,
      description: $('#taskDescription').value.trim(),
      category: category || 'Personal',
      priority: $('#taskPriority').value,
      dueDate,
      dueTime,
      tags: parseTags($('#taskTags').value),
      subtasks: parseSubtasks($('#taskSubtasks').value, existing?.subtasks || []),
      status,
      completedAt: status === 'completed' ? (existing?.status === 'completed' ? existing.completedAt : Date.now()) : null
    };

    const submitButton = $('#saveTaskButton');
    submitButton.disabled = true;
    submitButton.textContent = 'Saving...';
    try {
      if (existing) {
        const updated = await TodoService.updateTodo(id, taskData);
        state.tasks = state.tasks.map((task) => task.id === id ? updated : task);
        showToast('Task updated successfully.');
      } else {
        const created = await TodoService.createTodo(taskData);
        state.tasks.unshift(created);
        showToast('New task added.');
      }
      state.tasksLoadError = '';
      closeModal(elements.taskModal);
      renderAll();
    } catch (error) {
      $('#taskFormError').textContent = error.message || 'Could not save this task.';
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = existing ? 'Save changes' : 'Save task';
    }
  }

  async function toggleTask(id, checked) {
    const task = state.tasks.find((item) => item.id === id);
    if (!task) return;
    try {
      const updated = await TodoService.updateTodo(id, {
        status: checked ? 'completed' : 'active',
        completedAt: checked ? Date.now() : null
      });
      state.tasks = state.tasks.map((item) => item.id === id ? updated : item);
      renderAll();
      showToast(checked ? 'Task completed. Great job!' : 'Task moved back to pending.');
    } catch (error) { showToast(error.message, 'error'); }
  }

  async function toggleSubtask(taskId, subtaskId, checked) {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return;
    const subtasks = task.subtasks.map((subtask) => subtask.id === subtaskId ? { ...subtask, completed: checked } : subtask);
    try {
      const updated = await TodoService.updateTodo(taskId, { subtasks });
      state.tasks = state.tasks.map((item) => item.id === taskId ? updated : item);
      renderAll();
    } catch (error) { showToast(error.message, 'error'); }
  }

  async function deleteTask(id) {
    const task = state.tasks.find((item) => item.id === id);
    if (!task) return;
    const accepted = await confirmAction('Delete this task?', `“${task.title}” will be permanently removed.`, 'Delete task');
    if (!accepted) return;
    try {
      await TodoService.deleteTodo(id);
      state.tasks = state.tasks.filter((item) => item.id !== id);
      renderAll();
      showToast('Task deleted.');
    } catch (error) { showToast(error.message, 'error'); }
  }

  async function clearCompleted() {
    const completed = state.tasks.filter((task) => task.status === 'completed');
    if (!completed.length) return;
    const accepted = await confirmAction('Clear completed tasks?', `${completed.length} completed ${completed.length === 1 ? 'task' : 'tasks'} will be removed.`, 'Clear tasks');
    if (!accepted) return;
    try {
      for (const task of completed) await TodoService.deleteTodo(task.id);
      const ids = new Set(completed.map((task) => task.id));
      state.tasks = state.tasks.filter((task) => !ids.has(task.id));
      renderAll();
      showToast('Completed tasks cleared.');
    } catch (error) { showToast(error.message, 'error'); }
  }

  function showCategoryModal(category = null) {
    $('#categoryForm').reset();
    $('#categoryFormError').textContent = '';
    $('#categoryId').value = category?.id || '';
    $('#categoryName').value = category?.name || '';
    $('#categoryColor').value = category?.color || '#7165e8';
    $('#categoryModalTitle').textContent = category ? 'Edit category' : 'Add category';
    openModal(elements.categoryModal, '#categoryName');
  }

  async function saveCategory(event) {
    event.preventDefault();
    const id = $('#categoryId').value;
    const data = { name: $('#categoryName').value.trim(), color: $('#categoryColor').value };
    if (!data.name) { $('#categoryFormError').textContent = 'Please enter a category name.'; return; }
    try {
      if (id) {
        await TodoService.updateCategory(id, data);
        showToast('Category updated.');
      } else {
        await TodoService.createCategory(data);
        showToast('Category created.');
      }
      state.categories = await TodoService.getCategories();
      state.tasks = await TodoService.getTodos();
      closeModal(elements.categoryModal);
      renderAll();
      if (state.currentView === 'settings') renderSettings();
    } catch (error) { $('#categoryFormError').textContent = error.message || 'Could not save this category.'; }
  }

  async function deleteCategory(id) {
    const category = getCategoryById(id);
    if (!category) return;
    const taskCount = state.tasks.filter((task) => task.category === category.name).length;
    const accepted = await confirmAction('Delete this category?', `${category.name} will be removed. ${taskCount} ${taskCount === 1 ? 'task will' : 'tasks will'} be moved to another category.`, 'Delete category');
    if (!accepted) return;
    try {
      await TodoService.deleteCategory(id);
      state.categories = await TodoService.getCategories();
      state.tasks = await TodoService.getTodos();
      if (state.currentCategoryId === id) state.currentCategoryId = null;
      renderAll();
      if (state.currentView === 'settings') renderSettings();
      showToast('Category deleted.');
    } catch (error) { showToast(error.message, 'error'); }
  }

  function categoryAction(event) {
    const row = event.target.closest('[data-category-id]');
    if (!row) return;
    const category = getCategoryById(row.dataset.categoryId);
    if (!category) return;
    if (event.target.closest('.edit-category')) showCategoryModal(category);
    if (event.target.closest('.delete-category')) deleteCategory(category.id);
  }

  function renderSettings() {
    renderCategoryNavigation();
    const isDark = document.body.classList.contains('dark');
    $('#settingsThemeButton').classList.toggle('is-on', isDark);
    $('#settingsThemeButton').setAttribute('aria-checked', String(isDark));
  }

  function toggleTheme() {
    const isDark = document.body.classList.toggle('dark');
    safeThemeWrite(isDark ? 'dark' : 'light');
    $('#themeIcon').textContent = isDark ? '☀' : '☾';
    $('#themeText').textContent = isDark ? 'Light mode' : 'Dark mode';
    $('#settingsThemeButton').classList.toggle('is-on', isDark);
    $('#settingsThemeButton').setAttribute('aria-checked', String(isDark));
  }

  function getHabitStreak(habit) {
    const completions = new Set(habit.completions);
    const now = new Date();
    let cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (!completions.has(toDateInput(cursor))) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (completions.has(toDateInput(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function renderHabits() {
    const completedToday = state.habits.filter((habit) => habit.completions.includes(today)).length;
    const bestStreak = Math.max(0, ...state.habits.map(getHabitStreak));
    $('#habitTotal').textContent = state.habits.length;
    $('#habitCompleted').textContent = completedToday;
    $('#habitBestStreak').textContent = `${bestStreak} ${bestStreak === 1 ? 'day' : 'days'}`;
    $('#habitList').innerHTML = state.habits.length ? state.habits.map((habit) => {
      const done = habit.completions.includes(today);
      const streak = getHabitStreak(habit);
      const totalDays = habit.completions.length;
      return `<article class="habit-card" data-habit-id="${escapeHTML(habit.id)}">
        <button class="habit-check ${done ? 'is-done' : ''}" data-toggle-habit type="button" aria-label="${done ? 'Mark' : 'Complete'} ${escapeHTML(habit.name)}" aria-pressed="${done}">${done ? '✓' : ''}</button>
        <div class="habit-main"><strong>${escapeHTML(habit.name)}</strong><span>${totalDays} total ${totalDays === 1 ? 'completion' : 'completions'}</span></div>
        <div class="habit-streak"><strong>🔥 ${streak}</strong><span>day streak</span></div>
        <div class="habit-actions"><button class="icon-action edit-habit" type="button" aria-label="Edit habit" title="Edit">✎</button><button class="icon-action delete-habit" type="button" aria-label="Delete habit" title="Delete">×</button></div>
      </article>`;
    }).join('') : '<div class="empty-state habit-empty"><div class="empty-illustration">✳</div><h3>Start a small daily habit</h3><p>Track the little actions that help you grow. Create your first habit to begin.</p><button class="primary-button" id="emptyAddHabitButton" type="button">＋ Add a habit</button></div>';
  }

  function showHabitModal(habit = null) {
    $('#habitForm').reset();
    $('#habitFormError').textContent = '';
    $('#habitId').value = habit?.id || '';
    $('#habitName').value = habit?.name || '';
    $('#habitModalTitle').textContent = habit ? 'Edit habit' : 'Create a habit';
    openModal(elements.habitModal, '#habitName');
  }

  async function saveHabit(event) {
    event.preventDefault();
    const id = $('#habitId').value;
    const name = $('#habitName').value.trim();
    if (!name) { $('#habitFormError').textContent = 'Please enter a habit name.'; return; }
    try {
      if (id) {
        const original = state.habits.find((habit) => habit.id === id);
        if (state.habits.some((habit) => habit.id !== id && habit.name.toLowerCase() === name.toLowerCase())) throw new Error('This habit already exists.');
        await TodoService.updateHabit(id, { name, completions: original.completions });
        showToast('Habit updated.');
      } else {
        await TodoService.createHabit({ name });
        showToast('Habit created.');
      }
      state.habits = await TodoService.getHabits();
      closeModal(elements.habitModal);
      renderHabits();
    } catch (error) { $('#habitFormError').textContent = error.message || 'Could not save this habit.'; }
  }

  async function toggleHabit(id) {
    const habit = state.habits.find((item) => item.id === id);
    if (!habit) return;
    const completions = new Set(habit.completions);
    if (completions.has(today)) completions.delete(today);
    else completions.add(today);
    try {
      await TodoService.updateHabit(id, { completions: [...completions].sort() });
      state.habits = await TodoService.getHabits();
      renderHabits();
      showToast(completions.has(today) ? 'Habit completed for today!' : 'Habit check-in removed.');
    } catch (error) { showToast(error.message, 'error'); }
  }

  async function deleteHabit(id) {
    const habit = state.habits.find((item) => item.id === id);
    if (!habit) return;
    const accepted = await confirmAction('Delete this habit?', `${habit.name} and its streak history will be removed.`, 'Delete habit');
    if (!accepted) return;
    try {
      await TodoService.deleteHabit(id);
      state.habits = await TodoService.getHabits();
      renderHabits();
      showToast('Habit deleted.');
    } catch (error) { showToast(error.message, 'error'); }
  }

  function renderCalendar() {
    const weekStart = new Date(state.calendarDate);
    weekStart.setHours(0, 0, 0, 0);
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);
    const weekStartDate = toDateInput(weekStart);
    const weekEndDate = toDateInput(weekEnd);
    const weekStartLabel = weekStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const weekEndLabel = weekEnd.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    $('#calendarWeekLabel').textContent = `${weekStartLabel} – ${weekEndLabel}`;
    const weekTasks = state.tasks.filter((task) => task.dueDate >= weekStartDate && task.dueDate <= weekEndDate
      && (!state.calendarCategoryFilter || task.category === state.calendarCategoryFilter));
    const calendarEmpty = $('#calendarEmpty');
    calendarEmpty.hidden = weekTasks.length > 0;
    calendarEmpty.textContent = state.calendarCategoryFilter
      ? `No ${state.calendarCategoryFilter} tasks this week. Select a day to add one.`
      : 'No tasks scheduled this week. Select a day to add one.';
    $('#calendarLegend').innerHTML = state.categories.map((category) => `
      <span class="calendar-legend-item"><span class="calendar-legend-dot" style="--category-color:${escapeHTML(category.color)}"></span>${escapeHTML(category.name)}</span>`).join('');
    const cells = [];
    for (let index = 0; index < 7; index += 1) {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + index);
      const dateString = toDateInput(date);
      const dayTasks = state.tasks.filter((task) => task.dueDate === dateString
        && (!state.calendarCategoryFilter || task.category === state.calendarCategoryFilter));
      const markerColors = [...new Set(dayTasks.map((task) => getCategoryByName(task.category)?.color || '#8b79d9'))].slice(0, 3);
      const markers = markerColors.map((color) => `<span class="calendar-day-marker" style="--marker-color:${escapeHTML(color)}"></span>`).join('');
      const dayTaskHTML = dayTasks.slice(0, 6).map((task) => `<button class="calendar-task ${task.status === 'completed' ? 'is-completed' : ''}" data-calendar-task="${escapeHTML(task.id)}" type="button" title="${escapeHTML(task.title)}"><span class="calendar-task-accent" style="--task-accent:${escapeHTML(getCategoryByName(task.category)?.color || '#8b79d9')}"></span><span class="calendar-task-title">${escapeHTML(task.title)}</span></button>`).join('');
      const remaining = dayTasks.length > 6 ? `<span class="calendar-more">+${dayTasks.length - 6} more</span>` : '';
      const emptyDay = weekTasks.length > 0 && dayTasks.length === 0 ? '<span class="calendar-day-empty">No tasks</span>' : '';
      const cellClasses = [
        dateString === today ? 'is-today' : '',
        dateString === state.calendarSelectedDate ? 'is-selected' : '',
        date.getDay() === 0 || date.getDay() === 6 ? 'is-weekend' : ''
      ].filter(Boolean).join(' ');
      const weekday = date.toLocaleDateString(undefined, { weekday: 'short' });
      const accessibleDate = date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      cells.push(`<div class="calendar-cell calendar-week-cell ${cellClasses}" data-calendar-date="${dateString}"><div class="calendar-date-row"><span class="calendar-weekday">${escapeHTML(weekday)}</span><button class="calendar-date-button" data-add-calendar-date="${dateString}" type="button" aria-label="Add task on ${escapeHTML(accessibleDate)}">${date.getDate()}</button><div class="calendar-day-markers" aria-hidden="true">${markers}</div></div><div class="calendar-day-tasks">${dayTaskHTML}${remaining}${emptyDay}</div></div>`);
    }
    $('#calendarGrid').innerHTML = cells.join('');
  }

  function renderAll() {
    renderCategoryNavigation();
    if (!['calendar', 'habits', 'settings'].includes(state.currentView)) {
      updatePageHeading();
      renderTasks();
    }
    updateStats();
    renderWeeklyChart();
    renderUpcoming();
    if (state.currentView === 'calendar') renderCalendar();
    if (state.currentView === 'habits') renderHabits();
    if (state.currentView === 'settings') renderSettings();
  }

  function closeMobileMenu() {
    elements.sidebar.classList.remove('open');
    elements.sidebarOverlay.classList.remove('visible');
    $('#mobileMenuButton').setAttribute('aria-expanded', 'false');
  }

  function toggleMobileMenu() {
    const open = !elements.sidebar.classList.contains('open');
    elements.sidebar.classList.toggle('open', open);
    elements.sidebarOverlay.classList.toggle('visible', open);
    $('#mobileMenuButton').setAttribute('aria-expanded', String(open));
  }

  function toggleTimer() {
    if (state.timerStatus === 'done') state.timerSeconds = state.timerInitialSeconds;
    if (state.timerStatus === 'running') {
      window.clearInterval(state.timerInterval);
      state.timerInterval = null;
      state.timerStatus = 'paused';
      updateTimerUI();
      return;
    }
    state.timerStatus = 'running';
    state.timerInterval = window.setInterval(() => {
      state.timerSeconds = Math.max(0, state.timerSeconds - 1);
      updateTimerUI();
      if (state.timerSeconds === 0) {
        window.clearInterval(state.timerInterval);
        state.timerInterval = null;
        state.timerStatus = 'done';
        updateTimerUI();
        showToast('Focus session complete. Take a short break!');
      }
    }, 1000);
    updateTimerUI();
  }

  function resetTimer() {
    window.clearInterval(state.timerInterval);
    state.timerInterval = null;
    state.timerSeconds = state.timerInitialSeconds;
    state.timerStatus = 'idle';
    updateTimerUI();
  }

  function updateTimerUI() {
    const minutes = String(Math.floor(state.timerSeconds / 60)).padStart(2, '0');
    const seconds = String(state.timerSeconds % 60).padStart(2, '0');
    $('#timerDisplay').textContent = `${minutes}:${seconds}`;
    $('#timerProgressBar').style.width = `${((state.timerInitialSeconds - state.timerSeconds) / state.timerInitialSeconds) * 100}%`;
    $('#timerStartButton').textContent = state.timerStatus === 'running' ? 'Pause' : state.timerStatus === 'paused' ? 'Resume' : state.timerStatus === 'done' ? 'Start again' : 'Start focus';
    $('#timerNote').textContent = state.timerStatus === 'running' ? 'You are in a focus session. Keep going!' : state.timerStatus === 'paused' ? 'Timer paused. Resume when ready.' : state.timerStatus === 'done' ? 'Well done. Take a short break.' : '25 minutes of focused work';
  }

  function updateDateLabels() {
    const current = new Date();
    const greeting = current.getHours() < 12 ? 'Good morning' : current.getHours() < 18 ? 'Good afternoon' : 'Good evening';
    $('#todayDate').textContent = current.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase();
    $('#topbarDate').textContent = current.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    $('#pageTitle').innerHTML = `${greeting}<span class="title-period">.</span>`;
  }

  function bindEvents() {
    // Sidebar navigation is delegated so dynamically-rendered categories work too.
    elements.sidebar.addEventListener('click', (event) => {
      const navButton = event.target.closest('.nav-item[data-view]');
      const categoryButton = event.target.closest('.category-item[data-category-id]');
      if (navButton) setView(navButton.dataset.view);
      if (categoryButton) setView('all', categoryButton.dataset.categoryId);
    });
    $('.brand').addEventListener('click', (event) => { event.preventDefault(); setView('overview'); });
    $('#newTaskButton').addEventListener('click', () => showTaskModal());
    $('#sidebarAddButton').addEventListener('click', () => showTaskModal());
    $('#addCategoryButton').addEventListener('click', () => showCategoryModal());
    $('#settingsAddCategoryButton').addEventListener('click', () => showCategoryModal());
    $('#settingsCategoryList').addEventListener('click', categoryAction);
    $('#categoryList').addEventListener('dblclick', (event) => {
      const row = event.target.closest('[data-category-id]');
      const category = row ? getCategoryById(row.dataset.categoryId) : null;
      if (category) showCategoryModal(category);
    });

    $('#taskForm').addEventListener('submit', saveTask);
    $('#categoryForm').addEventListener('submit', saveCategory);
    $('#habitForm').addEventListener('submit', saveHabit);
    $('#addHabitButton').addEventListener('click', () => showHabitModal());
    $('#habitList').addEventListener('click', (event) => {
      if (event.target.closest('#emptyAddHabitButton')) { showHabitModal(); return; }
      const card = event.target.closest('[data-habit-id]');
      if (!card) return;
      const habit = state.habits.find((item) => item.id === card.dataset.habitId);
      if (event.target.closest('[data-toggle-habit]')) toggleHabit(card.dataset.habitId);
      if (event.target.closest('.edit-habit')) showHabitModal(habit);
      if (event.target.closest('.delete-habit')) deleteHabit(card.dataset.habitId);
    });

    document.addEventListener('click', (event) => {
      const closeButton = event.target.closest('[data-close-modal]');
      if (closeButton) closeModal($(`#${closeButton.dataset.closeModal}`));
      if (event.target.classList.contains('modal-backdrop') && event.target !== elements.confirmModal) closeModal(event.target);
    });
    $('#confirmCancelButton').addEventListener('click', () => resolveConfirmation(false));
    $('#confirmAcceptButton').addEventListener('click', () => resolveConfirmation(true));

    $('#taskList').addEventListener('change', (event) => {
      const taskRow = event.target.closest('[data-task-id]');
      if (!taskRow) return;
      if (event.target.matches('.task-check')) toggleTask(taskRow.dataset.taskId, event.target.checked);
      if (event.target.matches('.subtask-check')) toggleSubtask(taskRow.dataset.taskId, event.target.dataset.subtaskId, event.target.checked);
    });
    $('#taskList').addEventListener('click', (event) => {
      if (event.target.closest('#retryTasksButton')) { loadTodos(); return; }
      const row = event.target.closest('[data-task-id]');
      if (event.target.closest('.empty-add-button')) { showTaskModal(); return; }
      if (!row) return;
      const task = state.tasks.find((item) => item.id === row.dataset.taskId);
      if (event.target.closest('.edit-task')) showTaskModal(task);
      if (event.target.closest('.delete-task')) deleteTask(row.dataset.taskId);
    });

    const searchBox = $('#searchBox');
    searchBox.addEventListener('click', () => {
      if (window.matchMedia('(max-width: 520px)').matches && !searchBox.classList.contains('search-open')) {
        searchBox.classList.add('search-open');
        elements.searchInput.focus();
      }
    });
    document.addEventListener('click', (event) => {
      if (!searchBox.contains(event.target) && window.matchMedia('(max-width: 520px)').matches) searchBox.classList.remove('search-open');
    });
    $('#searchInput').addEventListener('input', (event) => { state.searchTerm = event.target.value.trim(); renderTasks(); });
    $('#sortSelect').addEventListener('change', renderTasks);
    $('#categoryFilter').addEventListener('change', (event) => { state.categoryFilter = event.target.value; renderTasks(); });
    $('#priorityFilter').addEventListener('change', (event) => { state.priorityFilter = event.target.value; renderTasks(); });
    $('#filterButton').addEventListener('click', () => {
      const hidden = $('#filterRow').classList.toggle('filters-hidden');
      $('#filterButton').setAttribute('aria-expanded', String(!hidden));
    });
    $$('.filter-chip').forEach((button) => button.addEventListener('click', () => {
      state.currentFilter = button.dataset.filter;
      $$('.filter-chip').forEach((chip) => chip.classList.toggle('active', chip === button));
      renderTasks();
    }));
    $('#clearCompletedButton').addEventListener('click', clearCompleted);
    $('#themeButton').addEventListener('click', toggleTheme);
    $('#settingsThemeButton').addEventListener('click', toggleTheme);
    $('#mobileMenuButton').addEventListener('click', toggleMobileMenu);
    elements.sidebarOverlay.addEventListener('click', closeMobileMenu);
    $('#seeUpcomingButton').addEventListener('click', () => setView('upcoming'));
    $('#upcomingList').addEventListener('click', (event) => {
      const button = event.target.closest('[data-edit-task]');
      if (!button) return;
      const task = state.tasks.find((item) => item.id === button.dataset.editTask);
      if (task) showTaskModal(task);
    });

    $('#prevWeekButton').addEventListener('click', () => { state.calendarDate.setDate(state.calendarDate.getDate() - 7); state.calendarSelectedDate = ''; renderCalendar(); });
    $('#nextWeekButton').addEventListener('click', () => { state.calendarDate.setDate(state.calendarDate.getDate() + 7); state.calendarSelectedDate = ''; renderCalendar(); });
    $('#todayWeekButton').addEventListener('click', () => {
      const currentDate = new Date();
      state.calendarDate = currentDate;
      state.calendarSelectedDate = toDateInput(currentDate);
      renderCalendar();
    });
    $('#calendarCategoryFilter').addEventListener('change', (event) => {
      state.calendarCategoryFilter = event.target.value;
      renderCalendar();
    });
    $('#calendarGrid').addEventListener('click', (event) => {
      const taskButton = event.target.closest('[data-calendar-task]');
      if (taskButton) {
        const task = state.tasks.find((item) => item.id === taskButton.dataset.calendarTask);
        if (task) showTaskModal(task);
        return;
      }
      const dateButton = event.target.closest('[data-add-calendar-date]');
      if (dateButton) {
        state.calendarSelectedDate = dateButton.dataset.addCalendarDate;
        renderCalendar();
        showTaskModal(null, state.calendarSelectedDate);
      }
    });

    $('#timerStartButton').addEventListener('click', toggleTimer);
    $('#timerResetButton').addEventListener('click', resetTimer);
    document.addEventListener('keydown', (event) => {
      const tagName = document.activeElement?.tagName;
      const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName) || document.activeElement?.isContentEditable;
      if (event.key === 'Escape') {
        if (elements.confirmModal.classList.contains('open')) resolveConfirmation(false);
        else closeAllModals();
        closeMobileMenu();
      }
      if (!isTyping && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'n') { event.preventDefault(); showTaskModal(); }
      if (!isTyping && event.key === '/') { event.preventDefault(); elements.searchInput.focus(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); elements.searchInput.focus(); }
      if (event.key === 'Tab' && elements.confirmModal.classList.contains('open')) {
        const focusable = $$('button:not([disabled])', elements.confirmModal);
        if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable[focusable.length - 1].focus(); }
        else if (!event.shiftKey && document.activeElement === focusable[focusable.length - 1]) { event.preventDefault(); focusable[0].focus(); }
      }
    });
  }

  async function loadTodos() {
    state.tasksLoading = true;
    state.tasksLoadError = '';
    renderTasks();
    try {
      state.tasks = await TodoService.getTodos();
    } catch (error) {
      state.tasks = [];
      state.tasksLoadError = error.message || 'Could not load tasks from the API.';
      showToast(state.tasksLoadError, 'error');
    } finally {
      state.tasksLoading = false;
      renderAll();
    }
  }

  async function init() {
    const savedTheme = safeThemeRead();
    const useDarkTheme = savedTheme !== 'light';
    if (useDarkTheme) document.body.classList.add('dark');
    if (!savedTheme) safeThemeWrite('dark');
    $('#themeIcon').textContent = useDarkTheme ? '☀' : '☾';
    $('#themeText').textContent = useDarkTheme ? 'Light mode' : 'Dark mode';
    $('#settingsThemeButton').classList.toggle('is-on', useDarkTheme);
    $('#settingsThemeButton').setAttribute('aria-checked', String(useDarkTheme));
    updateDateLabels();
    bindEvents();
    const [tasksResult, categoriesResult, habitsResult] = await Promise.allSettled([
      TodoService.getTodos(),
      TodoService.getCategories(),
      TodoService.getHabits()
    ]);

    if (tasksResult.status === 'fulfilled') {
      state.tasks = tasksResult.value;
    } else {
      state.tasks = [];
      state.tasksLoadError = tasksResult.reason?.message || 'Could not load tasks from the API.';
    }
    state.tasksLoading = false;
    if (categoriesResult.status === 'fulfilled') state.categories = categoriesResult.value;
    if (habitsResult.status === 'fulfilled') state.habits = habitsResult.value;

    renderCategoryNavigation();
    renderAll();
    updateTimerUI();

    const loadError = [tasksResult, categoriesResult, habitsResult]
      .find((result) => result.status === 'rejected');
    if (loadError) {
      showToast(loadError.reason?.message || 'Could not load part of your workspace.', 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
}());
