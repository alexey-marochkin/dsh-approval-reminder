// @ts-check
/**
 * dsh-approval-reminder — browser half.
 *
 * Raises one Windows desktop notification per pending approval request or
 * per pending question unless that conversation is visible and focused. An
 * optional chime replaces the banner for the conversation being viewed.
 * The reminder observes Session status and navigation only; it never joins the
 * `approval/request` or `user-questions/request` waterfall, so it cannot change
 * an outcome.
 *
 * No build step: this file is the bundle served through `dsh.client`
 * (`exports["./client"]`).
 */
window.__ModuleLoader__.load({
  id: '@devos-dsh/dsh-approval-reminder',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** Client locale namespace owned by this plugin. */
    const NS = 'approvalReminder';

    /** Simplified Chinese dictionary; its key set is the reference for `en`. */
    const zh = {
      'notify.title': '需要审批',
      'notify.body': '工具 {toolName} 请求以更高权限执行',
      'notify.session': '会话：{title}',
      'notify.untitled': '未命名会话',
      'notify.test.title': '审批桌面通知',
      'notify.test.body': '通知通道可用：命令等待审批时会在这里提醒你。',
      'question.title': '需要你的选择',
      'question.body': '智能体在等你从选项里选一个',
      'section.nav': '通知提醒',
      'log.title': '通知日志',
      'log.help': '开始记录后，切换到另一个会话，等待真实问题，再回到这里。仅记录时间、事件类型和通知方式，不记录会话名称或问题内容。',
      'log.enable': '开始记录',
      'log.disable': '停止并清除本页日志',
      'log.empty': '还没有通知事件。',
      'log.recent': '最近事件（本地时间，最新在前）',
      'log.notice': '显示事件不能证明横幅可见；请求已交给 Windows 也不代表 DSH 窗口已到前台。',
      'log.copy': '复制日志',
      'log.copied': '日志已复制',
      'log.manual': '请选择日志文本，然后按 Ctrl+C。',
      'log.storage': '无法保存或读取日志。请检查浏览器是否允许本地存储。',
      'log.kind.start': '会话监听', 'log.kind.test': '测试', 'log.kind.question': '问题',
      'log.kind.approval': '审批', 'log.kind.done': '任务完成',
      'log.route.watching': '已连接', 'log.route.unavailable': '未连接',
      'log.route.foreground': '当前会话：提示音，不弹窗', 'log.route.foreground-muted': '当前会话：无声，不弹窗',
      'log.route.background': '后台会话：发送 Windows 通知', 'log.route.no-permission': '没有通知权限',
      'log.route.created': '已创建系统通知', 'log.route.show': '浏览器报告已显示',
      'log.route.activation-request': '已请求激活 DSH 窗口', 'log.route.activation-accepted': '已将请求交给 Windows', 'log.route.activation-failed': '无法将请求交给 Windows',
      'log.route.error': '通知出错', 'log.route.opened': '已点击通知', 'log.route.closed': '通知已关闭',
      'row.title': '审批桌面通知',
      'row.description': '如果其他会话需要审批或等你回答问题，或者 DSH 窗口未聚焦，将显示 Windows 桌面通知。点击通知可打开对应会话。',
      'row.granted': '已开启',
      'row.default': '未开启',
      'row.denied': '已被浏览器阻止',
      'row.unsupported': '当前环境不支持通知',
      'row.enable': '开启',
      'row.test': '发送测试通知',
      'test.native.button': '7 秒后显示测试横幅',
      'test.native.unavailable': '测试未开始。请选择一个会话，并确保已启用原生 Windows 通知。',
      'test.native.title': 'DSH 测试 №{number} — 打开所选会话',
      'test.native.body': '点击横幅，返回「{title}」。',
      'hint.denied': '请在 Edge 中允许本站点显示通知（地址栏左侧图标 → 权限）后刷新页面。',
      'hint.unsupported': '桌面通知需要 https 或 localhost 的安全上下文，并使用支持通知的浏览器。',
      'done.title': '任务完成',
      'done.row.title': '任务完成通知',
      'done.row.description': '会话转为空闲时，后台会话显示 Windows 通知；正在查看的会话仅播放已启用的页面内提示音。',
      'sound.row.title': '全局提醒提示音',
      'sound.row.description': '后台会话提醒时，用两声短提示音替代 Windows 通知音，通知横幅仍然显示。',
      'sound.row.test': '试听提示音',
      'in-page.row.title': '页面内提醒提示音',
      'in-page.row.description': 'DSH 窗口聚焦时，正在查看的会话只播放提示音，不弹出横幅。任务完成还需启用任务完成通知。',
    };

    /**
     * English dictionary. `@type` makes a missing or misspelled key a type
     * error against the Chinese key set above.
     * @type {typeof zh}
     */
    const en = {
      'notify.title': 'Approval needed',
      'notify.body': 'Tool {toolName} requests privileged execution',
      'notify.session': 'Session: {title}',
      'notify.untitled': 'Untitled conversation',
      'notify.test.title': 'Approval desktop notifications',
      'notify.test.body': 'The channel works: a command waiting for approval will appear here.',
      'question.title': 'A choice is needed',
      'question.body': 'The agent is waiting for you to pick an option',
      'section.nav': 'Notifications',
      'log.title': 'Notification log',
      'log.help': 'Start recording, open a different chat and wait for a real question, then come back here. Only the time, event type and channel are shown, never chat names or question text.',
      'log.enable': 'Start recording', 'log.disable': 'Stop and clear this log',
      'log.empty': 'No notification events yet.',
      'log.recent': 'Recent events (local time, newest first)',
      'log.notice': 'A reported show event does not prove the banner was visible. A request passed to Windows does not prove the DSH window came to the front.',
      'log.copy': 'Copy log', 'log.copied': 'Log copied',
      'log.manual': 'Select the log text and press Ctrl+C.',
      'log.storage': 'The log could not be saved or read. Check that the browser allows local storage.',
      'log.kind.start': 'Chat monitoring', 'log.kind.test': 'Test', 'log.kind.question': 'Question',
      'log.kind.approval': 'Approval', 'log.kind.done': 'Task finished',
      'log.route.watching': 'Connected', 'log.route.unavailable': 'Not connected',
      'log.route.foreground': 'Open chat: chime, no banner', 'log.route.foreground-muted': 'Open chat: silent, no banner',
      'log.route.background': 'Background chat: Windows notification requested', 'log.route.no-permission': 'No notification permission',
      'log.route.created': 'System notification created', 'log.route.show': 'Browser reported it was shown',
      'log.route.activation-request': 'Requested the DSH window', 'log.route.activation-accepted': 'Request passed to Windows', 'log.route.activation-failed': 'Could not pass the request to Windows',
      'log.route.error': 'Notification error', 'log.route.opened': 'Notification clicked', 'log.route.closed': 'Notification closed',
      'row.title': 'Approval desktop notifications',
      'row.description': 'Show a Windows notification for questions and approvals when you are in another chat or DSH is not focused. Click it to open the chat that needs you.',
      'row.granted': 'Enabled',
      'row.default': 'Off',
      'row.denied': 'Blocked by the browser',
      'row.unsupported': 'Notifications unavailable',
      'row.enable': 'Enable',
      'row.test': 'Send a test notification',
      'test.native.button': 'Show test banner in 7 seconds',
      'test.native.unavailable': 'Test not started. Select a chat and make sure native Windows notifications are enabled.',
      'test.native.title': 'DSH TEST #{number} — open selected chat',
      'test.native.body': 'Click this banner to return to “{title}”.',
      'hint.denied': 'Allow notifications for this site in Edge (site icon → Permissions), then reload the page.',
      'hint.unsupported': 'Desktop notifications need a secure context (https or localhost) and a browser that supports them.',
      'done.title': 'Task finished',
      'done.row.title': 'Task-finished notifications',
      'done.row.description': 'When a chat goes idle, show a Windows notification for a background chat, or play the enabled in-page chime for the chat you are viewing.',
      'sound.row.title': 'Global reminder chime',
      'sound.row.description': 'Play a two-tone chime instead of the Windows notification sound for background chats. The banner still appears.',
      'sound.row.test': 'Play the chime',
      'in-page.row.title': 'In-page reminder chime',
      'in-page.row.description': 'Play a chime without a banner for the chat you are viewing while DSH has focus. Completions also require task-finished notifications.',
    };

    /**
     * Russian dictionary. `@type` makes a missing or misspelled key a type
     * error against the Chinese key set above.
     * @type {typeof zh}
     */
    const ru = {
      'notify.title': 'Требуется одобрение',
      'notify.body': 'Инструмент {toolName} запрашивает запуск с повышенными правами',
      'notify.session': 'Сессия: {title}',
      'notify.untitled': 'Сессия без названия',
      'notify.test.title': 'Уведомления об одобрении',
      'notify.test.body': 'Канал уведомлений работает: когда команда будет ждать одобрения, напоминание появится здесь.',
      'question.title': 'Требуется ваш выбор',
      'question.body': 'Агент ждёт, пока вы выберете один из вариантов',
      'section.nav': 'Уведомления',
      'log.title': 'Журнал уведомлений',
      'log.help': 'Включите запись, перейдите в другой чат и дождитесь вопроса. Затем вернитесь сюда. В журнале только время, тип события и способ уведомления — без названий чатов и текстов вопросов.',
      'log.enable': 'Включить запись', 'log.disable': 'Выключить и очистить журнал',
      'log.empty': 'Событий пока нет.',
      'log.recent': 'Последние события (местное время, сначала новые)',
      'log.notice': 'Сообщение браузера о показе не подтверждает, что баннер был виден. «Запрос передан Windows» не подтверждает, что окно DSH вышло на передний план.',
      'log.copy': 'Скопировать журнал', 'log.copied': 'Журнал скопирован',
      'log.manual': 'Выделите текст журнала и нажмите Ctrl+C.',
      'log.storage': 'Не удалось сохранить или прочитать журнал. Проверьте, разрешено ли браузеру локальное хранение данных.',
      'log.kind.start': 'Источник событий чатов', 'log.kind.test': 'Тест', 'log.kind.question': 'Вопрос',
      'log.kind.approval': 'Одобрение', 'log.kind.done': 'Завершение задачи',
      'log.route.watching': 'Подключён', 'log.route.unavailable': 'Не подключён',
      'log.route.foreground': 'Открытый чат: сигнал без баннера', 'log.route.foreground-muted': 'Открытый чат: без звука и баннера',
      'log.route.background': 'Фоновый чат: запрошено уведомление Windows', 'log.route.no-permission': 'Нет разрешения на уведомления',
      'log.route.created': 'Системное уведомление создано', 'log.route.show': 'Браузер сообщил о показе',
      'log.route.activation-request': 'Запрошен вывод окна DSH', 'log.route.activation-accepted': 'Запрос передан Windows', 'log.route.activation-failed': 'Не удалось передать запрос Windows',
      'log.route.error': 'Ошибка уведомления', 'log.route.opened': 'Нажатие на уведомление', 'log.route.closed': 'Уведомление закрыто',
      'row.title': 'Уведомления об одобрении',
      'row.description': 'Если вопрос или запрос на одобрение ждёт в другом чате либо окно DSH не в фокусе, появится уведомление Windows. Нажмите его, чтобы перейти в нужный чат.',
      'row.granted': 'Включено',
      'row.default': 'Выключено',
      'row.denied': 'Заблокировано браузером',
      'row.unsupported': 'Уведомления недоступны',
      'row.enable': 'Включить',
      'row.test': 'Отправить тестовое уведомление',
      'test.native.button': 'Показать тестовый баннер через 7 секунд',
      'test.native.unavailable': 'Тест не запущен. Выберите чат и убедитесь, что нативные уведомления Windows включены.',
      'test.native.title': 'ТЕСТ DSH №{number} — открыть выбранный чат',
      'test.native.body': 'Нажмите баннер, чтобы вернуться в чат «{title}».',
      'hint.denied': 'Разрешите уведомления для этого сайта в Edge (значок сайта слева в адресной строке → Разрешения), затем обновите страницу.',
      'hint.unsupported': 'Для настольных уведомлений нужен защищённый контекст (https или localhost) и браузер с их поддержкой.',
      'done.title': 'Задача завершена',
      'done.row.title': 'Уведомления о завершении задач',
      'done.row.description': 'Сообщать, когда чат закончил работу: в фоне — уведомлением Windows, в открытом чате — сигналом, если он включён.',
      'sound.row.title': 'Глобальный звуковой сигнал',
      'sound.row.description': 'При напоминании из фонового чата воспроизводить два коротких сигнала вместо стандартного звука Windows. Сам баннер останется включён.',
      'sound.row.test': 'Прослушать сигнал',
      'in-page.row.title': 'Звуковой сигнал на странице',
      'in-page.row.description': 'В открытом чате, пока окно DSH в фокусе, подавать сигнал без баннера. Для завершения задачи также включите уведомления о завершении.',
    };

    /**
     * Page and row styles. Colors come from the public theme tokens only, so
     * light and dark themes follow without overrides; the spacing and type sizes
     * copy an existing General-section row.
     */
    const CSS = [
      '.dsh-approval-reminder-section{display:flex;flex-direction:column;width:100%}',
      '.dsh-approval-reminder-section>.dsh-approval-reminder-row:last-child{border-bottom:none}',
      '.dsh-approval-reminder-row{display:flex;justify-content:space-between;align-items:center;gap:24px;padding:16px 0;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
      '.dsh-approval-reminder-text{min-width:0}',
      '.dsh-approval-reminder-title{font-size:14px;line-height:20px;color:var(--dsw-alias-label-primary)}',
      '.dsh-approval-reminder-description{margin-top:4px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.dsh-approval-reminder-hint{margin-top:4px;font-size:12px;line-height:18px;color:var(--dsw-alias-state-warn-primary)}',
      '.dsh-approval-reminder-actions{display:flex;align-items:center;gap:8px;flex:none}',
      '.dsh-approval-reminder-status{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.dsh-approval-reminder-status--granted{color:var(--dsw-alias-state-success-primary)}',
      '.dsh-approval-reminder-status--denied{color:var(--dsw-alias-state-error-primary)}',
      '.dsh-approval-reminder-button{height:28px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}',
      '.dsh-approval-reminder-button:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1)}',
      '.dsh-approval-reminder-button:disabled{cursor:not-allowed;opacity:.4}',
      '.dsh-approval-reminder-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l2);cursor:pointer}',
      '.dsh-approval-reminder-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary)}',
      '.dsh-approval-reminder-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.dsh-approval-reminder-switch-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base);transition:transform 120ms ease}',
      '.dsh-approval-reminder-switch[aria-checked="true"] .dsh-approval-reminder-switch-thumb{transform:translateX(16px)}',
    ].join('');

    /** @returns {ApprovalPermission} */
    function readPermission() {
      return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
    }

    /** Проверяет фокус окна и видимость вкладки; видимость нужного чата проверяется отдельно. */
    function isViewingPage() {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return false;
      if (typeof document.hasFocus !== 'function') return true;
      return document.hasFocus();
    }

    /**
     * Stable identity of one pending request, used for deduplication.
     * @param {string} sessionId
     * @param {PendingInteraction} interaction
     * @returns {string}
     */
    function requestKey(sessionId, interaction) {
      return String(interaction.key === undefined ? sessionId : interaction.key);
    }

    /** Electron 44 передаёт origin и tag в WinRT без сокращения. Полный ID чата нужен только обработчику клика.
     * @param {'question'|'approval'|'done'} kind @param {string} sessionId */
    function toastTag(kind, sessionId) {
      const tag = 'dsh-' + kind + ':' + sessionId;
      if (/^[\x21-\x7e]{1,16}$/.test(tag)) return tag;
      // 64-битный FNV-1a сохраняет стабильную метку чата без длинного UUID в системном теге.
      let hash = 0xcbf29ce484222325n;
      for (let i = 0; i < sessionId.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(sessionId.charCodeAt(i))) * 0x100000001b3n);
      return 'dr' + kind[0] + hash.toString(36);
    }

    /**
     * Whether a pending interaction is an `ask_user_question` request — the
     * generic option list or its `plan-review` presentation. Either way the
     * agent is blocked until the user chooses.
     * @param {PendingInteraction} interaction
     * @returns {boolean}
     */
    function isQuestionInteraction(interaction) {
      return interaction.kind === 'question' || interaction.kind === 'plan-review';
    }

    /**
     * Whether one pending interaction is a live request worth a reminder: an
     * approval, or a question. A read-only question review card replays an
     * answered call (`review` set) and every other domain is left alone.
     * @param {PendingInteraction} interaction
     * @returns {boolean}
     */
    function isAnnounceable(interaction) {
      if (interaction.review !== undefined) return false;
      return interaction.kind === 'approval' || isQuestionInteraction(interaction);
    }

    /**
     * The copy of a question reminder: the first question of the batch, since
     * that is what the user is being asked to choose from. A request without
     * readable question text falls back to a generic line.
     * @param {PendingInteraction} interaction
     * @param {Translate} t
     * @returns {string}
     */
    function describeQuestion(interaction, t) {
      const questions = interaction.questions;
      const first = questions === undefined || questions.length === 0 ? undefined : questions[0];
      const text = first === undefined ? undefined : first.question;
      if (typeof text === 'string' && text !== '') return text;
      return t('question.body');
    }

    /** Where the task-finished switch is remembered (per browser origin). */
    const DONE_PREF_KEY = 'dsh-approval-reminder:task-finished';

    /**
     * Whether task-finished notifications are enabled. A blocked storage read
     * falls back to the default (on) instead of breaking the channel.
     * @returns {boolean}
     */
    function readDonePref() {
      try {
        const raw = window.localStorage.getItem(DONE_PREF_KEY);
        return raw === null ? true : raw === '1';
      } catch (_error) {
        return true;
      }
    }

    /** @param {boolean} enabled */
    function writeDonePref(enabled) {
      try {
        window.localStorage.setItem(DONE_PREF_KEY, enabled ? '1' : '0');
      } catch (_error) { /* private mode: keep the choice for this page only */ }
    }

    /** Where the reminder-chime switch is remembered (per origin). */
    const SOUND_PREF_KEY = 'dsh-approval-reminder:chime';

    /**
     * Whether the reminder chime is enabled. Off by default: the system
     * notification keeps its own sound unless the user opts in, in which case
     * the notification becomes `silent` and the chime is the only sound.
     * A blocked storage read also falls back to the default (off).
     * @returns {boolean}
     */
    function readSoundPref() {
      try {
        const raw = window.localStorage.getItem(SOUND_PREF_KEY);
        return raw === '1';
      } catch (_error) {
        return false;
      }
    }

    /** @param {boolean} enabled */
    function writeSoundPref(enabled) {
      try {
        window.localStorage.setItem(SOUND_PREF_KEY, enabled ? '1' : '0');
      } catch (_error) { /* private mode: keep the choice for this page only */ }
    }

    /**
     * Where the in-page reminder-chime switch is remembered (per origin). It is
     * a separate switch from the notification chime above: it covers the case
     * the desktop notification deliberately stays quiet — the user is looking
     * at the page.
     */
    const IN_PAGE_SOUND_PREF_KEY = 'dsh-approval-reminder:in-page-chime';

    /**
     * Whether the in-page reminder chime is enabled. On by default: while the
     * user is looking at the page no desktop toast is raised, so the chime is
     * the only audible cue that an approval, a question or a finished task is
     * waiting. A blocked storage read also falls back to the default (on).
     * @returns {boolean}
     */
    function readInPageSoundPref() {
      try {
        const raw = window.localStorage.getItem(IN_PAGE_SOUND_PREF_KEY);
        return raw === null ? true : raw === '1';
      } catch (_error) {
        return true;
      }
    }

    /** @param {boolean} enabled */
    function writeInPageSoundPref(enabled) {
      try {
        window.localStorage.setItem(IN_PAGE_SOUND_PREF_KEY, enabled ? '1' : '0');
      } catch (_error) { /* private mode: keep the choice for this page only */ }
    }

    /**
     * Troubleshooting switch: set `localStorage['dsh-approval-reminder:debug'] = '1'`
     * in this browser to record why a reminder was or was not announced.
     */
    const DEBUG_PREF_KEY = 'dsh-approval-reminder:debug';

    /**
     * Where the diagnostic entries are kept, so the cause can be read back
     * after the fact — DevTools only records messages logged while it is open.
     */
    const DEBUG_LOG_KEY = 'dsh-approval-reminder:log';

    /** @returns {Array<{ at: string, label: string, details: Record<string, unknown> }>} */
    function readDebugLog() {
      try {
        const raw = window.sessionStorage.getItem(DEBUG_LOG_KEY);
        if (raw === null) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch (_error) {
        return [];
      }
    }

    /**
     * Opt-in diagnostics: silent unless the debug flag is set, so the normal
     * console and storage stay clean. Each entry is appended to this tab's
     * session log and mirrored to the console.
     * @param {string} label
     * @param {Record<string, unknown>} details
     */
    function debug(label, details) {
      try {
        if (window.localStorage.getItem(DEBUG_PREF_KEY) !== '1') return;
        const entries = readDebugLog();
        entries.push({ at: new Date().toISOString(), label, details });
        if (entries.length > 100) entries.splice(0, entries.length - 100);
        window.sessionStorage.setItem(DEBUG_LOG_KEY, JSON.stringify(entries));
        console.debug('[approval-reminder]', label, details);
        if (label === 'trace') window.dispatchEvent(new Event('dsh-approval-reminder:diagnostic'));
      } catch (_error) { /* logging is best-effort */ }
    }

    let watchingChats = false;

    /** Показывает, подключена ли подписка на реальные запросы, а не только тестовая кнопка. */
    function writeWatchDiagnostic() {
      trace('start', watchingChats ? 'watching' : 'unavailable');
    }

    /** Записывает только тип события и этап доставки, без текста и идентификаторов. @param {string} kind @param {string} route */
    function trace(kind, route) {
      debug('trace', { kind, route });
    }

    /** Запрашивает только активацию окна: без адреса чата, текста вопроса и повторных попыток. @param {string} kind */
    async function requestDesktopWindow(kind) {
      trace(kind, 'activation-request');
      try {
        const response = await window.fetch('/api/approval-reminder/activate', {
          method: 'POST', headers: { 'x-dsh-reminder-click': '1' }, redirect: 'error',
        });
        trace(kind, response.status === 204 ? 'activation-accepted' : 'activation-failed');
      } catch (_error) { trace(kind, 'activation-failed'); }
    }

    /** Для рабочей версии проверяется только главная локальная страница штатной оболочки. */
    function localDesktop() {
      return window.top === window && window.dshDesktop?.protocolVersion === 1 && window.navigator.platform === 'Win32'
        && window.location.protocol === 'dsh-app:' && window.location.host === 'app';
    }

    /** Одноразовая capability-метка не содержит ID чата. */
    function nativeToken() {
      return Array.from(window.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    }

    /** Обрезаем длину в UTF-16, не оставляя половину суррогатной пары. @param {string} text @param {number} limit */
    function wireText(text, limit) { return text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, ''); }

    /** Только один точный маршрут локального прокси, без ID чата. @param {Record<string, unknown>} data @param {AbortSignal} [signal] */
    function nativePost(data, signal) {
      return window.fetch('/api/approval-reminder/native', { method: 'POST', redirect: 'error', signal,
        headers: { 'x-dsh-reminder-native': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    }

    /** Владелец и привязки живут только в памяти конкретного клиентского runtime. */
    class NativeDelivery {
      constructor() {
        this.owner = localDesktop() && typeof window.fetch === 'function' && typeof window.crypto?.getRandomValues === 'function' ? nativeToken() : '';
        /** @type {Map<string, {take: () => void, close: () => void}>} */
        this.published = new Map();
        /** @type {AbortController | null} */ this.poll = null;
        /** @type {number | undefined} */ this.retry = undefined;
        /** @type {Promise<boolean> | null} */ this.probe = null;
      }

      /** Status не регистрирует протокол. Совмещаем конкурентные проверки, но не кешируем прежний opt-in. */
      ready() {
        if (!this.owner) return Promise.resolve(false);
        if (!this.probe) this.probe = nativePost({ op: 'status' }, AbortSignal.timeout(10000))
          .then(async r => r.status === 200 && (await r.json())?.ready === true).catch(() => false)
          .finally(() => { this.probe = null; });
        return this.probe;
      }

      /** Без открытых меток не остаётся ни фонового запроса, ни таймера переподключения. @param {string} token */
      forget(token) {
        this.published.delete(token);
        if (!this.published.size) {
          this.poll?.abort();
          window.clearTimeout(this.retry);
          this.retry = undefined;
        }
      }

      /** Один long poll на owner. Удаляем привязку до навигации и игнорируем повторы/чужие метки. */
      async listen() {
        if (this.poll || this.retry !== undefined || !this.published.size) return;
        const controller = new AbortController();
        this.poll = controller;
        let delay = 100;
        try {
          const response = await nativePost({ op: 'poll', owner: this.owner }, AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]));
          if (controller.signal.aborted) return;
          if ([401, 403, 404, 409, 503].includes(response.status)) {
            for (const entry of [...this.published.values()]) entry.close();
            return;
          }
          if (response.status !== 200) throw new Error('poll');
          const { tokens } = await response.json();
          if (!Array.isArray(tokens)) throw new Error('poll');
          if (!tokens.length) delay = 1500;
          if (!controller.signal.aborted) for (const token of tokens) this.published.get(token)?.take();
        } catch (_error) { delay = 1500; }
        finally {
          this.poll = null;
          if (this.published.size) this.retry = window.setTimeout(() => { this.retry = undefined; void this.listen(); }, delay);
        }
      }

      /** Только достоверный отказ допускает второй канал; потерянное подтверждение могло последовать за показом.
       * @param {string} kind @param {string} title @param {string} body @param {boolean} silent @param {() => void} open @param {() => Notification | null} fallback */
      deliver(kind, title, body, silent, open, fallback) {
        const token = this.owner ? nativeToken() : '';
        let closed = false, sent = false;
        /** @type {number | undefined} */ let expiry;
        /** @type {Notification | null} */ let web = null;
        const release = () => { void nativePost({ op: 'close', owner: this.owner, token }, AbortSignal.timeout(10000)).catch(() => {}); };
        const close = () => {
          if (closed) return;
          closed = true;
          if (sent) { this.forget(token); release(); }
          if (expiry !== undefined) window.clearTimeout(expiry);
          if (web) { web.onclick = null; try { web.close(); } catch (_error) { /* уже закрыто */ } }
        };
        const useWeb = () => { if (!closed) web = fallback(); };
        if (!token) useWeb();
        else void (async () => {
          const ready = await this.ready();
          if (closed) return;
          if (!ready) { useWeb(); return; }
          sent = true;
          let status = 0;
          try { status = (await nativePost({ op: 'show', owner: this.owner, token, title: wireText(title, 160), body: wireText(body, 2048), silent }, AbortSignal.timeout(45000))).status; }
          catch (_error) { /* Не повторяем show при разрыве связи. */ }
          if (closed) { release(); return; } // close мог добраться до Host раньше show.
          if ([400, 401, 403, 404, 405, 409, 413, 415, 503].includes(status)) { sent = false; useWeb(); return; }
          trace(kind, status === 204 ? 'created' : 'error');
          this.published.set(token, { close, take: () => { close(); trace(kind, 'opened'); open(); } });
          expiry = window.setTimeout(close, 24 * 60 * 60 * 1000);
          void this.listen();
        })().catch(() => trace(kind, 'error'));
        return { close, get native() { return sent; } };
      }
    }

    /** Создание уведомления не доказывает показ баннера: события платформы записываются отдельно.
     * @param {Notification} notification @param {string} kind */
    function observeNotification(notification, kind) {
      trace(kind, 'created');
      notification.onshow = () => trace(kind, 'show');
      notification.onerror = () => trace(kind, 'error');
      notification.onclose = () => trace(kind, 'closed');
    }

    /**
     * The facts that decide whether a reminder may be announced: page
     * visibility and focus, the window geometry, and the switches.
     * @returns {Record<string, unknown>}
     */
    function reminderState() {
      const screen = typeof window === 'undefined' ? undefined : window.screen;
      return {
        viewing: isViewingPage(),
        visibility: typeof document === 'undefined' ? undefined : document.visibilityState,
        focused: typeof document !== 'undefined' && typeof document.hasFocus === 'function' ? document.hasFocus() : undefined,
        outer: typeof window === 'undefined' ? undefined : [window.outerWidth, window.outerHeight],
        inner: typeof window === 'undefined' ? undefined : [window.innerWidth, window.innerHeight],
        screen: screen === undefined ? undefined : [screen.width, screen.height],
        avail: screen === undefined ? undefined : [screen.availWidth, screen.availHeight],
        dpr: typeof window === 'undefined' ? undefined : window.devicePixelRatio,
        permission: readPermission(),
        soundEnabled: readSoundPref(),
        inPageEnabled: readInPageSoundPref(),
        doneEnabled: readDonePref(),
      };
    }

    /**
     * Short two-tone chime synthesized with Web Audio. Desktop notifications
     * can be silently dropped — Chromium suppresses popups while a browser
     * window is fullscreen, and Windows may suppress them in other states — so
     * the chime is the alert channel that still reaches the user. When the
     * chime is available the desktop notification is marked `silent`, so the
     * reminder sounds exactly once.
     */
    class AlertChime {
      /** @param {{ report: (error: unknown) => void }} deps */
      constructor(deps) {
        this.deps = deps;
        /** @type {AudioContext | null} */
        this.context = null;
      }

      /**
       * Whether the chime can sound right now: the context exists and is
       * running. When it cannot, callers leave the desktop notification audible
       * instead of marking it `silent`.
       * @returns {boolean}
       */
      ready() {
        return this.context !== null && this.context.state === 'running';
      }

      /**
       * Create and resume the audio context inside a user gesture — the only
       * moment Chromium's autoplay policy lets audio start.
       */
      unlock() {
        try {
          const context = this.ensure();
          if (context === null) return;
          if (context.state === 'suspended') {
            void context.resume().catch(() => { /* autoplay policy refused */ });
          }
        } catch (error) {
          this.deps.report(error);
        }
      }

      /** Play the chime; silently does nothing when audio is unavailable. */
      play() {
        try {
          const context = this.ensure();
          if (context === null) {
            debug('chime unavailable: no AudioContext', reminderState());
            return;
          }
          if (context.state === 'suspended') {
            void context.resume().catch(() => { /* autoplay policy refused */ });
          }
          debug('chime playing', { state: context.state, ...reminderState() });
          const start = context.currentTime + 0.02;
          const tones = [880, 1174.66];
          for (let index = 0; index < tones.length; index += 1) {
            const at = start + index * 0.16;
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.type = 'sine';
            oscillator.frequency.value = tones[index];
            gain.gain.setValueAtTime(0.0001, at);
            gain.gain.linearRampToValueAtTime(0.1, at + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.15);
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start(at);
            oscillator.stop(at + 0.16);
          }
        } catch (error) {
          this.deps.report(error);
        }
      }

      /** Release the audio device with the plugin. */
      dispose() {
        const context = this.context;
        this.context = null;
        if (context === null) return;
        try {
          void context.close().catch(() => { /* already closed */ });
        } catch (_error) { /* already closed */ }
      }

      /**
       * Lazily create the audio context.
       * @returns {AudioContext | null}
       */
      ensure() {
        if (this.context !== null) return this.context;
        if (typeof window === 'undefined') return null;
        /** @type {typeof AudioContext | undefined} */
        const Ctor = window.AudioContext
          || /** @type {{ webkitAudioContext?: typeof AudioContext }} */ (window).webkitAudioContext;
        if (typeof Ctor !== 'function') return null;
        try {
          const created = new Ctor();
          this.context = created;
          debug('audio context created', { state: created.state });
        } catch (error) {
          this.deps.report(error);
          return null;
        }
        return this.context;
      }
    }

    /**
     * One desktop notification per pending interaction that needs the user
     * (approval or question), keyed by Session identity and request key, plus
     * the completion toasts, plus the in-page chime that covers the same events
     * while the page is being viewed. Nothing is raised while the notification
     * permission is not granted; the next snapshot change after granting
     * flushes the backlog (the in-page chime needs no permission at all).
     */
    class ReminderNotifier {
      /** @param {NotifierDeps} deps */
      constructor(deps) {
        this.deps = deps;
        this.native = new NativeDelivery();
        /** @type {() => string | undefined} */ this.targetChat = () => undefined;
        /** @type {number | undefined} */ this.testTimer = undefined;
        /** @type {ReminderHandle | null} */ this.testHandle = null;
        /** @type {SessionStatusObservable | undefined} */
        this.status = undefined;
        /** @type {() => string | undefined} */
        this.selectedChat = () => undefined;
        /**
         * Open desktop notifications, keyed by Session identity.
         * @type {Map<string, { key: string, notification: ReminderHandle | null }>}
         */
        this.notified = new Map();
        /**
         * Requests already announced, so leaving the page again cannot nag twice.
         * @type {Map<string, string>}
         */
        this.delivered = new Map();
        /**
         * Pending requests already sounded while the page was being viewed, so
         * the in-page chime plays once per request. Kept apart from `delivered`:
         * leaving the page unsolved must still raise the desktop toast.
         * @type {Map<string, string>}
         */
        this.chimed = new Map();
        /**
         * Last observed running state per Session: a completion is a true→false
         * transition, never a first reading, so an already idle page is silent.
         * @type {Map<string, boolean>}
         */
        this.running = new Map();
        /**
         * Task-finished notifications currently on screen, keyed by Session.
         * @type {Map<string, ReminderHandle>}
         */
        this.doneToasts = new Map();
      }

      /**
       * Перепроверяет запросы и при смене чата или панели, даже если сам запрос не изменился.
       * @param {SessionStatusObservable} status @param {MainChatObservable} current @param {MainPanelObservable} panel
       */
      watch(status, current, panel) {
        this.status = status;
        this.targetChat = () => current.getSnapshot().key;
        this.selectedChat = () => panel.getSnapshot().activePanelId === null ? this.targetChat() : undefined;
        const sync = () => this.sync();
        const stops = [status.subscribe(sync), current.subscribe(sync), panel.subscribe(sync)];
        watchingChats = true;
        writeWatchDiagnostic();
        sync();
        return () => {
          watchingChats = false;
          writeWatchDiagnostic();
          for (const stop of stops) stop();
          this.status = undefined;
          this.selectedChat = this.targetChat = () => undefined;
          this.dispose();
        };
      }

      /** Выбирает канал отдельно для каждого чата: видимый чат — звук, остальные — уведомление Windows. */
      sync() {
        if (this.status === undefined) return;
        const pending = this.collect();
        this.reconcile(pending);
        const finished = this.trackRunning();
        const state = reminderState();
        const pendingKinds = [...pending.values()].map((interaction) => interaction.kind);
        const visibleChat = state.viewing === true ? this.selectedChat() : undefined;
        let inPageSound = false;
        if (visibleChat !== undefined) {
          // Windows может активировать окно раньше, чем poll доставит метку. Один фокус не отзывает нативный клик.
          if (!this.notified.get(visibleChat)?.notification?.native) this.close(visibleChat);
          if (!this.doneToasts.get(visibleChat)?.native) this.closeDone(visibleChat);
          inPageSound = this.takeInPageChime(visibleChat, pending.get(visibleChat), finished.includes(visibleChat));
          pending.delete(visibleChat);
        }
        if (state.permission !== 'granted') {
          if (inPageSound) this.deps.playAlertSound();
          for (const interaction of pending.values()) trace(isQuestionInteraction(interaction) ? 'question' : 'approval', 'no-permission');
          if (readDonePref() && finished.some(id => id !== visibleChat && !this.deps.isSubagent(id))) trace('done', 'no-permission');
          debug('reminder skipped: notification permission is not granted', { ...state, pendingKinds });
          return;
        }
        // A desktop notification can be dropped without notice (browser
        // fullscreen, Windows suppression), so when the chime is available it
        // carries the sound and the notification is created `silent`: the
        // reminder is heard exactly once, whichever channel survives.
        const soundEnabled = this.deps.alertSoundEnabled();
        const chimeReady = this.deps.chimeReady();
        const soundPlayed = inPageSound || (soundEnabled && chimeReady);
        let announced = false;
        for (const [sessionId, interaction] of pending) {
          const key = requestKey(sessionId, interaction);
          if (this.delivered.get(sessionId) === key) continue;
          this.delivered.set(sessionId, key);
          this.raise(sessionId, interaction, soundPlayed);
          announced = true;
        }
        if (readDonePref()) {
          for (const sessionId of finished) {
            if (sessionId === visibleChat || this.deps.isSubagent(sessionId)) continue;
            this.raiseDone(sessionId, soundPlayed);
            announced = true;
          }
        }
        if (inPageSound || (announced && soundPlayed)) this.deps.playAlertSound();
        if (!announced) return;
        debug('reminder announced', {
          ...state,
          pending: pending.size,
          pendingKinds,
          finished: finished.length,
          soundEnabled,
          chimeReady,
          soundPlayed,
        });
      }

      /** Для видимого чата учитывает сигнал один раз, не повторяя уже показанное уведомление.
       * @param {string} sessionId @param {PendingInteraction | undefined} interaction @param {boolean} finished
       */
      takeInPageChime(sessionId, interaction, finished) {
        if (!interaction && !finished) return false;
        const key = interaction && requestKey(sessionId, interaction);
        const fresh = key !== undefined && this.chimed.get(sessionId) !== key && this.delivered.get(sessionId) !== key;
        const completion = finished && readDonePref() && !this.deps.isSubagent(sessionId);
        const audible = this.deps.inPageChimeEnabled() && this.deps.chimeReady();
        const route = audible ? 'foreground' : 'foreground-muted';
        if (fresh && interaction) trace(isQuestionInteraction(interaction) ? 'question' : 'approval', route);
        if (completion) trace('done', route);
        if (!audible) return false;
        if (fresh) this.chimed.set(sessionId, key);
        if (fresh || completion) debug('in-page chime played', { fresh, completions: Number(completion) });
        return fresh || completion;
      }

      /**
       * Sessions that stopped running since the previous snapshot.
       * @returns {string[]}
       */
      trackRunning() {
        const observable = this.status;
        if (observable === undefined) return [];
        /** @type {Map<string, boolean>} */
        const next = new Map();
        /** @type {string[]} */
        const finished = [];
        for (const [sessionId, status] of observable.getSnapshot()) {
          const running = status !== undefined && status.running === true;
          next.set(sessionId, running);
          if (this.running.get(sessionId) === true && !running) finished.push(sessionId);
        }
        // Новая задача/исчезнувшая сессия делают предыдущее завершение неактуальным.
        for (const id of this.doneToasts.keys()) if (next.get(id) !== false) this.closeDone(id);
        this.running = next;
        return finished;
      }

      /**
       * Pending interactions that need the user (approvals and questions),
       * keyed by Session identity. The status snapshot only surfaces the
       * highest-precedence one per Session.
       * @returns {Map<string, PendingInteraction>}
       */
      collect() {
        /** @type {Map<string, PendingInteraction>} */
        const pending = new Map();
        const observable = this.status;
        if (observable === undefined) return pending;
        for (const [sessionId, status] of observable.getSnapshot()) {
          const interaction = status === undefined ? undefined : status.pendingInteraction;
          if (interaction === undefined || interaction === null) continue;
          if (!isAnnounceable(interaction)) continue;
          pending.set(sessionId, interaction);
        }
        return pending;
      }

      /**
       * Forget requests that settled or were replaced.
       * @param {Map<string, PendingInteraction>} pending
       */
      reconcile(pending) {
        for (const sessionId of [...this.notified.keys()]) {
          const entry = this.notified.get(sessionId);
          if (entry === undefined) continue;
          const current = pending.get(sessionId);
          if (current !== undefined && requestKey(sessionId, current) === entry.key) continue;
          this.close(sessionId);
        }
        for (const sessionId of [...this.delivered.keys()]) {
          const current = pending.get(sessionId);
          if (current !== undefined && requestKey(sessionId, current) === this.delivered.get(sessionId)) continue;
          this.delivered.delete(sessionId);
        }
        for (const sessionId of [...this.chimed.keys()]) {
          const current = pending.get(sessionId);
          if (current !== undefined && requestKey(sessionId, current) === this.chimed.get(sessionId)) continue;
          this.chimed.delete(sessionId);
        }
      }

      /**
       * Ask the browser for the notification permission. Requires a user
       * gesture; without one the call resolves without prompting.
       * @returns {Promise<ApprovalPermission>} the permission observed after the request
       */
      requestPermission() {
        if (readPermission() !== 'default') return Promise.resolve(readPermission());
        try {
          return Promise.resolve(Notification.requestPermission()).then((value) => {
            this.sync();
            return value;
          }, (error) => {
            this.deps.report(error);
            return readPermission();
          });
        } catch (error) {
          this.deps.report(error);
          return Promise.resolve(readPermission());
        }
      }

      /**
       * Raise one unfiltered notification so the user can prove the channel
       * works without waiting for a real approval request.
       * @returns {boolean | Promise<boolean>} Браузерный баннер создан либо нативный тест запланирован.
       */
      test() {
        if (readPermission() !== 'granted') { trace('test', 'no-permission'); return false; }
        const t = this.deps.translate();
        if (this.native.owner) {
          const id = this.targetChat(); // В Настройках открыт другой panel, но текущий разговор остаётся выбранным.
          const owner = this.status;
          if (!id || !owner || this.testTimer !== undefined) return false;
          return this.native.ready().then(ready => {
            if (!ready || this.status !== owner || this.testTimer !== undefined) return false;
            const number = this.testNumber();
            this.testHandle?.close();
            this.testTimer = window.setTimeout(() => {
              this.testTimer = undefined;
              if (this.status !== owner || readPermission() !== 'granted') return;
              const title = t('test.native.title', { number });
              const body = t('test.native.body', { title: this.deps.sessionTitle(id) || t('notify.untitled') });
              this.testHandle = this.publish('test', id, title, body, true, false);
            }, 7000);
            return true;
          });
        }
        try {
          const notification = new Notification(t('notify.test.title'), { body: t('notify.test.body') });
          observeNotification(notification, 'test');
          notification.onclick = () => {
            trace('test', 'opened');
            try { notification.close(); } catch (_error) { /* already closed */ }
          };
          return true;
        } catch (error) {
          trace('test', 'error');
          this.deps.report(error);
          return false;
        }
      }

      /** Следующий номер добровольной проверки этой страницы, без хранения меток, заголовков или чатов. */
      testNumber() {
        const key = 'dsh-approval-reminder:test-number';
        this.lastTestNumber ??= 3;
        try {
          const n = Number(window.sessionStorage.getItem(key));
          if (Number.isSafeInteger(n) && n > this.lastTestNumber && n < 1000000000) this.lastTestNumber = n;
          window.sessionStorage.setItem(key, String(this.lastTestNumber + 1));
        } catch (_error) { /* Номер останется в памяти до перезагрузки. */ }
        return ++this.lastTestNumber;
      }

      /** Отзываем привязки и ещё не сработавший добровольный тест вместе с владельцем подписки. */
      dispose() {
        if (this.testTimer !== undefined) window.clearTimeout(this.testTimer);
        this.testTimer = undefined;
        this.testHandle?.close();
        this.testHandle = null;
        for (const sessionId of [...this.notified.keys()]) this.close(sessionId);
        for (const sessionId of [...this.doneToasts.keys()]) this.closeDone(sessionId);
        this.delivered.clear();
        this.chimed.clear();
        this.running.clear();
      }

      /**
       * @param {string} sessionId
       */
      close(sessionId) {
        const entry = this.notified.get(sessionId);
        if (entry === undefined) return;
        this.notified.delete(sessionId);
        if (entry.notification === null) return;
        try { entry.notification.close(); } catch (_error) { /* already closed */ }
      }

      /**
       * Raise the notification of one pending interaction. Approvals and
       * questions share every rule (only pulled, only once, click to answer,
       * pinned on screen) and differ only in copy and tag.
       * @param {string} sessionId
       * @param {PendingInteraction} interaction
       * @param {boolean} silent whether the chime carries the sound
       */
      raise(sessionId, interaction, silent) {
        const t = this.deps.translate();
        const question = isQuestionInteraction(interaction);
        const kind = question ? 'question' : 'approval';
        trace(kind, 'background');
        /** @type {{ key: string, notification: ReminderHandle | null }} */
        const entry = {
          key: requestKey(sessionId, interaction),
          notification: null,
        };
        // Record before constructing: a refused construction must not be
        // retried on every later snapshot change.
        this.notified.set(sessionId, entry);
        try {
          const reason = this.describe(interaction, t);
          const title = this.deps.sessionTitle(sessionId);
          const sessionLine = t('notify.session', { title: title || t('notify.untitled') });
          const body = reason === '' ? sessionLine : reason + '\n' + sessionLine;
          entry.notification = this.publish(kind, sessionId, question ? t('question.title') : t('notify.title'), body, silent, true);
        } catch (error) {
          trace(kind, 'error');
          this.deps.report(error);
        }
      }

      /**
       * Human copy for one pending interaction: the first question for a
       * question request, otherwise the localized reason, raw reason, then the
       * requesting tool's name.
       * @param {PendingInteraction} interaction
       * @param {Translate} t
       * @returns {string}
       */
      describe(interaction, t) {
        if (isQuestionInteraction(interaction)) return describeQuestion(interaction, t);
        if (interaction.displayReason !== undefined && interaction.displayReason !== null) {
          const text = this.deps.resolveText(interaction.displayReason);
          if (typeof text === 'string' && text !== '') return text;
        }
        if (typeof interaction.reason === 'string' && interaction.reason !== '') return interaction.reason;
        const toolName = interaction.toolName === undefined ? '?' : String(interaction.toolName);
        return t('notify.body', { toolName });
      }

      /**
       * Announce one Session that just stopped running. Completion toasts are
       * transient (they do not demand an answer), so they may expire on their
       * own instead of staying on screen like an approval request.
       * @param {string} sessionId
       * @param {boolean} silent whether the chime carries the sound
       */
      raiseDone(sessionId, silent) {
        const t = this.deps.translate();
        trace('done', 'background');
        this.closeDone(sessionId);
        try {
          const title = this.deps.sessionTitle(sessionId);
          const sessionLine = t('notify.session', { title: title || t('notify.untitled') });
          this.doneToasts.set(sessionId, this.publish('done', sessionId, t('done.title'), sessionLine, silent, false));
        } catch (error) {
          trace('done', 'error');
          this.deps.report(error);
        }
      }

      /** Оба канала открывают один захваченный чат; нативному пути не нужен window.focus() или старый POST.
       * @param {'question'|'approval'|'done'|'test'} kind @param {string} sessionId @param {string} title @param {string} body @param {boolean} silent @param {boolean} pinned */
      publish(kind, sessionId, title, body, silent, pinned) {
        return this.native.deliver(kind, title, body, silent, () => this.deps.openSession(sessionId), () => {
          if (kind === 'test') { trace(kind, 'unavailable'); return null; } // Диагностика Desktop не подменяет native браузерным баннером.
          try {
            const notification = new Notification(title, { body, tag: toastTag(kind, sessionId), requireInteraction: pinned, silent });
            observeNotification(notification, kind);
            this.bindClick(notification, kind, sessionId);
            return notification;
          } catch (error) { trace(kind, 'error'); this.deps.report(error); return null; }
        });
      }

      /** По клику выбирает чат; только настоящий клик по баннеру фонового Desktop запрашивает окно Windows.
       * @param {Notification} notification @param {string} kind @param {string} sessionId */
      bindClick(notification, kind, sessionId) {
        notification.onclick = (event) => {
          notification.onclick = null;
          const activate = event?.isTrusted === true && event.target === notification && event.currentTarget === notification
            && !isViewingPage() && window.dshDesktop?.protocolVersion === 1 && window.top === window
            && window.location.protocol === 'dsh-app:' && window.location.hostname === 'app' && window.navigator.platform === 'Win32';
          trace(kind, 'opened');
          this.deps.openSession(sessionId);
          if (activate) void requestDesktopWindow(kind);
          try { window.focus(); } catch (_error) { /* фокус вкладки — по возможности */ }
          try { notification.close(); } catch (_error) { /* уже закрыто */ }
        };
      }

      /** @param {string} sessionId */
      closeDone(sessionId) {
        const notification = this.doneToasts.get(sessionId);
        if (notification === undefined) return;
        this.doneToasts.delete(sessionId);
        try { notification.close(); } catch (_error) { /* already closed */ }
      }
    }

    /**
     * Ask for the notification permission and unlock audio on the first user
     * gesture of this page load. Chromium requires user activation for both the
     * permission prompt and starting Web Audio, so one listener covers both.
     * @param {ReminderNotifier} notifier
     * @param {AlertChime} chime
     * @returns {() => void} disposer removing the listeners
     */
    function installGestureHooks(notifier, chime) {
      const options = { capture: true, passive: true };
      function remove() {
        document.removeEventListener('pointerdown', onGesture, options);
        document.removeEventListener('keydown', onGesture, options);
      }
      function onGesture() {
        remove();
        if (readPermission() === 'default') void notifier.requestPermission();
        chime.unlock();
        // Audio may have just become available, so a request that arrived while
        // the page was being viewed (and was skipped then) can chime now.
        notifier.sync();
      }
      document.addEventListener('pointerdown', onGesture, options);
      document.addEventListener('keydown', onGesture, options);
      return remove;
    }

    /**
     * One row of the notifications settings page: current permission state, the
     * enable path, and a test notification.
     * @param {ApprovalReminderRowProps} props row props: the localized `t` and the injected face.
     * @returns {import('react').ReactElement} the preference row.
     */
    function ApprovalReminderRow(props) {
      const t = props.t;
      const [permission, setPermission] = React.useState(readPermission);
      const [busy, setBusy] = React.useState(false);
      const [testFailed, setTestFailed] = React.useState(false);
      const test = async () => {
        if (busy) return;
        if (!props.nativeTest) { props.sendTest(); return; }
        setBusy(true); setTestFailed(false);
        try { if (await props.sendTest()) props.close?.(); else setTestFailed(true); }
        catch (_error) { setTestFailed(true); }
        finally { setBusy(false); }
      };

      const enable = () => {
        if (busy) return;
        setBusy(true);
        Promise.resolve(props.requestPermission()).then(
          (value) => {
            setBusy(false);
            setPermission(value);
          },
          () => {
            setBusy(false);
            setPermission(readPermission());
          },
        );
      };

      const statusKey = permission === 'granted' ? 'row.granted'
        : permission === 'denied' ? 'row.denied'
          : permission === 'unsupported' ? 'row.unsupported'
            : 'row.default';
      const hint = testFailed ? t('test.native.unavailable') : permission === 'denied' ? t('hint.denied')
        : permission === 'unsupported' ? t('hint.unsupported')
          : null;

      /** @type {import('react').ReactElement[]} */
      const actions = [
        h('span', {
          key: 'status',
          className: 'dsh-approval-reminder-status dsh-approval-reminder-status--' + permission,
        }, t(statusKey)),
      ];
      if (permission === 'default') {
        actions.push(h('button', {
          key: 'enable',
          type: 'button',
          className: 'dsh-approval-reminder-button',
          disabled: busy,
          onClick: enable,
        }, t('row.enable')));
      }
      if (permission === 'granted') {
        actions.push(h('button', {
          key: 'test',
          type: 'button',
          className: 'dsh-approval-reminder-button',
          disabled: busy, onClick: test,
        }, t(props.nativeTest ? 'test.native.button' : 'row.test')));
      }

      return h('div', { className: 'dsh-approval-reminder-row' }, [
        h('div', { key: 'text', className: 'dsh-approval-reminder-text' }, [
          h('div', { key: 'title', className: 'dsh-approval-reminder-title' }, t('row.title')),
          h('div', { key: 'description', className: 'dsh-approval-reminder-description' }, t('row.description')),
          hint === null ? null : h('div', { key: 'hint', className: 'dsh-approval-reminder-hint' }, hint),
        ]),
        h('div', { key: 'actions', className: 'dsh-approval-reminder-actions' }, actions),
      ]);
    }

    /**
     * One row of the notifications settings page: a switch bound to a
     * `localStorage` preference, plus an optional button that exercises an
     * injected action (the chime preview). The choice lives in this browser, so
     * it applies immediately and survives reloads without a Host round-trip.
     * @param {{ titleKey: string, descriptionKey: string, testLabelKey?: string, read: () => boolean, write: (enabled: boolean) => void }} spec
     * @returns {(props: SwitchRowProps) => import('react').ReactElement}
     */
    function createSwitchRow(spec) {
      return function SwitchRow(props) {
        const t = props.t;
        const [enabled, setEnabled] = React.useState(spec.read);
        const toggle = () => {
          const next = !enabled;
          setEnabled(next);
          spec.write(next);
        };
        /** @type {import('react').ReactElement[]} */
        const actions = [];
        if (spec.testLabelKey !== undefined && typeof props.playSound === 'function') {
          actions.push(h('button', {
            key: 'test',
            type: 'button',
            className: 'dsh-approval-reminder-button',
            onClick: () => { props.playSound?.(); },
          }, t(spec.testLabelKey)));
        }
        actions.push(h('button', {
          key: 'switch',
          type: 'button',
          role: 'switch',
          'aria-checked': enabled,
          'aria-label': t(spec.titleKey),
          className: 'dsh-approval-reminder-switch',
          onClick: toggle,
        }, h('span', { className: 'dsh-approval-reminder-switch-thumb' })));
        return h('div', { className: 'dsh-approval-reminder-row' }, [
          h('div', { key: 'text', className: 'dsh-approval-reminder-text' }, [
            h('div', { key: 'title', className: 'dsh-approval-reminder-title' }, t(spec.titleKey)),
            h('div', { key: 'description', className: 'dsh-approval-reminder-description' }, t(spec.descriptionKey)),
          ]),
          h('div', { key: 'actions', className: 'dsh-approval-reminder-actions' }, actions),
        ]);
      };
    }

    /** Task-finished notification switch. */
    const CompletionReminderRow = createSwitchRow({
      titleKey: 'done.row.title',
      descriptionKey: 'done.row.description',
      read: readDonePref,
      write: writeDonePref,
    });

    /** Global reminder chime switch (the audio alert that survives dropped toasts). */
    const SoundReminderRow = createSwitchRow({
      titleKey: 'sound.row.title',
      descriptionKey: 'sound.row.description',
      testLabelKey: 'sound.row.test',
      read: readSoundPref,
      write: writeSoundPref,
    });

    /** In-page reminder chime switch (sounds while the page is being viewed). */
    const InPageSoundRow = createSwitchRow({
      titleKey: 'in-page.row.title',
      descriptionKey: 'in-page.row.description',
      testLabelKey: 'sound.row.test',
      read: readInPageSoundPref,
      write: writeInPageSoundPref,
    });

    /** Читает только разрешённые поля журнала: время и два известных кода; старые отладочные записи скрыты.
     * @param {Translate} t
     */
    function diagnosticLines(t) {
      const kinds = ['start', 'test', 'question', 'approval', 'done'];
      const routes = ['watching', 'unavailable', 'foreground', 'foreground-muted', 'background', 'no-permission', 'created', 'show', 'error', 'opened', 'closed', 'activation-request', 'activation-accepted', 'activation-failed'];
      const lines = [];
      for (const entry of readDebugLog().reverse()) {
        if (entry?.label !== 'trace' || !entry.details || typeof entry.at !== 'string') continue;
        const { kind, route } = entry.details;
        if (typeof kind !== 'string' || typeof route !== 'string' || !kinds.includes(kind) || !routes.includes(route)) continue;
        const at = new Date(entry.at);
        if (!Number.isFinite(at.getTime())) continue;
        lines.push(`${at.toLocaleTimeString()} — ${t('log.kind.' + kind)}: ${t('log.route.' + route)}`);
        if (lines.length === 20) break;
      }
      return lines.join('\n');
    }

    /** Показывает журнал этой вкладки и позволяет передать в чат только тот текст, который виден на экране.
     * @param {{ t: Translate }} props
     */
    function NotificationLog({ t }) {
      const [enabled, setEnabled] = React.useState(false);
      const [text, setText] = React.useState('');
      const [feedback, setFeedback] = React.useState('');
      const area = React.useRef(/** @type {HTMLTextAreaElement | null} */ (null));
      const refresh = React.useCallback(() => {
        try {
          const on = window.localStorage.getItem(DEBUG_PREF_KEY) === '1';
          // readDebugLog() возвращает [] и при сбое: не выдаём недоступное хранилище за пустой журнал.
          if (on) window.sessionStorage.getItem(DEBUG_LOG_KEY);
          setEnabled(on);
          setText(on ? diagnosticLines(t) : '');
        } catch (_error) {
          setEnabled(false);
          setText('');
          setFeedback('log.storage');
        }
      }, [t]);
      React.useEffect(() => {
        window.addEventListener('dsh-approval-reminder:diagnostic', refresh);
        window.addEventListener('storage', refresh);
        refresh();
        return () => {
          window.removeEventListener('dsh-approval-reminder:diagnostic', refresh);
          window.removeEventListener('storage', refresh);
        };
      }, [refresh]);

      // Проверяет доступность хранилища до включения записи; отключение удаляет журнал этой вкладки.
      const toggle = () => {
        setFeedback('');
        try {
          if (enabled) {
            window.sessionStorage.removeItem(DEBUG_LOG_KEY);
            window.localStorage.removeItem(DEBUG_PREF_KEY);
          } else {
            const log = window.sessionStorage;
            const previous = log.getItem(DEBUG_LOG_KEY);
            window.localStorage.setItem(DEBUG_PREF_KEY, '1');
            writeWatchDiagnostic();
            // debug() намеренно скрывает ошибку квоты. Считаем запись включённой лишь после сохранения первой строки.
            if (log.getItem(DEBUG_LOG_KEY) === previous) {
              window.localStorage.removeItem(DEBUG_PREF_KEY);
              setFeedback('log.storage');
            }
          }
        } catch (_error) { setFeedback('log.storage'); }
        refresh();
      };
      // Если буфер обмена недоступен, выделяет тот же текст для обычного копирования с клавиатуры.
      const copy = async () => {
        try {
          await navigator.clipboard.writeText(text);
          setFeedback('log.copied');
        } catch (_error) {
          area.current?.focus();
          area.current?.select();
          setFeedback('log.manual');
        }
      };
      return h('section', { 'aria-label': t('log.title'), style: { padding: '16px 0' } },
        h('h3', { className: 'dsh-approval-reminder-title', style: { margin: 0 } }, t('log.title')),
        h('p', { className: 'dsh-approval-reminder-description' }, t('log.help')),
        h('div', { className: 'dsh-approval-reminder-actions', style: { flexWrap: 'wrap' } },
          h('button', { type: 'button', className: 'dsh-approval-reminder-button', onClick: toggle }, t(enabled ? 'log.disable' : 'log.enable')),
          enabled && text ? h('button', { type: 'button', className: 'dsh-approval-reminder-button', onClick: copy }, t('log.copy')) : null),
        enabled && !text ? h('p', { className: 'dsh-approval-reminder-description' }, t('log.empty')) : null,
        enabled && text ? h('label', { className: 'dsh-approval-reminder-description', style: { display: 'block' } },
          t('log.recent'), h('textarea', { ref: area, readOnly: true, rows: Math.min(7, text.split('\n').length + 1), value: text,
            style: { width: '100%', boxSizing: 'border-box', resize: 'vertical', display: 'block', marginTop: 4, padding: 6, font: 'inherit', color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 6 } })) : null,
        enabled ? h('p', { className: 'dsh-approval-reminder-description' }, t('log.notice')) : null,
        h('div', { role: 'status', className: 'dsh-approval-reminder-description' }, feedback ? t(feedback) : ''));
    }

    /**
     * The notifications settings page: one left-nav entry that owns the four
     * preference rows (approval notifications, task-finished notifications, the
     * reminder chime and the in-page reminder chime). All four are independent;
     * grouping them keeps the General page focused on shell-level preferences.
     * The page renders the shared stylesheet once, and the row components render
     * only their content.
     * @param {NotificationsSectionProps} props section props: the localized `t` and the injected face.
     * @returns {import('react').ReactElement} the settings page body.
     */
    function NotificationsSection(props) {
      return h('div', { className: 'dsh-approval-reminder-section' }, [
        h('style', { key: 'style' }, CSS),
        h(ApprovalReminderRow, {
          key: 'approval',
          t: props.t,
          requestPermission: props.requestPermission,
          sendTest: props.sendTest,
          nativeTest: props.nativeTest,
          close: props.close,
        }),
        h(CompletionReminderRow, { key: 'done', t: props.t }),
        h(SoundReminderRow, { key: 'sound', t: props.t, playSound: props.playSound }),
        h(InPageSoundRow, { key: 'in-page', t: props.t, playSound: props.playSound }),
        h(NotificationLog, { key: 'diagnostic', t: props.t }),
      ]);
    }

    /** Services this Client half cannot activate without. */
    const inject = ['slots', 'locale'];

    /**
     * Install the reminder channels (a desktop notification while the page is
     * not being viewed, the optional in-page chime while it is), the gesture
     * hooks (notification permission + audio unlock), and the notifications
     * settings page.
     * @param {ClientPluginContext} ctx Client root context.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en, ru }), 'approval-reminder: dictionaries');

      const t = ctx.locale.bind(NS);
      /**
       * Console logging is best-effort: a blocked console must not break the
       * reminder channel.
       * @param {unknown} error
       */
      const report = (error) => {
        try { console.warn('[approval-reminder]', error); } catch (_error) { /* logging is best-effort */ }
      };
      const chime = new AlertChime({ report });
      /** @type {NotifierDeps} */
      const deps = {
        translate: () => t,
        resolveText: (text) => ctx.locale.resolveText(text),
        openSession: (sessionId) => {
          const navigation = ctx.get('uiWorkspace');
          if (navigation !== undefined && typeof navigation.openSession === 'function') {
            navigation.openSession(sessionId);
          }
        },
        sessionTitle: (sessionId) => {
          const sessions = ctx.get('sessions');
          const list = sessions === undefined ? undefined : sessions.list;
          if (list === undefined || typeof list.getSnapshot !== 'function') return undefined;
          const snapshot = list.getSnapshot();
          const rows = snapshot === undefined ? undefined : snapshot.byId;
          const row = rows === undefined ? undefined : rows[sessionId];
          return row === undefined ? undefined : row.displayTitle;
        },
        isSubagent: (sessionId) => {
          const sessions = ctx.get('sessions');
          const list = sessions === undefined ? undefined : sessions.list;
          if (list === undefined || typeof list.getSnapshot !== 'function') return false;
          const snapshot = list.getSnapshot();
          const rows = snapshot === undefined ? undefined : snapshot.byId;
          const row = rows === undefined ? undefined : rows[sessionId];
          return row !== undefined && row.origin === 'subagent';
        },
        report,
        alertSoundEnabled: () => readSoundPref(),
        inPageChimeEnabled: () => readInPageSoundPref(),
        chimeReady: () => chime.ready(),
        playAlertSound: () => { chime.play(); },
      };
      const notifier = new ReminderNotifier(deps);

      // Начиная с DSH 0.3.0 таблица статусов сессий вынесена из `uiSession` в пакет
      // `@deepseek-ai/dsh-client-ui-session-status`, регистрирующий sub-service
      // `uiSession.sessionStatus` (Cordis отклоняет чтение sub-service без явного inject).
      // На DSH 0.2.x `sessionStatus` остаётся обычным полем объекта `uiSession`.
      ctx.inject(['uiSession', 'layout'], (scope) => {
        const uiSession = /** @type {{ sessionStatus?: SessionStatusObservable, adapter: { current: MainChatObservable } }} */ (scope.get('uiSession'));
        const layout = /** @type {{ panelInfo: MainPanelObservable }} */ (scope.get('layout'));
        if (uiSession === undefined || layout === undefined) return;
        let subServiceActive = false;
        scope.inject(['uiSession.sessionStatus'], (statusScope) => {
          const status = /** @type {SessionStatusObservable | undefined} */ (statusScope.get('uiSession.sessionStatus'));
          if (status === undefined || typeof status.subscribe !== 'function') return;
          subServiceActive = true;
          statusScope.effect(() => notifier.watch(status, uiSession.adapter.current, layout.panelInfo), 'approval-reminder: chat notifications');
        });
        if (subServiceActive) return;
        /** @type {SessionStatusObservable | undefined} */
        let legacyStatus;
        try {
          legacyStatus = uiSession.sessionStatus;
        } catch (_error) {
          // В DSH 0.3.0 чтение зарегистрированного sub-service без inject бросает исключение;
          // подписка выполнится через `scope.inject(['uiSession.sessionStatus'], ...)` выше.
          legacyStatus = undefined;
        }
        if (legacyStatus === undefined || typeof legacyStatus.subscribe !== 'function') return;
        scope.effect(() => notifier.watch(legacyStatus, uiSession.adapter.current, layout.panelInfo), 'approval-reminder: chat notifications');
      });

      ctx.effect(() => {
        // "Looking at the page" is re-evaluated whenever it can change, so a
        // request that arrived while the user was reading is still announced
        // once the page goes to the background.
        const onViewChange = () => { notifier.sync(); };
        document.addEventListener('visibilitychange', onViewChange);
        window.addEventListener('focus', onViewChange);
        window.addEventListener('blur', onViewChange);
        return () => {
          document.removeEventListener('visibilitychange', onViewChange);
          window.removeEventListener('focus', onViewChange);
          window.removeEventListener('blur', onViewChange);
        };
      }, 'approval-reminder: page visibility');

      ctx.effect(() => installGestureHooks(notifier, chime), 'approval-reminder: gesture hooks');
      ctx.effect(() => () => { chime.dispose(); }, 'approval-reminder: alert sound');

      // One settings page owns all three preference rows: `settings.section` is
      // the slot for a whole page, and its label is the left-nav entry. The
      // inject face supplies the `t` the shell does not hand to sections, plus
      // the actions the rows exercise.
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'approval-reminder',
        order: 25,
        label: () => t('section.nav'),
        locale: NS,
        inject: () => ({
          t,
          requestPermission: () => notifier.requestPermission(),
          sendTest: () => notifier.test(),
          nativeTest: !!notifier.native.owner,
          playSound: () => { chime.play(); },
        }),
      }, NotificationsSection));
    }

    return { inject, apply };
  },
});
