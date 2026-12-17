import { CONFIG } from "../config/constants.js";
import { DEFAULT_THEME_ID } from "../config/themes.js";
import { formatCssFontFamily } from "../domain/style.js";
import { GuestClientChannel } from "../infra/guestChannel.js";
import { GuestQrCache } from "../infra/imageCache.js";
import { GuestSettingsStorage } from "../infra/storage.js";
import { revokeObjectUrl } from "../shared/download.js";
import { sanitizeRichText } from "../shared/escape.js";
import { bindFullscreenToggle, toggleFullscreen } from "../ui/fullscreen.js";
import { buildGiftBookRows } from "../ui/giftBookGrid.js";
import { ModalManager } from "../ui/modal.js";
import { openGuestSettingsModal } from "./guestSettingsModal.js";

const $ = (id) => document.getElementById(id);

function bootstrapGuestScreen() {
  const qrCache = new GuestQrCache();
  const modal = new ModalManager({
    container: $("modal-container"),
    dialog: $("modal"),
    titleEl: $("modal-title"),
    contentEl: $("modal-content"),
    actionsEl: $("modal-actions"),
    closeBtn: $("modal-close-btn"),
  });

  const appContainer = $("app-container");
  const eventTitle = $("event-title");
  const giftBookContent = $("gift-book-content");
  const fullscreenHint = $("fullscreen-hint");
  const layoutRoot = $("layout-root");
  const qrCodeArea = $("qr-code-area");
  const alipayContainer = $("alipay-qr-container");
  const wechatContainer = $("wechat-qr-container");
  const alipayImg = $("qr-alipay-img");
  const wechatImg = $("qr-wechat-img");
  const customTextDisplay = $("custom-text-display");

  let currentThemeId = DEFAULT_THEME_ID;
  let activeAlipayUrl = null;
  let activeWechatUrl = null;

  const applyLayout = (layout, hasContent) => {
    layoutRoot.classList.remove("flex-row", "flex-row-reverse", "layout-right");
    const show = layout !== "hidden" && hasContent;
    if (!show) {
      qrCodeArea.style.display = "none";
      return;
    }
    qrCodeArea.style.display = "flex";
    if (layout === "right") {
      layoutRoot.classList.add("flex-row-reverse", "layout-right");
    } else {
      layoutRoot.classList.add("flex-row");
    }
  };

  const loadAndApplySettings = async () => {
    const settings = GuestSettingsStorage.get();
    const [alipayUrl, wechatUrl] = await Promise.all([qrCache.getUrl("alipay-qr"), qrCache.getUrl("wechat-qr")]);
    const sanitizedText = sanitizeRichText(settings.customText || "");

    const hasContent = Boolean(alipayUrl || wechatUrl || sanitizedText.trim());
    applyLayout(settings.layout, hasContent);

    revokeObjectUrl(activeAlipayUrl);
    activeAlipayUrl = alipayUrl;
    alipayImg.src = alipayUrl || "";
    alipayContainer.style.display = alipayUrl ? "flex" : "none";

    revokeObjectUrl(activeWechatUrl);
    activeWechatUrl = wechatUrl;
    wechatImg.src = wechatUrl || "";
    wechatContainer.style.display = wechatUrl ? "flex" : "none";

    customTextDisplay.innerHTML = sanitizedText;
    customTextDisplay.style.display = sanitizedText.trim() ? "block" : "none";
  };

  const updateDisplay = (data) => {
    if (!data) return;
    currentThemeId = data.theme || DEFAULT_THEME_ID;
    document.body.className = currentThemeId;
    eventTitle.textContent = data.eventName || "礼簿";

    const itemsPerPage = Number(data.itemsPerPage) > 0 ? Number(data.itemsPerPage) : CONFIG.ITEMS_PER_PAGE;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--gift-grid-columns", String(itemsPerPage));

    if (data.customFonts && typeof data.customFonts === "object") {
      const mapping = [
        ["--custom-name-font", data.customFonts.name],
        ["--custom-type-font", data.customFonts.type],
        ["--custom-amount-chinese-font", data.customFonts.amountChinese],
      ];
      for (const [prop, family] of mapping) {
        const cssVal = formatCssFontFamily(family);
        if (cssVal) rootStyle.setProperty(prop, cssVal);
        else rootStyle.removeProperty(prop);
      }
    }

    const gifts = Array.isArray(data.gifts) ? data.gifts : [];
    const latestGiftId = gifts.length > 0 ? gifts[gifts.length - 1]?.id : null;

    giftBookContent.replaceChildren(
      buildGiftBookRows({
        items: gifts,
        itemsPerPage,
        typeLabel: data.typeText || "贺礼",
        mode: "guest",
        hidePrivacy: Boolean(data.hidePrivacy),
        latestGiftId,
      })
    );
    appContainer.classList.remove("hidden");
  };

  bindFullscreenToggle({
    button: $("fullscreen-btn"),
    icon: $("fullscreen-icon"),
    onChange: (isFullscreen) => {
      if (isFullscreen && fullscreenHint) fullscreenHint.style.display = "none";
    },
  });

  $("settings-btn").addEventListener("click", () => {
    openGuestSettingsModal({
      qrCache,
      modal,
      currentThemeId,
      onSaved: loadAndApplySettings,
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.target?.closest?.(".pell-content")) return;
    if (e.key === "F11") {
      e.preventDefault();
      toggleFullscreen();
      return;
    }
    if (e.key === "Escape") {
      if (modal.isOpen()) {
        modal.dismiss();
        return;
      }
      if (!document.fullscreenElement && confirm("确定要关闭副屏吗？")) {
        window.close();
      }
    }
  });

  window.addEventListener("beforeunload", () => {
    revokeObjectUrl(activeAlipayUrl);
    revokeObjectUrl(activeWechatUrl);
  });

  const channel = new GuestClientChannel(updateDisplay);
  loadAndApplySettings();
  channel.notifyReady();
}

bootstrapGuestScreen();
