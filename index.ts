import type { Update } from "https://deno.land/x/grammy_types@v3.22.1/mod.ts";
import { search } from "npm:truecallerjs@2.2.0";

const BOT_TOKEN = Deno.env.get("TG_THIS_BOT_TOKEN");
const INSTALLATION_ID = Deno.env.get("TRUECALLER_INSTALLATION_ID")?.trim();
const PORT = Number(Deno.env.get("PORT") ?? 8000);

if (!BOT_TOKEN) {
  console.error("Missing TG_THIS_BOT_TOKEN environment variable.");
}

if (!INSTALLATION_ID) {
  console.error("Missing TRUECALLER_INSTALLATION_ID environment variable.");
}

Deno.serve({ port: PORT }, async (request: Request): Promise<Response> => {
  if (request.method === "GET") {
    return new Response("Bot is running.", { status: 200 });
  }

  if (request.method !== "POST") {
    return new Response(null, { status: 404 });
  }

  let update: Update | undefined;
  try {
    update = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const message = update?.message;
  if (!message?.text) {
    return new Response("OK", { status: 200 });
  }

  const chatId = message.chat.id;
  const text = message.text.trim();

  if (text === "/start" || text === "/help") {
    return sendTgMessage(
      chatId,
      "Send any Indian mobile number (e.g. 9876543210 or +919876543210) to look up its details.",
    );
  }

  if (!INSTALLATION_ID) {
    return sendTgMessage(
      chatId,
      "Bot is not configured yet. Admin needs to set TRUECALLER_INSTALLATION_ID.",
    );
  }

  // Extract digits/leading + and validate basic phone number length
  const cleaned = text.replace(/[\s\-()]/g, "");
  if (!/^\+?\d{10,15}$/.test(cleaned)) {
    return sendTgMessage(
      chatId,
      "Please send a valid mobile number (e.g. 9876543210 or +919876543210).",
    );
  }

  await sendTypingIndicator(chatId);

  try {
    const result = await search({
      number: cleaned,
      countryCode: "IN",
      installationId: INSTALLATION_ID,
    });

    const raw = result.json();
    if (raw instanceof Error) {
      return sendTgMessage(chatId, formatApiError(raw));
    }

    const entry = raw?.data?.[0];
    if (!entry) {
      return sendTgMessage(chatId, "No information found for this number.");
    }

    return sendTgMessage(chatId, formatNumberInfo(entry));
  } catch (error) {
    console.error("Search failed:", error);
    return sendTgMessage(chatId, formatApiError(error));
  }
});

// deno-lint-ignore no-explicit-any
function formatNumberInfo(entry: any): string {
  const name = entry.name || "Unknown";
  const phone = entry.phones?.[0]?.e164Format || entry.phones?.[0]?.nationalFormat || "N/A";
  const carrier = entry.phones?.[0]?.carrier || "N/A";
  const city = entry.addresses?.[0]?.city || "";
  const country = entry.addresses?.[0]?.countryCode || "";
  const location = [city, country].filter(Boolean).join(", ") || "N/A";
  const email = entry.internetAddresses?.[0]?.id || "N/A";
  const spamScore = entry.spamInfo?.spamScore;
  const spamType = entry.spamInfo?.spamType;

  const lines = [
    `Name: ${name}`,
    `Number: ${phone}`,
    `Carrier: ${carrier}`,
    `Location: ${location}`,
    `Email: ${email}`,
  ];

  if (spamScore !== undefined || spamType) {
    lines.push(`Spam: ${spamType ?? "Reported"} (Score: ${spamScore ?? "N/A"})`);
  }

  return lines.join("\n");
}

// deno-lint-ignore no-explicit-any
function formatApiError(error: any): string {
  const status = error?.response?.data?.status ?? error?.response?.status ?? error?.status;
  switch (status) {
    case 400:
      return "Invalid phone number format.";
    case 401:
    case 40101:
    case 42601:
      return "Truecaller session expired or invalid. Admin needs to update TRUECALLER_INSTALLATION_ID.";
    case 429:
      return "Rate limit reached. Please try again in a minute.";
    case 403:
      return "Request blocked by Truecaller.";
    default:
      return "Could not fetch details right now. Please try again later.";
  }
}

function sendTgMessage(chatId: number, text: string): Response {
  return new Response(
    JSON.stringify({
      method: "sendMessage",
      chat_id: chatId,
      text,
    }),
    {
      headers: { "Content-Type": "application/json" },
    },
  );
}

async function sendTypingIndicator(chatId: number): Promise<void> {
  if (!BOT_TOKEN) return;
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendChatAction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action: "typing" }),
  }).catch(() => {});
}
