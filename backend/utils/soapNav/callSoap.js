import httpntlm from "httpntlm";

const extractSoapFaultString = (xml = "") => {
  const match = String(xml).match(
    /<(?:\w+:)?faultstring\b[^>]*>([\s\S]*?)<\/(?:\w+:)?faultstring>/i,
  );
  if (!match?.[1]) return null;
  return String(match[1])
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
};

const extractSoapFaultCode = (xml = "") => {
  const match = String(xml).match(
    /<(?:\w+:)?faultcode\b[^>]*>([\s\S]*?)<\/(?:\w+:)?faultcode>/i,
  );
  return match?.[1]?.replace(/^.*:/, "").trim() || null;
};

/** Ubah fault NAV mentah jadi pesan singkat untuk kasir/admin. */
export const beautifySoapNavFaultMessage = (faultString = "", faultCode = "") => {
  const text = String(faultString || "").trim();
  const code = String(faultCode || "");
  const lower = text.toLowerCase();

  // Reservation / dialog callback (sering muncul di ship)
  const reservation = text.match(
    /reservation entries exist for the item with No\.\s*=\s*([^,\s]+).*Location Code\s*=\s*([^,\s]*)/i,
  );
  if (reservation || lower.includes("reservation entries exist")) {
    const itemNo = reservation?.[1]?.trim() || "?";
    const location = reservation?.[2]?.trim() || "?";
    return (
      `NAV menolak ship: item ${itemNo} di lokasi ${location} masih punya reservation entry. ` +
      `Selesaikan/hapus reservation di NAV dulu, lalu cetak bill lagi.`
    );
  }

  if (
    code.includes("NavNCLCallbackNotAllowedException") ||
    lower.includes("client callback") ||
    lower.includes("confirmation dialog")
  ) {
    const dialog = text.match(/confirmation dialog box:\s*(.+)$/i);
    const detail = (dialog?.[1] || text).slice(0, 220);
    return `NAV meminta konfirmasi (tidak bisa lewat Web Service): ${detail}`;
  }

  if (lower.includes("insufficient") || lower.includes("not enough inventory")) {
    return `Stok NAV tidak cukup: ${text.slice(0, 220)}`;
  }

  if (text) {
    return `NAV error: ${text.slice(0, 280)}`;
  }
  return null;
};

export const beautifySoapNavHttpError = (statusCode, responseBody = "") => {
  const faultString = extractSoapFaultString(responseBody);
  const faultCode = extractSoapFaultCode(responseBody);
  const pretty =
    beautifySoapNavFaultMessage(faultString, faultCode) ||
    `SOAP NAV gagal (${statusCode})`;

  const err = new Error(pretty);
  // 500 dari NAV → tampilkan ke client sebagai 502/400 bisnis, jangan raw 500 stack
  err.statusCode =
    statusCode >= 500 ? 409 : statusCode >= 400 ? statusCode : 502;
  err.code = "NAV_SOAP_FAULT";
  err.faultCode = faultCode;
  err.faultString = faultString;
  err.responseBody = responseBody;
  return err;
};

export const parseNtlmIdentity = (value = "") => {
  const raw = String(value).trim();
  const separatorIndex = raw.indexOf("\\");
  if (separatorIndex <= 0 || separatorIndex === raw.length - 1) {
    return { username: raw, domain: "" };
  }

  return {
    domain: raw.slice(0, separatorIndex),
    username: raw.slice(separatorIndex + 1),
  };
};

const postSoapRequest = ({ url, username, password, body, soapAction }) =>
  new Promise((resolve, reject) => {
    const identity = parseNtlmIdentity(username);
    httpntlm.post(
      {
        url,
        username: identity.username,
        ...(identity.domain ? { domain: identity.domain } : {}),
        password,
        body,
        headers: {
          "Content-Type": "text/xml; charset=utf-8",
          SOAPAction: soapAction,
        },
      },
      (error, response) => {
        if (error) {
          reject(error);
          return;
        }

        const statusCode = response?.statusCode ?? 0;
        const responseBody = response?.body ?? "";

        if (statusCode >= 400) {
          const err = beautifySoapNavHttpError(statusCode, responseBody);
          reject(err);
          return;
        }

        resolve({
          statusCode,
          body: responseBody,
        });
      },
    );
  });

export const callSoapNav = async ({
  endpoint,
  usernameNTLM,
  passwordNTLM,
  soapAction,
  xmlBody,
  timeoutMs = 30000,
}) => {
  if (!endpoint) throw new Error("SOAP endpoint belum dikonfigurasi");
  if (!usernameNTLM || !passwordNTLM) {
    throw new Error("Kredensial NTLM SOAP belum dikonfigurasi");
  }
  if (!soapAction) throw new Error("SOAPAction belum dikonfigurasi");
  if (!xmlBody) throw new Error("Body SOAP kosong");

  const requestPromise = postSoapRequest({
    url: endpoint,
    username: usernameNTLM,
    password: passwordNTLM,
    body: xmlBody,
    soapAction,
  });

  if (!timeoutMs || timeoutMs <= 0) {
    return requestPromise;
  }

  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => {
      reject(new Error(`SOAP NAV timeout setelah ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([requestPromise, timeoutPromise]);
};

export const extractXmlTagValue = (xml, tagName) => {
  if (!xml || !tagName) return null;
  // Nested-aware: return_value sering berisi XML child, bukan text polos
  const regex = new RegExp(
    `<(?:\\w+:)?${tagName}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tagName}>`,
    "i",
  );
  const match = xml.match(regex);
  return match?.[1]?.trim() ?? null;
};

export const decodeXmlEntities = (value = "") =>
  String(value)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

const extractNestedTag = (block, tagName) => {
  const regex = new RegExp(
    `<(?:\\w+:)?${tagName}[^>]*>([^<]*)</(?:\\w+:)?${tagName}>`,
    "i",
  );
  const match = block.match(regex);
  return match?.[1]?.trim() ?? null;
};

const extractItemNo = (block) =>
  extractNestedTag(block, "ItemNo") ||
  extractNestedTag(block, "Item_No") ||
  extractNestedTag(block, "No");

const parseQtyNumber = (raw) => {
  if (raw === null || raw === undefined || raw === "") return null;
  const quantity = Number(String(raw).replace(/,/g, "").trim());
  return Number.isFinite(quantity) ? quantity : null;
};

/**
 * XmlPort x50033 (InventoryPerLocation): stok live ada di tag Quantity.
 * Request kita kirim Quantity=0 sebagai placeholder; NAV mengisi ulang di response.
 * Jangan prefer tag Inventory — itu yang bikin CRJ3302S jadi 8 padahal Postman Quantity=0.
 */
export const resolveNavStockQuantity = (block) => {
  const fromQuantity = parseQtyNumber(extractNestedTag(block, "Quantity"));
  const fromInventory = parseQtyNumber(extractExactTag(block, "Inventory"));
  const fromQty = parseQtyNumber(extractNestedTag(block, "Qty"));

  if (fromQuantity !== null) return fromQuantity;
  if (fromInventory !== null) return fromInventory;
  if (fromQty !== null) return fromQty;
  return 0;
};

/** Exact tag match — jangan cocokkan prefix "Inventory" ke "InventoryPerLocation". */
const extractExactTag = (block, tagName) => {
  const regex = new RegExp(
    `<(?:\\w+:)?${tagName}(?![\\w:-])[^>]*>([^<]*)</(?:\\w+:)?${tagName}>`,
    "i",
  );
  const match = block.match(regex);
  return match?.[1]?.trim() ?? null;
};

/**
 * Parse InventoryPerLocation rows from NAV SOAP / XmlPort payload.
 * Accepts raw SOAP envelope or return_value (possibly entity-encoded).
 */
export const parseInventoryPerLocationList = (xmlOrEncoded) => {
  if (!xmlOrEncoded) return [];

  let xml = String(xmlOrEncoded);
  if (xml.includes("&lt;") || xml.includes("&gt;")) {
    xml = decodeXmlEntities(xml);
  }

  // Coba ekstrak return_value nested; kalau gagal tetap parse full envelope
  const returnValue = extractXmlTagValue(xml, "return_value");
  if (returnValue) {
    const decoded = returnValue.includes("&lt;")
      ? decodeXmlEntities(returnValue)
      : returnValue;
    if (
      /InventoryPerLocation/i.test(decoded) ||
      /ItemNo|Item_No/i.test(decoded)
    ) {
      xml = decoded;
    }
  }

  const blocks = xml.match(
    /<(?:\w+:)?InventoryPerLocation\b[\s\S]*?<\/(?:\w+:)?InventoryPerLocation>/gi,
  );
  if (!blocks?.length) return [];

  return blocks
    .map((block) => {
      const itemNo = extractItemNo(block);
      const locationCode = extractNestedTag(block, "LocationCode");
      if (!itemNo) return null;

      return {
        itemNo: itemNo.trim(),
        locationCode: locationCode?.trim() || null,
        quantity: resolveNavStockQuantity(block),
      };
    })
    .filter(Boolean);
};

export default callSoapNav;
