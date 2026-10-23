const printerFormatter = {
  ESC_INIT: "\x1B\x40", // Initialize printer
  CUT_PAPER: "\x1D\x56\x00", // Full cut
  ESC_ALIGN_CENTER: "\x1B\x61\x01", // Align center
  ESC_ALIGN_LEFT: "\x1B\x61\x00", // Align left
  ESC_FONT_SIZE_LARGE: "\x1D\x21\x11", // Set larger font size
  ESC_FONT_SIZE_NORMAL: "\x1D\x21\x00", // Set normal font size
  totalWidth: 46,
  formatColumns: (left, middle, right, paperWidth = 46) => {
    left = String(left).trim();
    middle = String(middle).trim();
    right = String(right).trim();

    const leftWidth = Math.floor(paperWidth * 0.5);
    const middleWidth = Math.floor(paperWidth * 0.1);
    const rightWidth = Math.floor(paperWidth * 0.4);

    left =
      left.length > leftWidth
        ? left.substring(0, leftWidth - 1) + "..."
        : left.padEnd(leftWidth);
    middle = middle.padStart(middleWidth);
    right = right.padStart(rightWidth);
    
    return `${left}${middle}${right}`;
  },

  // Helper: label kiri, value kanan. Nilai panjang di-truncate agar tidak nempel label.
  formatWithSpace: (label, value, paperWidth = 46) => {
    const safeLabel = String(label ?? "").trim() || "-";
    let safeValue = String(value ?? "").trim() || "-";
    const maxValueLen = Math.max(8, paperWidth - safeLabel.length - 1);
    if (safeValue.length > maxValueLen) {
      safeValue = `${safeValue.slice(0, Math.max(1, maxValueLen - 3))}...`;
    }
    const gap = Math.max(1, paperWidth - safeLabel.length - safeValue.length);
    return `${safeLabel}${" ".repeat(gap)}${safeValue}`;
  },

  /**
   * ESC/POS CODE128 (1D) — GS k m=73, Code Set B.
   * Cocok untuk nomor SI NAV (mis. SI/RTL-…).
   */
  buildCode128Barcode: (data, { height = 80, width = 2, hri = 2 } = {}) => {
    const content = String(data ?? "").trim();
    if (!content || content === "-" || /^off\s*mode$/i.test(content)) {
      return "";
    }
    const escaped = content.replace(/\{/g, "{{");
    const payload = `{B${escaped}`;
    const n = payload.length;
    if (n < 2 || n > 255) return "";

    const clamp = (v, min, max) => Math.max(min, Math.min(max, v | 0));
    return (
      "\x1D\x68" +
      String.fromCharCode(clamp(height, 1, 255)) + // GS h n — tinggi
      "\x1D\x77" +
      String.fromCharCode(clamp(width, 2, 6)) + // GS w n — lebar modul
      "\x1D\x48" +
      String.fromCharCode(clamp(hri, 0, 3)) + // GS H n — HRI di bawah
      "\x1D\x6B\x49" +
      String.fromCharCode(n) +
      payload
    );
  },
};

export default printerFormatter;
