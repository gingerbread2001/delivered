/**
 * @name DeliveredStatus
 * @author Jack Thomas
 * @version 1.0.0
 * @description Adds a local Delivered status to your own messages once Discord reports them as sent. Not a recipient read or delivery receipt.
 */

module.exports = class DeliveredStatus {
    constructor() {
        this.styleId = "DeliveredStatus-local-style";
        this.marker = "data-delivered-status-local";
        this.timer = null;
    }

    start() {
        if (this.timer !== null) return;
        this.userStore = BdApi.Webpack.getStore("UserStore");
        this.messageStore = BdApi.Webpack.getStore("MessageStore");

        if (!this.userStore?.getCurrentUser || !this.messageStore?.getMessage) {
            BdApi.UI.showToast("DeliveredStatus: message stores unavailable. No labels will be shown.", {type: "error"});
            return;
        }

        BdApi.DOM.addStyle(this.styleId, `
            [data-delivered-status-local] {
                display: block;
                width: fit-content;
                margin: 3px 0 2px;
                font-size: 11px;
                font-weight: 500;
                line-height: 16px;
                color: var(--text-muted, var(--text-secondary, #9298a2));
                user-select: none;
                cursor: default;
            }
            [data-delivered-status-local] .ds-local-note {
                opacity: .85;
                font-weight: 400;
            }
        `);
        this.scan();
        this.timer = setInterval(() => this.scan(), 600);
    }

    // Fail closed: only show labels for real message IDs, your own messages,
    // and Discord's explicit SENT state. Never infer successful delivery.
    isConfirmed(message, userId, messageId) {
        return Boolean(message && userId &&
            message.author?.id === userId &&
            message.id === messageId &&
            /^\d{17,20}$/.test(messageId) &&
            message.state === "SENT" &&
            !message.deleted);
    }

    clearLabels() {
        document.querySelectorAll("[" + this.marker + "]").forEach(el => el.remove());
    }

    scan() {
        try {
            const userId = this.userStore.getCurrentUser()?.id;
            if (!userId) {
                this.clearLabels();
                return;
            }

            const seen = new Set();
            for (const row of document.querySelectorAll('[id^="chat-messages-"]')) {
                const ids = /^chat-messages-(\d{17,20})-(\d{17,20})$/.exec(row.id);
                if (!ids) continue;

                const [, channelId, messageId] = ids;
                const existing = Array.from(row.querySelectorAll("[" + this.marker + "]"));
                const message = this.messageStore.getMessage(channelId, messageId);

                if (!this.isConfirmed(message, userId, messageId)) {
                    existing.forEach(el => el.remove());
                    continue;
                }

                // Prefer the message content or attachment area, so a label
                // remains associated with its actual message even in groups.
                const content = document.getElementById("message-content-" + messageId);
                const accessories = document.getElementById("message-accessories-" + messageId);
                const anchor = [accessories, content].find(el => el && row.contains(el));
                if (!anchor || !anchor.parentNode) {
                    existing.forEach(el => el.remove());
                    continue;
                }

                let label = existing.find(el =>
                    el.getAttribute(this.marker) === messageId &&
                    el.parentNode === anchor.parentNode);
                existing.filter(el => el !== label).forEach(el => el.remove());

                if (!label) {
                    label = document.createElement("span");
                    label.setAttribute(this.marker, messageId);
                    label.setAttribute("aria-label", "Delivered locally: Discord marked this message as sent. Recipient delivery and reading are unknown.");
                    label.title = "Discord has marked this message as sent. This is a local status, not proof that the recipient received or read it.";
                    label.textContent = "✓ Delivered ";
                    const note = document.createElement("span");
                    note.className = "ds-local-note";
                    note.textContent = "· local";
                    label.appendChild(note);
                    anchor.after(label);
                }
                seen.add(label);
            }
            document.querySelectorAll("[" + this.marker + "]").forEach(el => {
                if (!seen.has(el)) el.remove();
            });
        } catch (error) {
            // A Discord update must not leave potentially misleading labels.
            this.clearLabels();
            if (!this.reportedError) {
                this.reportedError = true;
                console.warn("[DeliveredStatus] Unable to verify message status:", error);
            }
        }
    }

    stop() {
        if (this.timer !== null) clearInterval(this.timer);
        this.timer = null;
        this.clearLabels();
        BdApi.DOM.removeStyle(this.styleId);
        this.userStore = null;
        this.messageStore = null;
        this.reportedError = false;
    }
};
