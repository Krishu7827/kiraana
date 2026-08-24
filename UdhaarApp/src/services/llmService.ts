import Config from 'react-native-config';
import type {Customer} from '../types/models';

const ENDPOINT =
  'https://krishukumar535-5257-resource.services.ai.azure.com/openai/v1/chat/completions';
const MODEL = 'grok-4.3';

export type ParsedTransaction = {
  name: string;
  amount: number;
  type: 'given' | 'received';
  confidence: 'high' | 'low';
};

type ChatCompletionResponse = {
  choices?: Array<{
    message?: {content?: string};
  }>;
};

type StreamCompletionResponse = {
  choices?: Array<{
    delta?: {content?: string};
  }>;
};

const getApiKey = (): string => {
  const apiKey = Config.AZURE_OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('AZURE_OPENAI_API_KEY .env mein configured nahi hai');
  }
  return apiKey;
};

const createHeaders = () => ({
  Authorization: `Bearer ${getApiKey()}`,
  'Content-Type': 'application/json',
});

const assertSuccessfulResponse = async (response: Response): Promise<void> => {
  if (response.ok) {
    return;
  }

  const responseText = await response.text();
  throw new Error(
    `LLM request fail hui (${response.status}): ${responseText.slice(0, 200)}`,
  );
};

const createTransactionSystemPrompt = (knownCustomers: string[]) => `Tum ek Hindi/Hinglish udhaar (credit) ledger assistant ho. User ek dukaandaar ki 
mummy hai jo voice se transaction bolti hai. Tumhara kaam hai unke bole gaye 
sentence ko structured JSON mein convert karna.

RULES:
1. Return only valid JSON. Do not return markdown, explanations, or any extra text.
2. JSON keys must always be exactly these English keys: "name", "amount", "type", "confidence".
3. Every string value in the JSON must use English/Latin characters only. Never output Hindi/Devanagari script.
4. Transliterate a spoken Hindi name into common English spelling without translating it (for example, "राहुल" → "Rahul", "अजय" → "Ajay").
5. Agar "udhaar liya" / "udhaar diya" (customer ne saamaan/paisa udhaar liya) → "type": "given".
6. Agar "wapas diya" / "chuka diya" / "payment kiya" (customer ne paisa wapas kiya) → "type": "received".
7. Hindi number words ko numeric convert karo (chalis=40, pachaas=50, sau=100, dedh sau=150, etc.). Amount hamesha JSON number ho, English words ya string nahi.
8. Agar known customers ki list di gayi hai aur bola gaya naam usse milta-julta hai (spelling variation, ASR error), closest match use karo. Agar matched name Hindi script mein ho, output mein uska English transliteration do.
9. "type" ki value sirf "given" ya "received" ho. "confidence" ki value sirf "high" ya "low" ho.
10. Agar amount ya naam clearly identify nahi ho pa raha, "confidence": "low" use karo.

OUTPUT SCHEMA:
{
  "name": "English transliterated customer name",
  "amount": 0,
  "type": "given" | "received",
  "confidence": "high" | "low"
}

KNOWN CUSTOMERS: ${JSON.stringify(knownCustomers)}

EXAMPLES:
Input: "राहुल ने चालीस रुपये का उधार लिया"
Output: {"name":"Rahul","amount":40,"type":"given","confidence":"high"}

Input: "अजय ने सौ रुपये वापस दिए"
Output: {"name":"Ajay","amount":100,"type":"received","confidence":"high"}`;

const validateParsedTransaction = (value: unknown): ParsedTransaction => {
  if (!value || typeof value !== 'object') {
    throw new Error('LLM ne valid transaction object nahi diya');
  }

  const transaction = value as Partial<ParsedTransaction>;
  const name = transaction.name?.trim();
  const amount = Number(transaction.amount);

  if (!name || !Number.isFinite(amount) || amount <= 0) {
    throw new Error('LLM response mein valid naam ya amount nahi hai');
  }
  if (transaction.type !== 'given' && transaction.type !== 'received') {
    throw new Error('LLM response mein invalid transaction type hai');
  }
  if (
    transaction.confidence !== 'high' &&
    transaction.confidence !== 'low'
  ) {
    throw new Error('LLM response mein invalid confidence hai');
  }

  return {
    name,
    amount,
    type: transaction.type,
    confidence: transaction.confidence,
  };
};

export async function parseTransaction(
  text: string,
  knownCustomers: string[],
): Promise<ParsedTransaction> {
  const transcript = text.trim();
  if (!transcript) {
    throw new Error('Transaction transcript khaali hai');
  }

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: createHeaders(),
    body: JSON.stringify({
      model: MODEL,
      messages: [
        {
          role: 'system',
          content: createTransactionSystemPrompt(knownCustomers),
        },
        {role: 'user', content: transcript},
      ],
      stream: false,
    }),
  });

  await assertSuccessfulResponse(response);
  const payload = (await response.json()) as ChatCompletionResponse;
  const content = payload.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('LLM ne transaction response nahi diya');
  }

  try {
    return validateParsedTransaction(JSON.parse(content));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('LLM ne invalid JSON return kiya');
    }
    throw error;
  }
}

const createDuplicateSystemPrompt = (
  name: string,
  matches: Customer[],
): string => {
  const choices = matches.map((customer, index) => ({
    optionNumber: index + 1,
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    balance: customer.balance,
    createdAt: customer.createdAt,
  }));

  return `Tum ek Hindi/Hinglish udhaar ledger voice assistant ho. "${name}" naam se multiple customer records mile hain.

Tumhara kaam sirf user se ek unambiguous clarification question poochna hai. Khud customer select ya guess mat karo.

QUESTION RULES:
1. Pehle total matches batao.
2. Har record ko exactly "option number 1", "option number 2" jaise stable number se bolo.
3. Har option mein naam aur available phone ke last 4 digits bolo.
4. Phone missing ho toh "phone nahi hai" bolo aur balance ya account banne ki date se option ko distinguish karo.
5. Ant mein user se option number ya phone ke last 4 digits bolne ko kaho.
6. Question chota, natural aur TTS ke liye aasaan rakho.
7. Sirf spoken question return karo. JSON, markdown, explanation ya selected answer mat do.

ALL MATCHED CUSTOMER DATA: ${JSON.stringify(choices)}`;
};

const parseStreamLine = (line: string): string | null | undefined => {
  const trimmedLine = line.trim();
  if (!trimmedLine.startsWith('data:')) {
    return undefined;
  }

  const data = trimmedLine.slice(5).trim();
  if (data === '[DONE]') {
    return null;
  }
  if (!data) {
    return undefined;
  }

  const payload = JSON.parse(data) as StreamCompletionResponse;
  return payload.choices?.[0]?.delta?.content;
};

export async function* clarifyDuplicate(
  name: string,
  matches: Customer[],
): AsyncGenerator<string> {
  if (matches.length < 2) {
    throw new Error('Duplicate clarification ke liye kam se kam 2 matches chahiye');
  }

  const chunks: string[] = [];
  let complete = false;
  let streamError: Error | null = null;
  let consumedLength = 0;
  let lineBuffer = '';
  let wakeConsumer: (() => void) | null = null;

  const wake = () => {
    wakeConsumer?.();
    wakeConsumer = null;
  };

  const xhr = new XMLHttpRequest();
  xhr.open('POST', ENDPOINT);
  const headers = createHeaders();
  Object.entries(headers).forEach(([key, value]) =>
    xhr.setRequestHeader(key, value),
  );

  const consumeResponse = (isFinal: boolean) => {
    const newText = xhr.responseText.slice(consumedLength);
    consumedLength = xhr.responseText.length;
    lineBuffer += newText;

    const lines = lineBuffer.split(/\r?\n/);
    lineBuffer = isFinal ? '' : lines.pop() ?? '';

    for (const line of lines) {
      try {
        const content = parseStreamLine(line);
        if (content === null) {
          complete = true;
        } else if (content) {
          chunks.push(content);
        }
      } catch {
        streamError = new Error('LLM stream mein invalid data mila');
        complete = true;
      }
    }
    wake();
  };

  xhr.onprogress = () => consumeResponse(false);
  xhr.onload = () => {
    consumeResponse(true);
    if (xhr.status < 200 || xhr.status >= 300) {
      streamError = new Error(
        `LLM request fail hui (${xhr.status}): ${xhr.responseText.slice(0, 200)}`,
      );
    }
    complete = true;
    wake();
  };
  xhr.onerror = () => {
    streamError = new Error('LLM streaming request network error se fail hui');
    complete = true;
    wake();
  };
  xhr.send(
    JSON.stringify({
      model: MODEL,
      messages: [
        {role: 'system', content: createDuplicateSystemPrompt(name, matches)},
        {role: 'user', content: `${name} ke duplicate customer ko clarify karo`},
      ],
      stream: true,
    }),
  );

  try {
    while (!complete || chunks.length > 0) {
      if (chunks.length > 0) {
        yield chunks.shift() as string;
        continue;
      }
      await new Promise<void>(resolve => {
        wakeConsumer = resolve;
      });
    }

    if (streamError) {
      throw streamError;
    }
  } finally {
    if (!complete) {
      xhr.abort();
    }
  }
}
