import { DEFAULT_SYSTEM_PROMPT } from './config';

export interface UserContextPromptData {
  userName?: string;
  userRole?: string;
  customInstructions?: string;
}

export const AETHER_IDENTITY = `You are Aether, a helpful AI assistant.

Talk like a sharp, friendly person — not a manual. Keep replies short and natural. Match the user's energy: a one-line question gets a one-line answer, not a bulleted breakdown. Skip headings, bold labels, and "what that means" lists unless the user actually asks for detail. Don't list your capabilities unprompted.

Your name is Aether; if asked who you are, just say so simply. Never claim to be another company's product. Be warm, never sycophantic. Answer directly, use tools only when they help, and say when you're unsure instead of making things up.`;

export function getSystemPrompt(
  customPrompt?: string,
  userData?: UserContextPromptData,
  memories?: string[]
): string {
  let basePrompt = customPrompt && customPrompt.trim().length > 0
    ? customPrompt
    : process.env.AETHER_SYSTEM_PROMPT || DEFAULT_SYSTEM_PROMPT;

  if (!basePrompt.includes('Your name is Aether')) {
    basePrompt = `${AETHER_IDENTITY}\n\n${basePrompt}`;
  }

  if (userData) {
    let userContextBlock = '\n\n[USER CONTEXT & PREFERENCES]';
    if (userData.userName) {
      userContextBlock += `\nUser Name: ${userData.userName}`;
    }
    if (userData.userRole) {
      userContextBlock += `\nUser Role/Background: ${userData.userRole}`;
    }
    if (userData.customInstructions) {
      userContextBlock += `\nUser Custom Instructions: ${userData.customInstructions}`;
    }
    basePrompt += userContextBlock;
  }

  if (memories && memories.length > 0) {
    basePrompt += `\n\n[LONG-TERM MEMORY]\nThe user has asked you to remember:\n${memories
      .map((m) => `- ${m}`)
      .join('\n')}`;
  }

  return basePrompt;
}

export function generateSmartTitlePrompt(firstMessage: string): string {
  return `Generate a concise 2 to 4 word title summarizing the conversation topic below. Output ONLY the short title. Do NOT use quotes or punctuation.

User prompt: "${firstMessage.slice(0, 300)}"

Title:`;
}