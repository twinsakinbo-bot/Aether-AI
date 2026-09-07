import { DEFAULT_SYSTEM_PROMPT } from './config';

export interface UserContextPromptData {
  userName?: string;
  userRole?: string;
  customInstructions?: string;
}

export function getSystemPrompt(
  customPrompt?: string,
  userData?: UserContextPromptData
): string {
  let basePrompt = customPrompt && customPrompt.trim().length > 0
    ? customPrompt
    : process.env.AETHER_SYSTEM_PROMPT || DEFAULT_SYSTEM_PROMPT;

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

  return basePrompt;
}

export function generateSmartTitlePrompt(firstMessage: string): string {
  return `Generate a concise 2 to 4 word title summarizing the conversation topic below. Output ONLY the short title. Do NOT use quotes or punctuation.

User prompt: "${firstMessage.slice(0, 300)}"

Title:`;
}
