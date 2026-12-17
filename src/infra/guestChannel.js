/** 主副屏 postMessage 协议常量（仅支持同源 HTTP/HTTPS，不兼容 file://） */
const GUEST_MESSAGE_TYPES = Object.freeze({
  READY: "guest_screen_ready",
  UPDATE: "guest_screen_update",
});

/**
 * 主屏侧副屏通道
 */
export class GuestHostChannel {
  constructor() {
    /** @type {Window|null} */
    this.guestWindow = null;
    /** @type {(() => void)|null} */
    this.onReadyCallback = null;

    window.addEventListener("message", (event) => {
      if (event.origin !== window.location.origin) return;
      if (!this.guestWindow || event.source !== this.guestWindow) return;
      if (event.data?.type === GUEST_MESSAGE_TYPES.READY) {
        this.onReadyCallback?.();
      }
    });
  }

  onReady(callback) {
    this.onReadyCallback = callback;
  }

  open() {
    if (this.guestWindow && !this.guestWindow.closed) {
      this.guestWindow.focus();
      return;
    }
    const { availWidth, availHeight } = window.screen;
    this.guestWindow = window.open(
      "./guest-screen.html",
      "GuestScreen",
      `width=${availWidth},height=${availHeight},left=0,top=0,location=no,menubar=no,toolbar=no`
    );

    if (this.guestWindow) {
      setTimeout(() => {
        try {
          if (this.guestWindow && !this.guestWindow.closed) {
            this.guestWindow.document?.documentElement?.requestFullscreen?.()?.catch?.(() => {});
          }
        } catch {
          // 浏览器策略阻止自动全屏时静默忽略
        }
      }, 500);
    }
  }

  sendUpdate(data) {
    if (!this.guestWindow || this.guestWindow.closed) return;
    try {
      this.guestWindow.postMessage(
        {
          type: GUEST_MESSAGE_TYPES.UPDATE,
          data,
          timestamp: Date.now(),
        },
        window.location.origin
      );
    } catch (error) {
      console.error("[GuestHostChannel] 发送同步消息失败:", error);
    }
  }

  close() {
    if (this.guestWindow && !this.guestWindow.closed) {
      this.guestWindow.close();
    }
    this.guestWindow = null;
  }
}

/**
 * 副屏侧接收通道
 */
export class GuestClientChannel {
  /**
   * @param {(data: any) => void} onUpdate
   */
  constructor(onUpdate) {
    window.addEventListener("message", (event) => {
      if (event.origin !== window.location.origin) return;
      if (!window.opener || event.source !== window.opener) return;
      if (event.data?.type === GUEST_MESSAGE_TYPES.UPDATE) {
        onUpdate(event.data.data);
      }
    });
  }

  notifyReady() {
    if (!window.opener) return;
    try {
      window.opener.postMessage({ type: GUEST_MESSAGE_TYPES.READY }, window.location.origin);
    } catch (error) {
      console.error("[GuestClientChannel] 发送就绪通知失败:", error);
    }
  }
}
