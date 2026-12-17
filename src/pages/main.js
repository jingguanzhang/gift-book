import { DEFAULT_THEME_ID } from "../config/themes.js";
import { APP_EVENTS, EventBus } from "../core/eventBus.js";
import { Registry } from "../core/registry.js";
import { createAppStore } from "../core/store.js";
import { openBackupModal } from "../features/export/backupModal.js";
import { openPrintChunkModal } from "../features/export/printChunkModal.js";
import { openPrintInitModal } from "../features/export/printInitModal.js";
import { GiftBookView } from "../features/giftBook/giftBookView.js";
import { openGiftDetailModal } from "../features/giftDetail/giftDetailModal.js";
import { GiftEntryView } from "../features/giftEntry/giftEntryView.js";
import { HeaderView } from "../features/header/headerView.js";
import { bindSearchBar } from "../features/search/searchBar.js";
import { openDeleteEventFlow } from "../features/settings/deleteEventModal.js";
import { openEventSettingsModal } from "../features/settings/eventSettingsModal.js";
import { openStyleSettingsModal } from "../features/settings/styleSettingsModal.js";
import { SetupView } from "../features/setup/setupView.js";
import { bindKeyboardShortcuts } from "../features/shortcuts/keyboard.js";
import { openStatsModal } from "../features/stats/statsModal.js";
import { CryptoAdapter } from "../infra/crypto.js";
import { EventRepository } from "../infra/eventRepo.js";
import { GiftRepository } from "../infra/giftRepo.js";
import { GuestHostChannel } from "../infra/guestChannel.js";
import { EventAssetCache } from "../infra/imageCache.js";
import { IndexedDbClient } from "../infra/indexedDb.js";
import { LocalFontsAdapter } from "../infra/localFonts.js";
import { SpeechAdapter } from "../infra/speech.js";
import { PasswordCache, SessionStorage } from "../infra/storage.js";
import { AuthService } from "../services/authService.js";
import { BackupService } from "../services/backupService.js";
import { EventService } from "../services/eventService.js";
import { createBrowserPrintExporter } from "../services/export/browserPrintExporter.js";
import { createExcelExporter } from "../services/export/excelExporter.js";
import { ExportService } from "../services/export/exportService.js";
import { createPdfLibExporter } from "../services/export/pdfLibExporter.js";
import { GiftService } from "../services/giftService.js";
import { GuestSyncService } from "../services/guestSyncService.js";
import { SpeechService } from "../services/speechService.js";
import { StyleService } from "../services/styleService.js";
import { bindFullscreenToggle } from "../ui/fullscreen.js";
import { ModalManager } from "../ui/modal.js";
import { createAdminPasswordPrompt, createBackupPasswordPrompt } from "../ui/passwordPrompt.js";
import { ThemeApplier } from "../ui/themeApplier.js";
import { showToast } from "../ui/toast.js";
import { populateVoiceSelect } from "../ui/voiceSelect.js";

const $ = (id) => document.getElementById(id);

async function bootstrap() {
  // 1. 基础设施与核心容器
  const db = new IndexedDbClient();
  const crypto = new CryptoAdapter();
  const eventRepo = new EventRepository(db);
  const giftRepo = new GiftRepository(db);
  const assetCache = new EventAssetCache();
  const sessionStorage = new SessionStorage(crypto);
  const passwordCache = new PasswordCache(crypto);
  const speechAdapter = new SpeechAdapter();
  const localFonts = new LocalFontsAdapter();
  const guestChannel = new GuestHostChannel();

  const store = createAppStore();
  const bus = new EventBus();
  const exportRegistry = new Registry("exporters")
    .register("browser", createBrowserPrintExporter())
    .register("pdf-lib", createPdfLibExporter({ assetCache, localFonts }))
    .register("excel", createExcelExporter());

  // 2. 共享 UI
  const modal = new ModalManager({
    container: $("modal-container"),
    dialog: $("modal"),
    titleEl: $("modal-title"),
    contentEl: $("modal-content"),
    actionsEl: $("modal-actions"),
    closeBtn: $("modal-close-btn"),
  });

  const themeApplier = new ThemeApplier({
    assetCache,
    localFonts,
    baseBodyClass: "bg-gray-100 flex items-center justify-center min-h-screen",
  });

  const setupScreen = $("setup-screen");
  const mainScreen = $("main-screen");
  const showScreen = (name) => {
    setupScreen.classList.toggle("hidden", name !== "setup");
    mainScreen.classList.toggle("hidden", name !== "main");
  };

  // 3. 业务服务装配
  const authService = new AuthService({
    store,
    crypto,
    passwordCache,
    promptPassword: createAdminPasswordPrompt(modal),
    notify: showToast,
  });

  const giftService = new GiftService({ store, bus, giftRepo, crypto, authService });

  const eventService = new EventService({
    store,
    bus,
    eventRepo,
    giftRepo,
    assetCache,
    sessionStorage,
    crypto,
    authService,
    giftService,
  });

  const styleService = new StyleService({ store, bus, assetCache, localFonts, eventService, giftService });
  const speechService = new SpeechService({ store, speech: speechAdapter });
  const guestSyncService = new GuestSyncService({ store, bus, channel: guestChannel, localFonts });

  const backupService = new BackupService({
    store,
    bus,
    giftRepo,
    crypto,
    authService,
    eventService,
    giftService,
    promptBackupPassword: createBackupPasswordPrompt(modal),
  });

  const exportService = new ExportService({
    store,
    bus,
    registry: exportRegistry,
    giftService,
    eventService,
    sessionStorage,
  });

  // 4. 跨功能交互回调
  const openDetail = (giftIndex, { fromStats = false, statsState = null } = {}) => {
    openGiftDetailModal({
      giftIndex,
      fromStats,
      store,
      giftService,
      modal,
      notify: showToast,
      onReturnStats: () => openStats(statsState),
    });
  };

  const handleExportExcel = async () => {
    const res = await exportService.exportExcel();
    if (res.ok) {
      showToast("导出成功！", "success");
      return true;
    }
    if (res.info) showToast(res.info, "info");
    else if (res.error) showToast(res.error, "error");
    return false;
  };

  const openStats = (initialState = null) => {
    openStatsModal({
      store,
      giftService,
      modal,
      bus,
      notify: showToast,
      initialState,
      onExportExcel: handleExportExcel,
      onExportPdf: (orderedGifts) => handlePrint(orderedGifts),
      onSelectGift: (idx, statsState) => openDetail(idx, { fromStats: true, statsState }),
    });
  };

  const runChunkExport = async (chunk) => {
    const engineId = exportService.getActivePrintEngineId();
    if (engineId === "pdf-lib") {
      showToast("正在生成 PDF 文件，请稍候...", "info");
    }
    const res = await exportService.runPrintExport(chunk);
    if (res.ok) {
      if (res.warning) showToast(res.warning, "warning", 8000);
      return true;
    }
    if (res.info) showToast(res.info, "info");
    else if (res.error) showToast(res.error, "error");
    return false;
  };

  const handlePrint = async (customGifts = null) => {
    const giftsOverride = Array.isArray(customGifts) ? customGifts : null;
    const prep = await exportService.preparePrint(giftsOverride ? { gifts: giftsOverride } : {});
    if (!prep.ok) {
      if (prep.info) showToast(prep.info, "info");
      else if (prep.error) showToast(prep.error, "error");
      return;
    }

    if (prep.needsSetup) {
      const confirmed = await openPrintInitModal({ store, exportService, modal, notify: showToast });
      if (!confirmed) return;
    }

    if (prep.needsSplit) {
      openPrintChunkModal({ chunks: prep.chunks, modal, onRunChunk: runChunkExport });
      return;
    }

    await runChunkExport(prep.chunks[0]);
  };

  const showEndedReminder = () => {
    const message = `当前事项已结束，为确保数据安全，强烈建议您尽快通过【<strong>导出为 Excel</strong>】或【<strong>打印/另存为PDF</strong>】功能，将礼金数据完整备份至您的电脑或者微信。<br>
      <span class="text-sm text-gray-600">原因：时间长了，存储空间可能会因浏览器清理、缓存清除等操作被重置，导致数据意外丢失。</span>`;
    setTimeout(() => {
      modal.open({
        title: "请及时导出数据",
        content: message,
        size: "sm",
        actions: [{ text: "我已知晓", className: "themed-button-primary px-4 py-2 rounded", role: "secondary" }],
      });
    }, 300);
  };

  const enterMainScreen = ({ shouldNotifyEnded = false } = {}) => {
    showScreen("main");
    if (shouldNotifyEnded) showEndedReminder();
  };

  const showSetupScreen = async () => {
    headerView.applyTheme(DEFAULT_THEME_ID);
    setupView.resetDefaults();
    showScreen("setup");
    await setupView.refreshEventList();
  };

  const goToSetupScreen = async () => {
    eventService.leaveEvent();
    await showSetupScreen();
  };

  // 5. 功能视图装配
  const setupView = new SetupView({
    root: setupScreen,
    eventService,
    speechService,
    modal,
    notify: showToast,
    onEntered: enterMainScreen,
  });

  const headerView = new HeaderView({
    titleEl: $("current-event-title"),
    triggerEl: $("event-switcher-trigger"),
    dropdownEl: $("event-dropdown"),
    supportBtn: $("support-btn"),
    bus,
    modal,
    handlers: {
      switch: () => goToSetupScreen(),
      backup: () => openBackupModal({ store, backupService, modal, notify: showToast }),
      "guest-screen": () => {
        if (guestSyncService.open()) {
          showToast("副屏已打开，如未自动全屏请按 F11。", "info");
        } else {
          showToast("请先进入一个事项。", "error");
        }
      },
      edit: () =>
        openEventSettingsModal({
          store,
          eventService,
          speechService,
          modal,
          notify: showToast,
          onOpenStyleSettings: () => openStyleSettingsModal({ store, styleService, modal, notify: showToast }),
        }),
      delete: () =>
        openDeleteEventFlow({
          store,
          eventService,
          modal,
          notify: showToast,
          onExportExcel: handleExportExcel,
          onDeleted: () => setTimeout(() => showSetupScreen(), 300),
        }),
    },
  });

  const giftEntryView = new GiftEntryView({
    form: $("add-gift-form"),
    giftService,
    speechService,
    modal,
    notify: showToast,
  });

  const prevBtn = $("prev-page-btn");
  const nextBtn = $("next-page-btn");
  new GiftBookView({
    contentEl: $("gift-book-content"),
    pageSubtotalEl: $("page-subtotal"),
    totalAmountEl: $("total-amount"),
    totalGiversEl: $("total-givers"),
    pageInfoEl: $("page-info"),
    prevBtn,
    nextBtn,
    store,
    bus,
    giftService,
    onSelectGift: (idx) => openDetail(idx),
    onSpeakGift: (name, amount) => speechService.speakGift(name, amount),
  });

  bindSearchBar({
    input: $("search-name"),
    icon: $("search-icon"),
    giftService,
    modal,
    notify: showToast,
    onSelectGift: (idx) => openDetail(idx),
  });

  // 6. 工具栏按钮与事件总线订阅
  const printBtn = $("print-btn");
  const printBtnDefaultHtml = printBtn.innerHTML;
  printBtn.addEventListener("click", () => handlePrint());
  $("export-excel-btn").addEventListener("click", handleExportExcel);
  $("stats-btn").addEventListener("click", () => openStats());
  $("speech-toggle").addEventListener("change", (e) => {
    const enabled = e.target.checked;
    speechService.setEnabled(enabled);
    if (!enabled) return;
    if (!speechService.isSupported()) {
      showToast("当前浏览器不支持语音播报功能。", "error");
    } else if (!speechService.hasChineseVoices()) {
      showToast("未检测到系统中文语音包，若播报无声请检查系统或浏览器的 TTS 设置（无需安装额外依赖）。", "warning", 6000);
    }
  });

  bus.on(APP_EVENTS.EXPORT_STATE_CHANGED, ({ exporting, engineId }) => {
    printBtn.disabled = exporting;
    if (exporting && engineId === "pdf-lib") {
      printBtn.innerHTML = '<i class="ri-loader-4-line animate-spin mr-2"></i>正在生成...';
    } else if (!exporting) {
      printBtn.innerHTML = printBtnDefaultHtml;
    }
  });

  bus.on(APP_EVENTS.EVENT_ENTERED, ({ event }) => {
    themeApplier.applyTheme(event.theme);
    themeApplier.applyEventStyle(event);
  });

  bus.on(APP_EVENTS.EVENT_STYLE_CHANGED, ({ event }) => {
    themeApplier.applyTheme(event.theme);
    themeApplier.applyEventStyle(event);
  });

  bus.on(APP_EVENTS.EVENT_LEFT, () => {
    guestSyncService.close();
    themeApplier.resetCustomStyle();
    themeApplier.applyTheme(DEFAULT_THEME_ID);
    giftEntryView.resetForm();
  });

  bindFullscreenToggle({ button: $("fullscreen-btn"), icon: $("fullscreen-icon") });

  bindKeyboardShortcuts({
    isMainVisible: () => !mainScreen.classList.contains("hidden"),
    modal,
    onPrint: () => handlePrint(),
    onPrevPage: () => {
      if (!prevBtn.disabled) giftService.changePage(-1);
    },
    onNextPage: () => {
      if (!nextBtn.disabled) giftService.changePage(1);
    },
    onQuickSubmit: () => {
      const activeId = document.activeElement?.id;
      if (activeId === "search-name" || activeId === "current-page-input") return false;
      if (!giftEntryView.canQuickSubmit()) return false;
      giftEntryView.triggerSubmit();
      return true;
    },
  });

  speechService.onVoicesChanged(() => {
    setupView.refreshVoices();
    const editVoiceSelect = $("edit-event-voice");
    if (editVoiceSelect) {
      populateVoiceSelect(editVoiceSelect, speechService, editVoiceSelect.value);
    }
  });

  // 7. 初始化数据库并尝试恢复会话
  try {
    await db.init();
    const restored = await eventService.restoreSession();
    if (restored.restored) {
      enterMainScreen({ shouldNotifyEnded: restored.shouldNotifyEnded });
    } else {
      await showSetupScreen();
    }
  } catch (error) {
    console.error("[Main] 应用初始化失败:", error);
    showToast("系统初始化失败，请刷新后重试。", "error");
  }
}

bootstrap();
