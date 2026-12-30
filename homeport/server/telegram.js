import { config } from './config.js';

// Avisos por Telegram (opcional). Texto plano: así nada de un log se interpreta como formato.
export async function notifyTelegram(text) {
  if (!config.telegram || config.demo) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${config.telegram.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ chat_id: config.telegram.chatId, text: text.slice(0, 3500), disable_web_page_preview: true }),
    });
    if (!res.ok) console.error(`[telegram] respondió ${res.status}`);
    return res.ok;
  } catch (e) {
    console.error(`[telegram] no se pudo avisar (${e.name})`); // sin e.message: podría llevar la URL con el token
    return false;
  }
}
