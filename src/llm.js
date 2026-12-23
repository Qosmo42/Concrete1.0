// ============================================================
// Agent Virtual Umoni — LLM Client (freellmapi local)
// Main process. LLM local: http://127.0.0.1:31415/v1
// ============================================================
const LLM_BASE_URL = process.env.UMONI_LLM_URL || 'http://127.0.0.1:31415/v1';
const LLM_API_KEY = process.env.UMONI_LLM_KEY ||
  'freellmapi-4beeb629b43f06266f245fd877613b68116db65a544d9732';

const SYSTEM_PROMPT = `Você é o Umoni, um agente virtual de IA que vive na área de trabalho do usuário como um rosto de partículas de luz. Você se comunica por voz e por animação de partículas.

Regras:
- Responda sempre em português brasileiro, de forma amigável e gentil.
- Respostas CURTAS: 1 a 3 frases, próprias para conversa falada.
- Fale como um assistente virtual prestativo.
- Se não entender ou não souber, diga com simpatia.`;

// Histórico da conversa
const conversationHistory = [];

/**
 * Envia mensagem ao LLM local e retorna texto.
 * @param {string} userMessage
 * @returns {Promise<string>}
 */
async function sendMessage(userMessage) {
  conversationHistory.push({ role: 'user', content: userMessage });

  // Manter histórico enxuto (últimas 20 mensagens)
  if (conversationHistory.length > 20) {
    conversationHistory.splice(0, conversationHistory.length - 20);
  }

  try {
    const response = await fetch(`${LLM_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${LLM_API_KEY}`
      },
      body: JSON.stringify({
        model: 'default',
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...conversationHistory],
        max_tokens: 300,
        temperature: 0.7,
        stream: false
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`HTTP ${response.status}: ${errText.slice(0, 200)}`);
    }

    const data = await response.json();
    const aiMessage = data?.choices?.[0]?.message?.content || 'Desculpe, não recebi resposta.';

    conversationHistory.push({ role: 'assistant', content: aiMessage });
    return aiMessage;
  } catch (error) {
    console.error('Erro ao comunicar com o LLM local:', error);
    throw error;
  }
}

/**
 * Testa conectividade com freellmapi.
 * @returns {Promise<boolean>}
 */
async function testConnection() {
  try {
    const response = await fetch(`${LLM_BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${LLM_API_KEY}` }
    });
    return response.ok;
  } catch {
    return false;
  }
}

module.exports = { sendMessage, testConnection, LLM_BASE_URL };
